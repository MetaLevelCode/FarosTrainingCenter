// ============================================================
// FAROS — Zona Virtual · Chat demo
// SOLO desarrollo sin credenciales de Firebase (MOCK_MODE). Reemplaza
// a Firestore en lib/mensajes.ts y hooks/useCanalMensajes.ts para que
// el Aula Virtual y el chat privado se puedan probar sin proyecto.
// Los mensajes viven en localStorage del navegador: el alumno demo y el
// profesor demo comparten conversación si se cambia de usuario en el
// mismo navegador.
// ============================================================

import type { Mensaje } from '@/lib/mensajes'
import { CANAL_AULA_VIRTUAL } from './tipos'
import { ALUMNO_DEMO_ID, COACH_DEMO } from './repo-demo'

const CLAVE = 'faros-virtual-demo-chat-v1'

type Almacen = Record<string, Mensaje[]>

let memoria: Almacen | null = null
const oyentes = new Map<string, Set<(m: Mensaje[]) => void>>()

function sembrar(): Almacen {
  const ahora = Date.now()
  const coach = (id: string, texto: string, hace: number): Mensaje => ({
    id, autorId: COACH_DEMO.profesorId, autorNombre: 'Ana', autorRol: 'entrenador', texto, ts: ahora - hace,
  })
  const H = 3_600_000
  return {
    [CANAL_AULA_VIRTUAL]: [
      coach('a1', '¡Bienvenidos al Aula Virtual! Aquí publicamos los avisos generales de la zona virtual. Este canal es solo de lectura: para dudas escríbele a tu entrenador por el chat privado.', 72 * H),
      coach('a2', 'Recuerden: la clase en vivo de técnica es los miércoles. Conéctense 10 minutos antes para probar cámara y audio.', 26 * H),
      coach('a3', 'Nueva animación en la Biblioteca: el ciclo de brazada de crol. Véanla antes del entrenamiento de hoy.', 2 * H),
    ],
    [`dm:${COACH_DEMO.profesorId}:${ALUMNO_DEMO_ID}`]: [
      coach('d1', 'Hola Mateo, ¿cómo te sentiste con las series de velocidad de ayer?', 20 * H),
      { id: 'd2', autorId: ALUMNO_DEMO_ID, autorNombre: 'Mateo', autorRol: 'alumno', texto: 'Bien, aunque las últimas repeticiones se me hicieron pesadas.', ts: ahora - 19 * H },
      coach('d3', 'Normal, es la semana de más carga. Esta semana bajamos el volumen. ¡Vas muy bien!', 18 * H),
    ],
  }
}

function almacen(): Almacen {
  if (memoria) return memoria
  try {
    const crudo = localStorage.getItem(CLAVE)
    if (crudo) { memoria = JSON.parse(crudo) as Almacen; return memoria }
  } catch { /* corrupto: se resiembra */ }
  memoria = sembrar()
  guardar()
  return memoria
}

function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(memoria)) } catch { /* sin cuota / modo privado */ }
}

/** Misma forma que onSnapshot: llama de inmediato con lo que hay y de nuevo en cada cambio. */
export function suscribirCanalDemo(canalId: string, alCambiar: (mensajes: Mensaje[]) => void): () => void {
  let set = oyentes.get(canalId)
  if (!set) { set = new Set(); oyentes.set(canalId, set) }
  set.add(alCambiar)
  const arranque = setTimeout(() => alCambiar([...(almacen()[canalId] ?? [])]), 80)
  return () => { clearTimeout(arranque); set!.delete(alCambiar) }
}

export async function enviarMensajeDemo(canalId: string, mensaje: Omit<Mensaje, 'id'>): Promise<void> {
  const a = almacen()
  const lista = a[canalId] ?? (a[canalId] = [])
  lista.push({ ...mensaje, id: `demo-${Date.now()}-${lista.length}` })
  guardar()
  const copia = [...lista]
  oyentes.get(canalId)?.forEach((cb) => cb(copia))
}
