'use client'

// ============================================================
// FAROS — Zona Virtual · tarjetas de resumen
// Progreso del ciclo ("Entrenamientos realizados: 20/30") y estado de
// la suscripción (vencimiento y días que quedan).
// ============================================================

import { motion } from 'motion/react'
import { Badge, Card } from '@/components/ui'
import { BotonLink, EASE, Icono, RELLENO } from '../ui'
import { fechaIsoColombia } from '@/lib/recurrencia'
import { vencimientoMs } from '@/lib/virtual/acceso'
import { MESES, MESES_CORTOS, desdeIso, diferenciaDias } from '@/lib/virtual/fechas'
import type { Ciclo, Progreso } from '@/lib/virtual/carga'
import type { SuscripcionActiva } from '@/lib/types'
import type { CoachVirtual } from '@/lib/virtual/tipos'

const corta = (iso: string) => {
  const { dia, mes } = desdeIso(iso)
  return `${dia} ${MESES_CORTOS[mes - 1].toLowerCase()}`
}

const larga = (iso: string) => {
  const { anio, mes, dia } = desdeIso(iso)
  return `${dia} de ${MESES[mes - 1].toLowerCase()} de ${anio}`
}

export function TarjetaProgreso({ progreso, ciclo, cargando }: { progreso: Progreso; ciclo: Ciclo; cargando: boolean }) {
  const { realizados, planificados, porcentaje } = progreso

  return (
    <Card padding="lg" className={RELLENO}>
      <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/70 mb-4">Entrenamientos realizados</p>

      {cargando ? (
        <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Cargando progreso">
          <div className="h-14 w-32 rounded-lg bg-white/10" />
          <div className="h-2 rounded-full bg-white/10" />
        </div>
      ) : planificados === 0 ? (
        <p className="text-sm text-[var(--color-on-surface-variant)]/70">
          Aún no tienes entrenamientos asignados en este ciclo. Tu entrenador los publicará pronto.
        </p>
      ) : (
        <>
          <p className="font-display font-black leading-none text-white">
            <span className="text-6xl">{realizados}</span>
            <span className="text-3xl text-white/40">/{planificados}</span>
          </p>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={planificados}
            aria-valuenow={realizados}
            aria-label={`${realizados} de ${planificados} entrenamientos realizados`}
            className="mt-5 h-2 w-full overflow-hidden rounded-full bg-white/10"
          >
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${porcentaje}%` }}
              transition={{ duration: 0.8, ease: EASE }}
              className="h-full rounded-full bg-[var(--color-primary-fixed)] shadow-[0_0_15px_rgba(230,255,0,0.4)]"
            />
          </div>
          <p className="mt-3 text-[12px] text-[var(--color-on-surface-variant)]/70">
            {porcentaje} % del ciclo · del {corta(ciclo.desde)} al {corta(ciclo.hasta)}
          </p>
        </>
      )}
    </Card>
  )
}

export function TarjetaSuscripcion({ suscripcion, coach, hoy }: {
  suscripcion: SuscripcionActiva
  coach: CoachVirtual | null
  hoy: string
}) {
  const venceIso = fechaIsoColombia(vencimientoMs(suscripcion))
  const dias = diferenciaDias(hoy, venceIso)
  const pronto = dias <= 5
  const restante = dias <= 0 ? 'Vence hoy' : dias === 1 ? 'Queda 1 día' : `Quedan ${dias} días`

  return (
    <Card padding="lg" className={RELLENO}>
      <div className="flex items-center justify-between gap-3 mb-4">
        <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/70">{suscripcion.nombrePlan || 'Plan Virtual'}</p>
        <Badge variant={pronto ? 'danger' : 'success'}>
          <Icono nombre={pronto ? 'schedule' : 'check_circle'} className="text-[14px]" />
          {pronto ? 'Vence pronto' : 'Activo'}
        </Badge>
      </div>

      <p className="text-[12px] text-[var(--color-on-surface-variant)]/70">Vence el</p>
      <p className="font-display text-2xl font-black text-white leading-tight mt-1">{larga(venceIso)}</p>
      <p className={`mt-2 text-sm font-bold ${pronto ? 'text-[var(--color-danger-crimson)]' : 'text-[var(--color-on-surface)]'}`}>
        {restante}
      </p>

      {coach && (
        <p className="mt-5 pt-4 border-t border-white/[0.06] flex items-center gap-2 text-[13px] text-[var(--color-on-surface-variant)]">
          <Icono nombre="person" className="text-[18px]" />
          Tu entrenador: <span className="text-white font-bold">{coach.nombre}</span>
        </p>
      )}

      {dias <= 7 && (
        <div className="mt-5">
          <BotonLink href="/dashboard/renovar" variante="ghost">Renovar plan</BotonLink>
        </div>
      )}
    </Card>
  )
}
