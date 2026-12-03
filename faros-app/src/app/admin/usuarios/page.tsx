'use client'

// ============================================================
// FAROS — Admin · Usuarios
// Lee de Firestore colección `usuarios`. Activa / suspende
// escribiendo el campo `activo` en el documento del usuario.
// ============================================================

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import { useRoleGuard } from '@/hooks/useRoleGuard'
import { GuardedShell } from '@/components/layout/AppShell'
import { Card, Badge, Button } from '@/components/ui'
import {
  getUsuarios,
  setUsuarioActivo,
  setUsuarioRol,
  actualizarSuscripcionAdmin,
  actualizarDisponibilidadProfesor,
} from '@/lib/firestore'
import { listaSuscripciones } from '@/lib/types'
import {
  fechaIsoColombia,
  isoAFechaVencimientoColombia,
  finDeMesColombia,
  toColombiaDate,
  fromColombiaComponents,
} from '@/lib/recurrencia'
import type { Usuario, UserRole, SuscripcionActiva, FranjaDisponibilidad } from '@/lib/types'

const EASE = [0.22, 1, 0.36, 1] as const

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const DIAS_ABR = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

function Reveal({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay, ease: EASE }}
    >{children}</motion.div>
  )
}

type FiltroRol = 'todos' | 'estudiante' | 'profesor' | 'suspendidos'

// Los datos vienen de Firestore (incluye usuarios importados): cualquier campo
// puede faltar o tener otro tipo (p. ej. cédula numérica). Nunca asumir string.
function txt(v: unknown): string {
  return v == null ? '' : String(v)
}

