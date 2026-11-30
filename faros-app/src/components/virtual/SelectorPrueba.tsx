'use client'

// ============================================================
// FAROS — Zona Virtual · selector de prueba
// Estilo + distancia, con las pruebas estándar de lib/virtual/pruebas.
// Lo usan el formulario de "Mis tiempos" y el filtro del ranking.
// Al cambiar de estilo conserva la distancia si el nuevo estilo también
// la tiene (libre 100 → espalda 100); si no, salta a la más corta.
// ============================================================

import { Chip } from './ui'
import { ESTILOS, claveDePrueba, getPrueba, type Estilo } from '@/lib/virtual/pruebas'

export function SelectorPrueba({ valor, onChange }: { valor: string; onChange: (clave: string) => void }) {
  const actual = getPrueba(valor) ?? getPrueba('libre-50')!
  const estilo = ESTILOS.find((e) => e.id === actual.estilo)!

  function elegirEstilo(id: Estilo) {
    const nuevo = ESTILOS.find((e) => e.id === id)!
    const distancia = nuevo.distancias.includes(actual.distancia) ? actual.distancia : nuevo.distancias[0]
    onChange(claveDePrueba(id, distancia))
  }

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Estilo">
        <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/60 mb-2">Estilo</p>
        <div className="flex flex-wrap gap-2">
          {ESTILOS.map((e) => (
            <Chip key={e.id} activo={e.id === actual.estilo} onClick={() => elegirEstilo(e.id)}>{e.corto}</Chip>
          ))}
        </div>
      </div>
      <div role="group" aria-label="Distancia">
        <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/60 mb-2">Distancia</p>
        <div className="flex flex-wrap gap-2">
          {estilo.distancias.map((d) => (
            <Chip key={d} activo={d === actual.distancia} onClick={() => onChange(claveDePrueba(estilo.id, d))}>{d} m</Chip>
          ))}
        </div>
      </div>
    </div>
  )
}
