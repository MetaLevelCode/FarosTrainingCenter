'use client'

// ============================================================
// FAROS — Profesor · RMs de un estudiante
// El profesor (o admin) consulta y carga marcas a nombre del alumno.
// ============================================================

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useRoleGuard } from '@/hooks/useRoleGuard'
import { GuardedShell } from '@/components/layout/AppShell'
import { RmsPanel } from '@/components/shared/RmsPanel'
import { getUsuario } from '@/lib/firestore'
import type { Usuario } from '@/lib/types'

export default function RmsAlumnoPage() {
  const { authorized, loading, user } = useRoleGuard(['profesor', 'admin'])
  const { uid } = useParams<{ uid: string }>()
  const [alumno, setAlumno] = useState<Usuario | null>(null)
  const [noEncontrado, setNoEncontrado] = useState(false)

  useEffect(() => {
    if (!authorized || !uid) return
    getUsuario(uid)
      .then((u) => (u && u.rol === 'estudiante' ? setAlumno(u) : setNoEncontrado(true)))
      .catch(() => setNoEncontrado(true))
  }, [authorized, uid])

  return (
    <GuardedShell authorized={authorized} loading={loading} title="RMs del estudiante">
      <div className="space-y-8">
        <Link
          href="/portal/alumnos"
          className="inline-flex items-center gap-2 label-caps text-[10px] text-[var(--color-on-surface-variant)] hover:text-[var(--color-primary-fixed)] transition-colors duration-200"
        >
          <span className="material-symbols-outlined text-[16px]">arrow_back</span>
          Estudiantes
        </Link>

        <div>
          <p className="label-caps text-[var(--color-primary-fixed)] mb-3 tracking-[0.3em]">RMs y porcentajes</p>
          <h2 className="font-display text-display-lg text-white leading-none tracking-tighter uppercase">
            {alumno ? `${alumno.nombres} ${alumno.apellidos}` : noEncontrado ? 'Estudiante no encontrado' : '…'}
          </h2>
        </div>

        {alumno && user?.uid && <RmsPanel alumnoId={uid} registradoPor={user.uid} />}
      </div>
    </GuardedShell>
  )
}
