'use client'

// ============================================================
// FAROS — Zona Virtual · Cronograma de carga (calendario de 3 meses)
// Mapa de calor: el color de cada día es el nivel de exigencia que
// asignó el entrenador (rampa validada en lib/virtual/carga.ts). Cada
// celda es un botón que, al pasar el mouse o enfocarla, se expande en su
// sitio hasta una tarjeta con la información del día (estilos en
// globals.css, `.cal-dia`); el color NUNCA va solo: lleva el número de
// día, un check si se realizó, un ícono si es clase en vivo, leyenda, y
// existe la vista de tabla equivalente.
//
// Teclado: una sola parada de tab (tabindex móvil) y flechas para
// recorrer los días — izquierda/derecha ±1 día, arriba/abajo ±1 semana.
// ============================================================

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { Icono } from '../ui'
import { NIVELES_CARGA, TIPOS_DIA, infoCarga, type MapaEntrenamientos } from '@/lib/virtual/carga'
import {
  DIAS_SEMANA_CORTOS, desdeIso, etiquetaDia, nombreMes, rangoDeMeses, semanasDelMes, sumarDias,
  type MesRef,
} from '@/lib/virtual/fechas'
import type { EntrenamientoVirtual } from '@/lib/virtual/tipos'

const MOVER: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

function descripcionDia(iso: string, e: EntrenamientoVirtual | undefined): string {
  if (!e) return `${etiquetaDia(iso)}: sin entrenamiento asignado`
  const carga = e.tipo === 'descanso' ? 'descanso' : `carga ${infoCarga(e.carga).nombre.toLowerCase()}`
  return `${etiquetaDia(iso)}: ${e.titulo}, ${carga}${e.completado ? ', realizado' : ''}`
}

/** Lo que muestra la tarjeta del día: lo mismo que decía el tooltip, ahora dentro de la propia celda. */
function ContenidoDia({ iso, e }: { iso: string; e: EntrenamientoVirtual | undefined }) {
  const carga = e && e.tipo !== 'descanso' ? infoCarga(e.carga) : null
  return (
    <>
      <span className="block truncate text-[11px] font-bold leading-tight text-white">{etiquetaDia(iso)}</span>
      {e ? (
        <>
          <span className="block truncate text-[11px] leading-tight text-[var(--color-on-surface)]">{e.titulo}</span>
          <span className="flex items-center gap-2 text-[11px] leading-tight">
            <span className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: carga ? carga.fondo : 'rgba(255,255,255,0.4)' }} />
            <strong className="font-black text-white">{carga ? `Carga ${e.carga}` : 'Descanso'}</strong>
            {carga && <span className="text-[var(--color-on-surface-variant)]">{carga.nombre}</span>}
          </span>
          <span className="block truncate text-[11px] leading-tight text-[var(--color-on-surface-variant)]">
            {TIPOS_DIA[e.tipo].label}{e.completado ? ' · Realizado' : ''}
          </span>
        </>
      ) : (
        <span className="block text-[11px] leading-tight text-[var(--color-on-surface-variant)]">Sin entrenamiento asignado</span>
      )}
    </>
  )
}

