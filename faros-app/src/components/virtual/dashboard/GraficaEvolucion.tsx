'use client'

// ============================================================
// FAROS — Zona Virtual · Evolución por estilo
// Un panel por estilo de natación (pequeños múltiplos): cada uno es UNA
// serie — la mejora acumulada de tu mejor marca respecto a tu primera
// marca en ese estilo — sobre una escala compartida, así los paneles se
// comparan a simple vista. Seis líneas en un mismo plano se enredan en
// cuanto convergen; por eso se separan. Una sola serie por panel: no
// hace falta paleta categórica ni caja de leyenda (el título del panel
// la nombra). SVG a la medida, tooltip por puntero y teclado, y vista
// de tabla equivalente.
// ============================================================

import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Card } from '@/components/ui'
import { BotonVistaTabla, FilaTooltip, Tooltip } from '../charts/Tooltip'
import { BotonLink, EstadoVacio, RELLENO } from '../ui'
import { ESTILOS, type EstiloInfo } from '@/lib/virtual/pruebas'
import { MESES, type MesRef } from '@/lib/virtual/fechas'
import type { Evolucion, SerieEvolucion } from '@/lib/virtual/tiempos'

const COLOR = '#3987e5'        // paleta categórica de la app, slot 1 (dark): una serie, un color
const SUPERFICIE = '#141414'
const W = 240
const H = 108
const PAD = { l: 30, r: 10, t: 12, b: 22 }
const PLOT_W = W - PAD.l - PAD.r
const PLOT_H = H - PAD.t - PAD.b

const pct = (v: number) => `${v > 0 ? '+' : ''}${String(v).replace('.', ',')} %`
const mesLargo = (m: MesRef) => `${MESES[m.mes - 1]} ${m.anio}`

function PanelEstilo({ estilo, serie, meses, etiquetas, yMax }: {
  estilo: EstiloInfo
  serie: SerieEvolucion | undefined
  meses: MesRef[]
  etiquetas: string[]
  yMax: number
}) {
  const [activo, setActivo] = useState<number | null>(null)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)

  const valores = serie?.valores ?? []
  const m = valores.length
  const x = (i: number) => PAD.l + (m <= 1 ? PLOT_W / 2 : (i / (m - 1)) * PLOT_W)
  const y = (v: number) => PAD.t + PLOT_H - (v / yMax) * PLOT_H

  const indices = valores.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0)
  const ultimo = indices.length ? valores[indices[indices.length - 1]]! : null
  const linea = indices.map((i, k) => `${k === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(valores[i]!).toFixed(1)}`).join(' ')
  const area = indices.length > 1 ? `${linea} L${x(indices[indices.length - 1]).toFixed(1)} ${y(0)} L${x(indices[0]).toFixed(1)} ${y(0)} Z` : ''

  function indiceDesde(el: SVGSVGElement, clientX: number) {
    const r = el.getBoundingClientRect()
    const px = ((clientX - r.left) / r.width) * W
    return Math.max(0, Math.min(m - 1, Math.round(((px - PAD.l) / PLOT_W) * (m - 1))))
  }

  function alMover(e: PointerEvent<SVGSVGElement>) {
    setActivo(indiceDesde(e.currentTarget, e.clientX))
    setPos({ x: e.clientX, y: e.clientY })
  }

  function limpiar() {
    setActivo(null)
    setPos(null)
  }

  function alTeclear(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === 'Escape') return limpiar()
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!d) return
    e.preventDefault()
    const siguiente = activo === null ? m - 1 : Math.max(0, Math.min(m - 1, activo + d))
    const r = e.currentTarget.getBoundingClientRect()
    setActivo(siguiente)
    setPos({
      x: r.left + (x(siguiente) / W) * r.width,
      y: r.top + (y(valores[siguiente] ?? 0) / H) * r.height,
    })
  }

  const valorActivo = activo !== null ? valores[activo] : null

  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="label-caps text-[10px] text-[var(--color-on-surface-variant)]">{estilo.corto}</h4>
        <p className="font-display text-xl font-black text-white leading-none">
          {ultimo === null ? '—' : pct(ultimo)}
        </p>
      </div>

      {!serie ? (
        <p className="mt-6 mb-4 text-center text-[12px] text-[var(--color-on-surface-variant)]/50">Aún sin marcas en este estilo</p>
      ) : (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="mt-2 w-full h-auto touch-pan-y outline-offset-2"
          role="img"
          aria-label={`${estilo.nombre}: mejora acumulada de ${ultimo === null ? 'ningún' : pct(ultimo)} entre ${etiquetas[0]} y ${etiquetas[etiquetas.length - 1]}. Usa las flechas para recorrer los meses.`}
          tabIndex={0}
          onPointerMove={alMover}
          onPointerLeave={limpiar}
          onKeyDown={alTeclear}
          onBlur={limpiar}
        >
          {/* Escala compartida entre paneles: 0 y el máximo, grid hairline */}
          <line x1={PAD.l} x2={W - PAD.r} y1={y(yMax)} y2={y(yMax)} stroke="rgba(255,255,255,0.07)" strokeWidth={1} />
          <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} stroke="rgba(255,255,255,0.18)" strokeWidth={1} />
          <text x={PAD.l - 6} y={y(yMax)} textAnchor="end" dominantBaseline="middle" fontSize={9} fill="var(--color-on-surface-variant)" opacity={0.6}>{yMax}%</text>
          <text x={PAD.l - 6} y={y(0)} textAnchor="end" dominantBaseline="middle" fontSize={9} fill="var(--color-on-surface-variant)" opacity={0.6}>0</text>
          <text x={x(0)} y={H - 6} textAnchor="start" fontSize={9} fill="var(--color-on-surface-variant)" opacity={0.6}>{etiquetas[0]}</text>
          <text x={x(m - 1)} y={H - 6} textAnchor="end" fontSize={9} fill="var(--color-on-surface-variant)" opacity={0.6}>{etiquetas[m - 1]}</text>

          {area && <path d={area} fill={COLOR} opacity={0.1} />}
          {indices.length > 1 && <path d={linea} fill="none" stroke={COLOR} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}

          {activo !== null && (
            <line x1={x(activo)} x2={x(activo)} y1={PAD.t} y2={y(0)} stroke="rgba(255,255,255,0.35)" strokeWidth={1} />
          )}

          {/* Punto final de 8px con anillo del color de la superficie; al explorar, el punto activo */}
          {indices.length > 0 && (
            <circle cx={x(indices[indices.length - 1])} cy={y(ultimo!)} r={4} fill={COLOR} stroke={SUPERFICIE} strokeWidth={2} />
          )}
          {activo !== null && valorActivo !== null && activo !== indices[indices.length - 1] && (
            <circle cx={x(activo)} cy={y(valorActivo)} r={4} fill={COLOR} stroke={SUPERFICIE} strokeWidth={2} />
          )}
        </svg>
      )}

      {serie && activo !== null && pos && (
        <Tooltip x={pos.x} y={pos.y}>
          <div className="space-y-1.5">
            <p className="font-bold text-white">{mesLargo(meses[activo])}</p>
            {valorActivo === null ? (
              <p className="text-[var(--color-on-surface-variant)]">Aún sin marcas en {estilo.corto.toLowerCase()}</p>
            ) : (
              <FilaTooltip color={COLOR} valor={pct(valorActivo)} etiqueta="de mejora acumulada" />
            )}
          </div>
        </Tooltip>
      )}
    </div>
  )
}

