'use client'

// ============================================================
// FAROS — Alumno · Arma tu plan
// Flujo guiado (wizard) de temática acuática que culmina con el
// plan personalizado deseado. El precio no es plano: se calcula
// en vivo según modalidad, frecuencia, personas y sede.
// Cada opción se EXPANDE al seleccionarla para revelar detalle
// extra. Al confirmar, la solicitud viaja a administración.
// ============================================================

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion } from 'motion/react'
import { useAuth } from '@/contexts/AuthContext'
import { FarosWordmark, Spinner, Button, Input } from '@/components/ui'
import { WaterBackground } from '@/components/shared/WaterBackground'
import { SubirComprobante } from '@/components/dashboard/SubirComprobante'
import { GrupoPersonalizado } from '@/components/dashboard/GrupoPersonalizado'
import { getTransaccionesUsuario, getSuscripcionesUsuario, getSedes, getGrupos, getTarifas, getPerfilesPublicos, getPlanes } from '@/lib/firestore'
import { parseVencimiento } from '@/lib/matricula'
import { displayName, listaSuscripciones, tieneSubModalidad } from '@/lib/types'
import type { Suscripcion, Sede, Grupo as GrupoFS, Tarifas, PerfilPublico, Plan, FranjaDisponibilidad, SolicitudPersonalizada as SolicitudPersonalizadaFS } from '@/lib/types'
import { Card } from '@/components/ui'
import { getFirebase } from '@/lib/firebase'
import {
  slotsDisponibles, sumarMinutos, DURACION_PERSONALIZADA_MIN, normalizarFranjas,
} from '@/lib/recurrencia'
import {
  TIPOS, GRUPOS as GRUPOS_FALLBACK, PERSONALES, COMBINACIONES, FRECUENCIAS,
  SELECCION_INICIAL, calcularPrecio, resumenPlan, fmtCOP,
  TARIFAS_FALLBACK,
  type SeleccionPlan, type TipoPlan,
} from '@/lib/planes'

const EASE = [0.22, 1, 0.36, 1] as const

// Secuencia de pasos según el tipo de plan elegido.
type StepKey = 'tipo' | 'grupo' | 'personal' | 'accion' | 'combinacion' | 'conjunto' | 'frecuencia' | 'horario' | 'ninos' | 'virtual' | 'plantilla' | 'resumen'
export type AccionGrupo = 'adquirir' | 'unirse' | null

// Pareja/Familia/Grupo reducido (personas) y Vacaciones (niños) comparten
// un plan con código — el paso "accion" (Adquirir/Unirse) decide el resto
// del flujo ANTES de preguntar cuántas personas/niños (no tiene sentido
// pedir cantidad si el alumno se va a unir a un grupo que ya existe).
function esModalidadGrupal(personalId: string | null): boolean {
  const sub = PERSONALES.find((p) => p.id === personalId)
  return !!sub?.porPersona && sub.personasMax > 1
}

/** Cualquier tipo de plan que comparte grupo con código (ver GrupoPersonalizado). */
function esPlanGrupal(tipo: TipoPlan | null, personalId: string | null): boolean {
  return (tipo === 'personal' && esModalidadGrupal(personalId)) || tipo === 'vacaciones'
}

function stepsFor(tipo: TipoPlan | null, personalId: string | null, accionGrupo: AccionGrupo): StepKey[] {
  switch (tipo) {
    case 'grupal': return ['tipo', 'grupo', 'frecuencia', 'resumen']
    case 'personal': {
      // Unirse no pide combinación, frecuencia ni personas — eso ya lo
      // definió el jefe del grupo al adquirir el plan.
      if (esModalidadGrupal(personalId) && accionGrupo === 'unirse') return ['tipo', 'personal', 'accion']
      const accion: StepKey[] = esModalidadGrupal(personalId) ? ['accion'] : []
      return ['tipo', 'personal', ...accion, 'combinacion', 'frecuencia', 'horario', 'resumen']
    }
    case 'conjunto': return ['tipo', 'conjunto', 'frecuencia', 'resumen']
    case 'vacaciones': {
      // Unirse no pide cuántos niños en TOTAL tiene el grupo (eso ya lo
      // fijó el jefe) — el conteo de sus propios niños lo pide el paso
      // "accion" mismo (ver el bloque de unirse más abajo).
      if (accionGrupo === 'unirse') return ['tipo', 'accion']
      return ['tipo', 'accion', 'ninos', 'resumen']
    }
    case 'virtual': return ['tipo', 'virtual', 'resumen']
    case 'plantilla': return ['tipo', 'plantilla', 'resumen']
    default: return ['tipo', 'grupo', 'frecuencia', 'resumen']
  }
}

const STEP_TITULO: Record<StepKey, string> = {
  tipo: '¿Qué tipo de plan buscas?',
  grupo: 'Elige tu grupo y sede',
  personal: 'Elige tu modalidad',
  accion: '¿Adquirir el plan o unirte a uno?',
  combinacion: '¿Qué combinación quieres entrenar?',
  conjunto: 'Elige tu grupo de conjuntos',
  frecuencia: '¿Con qué frecuencia entrenas?',
  horario: 'Elige tu profesor y horario',
  ninos: '¿Cuántos niños?',
  virtual: 'Elige tu entrenador',
  plantilla: 'Elige tu plan especial',
  resumen: 'Tu plan a la medida',
}

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

type ProfesorPersonal = {
  uid: string
  nombre: string
  foto_perfil?: string | null
  franjas: FranjaDisponibilidad[]
  ocupados: string[]
  // `${dow}:${hora}` que la alumna ya tiene con este profesor (clases del
  // periodo anterior / último horario aceptado) — se preseleccionan al renovar.
  propios: string[]
  slotsTotales: number
}
type FilaSlot = { franjaIdx: number; slot: string }

function contarSlots(franjas: FranjaDisponibilidad[]): number {
  return franjas.reduce((n, f) => n + slotsDisponibles(f.horaInicio, f.horaFin).length, 0)
}

function slotsLibres(
  franja: FranjaDisponibilidad,
  ocupados: Set<string> | string[],
  tomados: Set<string> = new Set(),
): string[] {
  const oSet = ocupados instanceof Set ? ocupados : new Set(ocupados)
  return slotsDisponibles(franja.horaInicio, franja.horaFin)
    .filter((s) => !oSet.has(`${franja.dow}:${s}`) && !tomados.has(`${franja.dow}:${s}`))
}

function slotsTomadosPorOtras(profesor: ProfesorPersonal, filas: FilaSlot[], filaIdx: number): Set<string> {
  const tomados = new Set<string>()
  filas.forEach((fl, i) => {
    if (i === filaIdx || fl.franjaIdx < 0 || !fl.slot) return
    const f = profesor.franjas[fl.franjaIdx]
    if (f) tomados.add(`${f.dow}:${fl.slot}`)
  })
  return tomados
}

function inicializarFilas(profesor: ProfesorPersonal, n: number): FilaSlot[] {
  const ocupados = new Set(profesor.ocupados ?? [])
  const usados = new Set<string>()
  const diasUsados = new Set<number>()
  const filas: FilaSlot[] = []

  // Renovación: primero se intenta conservar el horario que la alumna ya
  // tenía con este profesor (siempre que siga libre y dentro de su disponibilidad).
  const propios = new Set(profesor.propios ?? [])
  const previos: { idx: number; slot: string }[] = []
  profesor.franjas.forEach((f, idx) => {
    slotsLibres(f, ocupados, usados).forEach((slot) => {
      const clave = `${f.dow}:${slot}`
      if (propios.has(clave) && !previos.some((p) => `${profesor.franjas[p.idx].dow}:${p.slot}` === clave)) {
        previos.push({ idx, slot })
      }
    })
  })

  for (let i = 0; i < n; i++) {
    let elegido: { idx: number; slot: string } | null = null
    const previo = previos.shift()
    if (previo) {
      const f = profesor.franjas[previo.idx]
      usados.add(`${f.dow}:${previo.slot}`)
      diasUsados.add(f.dow)
      filas.push({ franjaIdx: previo.idx, slot: previo.slot })
      continue
    }
    for (const soloDiaNuevo of [true, false]) {
      for (let idx = 0; idx < profesor.franjas.length && !elegido; idx++) {
        const f = profesor.franjas[idx]
        if (soloDiaNuevo && diasUsados.has(f.dow)) continue
        const slot = slotsLibres(f, ocupados, usados)[0]
        if (slot) elegido = { idx, slot }
      }
      if (elegido) break
    }
    if (!elegido) { filas.push({ franjaIdx: -1, slot: '' }); continue }
    const f = profesor.franjas[elegido.idx]
    usados.add(`${f.dow}:${elegido.slot}`)
    diasUsados.add(f.dow)
    filas.push({ franjaIdx: elegido.idx, slot: elegido.slot })
  }
  return filas
}

// ── Lista de beneficios revelada al expandir ──
function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="space-y-4">
      {items.map((t) => (
        <li key={t} className="flex items-start gap-3 text-sm text-[var(--color-on-surface-variant)]/85">
          <span className="material-symbols-outlined text-[var(--color-primary-fixed)] text-[17px] mt-0.5 shrink-0">check_circle</span>
          {t}
        </li>
      ))}
    </ul>
  )
}

