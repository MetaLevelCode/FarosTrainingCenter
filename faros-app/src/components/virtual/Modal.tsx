'use client'

// ============================================================
// FAROS — Zona Virtual · diálogo modal
// role="dialog" + aria-modal, foco atrapado dentro, Esc y clic en el
// fondo cierran, el scroll de la página se bloquea mientras está abierto
// y al cerrar el foco vuelve a quien lo abrió.
// ============================================================

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { EASE, Icono } from './ui'

const FOCALIZABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function Modal({ abierto, titulo, onCerrar, children, ancho = 'max-w-3xl' }: {
  abierto: boolean
  titulo: string
  onCerrar: () => void
  children: ReactNode
  ancho?: string
}) {
  const panel = useRef<HTMLDivElement>(null)
  // El efecto solo depende de `abierto`: un onCerrar nuevo en cada render no debe reiniciar el foco.
  const cerrar = useRef(onCerrar)
  cerrar.current = onCerrar
  // Portal a <body>: el <main> del AppShell anima `transform`, lo que crea su propio
  // contexto de apilamiento y dejaría el modal POR DEBAJO del header y del botón flotante.
  const [montado, setMontado] = useState(false)
  useEffect(() => setMontado(true), [])

  useEffect(() => {
    if (!abierto) return
    const previo = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panel.current?.focus()

    function alTeclear(e: KeyboardEvent) {
      if (e.key === 'Escape') { cerrar.current(); return }
      if (e.key !== 'Tab' || !panel.current) return
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCALIZABLES)]
      if (items.length === 0) { e.preventDefault(); return }
      const primero = items[0]
      const ultimo = items[items.length - 1]
      if (e.shiftKey && (document.activeElement === primero || document.activeElement === panel.current)) { e.preventDefault(); ultimo.focus() }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus() }
    }
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('keydown', alTeclear)
      document.body.style.overflow = overflow
      previo?.focus?.()
    }
  }, [abierto])

  if (!montado) return null

  return createPortal(
    <AnimatePresence>
      {abierto && (
        <motion.div
          key="fondo"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
          onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar() }}
        >
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={titulo}
            tabIndex={-1}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.28, ease: EASE }}
            className={`w-full ${ancho} max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-white/10 bg-[#101010] shadow-2xl outline-none`}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10 bg-[#101010]/95 backdrop-blur">
              <h2 className="font-display text-lg font-black text-white uppercase tracking-tight truncate">{titulo}</h2>
              <button
                type="button"
                onClick={onCerrar}
                aria-label="Cerrar"
                className="w-10 h-10 -mr-2 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/5 transition-colors shrink-0"
              >
                <Icono nombre="close" className="text-[22px]" />
              </button>
            </div>
            <div className="p-6">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
