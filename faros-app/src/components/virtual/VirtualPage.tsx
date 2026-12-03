'use client'

// ============================================================
// FAROS — Zona Virtual · contenedor de página
// GuardedShell + la regla de acceso del módulo. Los hijos solo se
// montan con acceso concedido, así que sus lecturas a Firestore nunca
// arrancan para alguien sin Plan Virtual.
// ============================================================

import type { ReactNode } from 'react'
import { GuardedShell } from '@/components/layout/AppShell'
import { Card } from '@/components/ui'
import { useAccesoVirtual, type EstadoAcceso } from '@/hooks/useAccesoVirtual'
import { BotonLink, EstadoVacio, Reveal, RELLENO } from './ui'

export function VirtualPage({ title, staff = false, hideFab = false, children }: {
  title: string
  /** Deja entrar también a profesores y admins (páginas compartidas con el staff). */
  staff?: boolean
  hideFab?: boolean
  children: ReactNode
}) {
  const { authorized, loading, estado } = useAccesoVirtual({ staff })
  const permitido = estado === 'activo' || estado === 'staff'

  return (
    <GuardedShell authorized={authorized} loading={loading} title={title} hideFab={hideFab}>
      {permitido ? children : <SinPlanVirtual estado={estado} />}
    </GuardedShell>
  )
}

function SinPlanVirtual({ estado }: { estado: EstadoAcceso }) {
  const vencido = estado === 'vencido'
  return (
    <Reveal>
      <Card padding="lg" className={`${RELLENO} max-w-xl mx-auto`}>
        <EstadoVacio
          icono={vencido ? 'event_busy' : 'smart_display'}
          titulo={vencido ? 'Tu Plan Virtual venció' : 'Aún no tienes Plan Virtual'}
          texto={vencido
            ? 'Renueva tu plan para volver a ver tu entrenamiento, registrar tiempos y entrar al ranking y al Aula Virtual.'
            : 'La Zona Virtual es para quienes entrenan a distancia con un entrenador: plan diario, ranking, biblioteca y chat. Elige el Plan Virtual para activarla.'}
          accion={<BotonLink href={vencido ? '/dashboard/renovar' : '/dashboard/planes'}>{vencido ? 'Renovar plan' : 'Ver planes'}</BotonLink>}
        />
      </Card>
    </Reveal>
  )
}