export function GraficaEvolucion({ evolucion, cargando }: { evolucion: Evolucion; cargando: boolean }) {
  const [tabla, setTabla] = useState(false)
  const { meses, etiquetas, series } = evolucion

  const porEstilo = new Map(series.map((s) => [s.estilo, s]))
  const maximo = Math.max(0, ...series.flatMap((s) => s.valores.filter((v): v is number => v !== null)))
  // Escala común a todos los paneles, en múltiplos de 5 (mínimo 5 %): así una línea más alta es una mejora mayor.
  const yMax = Math.max(5, Math.ceil(maximo / 5) * 5)

  return (
    <Card padding="lg" className={RELLENO}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight">Evolución por estilo</h3>
          <p className="text-[12px] text-[var(--color-on-surface-variant)]/70 mt-1 max-w-xl">
            Cuánto ha mejorado tu mejor marca respecto a tu primera marca en cada estilo, mes a mes. Mismo eje en todos los paneles.
          </p>
        </div>
        {series.length > 0 && <BotonVistaTabla tabla={tabla} onClick={() => setTabla((v) => !v)} />}
      </div>

      {cargando ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse" aria-busy="true" aria-label="Cargando evolución">
          {ESTILOS.map((e) => <div key={e.id} className="h-[150px] rounded-xl bg-white/[0.04]" />)}
        </div>
      ) : series.length === 0 ? (
        <EstadoVacio
          icono="timer"
          titulo="Aún no tienes marcas registradas"
          texto="Registra tus tiempos en cualquier prueba y aquí verás cómo mejoras en cada estilo."
          accion={<BotonLink href="/virtual/tiempos">Registrar mi primera marca</BotonLink>}
        />
      ) : tabla ? (
        <div className="max-h-[360px] overflow-auto rounded-xl border border-white/[0.06]">
          <table className="w-full text-left text-[13px] min-w-[480px]">
            <caption className="sr-only">Mejora acumulada por estilo y mes, en porcentaje</caption>
            <thead className="sticky top-0 bg-[#1b1b1b]">
              <tr>
                <th scope="col" className="px-4 py-3 label-caps text-[9px] text-[var(--color-on-surface-variant)]/60">Mes</th>
                {series.map((s) => (
                  <th key={s.estilo} scope="col" className="px-4 py-3 label-caps text-[9px] text-[var(--color-on-surface-variant)]/60">{s.nombre}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {meses.map((m, i) => (
                <tr key={`${m.anio}-${m.mes}`}>
                  <th scope="row" className="px-4 py-2 font-normal text-[var(--color-on-surface)] whitespace-nowrap">{mesLargo(m)}</th>
                  {series.map((s) => (
                    <td key={s.estilo} className="px-4 py-2 text-white">{s.valores[i] === null ? '—' : pct(s.valores[i]!)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {ESTILOS.map((e) => (
            <PanelEstilo key={e.id} estilo={e} serie={porEstilo.get(e.id)} meses={meses} etiquetas={etiquetas} yMax={yMax} />
          ))}
        </div>
      )}
    </Card>
  )
}
