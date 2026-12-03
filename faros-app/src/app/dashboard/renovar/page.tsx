'use client'

// ============================================================
// FAROS — Renovación directa de plan (/dashboard/renovar)
// Ruta dedicada exclusivamente a extender el plan actual o recién
// vencido del alumno SIN pasar por el wizard "Arma tu plan":
// conserva intactos su modalidad, frecuencia, profesor/grupo,
// horario y lugar, suma los días sobre su vencimiento vigente y
// culmina con la celebración del Faro Encendido.
// ============================================================

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion } from 'motion/react'
import { useAuth } from '@/contexts/AuthContext'
import { useRoleGuard } from '@/hooks/useRoleGuard'
import { FarosWordmark, Spinner, Button, Card } from '@/components/ui'
import { WaterBackground } from '@/components/shared/WaterBackground'
import {
  FaroRenovacionCelebracion,
  type DetalleRenovacionConservado,
} from '@/components/dashboard/FaroRenovacionCelebracion'
import {
  getSuscripcionesUsuario,
  getTransaccionesUsuario,
  getGrupos,
  getTarifas,
  getPerfilesPublicos,
  getPlanes,
  updateComprobanteTransaccion,
} from '@/lib/firestore'
import { getFirebase } from '@/lib/firebase'
import { normalizarFranjas } from '@/lib/recurrencia'
import {
  GRUPOS as GRUPOS_FALLBACK,
  TARIFAS_FALLBACK,
  calcularPrecio,
  duracionDiasDelPlan,
  fmtCOP,
  resumenPlan,
  sesionesDelPlan,
  type SeleccionPlan,
} from '@/lib/planes'
import {
  claveModalidadActiva,
  displayName,
  esSuscripcionVigente,
  listaSuscripciones,
  vencimientoSuscripcionMs,
  type FranjaDisponibilidad,
  type Grupo as GrupoFS,
  type Plan,
  type SolicitudPersonalizada,
  type Suscripcion,
  type Tarifas,
  type Transaccion,
} from '@/lib/types'
import { soloPlanVirtualVigente } from '@/lib/virtual/acceso'

const EASE_OUT = [0.23, 1, 0.32, 1] as const
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const MAX_MB = 10

function formatearFechaLarga(ms: number): string {
  return new Date(ms).toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
}

function RenovarFlowInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const suscParam = searchParams.get('susc')
  const aprobadoParam = searchParams.get('aprobado') === '1'

  const { authorized, loading: guardLoading } = useRoleGuard(['estudiante'])
  const { user, loading: authLoading } = useAuth()

  const [cargandoDatos, setCargandoDatos] = useState(true)
  const [suscripciones, setSuscripciones] = useState<Suscripcion[]>([])
  const [txs, setTxs] = useState<Transaccion[]>([])
  const [solicitudes, setSolicitudes] = useState<SolicitudPersonalizada[]>([])
  const [gruposFS, setGruposFS] = useState<GrupoFS[]>([])
  const [tarifas, setTarifas] = useState<Tarifas | null>(null)
  const [plantillas, setPlantillas] = useState<Plan[]>([])
  const [nombresProfesores, setNombresProfesores] = useState<Record<string, string>>({})

  const [suscElegidaId, setSuscElegidaId] = useState<string | null>(suscParam)
  const [celebrando, setCelebrando] = useState(false)
  const [copiado, setCopiado] = useState<string | null>(null)

  // Estado del comprobante integrado en 1 solo paso
  const inputRef = useRef<HTMLInputElement>(null)
  const [archivo, setArchivo] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [progreso, setProgreso] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user?.uid) return
    let cancelado = false

    ;(async () => {
      try {
        const [{ db }, { collection, query, where, orderBy, limit, getDocs }, { getAuth }] =
          await Promise.all([
            getFirebase(),
            import('firebase/firestore'),
            import('firebase/auth'),
          ])

        const idToken = await getAuth().currentUser?.getIdToken().catch(() => undefined)
        const headers: Record<string, string> = idToken ? { Authorization: `Bearer ${idToken}` } : {}

        const [suscsRes, txsRes, solsSnap, gruposRes, tarifasRes, planesRes, perfPub, profsApi] =
          await Promise.all([
            getSuscripcionesUsuario(user.uid).catch(() => [] as Suscripcion[]),
            getTransaccionesUsuario(user.uid).catch(() => [] as Transaccion[]),
            getDocs(
              query(
                collection(db, 'solicitudes_personalizadas'),
                where('alumnoId', '==', user.uid),
                orderBy('creadoEn', 'desc'),
                limit(8),
              ),
            ).catch(() => null),
            getGrupos().catch(() => [] as GrupoFS[]),
            getTarifas().catch(() => null),
            getPlanes(false).catch(() => [] as Plan[]),
            getPerfilesPublicos().catch(() => []),
            fetch('/api/profesores/publico', { headers })
              .then((r) => (r.ok ? r.json() : { profesores: [] }))
              .catch(() => ({ profesores: [] })),
          ])

        if (cancelado) return

        setSuscripciones(suscsRes)
        setTxs(txsRes)
        if (solsSnap) {
          setSolicitudes(
            solsSnap.docs.map((d) => {
              const x = { id: d.id, ...d.data() } as SolicitudPersonalizada
              x.franjas = normalizarFranjas(x)
              return x
            }),
          )
        }
        setGruposFS(gruposRes)
        if (tarifasRes) {
          setTarifas({
            ...TARIFAS_FALLBACK,
            ...tarifasRes,
            grupoPorSesion: { ...TARIFAS_FALLBACK.grupoPorSesion, ...tarifasRes.grupoPorSesion },
            conjuntoPorSesion: { ...TARIFAS_FALLBACK.conjuntoPorSesion, ...tarifasRes.conjuntoPorSesion },
            personales: { ...TARIFAS_FALLBACK.personales, ...tarifasRes.personales },
          })
        }
        setPlantillas(planesRes)

        const mapaProfs: Record<string, string> = {}
        for (const p of perfPub) {
          mapaProfs[p.uid] = `${p.nombres ?? ''} ${p.apellidos ?? ''}`.trim()
        }
        for (const p of (profsApi?.profesores ?? []) as Array<{ uid: string; nombres?: string; apellidos?: string }>) {
          mapaProfs[p.uid] = `${p.nombres ?? ''} ${p.apellidos ?? ''}`.trim()
        }
        setNombresProfesores(mapaProfs)
      } finally {
        if (!cancelado) setCargandoDatos(false)
      }
    })()

    return () => {
      cancelado = true
    }
  }, [user?.uid])

  // Suscripciones renovables (la más reciente de cada modalidad, sin límite de 7 días)
  const candidatosRenovacion = useMemo(() => {
    const vistos = new Set<string>()
    const entradasUsuario = listaSuscripciones(user)
    const lista: Suscripcion[] = []

    for (const s of suscripciones) {
      const sel = s.seleccion
      if (!sel?.tipo || s.estado === 'cancelada') continue
      if (sel.tipo === 'vacaciones') continue
      const clave = claveModalidadActiva({
        tipo: sel.tipo,
        personalId: sel.personalId ?? null,
        combinacionId: sel.combinacionId ?? null,
        grupoId: s.grupoId ?? sel.grupoId ?? null,
        planId: s.planId ?? sel.planId ?? '',
        nombrePlan: s.nombre_plan ?? '',
      })
      if (vistos.has(clave)) continue
      vistos.add(clave)

      const entrada = entradasUsuario.find((e) => e.suscripcionId === s.id)
      if (s.grupoId && sel.tipo === 'personal' && entrada && entrada.esJefeGrupo === false) {
        continue
      }
      lista.push(s)
    }

    // Priorizar planes ya vencidos o más próximos a vencer para que salga primero el urgente
    return lista.sort(
      (a, b) => vencimientoSuscripcionMs(a.fecha_vencimiento) - vencimientoSuscripcionMs(b.fecha_vencimiento),
    )
  }, [suscripciones, user])

  // Caso especial: alumna sin suscripción previa pero con horario personalizado ya aceptado
  // cuya transacción fue rechazada o quedó pendiente de comprobante.
  const solicitudHorarioAceptado = useMemo(
    () => solicitudes.find((s) => s.estado === 'horario_aceptado' && s.seleccion?.tipo === 'personal') ?? null,
    [solicitudes],
  )

  const suscActivaSeleccionada = useMemo(() => {
    if (candidatosRenovacion.length === 0) return null
    if (suscElegidaId) {
      const match = candidatosRenovacion.find((s) => s.id === suscElegidaId)
      if (match) return match
    }
    return candidatosRenovacion[0]
  }, [candidatosRenovacion, suscElegidaId])

  const txPendiente = useMemo(
    () => txs.find((t) => t.estado === 'pendiente') ?? null,
    [txs],
  )

  // Si no tiene ningún plan previo ni horario aceptado, enviar al armado inicial
  useEffect(() => {
    if (cargandoDatos || guardLoading || authLoading || !user) return
    if (!suscActivaSeleccionada && !solicitudHorarioAceptado && !txPendiente) {
      router.replace('/dashboard/planes')
    }
  }, [cargandoDatos, guardLoading, authLoading, user, suscActivaSeleccionada, solicitudHorarioAceptado, txPendiente, router])

  const tarifasEfectivas = tarifas ?? TARIFAS_FALLBACK

  const contexto = useMemo(() => {
    const sel: (SeleccionPlan & Record<string, any>) | null =
      (suscActivaSeleccionada?.seleccion as any) ??
      (solicitudHorarioAceptado?.seleccion as any) ??
      (txPendiente?.seleccion as any) ??
      null

    if (!sel?.tipo) return null

    let precio = calcularPrecio(sel, tarifasEfectivas)
    let nombrePlantilla: string | null = null
    let duracionPlantilla: number | null = null
    let sesionesPlantilla: number | null = null

    if (sel.tipo === 'plantilla' && sel.planId) {
      const pl = plantillas.find((x) => x.id === sel.planId)
      if (pl) {
        precio = {
          disponible: true,
          total: pl.precio_total,
          porPersona: null,
          personas: 1,
          detalleFrecuencia: `${pl.sesiones_incluidas} sesiones totales`,
        }
        nombrePlantilla = pl.nombre
        duracionPlantilla = pl.duracion_dias ?? 30
        sesionesPlantilla = pl.sesiones_incluidas
      }
    }

    const resPlan = resumenPlan(sel)
    const nombrePlan =
      nombrePlantilla ||
      suscActivaSeleccionada?.nombre_plan ||
      solicitudHorarioAceptado?.nombrePlan ||
      txPendiente?.nombre_plan ||
      resumenPlan(sel).titulo

    const diasSumados = duracionPlantilla ?? duracionDiasDelPlan(sel)
    const sesionesSumadas =
      sel.tipo === 'virtual' ? null : (sesionesPlantilla ?? sesionesDelPlan(sel))

    // Resolver grupo, profesor, horarios y dirección conservados
    let profesorOGrupo: string | null = null
    let etiquetaProfesorOGrupo: DetalleRenovacionConservado['etiquetaProfesorOGrupo'] = 'Profesor'
    let horarios: string[] = []
    let lugar: string | null = null

    if (sel.tipo === 'grupal' || sel.tipo === 'conjunto') {
      const gFS = gruposFS.find((g) => g.id === sel.grupoId)
      const gFallback = GRUPOS_FALLBACK.find((g) => g.id === sel.grupoId)
      const nombreGrupo = gFS?.nombre ?? gFallback?.nombre ?? nombrePlan
      const coach = gFS?.coach ?? gFallback?.coach ?? ''
      profesorOGrupo = coach ? `${nombreGrupo} · ${coach}` : nombreGrupo
      etiquetaProfesorOGrupo = 'Grupo'
      horarios = gFS?.horarios ?? gFallback?.horarios ?? resPlan.horarios
      const sedeCod = gFS?.sedeCodigo ?? gFallback?.sedeCodigo ?? 'UTP'
      lugar = `Sede ${sedeCod}`
    } else if (sel.tipo === 'personal') {
      // Buscar solicitud aceptada de esta modalidad para traer profesor, franjas y dirección reales
      const solMatch =
        solicitudes.find(
          (sol) =>
            (sol.estado === 'aceptada' || sol.estado === 'horario_aceptado') &&
            ((sol.seleccion as any)?.combinacionId ?? 'natacion') === (sel.combinacionId ?? 'natacion'),
        ) ??
        solicitudes.find((sol) => sol.estado === 'aceptada' || sol.estado === 'horario_aceptado') ??
        null

      const profId: string | null = solMatch?.profesorId ?? sel.profesorId ?? null
      if (profId && nombresProfesores[profId]) {
        profesorOGrupo = nombresProfesores[profId]
        etiquetaProfesorOGrupo = 'Profesor'
      }

      const franjasEfectivas: FranjaDisponibilidad[] =
        (solMatch?.franjas && solMatch.franjas.length > 0 ? solMatch.franjas : null) ??
        (Array.isArray(sel.franjas) ? sel.franjas : [])

      horarios = franjasEfectivas.map((f) => `${DIAS[f.dow]} · ${f.horaInicio} – ${f.horaFin}`)
      lugar = (solMatch?.direccion || sel.direccion || '').trim() || null
    } else if (sel.tipo === 'virtual') {
      if (sel.profesorVirtualId && nombresProfesores[sel.profesorVirtualId]) {
        profesorOGrupo = nombresProfesores[sel.profesorVirtualId]
        etiquetaProfesorOGrupo = 'Entrenador'
      }
      horarios = ['A tu ritmo · Acceso continuo']
      lugar = 'Zona Virtual Faros'
    }

    const venceActualMs = suscActivaSeleccionada
      ? vencimientoSuscripcionMs(suscActivaSeleccionada.fecha_vencimiento)
      : 0
    const aunVigente =
      !!suscActivaSeleccionada &&
      esSuscripcionVigente({
        estado: suscActivaSeleccionada.estado === 'activa' ? 'activa' : 'vencida',
        fechaVencimiento: venceActualMs,
        sesionesRestantes: suscActivaSeleccionada.sesiones_restantes,
        tipo: sel.tipo,
      })

    const ahora = Date.now()
    const baseMs = venceActualMs > ahora ? venceActualMs : ahora
    const proyectadoMs = aprobadoParam && venceActualMs > ahora
      ? venceActualMs
      : baseMs + diasSumados * 86_400_000

    const montoEfectivo =
      txPendiente?.monto && txPendiente.monto > 0
        ? txPendiente.monto
        : precio.disponible
          ? precio.total
          : (solicitudHorarioAceptado?.monto ?? suscActivaSeleccionada?.monto_pagado ?? 0)

    const detalle: DetalleRenovacionConservado = {
      nombrePlan,
      subtitulo: resPlan.subtitulo,
      frecuencia: precio.detalleFrecuencia,
      profesorOGrupo,
      etiquetaProfesorOGrupo,
      horarios,
      lugar,
      nuevoVencimientoTexto: formatearFechaLarga(proyectadoMs),
      diasSumados,
      sesionesSumadas,
      monto: montoEfectivo,
    }

    return {
      detalle,
      monto: montoEfectivo,
      venceActualMs,
      aunVigente,
    }
  }, [
    suscActivaSeleccionada,
    solicitudHorarioAceptado,
    txPendiente,
    tarifasEfectivas,
    plantillas,
    gruposFS,
    solicitudes,
    nombresProfesores,
    aprobadoParam,
  ])

  function copiar(texto: string, clave: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(texto)
      setCopiado(clave)
      setTimeout(() => setCopiado(null), 2000)
    }
  }

  function seleccionarArchivo(file: File) {
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(`El archivo supera los ${MAX_MB} MB permitidos.`)
      return
    }
    setError(null)
    setArchivo(file)
    const reader = new FileReader()
    reader.onload = (e) => setPreview(e.target?.result as string)
    reader.readAsDataURL(file)
  }

  function limpiarArchivo() {
    setArchivo(null)
    setPreview(null)
    setError(null)
    setProgreso(0)
    if (inputRef.current) inputRef.current.value = ''
  }

  async function confirmarRenovacion() {
    if (!user || !archivo) return
    setEnviando(true)
    setError(null)
    setProgreso(0)

    try {
      const [{ storage }, { getAuth }, { ref, uploadBytesResumable, getDownloadURL }] =
        await Promise.all([
          getFirebase(),
          import('firebase/auth'),
          import('firebase/storage'),
        ])

      let txId = txPendiente && !txPendiente.comprobante_url ? txPendiente.id : null

      if (!txId) {
        const idToken = await getAuth().currentUser?.getIdToken()
        if (!idToken) throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.')

        const payload = suscActivaSeleccionada
          ? { renovarSuscripcionId: suscActivaSeleccionada.id }
          : solicitudHorarioAceptado
            ? { solicitudId: solicitudHorarioAceptado.id }
            : null

        if (!payload) throw new Error('No encontramos un plan para renovar.')

        const res = await fetch('/api/transacciones', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(payload),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data.transaccionId) {
          throw new Error(data.error ?? 'No se pudo generar la renovación.')
        }
        txId = data.transaccionId as string
      }

      const ext = archivo.name.split('.').pop()?.toLowerCase() ?? 'jpg'
      const storageRef = ref(storage, `comprobantes/${user.uid}/${txId}.${ext}`)
      const task = uploadBytesResumable(storageRef, archivo, { contentType: archivo.type })

      await new Promise<void>((resolve, reject) => {
        task.on(
          'state_changed',
          (snap) => setProgreso(Math.round((snap.bytesTransferred / snap.totalBytes) * 100)),
          reject,
          resolve,
        )
      })

      const url = await getDownloadURL(storageRef)
      await updateComprobanteTransaccion(txId, url, user.uid, displayName(user))
      setCelebrando(true)
    } catch (err: any) {
      setError(err?.message ?? 'No se pudo completar la renovación. Intenta de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  const destinoInicio = soloPlanVirtualVigente(user) ? '/virtual' : '/dashboard'

  if (guardLoading || authLoading || cargandoDatos || !authorized) {
    return (
      <div className="min-h-dvh flex items-center justify-center" style={{ background: '#050505' }}>
        <Spinner size="lg" />
      </div>
    )
  }

  if (!contexto) {
    return (
      <div className="min-h-dvh flex items-center justify-center" style={{ background: '#050505' }}>
        <Spinner size="lg" />
      </div>
    )
  }

  const yaTieneComprobanteEnRevision = Boolean(txPendiente?.comprobante_url)
  const mostrarCelebracion = celebrando || aprobadoParam || yaTieneComprobanteEnRevision

  return (
    <div className="relative min-h-dvh flex flex-col">
      <WaterBackground />

      {/* ── Barra superior limpia ── */}
      <header
        className="relative z-10 h-20 px-5 md:px-10 flex items-center justify-between shrink-0"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <FarosWordmark size="sm" />
        <Link
          href={destinoInicio}
          aria-label="Volver al inicio"
          className="w-11 h-11 rounded-full border border-white/10 bg-white/5 flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-white hover:border-white/25 transition-colors duration-200"
        >
          <span className="material-symbols-outlined text-[20px]">close</span>
        </Link>
      </header>

      <main className="relative z-10 flex-1 px-5 md:px-10 pb-16 pt-2 flex items-center">
        {mostrarCelebracion ? (
          <FaroRenovacionCelebracion
            detalle={contexto.detalle}
            modo={aprobadoParam ? 'aprobado' : 'enviado'}
            destinoInicio={destinoInicio}
          />
        ) : (
          <div className="w-full max-w-xl mx-auto space-y-6">
            {/* Encabezado directo: CERO wizard */}
            <motion.div
              initial={{ opacity: 0, transform: 'translateY(10px)' }}
              animate={{ opacity: 1, transform: 'translateY(0px)' }}
              transition={{ duration: 0.35, ease: EASE_OUT }}
            >
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[rgba(230,255,0,0.1)] border border-[rgba(230,255,0,0.3)] mb-3">
                <span className="material-symbols-outlined text-[15px] text-[var(--color-primary-fixed)]">
                  autorenew
                </span>
                <span className="label-caps text-[9px] text-[var(--color-primary-fixed)]">
                  Renovación directa · Sin volver a elegir nada
                </span>
              </div>
              <h1 className="font-display text-3xl md:text-4xl font-black text-white uppercase tracking-tighter leading-none">
                Extiende tu plan
              </h1>
              <p className="text-sm text-[var(--color-on-surface-variant)]/75 mt-2 leading-relaxed">
                Conservamos tu mismo plan, horario y lugar. Solo realiza tu transferencia y sube el comprobante.
              </p>
            </motion.div>

            {/* Selector rápido solo si el alumno tiene varios planes distintos a la vez */}
            {candidatosRenovacion.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {candidatosRenovacion.map((cand) => {
                  const activo = cand.id === suscActivaSeleccionada?.id
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => setSuscElegidaId(cand.id)}
                      className={`px-4 py-2 rounded-full border label-caps text-[10px] transition-[border-color,background-color,color] duration-200 ${
                        activo
                          ? 'border-[var(--color-primary-fixed)] bg-[rgba(230,255,0,0.14)] text-[var(--color-primary-fixed)]'
                          : 'border-white/15 bg-white/[0.03] text-white/60 hover:border-white/30 hover:text-white'
                      }`}
                    >
                      {cand.nombre_plan}
                    </button>
                  )
                })}
              </div>
            )}

            {/* ── Resumen intacto del plan que se extiende ── */}
            <motion.div
              initial={{ opacity: 0, transform: 'translateY(12px)' }}
              animate={{ opacity: 1, transform: 'translateY(0px)' }}
              transition={{ duration: 0.38, delay: 0.06, ease: EASE_OUT }}
            >
              <Card padding="lg" className="border border-white/15">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/10">
                  <div>
                    <span className="label-caps text-[9px] text-[var(--color-primary-fixed)]">
                      {contexto.detalle.subtitulo || 'Tu plan actual'}
                    </span>
                    <h2 className="font-display text-2xl font-black text-white uppercase tracking-tight mt-1">
                      {contexto.detalle.nombrePlan}
                    </h2>
                    {contexto.detalle.frecuencia && (
                      <p className="text-xs text-[var(--color-on-surface-variant)]/70 mt-1">
                        {contexto.detalle.frecuencia}
                      </p>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[rgba(16,185,129,0.12)] border border-[rgba(16,185,129,0.3)] text-[var(--color-success-emerald)] label-caps text-[9px] shrink-0">
                    <span className="material-symbols-outlined text-[13px]">lock</span>
                    Todo igual
                  </span>
                </div>

                <div className="py-4 space-y-3 border-b border-white/10">
                  {contexto.detalle.profesorOGrupo && (
                    <div className="flex items-center gap-3 text-sm">
                      <span className="material-symbols-outlined text-[18px] text-[var(--color-primary-fixed)] shrink-0">
                        {contexto.detalle.etiquetaProfesorOGrupo === 'Grupo' ? 'groups' : 'person'}
                      </span>
                      <span className="text-[var(--color-on-surface-variant)]/60 text-xs w-20 shrink-0">
                        {contexto.detalle.etiquetaProfesorOGrupo}
                      </span>
                      <span className="text-white font-medium">{contexto.detalle.profesorOGrupo}</span>
                    </div>
                  )}

                  {contexto.detalle.horarios.length > 0 && (
                    <div className="flex items-start gap-3 text-sm">
                      <span className="material-symbols-outlined text-[18px] text-[var(--color-primary-fixed)] shrink-0 mt-0.5">
                        schedule
                      </span>
                      <span className="text-[var(--color-on-surface-variant)]/60 text-xs w-20 shrink-0 mt-0.5">
                        Horario
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {contexto.detalle.horarios.map((h) => (
                          <span
                            key={h}
                            className="text-xs font-semibold text-white px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10"
                          >
                            {h}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {contexto.detalle.lugar && (
                    <div className="flex items-start gap-3 text-sm">
                      <span className="material-symbols-outlined text-[18px] text-[var(--color-primary-fixed)] shrink-0 mt-0.5">
                        location_on
                      </span>
                      <span className="text-[var(--color-on-surface-variant)]/60 text-xs w-20 shrink-0 mt-0.5">
                        Lugar
                      </span>
                      <span className="text-white/90 text-xs sm:text-sm">{contexto.detalle.lugar}</span>
                    </div>
                  )}
                </div>

                {/* Extensión proyectada */}
                <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/55 block">
                      {contexto.aunVigente
                        ? `Se suman +${contexto.detalle.diasSumados} días a tu vigencia actual`
                        : `Nueva vigencia (+${contexto.detalle.diasSumados} días)`}
                    </span>
                    <p className="text-sm font-bold text-[var(--color-primary-fixed)] mt-0.5">
                      Queda activo hasta el {contexto.detalle.nuevoVencimientoTexto}
                    </p>
                  </div>
                  {contexto.monto > 0 && (
                    <div className="sm:text-right">
                      <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/55 block">
                        Valor a transferir
                      </span>
                      <span className="font-display text-2xl font-black text-white">
                        {fmtCOP(contexto.monto)}
                      </span>
                    </div>
                  )}
                </div>
              </Card>
            </motion.div>

            {/* ── Datos de transferencia + Adjuntar comprobante en un solo paso ── */}
            <motion.div
              initial={{ opacity: 0, transform: 'translateY(12px)' }}
              animate={{ opacity: 1, transform: 'translateY(0px)' }}
              transition={{ duration: 0.38, delay: 0.12, ease: EASE_OUT }}
              className="rounded-3xl border border-white/15 bg-white/[0.03] p-6 space-y-5"
            >
              <div className="space-y-2.5 text-sm text-[var(--color-on-surface-variant)]">
                <div className="flex items-center gap-2.5 mb-2">
                  <span className="material-symbols-outlined text-[var(--color-primary-fixed)] text-[20px]">
                    account_balance
                  </span>
                  <h3 className="text-sm font-bold text-white">Cuentas para transferir</h3>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] border border-white/8 px-3.5 py-2.5">
                  <p className="text-xs sm:text-sm">
                    <strong className="text-white">Bancolombia (Ahorros):</strong> 85100070141
                  </p>
                  <button
                    type="button"
                    onClick={() => copiar('85100070141', 'bancolombia')}
                    className="text-[11px] px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 active:scale-95 text-white transition-[background-color,transform] duration-150 flex items-center gap-1 shrink-0"
                  >
                    <span className="material-symbols-outlined text-[13px]">
                      {copiado === 'bancolombia' ? 'check' : 'content_copy'}
                    </span>
                    <span>{copiado === 'bancolombia' ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] border border-white/8 px-3.5 py-2.5">
                  <p className="text-xs sm:text-sm">
                    <strong className="text-white">Llave Bre-B:</strong> @juanh511
                  </p>
                  <button
                    type="button"
                    onClick={() => copiar('@juanh511', 'breb')}
                    className="text-[11px] px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 active:scale-95 text-white transition-[background-color,transform] duration-150 flex items-center gap-1 shrink-0"
                  >
                    <span className="material-symbols-outlined text-[13px]">
                      {copiado === 'breb' ? 'check' : 'content_copy'}
                    </span>
                    <span>{copiado === 'breb' ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>

                <p className="text-[11px] text-white/50">Titular: Faros Training Center</p>
              </div>

              <input
                ref={inputRef}
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) seleccionarArchivo(f)
                }}
              />

              {!preview ? (
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="w-full rounded-2xl border-2 border-dashed border-[rgba(230,255,0,0.35)] bg-[rgba(230,255,0,0.03)] hover:bg-[rgba(230,255,0,0.07)] transition-colors duration-200 p-8 flex flex-col items-center gap-3 text-center cursor-pointer"
                >
                  <span className="w-12 h-12 rounded-full bg-[rgba(230,255,0,0.12)] flex items-center justify-center text-[var(--color-primary-fixed)]">
                    <span className="material-symbols-outlined text-[26px]">upload_file</span>
                  </span>
                  <div>
                    <p className="text-sm font-bold text-white">Adjunta tu comprobante de pago</p>
                    <p className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/55 mt-1">
                      PNG · JPG · PDF — máx. {MAX_MB} MB
                    </p>
                  </div>
                </button>
              ) : (
                <div className="rounded-2xl overflow-hidden border border-[rgba(230,255,0,0.35)] bg-black/30 p-3 space-y-3">
                  {archivo?.type === 'application/pdf' ? (
                    <div className="flex items-center gap-3 p-3">
                      <span className="material-symbols-outlined text-[var(--color-primary-fixed)] text-[30px]">
                        picture_as_pdf
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-white truncate">{archivo.name}</p>
                        <p className="label-caps text-[9px] text-white/50">
                          {(archivo.size / 1024).toFixed(0)} KB
                        </p>
                      </div>
                    </div>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={preview}
                      alt="Vista previa del comprobante"
                      className="w-full max-h-52 object-contain rounded-xl"
                    />
                  )}
                  {!enviando && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={limpiarArchivo}
                        className="label-caps text-[9px] text-white/60 hover:text-white px-2 py-1"
                      >
                        Cambiar archivo
                      </button>
                    </div>
                  )}
                </div>
              )}

              {enviando && (
                <div className="space-y-2">
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--color-primary-fixed)] transition-[width] duration-200"
                      style={{ width: `${progreso}%` }}
                    />
                  </div>
                  <p className="label-caps text-[9px] text-center text-white/60">
                    Encendiendo tu renovación… {progreso}%
                  </p>
                </div>
              )}

              {error && (
                <p className="text-xs text-[var(--color-danger-crimson)] text-center">{error}</p>
              )}

              <Button
                fullWidth
                size="lg"
                disabled={!archivo || enviando}
                loading={enviando}
                onClick={confirmarRenovacion}
              >
                <span className="material-symbols-outlined text-[18px]">bolt</span>
                Renovar mi plan ahora
              </Button>
            </motion.div>

            {/* Enlace secundario por si explícitamente desea cambiar de modalidad */}
            <div className="text-center pt-1">
              <Link
                href="/dashboard/planes?nuevo=1"
                className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50 hover:text-white transition-colors duration-200"
              >
                ¿Quieres cambiar a otro plan o modalidad diferente? Elegir otro plan →
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

export default function RenovarPlanPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh flex items-center justify-center" style={{ background: '#050505' }}>
          <Spinner size="lg" />
        </div>
      }
    >
      <RenovarFlowInner />
    </Suspense>
  )
}