// Minúsculas y sin tildes, para que "jose" encuentre "José".
function normalizar(v: unknown): string {
  return txt(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

function ini(u: Usuario) {
  return `${txt(u.nombres).charAt(0)}${txt(u.apellidos).charAt(0)}`.toUpperCase() || '?'
}

function nombreCompleto(u: Usuario) {
  return `${txt(u.nombres)} ${txt(u.apellidos)}`.trim()
}

export default function UsuariosPage() {
  const { authorized, loading } = useRoleGuard(['admin'])
  const [usuarios, setUsuarios] = useState<(Usuario & { activo?: boolean })[]>([])
  const [cargando, setCargando] = useState(true)
  const [rol, setRol] = useState<FiltroRol>('todos')
  const [busqueda, setBusqueda] = useState('')
  const [selectedUser, setSelectedUser] = useState<Usuario & { activo?: boolean } | null>(null)

  // Estado para edición de vigencia/sesiones de suscripción
  const [editandoSuscripcionId, setEditandoSuscripcionId] = useState<string | null>(null)
  const [editFecha, setEditFecha] = useState<string>('')
  const [editSesiones, setEditSesiones] = useState<number>(0)
  const [editEstado, setEditEstado] = useState<'activa' | 'vencida'>('activa')
  const [guardandoSuscripcion, setGuardandoSuscripcion] = useState(false)
  const [suscripcionMensaje, setSuscripcionMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  // Estado para disponibilidad de profesores
  const [franjasProfesor, setFranjasProfesor] = useState<FranjaDisponibilidad[]>([])
  const [nuevoDow, setNuevoDow] = useState(1)
  const [nuevoInicio, setNuevoInicio] = useState('14:00')
  const [nuevoFin, setNuevoFin] = useState('16:00')
  // true cuando Día/Desde/Hasta fueron tocados y aún no se pulsó «Agregar».
  const [borradorProfesor, setBorradorProfesor] = useState(false)
  const [guardandoDisponibilidad, setGuardandoDisponibilidad] = useState(false)
  const [disponibilidadMensaje, setDisponibilidadMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  useEffect(() => {
    if (selectedUser?.rol === 'profesor') {
      setFranjasProfesor(selectedUser.disponibilidadPersonal ?? [])
      setBorradorProfesor(false)
      setDisponibilidadMensaje(null)
    }
  }, [selectedUser])

  useEffect(() => {
    getUsuarios()
      .then((us) => {
        setUsuarios(us.map((u) => ({ ...u, activo: (u as any).activo !== false })))
      })
      .catch(console.error)
      .finally(() => setCargando(false))
  }, [])

  const visibles = useMemo(() => {
    const q = normalizar(busqueda.trim())
    return usuarios.filter((u) => {
      let okRol = true
      if (rol === 'todos') okRol = true
      else if (rol === 'suspendidos') okRol = u.activo === false
      else okRol = u.rol === rol
      const okQ = !q
        || normalizar(nombreCompleto(u)).includes(q)
        || normalizar(u.cedula).includes(q)
        || normalizar(u.email).includes(q)
      return okRol && okQ
    })
  }, [usuarios, rol, busqueda])

  const totalEstudiantes = usuarios.filter((u) => u.rol === 'estudiante').length
  const totalProfesores = usuarios.filter((u) => u.rol === 'profesor').length
  const suspendidos = usuarios.filter((u) => u.activo === false).length

  /** Valida el borrador y devuelve la lista con la franja nueva, o null (y deja el error). */
  function franjasConBorrador(): FranjaDisponibilidad[] | null {
    if (nuevoInicio >= nuevoFin) {
      setDisponibilidadMensaje({ tipo: 'error', texto: 'La hora de inicio debe ser anterior a la de fin.' })
      return null
    }
    const yaExiste = franjasProfesor.some((f) => f.dow === nuevoDow && f.horaInicio < nuevoFin && nuevoInicio < f.horaFin)
    if (yaExiste) {
      setDisponibilidadMensaje({ tipo: 'error', texto: 'Esa franja se solapa con una que ya agregaste.' })
      return null
    }
    return [...franjasProfesor, { dow: nuevoDow, horaInicio: nuevoInicio, horaFin: nuevoFin }]
      .sort((a, b) => a.dow - b.dow || a.horaInicio.localeCompare(b.horaInicio))
  }

  function agregarFranjaProfesor() {
    setDisponibilidadMensaje(null)
    const lista = franjasConBorrador()
    if (!lista) return
    setFranjasProfesor(lista)
    setBorradorProfesor(false)
  }

  function quitarFranjaProfesor(i: number) {
    setFranjasProfesor((prev) => prev.filter((_, idx) => idx !== i))
  }

  async function guardarDisponibilidadProfesor() {
    if (!selectedUser) return
    setDisponibilidadMensaje(null)

    // Si dejó una franja a medias sin pulsar «Agregar», se incluye al guardar.
    let aGuardar = franjasProfesor
    if (borradorProfesor) {
      const lista = franjasConBorrador()
      if (!lista) return
      aGuardar = lista
    }
    // Vaciar a propósito una lista que ya tenía franjas sí se permite.
    if (aGuardar.length === 0 && (selectedUser.disponibilidadPersonal?.length ?? 0) === 0) {
      setDisponibilidadMensaje({
        tipo: 'error',
        texto: 'Aún no hay ninguna franja. Elige día y horas, pulsa «+ Agregar a la lista» y luego «Guardar».',
      })
      return
    }

    setGuardandoDisponibilidad(true)
    try {
      await actualizarDisponibilidadProfesor(selectedUser.uid, aGuardar)
      setFranjasProfesor(aGuardar)
      setBorradorProfesor(false)
      setSelectedUser((prev) => (prev ? { ...prev, disponibilidadPersonal: aGuardar } : null))
      setUsuarios((prev) =>
        prev.map((u) => (u.uid === selectedUser.uid ? { ...u, disponibilidadPersonal: aGuardar } : u))
      )
      setDisponibilidadMensaje({ tipo: 'ok', texto: '¡Disponibilidad guardada correctamente!' })
      setTimeout(() => setDisponibilidadMensaje(null), 2500)
    } catch (e: any) {
      console.error('Error al guardar disponibilidad:', e)
      setDisponibilidadMensaje({ tipo: 'error', texto: e?.message ?? 'No se pudo guardar la disponibilidad.' })
    } finally {
      setGuardandoDisponibilidad(false)
    }
  }

  async function toggleActivo(uid: string) {
    const u = usuarios.find((x) => x.uid === uid)
    if (!u) return
    const nuevoActivo = !(u.activo !== false)
    const nombre = `${u.nombres} ${u.apellidos}`.trim() || u.email
    const accion = nuevoActivo ? 'reactivar' : 'suspender'
    if (!window.confirm(`¿${accion === 'suspender' ? 'Suspender' : 'Reactivar'} a "${nombre}"?\n\n${
      accion === 'suspender'
        ? 'No podrá iniciar sesión ni realizar acciones hasta que lo reactives.'
        : 'Recuperará acceso completo.'
    }`)) return
    setUsuarios((prev) => prev.map((x) => x.uid === uid ? { ...x, activo: nuevoActivo } : x))
    try {
      await setUsuarioActivo(uid, nuevoActivo)
    } catch (e: any) {
      setUsuarios((prev) => prev.map((x) => x.uid === uid ? { ...x, activo: !nuevoActivo } : x))
      alert(e?.message ?? `No se pudo ${accion} al usuario.`)
    }
  }

  async function cambiarRol(uid: string, nuevoRol: UserRole) {
    const u = usuarios.find((x) => x.uid === uid)
    if (!u || u.rol === nuevoRol) return
    const nombre = `${u.nombres} ${u.apellidos}`.trim() || u.email
    if (!window.confirm(
      `¿Cambiar el rol de "${nombre}" de ${u.rol} a ${nuevoRol}?\n\n` +
      `Esto altera los permisos de la cuenta en toda la app.`,
    )) return
    setUsuarios((prev) => prev.map((x) => x.uid === uid ? { ...x, rol: nuevoRol } : x))
    try {
      await setUsuarioRol(uid, nuevoRol)
    } catch (e: any) {
      setUsuarios((prev) => prev.map((x) => x.uid === uid ? { ...x, rol: u.rol } : x))
      alert(e?.message ?? 'No se pudo cambiar el rol.')
    }
  }

  function iniciarEdicionSuscripcion(s: SuscripcionActiva) {
    setEditandoSuscripcionId(s.suscripcionId)
    setEditFecha(fechaIsoColombia(s.fechaVencimiento))
    setEditSesiones(s.sesionesRestantes ?? 0)
    setEditEstado(s.estado ?? (s.fechaVencimiento > Date.now() ? 'activa' : 'vencida'))
    setSuscripcionMensaje(null)
  }

  function cancelarEdicionSuscripcion() {
    setEditandoSuscripcionId(null)
    setSuscripcionMensaje(null)
  }

  function setFinDeMesActual() {
    const ts = finDeMesColombia()
    setEditFecha(fechaIsoColombia(ts))
  }

  function sumarDiasAFecha(dias: number) {
    const ahora = Date.now()
    const nuevoTs = ahora + dias * 86_400_000
    setEditFecha(fechaIsoColombia(nuevoTs))
  }

  function setFinDeMesSiguiente() {
    const hoy = toColombiaDate(Date.now())
    const y = hoy.getUTCFullYear()
    const m = hoy.getUTCMonth() + 1
    const ultimoDia = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
    const ts = fromColombiaComponents(y, m, ultimoDia, 23, 59) + 59_999
    setEditFecha(fechaIsoColombia(ts))
  }

  async function guardarEdicionSuscripcion(s: SuscripcionActiva) {
    if (!selectedUser) return
    if (!editFecha) {
      setSuscripcionMensaje({ tipo: 'error', texto: 'Debes seleccionar una fecha de vencimiento.' })
      return
    }

    const nuevaFechaVencimiento = isoAFechaVencimientoColombia(editFecha)
    const nuevasSesiones = Math.max(0, Number(editSesiones) || 0)
    const nuevoEstado = editEstado

    setGuardandoSuscripcion(true)
    setSuscripcionMensaje(null)
    try {
      await actualizarSuscripcionAdmin({
        usuarioId: selectedUser.uid,
        suscripcionId: s.suscripcionId,
        fechaVencimiento: nuevaFechaVencimiento,
        sesionesRestantes: nuevasSesiones,
        estado: nuevoEstado,
      })

      // Actualizar selectedUser en memoria
      setSelectedUser((prev) => {
        if (!prev) return null
        const activas = { ...(prev.suscripcionesActivas ?? {}) }
        if (activas[s.suscripcionId]) {
          activas[s.suscripcionId] = {
            ...activas[s.suscripcionId],
            fechaVencimiento: nuevaFechaVencimiento,
            sesionesRestantes: nuevasSesiones,
            estado: nuevoEstado,
          }
        }
        let legacy = prev.suscripcionActiva
        if (legacy?.suscripcionId === s.suscripcionId) {
          legacy = {
            ...legacy,
            fechaVencimiento: nuevaFechaVencimiento,
            sesionesRestantes: nuevasSesiones,
            estado: nuevoEstado,
          }
        }
        return {
          ...prev,
          suscripcionesActivas: activas,
          suscripcionActiva: legacy,
        }
      })

      // Actualizar lista usuarios en memoria para reflejarlo en la tabla principal
      setUsuarios((prev) =>
        prev.map((u) => {
          if (u.uid !== selectedUser.uid) return u
          const activas = { ...(u.suscripcionesActivas ?? {}) }
          if (activas[s.suscripcionId]) {
            activas[s.suscripcionId] = {
              ...activas[s.suscripcionId],
              fechaVencimiento: nuevaFechaVencimiento,
              sesionesRestantes: nuevasSesiones,
              estado: nuevoEstado,
            }
          }
          let legacy = u.suscripcionActiva
          if (legacy?.suscripcionId === s.suscripcionId) {
            legacy = {
              ...legacy,
              fechaVencimiento: nuevaFechaVencimiento,
              sesionesRestantes: nuevasSesiones,
              estado: nuevoEstado,
            }
          }
          return {
            ...u,
            suscripcionesActivas: activas,
            suscripcionActiva: legacy,
          }
        })
      )

      setSuscripcionMensaje({ tipo: 'ok', texto: '¡Plan actualizado correctamente!' })
      setTimeout(() => {
        setEditandoSuscripcionId(null)
        setSuscripcionMensaje(null)
      }, 1200)
    } catch (e: any) {
      console.error('Error al actualizar suscripción:', e)
      setSuscripcionMensaje({ tipo: 'error', texto: e?.message ?? 'No se pudo actualizar el plan.' })
    } finally {
      setGuardandoSuscripcion(false)
    }
  }

  return (
    <GuardedShell authorized={authorized} loading={loading} title="Usuarios">
      <div className="space-y-8">

        <Reveal>
          <div>
            <p className="label-caps text-[var(--color-primary-fixed)] mb-3 tracking-[0.3em]">Directorio global</p>
            <h2 className="font-display text-display-lg text-white leading-none tracking-tighter uppercase">
              Usuarios
            </h2>
          </div>
        </Reveal>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { id: 'todos', label: 'Total', value: String(usuarios.length), tone: 'white' },
            { id: 'estudiante', label: 'Estudiantes', value: String(totalEstudiantes), tone: 'white' },
            { id: 'profesor', label: 'Profesores', value: String(totalProfesores), tone: 'primary' },
            { id: 'suspendidos', label: 'Suspendidos', value: String(suspendidos), tone: 'danger' },
          ].map((s, i) => {
            const isSelected = rol === s.id
            return (
              <Reveal key={s.label} delay={0.05 * i}>
                <button
                  type="button"
                  onClick={() => setRol(s.id as FiltroRol)}
                  aria-pressed={isSelected}
                  className={`w-full text-left rounded-3xl transition-all duration-300 focus:outline-none cursor-pointer group ${
                    isSelected
                      ? 'ring-2 ring-[var(--color-primary-fixed)] shadow-[0_0_25px_rgba(230,255,0,0.2)] scale-[1.02]'
                      : 'hover:scale-[1.01]'
                  }`}
                >
                  <Card
                    hover
                    className={`h-full transition-all duration-300 ${
                      isSelected
                        ? 'border-[var(--color-primary-fixed)]/60 bg-[rgba(230,255,0,0.06)]'
                        : 'border-white/10 group-hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <p
                        className={`font-display text-3xl font-black leading-none ${
                          s.tone === 'primary'
                            ? 'text-[var(--color-primary-fixed)]'
                            : s.tone === 'danger'
                              ? 'text-[var(--color-danger-crimson)]'
                              : 'text-white'
                        }`}
                      >
                        {s.value}
                      </p>
                      {isSelected ? (
                        <span className="w-2.5 h-2.5 rounded-full bg-[var(--color-primary-fixed)] shadow-[0_0_8px_#e6ff00]" />
                      ) : (
                        <span className="material-symbols-outlined text-[16px] text-white/20 group-hover:text-white/40 transition-colors">
                          filter_alt
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between mt-2">
                      <p
                        className={`label-caps text-[9px] transition-colors ${
                          isSelected
                            ? 'text-[var(--color-primary-fixed)] font-bold'
                            : 'text-[var(--color-on-surface-variant)]/50 group-hover:text-white/70'
                        }`}
                      >
                        {s.label}
                      </p>
                      <span
                        className={`text-[9px] font-black uppercase tracking-wider ${
                          isSelected
                            ? 'text-[var(--color-primary-fixed)]'
                            : 'text-transparent group-hover:text-white/30'
                        } transition-colors`}
                      >
                        {isSelected ? 'Activo' : 'Filtrar'}
                      </span>
                    </div>
                  </Card>
                </button>
              </Reveal>
            )
          })}
        </div>

        <Reveal delay={0.16}>
          <Card padding="none" className="overflow-hidden">
            <div className="p-6 md:p-8 border-b border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white/[0.02]">
              <div className="flex p-1 bg-black/40 border border-white/10 rounded-xl w-fit" role="group" aria-label="Rol">
                {([['todos', 'Todos'], ['estudiante', 'Estudiantes'], ['profesor', 'Profesores'], ['suspendidos', 'Suspendidos']] as const).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setRol(key)}
                    aria-pressed={rol === key}
                    className={`px-4 py-2 text-[10px] font-black rounded-lg uppercase tracking-widest transition-colors duration-200 ${
                      rol === key ? 'bg-[var(--color-primary-fixed)] text-black' : 'text-white/40 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative">
                <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-white/30 text-lg pointer-events-none">search</span>
                <input
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar por nombre, cédula o email..."
                  aria-label="Buscar usuario"
                  className="bg-white/5 border border-white/10 rounded-full pl-11 pr-5 py-3 text-xs w-full md:w-80 text-white placeholder:text-white/20 focus:border-[rgba(230,255,0,0.5)] focus:outline-none transition-colors duration-300"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left min-w-[760px]">
                <thead className="bg-white/5">
                  <tr>
                    {['Usuario', 'Cédula', 'Rol', 'Sede', 'Plan / Disponibilidad', 'Estado', 'Acción'].map((h) => (
                      <th key={h} className={`px-6 py-4 label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 ${h === 'Acción' ? 'text-right' : ''}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {cargando ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-10 text-center text-sm text-[var(--color-on-surface-variant)]/40">
                        Cargando usuarios…
                      </td>
                    </tr>
                  ) : visibles.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-10 text-center text-sm text-[var(--color-on-surface-variant)]/60">
                        {usuarios.length === 0 ? 'No hay usuarios registrados aún.' : 'Ningún usuario coincide con la búsqueda.'}
                      </td>
                    </tr>
                  ) : visibles.map((u) => {
                    const activo = u.activo !== false
                    return (
                      <tr 
                        key={u.uid} 
                        className="hover:bg-white/[0.03] transition-colors duration-200 cursor-pointer"
                        onClick={() => setSelectedUser(u)}
                      >
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <span className={`relative w-10 h-10 rounded-full overflow-hidden flex items-center justify-center text-[11px] font-black shrink-0 border ${
                              u.rol === 'profesor'
                                ? 'bg-[rgba(230,255,0,0.12)] text-[var(--color-primary-fixed)] border-[rgba(230,255,0,0.3)]'
                                : u.rol === 'admin'
                                  ? 'bg-white/20 text-white border-white/20'
                                  : 'bg-white/10 text-white border-white/10'
                            }`}>
                              {u.foto_perfil ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={u.foto_perfil} alt="" className="absolute inset-0 w-full h-full object-cover" />
                              ) : (
                                ini(u)
                              )}
                            </span>
                            <div>
                              <p className="text-sm font-bold text-white">{nombreCompleto(u)}</p>
                              <p className="text-[10px] text-[var(--color-on-surface-variant)]/40 font-bold">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-xs text-[var(--color-on-surface-variant)]/70 whitespace-nowrap">{u.cedula || '—'}</td>
                        <td className="px-6 py-4">
                          <Badge variant={u.rol === 'profesor' ? 'primary' : u.rol === 'admin' ? 'default' : 'default'}>
                            {u.rol === 'profesor' ? 'Profesor' : u.rol === 'admin' ? 'Admin' : 'Estudiante'}
                          </Badge>
                        </td>
                        <td className="px-6 py-4">
                          <span className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/70">{u.sede || '—'}</span>
                        </td>
                        <td className="px-6 py-4">
                          {u.rol === 'profesor' ? (
                            u.disponibilidadPersonal && u.disponibilidadPersonal.length > 0 ? (
                              <div>
                                <span className="text-[11px] font-bold text-[var(--color-primary-fixed)] flex items-center gap-1.5">
                                  <span className="material-symbols-outlined text-[15px]">event_available</span>
                                  {u.disponibilidadPersonal.length} {u.disponibilidadPersonal.length === 1 ? 'franja' : 'franjas'}
                                </span>
                                <p className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/60 mt-0.5 truncate max-w-[170px]">
                                  {[...new Set(u.disponibilidadPersonal.map((f) => DIAS_ABR[f.dow]))].join(', ')}
                                </p>
                              </div>
                            ) : (
                              <span className="text-[10px] text-[var(--color-on-surface-variant)]/40 italic flex items-center gap-1">
                                <span className="material-symbols-outlined text-[13px]">event_busy</span>
                                Sin disponibilidad
                              </span>
                            )
                          ) : listaSuscripciones(u).length > 0 ? (
                            <div className="space-y-2">
                              {listaSuscripciones(u).map((s) => (
                                <div key={s.suscripcionId}>
                                  <p className="text-[11px] font-bold text-white leading-tight">
                                    {s.nombrePlan}
                                  </p>
                                  {s.estado === 'activa' ? (
                                    <p className="label-caps text-[9px] text-[var(--color-primary-fixed)]/80 mt-1">
                                      {s.sesionesRestantes} sesiones
                                    </p>
                                  ) : (
                                    <p className="label-caps text-[9px] text-[var(--color-danger-crimson)] mt-1">
                                      Vencido
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/40">—</span>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <Badge variant={activo ? 'success' : 'danger'}>{activo ? 'Activo' : 'Suspendido'}</Badge>
                        </td>
                        <td className="px-6 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                          {u.rol !== 'admin' && (
                            <div className="flex items-center gap-2 justify-end">
                              {u.rol === 'profesor' && (
                                <Link
                                  href={`/portal/clases?profesor=${u.uid}`}
                                  className="px-2.5 py-1.5 rounded-lg bg-[rgba(230,255,0,0.08)] hover:bg-[rgba(230,255,0,0.18)] border border-[rgba(230,255,0,0.25)] text-[var(--color-primary-fixed)] text-[10px] font-bold transition-colors inline-flex items-center gap-1 shrink-0"
                                  title="Ver clases y planes de este profesor"
                                >
                                  <span className="material-symbols-outlined text-[13px]">menu_book</span>
                                  Clases & Planes
                                </Link>
                              )}
                              <select
                                value={u.rol}
                                onChange={(e) => cambiarRol(u.uid, e.target.value as UserRole)}
                                className="bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-[10px] font-bold text-[var(--color-on-surface-variant)] focus:border-[rgba(230,255,0,0.5)] focus:outline-none transition-colors cursor-pointer"
                              >
                                <option value="estudiante" className="bg-[#0a0a0a]">Estudiante</option>
                                <option value="profesor" className="bg-[#0a0a0a]">Profesor</option>
                              </select>
                              <Button
                                size="sm"
                                variant={activo ? 'ghost' : 'primary'}
                                onClick={() => toggleActivo(u.uid)}
                              >
                                {activo ? 'Suspender' : 'Reactivar'}
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </Reveal>
      </div>

      {/* ── Modal de Detalle de Usuario ── */}
      {typeof window !== 'undefined' && createPortal(
        <AnimatePresence>
          {selectedUser && (
            <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setSelectedUser(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ duration: 0.3, ease: EASE }}
              className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#0a0a0a] border border-white/10 rounded-3xl shadow-2xl z-10"
            >
              <div className="p-6 md:p-8 space-y-8">
                {/* Cabecera */}
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-5">
                    <span className={`relative w-20 h-20 rounded-full overflow-hidden flex items-center justify-center text-2xl font-black shrink-0 border ${
                      selectedUser.rol === 'profesor'
                        ? 'bg-[rgba(230,255,0,0.12)] text-[var(--color-primary-fixed)] border-[rgba(230,255,0,0.3)]'
                        : selectedUser.rol === 'admin'
                          ? 'bg-white/20 text-white border-white/20'
                          : 'bg-white/10 text-white border-white/10'
                    }`}>
                      {selectedUser.foto_perfil ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={selectedUser.foto_perfil} alt="" className="absolute inset-0 w-full h-full object-cover" />
                      ) : (
                        ini(selectedUser)
                      )}
                    </span>
                    <div>
                      <h3 className="font-display text-2xl font-black text-white leading-tight uppercase">
                        {nombreCompleto(selectedUser)}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <Badge variant={selectedUser.rol === 'profesor' ? 'primary' : selectedUser.rol === 'admin' ? 'default' : 'default'}>
                          {selectedUser.rol === 'profesor' ? 'Profesor' : selectedUser.rol === 'admin' ? 'Admin' : 'Estudiante'}
                        </Badge>
                        <Badge variant={selectedUser.activo !== false ? 'success' : 'danger'}>
                          {selectedUser.activo !== false ? 'Activo' : 'Suspendido'}
                        </Badge>
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setSelectedUser(null)}
                    className="w-10 h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white hover:bg-white/10 hover:border-white/20 transition-all shrink-0"
                  >
                    <span className="material-symbols-outlined text-lg">close</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Identidad y Contacto */}
                  <div className="space-y-4">
                    <h4 className="label-caps text-[10px] text-[var(--color-primary-fixed)] border-b border-[rgba(230,255,0,0.15)] pb-2">Identidad & Contacto</h4>
                    <div className="space-y-3 text-sm">
                      <div><span className="text-[var(--color-on-surface-variant)]/60 text-xs block mb-0.5">Cédula</span><span className="text-white font-medium">{selectedUser.cedula || '—'}</span></div>
                      <div><span className="text-[var(--color-on-surface-variant)]/60 text-xs block mb-0.5">Email</span><span className="text-white font-medium">{selectedUser.email}</span></div>
                      <div><span className="text-[var(--color-on-surface-variant)]/60 text-xs block mb-0.5">Sede</span><span className="text-white font-medium capitalize">{selectedUser.sede || '—'}</span></div>
                      <div><span className="text-[var(--color-on-surface-variant)]/60 text-xs block mb-0.5">Teléfono</span><span className="text-white font-medium">{selectedUser.telefono || '—'}</span></div>
                      <div><span className="text-[var(--color-on-surface-variant)]/60 text-xs block mb-0.5">Emergencia</span><span className="text-white font-medium">{selectedUser.telefonoEmergencia || '—'}</span></div>
                    </div>
                  </div>

                  {selectedUser.rol === 'profesor' ? (
                    /* ── Disponibilidad Horaria de Profesor ── */
                    <div className="space-y-4">
                      <div className="flex items-center justify-between border-b border-[rgba(230,255,0,0.15)] pb-2">
                        <h4 className="label-caps text-[10px] text-[var(--color-primary-fixed)]">
                          Disponibilidad Horaria
                        </h4>
                        <Link
                          href={`/portal/clases?profesor=${selectedUser.uid}`}
                          className="text-[10px] font-bold text-[var(--color-primary-fixed)] hover:underline inline-flex items-center gap-1"
                        >
                          Ver clases y planes
                          <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
                        </Link>
                      </div>

                      <p className="text-xs text-[var(--color-on-surface-variant)]/70">
                        Franjas semanales fijas para clases personalizadas. Puedes consultarlas o modificarlas aquí directamente:
                      </p>

                      {franjasProfesor.length === 0 ? (
                        <div className="bg-white/5 border border-white/10 rounded-2xl p-4 flex flex-col items-center justify-center py-6">
                          <span className="material-symbols-outlined text-white/20 text-3xl mb-1">event_busy</span>
                          <p className="text-xs text-white/60">Sin franjas de disponibilidad configuradas</p>
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
                          {franjasProfesor.map((f, i) => (
                            <div key={i} className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-white/10 bg-white/[0.03]">
                              <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-[var(--color-primary-fixed)]" />
                                <span className="text-xs font-bold text-white">{DIAS[f.dow]}</span>
                                <span className="text-xs text-white/60">· {f.horaInicio} – {f.horaFin}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => quitarFranjaProfesor(i)}
                                className="w-7 h-7 rounded-lg text-white/40 hover:text-[var(--color-danger-crimson)] hover:bg-white/5 flex items-center justify-center transition-colors cursor-pointer"
                                title="Eliminar franja"
                              >
                                <span className="material-symbols-outlined text-[15px]">close</span>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Formulario para agregar franja */}
                      <div className="bg-white/[0.02] border border-white/10 rounded-xl p-3 space-y-2.5">
                        <p className="label-caps text-[9px] text-[var(--color-primary-fixed)] font-bold">Agregar franja de disponibilidad</p>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="label-caps text-[8px] text-white/40 block mb-1">Día</label>
                            <select
                              value={nuevoDow}
                              onChange={(e) => { setNuevoDow(Number(e.target.value)); setBorradorProfesor(true) }}
                              className="w-full bg-[#1a1a1a] border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-[var(--color-primary-fixed)] cursor-pointer"
                            >
                              {DIAS.map((d, i) => <option key={i} value={i}>{d}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="label-caps text-[8px] text-white/40 block mb-1">Desde</label>
                            <input
                              type="time"
                              value={nuevoInicio}
                              onChange={(e) => { setNuevoInicio(e.target.value); setBorradorProfesor(true) }}
                              className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-[var(--color-primary-fixed)]"
                            />
                          </div>
                          <div>
                            <label className="label-caps text-[8px] text-white/40 block mb-1">Hasta</label>
                            <input
                              type="time"
                              value={nuevoFin}
                              onChange={(e) => { setNuevoFin(e.target.value); setBorradorProfesor(true) }}
                              className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white focus:outline-none focus:border-[var(--color-primary-fixed)]"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            onClick={agregarFranjaProfesor}
                            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold transition-colors cursor-pointer"
                          >
                            + Agregar a la lista
                          </button>
                        </div>
                      </div>

                      {borradorProfesor && !disponibilidadMensaje && (
                        <p className="text-[11px] font-semibold text-[var(--color-primary-fixed)]">
                          Tienes una franja sin agregar: pulsa «+ Agregar a la lista» (o «Guardar» y se incluirá).
                        </p>
                      )}
                      {disponibilidadMensaje && (
                        <p className={`text-[11px] font-semibold ${
                          disponibilidadMensaje.tipo === 'ok' ? 'text-[var(--color-success-emerald)]' : 'text-[var(--color-danger-crimson)]'
                        }`}>
                          {disponibilidadMensaje.texto}
                        </p>
                      )}

                      <Button
                        size="sm"
                        loading={guardandoDisponibilidad}
                        onClick={guardarDisponibilidadProfesor}
                        fullWidth
                      >
                        Guardar disponibilidad
                      </Button>
                    </div>
                  ) : (
                    /* Suscripción(es) — puede tener varias a la vez (ej.
                        natación personalizada + actividad física) */
                    <div className="space-y-4">
                      <h4 className="label-caps text-[10px] text-[var(--color-primary-fixed)] border-b border-[rgba(230,255,0,0.15)] pb-2">Plan(es) Activo(s)</h4>
                      {listaSuscripciones(selectedUser).length > 0 ? (
                        <div className="space-y-3">
                          {listaSuscripciones(selectedUser).map((s) => {
                            const estaEditando = editandoSuscripcionId === s.suscripcionId

                            if (estaEditando) {
                              return (
                                <div key={s.suscripcionId} className="bg-[rgba(230,255,0,0.05)] border-2 border-[var(--color-primary-fixed)]/40 rounded-2xl p-4 space-y-4">
                                  <div className="flex items-center justify-between">
                                    <span className="text-white font-bold text-sm">Modificar: {s.nombrePlan}</span>
                                    <button
                                      onClick={cancelarEdicionSuscripcion}
                                      className="text-white/40 hover:text-white transition-colors"
                                    >
                                      <span className="material-symbols-outlined text-sm">close</span>
                                    </button>
                                  </div>

                                  {/* Fecha de vencimiento */}
                                  <div className="space-y-1.5">
                                    <label className="label-caps text-[9px] text-[var(--color-primary-fixed)] block font-bold">
                                      Fecha de vencimiento
                                    </label>
                                    <input
                                      type="date"
                                      value={editFecha}
                                      onChange={(e) => {
                                        const v = e.target.value
                                        setEditFecha(v)
                                        // Reactivar con una fecha futura no debe exigir cambiar el estado a mano.
                                        if (v) setEditEstado(isoAFechaVencimientoColombia(v) > Date.now() ? 'activa' : 'vencida')
                                      }}
                                      className="w-full bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-xs text-white focus:border-[var(--color-primary-fixed)] focus:outline-none transition-colors"
                                    />

                                    {/* Atajos rápidos de fecha */}
                                    <div className="flex flex-wrap gap-1.5 pt-1">
                                      <button
                                        type="button"
                                        onClick={setFinDeMesActual}
                                        className="px-2.5 py-1 rounded-md bg-[var(--color-primary-fixed)]/10 hover:bg-[var(--color-primary-fixed)]/20 text-[10px] font-bold text-[var(--color-primary-fixed)] border border-[var(--color-primary-fixed)]/30 transition-colors"
                                      >
                                        Fin de este mes
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => sumarDiasAFecha(15)}
                                        className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 text-[10px] font-bold text-white/70 border border-white/10 transition-colors"
                                      >
                                        +15 días
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => sumarDiasAFecha(30)}
                                        className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 text-[10px] font-bold text-white/70 border border-white/10 transition-colors"
                                      >
                                        +30 días
                                      </button>
                                      <button
                                        type="button"
                                        onClick={setFinDeMesSiguiente}
                                        className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/15 text-[10px] font-bold text-white/70 border border-white/10 transition-colors"
                                      >
                                        Fin próx. mes
                                      </button>
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-2 gap-3">
                                    {/* Sesiones restantes */}
                                    <div>
                                      <label className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/60 block mb-1">
                                        Sesiones restantes
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={editSesiones}
                                        onChange={(e) => setEditSesiones(parseInt(e.target.value, 10) || 0)}
                                        className="w-full bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-xs text-white focus:border-[var(--color-primary-fixed)] focus:outline-none transition-colors"
                                      />
                                    </div>

                                    {/* Estado */}
                                    <div>
                                      <label className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/60 block mb-1">
                                        Estado
                                      </label>
                                      <select
                                        value={editEstado}
                                        onChange={(e) => setEditEstado(e.target.value as 'activa' | 'vencida')}
                                        className="w-full bg-[#1a1a1a] border border-white/20 rounded-xl px-3 py-2 text-xs text-white focus:border-[var(--color-primary-fixed)] focus:outline-none transition-colors cursor-pointer"
                                      >
                                        <option value="activa">Activa</option>
                                        <option value="vencida">Vencida</option>
                                      </select>
                                    </div>
                                  </div>

                                  {suscripcionMensaje && (
                                    <p className={`text-[11px] font-semibold ${
                                      suscripcionMensaje.tipo === 'ok' ? 'text-[var(--color-success-emerald)]' : 'text-[var(--color-danger-crimson)]'
                                    }`}>
                                      {suscripcionMensaje.texto}
                                    </p>
                                  )}

                                  <div className="flex items-center gap-2 pt-1">
                                    <Button
                                      size="sm"
                                      loading={guardandoSuscripcion}
                                      onClick={() => guardarEdicionSuscripcion(s)}
                                    >
                                      Guardar cambios
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      disabled={guardandoSuscripcion}
                                      onClick={cancelarEdicionSuscripcion}
                                    >
                                      Cancelar
                                    </Button>
                                  </div>
                                </div>
                              )
                            }

                            return (
                              <div key={s.suscripcionId} className="bg-[rgba(230,255,0,0.03)] border border-[rgba(230,255,0,0.1)] rounded-2xl p-4">
                                <div className="flex items-center justify-between mb-2">
                                  <span className="text-white font-bold text-base">{s.nombrePlan}</span>
                                  <div className="flex items-center gap-2">
                                    <Badge variant={s.estado === 'activa' ? 'success' : 'danger'}>
                                      {s.estado === 'activa' ? 'Activo' : 'Vencido'}
                                    </Badge>
                                    <button
                                      onClick={() => iniciarEdicionSuscripcion(s)}
                                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[var(--color-primary-fixed)] text-[10px] font-bold border border-white/10 transition-colors inline-flex items-center gap-1 cursor-pointer"
                                      title="Modificar fecha de vencimiento y sesiones"
                                    >
                                      <span className="material-symbols-outlined text-[13px]">edit_calendar</span>
                                      Editar
                                    </button>
                                  </div>
                                </div>
                                <div className="flex items-end gap-2 mt-4">
                                  <span className="font-display text-4xl font-black text-[var(--color-primary-fixed)] leading-none">
                                    {s.sesionesRestantes}
                                  </span>
                                  <span className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/60 mb-1">
                                    / {s.sesionesCompradas || '—'} sesiones
                                  </span>
                                </div>
                                <p className="text-xs text-[var(--color-on-surface-variant)]/60 mt-3">
                                  Vence: <span className="text-white font-medium">{new Date(s.fechaVencimiento).toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: '2-digit' })}</span>
                                </p>
                              </div>
                            )
                          })}
                        </div>
                      ) : (
                        <div className="bg-white/5 border border-white/10 rounded-2xl p-4 flex flex-col items-center justify-center py-8">
                          <span className="material-symbols-outlined text-white/20 text-4xl mb-2">fitness_center</span>
                          <p className="text-sm font-medium text-white/60">Sin suscripción activa</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Estadísticas de Estudiante */}
                  {selectedUser.rol === 'estudiante' && selectedUser.estadisticas && (
                    <div className="space-y-4 md:col-span-2 mt-2">
                      <h4 className="label-caps text-[10px] text-[var(--color-primary-fixed)] border-b border-[rgba(230,255,0,0.15)] pb-2">Asistencia (Histórico global)</h4>
                      <div className="grid grid-cols-3 gap-3">
                        <div className="bg-white/5 border border-white/10 rounded-xl p-3">
                          <span className="font-display text-2xl font-black text-white">{selectedUser.estadisticas.clasesAsistidas}</span>
                          <p className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 mt-1">Asistidas</p>
                        </div>
                        <div className="bg-white/5 border border-white/10 rounded-xl p-3">
                          <span className="font-display text-2xl font-black text-white">{selectedUser.estadisticas.clasesReservadas}</span>
                          <p className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 mt-1">Reservadas</p>
                        </div>
                        <div className="bg-[rgba(230,255,0,0.05)] border border-[rgba(230,255,0,0.2)] rounded-xl p-3">
                          <span className="font-display text-2xl font-black text-[var(--color-primary-fixed)]">{selectedUser.estadisticas.tasaAsistencia}%</span>
                          <p className="label-caps text-[9px] text-[var(--color-primary-fixed)]/60 mt-1">Tasa</p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Desempeño & Clases de Profesor */}
                  {selectedUser.rol === 'profesor' && (
                    <div className="space-y-4 md:col-span-2 mt-2">
                      <h4 className="label-caps text-[10px] text-[var(--color-primary-fixed)] border-b border-[rgba(230,255,0,0.15)] pb-2">Desempeño & Clases</h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="bg-[rgba(230,255,0,0.05)] border border-[rgba(230,255,0,0.2)] rounded-xl p-4 flex flex-col items-center justify-center">
                          <span className="font-display text-4xl font-black text-[var(--color-primary-fixed)]">{selectedUser.clasesDadas ?? 0}</span>
                          <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/60 mt-2">Clases Dadas (Histórico)</p>
                        </div>
                        <div className="bg-white/5 border border-white/10 rounded-xl p-4 flex flex-col items-center justify-center text-center gap-2">
                          <span className="material-symbols-outlined text-[var(--color-primary-fixed)] text-3xl">menu_book</span>
                          <div>
                            <p className="text-xs font-bold text-white">Supervisar sesiones del profesor</p>
                            <p className="text-[10px] text-[var(--color-on-surface-variant)]/60 mt-0.5">Revisa las clases asignadas y planes publicados.</p>
                          </div>
                          <Link
                            href={`/portal/clases?profesor=${selectedUser.uid}`}
                            className="mt-1 px-3 py-1.5 rounded-lg bg-[var(--color-primary-fixed)] text-black text-[10px] font-black uppercase tracking-wider hover:brightness-110 transition-all inline-flex items-center gap-1.5"
                          >
                            Ver clases y planes
                            <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
                          </Link>
                        </div>
                      </div>
                    </div>
                  )}
                  
                  {/* Salud & Nivel */}
                  {(selectedUser.eps || selectedUser.dificultades || selectedUser.nivel) && (
                    <div className="space-y-4 md:col-span-2 mt-2">
                      <h4 className="label-caps text-[10px] text-[var(--color-primary-fixed)] border-b border-[rgba(230,255,0,0.15)] pb-2">Salud & Nivel</h4>
                      <div className="flex flex-wrap gap-x-8 gap-y-4 text-sm">
                        {selectedUser.nivel && (
                          <div><span className="text-[var(--color-on-surface-variant)]/60 text-xs block mb-0.5">Nivel de entrenamiento</span><span className="text-white font-medium capitalize">{selectedUser.nivel}</span></div>
                        )}
                        {selectedUser.eps && (
                          <div><span className="text-[var(--color-on-surface-variant)]/60 text-xs block mb-0.5">EPS</span><span className="text-white font-medium uppercase">{selectedUser.eps}</span></div>
                        )}
                        {Array.isArray(selectedUser.dificultades) && selectedUser.dificultades.length > 0 && (
                          <div className="w-full">
                            <span className="text-[var(--color-on-surface-variant)]/60 text-xs block mb-1.5">Dificultades médicas</span>
                            <div className="flex flex-wrap gap-2">
                              {selectedUser.dificultades.map(d => (
                                <span key={d} className="px-2 py-1 bg-[rgba(239,68,68,0.15)] border border-[rgba(239,68,68,0.3)] text-[var(--color-danger-crimson)] text-xs rounded-md">
                                  {d}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                
                {/* Footer del Modal */}
                <div className="pt-6 mt-6 border-t border-white/10 flex items-center justify-between">
                  <p className="text-[10px] text-white/30">
                    ID: {selectedUser.uid} • Registrado: {selectedUser.fecha_registro ? new Date(selectedUser.fecha_registro).toLocaleDateString('es-CO') : '—'}
                  </p>
                  {selectedUser.rol !== 'admin' && (
                    <Button 
                      size="sm" 
                      variant={selectedUser.activo !== false ? 'ghost' : 'primary'}
                      onClick={() => toggleActivo(selectedUser.uid)}
                    >
                      {selectedUser.activo !== false ? 'Suspender usuario' : 'Reactivar usuario'}
                    </Button>
                  )}
                </div>
              </div>
            </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </GuardedShell>
  )
}
