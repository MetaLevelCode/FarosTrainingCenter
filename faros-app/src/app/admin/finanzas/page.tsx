'use client'

// ============================================================
// FAROS — Admin · Finanzas
// Lee colecciones `transacciones` y `movimientos`.
// Aprobar transacción → crea suscripción + movimiento ingreso.
// Rechazar → marca como rechazada con motivo.
// ============================================================

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { useRoleGuard } from '@/hooks/useRoleGuard'
import { GuardedShell } from '@/components/layout/AppShell'
import { Card, Badge, Button, Input, Spinner } from '@/components/ui'
import {
  getTransacciones, getMovimientosDesde, aprobarTransaccion,
  getCategorias, addMovimiento, crearCategoria,
  updateMovimiento, eliminarMovimiento, eliminarTransaccion,
} from '@/lib/firestore'
import type { Transaccion, Movimiento, Categoria } from '@/lib/types'
import { fmtCOP, resumenPlan } from '@/lib/planes'
import { BarraIngresosEgresos, TortaEgresosPorCategoria } from '@/components/admin/FinanzasCharts'
import { exportarFinanzasExcel, exportarReporteIA } from '@/lib/exportarExcel'
import { diasHastaFinDeMesColombia } from '@/lib/recurrencia'

const PALETA_CATEGORIAS = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9', '#e66767']
const NUEVA_CATEGORIA = '__nueva__'

const EASE = [0.22, 1, 0.36, 1] as const
const COP = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })

function timestampToInputDate(ts: number): string {
  const d = new Date(ts)
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

const PERIODO_TODO = 'todo'

function claveMes(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function Reveal({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay, ease: EASE }}
    >{children}</motion.div>
  )
}