export function CalendarioCarga({ meses, mapa, hoy, seleccion, onSeleccionar, refrescando, unaColumna = false }: {
  meses: MesRef[]
  mapa: MapaEntrenamientos
  hoy: string
  seleccion: string | null
  onSeleccionar: (iso: string | null) => void
  refrescando: boolean
  /** Un solo mes a ancho completo (el planificador); por defecto 1/2/3 columnas según el ancho. */
  unaColumna?: boolean
}) {
  const rango = rangoDeMeses(meses)
  const contenedor = useRef<HTMLDivElement>(null)
  const [foco, setFoco] = useState<string | null>(null)
  // Tras cerrar la tarjeta de una celda, durante un instante las vecinas abren sin animación ni
  // espera: barrer el calendario con el mouse se siente ágil, como los tooltips que se suceden.
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const salientes = useRef(new Map<HTMLElement, ReturnType<typeof setTimeout>>())
  useEffect(() => () => {
    clearTimeout(temporizador.current)
    salientes.current.forEach(clearTimeout)
  }, [])

  const enRango = (iso: string) => iso >= rango.desde && iso <= rango.hasta
  // Única celda con tabindex=0: la última enfocada, o la seleccionada, o hoy, o el primer día.
  const focoEfectivo = foco && enRango(foco) ? foco
    : seleccion && enRango(seleccion) ? seleccion
    : enRango(hoy) ? hoy
    : rango.desde

  function alTeclear(e: KeyboardEvent<HTMLDivElement>) {
    const delta = MOVER[e.key]
    if (delta === undefined) return
    e.preventDefault()
    contenedor.current?.setAttribute('data-teclado', '')   // el cierre de la tarjeta anterior también va sin animación
    const siguiente = sumarDias(focoEfectivo, delta)
    if (!enRango(siguiente)) return
    setFoco(siguiente)
    contenedor.current?.querySelector<HTMLElement>(`[data-iso="${siguiente}"]`)?.focus()
  }

  function elegir(iso: string, yaElegida: boolean) {
    setFoco(iso)
    onSeleccionar(yaElegida ? null : iso)
  }

  function recordarCierre() {
    const el = contenedor.current
    if (!el) return
    el.dataset.reciente = ''
    clearTimeout(temporizador.current)
    temporizador.current = setTimeout(() => { delete el.dataset.reciente }, 300)
  }

  function alSalir(ev: PointerEvent<HTMLDivElement>) {
    recordarCierre()
    // Mientras su tarjeta se recoge, la celda sigue por encima de las demás (ver data-saliendo en globals.css).
    const celda = ev.currentTarget
    celda.dataset.saliendo = ''
    clearTimeout(salientes.current.get(celda))
    salientes.current.set(celda, setTimeout(() => {
      delete celda.dataset.saliendo
      salientes.current.delete(celda)
    }, 200))
  }

  function alMoverPuntero() {
    const el = contenedor.current
    if (el?.hasAttribute('data-teclado')) el.removeAttribute('data-teclado')
  }

  return (
    <div
      ref={contenedor}
      onKeyDown={alTeclear}
      onPointerMove={alMoverPuntero}
      role="group"
      aria-label="Calendario de carga de entrenamiento, tres meses. Usa las flechas para moverte entre días."
      className={`cal-grid grid ${unaColumna ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'} gap-x-8 gap-y-8 transition-opacity duration-200 ${refrescando ? 'opacity-60' : ''}`}
    >
      {meses.map((m) => {
        const prefijo = `${m.anio}-${String(m.mes).padStart(2, '0')}`
        const sesiones = [...mapa.values()].filter((e) => e.tipo !== 'descanso' && e.fecha.startsWith(prefijo)).length
        return (
          <section key={`${m.anio}-${m.mes}`} aria-label={nombreMes(m)}>
            <div className="flex items-baseline justify-between mb-3">
              <h4 className="font-display text-lg font-black text-white uppercase tracking-tight">{nombreMes(m)}</h4>
              <span className="text-[11px] text-[var(--color-on-surface-variant)]/60">
                {sesiones} {sesiones === 1 ? 'sesión' : 'sesiones'}
              </span>
            </div>

            <div className="grid grid-cols-7 gap-1.5 mb-1.5" aria-hidden="true">
              {DIAS_SEMANA_CORTOS.map((d, i) => (
                <span key={i} className="text-center text-[10px] font-bold text-[var(--color-on-surface-variant)]/50">{d}</span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {semanasDelMes(m).flat().map((c, i) => {
                if (!c.iso) return <span key={`hueco-${i}`} aria-hidden="true" />
                const iso = c.iso
                const e = mapa.get(iso)
                const info = e ? infoCarga(e.tipo === 'descanso' ? 0 : e.carga) : null
                const esHoy = iso === hoy
                const elegida = iso === seleccion
                const conSimbolos = !!e && (e.completado || e.tipo === 'clase_en_vivo')
                // Columnas de los bordes: la tarjeta crece hacia dentro del mes (ver .cal-carta en globals.css).
                const col = i % 7
                const ancla = col <= 1 ? 'izq' : col >= 5 ? 'der' : undefined
                const colorBorde = info && e?.tipo !== 'descanso' ? info.fondo : 'rgba(255,255,255,0.3)'

                return (
                  <div
                    key={iso}
                    className={`cal-dia aspect-square [@media(pointer:coarse)]:aspect-auto [@media(pointer:coarse)]:h-11 ${elegida ? 'z-10' : ''}`}
                    data-ancla={ancla}
                    style={{
                      '--fondo': info ? info.fondo : 'transparent',
                      '--borde': colorBorde,
                      ...(e ? {} : { '--alto': '3.75rem' }),
                    } as CSSProperties}
                    onPointerLeave={alSalir}
                  >
                    <button
                      type="button"
                      data-iso={iso}
                      tabIndex={iso === focoEfectivo ? 0 : -1}
                      aria-label={descripcionDia(iso, e)}
                      aria-pressed={elegida}
                      aria-current={esHoy ? 'date' : undefined}
                      onClick={() => elegir(iso, elegida)}
                      onFocus={() => setFoco(iso)}
                      style={info ? { background: info.fondo, color: info.texto } : undefined}
                      className={[
                        'absolute inset-0 rounded-md text-[12px] font-bold flex items-center justify-center select-none',
                        'transition-[transform,box-shadow] duration-150 ease-out focus-visible:z-10',
                        info ? '' : `border border-white/[0.07] ${iso < hoy ? 'text-white/25' : 'text-white/45'}`,
                        elegida ? 'scale-110 shadow-[0_0_0_2px_#141414,0_0_0_4px_var(--color-primary-fixed)]' : '',
                      ].join(' ')}
                    >
                      {/* El número sube un poco cuando hay símbolos, y estos van en su propia fila abajo:
                          así nunca se pisan, ni siquiera en celdas de 30px de un celular chico. */}
                      <span className={conSimbolos ? '-translate-y-[5px]' : ''}>{c.dia}</span>
                      {conSimbolos && (
                        <span className="absolute inset-x-0 bottom-px flex items-center justify-center gap-px" aria-hidden="true">
                          {e?.completado && <Icono nombre="check" className="text-[9px] leading-none" />}
                          {e?.tipo === 'clase_en_vivo' && <Icono nombre="videocam" className="text-[9px] leading-none" />}
                        </span>
                      )}
                      {esHoy && <span className="absolute top-[3px] left-[3px] h-1 w-1 rounded-full bg-current" aria-hidden="true" />}
                    </button>
                    {/* La tarjeta que nace de la celda: sólo visual (el botón ya lleva todo en su aria-label)
                        y sin captar el puntero, para que el hover y el clic sigan yendo a la celda de abajo. */}
                    <span className="cal-carta" aria-hidden="true">
                      <span className="cal-carta-contenido">
                        <ContenidoDia iso={iso} e={e} />
                      </span>
                    </span>
                  </div>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

/** Leyenda: los 6 niveles con su color + los símbolos que acompañan al color. */
export function LeyendaCarga() {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-5 mt-6 border-t border-white/[0.06]">
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="Niveles de carga">
        {NIVELES_CARGA.map((n) => (
          <li key={n.nivel} className="flex items-center gap-1.5 text-[11px] text-[var(--color-on-surface-variant)]">
            <span className="h-3 w-3 rounded-[3px] border border-white/10" style={{ background: n.fondo }} aria-hidden="true" />
            {n.nombre}
          </li>
        ))}
      </ul>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-[var(--color-on-surface-variant)]" aria-label="Símbolos">
        <li className="flex items-center gap-1"><Icono nombre="check" className="text-[14px]" />Realizado</li>
        <li className="flex items-center gap-1"><Icono nombre="videocam" className="text-[14px]" />Clase en vivo</li>
        <li className="flex items-center gap-1.5"><span className="h-1 w-1 rounded-full bg-white" aria-hidden="true" />Hoy</li>
      </ul>
    </div>
  )
}

/** Vista de tabla equivalente al calendario: todos los días con plan dentro de los meses mostrados. */
export function TablaCarga({ meses, mapa }: { meses: MesRef[]; mapa: MapaEntrenamientos }) {
  const { desde, hasta } = rangoDeMeses(meses)
  const filas = [...mapa.values()]
    .filter((e) => e.fecha >= desde && e.fecha <= hasta)
    .sort((a, b) => a.fecha.localeCompare(b.fecha))

  if (filas.length === 0) {
    return <p className="text-sm text-[var(--color-on-surface-variant)]/60 py-6 text-center">No hay entrenamientos asignados en estos meses.</p>
  }

  return (
    <div className="max-h-[420px] overflow-auto rounded-xl border border-white/[0.06]">
      <table className="w-full text-left text-[13px] min-w-[560px]">
        <caption className="sr-only">Entrenamientos asignados con su nivel de carga</caption>
        <thead className="sticky top-0 bg-[#1b1b1b]">
          <tr>
            {['Fecha', 'Sesión', 'Tipo', 'Carga', 'Estado'].map((h) => (
              <th key={h} scope="col" className="px-4 py-3 label-caps text-[9px] text-[var(--color-on-surface-variant)]/60">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.05]">
          {filas.map((e) => {
            const { dia } = desdeIso(e.fecha)
            return (
              <tr key={e.id}>
                <th scope="row" className="px-4 py-2.5 font-normal text-[var(--color-on-surface)] whitespace-nowrap">
                  <span className="capitalize">{etiquetaDia(e.fecha)}</span><span className="sr-only"> (día {dia})</span>
                </th>
                <td className="px-4 py-2.5 text-white">{e.titulo}</td>
                <td className="px-4 py-2.5 text-[var(--color-on-surface-variant)]">{TIPOS_DIA[e.tipo].label}</td>
                <td className="px-4 py-2.5 text-[var(--color-on-surface)]">
                  {e.tipo === 'descanso' ? 'Descanso' : `${e.carga} · ${infoCarga(e.carga).nombre}`}
                </td>
                <td className="px-4 py-2.5 text-[var(--color-on-surface-variant)]">
                  {e.tipo === 'descanso' ? '—' : e.completado ? 'Realizado' : 'Pendiente'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
