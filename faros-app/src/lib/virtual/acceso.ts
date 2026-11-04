// ============================================================
// FAROS — Zona Virtual · Acceso
// "Usuario virtual" no es un rol nuevo: es un estudiante con una
// suscripción de tipo 'virtual' vigente. Crear un rol aparte rompería
// el wizard de compra (que es abierto a invitados) y las reglas de
// Firestore, que ya distinguen admin / profesor / estudiante.
// ============================================================

import { listaSuscripciones, type SuscripcionActiva, type Usuario } from '@/lib/types'
import { parseVencimiento } from '@/lib/matricula'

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
 * ¿Su único plan vigente es el Virtual? Esos alumnos no tienen nada que hacer
 * en el dashboard presencial: la app los lleva directo a /virtual.
 */
export function soloPlanVirtualVigente(u: ConPlanes | null | undefined, ahora = Date.now()): boolean {
  if (!suscripcionVirtualActiva(u, ahora)) return false
  return !listaSuscripciones(u).some(
    (s) => s.tipo !== 'virtual' && s.estado === 'activa' && vencimientoMs(s) > ahora,
  )
}