export default function FinanzasPage() {
  const { authorized, loading, user } = useRoleGuard(['admin'])
  const [mounted, setMounted] = useState(false)
  const [transacciones, setTransacciones] = useState<Transaccion[]>([])
  const [movimientos, setMovimientos] = useState<Movimiento[]>([])
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [cargando, setCargando] = useState(true)
  const [procesando, setProcesando] = useState<string | null>(null)
  const [motivoRechazo, setMotivoRechazo] = useState<Record<string, string>>({})
  const [mostrarRechazo, setMostrarRechazo] = useState<string | null>(null)

  // ── Registrar movimiento manual ──
  const [mostrarForm, setMostrarForm] = useState(false)
  const [formTipo, setFormTipo] = useState<'ingreso' | 'egreso'>('egreso')
  const [formCategoriaId, setFormCategoriaId] = useState('')
  const [formNuevaCategoria, setFormNuevaCategoria] = useState('')
  const [formMonto, setFormMonto] = useState('')
  const [formDescripcion, setFormDescripcion] = useState('')
  const [formContexto, setFormContexto] = useState('')
  const [formFecha, setFormFecha] = useState(() => new Date().toISOString().slice(0, 10))
  // Periodo que se está viendo en KPIs e historial: 'YYYY-MM' o 'todo' (global). Arranca en el mes actual.
  const [mesSel, setMesSel] = useState(() => claveMes(Date.now()))
  const [guardandoMovimiento, setGuardandoMovimiento] = useState(false)
  const [errorMovimiento, setErrorMovimiento] = useState<string | null>(null)

  // ── Edición y eliminación de movimientos ──
  const [movimientoAEditar, setMovimientoAEditar] = useState<Movimiento | null>(null)
  const [editTipo, setEditTipo] = useState<'ingreso' | 'egreso'>('egreso')
  const [editCategoriaId, setEditCategoriaId] = useState('')
  const [editNuevaCategoria, setEditNuevaCategoria] = useState('')
  const [editMonto, setEditMonto] = useState('')
  const [editDescripcion, setEditDescripcion] = useState('')
  const [editContexto, setEditContexto] = useState('')
  const [editFecha, setEditFecha] = useState('')
  const [guardandoEdicion, setGuardandoEdicion] = useState(false)
  const [errorEdicion, setErrorEdicion] = useState<string | null>(null)

  // ── Despliegue de información de movimiento (modal de detalle) ──
  const [movimientoDetalle, setMovimientoDetalle] = useState<Movimiento | null>(null)

  const [movimientoAEliminar, setMovimientoAEliminar] = useState<Movimiento | null>(null)
  const [eliminandoMovimiento, setEliminandoMovimiento] = useState(false)

  // ── Eliminación de transacción ──
  const [transaccionAEliminar, setTransaccionAEliminar] = useState<Transaccion | null>(null)
  const [eliminandoTransaccion, setEliminandoTransaccion] = useState(false)
  // Override opcional del monto por tx (descuento acordado entre admin y alumno).
  // Si queda vacío, se cobra el precio congelado en la transacción.
  const [montoOverride, setMontoOverride] = useState<Record<string, string>>({})
  const [diasOverride, setDiasOverride] = useState<Record<string, string>>({})
  const [comprobanteModal, setComprobanteModal] = useState<string | null>(null)
  const [comprobanteProxyUrl, setComprobanteProxyUrl] = useState<string | null>(null)
  const [imgError, setImgError] = useState(false)
  const [imgLoading, setImgLoading] = useState(false)

  // ── Reporte financiero con IA (Gemini) ──
  // Sube el mismo Excel que ya se puede exportar arriba; el cliente lo
  // parsea (misma lib `xlsx` del export) y solo manda las filas al
  // servidor. Sin persistencia: el historial vive en este estado y se
  // reenvía completo en cada pregunta de seguimiento.
  const [datosIA, setDatosIA] = useState<{ movimientos: unknown[]; transacciones: unknown[] } | null>(null)
  const [historialIA, setHistorialIA] = useState<{ rol: 'user' | 'model'; texto: string }[]>([])
  const [cargandoIA, setCargandoIA] = useState(false)
  const [preguntaIA, setPreguntaIA] = useState('')
  const [errorIA, setErrorIA] = useState<string | null>(null)

  useEffect(() => {
    setMounted(true)
    // Sin tope de cantidad — "Balance" es un total histórico, no un
    // periodo acotado, así que no se puede recortar por cantidad.
    Promise.all([getTransacciones(), getMovimientosDesde(0), getCategorias()])
      .then(([ts, ms, cs]) => { setTransacciones(ts); setMovimientos(ms); setCategorias(cs) })
      .catch(console.error)
      .finally(() => setCargando(false))
  }, [])

  const categoriasDelTipo = useMemo(
    () => categorias.filter((c) => c.tipo === formTipo),
    [categorias, formTipo],
  )

  const transaccionesMap = useMemo(() => {
    const map = new Map<string, Transaccion>()
    for (const t of transacciones) {
      map.set(t.id, t)
      if (t.transaccionId) map.set(t.transaccionId, t)
    }
    return map
  }, [transacciones])

  function formatFechaExacta(ts: number) {
    const d = new Date(ts)
    return d.toLocaleDateString('es-CO', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
  }

  function formatHoraExacta(ts: number) {
    const d = new Date(ts)
    return d.toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    })
  }

  async function abrirComprobante(url: string) {
    setComprobanteModal(url)
    setImgError(false)
    setImgLoading(true)
    setComprobanteProxyUrl(null)
    try {
      const { getAuth } = await import('firebase/auth')
      const idToken = await getAuth().currentUser?.getIdToken()
      if (!idToken) throw new Error('sin token')
      const res = await fetch(
        `/api/comprobante?url=${encodeURIComponent(url)}`,
        { headers: { Authorization: `Bearer ${idToken}` } },
      )
      if (!res.ok) throw new Error(`${res.status}`)
      const blob = await res.blob()
      setComprobanteProxyUrl(URL.createObjectURL(blob))
    } catch {
      setImgError(true)
    } finally {
      setImgLoading(false)
    }
  }

  async function registrarMovimiento() {
    setErrorMovimiento(null)

    const montoNum = Number(formMonto.replace(/[.\s]/g, ''))
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      setErrorMovimiento('El monto debe ser un número mayor a 0.')
      return
    }
    if (!formDescripcion.trim()) {
      setErrorMovimiento('Escribe una descripción.')
      return
    }
    if (!formCategoriaId) {
      setErrorMovimiento('Elige una categoría.')
      return
    }
    if (formCategoriaId === NUEVA_CATEGORIA && !formNuevaCategoria.trim()) {
      setErrorMovimiento('Escribe el nombre de la nueva categoría.')
      return
    }

    setGuardandoMovimiento(true)
    try {
      let categoriaId = formCategoriaId
      let categoriaNombre = categorias.find((c) => c.id === categoriaId)?.nombre ?? ''

      if (categoriaId === NUEVA_CATEGORIA) {
        const nombre = formNuevaCategoria.trim()
        const color = PALETA_CATEGORIAS[categoriasDelTipo.length % PALETA_CATEGORIAS.length]
        categoriaId = await crearCategoria({ nombre, tipo: formTipo, color })
        categoriaNombre = nombre
        setCategorias((prev) => [...prev, { id: categoriaId, categoriaId, nombre, tipo: formTipo, color }])
      }

      // Si la fecha elegida es la de hoy, guardamos la hora actual.
      // Si es otra fecha, usamos mediodía local para evitar desfases de zona horaria.
      const hoyStr = new Date().toISOString().slice(0, 10)
      const fecha = formFecha === hoyStr
        ? Date.now()
        : new Date(`${formFecha}T12:00:00`).getTime()

      const contexto = formContexto.trim() || null

      await addMovimiento({
        tipo: formTipo, monto: montoNum, categoriaId, categoriaNombre,
        descripcion: formDescripcion.trim(), contexto, fecha, origen: 'manual', transaccionId: null,
      })

      setMovimientos((prev) => [
        {
          id: `local-${Date.now()}`, movimientoId: '', tipo: formTipo, monto: montoNum,
          categoriaId, categoriaNombre, descripcion: formDescripcion.trim(),
          contexto, fecha, origen: 'manual', transaccionId: null, creadoEn: Date.now(),
        },
        ...prev,
      ])

      setFormMonto('')
      setFormDescripcion('')
      setFormContexto('')
      setFormCategoriaId('')
      setFormNuevaCategoria('')
      setMostrarForm(false)
    } catch (err: any) {
      setErrorMovimiento(err.message ?? 'No se pudo registrar el movimiento.')
    } finally {
      setGuardandoMovimiento(false)
    }
  }

  const categoriasDelTipoEdit = useMemo(
    () => categorias.filter((c) => c.tipo === editTipo),
    [categorias, editTipo],
  )

  function abrirEdicion(m: Movimiento) {
    setMovimientoAEditar(m)
    setEditTipo(m.tipo)
    setEditMonto(String(m.monto))
    setEditDescripcion(m.descripcion)
    setEditContexto(m.contexto ?? '')
    setEditFecha(timestampToInputDate(m.fecha))
    setEditCategoriaId(m.categoriaId || '')
    setEditNuevaCategoria('')
    setErrorEdicion(null)
  }

  async function guardarEdicion() {
    if (!movimientoAEditar) return
    setErrorEdicion(null)

    const montoNum = Number(editMonto.replace(/[.\s]/g, ''))
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      setErrorEdicion('El monto debe ser un número mayor a 0.')
      return
    }
    if (!editDescripcion.trim()) {
      setErrorEdicion('Escribe una descripción.')
      return
    }
    if (!editCategoriaId) {
      setErrorEdicion('Elige una categoría.')
      return
    }
    if (editCategoriaId === NUEVA_CATEGORIA && !editNuevaCategoria.trim()) {
      setErrorEdicion('Escribe el nombre de la nueva categoría.')
      return
    }

    setGuardandoEdicion(true)
    try {
      let categoriaId = editCategoriaId
      let categoriaNombre = categorias.find((c) => c.id === categoriaId)?.nombre ?? ''

      if (categoriaId === NUEVA_CATEGORIA) {
        const nombre = editNuevaCategoria.trim()
        const color = PALETA_CATEGORIAS[categoriasDelTipoEdit.length % PALETA_CATEGORIAS.length]
        categoriaId = await crearCategoria({ nombre, tipo: editTipo, color })
        categoriaNombre = nombre
        setCategorias((prev) => [...prev, { id: categoriaId, categoriaId, nombre, tipo: editTipo, color }])
      }

      const fecha = new Date(`${editFecha}T12:00:00`).getTime()
      const idDoc = movimientoAEditar.id || movimientoAEditar.movimientoId
      const contexto = editContexto.trim() || null

      await updateMovimiento(idDoc, {
        tipo: editTipo,
        monto: montoNum,
        categoriaId,
        categoriaNombre,
        descripcion: editDescripcion.trim(),
        contexto,
        fecha,
      })

      setMovimientos((prev) =>
        prev.map((item) =>
          (item.id === idDoc || item.movimientoId === idDoc)
            ? {
                ...item,
                tipo: editTipo,
                monto: montoNum,
                categoriaId,
                categoriaNombre,
                descripcion: editDescripcion.trim(),
                contexto,
                fecha,
                actualizadoEn: Date.now(),
              }
            : item,
        ),
      )

      if (movimientoDetalle && (movimientoDetalle.id === idDoc || movimientoDetalle.movimientoId === idDoc)) {
        setMovimientoDetalle((prev) => prev ? {
          ...prev,
          tipo: editTipo,
          monto: montoNum,
          categoriaId,
          categoriaNombre,
          descripcion: editDescripcion.trim(),
          contexto,
          fecha,
          actualizadoEn: Date.now(),
        } : null)
      }

      setMovimientoAEditar(null)
    } catch (err: any) {
      setErrorEdicion(err.message ?? 'No se pudo actualizar el movimiento.')
    } finally {
      setGuardandoEdicion(false)
    }
  }

  function confirmarEliminacion(m: Movimiento) {
    setMovimientoAEliminar(m)
  }

  async function ejecutarEliminacion() {
    if (!movimientoAEliminar) return
    setEliminandoMovimiento(true)
    try {
      const idDoc = movimientoAEliminar.id || movimientoAEliminar.movimientoId
      await eliminarMovimiento(idDoc)
      setMovimientos((prev) => prev.filter((m) => m.id !== idDoc && m.movimientoId !== idDoc))
      setMovimientoAEliminar(null)
    } catch (err: any) {
      alert(err.message ?? 'No se pudo eliminar el movimiento.')
    } finally {
      setEliminandoMovimiento(false)
    }
  }

  async function ejecutarEliminacionTransaccion() {
    if (!transaccionAEliminar) return
    setEliminandoTransaccion(true)
    try {
      await eliminarTransaccion(transaccionAEliminar.id)
      setTransacciones((prev) => prev.filter((t) => t.id !== transaccionAEliminar.id))
      setTransaccionAEliminar(null)
    } catch (err: any) {
      alert(err.message ?? 'No se pudo eliminar la transacción.')
    } finally {
      setEliminandoTransaccion(false)
    }
  }

  const pendientes = useMemo(() => transacciones.filter((t) => t.estado === 'pendiente'), [transacciones])
  const historial = useMemo(() => transacciones.filter((t) => t.estado !== 'pendiente'), [transacciones])

  const esTodo = mesSel === PERIODO_TODO
  const movimientosMes = useMemo(
    () => (esTodo ? movimientos : movimientos.filter((m) => claveMes(m.fecha) === mesSel)),
    [movimientos, mesSel, esTodo],
  )
  const ingresosTotal = useMemo(
    () => movimientosMes.filter((m) => m.tipo === 'ingreso').reduce((s, m) => s + m.monto, 0),
    [movimientosMes],
  )
  const egresosTotal = useMemo(
    () => movimientosMes.filter((m) => m.tipo === 'egreso').reduce((s, m) => s + m.monto, 0),
    [movimientosMes],
  )
  // Balance histórico (todos los meses), se muestra como referencia.
  const balanceAcumulado = useMemo(
    () => movimientos.reduce((s, m) => s + (m.tipo === 'ingreso' ? m.monto : -m.monto), 0),
    [movimientos],
  )
  // Meses con movimientos + el actual, del más reciente al más antiguo.
  const mesesDisponibles = useMemo(() => {
    const claves = new Set<string>([claveMes(Date.now())])
    for (const m of movimientos) claves.add(claveMes(m.fecha))
    return Array.from(claves).sort().reverse().map((clave) => {
      const [y, mo] = clave.split('-').map(Number)
      const d = new Date(y, mo - 1, 1)
      return {
        clave,
        label: d.toLocaleDateString('es-CO', { month: 'short' }).replace('.', ''),
        anio: y,
      }
    })
  }, [movimientos])
  const sufijoPeriodo = esTodo ? 'totales' : 'del mes'

  async function aprobar(t: Transaccion) {
    if (!user) return

    // Determinar el monto final: override del admin (si escribió algo) o monto de la tx.
    const overrideStr = montoOverride[t.id]?.trim() ?? ''
    let montoFinal = t.monto
    if (overrideStr !== '') {
      const parsed = Number(overrideStr.replace(/[.\s]/g, ''))
      if (!Number.isFinite(parsed) || parsed <= 0) {
        alert('El monto override debe ser un número mayor a 0.')
        return
      }
      montoFinal = parsed
    }
    if (!Number.isFinite(montoFinal) || montoFinal <= 0) {
      alert('Esta transacción no tiene monto definido. Escribe uno en el campo "Ajustar monto".')
      return
    }

    const overrideDiasStr = diasOverride[t.id]?.trim() ?? ''
    let diasFinal: number | undefined = undefined
    if (overrideDiasStr !== '') {
      const parsedDias = parseInt(overrideDiasStr, 10)
      if (isNaN(parsedDias) || parsedDias <= 0) {
        alert('La duración en días debe ser un número mayor a 0.')
        return
      }
      diasFinal = parsedDias
    }

    const alumno = t.nombre_usuario ?? t.usuarioId
    const plan = t.nombre_plan ?? 'Plan solicitado'
    const msg = `Aprobar el pago de ${alumno}:\n\n  Plan: ${plan}\n  Cobrar: ${fmtCOP(montoFinal)}${diasFinal ? `\n  Duración: ${diasFinal} días` : ''}\n\n¿Continuar?`
    if (!window.confirm(msg)) return

    setProcesando(t.id)
    try {
      const opts: { montoOverride?: number; diasOverride?: number } = {}
      if (overrideStr !== '') opts.montoOverride = montoFinal
      if (diasFinal !== undefined) opts.diasOverride = diasFinal
      await aprobarTransaccion(t.id, user.uid, Object.keys(opts).length > 0 ? opts : undefined)
      setTransacciones((prev) => prev.map((x) => x.id === t.id
        ? { ...x, estado: 'aprobada', monto: montoFinal } : x))
      getMovimientosDesde(0).then(setMovimientos).catch(console.error)
    } catch (err: any) {
      console.error(err)
      alert(err?.message ?? 'No se pudo aprobar la transacción. Intenta de nuevo.')
    } finally {
      setProcesando(null)
    }
  }

  async function rechazar(t: Transaccion) {
    if (!user) return
    const motivo = motivoRechazo[t.id] ?? 'Sin motivo especificado'
    setProcesando(t.id)
    try {
      const { getAuth } = await import('firebase/auth')
      const idToken = await getAuth().currentUser?.getIdToken()
      if (!idToken) throw new Error('Sesión expirada')

      const res = await fetch(`/api/transacciones/${t.id}/rechazar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${idToken}` },
        body: JSON.stringify({ motivo }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error ?? `HTTP ${res.status}`)
      }
      setTransacciones((prev) => prev.map((x) => x.id === t.id
        ? { ...x, estado: 'rechazada', motivo_rechazo: motivo, comprobante_url: null, fecha_comprobante: null }
        : x))
      setMostrarRechazo(null)
    } catch (err: any) {
      console.error(err)
      alert(err?.message ?? 'No se pudo rechazar la transacción.')
    } finally {
      setProcesando(null)
    }
  }

  async function llamarIA(payload: { movimientos: unknown[]; transacciones: unknown[]; historial: { rol: 'user' | 'model'; texto: string }[] }) {
    const { getAuth } = await import('firebase/auth')
    const idToken = await getAuth().currentUser?.getIdToken()
    if (!idToken) throw new Error('Sesión expirada')

    const res = await fetch('/api/admin/finanzas/ia', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
    return data.texto as string
  }

  async function subirExcelYAnalizar(file: File) {
    setErrorIA(null)
    setCargandoIA(true)
    try {
      const XLSX = await import('xlsx')
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(buf, { type: 'array' })
      const hojaMov = wb.Sheets['Movimientos']
      const hojaTx = wb.Sheets['Transacciones']
      const movimientos = hojaMov ? XLSX.utils.sheet_to_json(hojaMov) : []
      const transacciones = hojaTx ? XLSX.utils.sheet_to_json(hojaTx) : []
      if (movimientos.length === 0 && transacciones.length === 0) {
        throw new Error('Ese archivo no tiene datos en las hojas "Movimientos" o "Transacciones". ¿Es el Excel exportado desde este panel?')
      }

      setDatosIA({ movimientos, transacciones })
      const texto = await llamarIA({ movimientos, transacciones, historial: [] })
      setHistorialIA([{ rol: 'model', texto }])
    } catch (err: any) {
      setErrorIA(err?.message ?? 'No se pudo generar el reporte.')
    } finally {
      setCargandoIA(false)
    }
  }

  async function preguntarIA() {
    const pregunta = preguntaIA.trim()
    if (!pregunta || !datosIA || cargandoIA) return

    setErrorIA(null)
    setPreguntaIA('')
    const nuevoHistorial: { rol: 'user' | 'model'; texto: string }[] = [...historialIA, { rol: 'user', texto: pregunta }]
    setHistorialIA(nuevoHistorial)
    setCargandoIA(true)
    try {
      const texto = await llamarIA({ ...datosIA, historial: nuevoHistorial })
      setHistorialIA([...nuevoHistorial, { rol: 'model', texto }])
    } catch (err: any) {
      setErrorIA(err?.message ?? 'No se pudo obtener la respuesta.')
    } finally {
      setCargandoIA(false)
    }
  }

  function reiniciarIA() {
    setDatosIA(null)
    setHistorialIA([])
    setErrorIA(null)
    setPreguntaIA('')
  }

  return (
    <GuardedShell authorized={authorized} loading={loading} title="Finanzas">
      <div className="space-y-8">

        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="label-caps text-[var(--color-primary-fixed)] mb-3 tracking-[0.3em]">Resumen financiero</p>
              <h2 className="font-display text-display-lg text-white leading-none tracking-tighter uppercase">
                Finanzas
              </h2>
            </div>
            <div className="flex gap-3">
              <Button variant="outline" size="sm" onClick={() => exportarFinanzasExcel(movimientos, transacciones)}>
                <span className="material-symbols-outlined text-[16px]">download</span>
                Exportar a Excel
              </Button>
              <Button size="sm" onClick={() => { setErrorMovimiento(null); setMostrarForm((v) => !v) }}>
                <span className="material-symbols-outlined text-[16px]">add</span>
                Registrar movimiento
              </Button>
            </div>
          </div>
        </Reveal>

        {/* ── Formulario: registrar movimiento manual ── */}
        {mostrarForm && (
          <Reveal>
            <Card>
              <div className="flex items-center justify-between mb-5">
                <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight">
                  Registrar movimiento
                </h3>
                <button
                  onClick={() => setMostrarForm(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-white hover:bg-white/10 transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>

              <div className="space-y-4">
                <div className="flex gap-3">
                  {(['egreso', 'ingreso'] as const).map((tipo) => (
                    <button
                      key={tipo}
                      onClick={() => { setFormTipo(tipo); setFormCategoriaId('') }}
                      className={`flex-1 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wide transition-colors ${
                        formTipo === tipo
                          ? tipo === 'ingreso'
                            ? 'bg-[var(--color-success-emerald)] text-black'
                            : 'bg-[var(--color-danger-crimson)] text-white'
                          : 'bg-white/5 text-[var(--color-on-surface-variant)]/60 border border-white/10'
                      }`}
                    >
                      {tipo === 'ingreso' ? 'Ingreso' : 'Egreso'}
                    </button>
                  ))}
                </div>

                <Input
                  label="Descripción"
                  value={formDescripcion}
                  onChange={(e) => setFormDescripcion(e.target.value)}
                  placeholder="Ej. Arriendo piscina, compra de material..."
                  maxLength={200}
                />

                <div className="flex flex-col gap-2">
                  <label className="label-caps text-[10px] text-[var(--color-on-surface-variant)]">
                    Contexto / Observaciones <span className="text-[var(--color-on-surface-variant)]/50">(opcional)</span>
                  </label>
                  <textarea
                    value={formContexto}
                    onChange={(e) => setFormContexto(e.target.value)}
                    placeholder="Detalles adicionales, proveedor, notas sobre el alumno o transacción..."
                    rows={2}
                    maxLength={500}
                    className="w-full bg-white/5 border border-white/5 rounded-2xl px-6 py-3.5 text-sm text-white placeholder:text-white/20 focus:border-[rgba(230,255,0,0.5)] focus:outline-none resize-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Monto (COP)"
                    inputMode="numeric"
                    value={formMonto}
                    onChange={(e) => setFormMonto(e.target.value)}
                    placeholder="Ej. 150000"
                  />
                  <Input
                    label="Fecha"
                    type="date"
                    value={formFecha}
                    onChange={(e) => setFormFecha(e.target.value)}
                    className="[color-scheme:dark]"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <label className="label-caps text-[10px] text-[var(--color-on-surface-variant)]">Categoría</label>
                  <select
                    value={formCategoriaId}
                    onChange={(e) => setFormCategoriaId(e.target.value)}
                    className="w-full bg-white/5 border border-white/5 rounded-2xl px-6 py-4 text-sm text-white focus:border-[rgba(230,255,0,0.5)] focus:outline-none"
                  >
                    <option value="" disabled>Elige una categoría…</option>
                    {categoriasDelTipo.map((c) => (
                      <option key={c.id} value={c.id}>{c.nombre}</option>
                    ))}
                    <option value={NUEVA_CATEGORIA}>+ Nueva categoría…</option>
                  </select>
                </div>

                {formCategoriaId === NUEVA_CATEGORIA && (
                  <Input
                    label={`Nombre de la nueva categoría de ${formTipo}`}
                    value={formNuevaCategoria}
                    onChange={(e) => setFormNuevaCategoria(e.target.value)}
                    placeholder="Ej. Mantenimiento"
                    maxLength={60}
                  />
                )}

                {errorMovimiento && (
                  <p className="text-xs text-[var(--color-danger-crimson)]">{errorMovimiento}</p>
                )}

                <Button fullWidth loading={guardandoMovimiento} onClick={registrarMovimiento}>
                  Guardar movimiento
                </Button>
              </div>
            </Card>
          </Reveal>
        )}

        {/* ── Selector de periodo ── */}
        <div
          role="tablist"
          aria-label="Periodo de finanzas"
          className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {[{ clave: PERIODO_TODO, label: 'Todo', anio: null as number | null }, ...mesesDisponibles].map((p, i, arr) => {
            const activo = p.clave === mesSel
            // Muestra el año solo cuando cambia respecto al chip anterior.
            const mostrarAnio = p.anio !== null && (i === 1 || arr[i - 1].anio !== p.anio)
            return (
              <button
                key={p.clave}
                type="button"
                role="tab"
                aria-selected={activo}
                onClick={() => setMesSel(p.clave)}
                className={`relative shrink-0 rounded-full px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors ${
                  activo ? 'text-[var(--color-on-primary,#000)]' : 'text-white/60 hover:text-white bg-white/5 hover:bg-white/10'
                }`}
              >
                {activo && (
                  <motion.span
                    layoutId="periodo-activo"
                    className="absolute inset-0 rounded-full bg-[var(--color-primary-fixed)]"
                    transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  />
                )}
                <span className="relative z-10">
                  {p.label}
                  {mostrarAnio && <span className="opacity-60"> {String(p.anio).slice(2)}</span>}
                </span>
              </button>
            )
          })}
        </div>

        {/* ── KPIs ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: `Ingresos ${sufijoPeriodo}`, value: COP.format(ingresosTotal), tone: 'success', icon: 'trending_up' },
            { label: `Egresos ${sufijoPeriodo}`, value: COP.format(egresosTotal), tone: 'danger', icon: 'trending_down' },
            { label: `Balance ${sufijoPeriodo}`, value: COP.format(ingresosTotal - egresosTotal), tone: 'primary', icon: 'account_balance' },
            { label: 'Pendientes', value: String(pendientes.length), tone: 'white', icon: 'pending' },
          ].map((s, i) => (
            <Reveal key={s.label} delay={0.05 * i}>
              <Card>
                <span className={`material-symbols-outlined text-[20px] mb-3 ${
                  s.tone === 'success' ? 'text-[var(--color-success-emerald)]'
                  : s.tone === 'danger' ? 'text-[var(--color-danger-crimson)]'
                  : s.tone === 'primary' ? 'text-[var(--color-primary-fixed)]'
                  : 'text-white/40'
                }`}>{s.icon}</span>
                <p className={`font-display text-xl font-black leading-none ${
                  s.tone === 'success' ? 'text-[var(--color-success-emerald)]'
                  : s.tone === 'danger' ? 'text-[var(--color-danger-crimson)]'
                  : s.tone === 'primary' ? 'text-[var(--color-primary-fixed)]'
                  : 'text-white'
                }`}>{s.value}</p>
                <p className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 mt-2">{s.label}</p>
                {s.label.startsWith('Balance') && !esTodo && (
                  <p className="text-[10px] text-[var(--color-on-surface-variant)]/50 mt-1">
                    Acumulado: {COP.format(balanceAcumulado)}
                  </p>
                )}
              </Card>
            </Reveal>
          ))}
        </div>

        {/* ── Análisis ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Reveal delay={0.1}>
            <BarraIngresosEgresos movimientos={movimientos} />
          </Reveal>
          <Reveal delay={0.14}>
            <TortaEgresosPorCategoria movimientos={movimientos} />
          </Reveal>
        </div>

        {/* ── Reporte financiero con IA ── */}
        <Reveal delay={0.18}>
          <Card>
            <div className="flex items-center justify-between mb-5 gap-4">
              <div>
                <p className="label-caps text-[10px] text-[var(--color-primary-fixed)] tracking-[0.3em] mb-1">Análisis con IA</p>
                <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight">
                  Reporte financiero
                </h3>
              </div>
              {historialIA.length > 0 && (
                <div className="flex items-center gap-4 shrink-0">
                  <button
                    onClick={() => exportarReporteIA(historialIA)}
                    className="label-caps text-[10px] text-[var(--color-primary-fixed)] hover:opacity-80 transition-opacity inline-flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-[14px]">print</span>
                    Exportar
                  </button>
                  <button
                    onClick={reiniciarIA}
                    className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/60 hover:text-white transition-colors"
                  >
                    Nuevo reporte
                  </button>
                </div>
              )}
            </div>

            {historialIA.length === 0 ? (
              <div className="space-y-4">
                <p className="text-sm text-[var(--color-on-surface-variant)]/70">
                  Sube el Excel que exportas arriba y Gemini analizará ingresos, egresos y transacciones para
                  señalar patrones que no son obvios a simple vista y darte recomendaciones para mejorar la
                  salud financiera del negocio.
                </p>
                <label className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed border-white/10 rounded-2xl py-8 transition-colors ${cargandoIA ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:border-[rgba(230,255,0,0.4)]'}`}>
                  <span className="material-symbols-outlined text-[28px] text-[var(--color-on-surface-variant)]/50">upload_file</span>
                  <span className="text-xs text-[var(--color-on-surface-variant)]/60">
                    {cargandoIA ? 'Analizando…' : 'Elige el .xlsx exportado de Finanzas'}
                  </span>
                  <input
                    type="file"
                    accept=".xlsx"
                    className="hidden"
                    disabled={cargandoIA}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) subirExcelYAnalizar(file)
                      e.target.value = ''
                    }}
                  />
                </label>
                {cargandoIA && <div className="flex justify-center py-2"><Spinner /></div>}
                {errorIA && <p className="text-xs text-[var(--color-danger-crimson)]">{errorIA}</p>}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-4 max-h-[520px] overflow-y-auto pr-1">
                  {historialIA.map((h, i) => (
                    <div key={i} className={h.rol === 'user' ? 'flex justify-end' : ''}>
                      <div className={h.rol === 'user'
                        ? 'max-w-[85%] bg-[rgba(230,255,0,0.1)] border border-[rgba(230,255,0,0.2)] rounded-2xl px-4 py-3 text-sm text-white whitespace-pre-wrap'
                        : 'bg-white/[0.03] border border-white/10 rounded-2xl px-4 py-4 text-sm text-[var(--color-on-surface)] whitespace-pre-wrap leading-relaxed'
                      }>
                        {h.texto}
                      </div>
                    </div>
                  ))}
                  {cargandoIA && <div className="flex justify-start py-2"><Spinner /></div>}
                </div>

                {errorIA && <p className="text-xs text-[var(--color-danger-crimson)]">{errorIA}</p>}

                <div className="flex gap-3 pt-4 border-t border-white/10">
                  <input
                    value={preguntaIA}
                    onChange={(e) => setPreguntaIA(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') preguntarIA() }}
                    placeholder="Pregúntale algo puntual al reporte…"
                    disabled={cargandoIA}
                    className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 focus:border-[rgba(230,255,0,0.5)] focus:outline-none"
                  />
                  <Button size="sm" loading={cargandoIA} disabled={!preguntaIA.trim()} onClick={preguntarIA}>
                    Preguntar
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </Reveal>

        {/* ── Transacciones pendientes ── */}
        <Reveal delay={0.16}>
          <Card padding="none" className="overflow-hidden">
            <div className="p-6 md:p-8 border-b border-white/10 bg-white/[0.02] flex items-center justify-between">
              <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight">
                Pagos pendientes de aprobar
              </h3>
              {pendientes.length > 0 && (
                <Badge variant="danger">{pendientes.length}</Badge>
              )}
            </div>

            {cargando ? (
              <div className="px-6 py-10 text-center text-sm text-[var(--color-on-surface-variant)]/40">Cargando…</div>
            ) : pendientes.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-[var(--color-on-surface-variant)]/60">
                No hay pagos pendientes de revisión.
              </div>
            ) : (
              <div className="divide-y divide-white/5">
                {pendientes.map((t) => (
                  <div key={t.id} className="p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-display font-black text-white truncate">{t.nombre_usuario ?? t.usuarioId}</p>
                        <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50 mt-1 truncate">
                          {t.nombre_plan ?? t.planId} · {new Date(t.fecha_solicitud).toLocaleDateString('es-CO')}
                        </p>
                        {/* Resumen del plan que armó el alumno en el wizard */}
                        {t.seleccion && (
                          <p className="text-xs text-[var(--color-on-surface-variant)]/60 mt-1">
                            Solicitud: {resumenPlan(t.seleccion).subtitulo}
                            {t.monto_disponible === false && ' · Tarifa por confirmar'}
                          </p>
                        )}
                        {t.comprobante_url && (
                          <button
                            onClick={() => abrirComprobante(t.comprobante_url!)}
                            className="label-caps text-[10px] text-[var(--color-primary-fixed)] mt-1 inline-flex items-center gap-1 hover:underline"
                          >
                            <span className="material-symbols-outlined text-[14px]">receipt</span>
                            Ver comprobante
                          </button>
                        )}
                      </div>
                      <p className="font-display text-xl font-black text-[var(--color-primary-fixed)] shrink-0">
                        {t.monto > 0 ? COP.format(t.monto) : 'Por confirmar'}
                      </p>
                    </div>

                    <div className="space-y-3">
                      {/* Ajuste opcional del monto (descuento acordado o
                          "tarifa por confirmar"). Vacío → cobra el precio congelado. */}
                      <div>
                        <label className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 block mb-1.5">
                          {t.monto > 0
                            ? `Ajustar monto (opcional) · precio del alumno: ${fmtCOP(t.monto)}`
                            : 'Definir monto (obligatorio · el alumno pidió tarifa por confirmar)'}
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={montoOverride[t.id] ?? ''}
                          onChange={(e) => setMontoOverride((prev) => ({ ...prev, [t.id]: e.target.value }))}
                          placeholder={t.monto > 0 ? `Dejar vacío para cobrar ${fmtCOP(t.monto)}` : 'Ej: 120000'}
                          className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white placeholder:text-white/20 focus:border-[rgba(230,255,0,0.5)] focus:outline-none"
                        />
                      </div>
                      
                      {/* Ajuste opcional de duración */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">
                            Ajustar duración en días (opcional · estándar: 30 días)
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const dias = diasHastaFinDeMesColombia()
                              setDiasOverride((prev) => ({ ...prev, [t.id]: String(dias) }))
                            }}
                            className="label-caps text-[9px] font-bold text-[var(--color-primary-fixed)] hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[12px]">calendar_today</span>
                            Fin de mes ({diasHastaFinDeMesColombia()} días)
                          </button>
                        </div>
                        <input
                          type="number"
                          min={1}
                          value={diasOverride[t.id] ?? ''}
                          onChange={(e) => setDiasOverride((prev) => ({ ...prev, [t.id]: e.target.value }))}
                          placeholder="Ej: 15 (dejar vacío para duración estándar)"
                          className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white placeholder:text-white/20 focus:border-[rgba(230,255,0,0.5)] focus:outline-none"
                        />
                        {/* Preview en tiempo real del vencimiento */}
                        <p className="text-[10px] text-white/50 mt-1.5 flex items-center gap-1">
                          <span className="material-symbols-outlined text-[12px] text-[var(--color-primary-fixed)]">event_available</span>
                          Vencerá el:{' '}
                          <span className="text-white font-medium">
                            {(() => {
                              const d = parseInt(diasOverride[t.id] ?? '', 10)
                              const duracion = !isNaN(d) && d > 0 ? d : 30
                              const f = new Date(Date.now() + duracion * 86_400_000)
                              return f.toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: '2-digit' })
                            })()}
                          </span>
                        </p>
                      </div>
                    </div>

                    {mostrarRechazo === t.id ? (
                      <div className="space-y-3">
                        <input
                          value={motivoRechazo[t.id] ?? ''}
                          onChange={(e) => setMotivoRechazo((prev) => ({ ...prev, [t.id]: e.target.value }))}
                          placeholder="Motivo del rechazo..."
                          className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white placeholder:text-white/20 focus:border-[rgba(230,255,0,0.5)] focus:outline-none"
                        />
                        <div className="flex gap-3">
                          <Button size="sm" variant="danger" loading={procesando === t.id} onClick={() => rechazar(t)}>
                            Confirmar rechazo
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setMostrarRechazo(null)}>
                            Cancelar
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex gap-3">
                        <Button size="sm" loading={procesando === t.id} onClick={() => aprobar(t)}>
                          Aprobar
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setMostrarRechazo(t.id)}>
                          Rechazar
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </Reveal>

        {/* ── Historial de movimientos ── */}
        <Reveal delay={0.22}>
          <Card padding="none" className="overflow-hidden">
            <div className="p-6 md:p-8 border-b border-white/10 bg-white/[0.02] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight">
                  Historial de movimientos
                </h3>
                <p className="text-xs text-[var(--color-on-surface-variant)]/60 mt-1">
                  Toca o haz clic en cualquier fila para ver el desglose completo, hora exacta, alumno y contexto.
                </p>
              </div>
              <Badge variant="default">{movimientosMes.length} registros</Badge>
            </div>
            {movimientosMes.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-[var(--color-on-surface-variant)]/60">
                {esTodo ? 'Sin movimientos registrados.' : 'Sin movimientos registrados en este mes.'}
              </div>
            ) : (
              <>
                {/* ── Vista móvil: Lista táctil de movimientos ── */}
                <div className="md:hidden divide-y divide-white/5">
                  {movimientosMes.map((m) => {
                    const linkedTx = m.transaccionId ? transaccionesMap.get(m.transaccionId) : null
                    const alumno = m.nombreUsuario || linkedTx?.nombre_usuario || null
                    const horaTexto = formatHoraExacta(m.creadoEn || m.fecha)
                    const esIngreso = m.tipo === 'ingreso'

                    return (
                      <div
                        key={m.id}
                        onClick={() => setMovimientoDetalle(m)}
                        className="p-4 active:bg-white/[0.08] transition-colors cursor-pointer space-y-2"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                              <Badge variant={esIngreso ? 'success' : 'danger'}>
                                {esIngreso ? 'Ingreso' : 'Egreso'}
                              </Badge>
                              <Badge variant="default" className="text-[10px]">
                                {m.categoriaNombre}
                              </Badge>
                            </div>
                            <p className="text-sm font-semibold text-white truncate">
                              {m.descripcion}
                            </p>
                            {alumno && (
                              <p className="text-xs text-[var(--color-primary-fixed)] font-medium flex items-center gap-1 mt-0.5 truncate">
                                <span className="material-symbols-outlined text-[13px]">person</span>
                                {alumno}
                              </p>
                            )}
                          </div>

                          <div className="text-right shrink-0">
                            <p className={`font-display text-base font-black ${
                              esIngreso ? 'text-[var(--color-success-emerald)]' : 'text-[var(--color-danger-crimson)]'
                            }`}>
                              {esIngreso ? '+' : '−'}{COP.format(m.monto)}
                            </p>
                            <p className="text-[10px] text-[var(--color-on-surface-variant)]/60 font-mono mt-0.5">
                              {new Date(m.fecha).toLocaleDateString('es-CO', { day: '2-digit', month: 'short' })}
                            </p>
                            <p className="text-[10px] text-[var(--color-on-surface-variant)]/40 font-mono">
                              {horaTexto}
                            </p>
                          </div>
                        </div>

                        {m.contexto && (
                          <p className="text-[11px] text-[var(--color-on-surface-variant)]/70 italic truncate flex items-center gap-1 bg-white/[0.02] p-2 rounded-lg border border-white/5">
                            <span className="material-symbols-outlined text-[13px] opacity-60 shrink-0">notes</span>
                            <span className="truncate">{m.contexto}</span>
                          </p>
                        )}

                        <div className="flex items-center justify-between pt-1 border-t border-white/5 text-[10px] text-[var(--color-on-surface-variant)]/50">
                          <span className="flex items-center gap-1 text-[var(--color-primary-fixed)] font-medium">
                            <span className="material-symbols-outlined text-[13px]">touch_app</span>
                            Toca para ver detalles
                          </span>
                          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => abrirEdicion(m)}
                              className="px-2 py-1 rounded text-white/70 hover:text-white transition-colors"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => confirmarEliminacion(m)}
                              className="px-2 py-1 rounded text-[var(--color-danger-crimson)] hover:opacity-80 transition-colors"
                            >
                              Eliminar
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* ── Vista escritorio: Tabla completa ── */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left min-w-[650px]">
                    <thead className="bg-white/5">
                      <tr>
                        {['Fecha y Hora', 'Descripción / Alumno', 'Categoría', 'Tipo', 'Monto', 'Acciones'].map((h) => (
                          <th key={h} className={`px-6 py-4 label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 ${h === 'Monto' || h === 'Acciones' ? 'text-right' : ''}`}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {movimientosMes.map((m) => {
                        const linkedTx = m.transaccionId ? transaccionesMap.get(m.transaccionId) : null
                        const alumno = m.nombreUsuario || linkedTx?.nombre_usuario || null
                        const horaTexto = formatHoraExacta(m.creadoEn || m.fecha)

                        return (
                          <tr
                            key={m.id}
                            onClick={() => setMovimientoDetalle(m)}
                            className="hover:bg-white/[0.05] transition-colors duration-200 cursor-pointer group"
                          >
                            <td className="px-6 py-4 whitespace-nowrap">
                              <p className="text-xs text-white/90 font-medium">
                                {new Date(m.fecha).toLocaleDateString('es-CO', { day: '2-digit', month: 'short' })}
                              </p>
                              <p className="text-[10px] text-[var(--color-on-surface-variant)]/60 font-mono mt-0.5">
                                {horaTexto}
                              </p>
                            </td>
                            <td className="px-6 py-4 text-sm text-[var(--color-on-surface)] max-w-[280px]">
                              <p className="truncate font-medium text-white group-hover:text-[var(--color-primary-fixed)] transition-colors">
                                {m.descripcion}
                              </p>
                              {alumno && (
                                <p className="text-xs text-[var(--color-primary-fixed)] font-medium flex items-center gap-1 mt-0.5 truncate">
                                  <span className="material-symbols-outlined text-[13px]">person</span>
                                  {alumno}
                                </p>
                              )}
                              {m.contexto && (
                                <p className="text-[11px] text-[var(--color-on-surface-variant)]/60 italic truncate mt-0.5 flex items-center gap-1">
                                  <span className="material-symbols-outlined text-[12px] opacity-70">notes</span>
                                  <span>{m.contexto}</span>
                                </p>
                              )}
                            </td>
                            <td className="px-6 py-4">
                              <Badge variant="default">{m.categoriaNombre}</Badge>
                            </td>
                            <td className="px-6 py-4">
                              <Badge variant={m.tipo === 'ingreso' ? 'success' : 'danger'}>
                                {m.tipo === 'ingreso' ? 'Ingreso' : 'Egreso'}
                              </Badge>
                            </td>
                            <td className={`px-6 py-4 font-display font-black text-right whitespace-nowrap ${
                              m.tipo === 'ingreso' ? 'text-[var(--color-success-emerald)]' : 'text-[var(--color-danger-crimson)]'
                            }`}>
                              {m.tipo === 'ingreso' ? '+' : '−'}{COP.format(m.monto)}
                            </td>
                            <td className="px-6 py-4 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setMovimientoDetalle(m)
                                  }}
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-white hover:bg-white/10 transition-colors"
                                  title="Ver información completa"
                                >
                                  <span className="material-symbols-outlined text-[17px]">visibility</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    abrirEdicion(m)
                                  }}
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-[var(--color-primary-fixed)] hover:bg-white/10 transition-colors"
                                  title="Editar movimiento"
                                >
                                  <span className="material-symbols-outlined text-[17px]">edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    confirmarEliminacion(m)
                                  }}
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-[var(--color-danger-crimson)] hover:bg-white/10 transition-colors"
                                  title="Eliminar movimiento"
                                >
                                  <span className="material-symbols-outlined text-[17px]">delete</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>
        </Reveal>

        {/* ── Transacciones aprobadas / rechazadas ── */}
        {historial.length > 0 && (
          <Reveal delay={0.28}>
            <Card padding="none" className="overflow-hidden">
              <div className="p-6 md:p-8 border-b border-white/10 bg-white/[0.02]">
                <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight">
                  Transacciones procesadas
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left min-w-[650px]">
                  <thead className="bg-white/5">
                    <tr>
                      {['Usuario', 'Plan', 'Fecha', 'Monto', 'Estado', 'Acciones'].map((h) => (
                        <th key={h} className={`px-6 py-4 label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 ${h === 'Acciones' ? 'text-right' : ''}`}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {historial.map((t) => (
                      <tr key={t.id} className="hover:bg-white/[0.03] transition-colors duration-200">
                        <td className="px-6 py-4 text-sm text-white">
                          <p className="font-medium text-white">{t.nombre_usuario ?? t.usuarioId}</p>
                          {t.seleccion && (
                            <p className="text-[11px] text-[var(--color-on-surface-variant)]/60 truncate max-w-[220px]">
                              {resumenPlan(t.seleccion).subtitulo}
                            </p>
                          )}
                        </td>
                        <td className="px-6 py-4 text-xs text-[var(--color-on-surface-variant)]/70">{t.nombre_plan ?? t.planId}</td>
                        <td className="px-6 py-4 text-xs text-[var(--color-on-surface-variant)]/60 whitespace-nowrap">
                          {new Date(t.fecha_solicitud).toLocaleDateString('es-CO')}
                        </td>
                        <td className="px-6 py-4 font-display font-black text-white text-sm">{COP.format(t.monto)}</td>
                        <td className="px-6 py-4">
                          <Badge variant={t.estado === 'aprobada' ? 'success' : 'danger'}>
                            {t.estado === 'aprobada' ? 'Aprobada' : 'Rechazada'}
                          </Badge>
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            {t.comprobante_url && (
                              <button
                                type="button"
                                onClick={() => abrirComprobante(t.comprobante_url!)}
                                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-[var(--color-primary-fixed)] hover:bg-white/10 transition-colors"
                                title="Ver comprobante de pago"
                              >
                                <span className="material-symbols-outlined text-[17px]">receipt_long</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setTransaccionAEliminar(t)}
                              className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-[var(--color-danger-crimson)] hover:bg-white/10 transition-colors"
                              title="Eliminar transacción del historial"
                            >
                              <span className="material-symbols-outlined text-[17px]">delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </Reveal>
        )}
      </div>

      {/* ── Modal comprobante ── */}
      {mounted && comprobanteModal && createPortal(
        (() => {
          const isPdf = comprobanteModal.toLowerCase().includes('.pdf') || comprobanteModal.toLowerCase().includes('%2fpdf')
          const displayUrl = comprobanteProxyUrl || comprobanteModal
          return (
            <div
              onClick={() => {
                if (comprobanteProxyUrl) URL.revokeObjectURL(comprobanteProxyUrl)
                setComprobanteModal(null)
                setComprobanteProxyUrl(null)
              }}
              className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4"
              style={{
                paddingTop: 'max(env(safe-area-inset-top, 0px), 16px)',
                paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 16px)',
              }}
            >
              <div
                className="relative w-full max-w-4xl max-h-[92dvh] sm:max-h-[90vh] flex flex-col rounded-2xl overflow-hidden bg-[#111] border border-white/10 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-white/10 bg-white/[0.02] shrink-0">
                  <div className="flex items-center gap-2">
                    <span className={`material-symbols-outlined text-[20px] ${isPdf ? 'text-[var(--color-danger-crimson)]' : 'text-[var(--color-primary-fixed)]'}`}>
                      {isPdf ? 'picture_as_pdf' : 'receipt_long'}
                    </span>
                    <span className="label-caps text-xs text-white font-bold">
                      {isPdf ? 'Comprobante PDF' : 'Comprobante de pago'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <a
                      href={displayUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-8 px-2.5 sm:px-3 rounded-lg flex items-center gap-1.5 text-xs text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
                      title="Abrir en nueva pestaña"
                    >
                      <span className="material-symbols-outlined text-[15px]">open_in_new</span>
                      <span className="hidden sm:inline">Abrir</span>
                    </a>
                    {isPdf && (
                      <a
                        href={displayUrl}
                        download="comprobante.pdf"
                        className="h-8 px-2.5 sm:px-3 rounded-lg flex items-center gap-1.5 text-xs text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
                        title="Descargar PDF"
                      >
                        <span className="material-symbols-outlined text-[15px]">download</span>
                        <span className="hidden sm:inline">Descargar</span>
                      </a>
                    )}
                    <button
                      onClick={() => {
                        if (comprobanteProxyUrl) URL.revokeObjectURL(comprobanteProxyUrl)
                        setComprobanteModal(null)
                        setComprobanteProxyUrl(null)
                      }}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-white hover:bg-white/10 transition-colors ml-1"
                    >
                      <span className="material-symbols-outlined text-[18px]">close</span>
                    </button>
                  </div>
                </div>

                <div className="flex-1 flex items-center justify-center p-3 sm:p-4 min-h-[300px] sm:min-h-[420px] bg-black/30 overflow-auto">
                  {imgLoading ? (
                    <div className="flex flex-col items-center justify-center py-16 gap-3">
                      <span className="w-8 h-8 border-2 border-white/20 border-t-[var(--color-primary-fixed)] rounded-full animate-spin" />
                      <p className="text-xs text-[var(--color-on-surface-variant)]/60">Cargando comprobante seguro…</p>
                    </div>
                  ) : imgError ? (
                    <div className="text-center space-y-4 py-8 max-w-sm">
                      <span className="material-symbols-outlined text-[48px] text-[var(--color-danger-crimson)]">broken_image</span>
                      <p className="text-sm text-white font-semibold">No se pudo cargar la vista previa directa.</p>
                      <p className="text-xs text-[var(--color-on-surface-variant)]/60">Puedes abrir el archivo directamente en una pestaña nueva o descargarlo.</p>
                      <div className="flex justify-center gap-2 pt-2">
                        <a
                          href={comprobanteModal}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--color-primary-fixed)] text-black font-bold text-xs hover:opacity-90 transition-opacity"
                        >
                          <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                          Abrir comprobante
                        </a>
                      </div>
                    </div>
                  ) : isPdf ? (
                    <div className="w-full h-full flex flex-col">
                      <object
                        data={displayUrl}
                        type="application/pdf"
                        className="w-full h-[65vh] sm:h-[72vh] rounded-xl border border-white/10 shadow-lg"
                      >
                        <div className="flex flex-col items-center justify-center h-full p-8 text-center space-y-4 bg-white/[0.02] rounded-xl border border-white/5">
                          <span className="material-symbols-outlined text-[48px] text-[var(--color-primary-fixed)]">picture_as_pdf</span>
                          <p className="text-sm text-white font-medium">Este navegador o dispositivo no soporta previsualización de PDF incrustada.</p>
                          <div className="flex flex-wrap justify-center gap-3">
                            <a
                              href={displayUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--color-primary-fixed)] text-black font-bold text-xs hover:opacity-90 transition-opacity"
                            >
                              <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                              Abrir PDF en pestaña nueva
                            </a>
                            <a
                              href={displayUrl}
                              download="comprobante.pdf"
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 text-white font-bold text-xs hover:bg-white/20 transition-colors"
                            >
                              <span className="material-symbols-outlined text-[16px]">download</span>
                              Descargar
                            </a>
                          </div>
                        </div>
                      </object>
                    </div>
                  ) : comprobanteProxyUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={comprobanteProxyUrl}
                      alt="Comprobante de pago"
                      className="max-w-full max-h-[70vh] sm:max-h-[75vh] rounded-lg object-contain select-none shadow-lg"
                      onError={() => setImgError(true)}
                      draggable={false}
                    />
                  ) : null}
                </div>
              </div>
            </div>
          )
        })(),
        document.body
      )}

      {/* ── Modal Despliegue de Información de Movimiento ── */}
      {mounted && movimientoDetalle && createPortal(
        (() => {
          const m = movimientoDetalle
          const linkedTx = m.transaccionId ? transaccionesMap.get(m.transaccionId) : null
          const alumnoNombre = m.nombreUsuario || linkedTx?.nombre_usuario || null
          const planNombre = m.planNombre || linkedTx?.nombre_plan || null
          const comprobante = m.comprobanteUrl || linkedTx?.comprobante_url || null
          const adminAprobador = m.adminAprobador || linkedTx?.adminQueAprobo || null
          const fechaExacta = formatFechaExacta(m.fecha)
          const horaExacta = formatHoraExacta(m.creadoEn || m.fecha)
          const fechaSistema = formatFechaExacta(m.creadoEn)
          const horaSistema = formatHoraExacta(m.creadoEn)
          const esIngreso = m.tipo === 'ingreso'
          const esPlanAprobado = m.origen === 'transaccion_aprobada' || !!linkedTx

          return (
            <div
              onClick={() => setMovimientoDetalle(null)}
              className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
              style={{
                paddingTop: 'max(env(safe-area-inset-top, 0px), 16px)',
                paddingBottom: 'env(safe-area-inset-bottom, 0px)',
              }}
            >
              <div
                className="relative w-full sm:max-w-2xl max-h-[92dvh] sm:max-h-[88vh] flex flex-col rounded-t-[28px] sm:rounded-3xl overflow-hidden bg-[#121214] border border-white/10 shadow-2xl my-0 sm:my-auto"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Tirador táctil móvil */}
                <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0 bg-[#121214]">
                  <div className="w-12 h-1.5 rounded-full bg-white/20" />
                </div>

                {/* Encabezado fijo */}
                <div className="flex items-center justify-between px-5 sm:px-7 py-3.5 border-b border-white/10 bg-[#121214]/95 backdrop-blur-md shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                      esIngreso
                        ? 'bg-[var(--color-success-emerald)]/10 text-[var(--color-success-emerald)]'
                        : 'bg-[var(--color-danger-crimson)]/10 text-[var(--color-danger-crimson)]'
                    }`}>
                      <span className="material-symbols-outlined text-[22px]">
                        {esIngreso ? 'trending_up' : 'trending_down'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge variant={esIngreso ? 'success' : 'danger'}>
                          {esIngreso ? 'Ingreso' : 'Egreso'}
                        </Badge>
                        <Badge variant="default">
                          {esPlanAprobado ? 'Suscripción' : 'Manual'}
                        </Badge>
                      </div>
                      <h3 className="font-display text-base sm:text-lg font-bold text-white uppercase tracking-tight mt-0.5 truncate">
                        Detalle del movimiento
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMovimientoDetalle(null)}
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-white hover:bg-white/10 transition-colors shrink-0"
                    title="Cerrar"
                  >
                    <span className="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </div>

                {/* Cuerpo con scroll interno */}
                <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-4 sm:py-6 space-y-4 sm:space-y-5">
                  {/* Monto & Descripción principal */}
                  <div className="bg-white/[0.03] border border-white/5 rounded-2xl p-4 sm:p-5 space-y-2">
                    <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/60">Monto del movimiento</p>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className={`font-display text-2xl sm:text-display-md font-black tracking-tight ${
                        esIngreso ? 'text-[var(--color-success-emerald)]' : 'text-[var(--color-danger-crimson)]'
                      }`}>
                        {esIngreso ? '+' : '−'}{COP.format(m.monto)}
                      </p>
                      <Badge variant="default" className="text-xs">
                        {m.categoriaNombre}
                      </Badge>
                    </div>
                    <p className="text-sm font-medium text-white/90 pt-1">
                      {m.descripcion}
                    </p>
                  </div>

                  {/* Cuadrícula de Información General */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-3.5 sm:p-4 space-y-1">
                      <div className="flex items-center gap-1.5 text-[var(--color-on-surface-variant)]/60 label-caps text-[10px]">
                        <span className="material-symbols-outlined text-[14px]">calendar_today</span>
                        Fecha registrada
                      </div>
                      <p className="text-white font-medium capitalize">{fechaExacta}</p>
                    </div>

                    <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-3.5 sm:p-4 space-y-1">
                      <div className="flex items-center gap-1.5 text-[var(--color-on-surface-variant)]/60 label-caps text-[10px]">
                        <span className="material-symbols-outlined text-[14px]">schedule</span>
                        Hora exacta
                      </div>
                      <p className="text-[var(--color-primary-fixed)] font-semibold font-mono text-sm">{horaExacta}</p>
                    </div>

                    <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-3.5 sm:p-4 space-y-1">
                      <div className="flex items-center gap-1.5 text-[var(--color-on-surface-variant)]/60 label-caps text-[10px]">
                        <span className="material-symbols-outlined text-[14px]">category</span>
                        Categoría
                      </div>
                      <p className="text-white font-medium">{m.categoriaNombre || 'Sin categoría'}</p>
                    </div>

                    <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-3.5 sm:p-4 space-y-1">
                      <div className="flex items-center gap-1.5 text-[var(--color-on-surface-variant)]/60 label-caps text-[10px]">
                        <span className="material-symbols-outlined text-[14px]">source</span>
                        Tipo de origen
                      </div>
                      <p className="text-white font-medium">
                        {m.origen === 'transaccion_aprobada' ? 'Plan / suscripción aprobada' : 'Movimiento manual'}
                      </p>
                    </div>
                  </div>

                  {/* Contexto y observaciones */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-[var(--color-on-surface-variant)] label-caps text-[10px]">
                      <span className="material-symbols-outlined text-[15px] text-[var(--color-primary-fixed)]">notes</span>
                      Contexto y observaciones adicionales
                    </div>
                    {m.contexto ? (
                      <div className="bg-white/[0.04] border border-white/10 rounded-2xl p-4 text-sm text-white/90 leading-relaxed whitespace-pre-wrap">
                        {m.contexto}
                      </div>
                    ) : (
                      <div className="bg-white/[0.02] border border-dashed border-white/10 rounded-2xl p-4 text-xs text-[var(--color-on-surface-variant)]/60 flex items-center justify-between gap-3">
                        <span>Sin contexto o notas adicionales registradas.</span>
                        <button
                          type="button"
                          onClick={() => {
                            const target = m
                            setMovimientoDetalle(null)
                            abrirEdicion(target)
                          }}
                          className="text-[var(--color-primary-fixed)] hover:underline font-bold text-xs shrink-0"
                        >
                          + Agregar contexto
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Información de Transacción / Plan / Alumno */}
                  {(alumnoNombre || planNombre || linkedTx || m.transaccionId) && (
                    <div className="bg-white/[0.02] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3">
                      <div className="flex items-center justify-between pb-2 border-b border-white/10">
                        <div className="flex items-center gap-2">
                          <span className="material-symbols-outlined text-[18px] text-[var(--color-primary-fixed)]">badge</span>
                          <h4 className="label-caps text-xs text-white font-bold tracking-wider">
                            Información de transacción & Alumno
                          </h4>
                        </div>
                        {linkedTx?.solicitudId && (
                          <Badge variant="primary">Plan personalizado</Badge>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        {alumnoNombre && (
                          <div>
                            <span className="text-[var(--color-on-surface-variant)]/60 block text-[10px] label-caps">Alumno / Usuario</span>
                            <span className="text-white font-semibold text-sm">{alumnoNombre}</span>
                            {(m.usuarioId || linkedTx?.usuarioId) && (
                              <span className="text-[10px] text-[var(--color-on-surface-variant)]/50 block font-mono">
                                ID: {m.usuarioId || linkedTx?.usuarioId}
                              </span>
                            )}
                          </div>
                        )}

                        {planNombre && (
                          <div>
                            <span className="text-[var(--color-on-surface-variant)]/60 block text-[10px] label-caps">Plan</span>
                            <span className="text-white font-semibold text-sm">{planNombre}</span>
                          </div>
                        )}

                        {linkedTx?.seleccion && (
                          <div className="sm:col-span-2 bg-white/[0.03] rounded-xl p-3 text-xs text-white/80 space-y-1">
                            <span className="text-[var(--color-on-surface-variant)]/60 block text-[10px] label-caps">Detalle de la solicitud</span>
                            <p className="font-medium text-white">{resumenPlan(linkedTx.seleccion).titulo}</p>
                            <p className="text-xs text-[var(--color-on-surface-variant)]/80">{resumenPlan(linkedTx.seleccion).subtitulo}</p>
                          </div>
                        )}

                        {comprobante && (
                          <div className="sm:col-span-2 pt-1">
                            <button
                              type="button"
                              onClick={() => abrirComprobante(comprobante)}
                              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-[var(--color-primary-fixed)] font-bold transition-colors cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[17px]">receipt_long</span>
                              Ver comprobante de pago adjunto
                            </button>
                          </div>
                        )}

                        {adminAprobador && (
                          <div>
                            <span className="text-[var(--color-on-surface-variant)]/60 block text-[10px] label-caps">Aprobado por</span>
                            <span className="text-white/80 font-mono text-[11px]">{adminAprobador}</span>
                          </div>
                        )}

                        {m.transaccionId && (
                          <div>
                            <span className="text-[var(--color-on-surface-variant)]/60 block text-[10px] label-caps">ID Transacción</span>
                            <span className="text-white/80 font-mono text-[11px] truncate block">{m.transaccionId}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Metadatos y Auditoría del sistema */}
                  <div className="pt-2 border-t border-white/5 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--color-on-surface-variant)]/50">
                    <span>Registrado: {fechaSistema} - {horaSistema}</span>
                    {m.actualizadoEn && (
                      <span>Modificado: {formatFechaExacta(m.actualizadoEn)} {formatHoraExacta(m.actualizadoEn)}</span>
                    )}
                  </div>
                </div>

                {/* Pie fijo con acciones */}
                <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 sm:px-7 py-3 border-t border-white/10 bg-[#121214]/95 backdrop-blur-md shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const target = m
                      setMovimientoDetalle(null)
                      abrirEdicion(target)
                    }}
                  >
                    <span className="material-symbols-outlined text-[16px]">edit</span>
                    Editar
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      const target = m
                      setMovimientoDetalle(null)
                      confirmarEliminacion(target)
                    }}
                  >
                    <span className="material-symbols-outlined text-[16px]">delete</span>
                    Eliminar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setMovimientoDetalle(null)}
                  >
                    Cerrar
                  </Button>
                </div>
              </div>
            </div>
          )
        })(),
        document.body
      )}

      {/* ── Modal editar movimiento ── */}
      {mounted && movimientoAEditar && createPortal(
        <div
          onClick={() => { if (!guardandoEdicion) setMovimientoAEditar(null) }}
          className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
          style={{
            paddingTop: 'max(env(safe-area-inset-top, 0px), 16px)',
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          }}
        >
          <div
            className="relative w-full sm:max-w-lg max-h-[92dvh] sm:max-h-[90vh] flex flex-col rounded-t-[28px] sm:rounded-2xl overflow-hidden bg-[#111] border border-white/10 shadow-2xl my-0 sm:my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Tirador táctil móvil */}
            <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0 bg-[#111]">
              <div className="w-12 h-1.5 rounded-full bg-white/20" />
            </div>

            {/* Encabezado fijo */}
            <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 border-b border-white/10 bg-[#111]/95 backdrop-blur-md shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-[22px] text-[var(--color-primary-fixed)]">edit_note</span>
                <h3 className="font-display text-base sm:text-lg font-bold text-white uppercase tracking-tight">
                  Editar movimiento
                </h3>
              </div>
              <button
                type="button"
                disabled={guardandoEdicion}
                onClick={() => setMovimientoAEditar(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--color-on-surface-variant)] hover:text-white hover:bg-white/10 transition-colors disabled:opacity-40"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            {/* Cuerpo con scroll interno */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
              {movimientoAEditar.origen === 'transaccion_aprobada' && (
                <div className="bg-[rgba(230,255,0,0.06)] border border-[rgba(230,255,0,0.2)] rounded-xl p-3 text-xs text-white/80 flex items-start gap-2">
                  <span className="material-symbols-outlined text-[16px] text-[var(--color-primary-fixed)] shrink-0 mt-0.5">info</span>
                  <span>Este movimiento fue registrado automáticamente por una suscripción aprobada.</span>
                </div>
              )}

              <div className="flex gap-3">
                {(['egreso', 'ingreso'] as const).map((tipo) => (
                  <button
                    key={tipo}
                    type="button"
                    onClick={() => { setEditTipo(tipo); setEditCategoriaId('') }}
                    className={`flex-1 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wide transition-colors ${
                      editTipo === tipo
                        ? tipo === 'ingreso'
                          ? 'bg-[var(--color-success-emerald)] text-black'
                          : 'bg-[var(--color-danger-crimson)] text-white'
                        : 'bg-white/5 text-[var(--color-on-surface-variant)]/60 border border-white/10'
                    }`}
                  >
                    {tipo === 'ingreso' ? 'Ingreso' : 'Egreso'}
                  </button>
                ))}
              </div>

              <Input
                label="Descripción"
                value={editDescripcion}
                onChange={(e) => setEditDescripcion(e.target.value)}
                placeholder="Ej. Arriendo piscina, compra de material..."
                maxLength={200}
              />

              <div className="flex flex-col gap-2">
                <label className="label-caps text-[10px] text-[var(--color-on-surface-variant)]">
                  Contexto / Observaciones <span className="text-[var(--color-on-surface-variant)]/50">(opcional)</span>
                </label>
                <textarea
                  value={editContexto}
                  onChange={(e) => setEditContexto(e.target.value)}
                  placeholder="Detalles adicionales, observaciones o notas..."
                  rows={2}
                  maxLength={500}
                  className="w-full bg-white/5 border border-white/5 rounded-2xl px-5 py-3 text-sm text-white placeholder:text-white/20 focus:border-[rgba(230,255,0,0.5)] focus:outline-none resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Monto (COP)"
                  inputMode="numeric"
                  value={editMonto}
                  onChange={(e) => setEditMonto(e.target.value)}
                  placeholder="Ej. 150000"
                />
                <Input
                  label="Fecha"
                  type="date"
                  value={editFecha}
                  onChange={(e) => setEditFecha(e.target.value)}
                  className="[color-scheme:dark]"
                />
              </div>

              <div className="flex flex-col gap-2">
                <label className="label-caps text-[10px] text-[var(--color-on-surface-variant)]">Categoría</label>
                <select
                  value={editCategoriaId}
                  onChange={(e) => setEditCategoriaId(e.target.value)}
                  className="w-full bg-white/5 border border-white/5 rounded-2xl px-5 py-3.5 text-sm text-white focus:border-[rgba(230,255,0,0.5)] focus:outline-none"
                >
                  <option value="" disabled>Elige una categoría…</option>
                  {categoriasDelTipoEdit.map((c) => (
                    <option key={c.id} value={c.id}>{c.nombre}</option>
                  ))}
                  <option value={NUEVA_CATEGORIA}>+ Nueva categoría…</option>
                </select>
              </div>

              {editCategoriaId === NUEVA_CATEGORIA && (
                <Input
                  label={`Nombre de la nueva categoría de ${editTipo}`}
                  value={editNuevaCategoria}
                  onChange={(e) => setEditNuevaCategoria(e.target.value)}
                  placeholder="Ej. Mantenimiento"
                  maxLength={60}
                />
              )}

              {errorEdicion && (
                <p className="text-xs text-[var(--color-danger-crimson)]">{errorEdicion}</p>
              )}
            </div>

            {/* Pie fijo de acciones */}
            <div className="flex gap-3 px-5 sm:px-6 py-3.5 border-t border-white/10 bg-[#111]/95 backdrop-blur-md shrink-0">
              <Button fullWidth loading={guardandoEdicion} onClick={guardarEdicion}>
                Guardar cambios
              </Button>
              <Button variant="ghost" disabled={guardandoEdicion} onClick={() => setMovimientoAEditar(null)}>
                Cancelar
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Modal confirmar eliminación movimiento ── */}
      {mounted && movimientoAEliminar && createPortal(
        <div
          onClick={() => { if (!eliminandoMovimiento) setMovimientoAEliminar(null) }}
          className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          style={{
            paddingTop: 'max(env(safe-area-inset-top, 0px), 16px)',
            paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 16px)',
          }}
        >
          <div
            className="relative w-full max-w-md rounded-2xl overflow-hidden bg-[#111] border border-white/10 shadow-2xl p-6 md:p-8 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 text-[var(--color-danger-crimson)]">
              <span className="material-symbols-outlined text-[28px]">warning</span>
              <h3 className="font-display text-lg font-bold text-white uppercase tracking-tight">
                ¿Eliminar movimiento?
              </h3>
            </div>

            <p className="text-sm text-[var(--color-on-surface-variant)] leading-relaxed">
              ¿Estás seguro de que deseas eliminar este registro? Esta acción afectará el balance y no se puede deshacer.
            </p>

            <div className="bg-white/[0.03] border border-white/10 rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--color-on-surface-variant)]/60">Descripción:</span>
                <span className="text-white font-medium truncate max-w-[200px]">{movimientoAEliminar.descripcion}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--color-on-surface-variant)]/60">Tipo:</span>
                <Badge variant={movimientoAEliminar.tipo === 'ingreso' ? 'success' : 'danger'}>
                  {movimientoAEliminar.tipo === 'ingreso' ? 'Ingreso' : 'Egreso'}
                </Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--color-on-surface-variant)]/60">Monto:</span>
                <span className={`font-display font-black ${
                  movimientoAEliminar.tipo === 'ingreso' ? 'text-[var(--color-success-emerald)]' : 'text-[var(--color-danger-crimson)]'
                }`}>
                  {movimientoAEliminar.tipo === 'ingreso' ? '+' : '−'}{COP.format(movimientoAEliminar.monto)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--color-on-surface-variant)]/60">Fecha:</span>
                <span className="text-white/80">{new Date(movimientoAEliminar.fecha).toLocaleDateString('es-CO')}</span>
              </div>
              {movimientoAEliminar.categoriaNombre && (
                <div className="flex justify-between">
                  <span className="text-[var(--color-on-surface-variant)]/60">Categoría:</span>
                  <span className="text-white/80">{movimientoAEliminar.categoriaNombre}</span>
                </div>
              )}
            </div>

            <div className="flex gap-3 pt-2">
              <Button
                variant="danger"
                fullWidth
                loading={eliminandoMovimiento}
                onClick={ejecutarEliminacion}
              >
                Eliminar definitivamente
              </Button>
              <Button
                variant="ghost"
                disabled={eliminandoMovimiento}
                onClick={() => setMovimientoAEliminar(null)}
              >
                Cancelar
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Modal confirmar eliminación transacción ── */}
      {mounted && transaccionAEliminar && createPortal(
        <div
          onClick={() => { if (!eliminandoTransaccion) setTransaccionAEliminar(null) }}
          className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          style={{
            paddingTop: 'max(env(safe-area-inset-top, 0px), 16px)',
            paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 16px)',
          }}
        >
          <div
            className="relative w-full max-w-md rounded-2xl overflow-hidden bg-[#111] border border-white/10 shadow-2xl p-6 md:p-8 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 text-[var(--color-danger-crimson)]">
              <span className="material-symbols-outlined text-[28px]">delete_forever</span>
              <h3 className="font-display text-lg font-bold text-white uppercase tracking-tight">
                ¿Eliminar transacción?
              </h3>
            </div>

            <p className="text-sm text-[var(--color-on-surface-variant)] leading-relaxed">
              ¿Deseas eliminar este registro de transacción de la base de datos?
              {transaccionAEliminar.estado === 'aprobada' && (
                <span className="block mt-2 text-xs text-[var(--color-primary-fixed)]">
                  Nota: Eliminar este registro no elimina el movimiento contable ni cancela la suscripción del alumno.
                </span>
              )}
            </p>

            <div className="bg-white/[0.03] border border-white/10 rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--color-on-surface-variant)]/60">Usuario:</span>
                <span className="text-white font-medium">{transaccionAEliminar.nombre_usuario ?? transaccionAEliminar.usuarioId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--color-on-surface-variant)]/60">Plan:</span>
                <span className="text-white/80">{transaccionAEliminar.nombre_plan ?? transaccionAEliminar.planId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--color-on-surface-variant)]/60">Monto:</span>
                <span className="font-display font-black text-white">{COP.format(transaccionAEliminar.monto)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--color-on-surface-variant)]/60">Estado:</span>
                <Badge variant={transaccionAEliminar.estado === 'aprobada' ? 'success' : 'danger'}>
                  {transaccionAEliminar.estado === 'aprobada' ? 'Aprobada' : 'Rechazada'}
                </Badge>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <Button
                variant="danger"
                fullWidth
                loading={eliminandoTransaccion}
                onClick={ejecutarEliminacionTransaccion}
              >
                Eliminar registro
              </Button>
              <Button
                variant="ghost"
                disabled={eliminandoTransaccion}
                onClick={() => setTransaccionAEliminar(null)}
              >
                Cancelar
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </GuardedShell>
  )
}
