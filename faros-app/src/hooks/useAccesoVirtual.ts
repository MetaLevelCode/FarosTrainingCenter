'use client'

// ============================================================
// FAROS — Guard de la Zona Virtual
// Combina useRoleGuard (sesión + rol) con la regla propia del módulo:
// un estudiante entra solo con un Plan Virtual vigente. Las páginas de
// uso compartido con el staff (biblioteca) pasan `staff` para dejar
// entrar también a profesores y admins.
// ============================================================

import { useEffect, useState } from 'react'
import { useRoleGuard } from '@/hooks/useRoleGuard'
import { getFirebase, MOCK_MODE } from '@/lib/firebase'
import { estadoAccesoVirtual, suscripcionVirtualActiva, vencimientoMs, type EstadoAccesoVirtual } from '@/lib/virtual/acceso'
import type { UserRole } from '@/lib/types'

export type EstadoAcceso = EstadoAccesoVirtual | 'staff'

const SOLO_ESTUDIANTE: UserRole[] = ['estudiante']
const CON_STAFF: UserRole[] = ['estudiante', 'profesor', 'admin']

/** Pide al servidor que recalcule usuarios/{uid}.accesoVirtual (ver POST /api/virtual/acceso). */
async function sincronizarAccesoVirtual(): Promise<void> {
  try {
    const { auth } = await getFirebase()
    const token = await auth.currentUser?.getIdToken()
    if (token) await fetch('/api/virtual/acceso', { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
  } catch (err) {
    console.error('[useAccesoVirtual] no se pudo sincronizar el acceso virtual', err)
  }
}

export function useAccesoVirtual({ staff = false }: { staff?: boolean } = {}) {
  const { authorized, loading, user } = useRoleGuard(staff ? CON_STAFF : SOLO_ESTUDIANTE)

  const estado: EstadoAcceso = user && user.rol !== 'estudiante'
    ? 'staff'
    : estadoAccesoVirtual(user)
  const suscripcion = user?.rol === 'estudiante' ? suscripcionVirtualActiva(user) : null

  // Plan aprobado antes de que existiera accesoVirtual: las reglas negarían la
  // biblioteca, el Aula y las marcas aunque la pantalla lo deje entrar. Se
  // repara una vez antes de mostrar el contenido; si falla, sigue igual.
  const desfasado = !MOCK_MODE && !!suscripcion
    && (user?.accesoVirtual?.hasta ?? 0) < vencimientoMs(suscripcion)
  const [sincronizado, setSincronizado] = useState(false)
  useEffect(() => {
    if (desfasado && !sincronizado) sincronizarAccesoVirtual().finally(() => setSincronizado(true))
  }, [desfasado, sincronizado])

  return {
    authorized,
    loading: loading || (desfasado && !sincronizado),
    user,
    estado,
    /** Plan Virtual vigente del estudiante (null para staff o sin plan). */
    suscripcion,
  }
}