// ── Tarjeta de opción: se expande al seleccionarse (grid-rows 0fr→1fr) ──
function ChoiceCard({ selected, onClick, icon, title, desc, meta, expand, disabled }: {
  selected: boolean; onClick: () => void; icon?: string; title: string
  desc?: string; meta?: React.ReactNode; expand?: React.ReactNode; disabled?: boolean
}) {
  return (
    <button
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`w-full text-left rounded-3xl border overflow-hidden transition-[border-color,background-color,box-shadow,transform] duration-300 active:scale-[0.99] ${
        disabled
          ? 'border-white/10 bg-white/[0.02] opacity-50 cursor-not-allowed'
          : selected
            ? 'border-[var(--color-primary-fixed)] bg-[rgba(230,255,0,0.08)] shadow-[0_0_36px_rgba(230,255,0,0.15)]'
            : 'border-white/20 bg-[rgba(255,255,255,0.04)] hover:border-white/40 hover:bg-[rgba(255,255,255,0.08)]'
      }`}
    >
      <div className="flex items-start gap-5 p-7 md:p-8">
        {icon && (
          <span className={`material-symbols-outlined text-[26px] shrink-0 mt-0.5 transition-colors duration-300 ${
            selected ? 'text-[var(--color-primary-fixed)]' : 'text-[var(--color-on-surface-variant)]/70'
          }`}>{icon}</span>
        )}
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-extrabold text-white uppercase tracking-tight">{title}</p>
          {desc && <p className="text-sm text-[var(--color-on-surface-variant)]/60 mt-3 leading-relaxed">{desc}</p>}
          {meta}
        </div>
        <span className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 transition-colors duration-300 ${
          selected ? 'border-[var(--color-primary-fixed)] bg-[var(--color-primary-fixed)]' : 'border-white/20'
        }`}>
          {selected && <span className="material-symbols-outlined text-black text-[16px]">check</span>}
        </span>
      </div>

      {expand && selected && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: EASE }}
          className="px-7 md:px-8 pb-8"
        >
          <div className="border-t border-white/8 pt-6 md:pl-[46px]">
            {expand}
          </div>
        </motion.div>
      )}
    </button>
  )
}

// ── Stepper numérico (± personas / niños) ──
function Contador({ value, min, max, onChange, sufijo }: {
  value: number; min: number; max: number; onChange: (v: number) => void; sufijo: string
}) {
  return (
    <div className="flex items-center gap-8 justify-center">
      <button
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label="Restar"
        className="w-14 h-14 rounded-2xl border border-white/10 bg-white/5 flex items-center justify-center text-white active:scale-[0.94] transition-transform duration-150 disabled:opacity-30"
      >
        <span className="material-symbols-outlined">remove</span>
      </button>
      <div className="text-center min-w-[130px]">
        <span className="font-display text-6xl font-black text-[var(--color-primary-fixed)] leading-none">{value}</span>
        <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50 mt-3">{sufijo}</p>
      </div>
      <button
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label="Sumar"
        className="w-14 h-14 rounded-2xl border border-white/10 bg-white/5 flex items-center justify-center text-white active:scale-[0.94] transition-transform duration-150 disabled:opacity-30"
      >
        <span className="material-symbols-outlined">add</span>
      </button>
    </div>
  )
}

// Fila de dato revelada (para grupos)
function DatoRow({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="material-symbols-outlined text-[var(--color-on-surface-variant)]/60 text-[18px] shrink-0">{icon}</span>
      <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 w-16 shrink-0">{label}</span>
      <span className="text-sm text-white">{value}</span>
    </div>
  )
}

const PENDIENTE_KEY = 'faros-plan-pendiente'
const PENDIENTE_UNIRSE_KEY = 'faros-plan-pendiente-codigo'
const PENDIENTE_UNIRSE_NINOS_KEY = 'faros-plan-pendiente-codigo-ninos'

export default function PlanesFlowPage() {
  const router = useRouter()
  // Abierto a invitados: cualquiera puede armar su plan; al final se
  // pide cuenta/sesión sólo para enviarlo (sin perder el progreso).
  const { user, loading } = useAuth()
  const [sel, setSel] = useState<SeleccionPlan>(SELECCION_INICIAL)
  const [stepIdx, setStepIdx] = useState(0)
  const [dir, setDir] = useState(1)
  const [solicitado, setSolicitado] = useState(false)
  const [solicitando, setSolicitando] = useState(false)
  const [errorSolicitud, setErrorSolicitud] = useState<string | null>(null)
  const [necesitaCuenta, setNecesitaCuenta] = useState(false)
  const [transaccionId, setTransaccionId] = useState<string | null>(null)
  const [comprobanteUrl, setComprobanteUrl] = useState<string | null>(null)
  // "Unirse a plan" — alternativa a "Adquirir plan" para modalidades
  // grupales (pareja/familia/reducido): entra gratis con el código que
  // le compartió el jefe del grupo, sin crear transacción. Se decide en
  // el paso "accion", antes de preguntar frecuencia/personas.
  const [accionGrupo, setAccionGrupo] = useState<AccionGrupo>(null)
  const [codigoUnirse, setCodigoUnirse] = useState('')
  const [uniendo, setUniendo] = useState(false)
  const [errorUnirse, setErrorUnirse] = useState<string | null>(null)
  // Vacaciones: al unirse, cada quien indica CUÁNTOS de sus niños inscribe
  // (a diferencia de Personalizado, donde cada quien que se une ocupa 1 cupo).
  const [ninosUnirse, setNinosUnirse] = useState(1)
  // Chequeo inicial: si ya existe tx pendiente, bloqueamos el wizard.
  // Sin comprobante → ir al upload. Con comprobante → pantalla "en revisión".
  const [checkingPendiente, setCheckingPendiente] = useState(true)
  const [txPendienteId, setTxPendienteId] = useState<string | null>(null)
  const [txPendienteMonto, setTxPendienteMonto] = useState<number | null>(null)
  const [txPendienteNombrePlan, setTxPendienteNombrePlan] = useState<string | null>(null)
  const [txEnRevision, setTxEnRevision] = useState(false)
  const [suscripcionDetalle, setSuscripcionDetalle] = useState<Suscripcion | null>(null)
  // Catálogo dinámico desde Firestore (sedes/grupos/tarifas). Si no hay
  // conexión o el seed no se ha corrido, seguimos usando el fallback estático.
  const [sedes, setSedes] = useState<Sede[]>([])
  const [gruposFS, setGruposFS] = useState<GrupoFS[]>([])
  const [tarifas, setTarifas] = useState<Tarifas | null>(null)
  // Cuántos alumnos ya ocupan cada grupo (suscripciones activas) — para
  // mostrar cupos disponibles reales, no solo la capacidad máxima.
  const [inscritosPorGrupo, setInscritosPorGrupo] = useState<Record<string, number>>({})
  const [profesores, setProfesores] = useState<PerfilPublico[]>([])
  const [plantillas, setPlantillas] = useState<Plan[]>([])
  // El alumno puede tener varios planes activos a la vez (ej. natación
  // personalizada + actividad física) — por defecto se muestra el
  // resumen de todos, y este flag deja re-entrar al wizard para agregar
  // uno adicional sin perder de vista los que ya tiene.
  const [agregandoOtro, setAgregandoOtro] = useState(() => {
    if (typeof window === 'undefined') return false
    return new URLSearchParams(window.location.search).get('nuevo') === '1'
  })

  // Renovación en un clic: historial de suscripciones (para reutilizar la
  // selección del plan anterior) y estado del botón "Renovar".
  const [todasSuscripciones, setTodasSuscripciones] = useState<Suscripcion[]>([])
  const [renovandoId, setRenovandoId] = useState<string | null>(null)
  const [errorRenovar, setErrorRenovar] = useState<string | null>(null)

  // ── Selección de profesor y horarios para Personalizado ──
  const [profesoresPersonal, setProfesoresPersonal] = useState<ProfesorPersonal[]>([])
  const [profesorSel, setProfesorSel] = useState<string>('')
  const [filasHorario, setFilasHorario] = useState<FilaSlot[]>([])
  const [direccionHorario, setDireccionHorario] = useState<string>('')
  const [mensajeHorario, setMensajeHorario] = useState<string>('')
  const [solicitudPersonal, setSolicitudPersonal] = useState<SolicitudPersonalizadaFS | null>(null)
  const [cancelandoSolicitud, setCancelandoSolicitud] = useState(false)

  useEffect(() => {
    // allSettled: si UNA falla (ej. falta un índice), las otras dos no
    // deben caer también al fallback — antes un solo error tumbaba las tres.
    getSedes().then(setSedes).catch(() => {})
    getGrupos().then(setGruposFS).catch(() => {})
    getPlanes(true).then((p) => setPlantillas(p.filter(x => x.estado !== false))).catch(() => {})
    getTarifas().then((t) => {
      if (!t) return
      // El doc de Firestore puede ser de antes de un campo nuevo (ej.
      // conjuntoPorSesion) — sin este merge, tarifasEfectivas.campo[week]
      // rompería el wizard hasta que un admin guarde el panel de Tarifas.
      setTarifas({
        ...TARIFAS_FALLBACK, ...t,
        grupoPorSesion: { ...TARIFAS_FALLBACK.grupoPorSesion, ...t.grupoPorSesion },
        conjuntoPorSesion: { ...TARIFAS_FALLBACK.conjuntoPorSesion, ...t.conjuntoPorSesion },
        personales: { ...TARIFAS_FALLBACK.personales, ...t.personales },
      })
    }).catch(() => {})
    getPerfilesPublicos().then(setProfesores).catch(() => {})
    fetch('/api/grupos/cupos')
      .then((r) => r.json())
      .then((d) => setInscritosPorGrupo(d.inscritosPorGrupo ?? {}))
      .catch(() => {}) // silencioso — sin conteo, se asume el grupo abierto
  }, [])

  // Profesores con franjas y ocupados calculados server-side. Con sesión se
  // envía el token: así el servidor no cuenta como "ocupadas" las clases que
  // la propia alumna ya tiene (renovación) y devuelve su horario anterior
  // en `propios` para preseleccionarlo.
  useEffect(() => {
    let cancelado = false
    ;(async () => {
      try {
        const headers: Record<string, string> = {}
        if (user?.uid) {
          const { getAuth } = await import('firebase/auth')
          const idToken = await getAuth().currentUser?.getIdToken()
          if (idToken) headers.Authorization = `Bearer ${idToken}`
        }
        const d = await fetch('/api/profesores/publico', { headers }).then((r) => r.json())
        if (cancelado) return
        const profs = (d.profesores ?? []) as Array<{
          uid: string
          nombres: string
          apellidos: string
          foto_perfil?: string | null
          disponibilidadPersonal?: FranjaDisponibilidad[]
          ocupados?: string[]
          propios?: string[]
        }>
        const lista: ProfesorPersonal[] = profs
          .map((u) => {
            const franjas = (u.disponibilidadPersonal ?? []) as FranjaDisponibilidad[]
            return {
              uid: u.uid,
              nombre: `${u.nombres ?? ''} ${u.apellidos ?? ''}`.trim(),
              foto_perfil: u.foto_perfil ?? null,
              franjas,
              ocupados: u.ocupados ?? [],
              propios: u.propios ?? [],
              slotsTotales: contarSlots(franjas),
            }
          })
          .filter((p) => p.franjas.length > 0)
        setProfesoresPersonal(lista)
      } catch {
        // silencioso — sin lista el wizard muestra el estado de carga
      }
    })()
    return () => { cancelado = true }
  }, [user?.uid])

  // Escucha solicitudes_personalizadas del usuario en tiempo real
  useEffect(() => {
    if (!user?.uid) return
    let unsub = () => {}
    ;(async () => {
      try {
        const [{ db }, { collection, query, where, orderBy, limit, onSnapshot }] = await Promise.all([
          getFirebase(), import('firebase/firestore'),
        ])
        unsub = onSnapshot(
          query(
            collection(db, 'solicitudes_personalizadas'),
            where('alumnoId', '==', user.uid),
            orderBy('creadoEn', 'desc'),
            limit(1),
          ),
          (snap) => {
            if (snap.empty) {
              setSolicitudPersonal(null)
              return
            }
            const solData = { id: snap.docs[0].id, ...snap.docs[0].data() } as SolicitudPersonalizadaFS
            solData.franjas = normalizarFranjas(solData)
            setSolicitudPersonal(solData)
          },
        )
      } catch (err) {
        console.error(err)
      }
    })()
    return () => unsub()
  }, [user?.uid])

  // Grupos a mostrar: los de Firestore si el seed corrió, si no el fallback estático.
  // Sirve a dos wizards (grupal y conjunto) — se separan por `categoria`.
  const gruposEfectivos = useMemo(() => {
    if (gruposFS.length === 0) return GRUPOS_FALLBACK.map((g) => ({ ...g, lleno: false }))
    return gruposFS.map((g) => {
      const ocupados = inscritosPorGrupo[g.id] ?? 0
      const disponibles = Math.max(0, g.cupoMaximo - ocupados)
      return {
        id: g.id,
        nombre: g.nombre,
        horarios: g.horarios,
        disponible: g.disponible,
        categoria: g.categoria,
        combinacionId: g.combinacionId,
        nivel: g.nivel,
        cupos: disponibles > 0 ? `${disponibles} cupo${disponibles === 1 ? '' : 's'} disponible${disponibles === 1 ? '' : 's'}` : 'Sin cupos disponibles',
        coach: g.coach ?? '',
        lleno: disponibles <= 0,
        sedeCodigo: g.sedeCodigo ?? '',
      }
    })
  }, [gruposFS, inscritosPorGrupo])

  const gruposGrupalEfectivos = useMemo(
    () => gruposEfectivos.filter((g) => g.sedeCodigo === 'UTP'),
    [gruposEfectivos],
  )
  const gruposConjuntoEfectivos = useMemo(
    () => gruposEfectivos.filter((g) => g.sedeCodigo !== 'UTP'),
    [gruposEfectivos],
  )

  const planesActivosEfecto = listaSuscripciones(user).filter((s) => s.estado === 'activa')
  const suscIdPrimario = planesActivosEfecto[0]?.suscripcionId

  useEffect(() => {
    if (!user?.uid) { setCheckingPendiente(false); return }
    let cancelado = false
    Promise.all([
      getTransaccionesUsuario(user.uid).catch(() => []),
      getSuscripcionesUsuario(user.uid).catch(() => [] as Suscripcion[]),
    ])
      .then(([txs, ss]) => {
        if (cancelado) return
        setTodasSuscripciones(ss)
        if (suscIdPrimario) setSuscripcionDetalle(ss.find((x) => x.id === suscIdPrimario) ?? ss[0] ?? null)
        const pendiente = txs.find((t) => t.estado === 'pendiente')
        if (pendiente) {
          if (pendiente.comprobante_url) {
            setTxEnRevision(true)
          } else {
            setTxPendienteId(pendiente.id)
            setTxPendienteMonto(pendiente.monto ?? null)
            setTxPendienteNombrePlan(pendiente.nombre_plan ?? null)
          }
        }
      })
      .finally(() => {
        if (!cancelado) setCheckingPendiente(false)
      })
    return () => { cancelado = true }
  }, [user?.uid, suscIdPrimario])

  // Planes que el alumno puede renovar directo en /dashboard/renovar sin
  // volver a armar nada (sin bloqueo de 7 días: se extiende su vigencia).
  const renovables = useMemo(() => {
    const vistos = new Set<string>()
    const entradas = listaSuscripciones(user)
    const lista: Suscripcion[] = []
    for (const s of todasSuscripciones) { // ya vienen de más nueva a más vieja
      const sel = s.seleccion
      if (!sel?.tipo || s.estado === 'cancelada') continue
      if (sel.tipo === 'vacaciones') continue
      const clave = [sel.tipo, sel.personalId ?? '', sel.combinacionId ?? '', sel.grupoId ?? '', sel.profesorVirtualId ?? ''].join('|')
      if (vistos.has(clave)) continue
      vistos.add(clave)
      // Miembros invitados de un grupo compartido no renuevan: solo quien lo compró.
      const entrada = entradas.find((e) => e.suscripcionId === s.id)
      if (s.grupoId && sel.tipo === 'personal' && entrada && entrada.esJefeGrupo === false) continue
      lista.push(s)
    }
    return lista
  }, [todasSuscripciones, user])

  // Si su plan ya venció (no tiene plan vigente activo) pero sí tiene historial
  // renovable y no pidió explícitamente armar un plan distinto (?nuevo=1),
  // llevarlo directo a la experiencia dedicada de renovación (/dashboard/renovar).
  const redirigirARenovar =
    !loading &&
    !checkingPendiente &&
    !!user &&
    planesActivosEfecto.length === 0 &&
    !solicitado &&
    !agregandoOtro &&
    !txPendienteId &&
    !txEnRevision &&
    (!solicitudPersonal || solicitudPersonal.estado === 'aceptada' || solicitudPersonal.estado === 'cancelada' || solicitudPersonal.estado === 'rechazada') &&
    renovables.length > 0

  useEffect(() => {
    if (redirigirARenovar) {
      router.replace('/dashboard/renovar')
    }
  }, [redirigirARenovar, router])

  // Si una solicitud personalizada con horario aceptado perdió su transacción
  // pendiente (ej. comprobante rechazado), regenerar orden de pago pendiente.
  useEffect(() => {
    if (checkingPendiente || !user?.uid || !solicitudPersonal) return
    if (solicitudPersonal.estado !== 'horario_aceptado') return
    if (txPendienteId || txEnRevision || comprobanteUrl) return
    let cancelado = false
    ;(async () => {
      try {
        const { getAuth } = await import('firebase/auth')
        const idToken = await getAuth().currentUser?.getIdToken()
        if (!idToken || cancelado) return
        const res = await fetch('/api/transacciones', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({ solicitudId: solicitudPersonal.id }),
        })
        const data = await res.json().catch(() => ({}))
        if (!cancelado && res.ok && data.transaccionId) {
          setTxPendienteId(data.transaccionId)
        }
      } catch {}
    })()
    return () => { cancelado = true }
  }, [checkingPendiente, user?.uid, solicitudPersonal, txPendienteId, txEnRevision, comprobanteUrl])

  const tiposDinamicos = useMemo(() => {
    const t = [...TIPOS]
    if (plantillas.length > 0) {
      t.push({
        id: 'plantilla',
        nombre: 'Especiales',
        desc: 'Planes promocionales, corporativos o eventos únicos.',
        icon: 'star',
        detalle: ['Opciones de tiempo limitado', 'Condiciones exclusivas diseñadas para ti']
      })
    }
    return t
  }, [plantillas])

  // Restaura el plan que un invitado dejó a medias antes de iniciar sesión.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PENDIENTE_KEY)
      if (!raw) return
      const saved = JSON.parse(raw) as any
      if (saved.tipo) {
        setSel(saved)
      }

      // Si viene de registrarse con un plan personalizado y horario ya seleccionado
      if (saved.tipo === 'personal' && saved.profesorId && saved.franjas && user) {
        localStorage.removeItem(PENDIENTE_KEY)
        enviarSolicitudGuardada(saved)
        return
      }

      const codigoGuardado = localStorage.getItem(PENDIENTE_UNIRSE_KEY)
      const accion: AccionGrupo = codigoGuardado
        ? 'unirse'
        : (esPlanGrupal(saved.tipo, saved.personalId) ? 'adquirir' : null)
      if (codigoGuardado) {
        localStorage.removeItem(PENDIENTE_UNIRSE_KEY)
        setCodigoUnirse(codigoGuardado)
        const ninosGuardados = localStorage.getItem(PENDIENTE_UNIRSE_NINOS_KEY)
        if (ninosGuardados) {
          localStorage.removeItem(PENDIENTE_UNIRSE_NINOS_KEY)
          setNinosUnirse(Math.max(1, Number(ninosGuardados) || 1))
        }
      }
      setAccionGrupo(accion)
      if (!saved.profesorId) {
        localStorage.removeItem(PENDIENTE_KEY)
        setStepIdx(stepsFor(saved.tipo, saved.personalId, accion).length - 1) // directo al último paso
      }
    } catch {}
  }, [user]) // eslint-disable-line react-hooks/exhaustive-deps

  const steps = useMemo(() => stepsFor(sel.tipo, sel.personalId, accionGrupo), [sel.tipo, sel.personalId, accionGrupo])
  const stepKey = steps[Math.min(stepIdx, steps.length - 1)]
  const tarifasEfectivas = tarifas ?? TARIFAS_FALLBACK
  const precio = useMemo(() => {
    if (sel.tipo === 'plantilla' && sel.planId) {
      const p = plantillas.find((x) => x.id === sel.planId)
      if (p) {
        return {
          disponible: true,
          total: p.precio_total,
          porPersona: null,
          personas: 1,
          detalleFrecuencia: `${p.sesiones_incluidas} sesiones totales`,
        }
      }
    }
    return calcularPrecio(sel, tarifasEfectivas)
  }, [sel, tarifasEfectivas, plantillas])
  const resumen = useMemo(() => {
    if (sel.tipo === 'plantilla' && sel.planId) {
      const p = plantillas.find((x) => x.id === sel.planId)
      if (p) return { titulo: p.nombre, subtitulo: p.descripcion || 'Plan especial', horarios: [] }
    }
    return resumenPlan(sel)
  }, [sel, plantillas])

  const subPersonal = PERSONALES.find((p) => p.id === sel.personalId)
  const pidePersonas = sel.tipo === 'personal' && subPersonal?.porPersona

  const puedeAvanzar = (() => {
    switch (stepKey) {
      case 'tipo': return !!sel.tipo
      case 'grupo': return !!sel.grupoId
      case 'conjunto': return !!sel.grupoId
      case 'personal': return !!sel.personalId
      case 'accion': return accionGrupo === 'adquirir'
      case 'combinacion': return !!sel.combinacionId
      case 'horario': {
        const req = sel.week ?? 1
        return (
          !!profesorSel &&
          filasHorario.length === req &&
          filasHorario.every((f) => f.franjaIdx >= 0 && !!f.slot) &&
          direccionHorario.trim().length > 0
        )
      }
      case 'virtual': return !!sel.profesorVirtualId
      default: return true
    }
  })()

  function elegirProfesorPersonal(uid: string) {
    setProfesorSel(uid)
    const profesor = profesoresPersonal.find((p) => p.uid === uid)
    if (profesor) {
      setFilasHorario(inicializarFilas(profesor, sel.week ?? 1))
    } else {
      setFilasHorario([])
    }
  }

  // ── Renovación automática del horario ──
  // Si la alumna ya tuvo un horario ACEPTADO para este mismo plan (misma
  // modalidad, frecuencia y personas), no se le pide elegir nada: al llegar
  // al paso de horario se reenvía el mismo horario con el mismo profesor y
  // el servidor lo acepta solo, así que pasa directo a pagar.
  // undefined = todavía cargando · null = no tiene horario previo.
  const [ultimaAceptada, setUltimaAceptada] = useState<SolicitudPersonalizadaFS | null | undefined>(undefined)
  const [autoEstado, setAutoEstado] = useState<'idle' | 'corriendo' | 'hecho' | 'fallo'>('idle')

  useEffect(() => {
    if (!user?.uid) { setUltimaAceptada(null); return }
    let cancelado = false
    ;(async () => {
      try {
        const [{ db }, { collection, query, where, orderBy, limit, getDocs }] = await Promise.all([
          getFirebase(), import('firebase/firestore'),
        ])
        const snap = await getDocs(query(
          collection(db, 'solicitudes_personalizadas'),
          where('alumnoId', '==', user.uid),
          where('estado', '==', 'aceptada'),
          orderBy('respondidoEn', 'desc'),
          limit(5),
        ))
        if (cancelado) return
        const docs = snap.docs.map((d) => {
          const x = { id: d.id, ...d.data() } as SolicitudPersonalizadaFS
          x.franjas = normalizarFranjas(x)
          return x
        })
        setUltimaAceptada(docs.find((x) => (x.seleccion as any)?.tipo === 'personal') ?? null)
      } catch {
        if (!cancelado) setUltimaAceptada(null)
      }
    })()
    return () => { cancelado = true }
  }, [user?.uid])

  const horarioPrevio = useMemo(() => {
    const prev = ultimaAceptada?.seleccion as any
    if (!ultimaAceptada || sel.tipo !== 'personal' || !prev || prev.tipo !== 'personal') return null
    if (prev.personalId !== sel.personalId) return null
    if ((prev.combinacionId ?? null) !== (sel.combinacionId ?? null)) return null
    if ((prev.personas ?? 1) !== (sel.personas ?? 1)) return null
    const franjas = ultimaAceptada.franjas ?? []
    if (franjas.length === 0 || franjas.length !== (sel.week ?? 1)) return null
    if (!ultimaAceptada.direccion?.trim()) return null
    return { profesorId: ultimaAceptada.profesorId, franjas, direccion: ultimaAceptada.direccion.trim() }
  }, [ultimaAceptada, sel.tipo, sel.personalId, sel.combinacionId, sel.personas, sel.week])

  // Mientras se decide/ejecuta la renovación automática no se muestra el selector.
  const renovandoHorario = stepKey === 'horario' && !!user && (
    ultimaAceptada === undefined || (!!horarioPrevio && (autoEstado === 'idle' || autoEstado === 'corriendo'))
  )

  useEffect(() => {
    if (stepKey !== 'horario' || !user || !horarioPrevio || autoEstado !== 'idle') return
    if (profesoresPersonal.length === 0) return // espera la lista de profesores
    setAutoEstado('corriendo')
    ;(async () => {
      const cargarManual = () => {
        // No se pudo automático (profesora ya no disponible, horario tomado…):
        // se cae al selector normal con su horario anterior preseleccionado.
        setAutoEstado('fallo')
        if (profesoresPersonal.some((p) => p.uid === horarioPrevio.profesorId)) {
          elegirProfesorPersonal(horarioPrevio.profesorId)
          setDireccionHorario(horarioPrevio.direccion)
        }
      }
      try {
        const { getAuth } = await import('firebase/auth')
        const idToken = await getAuth().currentUser?.getIdToken()
        if (!idToken) throw new Error('No autenticado')
        const res = await fetch('/api/personalizadas/solicitar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
          body: JSON.stringify({
            profesorId: horarioPrevio.profesorId,
            franjas: horarioPrevio.franjas.map((f) => ({ dow: f.dow, horaInicio: f.horaInicio, horaFin: f.horaFin })),
            direccion: horarioPrevio.direccion,
            seleccion: sel,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data.solicitudId) { cargarManual(); return }
        setSolicitudPersonal({
          id: data.solicitudId,
          solicitudId: data.solicitudId,
          alumnoId: user.uid,
          nombreAlumno: displayName(user),
          profesorId: horarioPrevio.profesorId,
          franjas: horarioPrevio.franjas,
          personas: sel.personas ?? 1,
          direccion: horarioPrevio.direccion,
          mensaje: null,
          estado: data.autoAceptada ? 'horario_aceptado' : 'pendiente',
          transaccionId: data.transaccionId ?? null,
          monto: precio.total,
          nombrePlan: resumen.titulo,
          creadoEn: Date.now(),
        })
        setSolicitado(true)
        setAutoEstado('hecho')
      } catch {
        cargarManual()
      }
    })()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey, user, horarioPrevio, autoEstado, profesoresPersonal.length])

  // Ajustar filas si cambia la frecuencia seleccionada
  useEffect(() => {
    if (profesorSel && profesoresPersonal.length > 0) {
      const profesor = profesoresPersonal.find((p) => p.uid === profesorSel)
      if (profesor && filasHorario.length !== (sel.week ?? 1)) {
        setFilasHorario(inicializarFilas(profesor, sel.week ?? 1))
      }
    }
  }, [sel.week, profesorSel, profesoresPersonal, filasHorario.length])

  function goNext() {
    if (stepIdx < steps.length - 1) { setDir(1); setStepIdx((s) => s + 1) }
  }
  function goBack() {
    if (stepIdx > 0) { setDir(-1); setStepIdx((s) => s - 1) }
  }
  function pickTipo(tipo: TipoPlan) {
    setSel({ ...SELECCION_INICIAL, tipo })
    setAccionGrupo(null)
    setProfesorSel('')
    setFilasHorario([])
  }

  async function enviarSolicitudGuardada(saved: any) {
    setSolicitando(true)
    try {
      const { getAuth } = await import('firebase/auth')
      const idToken = await getAuth().currentUser?.getIdToken()
      if (!idToken) throw new Error('No autenticado')

      const res = await fetch('/api/personalizadas/solicitar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          profesorId: saved.profesorId,
          franjas: saved.franjas,
          direccion: saved.direccion,
          mensaje: saved.mensaje || undefined,
          seleccion: saved,
        }),
      })
      const data = await res.json()
      if (res.ok && data.solicitudId) {
        setSolicitudPersonal({
          id: data.solicitudId,
          solicitudId: data.solicitudId,
          alumnoId: user!.uid,
          nombreAlumno: displayName(user!),
          profesorId: saved.profesorId,
          franjas: saved.franjas,
          personas: saved.personas ?? 1,
          direccion: saved.direccion,
          mensaje: saved.mensaje || null,
          estado: data.autoAceptada ? 'horario_aceptado' : 'pendiente',
          transaccionId: data.transaccionId ?? null,
          monto: saved.monto,
          nombrePlan: saved.nombrePlan,
          creadoEn: Date.now(),
        })
        setSolicitado(true)
      }
    } catch (e) {
      console.error(e)
    } finally {
      setSolicitando(false)
    }
  }

  // Renueva reutilizando el plan anterior (grupo, horario, dirección,
  // profesor…): el servidor toma la selección de la suscripción previa y
  // crea la transacción; acá solo se salta al paso del comprobante.
  async function renovar(s: Suscripcion) {
    if (!s.seleccion) return
    setRenovandoId(s.id)
    setErrorRenovar(null)
    try {
      const { getAuth } = await import('firebase/auth')
      const idToken = await getAuth().currentUser?.getIdToken()
      if (!idToken) throw new Error('No autenticado')

      const res = await fetch('/api/transacciones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ renovarSuscripcionId: s.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'No se pudo renovar el plan')

      const accion: AccionGrupo = esPlanGrupal(s.seleccion.tipo, s.seleccion.personalId) ? 'adquirir' : null
      setSel(s.seleccion)
      setAccionGrupo(accion)
      setStepIdx(stepsFor(s.seleccion.tipo, s.seleccion.personalId, accion).length - 1)
      setTransaccionId(data.transaccionId)
      setSolicitado(true)
    } catch (err: any) {
      setErrorRenovar(err.message ?? 'No se pudo renovar el plan. Intenta de nuevo.')
    } finally {
      setRenovandoId(null)
    }
  }

  // Tarjetas "Renueva con un clic" — se muestran en la pantalla de plan
  // activo (cuando está por vencer) y al inicio del wizard (plan vencido).
  function tarjetasRenovar() {
    if (renovables.length === 0) return null
    return (
      <div className="space-y-4">
        <p className="label-caps text-[10px] text-[var(--color-primary-fixed)]">Renueva con un clic</p>
        {renovables.map((s) => {
          const sel = s.seleccion!
          const r = resumenPlan(sel)
          const p = calcularPrecio(sel, tarifasEfectivas)
          const venceDate = parseVencimiento(s.fecha_vencimiento)
          const vencido = s.estado !== 'activa' || s.fecha_vencimiento <= Date.now() || (sel.tipo !== 'virtual' && s.sesiones_restantes <= 0)
          const horario = sel.tipo === 'personal' && solicitudPersonal?.estado === 'aceptada' ? solicitudPersonal : null
          return (
            <Card key={s.id} padding="lg">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-lg font-black text-white uppercase tracking-tight">{s.nombre_plan || r.titulo}</p>
                  <p className="text-xs text-[var(--color-on-surface-variant)]/60 mt-1">
                    {r.subtitulo} · {p.detalleFrecuencia}
                  </p>
                </div>
                <span className={`label-caps text-[9px] shrink-0 ${vencido ? 'text-[var(--color-danger-crimson)]' : 'text-[var(--color-on-surface-variant)]/50'}`}>
                  {vencido ? 'Vencido' : 'Vence'} {venceDate?.toLocaleDateString('es-CO', { day: '2-digit', month: 'short' })}
                </span>
              </div>

              {horario ? (
                <div className="mt-4 space-y-1 border-t border-white/5 pt-3">
                  {(horario.franjas ?? []).map((f, i) => (
                    <p key={i} className="text-xs text-[var(--color-on-surface-variant)]/80 flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[13px] text-[var(--color-primary-fixed)]">event</span>
                      {DIAS[f.dow]}: {f.horaInicio} – {f.horaFin}
                    </p>
                  ))}
                  {horario.direccion && (
                    <p className="text-xs text-[var(--color-on-surface-variant)]/60 flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[13px]">location_on</span>
                      {horario.direccion}
                    </p>
                  )}
                </div>
              ) : r.horarios.length > 0 ? (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-white/5 pt-3">
                  {r.horarios.map((h) => (
                    <span key={h} className="label-caps text-[9px] px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[var(--color-on-surface-variant)]/80">{h}</span>
                  ))}
                </div>
              ) : null}

              <div className="mt-5 flex items-end justify-between gap-4">
                <span className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50">Total</span>
                <span className="font-display text-2xl font-black text-[var(--color-primary-fixed)] leading-none">
                  {p.disponible ? fmtCOP(p.total) : 'Por confirmar'}
                </span>
              </div>
              <Link href={`/dashboard/renovar?susc=${s.id}`} className="block mt-5">
                <Button fullWidth size="lg">
                  <span className="material-symbols-outlined text-[18px]">autorenew</span>
                  Renovar mismo plan
                </Button>
              </Link>
            </Card>
          )
        })}
        {errorRenovar && (
          <p className="text-xs text-[var(--color-danger-crimson)] text-center">{errorRenovar}</p>
        )}
      </div>
    )
  }

  async function cancelarSolicitudPersonal() {
    if (!solicitudPersonal) return
    setCancelandoSolicitud(true)
    try {
      const { getAuth } = await import('firebase/auth')
      const idToken = await getAuth().currentUser?.getIdToken()
      if (!idToken) throw new Error('No autenticado')

      const res = await fetch(`/api/personalizadas/${solicitudPersonal.id}/cancelar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error ?? 'No se pudo cancelar')
      }
      setSolicitudPersonal(null)
      setSolicitado(false)
      setTxPendienteId(null)
      setStepIdx(0)
    } catch (err: any) {
      alert(err.message ?? 'Error al cancelar la solicitud')
    } finally {
      setCancelandoSolicitud(false)
    }
  }

  async function solicitar() {
    if (!user) {
      const payloadGuardar: any = { ...sel }
      if (sel.tipo === 'personal') {
        const profesor = profesoresPersonal.find((p) => p.uid === profesorSel)
        if (profesor) {
          const franjasBody = filasHorario.map((fl) => {
            const f = profesor.franjas[fl.franjaIdx]
            return {
              dow: f.dow,
              horaInicio: fl.slot,
              horaFin: sumarMinutos(fl.slot, DURACION_PERSONALIZADA_MIN),
            }
          })
          payloadGuardar.profesorId = profesorSel
          payloadGuardar.franjas = franjasBody
          payloadGuardar.direccion = direccionHorario.trim()
          payloadGuardar.mensaje = mensajeHorario.trim()
          payloadGuardar.monto = precio.total
          payloadGuardar.nombrePlan = resumen.titulo
        }
      }
      try { localStorage.setItem(PENDIENTE_KEY, JSON.stringify(payloadGuardar)) } catch {}
      router.push('/registro')
      return
    }

    // Para Personalizado: la solicitud de horario va directamente al profesor
    if (sel.tipo === 'personal') {
      const profesor = profesoresPersonal.find((p) => p.uid === profesorSel)
      if (!profesor) {
        setErrorSolicitud('Debes seleccionar un profesor')
        return
      }
      const franjasBody = filasHorario.map((fl) => {
        const f = profesor.franjas[fl.franjaIdx]
        return {
          dow: f.dow,
          horaInicio: fl.slot,
          horaFin: sumarMinutos(fl.slot, DURACION_PERSONALIZADA_MIN),
        }
      })

      setSolicitando(true)
      setErrorSolicitud(null)
      try {
        const { getAuth } = await import('firebase/auth')
        const idToken = await getAuth().currentUser?.getIdToken()
        if (!idToken) throw new Error('No autenticado')

        const res = await fetch('/api/personalizadas/solicitar', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            profesorId: profesorSel,
            franjas: franjasBody,
            direccion: direccionHorario.trim(),
            mensaje: mensajeHorario.trim() || undefined,
            seleccion: sel,
          }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error ?? 'Error al enviar la solicitud')

        setSolicitudPersonal({
          id: data.solicitudId,
          solicitudId: data.solicitudId,
          alumnoId: user.uid,
          nombreAlumno: displayName(user),
          profesorId: profesorSel,
          franjas: franjasBody,
          personas: sel.personas ?? 1,
          direccion: direccionHorario.trim(),
          mensaje: mensajeHorario.trim() || null,
          estado: data.autoAceptada ? 'horario_aceptado' : 'pendiente',
          transaccionId: data.transaccionId ?? null,
          monto: precio.total,
          nombrePlan: resumen.titulo,
          creadoEn: Date.now(),
        })
        setSolicitado(true)
      } catch (err: any) {
        setErrorSolicitud(err.message ?? 'No se pudo enviar la solicitud. Intenta de nuevo.')
      } finally {
        setSolicitando(false)
      }
      return
    }

    // Evita mandar una solicitud condenada a chocar con un plan que ya
    // tiene activo de la MISMA sub-modalidad exacta (ej. ya tiene
    // Natación personalizada y está tratando de comprarla otra vez) —
    // no bloquea agregar un tipo/combinación distinta (ej. ya tiene
    // Natación y quiere agregar Actividad física).
    if (sel.tipo && tieneSubModalidad(user, { tipo: sel.tipo, personalId: sel.personalId, combinacionId: sel.combinacionId })) {
      setErrorSolicitud('Ya tienes un plan activo de este mismo tipo — elige otra combinación o modalidad.')
      return
    }

    setSolicitando(true)
    setErrorSolicitud(null)
    try {
      // Importamos auth de Firebase para obtener el ID token del usuario actual
      const { getAuth } = await import('firebase/auth')
      const idToken = await getAuth().currentUser?.getIdToken()
      if (!idToken) throw new Error('No autenticado')

      const res = await fetch('/api/transacciones', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`,
        },
        body: JSON.stringify({ seleccion: sel }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Error al enviar la solicitud')

      setTransaccionId(data.transaccionId)
      setSolicitado(true)
    } catch (err: any) {
      setErrorSolicitud(err.message ?? 'No se pudo enviar la solicitud. Intenta de nuevo.')
    } finally {
      setSolicitando(false)
    }
  }

  async function unirse() {
    const codigo = codigoUnirse.trim()
    if (!codigo) return

    if (!user) {
      try {
        localStorage.setItem(PENDIENTE_KEY, JSON.stringify(sel))
        localStorage.setItem(PENDIENTE_UNIRSE_KEY, codigo)
        if (sel.tipo === 'vacaciones') localStorage.setItem(PENDIENTE_UNIRSE_NINOS_KEY, String(ninosUnirse))
      } catch {}
      router.push('/registro')
      return
    }

    setUniendo(true)
    setErrorUnirse(null)
    try {
      const { getAuth } = await import('firebase/auth')
      const idToken = await getAuth().currentUser?.getIdToken()
      if (!idToken) throw new Error('No autenticado')

      const res = await fetch('/api/grupos-personalizados/unirse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify(
          sel.tipo === 'vacaciones' ? { codigo, ninos: ninosUnirse } : { codigo },
        ),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'No se pudo unir al grupo')
      // El listener de useAuth() escucha usuarios/{uid} en tiempo real —
      // en cuanto la API actualice suscripcionesActivas, este mismo
      // componente pasa solo a la pantalla "plan activo" con el grupo ya
      // cargado (agregandoOtro se resetea para que el gate no lo tape).
      setAgregandoOtro(false)
    } catch (err: any) {
      setErrorUnirse(err.message ?? 'No se pudo unir al grupo. Intenta de nuevo.')
      setUniendo(false)
    }
  }

  if (loading || checkingPendiente || redirigirARenovar) {
    return (
      <div className="min-h-dvh flex items-center justify-center" style={{ background: '#050505' }}>
        <Spinner size="lg" />
      </div>
    )
  }

  // Ya tiene alguna suscripción activa — muestra resumen y bloquea el
  // wizard, salvo que haya pedido explícitamente agregar OTRO plan
  // (agregandoOtro). El alumno puede tener varias a la vez (ej. natación
  // personalizada + actividad física); se titula con la que más urge
  // (vence más pronto) y el resto se lista compacto debajo.
  const suscActiva = planesActivosEfecto.find((s) => s.suscripcionId === suscIdPrimario)
  const otrosPlanesActivos = planesActivosEfecto.filter((p) => p.suscripcionId !== suscIdPrimario)
  if (suscActiva && !solicitado && !agregandoOtro) {
    const venceDate = parseVencimiento(suscActiva.fechaVencimiento)
    const vence = venceDate?.toLocaleDateString('es-CO', { day: '2-digit', month: 'long', year: 'numeric' })
    const hoy = Date.now()
    const diasRestantes = venceDate
      ? Math.max(0, Math.ceil((venceDate.getTime() - hoy) / 86_400_000))
      : null

    const totalSesiones = suscripcionDetalle?.sesiones_compradas
      ?? (suscActiva.sesionesRestantes + (user?.estadisticas?.clasesAsistidas ?? 0))
    const restantes = suscActiva.sesionesRestantes
    const usadas = Math.max(0, totalSesiones - restantes)
    const pctSesiones = totalSesiones > 0 ? Math.min(100, Math.round((usadas / totalSesiones) * 100)) : 0

    const compraDate = parseVencimiento(suscripcionDetalle?.fecha_compra)
    const duracionTotalMs = compraDate && venceDate ? venceDate.getTime() - compraDate.getTime() : 0
    const transcurridoMs = compraDate ? Math.max(0, hoy - compraDate.getTime()) : 0
    const pctTiempo = duracionTotalMs > 0 ? Math.min(100, Math.round((transcurridoMs / duracionTotalMs) * 100)) : 0

    const asistidas = user?.estadisticas?.clasesAsistidas ?? 0
    const reservadas = user?.estadisticas?.clasesReservadas ?? 0
    const tasa = user?.estadisticas?.tasaAsistencia ?? 0

    const vencePronto = diasRestantes !== null && diasRestantes <= 7
    const tono = vencePronto ? 'danger' : 'primary'

    return (
      <div className="relative min-h-dvh flex flex-col">
        <WaterBackground />
        <header className="relative z-10 h-20 px-5 md:px-10 flex items-center justify-between shrink-0" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
          <FarosWordmark size="sm" />
          <Link href="/dashboard" aria-label="Volver al dashboard"
            className="w-11 h-11 rounded-full border border-white/10 bg-white/5 flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-white hover:border-white/25 transition-colors duration-200"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </Link>
        </header>

        <main className="relative z-10 flex-1 px-5 md:px-10 pb-16 pt-4">
          <div className="w-full max-w-3xl mx-auto space-y-8">

            {/* ── Encabezado ── */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: EASE }}
            >
              <p className="label-caps text-[var(--color-primary-fixed)] mb-3 tracking-[0.3em]">Tu plan activo</p>
              <h2 className="font-display text-3xl md:text-5xl font-black text-white leading-none tracking-tighter uppercase mb-3">
                {suscActiva.nombrePlan}
              </h2>
              <div className="flex items-center gap-2 text-xs text-[var(--color-on-surface-variant)]/60">
                <span className="w-2 h-2 rounded-full bg-[var(--color-success-emerald)] shadow-[0_0_10px_currentColor]" />
                <span className="label-caps tracking-[0.15em]">Activo</span>
              </div>
            </motion.div>

            {/* ── KPIs principales ── */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1, ease: EASE }}
              className="grid grid-cols-1 md:grid-cols-2 gap-4"
            >
              {/* Sesiones restantes con barra de progreso */}
              <Card padding="lg">
                <div className="flex items-center justify-between mb-4">
                  <span className="material-symbols-outlined text-[22px] text-[var(--color-primary-fixed)]">event_available</span>
                  <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">Sesiones</span>
                </div>
                <div className="flex items-baseline gap-2 mb-1">
                  <span className="font-display text-5xl font-black text-white leading-none">{restantes}</span>
                  <span className="text-sm text-[var(--color-on-surface-variant)]/50">/ {totalSesiones}</span>
                </div>
                <p className="text-xs text-[var(--color-on-surface-variant)]/60 mb-4">
                  {usadas} usadas · {restantes} disponibles
                </p>
                <div className="h-1.5 rounded-full bg-white/8 overflow-hidden">
                  <motion.div
                    className="h-full rounded-full bg-[var(--color-primary-fixed)] shadow-[0_0_12px_rgba(230,255,0,0.5)]"
                    initial={{ width: 0 }}
                    animate={{ width: `${pctSesiones}%` }}
                    transition={{ duration: 0.8, delay: 0.3, ease: EASE }}
                  />
                </div>
              </Card>

              {/* Vencimiento con días restantes */}
              <Card padding="lg">
                <div className="flex items-center justify-between mb-4">
                  <span className={`material-symbols-outlined text-[22px] ${
                    tono === 'danger' ? 'text-[var(--color-danger-crimson)]' : 'text-[var(--color-primary-fixed)]'
                  }`}>schedule</span>
                  <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">Vencimiento</span>
                </div>
                <div className="flex items-baseline gap-2 mb-1">
                  <span className={`font-display text-5xl font-black leading-none ${
                    tono === 'danger' ? 'text-[var(--color-danger-crimson)]' : 'text-white'
                  }`}>
                    {diasRestantes ?? '—'}
                  </span>
                  <span className="text-sm text-[var(--color-on-surface-variant)]/50">días</span>
                </div>
                <p className="text-xs text-[var(--color-on-surface-variant)]/60 mb-4">
                  {vence ? `Vence el ${vence}` : 'Fecha no disponible'}
                </p>
                {duracionTotalMs > 0 && (
                  <div className="h-1.5 rounded-full bg-white/8 overflow-hidden">
                    <motion.div
                      className={`h-full rounded-full ${
                        tono === 'danger'
                          ? 'bg-[var(--color-danger-crimson)]'
                          : 'bg-white/40'
                      }`}
                      initial={{ width: 0 }}
                      animate={{ width: `${pctTiempo}%` }}
                      transition={{ duration: 0.8, delay: 0.4, ease: EASE }}
                    />
                  </div>
                )}
              </Card>
            </motion.div>

            {/* ── Aprovechamiento ── */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.18, ease: EASE }}
            >
              <Card padding="lg">
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50 mb-1">Aprovechamiento del plan</p>
                    <h3 className="font-display text-xl font-extrabold text-white uppercase tracking-tight">
                      {tasa >= 80 ? 'Excelente ritmo' : tasa >= 50 ? 'Vas bien' : tasa > 0 ? 'Ponle el pecho' : 'Sin registros aún'}
                    </h3>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-4xl font-black text-[var(--color-primary-fixed)] leading-none">
                      {Math.round(tasa * 100)}%
                    </p>
                    <p className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 mt-1">Asistencia</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-6 pt-6 border-t border-white/5">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="material-symbols-outlined text-[16px] text-[var(--color-success-emerald)]">check_circle</span>
                      <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/60">Clases hechas</span>
                    </div>
                    <p className="font-display text-2xl font-black text-white">{asistidas}</p>
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="material-symbols-outlined text-[16px] text-white/40">calendar_month</span>
                      <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/60">Reservadas</span>
                    </div>
                    <p className="font-display text-2xl font-black text-white">{reservadas}</p>
                  </div>
                </div>
              </Card>
            </motion.div>

            {/* ── Grupo compartido (pareja/familia/reducido) ── */}
            {suscActiva.grupoId && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.24, ease: EASE }}
              >
                <GrupoPersonalizado grupoId={suscActiva.grupoId} esJefe={!!suscActiva.esJefeGrupo} />
              </motion.div>
            )}

            {/* ── Otros planes activos — el hero de arriba solo titula el
                que vence más pronto; si tiene más (ej. natación
                personalizada + actividad física a la vez), se listan
                acá compactos. ── */}
            {otrosPlanesActivos.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.2, ease: EASE }}
                className="space-y-3"
              >
                <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50">También tienes activo</p>
                {otrosPlanesActivos.map((p) => (
                  <Card key={p.suscripcionId} padding="lg">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-display text-lg font-black text-white">{p.nombrePlan}</p>
                        <p className="text-xs text-[var(--color-on-surface-variant)]/60 mt-1">
                          {p.sesionesRestantes} sesiones restantes
                        </p>
                      </div>
                      <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">
                        Vence {parseVencimiento(p.fechaVencimiento)?.toLocaleDateString('es-CO', { day: '2-digit', month: 'short' })}
                      </span>
                    </div>
                  </Card>
                ))}
              </motion.div>
            )}

            {/* ── Aviso vencimiento cercano ── */}
            {vencePronto && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.28, ease: EASE }}
                className="rounded-2xl border border-[rgba(239,68,68,0.25)] bg-[rgba(239,68,68,0.06)] p-5 flex items-center gap-4"
              >
                <span className="material-symbols-outlined text-[22px] text-[var(--color-danger-crimson)] shrink-0">warning</span>
                <div className="flex-1 min-w-0">
                  <p className="font-display font-black text-white text-sm">Tu plan vence pronto</p>
                  <p className="text-xs text-[var(--color-on-surface-variant)]/60 mt-0.5">
                    Extiéndelo abajo con un clic: mantiene tu mismo plan, horario y lugar sin perder tus días actuales.
                  </p>
                </div>
              </motion.div>
            )}

            {/* ── Acción ── */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.35, ease: EASE }}
              className="space-y-3"
            >
              {(suscActiva.esJefeGrupo !== false || !suscActiva.grupoId || suscActiva.tipo !== 'personal') && (
                <Link href={`/dashboard/renovar?susc=${suscActiva.suscripcionId}`} className="block">
                  <Button size="lg" fullWidth>
                    <span className="material-symbols-outlined text-[18px]">autorenew</span>
                    Renovar y extender mi plan
                  </Button>
                </Link>
              )}
              <Button
                variant="outline" size="lg" fullWidth
                onClick={() => { setSel(SELECCION_INICIAL); setAccionGrupo(null); setStepIdx(0); setAgregandoOtro(true) }}
              >
                <span className="material-symbols-outlined text-[18px]">add</span>
                Adquirir otro plan adicional
              </Button>
              <Link href="/dashboard" className="block">
                <Button variant="ghost" size="lg" fullWidth>
                  <span className="material-symbols-outlined text-[18px]">arrow_back</span>
                  Volver al dashboard
                </Button>
              </Link>
            </motion.div>
          </div>
        </main>
      </div>
    )
  }

  // Tx con comprobante ya subido — esperando aprobación del admin
  if (txEnRevision) {
    return (
      <div className="relative min-h-dvh flex flex-col">
        <WaterBackground />
        <header className="relative z-10 h-20 px-5 md:px-10 flex items-center justify-between shrink-0" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
          <FarosWordmark size="sm" />
          <Link href="/dashboard" aria-label="Volver al dashboard"
            className="w-11 h-11 rounded-full border border-white/10 bg-white/5 flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-white hover:border-white/25 transition-colors duration-200"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </Link>
        </header>
        <main className="relative z-10 flex-1 flex items-center justify-center px-5 md:px-10 pb-10">
          <div className="w-full max-w-md text-center">
            <span className="w-20 h-20 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mx-auto mb-7">
              <span className="material-symbols-outlined text-[40px] text-[var(--color-on-surface-variant)]/60">pending_actions</span>
            </span>
            <h2 className="font-display text-2xl font-black text-white uppercase tracking-tight mb-4">
              Pago en revisión
            </h2>
            <p className="text-sm text-[var(--color-on-surface-variant)]/70 leading-relaxed mb-8">
              Ya enviaste tu comprobante. La administración lo está revisando y te notificará cuando tu plan esté activo.
            </p>
            <Link href="/dashboard">
              <Button variant="outline" size="lg" fullWidth>Volver al dashboard</Button>
            </Link>
          </div>
        </main>
      </div>
    )
  }

  // Solicitud personalizada en revisión (el profesor aún no la acepta)
  if (solicitudPersonal && solicitudPersonal.estado === 'pendiente' && !agregandoOtro) {
    const profObj = profesoresPersonal.find((p) => p.uid === solicitudPersonal.profesorId)
    const nombreProfesor = profObj?.nombre ?? 'Tu profesor'

    return (
      <div className="relative min-h-dvh flex flex-col">
        <WaterBackground />
        <header className="relative z-10 h-20 px-5 md:px-10 flex items-center justify-between shrink-0" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
          <FarosWordmark size="sm" />
          <Link href="/dashboard" aria-label="Volver al dashboard"
            className="w-11 h-11 rounded-full border border-white/10 bg-white/5 flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-white hover:border-white/25 transition-colors duration-200"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </Link>
        </header>
        <main className="relative z-10 flex-1 flex items-center justify-center px-5 md:px-10 pb-12">
          <div className="w-full max-w-lg">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE }}
              className="rounded-[2rem] liquid-glass p-8 md:p-10 text-center"
            >
              <span className="w-20 h-20 rounded-full bg-[rgba(230,255,0,0.1)] border border-[rgba(230,255,0,0.25)] flex items-center justify-center mx-auto mb-6 shadow-[0_0_24px_rgba(230,255,0,0.15)]">
                <span className="material-symbols-outlined text-[38px] text-[var(--color-primary-fixed)]">hourglass_top</span>
              </span>
              <span className="label-caps text-[10px] text-[var(--color-primary-fixed)]">Solicitud en curso</span>
              <h2 className="font-display text-2xl md:text-3xl font-black text-white uppercase tracking-tight mt-2 mb-3">
                Horario en revisión
              </h2>
              <p className="text-sm text-[var(--color-on-surface-variant)]/70 max-w-md mx-auto mb-8 leading-relaxed">
                Le hemos enviado tu propuesta de horario a <span className="text-white font-bold">{nombreProfesor}</span>.
                No pagarás nada hasta que el profesor confirme la disponibilidad.
              </p>

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-left mb-8 space-y-3.5">
                <div className="flex items-center justify-between border-b border-white/5 pb-3">
                  <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">Plan</span>
                  <span className="font-display font-bold text-white text-sm">{solicitudPersonal.nombrePlan || 'Personalizado'}</span>
                </div>
                <div className="flex items-center justify-between border-b border-white/5 pb-3">
                  <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">Profesor</span>
                  <div className="flex items-center gap-2">
                    {profObj?.foto_perfil && (
                      <img src={profObj.foto_perfil} alt={nombreProfesor} className="w-6 h-6 rounded-full object-cover" />
                    )}
                    <span className="text-sm text-white font-medium">{nombreProfesor}</span>
                  </div>
                </div>
                <div>
                  <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 block mb-1.5">Horarios propuestos</span>
                  <div className="space-y-1">
                    {(solicitudPersonal.franjas ?? []).map((f, i) => (
                      <p key={i} className="text-xs text-[var(--color-on-surface-variant)]/80 flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[14px] text-[var(--color-primary-fixed)]">schedule</span>
                        {DIAS[f.dow]}: {f.horaInicio} – {f.horaFin}
                      </p>
                    ))}
                  </div>
                </div>
                {solicitudPersonal.direccion && (
                  <div className="border-t border-white/5 pt-3">
                    <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 block mb-1">Dirección</span>
                    <p className="text-xs text-[var(--color-on-surface-variant)]/80 flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[14px] text-[var(--color-on-surface-variant)]/60">location_on</span>
                      {solicitudPersonal.direccion}
                    </p>
                  </div>
                )}
                {solicitudPersonal.monto != null && (
                  <div className="flex items-center justify-between border-t border-white/5 pt-3">
                    <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">Valor del plan</span>
                    <span className="font-display font-black text-[var(--color-primary-fixed)] text-base">{fmtCOP(solicitudPersonal.monto)}</span>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <Link href="/dashboard">
                  <Button fullWidth size="lg">Volver al dashboard</Button>
                </Link>
                <button
                  type="button"
                  onClick={cancelarSolicitudPersonal}
                  disabled={cancelandoSolicitud}
                  className="w-full text-center label-caps text-[10px] text-[var(--color-danger-crimson)]/80 hover:text-[var(--color-danger-crimson)] transition-colors py-2"
                >
                  {cancelandoSolicitud ? 'Cancelando solicitud…' : 'Cancelar solicitud de horario'}
                </button>
              </div>
            </motion.div>
          </div>
        </main>
      </div>
    )
  }

  // Solicitud personalizada con horario aceptado por el profesor: pedir pago y comprobante
  if (solicitudPersonal && solicitudPersonal.estado === 'horario_aceptado' && !comprobanteUrl && !txEnRevision) {
    const profObj = profesoresPersonal.find((p) => p.uid === solicitudPersonal.profesorId)
    const nombreProfesor = profObj?.nombre ?? 'Tu profesor'
      const txIdEfectiva = txPendienteId || ''

    return (
      <div className="relative min-h-dvh flex flex-col">
        <WaterBackground />
        <header className="relative z-10 h-20 px-5 md:px-10 flex items-center justify-between shrink-0" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
          <FarosWordmark size="sm" />
          <Link href="/dashboard" aria-label="Volver al dashboard"
            className="w-11 h-11 rounded-full border border-white/10 bg-white/5 flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-white hover:border-white/25 transition-colors duration-200"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </Link>
        </header>
        <main className="relative z-10 flex-1 flex items-center justify-center px-5 md:px-10 pb-12">
          <div className="w-full max-w-xl">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE }}
            >
              <div className="text-center mb-8">
                <span className="w-16 h-16 rounded-full bg-[rgba(16,185,129,0.15)] border border-[rgba(16,185,129,0.35)] flex items-center justify-center mx-auto mb-4 text-[var(--color-success-emerald)] shadow-[0_0_24px_rgba(16,185,129,0.2)]">
                  <span className="material-symbols-outlined text-[32px]">check_circle</span>
                </span>
                <span className="label-caps text-[10px] text-[var(--color-success-emerald)]">¡Horario aceptado!</span>
                <h1 className="font-display text-[clamp(1.75rem,5vw,2.5rem)] font-black text-white uppercase tracking-tighter leading-tight mt-2 mb-3">
                  Sube tu comprobante de pago
                </h1>
                <p className="text-sm text-[var(--color-on-surface-variant)]/70 max-w-md mx-auto leading-relaxed">
                  <span className="text-white font-bold">{nombreProfesor}</span> aceptó tu horario propuesto.
                  Realiza la transferencia y adjunta tu comprobante para activar tus clases.
                </p>
              </div>

              {/* Resumen del horario confirmado */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 mb-8 space-y-3">
                <div className="flex items-center justify-between border-b border-white/5 pb-2.5">
                  <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">Plan confirmado</span>
                  <span className="font-display font-bold text-white text-sm">{solicitudPersonal.nombrePlan || 'Personalizado'}</span>
                </div>
                <div className="flex items-center justify-between border-b border-white/5 pb-2.5">
                  <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">Profesor</span>
                  <span className="text-sm text-white font-medium">{nombreProfesor}</span>
                </div>
                <div>
                  <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 block mb-1">Horario reservado</span>
                  {(solicitudPersonal.franjas ?? []).map((f, i) => (
                    <p key={i} className="text-xs text-[var(--color-on-surface-variant)]/80 flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[13px] text-[var(--color-success-emerald)]">event</span>
                      {DIAS[f.dow]}: {f.horaInicio} – {f.horaFin}
                    </p>
                  ))}
                </div>
                {solicitudPersonal.direccion && (
                  <div className="border-t border-white/5 pt-2.5">
                    <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 block mb-1">Dirección</span>
                    <p className="text-xs text-[var(--color-on-surface-variant)]/80">{solicitudPersonal.direccion}</p>
                  </div>
                )}
                {solicitudPersonal.monto != null && (
                  <div className="flex items-center justify-between border-t border-white/5 pt-2.5">
                    <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">Valor a transferir</span>
                    <span className="font-display font-black text-[var(--color-primary-fixed)] text-lg">{fmtCOP(solicitudPersonal.monto)}</span>
                  </div>
                )}
              </div>

              {txIdEfectiva ? (
                <SubirComprobante
                  transaccionId={txIdEfectiva}
                  uid={user!.uid}
                  nombreUsuario={displayName(user!)}
                  monto={solicitudPersonal.monto ?? txPendienteMonto ?? undefined}
                  nombrePlan={solicitudPersonal.nombrePlan ?? txPendienteNombrePlan ?? undefined}
                  onSubido={(url) => { setComprobanteUrl(url); setTxPendienteId(null) }}
                />
              ) : (
                <div className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
                  <Spinner size="md" />
                  <p className="text-xs text-[var(--color-on-surface-variant)]/60 mt-3">Generando orden de pago…</p>
                </div>
              )}

              <div className="text-center mt-6">
                <button
                  type="button"
                  onClick={cancelarSolicitudPersonal}
                  disabled={cancelandoSolicitud}
                  className="label-caps text-[10px] text-[var(--color-danger-crimson)]/80 hover:text-[var(--color-danger-crimson)] transition-colors"
                >
                  {cancelandoSolicitud ? 'Cancelando…' : 'Cancelar esta solicitud'}
                </button>
              </div>
            </motion.div>
          </div>
        </main>
      </div>
    )
  }

  // Tx pendiente sin comprobante detectada al abrir la página
  if (txPendienteId && !comprobanteUrl) {
    return (
      <div className="relative min-h-dvh flex flex-col">
        <WaterBackground />
        <header className="relative z-10 h-20 px-5 md:px-10 flex items-center justify-between shrink-0" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
          <FarosWordmark size="sm" />
          <Link href="/dashboard" aria-label="Volver al dashboard"
            className="w-11 h-11 rounded-full border border-white/10 bg-white/5 flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-white hover:border-white/25 transition-colors duration-200"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </Link>
        </header>
        <main className="relative z-10 flex-1 flex items-center justify-center px-5 md:px-10 pb-10">
          <div className="w-full max-w-xl">
            <span className="label-caps text-[10px] text-[var(--color-primary-fixed)]">Último paso</span>
            <h1 className="font-display text-[clamp(1.75rem,5vw,2.5rem)] font-black text-white uppercase tracking-tighter leading-tight mt-2 mb-3">
              Sube tu comprobante
            </h1>
            <p className="text-sm text-[var(--color-on-surface-variant)]/70 mb-8 leading-relaxed">
              Ya tienes una solicitud de plan en revisión. Adjunta el comprobante de tu transferencia para que administración pueda aprobarla.
            </p>
            <SubirComprobante
              transaccionId={txPendienteId}
              uid={user!.uid}
              nombreUsuario={displayName(user!)}
              monto={txPendienteMonto ?? undefined}
              nombrePlan={txPendienteNombrePlan ?? undefined}
              onSubido={(url) => { setComprobanteUrl(url); setTxPendienteId(null) }}
            />
          </div>
        </main>
      </div>
    )
  }

  // Éxito después de subir comprobante (desde tx pendiente detectada en mount)
  if (comprobanteUrl && !solicitado) {
    return (
      <div className="relative min-h-dvh flex items-center justify-center" style={{ background: '#050505' }}>
        <WaterBackground />
        <div className="relative z-10 text-center px-6 max-w-sm">
          <motion.span
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.5, ease: [0.34, 1.4, 0.64, 1] }}
            className="w-20 h-20 rounded-full bg-[var(--color-primary-fixed)] text-black flex items-center justify-center mx-auto mb-7"
          >
            <span className="material-symbols-outlined text-[40px]">check</span>
          </motion.span>
          <h2 className="font-display text-2xl font-black text-white uppercase tracking-tight mb-4">
            ¡Comprobante enviado!
          </h2>
          <p className="text-sm text-[var(--color-on-surface-variant)]/70 mb-9 leading-relaxed">
            Administración revisará el pago y activará tu plan pronto.
          </p>
          <Link href="/dashboard"><Button fullWidth size="lg">Volver al inicio</Button></Link>
        </div>
      </div>
    )
  }

  const totalSteps = steps.length
  const progress = ((stepIdx + 1) / totalSteps) * 100

  return (
    <div className="relative min-h-dvh flex flex-col">
      <WaterBackground />

      {/* ── Top bar ── */}
      <header className="relative z-10 h-20 px-5 md:px-10 flex items-center justify-between shrink-0" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <FarosWordmark size="sm" />
        <Link
          href="/dashboard"
          aria-label="Salir del flujo"
          className="w-11 h-11 rounded-full border border-white/10 bg-white/5 flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-white hover:border-white/25 transition-colors duration-200"
        >
          <span className="material-symbols-outlined text-[20px]">close</span>
        </Link>
      </header>

      {/* ── Progreso ── */}
      <div className="relative z-10 px-5 md:px-10 pt-2 pb-2 shrink-0">
        <div className="max-w-xl mx-auto">
          <div className="flex items-center justify-between mb-2.5">
            <span className="label-caps text-[10px] text-[var(--color-primary-fixed)]">Paso {stepIdx + 1} de {totalSteps}</span>
            <span className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50">Arma tu plan</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/8 overflow-hidden">
            <motion.div
              className="h-full rounded-full bg-[var(--color-primary-fixed)] shadow-[0_0_12px_rgba(230,255,0,0.5)]"
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.4, ease: EASE }}
            />
          </div>
        </div>
      </div>

      {/* ── Contenido del paso (centrado verticalmente) ── */}
      <main className="relative z-10 flex-1 overflow-y-auto flex flex-col px-5 md:px-10">
        <div className="w-full max-w-xl mx-auto my-auto pt-4 pb-10">
          <motion.div
            key={stepKey}
            initial={{ opacity: 0, x: dir * 36 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.35, ease: EASE }}
          >
            <h1 className="font-display text-[clamp(1.75rem,5vw,2.5rem)] font-black text-white uppercase tracking-tighter leading-tight mb-14">
              {STEP_TITULO[stepKey]}
            </h1>

            {/* PASO: TIPO */}
            {stepKey === 'tipo' && (
              <div className="space-y-6">
                {renovables.length > 0 && (
                  <>
                    {tarjetasRenovar()}
                    <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50 pt-4">
                      O arma un plan nuevo
                    </p>
                  </>
                )}
                {tiposDinamicos.map((t) => (
                  <ChoiceCard
                    key={t.id}
                    selected={sel.tipo === t.id}
                    onClick={() => pickTipo(t.id)}
                    icon={t.icon}
                    title={t.nombre}
                    desc={t.desc}
                    expand={<Bullets items={t.detalle} />}
                  />
                ))}
              </div>
            )}

            {/* PASO: GRUPO */}
            {stepKey === 'grupo' && (
              <div className="space-y-6">
                {gruposGrupalEfectivos.map((g) => (
                  <ChoiceCard
                    key={g.id}
                    selected={sel.grupoId === g.id}
                    onClick={() => setSel((s) => ({ ...s, grupoId: g.id }))}
                    disabled={g.lleno}
                    icon="location_on"
                    title={g.nombre}
                    meta={
                      <div className="flex flex-wrap gap-2 mt-3">
                        {g.horarios.map((h) => (
                          <span key={h} className="label-caps text-[9px] px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[var(--color-on-surface-variant)]/70">
                            {h}
                          </span>
                        ))}
                        {!g.disponible && (
                          <span className="label-caps text-[9px] px-2.5 py-1 rounded-full bg-[rgba(239,68,68,0.12)] text-[var(--color-danger-crimson)]">
                            Cupos por confirmar
                          </span>
                        )}
                        {g.disponible && g.lleno && (
                          <span className="label-caps text-[9px] px-2.5 py-1 rounded-full bg-[rgba(239,68,68,0.12)] text-[var(--color-danger-crimson)]">
                            Grupo lleno
                          </span>
                        )}
                      </div>
                    }
                    expand={
                      <div className="space-y-4">
                        <DatoRow icon="stairs" label="Nivel" value={g.nivel} />
                        <DatoRow icon="event_seat" label="Cupos" value={g.cupos} />
                        <DatoRow icon="sports" label="Coach" value={g.coach} />
                      </div>
                    }
                  />
                ))}
              </div>
            )}

            {/* PASO: CONJUNTO — grupo con horario fijo por sede, igual que
                Grupal, pero combina natación con otra disciplina */}
            {stepKey === 'conjunto' && (
              <div className="space-y-6">
                {gruposConjuntoEfectivos.length === 0 ? (
                  <p className="text-sm text-[var(--color-on-surface-variant)]/50 text-center py-10">
                    No hay grupos de conjuntos disponibles por ahora.
                  </p>
                ) : gruposConjuntoEfectivos.map((g) => {
                  const combinacion = COMBINACIONES.find((c) => c.id === g.combinacionId)
                  return (
                    <ChoiceCard
                      key={g.id}
                      selected={sel.grupoId === g.id}
                      onClick={() => setSel((s) => ({ ...s, grupoId: g.id }))}
                      disabled={g.lleno}
                      icon="join_inner"
                      title={g.nombre}
                      desc={combinacion ? combinacion.nombre : undefined}
                      meta={
                        <div className="flex flex-wrap gap-2 mt-3">
                          {g.horarios.map((h) => (
                            <span key={h} className="label-caps text-[9px] px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[var(--color-on-surface-variant)]/70">
                              {h}
                            </span>
                          ))}
                          {!g.disponible && (
                            <span className="label-caps text-[9px] px-2.5 py-1 rounded-full bg-[rgba(239,68,68,0.12)] text-[var(--color-danger-crimson)]">
                              Cupos por confirmar
                            </span>
                          )}
                          {g.disponible && g.lleno && (
                            <span className="label-caps text-[9px] px-2.5 py-1 rounded-full bg-[rgba(239,68,68,0.12)] text-[var(--color-danger-crimson)]">
                              Grupo lleno
                            </span>
                          )}
                        </div>
                      }
                      expand={
                        <div className="space-y-4">
                          <DatoRow icon="join_inner" label="Combina" value={combinacion?.nombre ?? '—'} />
                          <DatoRow icon="stairs" label="Nivel" value={g.nivel} />
                          <DatoRow icon="event_seat" label="Cupos" value={g.cupos} />
                          <DatoRow icon="sports" label="Coach" value={g.coach} />
                        </div>
                      }
                    />
                  )
                })}
              </div>
            )}

            {/* PASO: PERSONAL */}
            {stepKey === 'personal' && (
              <div className="space-y-6">
                {PERSONALES.map((p) => (
                  <ChoiceCard
                    key={p.id}
                    selected={sel.personalId === p.id}
                    onClick={() => { setSel((s) => ({ ...s, personalId: p.id, personas: p.personasMin, combinacionId: null })); setAccionGrupo(null) }}
                    icon={p.porPersona ? 'group' : 'person'}
                    title={p.nombre}
                    desc={p.desc}
                    expand={<Bullets items={p.incluye} />}
                  />
                ))}
              </div>
            )}

            {/* PASO: ACCIÓN — Adquirir plan o Unirme a Plan (pareja/familia/
                reducido, o Vacaciones) */}
            {stepKey === 'accion' && !necesitaCuenta && (
              <div className="space-y-6">
                <ChoiceCard
                  selected={accionGrupo === 'adquirir'}
                  onClick={() => setAccionGrupo('adquirir')}
                  icon="shopping_bag"
                  title="Adquirir plan"
                  desc={sel.tipo === 'vacaciones'
                    ? 'Lo compras tú y quedas como jefe del grupo, con un código para que otros padres inscriban a sus niños.'
                    : 'Lo compras tú y quedas como jefe del grupo, con un código para invitar a los demás.'}
                />
                <ChoiceCard
                  selected={accionGrupo === 'unirse'}
                  onClick={() => { setAccionGrupo('unirse'); setErrorUnirse(null) }}
                  icon="group_add"
                  title="Unirme a Plan"
                  desc="Alguien ya compró este plan — entra gratis con el código que te compartió."
                />

                {accionGrupo === 'unirse' && (
                  <div className="rounded-3xl border border-white/20 bg-[rgba(255,255,255,0.04)] p-7 space-y-4">
                    <Input
                      label="Código del grupo"
                      placeholder="Ej. F7K2QX"
                      maxLength={6}
                      value={codigoUnirse}
                      onChange={(e) => setCodigoUnirse(e.target.value.toUpperCase())}
                      autoCapitalize="characters"
                    />
                    {sel.tipo === 'vacaciones' && (
                      <div className="pt-2">
                        <p className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 mb-4 text-center">
                          ¿Cuántos de tus niños vas a inscribir?
                        </p>
                        <Contador
                          value={ninosUnirse}
                          min={1}
                          max={10}
                          onChange={setNinosUnirse}
                          sufijo={ninosUnirse === 1 ? 'niño' : 'niños'}
                        />
                      </div>
                    )}
                    <Button
                      fullWidth size="lg" onClick={unirse}
                      loading={uniendo} disabled={uniendo || !codigoUnirse.trim()}
                    >
                      {user ? 'Entrar con código' : 'Continuar'}
                    </Button>
                    {errorUnirse && (
                      <p className="text-xs text-[var(--color-danger-crimson)] text-center">{errorUnirse}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* PASO: COMBINACIÓN — disciplina, cruzada con la modalidad ya elegida */}
            {stepKey === 'combinacion' && (
              <div className="space-y-6">
                {COMBINACIONES.map((c) => (
                  <ChoiceCard
                    key={c.id}
                    selected={sel.combinacionId === c.id}
                    onClick={() => setSel((s) => ({ ...s, combinacionId: c.id }))}
                    icon={c.id === 'natacion' ? 'pool' : c.id === 'funcional' ? 'fitness_center' : c.id === 'rumba' ? 'nightlife' : 'join_inner'}
                    title={c.nombre}
                    desc={c.desc}
                    expand={<Bullets items={c.incluye} />}
                  />
                ))}
              </div>
            )}

            {/* PASO: FRECUENCIA (+ personas si aplica) */}
            {stepKey === 'frecuencia' && (
              <div className="space-y-6">
                {FRECUENCIAS
                  .map((f) => {
                    const p = calcularPrecio({ ...sel, week: f.week }, tarifasEfectivas)
                    return (
                      <ChoiceCard
                        key={f.week}
                        selected={sel.week === f.week}
                        onClick={() => setSel((s) => ({ ...s, week: f.week }))}
                        icon="calendar_month"
                        title={f.label}
                        desc={sel.tipo === 'grupal'
                          ? `${fmtCOP(tarifasEfectivas.grupoPorSesion[f.week])} por sesión`
                          : sel.tipo === 'conjunto'
                            ? `${fmtCOP(tarifasEfectivas.conjuntoPorSesion[f.week])} por sesión`
                            : `${f.mes} sesiones al mes`}
                        expand={
                          <div className="flex items-center justify-between">
                            <span className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50">
                              {pidePersonas ? `Total mensual · ${sel.personas} pers.` : 'Total mensual estimado'}
                            </span>
                            <span className="font-display text-xl font-black text-[var(--color-primary-fixed)]">
                              {p.disponible ? fmtCOP(p.total) : 'Por confirmar'}
                            </span>
                          </div>
                        }
                      />
                    )
                  })}

                {pidePersonas && subPersonal && (
                  <div className="rounded-3xl border border-white/20 bg-[rgba(255,255,255,0.04)] p-7 mt-1">
                    <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50 mb-6 text-center">
                      Personas ({subPersonal.personasMin}–{subPersonal.personasMax})
                    </p>
                    <Contador
                      value={sel.personas}
                      min={subPersonal.personasMin}
                      max={subPersonal.personasMax}
                      onChange={(v) => setSel((s) => ({ ...s, personas: v }))}
                      sufijo="personas"
                    />
                  </div>
                )}
              </div>
            )}

            {/* PASO: HORARIO (personal) */}
            {renovandoHorario && (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-10 text-center">
                <Spinner size="md" />
                <p className="font-display font-black text-white uppercase tracking-tight mt-4">
                  Aplicando tu horario de siempre…
                </p>
                <p className="text-sm text-[var(--color-on-surface-variant)]/60 mt-1.5">
                  No tienes que elegir nada: en un momento podrás pagar.
                </p>
              </div>
            )}
            {stepKey === 'horario' && !renovandoHorario && (
              <div className="space-y-8">
                {/* 1. Selector de profesor */}
                {!profesorSel ? (
                  <div>
                    <div className="text-center mb-6">
                      <span className="label-caps text-[10px] text-[var(--color-primary-fixed)]">Paso 1 de 2</span>
                      <h3 className="font-display text-2xl font-black text-white uppercase tracking-tight mt-1">
                        Elige tu profesor
                      </h3>
                      <p className="text-sm text-[var(--color-on-surface-variant)]/70 mt-1.5 max-w-md mx-auto">
                        Selecciona el entrenador con el que deseas coordinar tus clases personalizadas.
                      </p>
                    </div>

                    {profesoresPersonal.length === 0 ? (
                      <div className="rounded-2xl border border-white/10 bg-white/5 p-8 text-center">
                        <Spinner size="md" />
                        <p className="text-sm text-[var(--color-on-surface-variant)]/60 mt-3">
                          Consultando profesores y disponibilidad…
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {profesoresPersonal.map((p) => {
                          const diasUnicos = Array.from(new Set(p.franjas.map((f) => DIAS[f.dow].slice(0, 3))))
                          return (
                            <button
                              key={p.uid}
                              type="button"
                              onClick={() => elegirProfesorPersonal(p.uid)}
                              className="text-left rounded-3xl border border-white/15 bg-white/[0.04] hover:border-[var(--color-primary-fixed)] hover:bg-[rgba(230,255,0,0.04)] p-6 transition-all duration-300 group flex items-start gap-4 active:scale-[0.99]"
                            >
                              {p.foto_perfil ? (
                                <img
                                  src={p.foto_perfil}
                                  alt={p.nombre}
                                  className="w-14 h-14 rounded-2xl object-cover border border-white/15 shrink-0 group-hover:border-[var(--color-primary-fixed)] transition-colors"
                                />
                              ) : (
                                <div className="w-14 h-14 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center text-white font-display font-extrabold text-lg shrink-0 group-hover:border-[var(--color-primary-fixed)] transition-colors">
                                  {p.nombre.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="font-display font-extrabold text-white text-base uppercase tracking-tight group-hover:text-[var(--color-primary-fixed)] transition-colors">
                                  {p.nombre}
                                </p>
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                  {diasUnicos.map((d) => (
                                    <span key={d} className="label-caps text-[9px] px-2 py-0.5 rounded-md bg-white/5 text-[var(--color-on-surface-variant)]/80">
                                      {d}
                                    </span>
                                  ))}
                                </div>
                                <p className="text-[11px] text-[var(--color-primary-fixed)]/80 mt-2 font-medium">
                                  {p.slotsTotales} horarios disponibles
                                </p>
                              </div>
                              <span className="material-symbols-outlined text-[var(--color-on-surface-variant)]/40 group-hover:text-[var(--color-primary-fixed)] group-hover:translate-x-1 transition-all mt-1">
                                arrow_forward
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  /* 2. Profesor seleccionado + Configuración de horarios por sesión */
                  <div className="space-y-6">
                    {/* Header del profesor seleccionado */}
                    {(() => {
                      const prof = profesoresPersonal.find((p) => p.uid === profesorSel)
                      if (!prof) return null
                      return (
                        <div className="rounded-2xl border border-[var(--color-primary-fixed)]/30 bg-[rgba(230,255,0,0.06)] p-5 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-4 min-w-0">
                            {prof.foto_perfil ? (
                              <img src={prof.foto_perfil} alt={prof.nombre} className="w-12 h-12 rounded-xl object-cover border border-white/20 shrink-0" />
                            ) : (
                              <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center text-white font-display font-black text-sm shrink-0">
                                {prof.nombre.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <span className="label-caps text-[9px] text-[var(--color-primary-fixed)]">Profesor asignado</span>
                              <p className="font-display font-black text-white text-base uppercase tracking-tight truncate">{prof.nombre}</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => { setProfesorSel(''); setFilasHorario([]) }}
                            className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/70 hover:text-white underline shrink-0 px-2 py-1"
                          >
                            Cambiar
                          </button>
                        </div>
                      )
                    })()}

                    {/* Selector de horario para cada sesión (según frecuencia sel.week) */}
                    {(() => {
                      const prof = profesoresPersonal.find((p) => p.uid === profesorSel)
                      if (!prof) return null
                      const req = sel.week ?? 1

                      return (
                        <div className="space-y-5">
                          <div className="flex items-center justify-between">
                            <span className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/60">
                              Configura tus {req} {req === 1 ? 'sesión semanal' : 'sesiones semanales'}
                            </span>
                            <span className="text-xs text-[var(--color-on-surface-variant)]/50">
                              {filasHorario.filter((f) => f.franjaIdx >= 0 && !!f.slot).length} de {req} seleccionadas
                            </span>
                          </div>

                          {filasHorario.map((fila, filaIdx) => {
                            const tomados = slotsTomadosPorOtras(prof, filasHorario, filaIdx)
                            const franjaActual = prof.franjas[fila.franjaIdx]
                            const slotsDisponibles = franjaActual ? slotsLibres(franjaActual, prof.ocupados, tomados) : []

                            return (
                              <div key={filaIdx} className="rounded-3xl border border-white/15 bg-white/[0.03] p-6 space-y-4">
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2.5">
                                    <span className="w-6 h-6 rounded-full bg-[var(--color-primary-fixed)] text-black font-display font-black text-xs flex items-center justify-center">
                                      {filaIdx + 1}
                                    </span>
                                    <p className="font-display font-extrabold text-white text-sm uppercase tracking-tight">
                                      Sesión {filaIdx + 1}
                                    </p>
                                  </div>
                                  {fila.slot && franjaActual && (
                                    <span className="label-caps text-[9px] px-2.5 py-1 rounded-full bg-[rgba(230,255,0,0.1)] text-[var(--color-primary-fixed)] border border-[rgba(230,255,0,0.2)]">
                                      {DIAS[franjaActual.dow]} · {fila.slot}
                                    </span>
                                  )}
                                </div>

                                {/* Selección de día/franja */}
                                <div>
                                  <label className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 block mb-2">
                                    Día disponible del profesor
                                  </label>
                                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                    {prof.franjas.map((f, idx) => {
                                      const estaFranjaSeleccionada = fila.franjaIdx === idx
                                      const slotsDeEsta = slotsLibres(f, prof.ocupados, tomados)
                                      const tieneDisponibles = slotsDeEsta.length > 0
                                      return (
                                        <button
                                          key={idx}
                                          type="button"
                                          disabled={!tieneDisponibles && !estaFranjaSeleccionada}
                                          onClick={() => {
                                            const nuevos = [...filasHorario]
                                            const primerSlot = slotsDeEsta[0] ?? ''
                                            nuevos[filaIdx] = { franjaIdx: idx, slot: primerSlot }
                                            setFilasHorario(nuevos)
                                          }}
                                          className={`px-3 py-2.5 rounded-xl border text-left transition-all text-xs ${
                                            estaFranjaSeleccionada
                                              ? 'border-[var(--color-primary-fixed)] bg-[rgba(230,255,0,0.12)] text-white font-bold shadow-[0_0_12px_rgba(230,255,0,0.1)]'
                                              : tieneDisponibles
                                                ? 'border-white/10 bg-white/5 text-[var(--color-on-surface-variant)] hover:border-white/25 hover:text-white'
                                                : 'border-white/5 bg-transparent text-[var(--color-on-surface-variant)]/30 cursor-not-allowed'
                                          }`}
                                        >
                                          <p className="font-semibold">{DIAS[f.dow]}</p>
                                          <p className="text-[10px] opacity-60">{f.horaInicio} – {f.horaFin}</p>
                                        </button>
                                      )
                                    })}
                                  </div>
                                </div>

                                {/* Selección de hora específica (1 hora) */}
                                {franjaActual && (
                                  <div>
                                    <label className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 block mb-2">
                                      Hora de inicio (1 hora de clase)
                                    </label>
                                    {slotsDisponibles.length === 0 ? (
                                      <p className="text-xs text-[var(--color-danger-crimson)]">
                                        No quedan horas libres en este día. Selecciona otro día.
                                      </p>
                                    ) : (
                                      <div className="flex flex-wrap gap-2">
                                        {slotsDisponibles.map((s) => {
                                          const seleccionado = fila.slot === s
                                          const fin = sumarMinutos(s, DURACION_PERSONALIZADA_MIN)
                                          return (
                                            <button
                                              key={s}
                                              type="button"
                                              onClick={() => {
                                                const nuevos = [...filasHorario]
                                                nuevos[filaIdx] = { ...nuevos[filaIdx], slot: s }
                                                setFilasHorario(nuevos)
                                              }}
                                              className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${
                                                seleccionado
                                                  ? 'border-[var(--color-primary-fixed)] bg-[var(--color-primary-fixed)] text-black shadow-[0_0_14px_rgba(230,255,0,0.35)]'
                                                  : 'border-white/10 bg-white/5 text-white hover:border-white/30'
                                              }`}
                                            >
                                              {s} – {fin}
                                            </button>
                                          )
                                        })}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )
                    })()}

                    {/* Dirección donde se dictará la clase */}
                    <div className="rounded-3xl border border-white/15 bg-white/[0.03] p-6 space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-[var(--color-primary-fixed)] text-[18px]">location_on</span>
                        <label className="font-display font-extrabold text-white text-sm uppercase tracking-tight">
                          Lugar o dirección de la clase
                        </label>
                      </div>
                      <p className="text-xs text-[var(--color-on-surface-variant)]/60">
                        Indica la dirección exacta (ej: Piscina del conjunto residencial, Edificio, Apto o sede deportiva).
                      </p>
                      <input
                        type="text"
                        value={direccionHorario}
                        onChange={(e) => setDireccionHorario(e.target.value)}
                        placeholder="Ej: Conjunto Residencial Los Álamos, Calle 45 # 12-34, Piscina social"
                        className="w-full bg-white/5 border border-white/15 rounded-2xl px-4 py-3.5 text-sm text-white placeholder:text-white/30 focus:border-[var(--color-primary-fixed)] focus:outline-none transition-colors"
                      />
                    </div>

                    {/* Mensaje o indicaciones adicionales */}
                    <div className="rounded-3xl border border-white/15 bg-white/[0.03] p-6 space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-[var(--color-on-surface-variant)]/70 text-[18px]">notes</span>
                        <label className="font-display font-extrabold text-white text-sm uppercase tracking-tight">
                          Mensaje para el profesor <span className="text-[var(--color-on-surface-variant)]/40 font-normal lowercase">(opcional)</span>
                        </label>
                      </div>
                      <textarea
                        value={mensajeHorario}
                        onChange={(e) => setMensajeHorario(e.target.value)}
                        rows={3}
                        placeholder="Ej: Nivel intermedio, me gustaría mejorar resistencia en estilo libre. Avisar en portería con el apto 301."
                        className="w-full bg-white/5 border border-white/15 rounded-2xl px-4 py-3.5 text-sm text-white placeholder:text-white/30 focus:border-[var(--color-primary-fixed)] focus:outline-none transition-colors resize-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* PASO: NIÑOS (vacaciones) */}
            {stepKey === 'ninos' && (
              <div className="rounded-3xl border border-white/20 bg-[rgba(255,255,255,0.04)] p-10">
                <Contador
                  value={sel.ninos}
                  min={1}
                  max={10}
                  onChange={(v) => setSel((s) => ({ ...s, ninos: v }))}
                  sufijo={sel.ninos === 1 ? 'niño inscrito' : 'niños inscritos'}
                />
              </div>
            )}

            {/* PASO: VIRTUAL (elegir entrenador) */}
            {stepKey === 'virtual' && (
              <div className="space-y-6">
                {profesores.length === 0 ? (
                  <p className="text-sm text-[var(--color-on-surface-variant)]/50 text-center py-10">
                    No hay entrenadores disponibles por ahora.
                  </p>
                ) : profesores.map((p) => (
                  <ChoiceCard
                    key={p.uid}
                    selected={sel.profesorVirtualId === p.uid}
                    onClick={() => setSel((s) => ({ ...s, profesorVirtualId: p.uid }))}
                    icon="person"
                    title={displayName(p)}
                    desc="Te arma y actualiza tu rutina remota."
                  />
                ))}
              </div>
            )}

            {/* PASO: PLANTILLA (Especiales) */}
            {stepKey === 'plantilla' && (
              <div className="space-y-6">
                {plantillas.length === 0 ? (
                  <p className="text-sm text-[var(--color-on-surface-variant)]/50 text-center py-10">
                    No hay planes especiales activos por ahora.
                  </p>
                ) : plantillas.map((p) => (
                  <ChoiceCard
                    key={p.id}
                    selected={sel.planId === p.id}
                    onClick={() => setSel((s) => ({ ...s, planId: p.id }))}
                    icon="workspace_premium"
                    title={p.nombre}
                    desc={p.descripcion || `Plan especial de ${p.sesiones_incluidas} sesiones.`}
                    meta={
                      <div className="mt-4 flex flex-wrap gap-2 text-xs">
                        <span className="px-2 py-1 bg-white/5 border border-white/10 rounded-lg text-white font-medium">
                          {p.sesiones_incluidas} sesiones
                        </span>
                        <span className="px-2 py-1 bg-[rgba(230,255,0,0.1)] border border-[rgba(230,255,0,0.2)] rounded-lg text-[var(--color-primary-fixed)] font-bold">
                          {fmtCOP(p.precio_total)}
                        </span>
                      </div>
                    }
                  />
                ))}
              </div>
            )}

            {/* PASO: RESUMEN */}
            {stepKey === 'resumen' && !solicitado && !necesitaCuenta && (
              <div className="rounded-[2rem] liquid-glass p-8 md:p-10">
                <div className="relative z-10">
                  <span className="label-caps text-[10px] text-[var(--color-primary-fixed)]">{resumen.subtitulo}</span>
                  <h2 className="font-display text-3xl font-black text-white uppercase tracking-tighter mt-2.5 mb-7">
                    {resumen.titulo}
                  </h2>

                  {resumen.horarios.length > 0 && (
                    <div className="flex flex-wrap gap-2.5 mb-8">
                      {resumen.horarios.map((h) => (
                        <span key={h} className="label-caps text-[9px] px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-[var(--color-on-surface-variant)]/80">
                          {h}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="space-y-4 mb-9">
                    <div className="flex justify-between items-center py-2.5 border-b border-white/5">
                      <span className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50">Frecuencia</span>
                      <span className="text-sm text-white text-right">{precio.detalleFrecuencia}</span>
                    </div>
                    {precio.porPersona != null && (
                      <div className="flex justify-between items-center py-2.5 border-b border-white/5">
                        <span className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50">
                          {sel.tipo === 'vacaciones' ? 'Por niño' : 'Por persona'} · {precio.personas}
                        </span>
                        <span className="text-sm text-white">{fmtCOP(precio.porPersona)}</span>
                      </div>
                    )}
                  </div>

                  {/* Resumen del profesor y horarios para plan personalizado */}
                  {sel.tipo === 'personal' && profesorSel && (
                    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 mb-8 space-y-3">
                      <span className="label-caps text-[9px] text-[var(--color-primary-fixed)]">Horario acordado con tu profesor</span>
                      <div className="flex items-center gap-3 pt-1">
                        {(() => {
                          const prof = profesoresPersonal.find((p) => p.uid === profesorSel)
                          if (!prof) return null
                          return (
                            <>
                              {prof.foto_perfil ? (
                                <img src={prof.foto_perfil} alt={prof.nombre} className="w-10 h-10 rounded-full object-cover border border-white/20" />
                              ) : (
                                <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white font-bold text-xs">
                                  {prof.nombre.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div>
                                <p className="font-display font-black text-white text-sm uppercase">{prof.nombre}</p>
                                <p className="text-xs text-[var(--color-on-surface-variant)]/60">Profesor asignado</p>
                              </div>
                            </>
                          )
                        })()}
                      </div>
                      <div className="border-t border-white/5 pt-2.5 space-y-1">
                        {filasHorario.map((fl, i) => {
                          const prof = profesoresPersonal.find((p) => p.uid === profesorSel)
                          const franja = prof?.franjas[fl.franjaIdx]
                          if (!franja) return null
                          return (
                            <p key={i} className="text-xs text-[var(--color-on-surface-variant)]/80 flex items-center gap-2">
                              <span className="material-symbols-outlined text-[14px] text-[var(--color-primary-fixed)]">check</span>
                              {DIAS[franja.dow]}: {fl.slot} – {sumarMinutos(fl.slot, DURACION_PERSONALIZADA_MIN)}
                            </p>
                          )
                        })}
                      </div>
                      {direccionHorario && (
                        <div className="border-t border-white/5 pt-2">
                          <p className="text-xs text-[var(--color-on-surface-variant)]/60 flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[14px]">location_on</span>
                            {direccionHorario}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Aviso claro sobre el pago para plan personalizado */}
                  {sel.tipo === 'personal' && (
                    <div className="rounded-2xl border border-[rgba(230,255,0,0.25)] bg-[rgba(230,255,0,0.05)] p-4 mb-8 flex items-start gap-3">
                      <span className="material-symbols-outlined text-[20px] text-[var(--color-primary-fixed)] shrink-0 mt-0.5">info</span>
                      <p className="text-xs text-[var(--color-on-surface-variant)]/80 leading-relaxed">
                        <strong className="text-white">Primero confirmamos tu horario:</strong> No realizarás ningún pago ahora. El profesor recibirá tu solicitud y, una vez que la acepte, se habilitará el pago para activar tus clases.
                      </p>
                    </div>
                  )}

                  {precio.disponible ? (
                    <div className="flex items-end justify-between mb-9">
                      <span className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50">
                        {sel.tipo === 'vacaciones' ? 'Total programa' : 'Total mensual'}
                      </span>
                      <motion.span
                        key={precio.total}
                        initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
                        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                        transition={{ duration: 0.3, ease: EASE }}
                        className="font-display text-4xl font-black text-[var(--color-primary-fixed)] leading-none drop-shadow-[0_0_15px_rgba(230,255,0,0.3)]"
                      >
                        {fmtCOP(precio.total)}
                      </motion.span>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-white/10 bg-white/5 p-5 mb-9 text-center">
                      <p className="text-sm text-[var(--color-on-surface-variant)]/70">
                        Esta opción tiene <span className="text-white font-bold">tarifa por confirmar</span>. Envía la
                        solicitud y administración te contactará con el valor.
                      </p>
                    </div>
                  )}

                  <Button fullWidth size="lg" onClick={solicitar} loading={solicitando} disabled={solicitando}>
                    {user
                      ? (sel.tipo === 'personal'
                          ? 'Solicitar horario con el profesor'
                          : (esPlanGrupal(sel.tipo, sel.personalId) ? 'Adquirir plan' : 'Solicitar este plan'))
                      : (sel.tipo === 'personal' ? 'Continuar y solicitar horario' : 'Continuar')}
                  </Button>
                  {errorSolicitud && (
                    <p className="text-xs text-[var(--color-danger-crimson)] text-center mt-3">{errorSolicitud}</p>
                  )}
                  <p className="text-[11px] text-[var(--color-on-surface-variant)]/40 text-center mt-5">
                    {user
                      ? (sel.tipo === 'personal'
                          ? 'Tu profesor recibirá la solicitud de inmediato para confirmar la disponibilidad.'
                          : 'Tu solicitud pasa a administración para aprobación del pago.')
                      : 'Necesitas una cuenta para enviar tu solicitud. No perderás tu plan.'}
                  </p>
                </div>
              </div>
            )}

            {/* PASO: INVITADO — crear cuenta / iniciar sesión ── */}
            {necesitaCuenta && (
              <div className="rounded-[2rem] liquid-glass p-8 md:p-10 text-center">
                <div className="relative z-10 flex flex-col items-center">
                  <span className="w-16 h-16 rounded-full bg-[rgba(230,255,0,0.12)] border border-[rgba(230,255,0,0.3)] flex items-center justify-center mb-6">
                    <span className="material-symbols-outlined text-[var(--color-primary-fixed)] text-[30px]">person_add</span>
                  </span>
                  <h2 className="font-display text-2xl font-black text-white uppercase tracking-tight mb-3">
                    Un último paso
                  </h2>
                  <p className="text-sm text-[var(--color-on-surface-variant)]/70 max-w-sm mb-2 leading-relaxed">
                    {accionGrupo === 'unirse'
                      ? <>Tu código <span className="text-white font-bold">{codigoUnirse}</span> quedó guardado. Crea una cuenta o inicia sesión para unirte al grupo.</>
                      : sel.tipo === 'personal'
                        ? <>Tu horario solicitado para <span className="text-white font-bold">{resumen.titulo}</span> quedó guardado. Crea una cuenta para enviárselo a tu profesor.</>
                        : <>Tu plan <span className="text-white font-bold">{resumen.titulo}</span> quedó guardado. Crea una cuenta o inicia sesión para enviarlo a administración.</>}
                  </p>
                  <p className="label-caps text-[9px] text-[var(--color-primary-fixed)] mb-8">Tu progreso no se pierde</p>

                  <div className="flex flex-col sm:flex-row gap-3 w-full max-w-sm">
                    <Link href="/registro" className="flex-1">
                      <Button fullWidth size="lg">Crear cuenta</Button>
                    </Link>
                    <Link href="/login?next=/dashboard/planes" className="flex-1">
                      <Button fullWidth size="lg" variant="outline">Iniciar sesión</Button>
                    </Link>
                  </div>
                  <button
                    onClick={() => setNecesitaCuenta(false)}
                    className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50 hover:text-white transition-colors duration-200 mt-6"
                  >
                    Seguir editando mi plan
                  </button>
                </div>
              </div>
            )}

            {/* PASO: SOLICITUD PERSONALIZADA ENVIADA AL PROFESOR */}
            {stepKey === 'resumen' && solicitado && sel.tipo === 'personal' && !transaccionId && (
              <div className="rounded-[2rem] liquid-glass p-8 md:p-12 text-center">
                <div className="relative z-10 flex flex-col items-center">
                  <motion.span
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.5, ease: [0.34, 1.4, 0.64, 1] }}
                    className="w-20 h-20 rounded-full bg-[rgba(230,255,0,0.15)] border border-[rgba(230,255,0,0.4)] text-[var(--color-primary-fixed)] flex items-center justify-center mb-6 shadow-[0_0_30px_rgba(230,255,0,0.2)]"
                  >
                    <span className="material-symbols-outlined text-[40px]">calendar_month</span>
                  </motion.span>
                  <span className="label-caps text-[10px] text-[var(--color-primary-fixed)] mb-2">Solicitud enviada</span>
                  <h2 className="font-display text-2xl md:text-3xl font-black text-white uppercase tracking-tight mb-4">
                    ¡Solicitud de horario enviada!
                  </h2>
                  <p className="text-sm text-[var(--color-on-surface-variant)]/75 max-w-md mb-8 leading-relaxed">
                    Hemos enviado tu propuesta de horario al profesor. Tan pronto como la acepte, te notificaremos y podrás realizar el pago para activar tus clases.
                  </p>

                  <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-left mb-8 space-y-3">
                    <div className="flex items-center justify-between border-b border-white/5 pb-3">
                      <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">Plan</span>
                      <span className="font-display font-bold text-white text-sm">{resumen.titulo}</span>
                    </div>
                    {profesorSel && (
                      <div className="flex items-center justify-between border-b border-white/5 pb-3">
                        <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">Profesor</span>
                        <span className="text-sm text-white font-medium">
                          {profesoresPersonal.find((p) => p.uid === profesorSel)?.nombre ?? 'Profesor seleccionado'}
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 block mb-1">Horarios solicitados</span>
                      {filasHorario.map((fila, idx) => {
                        const prof = profesoresPersonal.find((p) => p.uid === profesorSel)
                        const f = prof?.franjas[fila.franjaIdx]
                        if (!f) return null
                        return (
                          <p key={idx} className="text-xs text-[var(--color-on-surface-variant)]/80 flex items-center gap-1.5 py-0.5">
                            <span className="material-symbols-outlined text-[13px] text-[var(--color-primary-fixed)]">check</span>
                            {DIAS[f.dow]}: {fila.slot} – {sumarMinutos(fila.slot, DURACION_PERSONALIZADA_MIN)}
                          </p>
                        )
                      })}
                    </div>
                    {direccionHorario && (
                      <div className="border-t border-white/5 pt-2">
                        <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 block mb-1">Dirección</span>
                        <p className="text-xs text-[var(--color-on-surface-variant)]/80">{direccionHorario}</p>
                      </div>
                    )}
                    {precio.disponible && (
                      <div className="border-t border-white/5 pt-3 flex items-center justify-between">
                        <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">Total a pagar tras confirmación</span>
                        <span className="font-display font-black text-[var(--color-primary-fixed)] text-base">{fmtCOP(precio.total)}</span>
                      </div>
                    )}
                  </div>

                  <Link href="/dashboard" className="w-full max-w-xs">
                    <Button fullWidth size="lg">Ir al Dashboard</Button>
                  </Link>
                </div>
              </div>
            )}

            {/* PASO: SUBIR COMPROBANTE (después de crear la transacción) */}
            {stepKey === 'resumen' && solicitado && transaccionId && !comprobanteUrl && (
              <div className="rounded-[2rem] liquid-glass p-8 md:p-10">
                <div className="relative z-10">
                  <span className="label-caps text-[10px] text-[var(--color-primary-fixed)]">Último paso</span>
                  <h2 className="font-display text-2xl font-black text-white uppercase tracking-tight mt-2 mb-3">
                    Sube tu comprobante
                  </h2>
                  <p className="text-sm text-[var(--color-on-surface-variant)]/70 mb-8 leading-relaxed">
                    Realiza la transferencia al número de cuenta de Faros y adjunta el comprobante.
                    Administración lo revisará y activará tu plan <span className="text-white font-bold">{resumen.titulo}</span>.
                  </p>
                  <SubirComprobante
                    transaccionId={transaccionId}
                    uid={user!.uid}
                    nombreUsuario={displayName(user!)}
                    monto={precio.disponible ? precio.total : undefined}
                    nombrePlan={resumen.titulo}
                    onSubido={(url) => setComprobanteUrl(url)}
                  />
                </div>
              </div>
            )}

            {/* PASO: ÉXITO FINAL */}
            {stepKey === 'resumen' && solicitado && comprobanteUrl && (
              <div className="rounded-[2rem] liquid-glass p-10 md:p-12 text-center">
                <div className="relative z-10 flex flex-col items-center">
                  <motion.span
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.5, ease: [0.34, 1.4, 0.64, 1] }}
                    className="w-20 h-20 rounded-full bg-[var(--color-primary-fixed)] text-black flex items-center justify-center mb-7"
                  >
                    <span className="material-symbols-outlined text-[40px]">check</span>
                  </motion.span>
                  <h2 className="font-display text-2xl font-black text-white uppercase tracking-tight mb-4">
                    ¡Comprobante enviado!
                  </h2>
                  <p className="text-sm text-[var(--color-on-surface-variant)]/70 max-w-sm mb-9 leading-relaxed">
                    Tu plan <span className="text-white font-bold">{resumen.titulo}</span> está en revisión.
                    Administración aprobará el pago y verás tu plan activo en el dashboard.
                  </p>
                  <Link href="/dashboard" className="w-full max-w-xs">
                    <Button fullWidth size="lg">Volver al inicio</Button>
                  </Link>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      </main>

      {/* ── Navegación inferior ── */}
      {!(necesitaCuenta || (stepKey === 'resumen' && solicitado) || (stepKey === 'accion' && accionGrupo === 'unirse')) && (
        <footer className="relative z-10 px-5 md:px-10 py-6 shrink-0 border-t border-white/5 bg-[rgba(5,5,5,0.6)] backdrop-blur-xl">
          <div className="max-w-xl mx-auto flex items-center justify-between gap-4">
            <button
              onClick={goBack}
              disabled={stepIdx === 0}
              className="label-caps text-[11px] min-h-[44px] px-3 -ml-3 rounded-xl text-[var(--color-on-surface-variant)] hover:text-white hover:bg-white/5 disabled:opacity-30 disabled:hover:text-[var(--color-on-surface-variant)] disabled:hover:bg-transparent transition-[color,background-color] duration-200 flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">arrow_back</span>
              Atrás
            </button>

            {stepKey !== 'resumen' && (
              <Button size="md" onClick={goNext} disabled={!puedeAvanzar}>
                Continuar
                <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
              </Button>
            )}
          </div>
        </footer>
      )}
    </div>
  )
}
