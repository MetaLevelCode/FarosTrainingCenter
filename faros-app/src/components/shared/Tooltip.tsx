'use client'

// ============================================================
// FAROS — Tooltip flotante de gráficas
// Compartido: lo usan las gráficas de la Zona Virtual y las de Finanzas.
// Flotante en coordenadas de pantalla (clientX/clientY), pintado en <body>
// con un portal: la página tiene ancestros con `transform` (la tarjeta
// liquid-glass, los Reveal, el <main> animado) y cada uno vuelve
// `position: fixed` relativo a SÍ MISMO en lugar de a la ventana. Sin el
// portal el tooltip salía corrido en diagonal —tanto más cuanto más lejos
// estaba la tarjeta del origen de la pantalla— y el overflow de la tarjeta
// lo recortaba. Se mide y se acomoda: a la derecha del punto o, si no cabe,
// a la izquierda; debajo o, si no cabe, encima; y siempre dentro de la ventana.
// ============================================================

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const SEPARACION = 14   // px entre el punto señalado y el tooltip
const MARGEN = 8        // px mínimos hasta el borde de la ventana

export function Tooltip({ x, y, yArriba, children }: {
  x: number
  y: number
  /** Borde superior de lo señalado: si no cabe debajo, el tooltip va encima de este borde. Por defecto, `y`. */
  yArriba?: number
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  // Antes de pintar, para que nunca se vea ni un instante en el sitio equivocado.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    const ancho = document.documentElement.clientWidth
    const alto = document.documentElement.clientHeight

    let left = x + SEPARACION
    if (left + width > ancho - MARGEN) left = x - SEPARACION - width
    left = Math.max(MARGEN, Math.min(left, ancho - MARGEN - width))

    let top = y + SEPARACION
    if (top + height > alto - MARGEN) top = (yArriba ?? y) - SEPARACION - height
    top = Math.max(MARGEN, Math.min(top, alto - MARGEN - height))

    setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }))
  }, [x, y, yArriba, children])

  if (typeof document === 'undefined') return null
  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      className="pointer-events-none fixed z-50 max-w-[240px] rounded-lg border border-white/10 bg-[#111] px-3 py-2 shadow-xl text-xs"
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}
    >
      {children}
    </div>,
    document.body,
  )
}
