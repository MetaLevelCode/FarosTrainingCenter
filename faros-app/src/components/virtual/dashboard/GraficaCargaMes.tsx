'use client'

// ============================================================
// FAROS — Zona Virtual · Carga de entrenamiento del mes
// Gráfico lineal de la fluctuación diaria de la carga (0 = descanso,
// 5 = máxima). SVG a la medida, sin librería (como FinanzasCharts),
// siguiendo la skill dataviz: línea de 2px, punto final ≥ 8px con anillo
// del color de la superficie, área al 10 %, grid hairline recesivo, un
// solo eje, crosshair que busca el día más cercano, tooltip también por
// teclado, y vista de tabla equivalente. Un día SIN plan no es carga 0:
// la línea se corta en vez de mentir con un cero.
// ============================================================

import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Card } from '@/components/ui'
import { BotonVistaTabla, FilaTooltip, Tooltip } from '../charts/Tooltip'
import { TIPOS_DIA, cargaMedia, infoCarga, type PuntoCarga } from '@/lib/virtual/carga'
import { etiquetaDia, nombreMes, type MesRef } from '@/lib/virtual/fechas'
import { RELLENO } from '../ui'

const W = 640
const H = 250
const PAD = { l: 34, r: 14, t: 18, b: 28 }
const PLOT_W = W - PAD.l - PAD.r
const PLOT_H = H - PAD.t - PAD.b

const COLOR = '#e6ff00'       // la carga es el amarillo de marca, igual que el calendario
const SUPERFICIE = '#141414'  // superficie de las cards: color de los anillos de los puntos
const GRID = 'rgba(255,255,255,0.07)'
const TICKS = [0, 1, 2, 3, 4, 5]

