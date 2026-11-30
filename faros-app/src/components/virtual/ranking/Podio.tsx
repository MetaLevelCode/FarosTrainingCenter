'use client'

// ============================================================
// FAROS — Zona Virtual · Podio
// Los tres primeros puestos de una prueba como podio gráfico: el 1.º al
// centro y más alto, 2.º a la izquierda, 3.º a la derecha. Los colores
// de medalla son los del ranking presencial (amarillo de marca, plata,
// bronce). Es la versión gráfica: la tabla completa está debajo.
// ============================================================

import { motion } from 'motion/react'
import { EASE, Icono } from '../ui'
import { formatTiempo, type EntradaRanking } from '@/lib/virtual/tiempos'

const PUESTOS = {
  1: { alto: 168, medalla: 'emoji_events', color: 'var(--color-primary-fixed)', borde: 'rgba(230,255,0,0.45)', fondo: 'rgba(230,255,0,0.10)' },
  2: { alto: 124, medalla: 'military_tech', color: 'rgba(255,255,255,0.85)', borde: 'rgba(255,255,255,0.25)', fondo: 'rgba(255,255,255,0.06)' },
  3: { alto: 92, medalla: 'military_tech', color: '#c47a3d', borde: 'rgba(196,122,61,0.5)', fondo: 'rgba(196,122,61,0.08)' },
} as const

// "Carlos M." → "CM"
const iniciales = (nombre: string) =>
  nombre.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase()

function Columna({ pos, entrada, yoId, demora }: {
  pos: 1 | 2 | 3
  entrada: EntradaRanking | undefined
  yoId: string | undefined
  demora: number
}) {
  const st = PUESTOS[pos]
  const soyYo = !!entrada && entrada.alumnoId === yoId

  return (
    <div className="flex flex-col items-center justify-end min-w-0">
      {entrada ? (
        <>
          <div
            className="relative w-14 h-14 md:w-20 md:h-20 rounded-full border-2 flex items-center justify-center mb-4"
            style={{ borderColor: st.color, background: soyYo ? 'rgba(230,255,0,0.12)' : 'transparent' }}
          >
            <span className="font-display text-base md:text-xl font-black text-white">{iniciales(entrada.nombre)}</span>
            <Icono
              nombre={st.medalla}
              className="absolute -bottom-2.5 text-[22px] bg-[#0a0a0a] rounded-full"
              // el color de la medalla identifica el puesto; no es texto de datos
            />
          </div>
          <p className="text-[12px] md:text-sm font-bold text-white truncate max-w-full">
            {entrada.nombre}{soyYo && ' (Tú)'}
          </p>
          <p className="font-display text-base md:text-xl font-black text-white mt-0.5">{formatTiempo(entrada.tiempoCs)}</p>
        </>
      ) : (
        <>
          <div className="w-14 h-14 md:w-20 md:h-20 rounded-full border-2 border-dashed border-white/15 flex items-center justify-center mb-4">
            <Icono nombre="person" className="text-[24px] text-white/20" />
          </div>
          <p className="text-[12px] md:text-sm text-white/30">Libre</p>
          <p className="font-display text-base md:text-xl font-black text-white/20 mt-0.5">—</p>
        </>
      )}

      <motion.div
        initial={{ height: 0 }}
        animate={{ height: st.alto }}
        transition={{ duration: 0.7, delay: demora, ease: EASE }}
        className="w-full mt-4 rounded-t-2xl border border-b-0 flex items-start justify-center pt-3 overflow-hidden"
        style={{ borderColor: st.borde, background: st.fondo }}
        aria-hidden="true"
      >
        <span className="font-display text-4xl md:text-5xl font-black leading-none" style={{ color: st.color }}>{pos}</span>
      </motion.div>
    </div>
  )
}

export function Podio({ ranking, yoId }: { ranking: EntradaRanking[]; yoId: string | undefined }) {
  return (
    <div
      className="grid grid-cols-3 gap-2 md:gap-6 items-end max-w-2xl mx-auto"
      role="group"
      aria-label={`Podio: ${ranking.slice(0, 3).map((e) => `${e.pos}.º ${e.nombre} ${formatTiempo(e.tiempoCs)}`).join(', ') || 'sin puestos todavía'}`}
    >
      <Columna pos={2} entrada={ranking[1]} yoId={yoId} demora={0.1} />
      <Columna pos={1} entrada={ranking[0]} yoId={yoId} demora={0} />
      <Columna pos={3} entrada={ranking[2]} yoId={yoId} demora={0.2} />
    </div>
  )
}
