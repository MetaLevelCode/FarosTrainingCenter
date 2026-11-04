'use client'

// ============================================================
// FAROS — Zona Virtual · piezas de las gráficas
// El Tooltip flotante vive en components/shared/Tooltip (también lo usa
// Finanzas) y se re-exporta aquí para importarlo junto a sus filas.
// Todo lo que muestra también está en la vista de tabla de cada gráfica:
// el tooltip complementa, nunca es la única vía a un valor.
// ============================================================

import type { ReactNode } from 'react'

export { Tooltip } from '@/components/shared/Tooltip'

/** Fila de tooltip: el valor manda (tinta fuerte), la etiqueta acompaña, y una línea corta lleva el color de la serie. */
export function FilaTooltip({ color, valor, etiqueta }: { color: string; valor: ReactNode; etiqueta?: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />
      <strong className="text-white font-black">{valor}</strong>
      {etiqueta && <span className="text-[var(--color-on-surface-variant)]">{etiqueta}</span>}
    </div>
  )
}

/** Alterna entre la gráfica y su tabla equivalente. */
export function BotonVistaTabla({ tabla, onClick }: { tabla: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={tabla}
      className="label-caps text-[10px] text-[var(--color-on-surface-variant)] hover:text-white flex items-center gap-1.5 px-2 py-2 rounded-lg [@media(pointer:coarse)]:min-h-[44px] transition-colors"
    >
      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">{tabla ? 'show_chart' : 'table_rows'}</span>
      {tabla ? 'Ver gráfica' : 'Ver tabla'}
    </button>
  )
}
