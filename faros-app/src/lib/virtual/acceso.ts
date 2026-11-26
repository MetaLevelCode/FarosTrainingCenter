// ============================================================
// FAROS — Zona Virtual · Acceso
// "Usuario virtual" no es un rol nuevo: es un estudiante con una
// suscripción de tipo 'virtual' vigente. Crear un rol aparte rompería
// el wizard de compra (que es abierto a invitados) y las reglas de
// Firestore, que ya distinguen admin / profesor / estudiante.
// ============================================================

import { listaSuscripciones, type SuscripcionActiva, type Usuario } from '@/lib/types'
import { parseVencimiento } from '@/lib/matricula'
import { abreviarNombre } from './tiempos'

type ConPlanes = Pick<Usuario, 'suscripcionesActivas' | 'suscripcionActiva'>

export type EstadoAccesoVirtual = 'activo' | 'vencido' | 'sin_plan'

export const vencimientoMs = (s: Pick<SuscripcionActiva, 'fechaVencimiento'>): number =>
  parseVencimiento(s.fechaVencimiento)?.getTime() ?? 0

/** Plan Virtual vigente (activo y sin vencer). Si hay varios, el que vence más tarde. */
export function suscripcionVirtualActiva(
  u: ConPlanes | null | undefined,
  ahora = Date.now(),
): SuscripcionActiva | null {
  return listaSuscripciones(u)
    .filter((s) => s.tipo === 'virtual' && s.estado === 'activa' && vencimientoMs(s) > ahora)
    .sort((a, b) => vencimientoMs(b) - vencimientoMs(a))[0] ?? null
}

export function estadoAccesoVirtual(u: ConPlanes | null | undefined, ahora = Date.now()): EstadoAccesoVirtual {
  if (suscripcionVirtualActiva(u, ahora)) return 'activo'
  return listaSuscripciones(u).some((s) => s.tipo === 'virtual') ? 'vencido' : 'sin_plan'
}

/**
 * usuarios/{uid}.accesoVirtual: lo que firestore.rules necesita y no puede
 * sacar de suscripcionesActivas (no recorre mapas). `hasta` es el vencimiento
 * más lejano de los planes virtuales activos; `nombre`, el que sale en el
 * ranking. Lo escriben aprobarTransaccion(), actualizarSuscripcionAdmin() y
 * POST /api/virtual/acceso; el alumno no puede tocarlo.
 */
export function calcularAccesoVirtual(
  u: ConPlanes & Partial<Pick<Usuario, 'nombres' | 'apellidos'>>,
): NonNullable<Usuario['accesoVirtual']> | null {
  const hasta = Math.max(0, ...listaSuscripciones(u)
    .filter((s) => s.tipo === 'virtual' && s.estado === 'activa')
    .map(vencimientoMs))
  if (hasta === 0) return null
  // String(): el perfil lo edita su dueño sin validar tipos; esto corre dentro de la aprobación.
  return { hasta, nombre: abreviarNombre(String(u.nombres ?? ''), String(u.apellidos ?? '')).slice(0, 60) }
}

/**
 * ¿Su único plan vigente es el Virtual? Esos alumnos no tienen nada que hacer
 * en el dashboard presencial: la app los lleva directo a /virtual.
 */
export function soloPlanVirtualVigente(u: ConPlanes | null | undefined, ahora = Date.now()): boolean {
  if (!suscripcionVirtualActiva(u, ahora)) return false
  return !listaSuscripciones(u).some(
    (s) => s.tipo !== 'virtual' && s.estado === 'activa' && vencimientoMs(s) > ahora,
  )
}