export function GraficaCargaMes({ mes, puntos, hoy, refrescando }: {
  mes: MesRef
  puntos: PuntoCarga[]
  hoy: string
  refrescando: boolean
}) {
  const [tabla, setTabla] = useState(false)
  const [activo, setActivo] = useState<number | null>(null)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const n = puntos.length
  const x = (i: number) => PAD.l + (n <= 1 ? PLOT_W / 2 : (i / (n - 1)) * PLOT_W)
  const y = (v: number) => PAD.t + PLOT_H - (v / 5) * PLOT_H

  // Tramos de días consecutivos CON plan: el hueco corta la línea.
  const tramos = useMemo(() => {
    const lista: number[][] = []
    let actual: number[] = []
    puntos.forEach((p, i) => {
      if (p.carga === null) {
        if (actual.length) lista.push(actual)
        actual = []
      } else actual.push(i)
    })
    if (actual.length) lista.push(actual)
    return lista
  }, [puntos])

  const trazo = (tramo: number[]) =>
    tramo.map((i, k) => `${k === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(puntos[i].carga!).toFixed(1)}`).join(' ')
  const relleno = (tramo: number[]) =>
    `${trazo(tramo)} L${x(tramo[tramo.length - 1]).toFixed(1)} ${y(0)} L${x(tramo[0]).toFixed(1)} ${y(0)} Z`

  const media = cargaMedia(puntos)
  const conPlan = puntos.filter((p) => p.entrenamiento && p.entrenamiento.tipo !== 'descanso')
  const hechos = conPlan.filter((p) => p.entrenamiento!.completado).length
  const indiceHoy = puntos.findIndex((p) => p.iso === hoy)

  function indiceDesde(clientX: number) {
    const r = svgRef.current!.getBoundingClientRect()
    const px = ((clientX - r.left) / r.width) * W
    return Math.max(0, Math.min(n - 1, Math.round(((px - PAD.l) / PLOT_W) * (n - 1))))
  }

  function alMover(e: PointerEvent<SVGSVGElement>) {
    setActivo(indiceDesde(e.clientX))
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
    // La primera flecha entra en hoy (o el día 1); las siguientes avanzan de a un día.
    const siguiente = activo === null
      ? Math.max(0, indiceHoy)
      : Math.max(0, Math.min(n - 1, activo + d))
    const r = svgRef.current!.getBoundingClientRect()
    setActivo(siguiente)
    setPos({
      x: r.left + (x(siguiente) / W) * r.width,
      y: r.top + (y(puntos[siguiente].carga ?? 0) / H) * r.height,
    })
  }

  const p = activo !== null ? puntos[activo] : null

  return (
    <Card padding="lg" className={RELLENO}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight">
            Carga de {nombreMes(mes)}
          </h3>
          <p className="text-[12px] text-[var(--color-on-surface-variant)]/70 mt-1">
            {media === null
              ? 'Sin entrenamientos asignados este mes.'
              : `Carga media ${String(media).replace('.', ',')} de 5 · ${hechos} de ${conPlan.length} entrenamientos realizados`}
          </p>
        </div>
        <BotonVistaTabla tabla={tabla} onClick={() => setTabla((v) => !v)} />
      </div>

      {tabla ? (
        <div className="max-h-[320px] overflow-auto rounded-xl border border-white/[0.06]">
          <table className="w-full text-left text-[13px] min-w-[420px]">
            <caption className="sr-only">Carga diaria de {nombreMes(mes)}</caption>
            <thead className="sticky top-0 bg-[#1b1b1b]">
              <tr>{['Día', 'Sesión', 'Carga'].map((h) => (
                <th key={h} scope="col" className="px-4 py-3 label-caps text-[9px] text-[var(--color-on-surface-variant)]/60">{h}</th>
              ))}</tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {puntos.map((pt) => (
                <tr key={pt.iso}>
                  <th scope="row" className="px-4 py-2 font-normal text-[var(--color-on-surface)] capitalize whitespace-nowrap">{etiquetaDia(pt.iso)}</th>
                  <td className="px-4 py-2 text-white">{pt.entrenamiento?.titulo ?? '—'}</td>
                  <td className="px-4 py-2 text-[var(--color-on-surface)]">
                    {pt.carga === null ? 'Sin plan' : pt.carga === 0 ? 'Descanso' : `${pt.carga} · ${infoCarga(pt.carga).nombre}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={`transition-opacity duration-200 ${refrescando ? 'opacity-60' : ''}`}>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto touch-pan-y outline-offset-4"
            role="img"
            aria-label={`Carga diaria de ${nombreMes(mes)}, de 0 (descanso) a 5 (máxima). ${
              media === null ? 'Sin entrenamientos asignados.' : `Carga media ${media}.`
            } Usa las flechas izquierda y derecha para recorrer los días.`}
            tabIndex={0}
            onPointerMove={alMover}
            onPointerLeave={limpiar}
            onKeyDown={alTeclear}
            onBlur={limpiar}
          >
            {/* Grid hairline y recesivo: un solo eje, nada de segundo eje */}
            {TICKS.map((t) => (
              <g key={t}>
                <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'rgba(255,255,255,0.18)' : GRID} strokeWidth={1} />
                <text x={PAD.l - 10} y={y(t)} textAnchor="end" dominantBaseline="middle" fontSize={10} fill="var(--color-on-surface-variant)" opacity={0.6}>
                  {t}
                </text>
              </g>
            ))}

            {puntos.map((pt, i) => (pt.dia === 1 || pt.dia % 5 === 0 || pt.dia === n) && (
              <text key={pt.iso} x={x(i)} y={H - 8} textAnchor="middle" fontSize={10} fill="var(--color-on-surface-variant)" opacity={0.6}>
                {pt.dia}
              </text>
            ))}

            {indiceHoy >= 0 && (
              <g>
                <line x1={x(indiceHoy)} x2={x(indiceHoy)} y1={PAD.t} y2={y(0)} stroke="rgba(255,255,255,0.28)" strokeWidth={1} />
                <text x={x(indiceHoy)} y={PAD.t - 6} textAnchor="middle" fontSize={9} fill="var(--color-on-surface-variant)" opacity={0.8}>Hoy</text>
              </g>
            )}

            {tramos.map((tramo) => (
              <g key={tramo[0]}>
                {tramo.length > 1 && <path d={relleno(tramo)} fill={COLOR} opacity={0.1} />}
                {tramo.length > 1 && (
                  <path d={trazo(tramo)} fill="none" stroke={COLOR} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                )}
              </g>
            ))}

            {/* Marcadores: lleno = realizado · hueco = pendiente · gris = descanso. 8px, con anillo de superficie. */}
            {puntos.map((pt, i) => {
              if (pt.carga === null || !pt.entrenamiento) return null
              const descanso = pt.entrenamiento.tipo === 'descanso'
              const sobre = i === activo
              const r = sobre ? 6 : 4
              return descanso ? (
                <circle key={pt.iso} cx={x(i)} cy={y(0)} r={sobre ? 5 : 3} fill="rgba(255,255,255,0.4)" stroke={SUPERFICIE} strokeWidth={2} />
              ) : (
                <circle
                  key={pt.iso}
                  cx={x(i)}
                  cy={y(pt.carga)}
                  r={r}
                  fill={pt.entrenamiento.completado ? COLOR : SUPERFICIE}
                  stroke={pt.entrenamiento.completado ? SUPERFICIE : COLOR}
                  strokeWidth={2}
                />
              )
            })}

            {/* Crosshair: busca el día más cercano al puntero, no hay que apuntar a una línea de 2px */}
            {activo !== null && (
              <line x1={x(activo)} x2={x(activo)} y1={PAD.t} y2={y(0)} stroke="rgba(255,255,255,0.35)" strokeWidth={1} />
            )}
          </svg>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mt-3 text-[11px] text-[var(--color-on-surface-variant)]">
            <span className="flex items-center gap-1.5"><svg width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="4" fill={COLOR} stroke={SUPERFICIE} strokeWidth="2" /></svg>Realizado</span>
            <span className="flex items-center gap-1.5"><svg width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="4" fill={SUPERFICIE} stroke={COLOR} strokeWidth="2" /></svg>Pendiente</span>
            <span className="flex items-center gap-1.5"><svg width="12" height="12" aria-hidden="true"><circle cx="6" cy="6" r="3" fill="rgba(255,255,255,0.4)" /></svg>Descanso</span>
            <span>0 descanso · 5 máxima</span>
          </div>
        </div>
      )}

      {!tabla && p && pos && (
        <Tooltip x={pos.x} y={pos.y}>
          <div className="space-y-1.5">
            <p className="font-bold text-white capitalize">{etiquetaDia(p.iso)}</p>
            {p.entrenamiento ? (
              <>
                <p className="text-[var(--color-on-surface)]">{p.entrenamiento.titulo}</p>
                <FilaTooltip
                  color={p.entrenamiento.tipo === 'descanso' ? 'rgba(255,255,255,0.4)' : COLOR}
                  valor={p.entrenamiento.tipo === 'descanso' ? 'Descanso' : `Carga ${p.carga}`}
                  etiqueta={p.entrenamiento.tipo === 'descanso' ? undefined : infoCarga(p.carga ?? 0).nombre}
                />
                <p className="text-[var(--color-on-surface-variant)]">
                  {TIPOS_DIA[p.entrenamiento.tipo].label}
                  {p.entrenamiento.tipo !== 'descanso' && (p.entrenamiento.completado ? ' · Realizado' : ' · Pendiente')}
                </p>
              </>
            ) : (
              <p className="text-[var(--color-on-surface-variant)]">Sin entrenamiento asignado</p>
            )}
          </div>
        </Tooltip>
      )}
    </Card>
  )
}
