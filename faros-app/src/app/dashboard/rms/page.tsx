'use client'

// ============================================================
// FAROS — Estudiante · Mis RMs
// Marcas máximas por ejercicio y su tabla de porcentajes de carga.
// ============================================================

import { motion } from 'motion/react'
import { useRoleGuard } from '@/hooks/useRoleGuard'
import { GuardedShell } from '@/components/layout/AppShell'
import { RmsPanel } from '@/components/shared/RmsPanel'

export default function MisRmsPage() {
  const { authorized, loading, user } = useRoleGuard(['estudiante'])

  return (
    <GuardedShell authorized={authorized} loading={loading} title="Mis RMs">
      <div className="space-y-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <p className="label-caps text-[var(--color-primary-fixed)] mb-3 tracking-[0.3em]">Porcentajes de carga</p>
          <h2 className="font-display text-display-lg text-white leading-none tracking-tighter uppercase">Mis RMs</h2>
          <p className="text-sm text-[var(--color-on-surface-variant)]/70 mt-3 max-w-xl">
            Registra tu marca máxima y obtén al instante cuánto cargar al 70 %, 85 % o el porcentaje que pida tu entrenador.
          </p>
        </motion.div>

        {user?.uid && <RmsPanel alumnoId={user.uid} registradoPor={user.uid} />}
      </div>
    </GuardedShell>
  )
}
