'use client'

// ============================================================
// FAROS — Guard de la Zona Virtual
// Combina useRoleGuard (sesión + rol) con la regla propia del módulo:
// un estudiante entra solo con un Plan Virtual vigente. Las páginas de
// uso compartido con el staff (biblioteca) pasan `staff` para dejar
// entrar también a profesores y admins.
// ============================================================

import { useRoleGuard } from '@/hooks/useRoleGuard'
import { estadoAccesoVirtual, suscripcionVirtualActiva, type EstadoAccesoVirtual } from '@/lib/virtual/acceso'
import type { UserRole } from '@/lib/types'

export type EstadoAcceso = EstadoAccesoVirtual | 'staff'

const SOLO_ESTUDIANTE: UserRole[] = ['estudiante']
const CON_STAFF: UserRole[] = ['estudiante', 'profesor', 'admin']

export function useAccesoVirtual({ staff = false }: { staff?: boolean } = {}) {
  const { authorized, loading, user } = useRoleGuard(staff ? CON_STAFF : SOLO_ESTUDIANTE)

  const estado: EstadoAcceso = user && user.rol !== 'estudiante'
    ? 'staff'
    : estadoAccesoVirtual(user)

  return {
    authorized,
    loading,
    user,
    estado,
    /** Plan Virtual vigente del estudiante (null para staff o sin plan). */
    suscripcion: user?.rol === 'estudiante' ? suscripcionVirtualActiva(user) : null,
  }
}
