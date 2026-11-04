'use client'

// ============================================================
// FAROS — Zona Virtual · tabla completa del ranking
// Equivalente tabular del podio: todas las posiciones de la prueba,
// con la diferencia frente al líder. Tu fila va resaltada.
// ============================================================

import { Card } from '@/components/ui'
import { MESES_CORTOS, desdeIso } from '@/lib/virtual/fechas'
import { formatDelta, formatTiempo, type EntradaRanking } from '@/lib/virtual/tiempos'

// La fecha es de OTRO alumno: un dato mal formado se muestra tal cual en vez de tumbar la tabla.
const fechaCorta = (iso: string) => {
  const { anio, mes, dia } = desdeIso(iso)
  const nombreMes = MESES_CORTOS[mes - 1]
  return nombreMes ? `${dia} ${nombreMes.toLowerCase()} ${anio}` : iso
}

export function TablaRanking({ ranking, yoId, prueba }: { ranking: EntradaRanking[]; yoId: string | undefined; prueba: string }) {
  const lider = ranking[0]

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="p-6 md:p-8 border-b border-white/10 bg-white/[0.02]">
        <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight">Tabla completa</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left min-w-[520px]">
          <caption className="sr-only">Ranking de {prueba}: posición, atleta, tiempo, fecha y diferencia con el primero</caption>
          <thead className="bg-white/5">
            <tr>
              {['#', 'Atleta', 'Tiempo', 'Fecha', 'Diferencia'].map((h) => (
                <th key={h} scope="col" className="px-6 py-4 label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {ranking.map((r) => {
              const soyYo = r.alumnoId === yoId
              return (
                <tr key={r.marcaId} className={soyYo ? 'bg-[rgba(230,255,0,0.06)]' : 'hover:bg-white/[0.03] transition-colors duration-200'}>
                  <td className={`px-6 py-4 font-display font-black ${soyYo ? 'text-[var(--color-primary-fixed)]' : 'text-[var(--color-on-surface-variant)]/50'}`}>{r.pos}</td>
                  <td className={`px-6 py-4 text-sm ${soyYo ? 'text-white font-black' : 'text-[var(--color-on-surface)]'}`}>
                    {r.nombre}{soyYo && ' (Tú)'}
                  </td>
                  <td className="px-6 py-4 font-display font-black text-white">{formatTiempo(r.tiempoCs)}</td>
                  <td className="px-6 py-4 text-sm text-[var(--color-on-surface-variant)]/70 whitespace-nowrap">{fechaCorta(r.fecha)}</td>
                  <td className="px-6 py-4 text-sm text-[var(--color-on-surface-variant)]/70 whitespace-nowrap">
                    {r === lider ? '—' : formatDelta(r.tiempoCs - lider.tiempoCs)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
