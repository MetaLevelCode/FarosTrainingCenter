'use client'

// ============================================================
// FAROS — Zona Virtual · hooks de datos
// Cada hook carga una porción del módulo y expone las acciones que la
// modifican. Los cambios del alumno son optimistas (se ven al instante
// y se revierten si Firestore los rechaza). Mientras se recarga se
// conservan los datos anteriores: la pantalla no salta ni parpadea.
// ============================================================

import { useCallback, useEffect, useRef, useState } from 'react'
import * as datos from '@/lib/virtual/datos'
import { indexarPorFecha, type MapaEntrenamientos } from '@/lib/virtual/carga'
import { RECURSOS_INCLUIDOS } from '@/lib/virtual/recursos-incluidos'
import type {
  CoachVirtual, RecursoEditable, RecursoVirtual, TiempoNuevo, TiempoVirtual,
} from '@/lib/virtual/tipos'

// ── Entrenamientos del alumno ───────────────────────────────

export function useEntrenamientos(alumnoId: string | undefined, desde: string, hasta: string) {
  const [mapa, setMapa] = useState<MapaEntrenamientos>(() => new Map())
  const [cargando, setCargando] = useState(true)       // solo la primera carga
  const [refrescando, setRefrescando] = useState(false) // recargas con datos ya a la vista
  const [error, setError] = useState<string | null>(null)
  const mapaRef = useRef(mapa)
  mapaRef.current = mapa

  useEffect(() => {
    if (!alumnoId) return
    let activo = true
    setRefrescando(true)
    datos.getEntrenamientosAlumno(alumnoId, desde, hasta)
      .then((lista) => { if (activo) { setMapa(indexarPorFecha(lista)); setError(null) } })
      .catch((e) => { console.error(e); if (activo) setError('No se pudo cargar tu plan de entrenamiento.') })
      .finally(() => { if (activo) { setCargando(false); setRefrescando(false) } })
    return () => { activo = false }
  }, [alumnoId, desde, hasta])

  /** Marca o desmarca un día. Lanza si falla (ya revertido) para que la UI avise. */
  const marcar = useCallback(async (fecha: string, completado: boolean) => {
    if (!alumnoId) return
    const previo = mapaRef.current.get(fecha)
    if (!previo) return
    // Offline, Firestore encola la escritura y la promesa no falla: se veía
    // "Realizado" sin estar guardado. Mejor avisar y no marcar.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('Sin conexión')
    }
    const aplicar = (e: typeof previo) => setMapa((m) => new Map(m).set(fecha, e))

    aplicar({ ...previo, completado, completadoEn: completado ? Date.now() : null })
    try {
      await datos.marcarEntrenamiento(alumnoId, fecha, completado)
    } catch (e) {
      console.error(e)
      aplicar(previo)
      throw e
    }
  }, [alumnoId])

  return { mapa, cargando, refrescando, error, marcar }
}

// ── Tiempos del alumno ──────────────────────────────────────

const masReciente = (a: TiempoVirtual, b: TiempoVirtual) => b.fecha.localeCompare(a.fecha) || b.creadoEn - a.creadoEn

export function useTiempos(alumnoId: string | undefined) {
  const [tiempos, setTiempos] = useState<TiempoVirtual[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!alumnoId) return
    let activo = true
    datos.getTiemposAlumno(alumnoId)
      .then((lista) => { if (activo) { setTiempos(lista); setError(null) } })
      .catch((e) => { console.error(e); if (activo) setError('No se pudieron cargar tus tiempos.') })
      .finally(() => { if (activo) setCargando(false) })
    return () => { activo = false }
  }, [alumnoId])

  /** Lanza si falla: el formulario muestra el error y conserva lo escrito. */
  const agregar = useCallback(async (nuevo: TiempoNuevo) => {
    const creado = await datos.agregarTiempo(nuevo)
    setTiempos((prev) => [creado, ...prev].sort(masReciente))
    return creado
  }, [])

  const cambiarPublico = useCallback(async (id: string, publico: boolean) => {
    const poner = (valor: boolean) => setTiempos((prev) => prev.map((t) => (t.id === id ? { ...t, publico: valor } : t)))
    poner(publico)
    try {
      await datos.actualizarTiempo(id, { publico })
    } catch (e) {
      console.error(e)
      poner(!publico)
      throw e
    }
  }, [])

  const eliminar = useCallback(async (id: string) => {
    await datos.eliminarTiempo(id)
    setTiempos((prev) => prev.filter((t) => t.id !== id))
  }, [])

  return { tiempos, cargando, error, agregar, cambiarPublico, eliminar }
}

// ── Marcas públicas de una prueba (ranking) ─────────────────

export function useTiemposPublicos(prueba: string) {
  // Los datos llevan la prueba a la que pertenecen: mientras llega la siguiente
  // se sigue mostrando la anterior (atenuada) en vez de parpadear a "vacío".
  const [datosCargados, setDatosCargados] = useState<{ prueba: string; tiempos: TiempoVirtual[] } | null>(null)
  const [cargando, setCargando] = useState(true)
  const [refrescando, setRefrescando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let activo = true
    setRefrescando(true)
    datos.getTiemposPublicos(prueba)
      .then((lista) => { if (activo) { setDatosCargados({ prueba, tiempos: lista }); setError(null) } })
      .catch((e) => { console.error(e); if (activo) setError('No se pudo cargar el ranking.') })
      .finally(() => { if (activo) { setCargando(false); setRefrescando(false) } })
    return () => { activo = false }
  }, [prueba])

  return {
    tiempos: datosCargados?.tiempos ?? [],
    /** Prueba a la que corresponden `tiempos` (puede ir un paso atrás de la elegida mientras recarga). */
    pruebaCargada: datosCargados?.prueba ?? null,
    cargando,
    refrescando,
    error,
  }
}

// ── Biblioteca ──────────────────────────────────────────────

export function useRecursos() {
  const [remotos, setRemotos] = useState<RecursoVirtual[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const recargar = useCallback(async () => {
    try {
      setRemotos(await datos.getRecursos())
      setError(null)
    } catch (e) {
      // Las animaciones incluidas siguen disponibles aunque falle la lectura.
      console.error(e)
      setError('No se pudieron cargar los recursos del equipo; ves solo los incluidos.')
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => { recargar() }, [recargar])

  const guardar = useCallback(async (id: string | null, datosRecurso: RecursoEditable, creadoPor: string) => {
    await datos.guardarRecurso(id, datosRecurso, creadoPor)
    await recargar()
  }, [recargar])

  const eliminar = useCallback(async (id: string) => {
    await datos.eliminarRecurso(id)
    setRemotos((prev) => prev.filter((r) => r.id !== id))
  }, [])

  return { recursos: [...RECURSOS_INCLUIDOS, ...remotos], cargando, error, guardar, eliminar }
}

// ── Entrenador asignado ─────────────────────────────────────

export function useCoach(alumnoId: string | undefined) {
  const [coach, setCoach] = useState<CoachVirtual | null>(null)
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    if (!alumnoId) return
    let activo = true
    datos.getCoachDeAlumno(alumnoId)
      .then((c) => { if (activo) setCoach(c) })
      .catch(console.error)
      .finally(() => { if (activo) setCargando(false) })
    return () => { activo = false }
  }, [alumnoId])

  return { coach, cargando }
}
