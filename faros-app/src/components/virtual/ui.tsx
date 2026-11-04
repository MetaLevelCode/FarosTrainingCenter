'use client'

// ============================================================
// FAROS — Zona Virtual · piezas de UI compartidas
// Lo mínimo que repiten las pantallas del módulo, sobre los mismos
// tokens y componentes del resto de la app (ver components/ui).
// ============================================================

import Link from 'next/link'
import { motion } from 'motion/react'
import { useId, type ReactNode } from 'react'

export const EASE = [0.22, 1, 0.36, 1] as const

/**
 * Relleno de las cards grandes del módulo: los 40px de `padding="lg"` le quitan demasiado ancho
 * al calendario y a las gráficas en un celular de 375px. Se aplica por clase (con `!`) y no en
 * Card, que es compartido con todo el resto de la app.
 */
export const RELLENO = '!p-5 sm:!p-8 lg:!p-10'

export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay, ease: EASE }}
      className={className}
    >{children}</motion.div>
  )
}

/** Eyebrow + título grande, como el resto de pantallas; `children` va a la derecha (filtros, acciones). */
export function EncabezadoPagina({ eyebrow, titulo, children }: { eyebrow: string; titulo: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="label-caps text-[var(--color-primary-fixed)] mb-3 tracking-[0.3em]">{eyebrow}</p>
        <h2 className="font-display text-display-lg text-white leading-none tracking-tighter uppercase break-words">
          {titulo}
        </h2>
      </div>
      {children}
    </div>
  )
}

/** Título de sección dentro de una página (fuera de las cards). */
export function TituloSeccion({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-4">
      <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight">{children}</h3>
      {sub && <p className="text-[12px] text-[var(--color-on-surface-variant)]/60 mt-1">{sub}</p>}
    </div>
  )
}

const BOTON_BASE =
  'inline-flex items-center justify-center gap-2 font-body font-extrabold uppercase tracking-widest rounded-2xl ' +
  'px-7 py-3.5 text-[12px] [@media(pointer:coarse)]:min-h-[44px] select-none active:scale-[0.96] ' +
  'transition-[background,box-shadow,border-color,color,transform] duration-300'

/** Un <Link> con la apariencia de <Button> (un <a> dentro de un <button> no es HTML válido). */
export function BotonLink({ href, children, variante = 'primary' }: {
  href: string; children: ReactNode; variante?: 'primary' | 'ghost'
}) {
  const estilo = variante === 'primary'
    ? 'bg-[var(--color-primary-fixed)] text-[var(--color-on-primary)] hover:shadow-[0_0_35px_rgba(230,255,0,0.5)]'
    : 'bg-[rgba(255,255,255,0.04)] text-[var(--color-on-surface-variant)] border border-white/20 hover:text-[var(--color-primary-fixed)] hover:border-[rgba(230,255,0,0.4)]'
  return <Link href={href} className={`${BOTON_BASE} ${estilo}`}>{children}</Link>
}

export function Icono({ nombre, className = '' }: { nombre: string; className?: string }) {
  return <span className={`material-symbols-outlined ${className}`} aria-hidden="true">{nombre}</span>
}

/** Estado vacío dentro de una card: ícono, frase y (opcional) una acción. */
export function EstadoVacio({ icono, titulo, texto, accion }: {
  icono: string; titulo: string; texto?: string; accion?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center text-center py-10 px-4 gap-3">
      <Icono nombre={icono} className="text-[34px] text-[var(--color-on-surface-variant)]/40" />
      <p className="font-display font-black text-white uppercase tracking-tight">{titulo}</p>
      {texto && <p className="text-sm text-[var(--color-on-surface-variant)]/60 max-w-md">{texto}</p>}
      {accion && <div className="mt-2">{accion}</div>}
    </div>
  )
}

// Mismo aspecto que <Input> de components/ui, para los campos que ese componente no cubre.
const CAMPO =
  'w-full bg-[rgba(255,255,255,0.04)] border border-white/20 rounded-2xl px-6 py-4 text-[var(--color-on-surface)] ' +
  'placeholder:text-[var(--color-on-surface-variant)]/40 focus:border-[rgba(230,255,0,0.6)] focus:bg-[rgba(255,255,255,0.08)] ' +
  'focus:outline-none transition-colors duration-300'

export function CampoSelect({ label, value, onChange, children, deshabilitado = false }: {
  label: string; value: string; onChange: (valor: string) => void; children: ReactNode; deshabilitado?: boolean
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="label-caps text-[10px] text-[var(--color-on-surface-variant)]">{label}</label>
      <select id={id} value={value} disabled={deshabilitado} onChange={(e) => onChange(e.target.value)} className={`${CAMPO} appearance-auto`}>
        {children}
      </select>
    </div>
  )
}

export function CampoTexto({ label, value, onChange, rows = 5, placeholder, maxLength, ayuda }: {
  label: string; value: string; onChange: (valor: string) => void; rows?: number
  placeholder?: string; maxLength?: number; ayuda?: string
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="label-caps text-[10px] text-[var(--color-on-surface-variant)]">{label}</label>
      <textarea
        id={id}
        value={value}
        rows={rows}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`${CAMPO} resize-y leading-relaxed`}
      />
      {ayuda && <p className="text-[12px] text-[var(--color-on-surface-variant)]/70">{ayuda}</p>}
    </div>
  )
}

/** Interruptor (role="switch") con su etiqueta; toda la fila es el área de toque. */
export function Interruptor({ activo, onChange, etiqueta, ayuda, deshabilitado = false }: {
  activo: boolean; onChange: (valor: boolean) => void; etiqueta: string; ayuda?: string; deshabilitado?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      disabled={deshabilitado}
      onClick={() => onChange(!activo)}
      className="w-full flex items-start gap-3 text-left py-1 rounded-lg disabled:opacity-50 [@media(pointer:coarse)]:min-h-[44px]"
    >
      <span
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full border transition-colors duration-200 ${
          activo ? 'bg-[var(--color-primary-fixed)] border-transparent' : 'bg-white/10 border-white/20'
        }`}
        aria-hidden="true"
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full transition-[left,background-color] duration-200 ${
            activo ? 'left-[22px] bg-black' : 'left-1 bg-white/70'
          }`}
        />
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] font-bold text-white">{etiqueta}</span>
        {ayuda && <span className="block text-[12px] text-[var(--color-on-surface-variant)]/70 mt-0.5">{ayuda}</span>}
      </span>
    </button>
  )
}

/** Chip seleccionable (filtros). `aria-pressed` y foco visibles; ≥44px de alto al tocar. */
export function Chip({ activo, onClick, children, className = '' }: {
  activo: boolean; onClick: () => void; children: ReactNode; className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className={`label-caps text-[10px] px-3.5 py-2 rounded-full border whitespace-nowrap select-none active:scale-[0.96] [@media(pointer:coarse)]:min-h-[44px] transition-[background-color,border-color,color,transform] duration-200 ${
        activo
          ? 'bg-[var(--color-primary-fixed)] text-black border-transparent'
          : 'bg-white/[0.04] text-[var(--color-on-surface-variant)] border-white/15 hover:text-white hover:border-white/30'
      } ${className}`}
    >
      {children}
    </button>
  )
}
