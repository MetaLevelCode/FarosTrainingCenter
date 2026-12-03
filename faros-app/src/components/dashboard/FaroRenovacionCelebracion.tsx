'use client'

// ============================================================
// FAROS — Celebración de Renovación ("El Faro Encendido")
// Pantalla celebratoria para el evento mensual de renovación:
// torre de faro arquitectónica que se enciende de base a linterna,
// doble haz de luz giratorio en amarillo eléctrico (#E6FF00),
// ondas expansivas sobre el agua y tarjeta con toda la configuración
// conservada intacta (mismo plan, mismo horario, mismo lugar).
// Solo anima `transform` y `opacity`, respeta `prefers-reduced-motion`.
// ============================================================

import Link from 'next/link'
import { motion, useReducedMotion } from 'motion/react'
import { Button } from '@/components/ui'
import { fmtCOP } from '@/lib/planes'

const EASE_OUT = [0.23, 1, 0.32, 1] as const

export interface DetalleRenovacionConservado {
  nombrePlan: string
  subtitulo?: string
  frecuencia?: string
  profesorOGrupo?: string | null
  etiquetaProfesorOGrupo?: 'Profesor' | 'Grupo' | 'Entrenador'
  horarios: string[]
  lugar?: string | null
  nuevoVencimientoTexto: string
  diasSumados: number
  sesionesSumadas?: number | null
  monto?: number | null
}

interface Props {
  detalle: DetalleRenovacionConservado
  /** 'enviado' justo al subir comprobante; 'aprobado' tras verificación de admin. */
  modo?: 'enviado' | 'aprobado'
  destinoInicio?: string
}

const CHISPAS = [
  { left: '18%', delay: '0s', dur: '2.9s', dx: '-14px' },
  { left: '28%', delay: '0.45s', dur: '3.2s', dx: '10px' },
  { left: '37%', delay: '1.1s', dur: '2.7s', dx: '-8px' },
  { left: '46%', delay: '0.2s', dur: '3.4s', dx: '6px' },
  { left: '54%', delay: '0.85s', dur: '2.8s', dx: '-6px' },
  { left: '63%', delay: '0.35s', dur: '3.1s', dx: '12px' },
  { left: '72%', delay: '1.3s', dur: '2.9s', dx: '-10px' },
  { left: '82%', delay: '0.65s', dur: '3.3s', dx: '14px' },
] as const

const ANILLO_MASK = 'radial-gradient(circle, transparent 18%, black 30%, rgba(0,0,0,0.85) 58%, transparent 74%)'

export function FaroRenovacionCelebracion({
  detalle,
  modo = 'enviado',
  destinoInicio = '/dashboard',
}: Props) {
  const reduceMotion = useReducedMotion()

  const filasConservadas: Array<{ icon: string; label: string; valor: string }> = [
    {
      icon: 'workspace_premium',
      label: 'Mismo plan',
      valor: [detalle.nombrePlan, detalle.frecuencia].filter(Boolean).join(' · '),
    },
  ]

  if (detalle.profesorOGrupo) {
    filasConservadas.push({
      icon: detalle.etiquetaProfesorOGrupo === 'Grupo' ? 'groups' : 'person',
      label: `Mismo ${(detalle.etiquetaProfesorOGrupo ?? 'Profesor').toLowerCase()}`,
      valor: detalle.profesorOGrupo,
    })
  }

  if (detalle.horarios.length > 0) {
    filasConservadas.push({
      icon: 'schedule',
      label: 'Mismo horario',
      valor: detalle.horarios.join('  ·  '),
    })
  }

  if (detalle.lugar) {
    filasConservadas.push({
      icon: 'location_on',
      label: 'Mismo lugar',
      valor: detalle.lugar,
    })
  }

  return (
    <div className="w-full max-w-xl mx-auto py-4 md:py-6">
      <style>{`
        @keyframes faroBeamSweep {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes faroRippleExpand {
          0% { transform: scale(0.55); opacity: 0.65; }
          100% { transform: scale(1.75); opacity: 0; }
        }
        @keyframes faroBeaconPulse {
          0%, 100% { transform: scale(0.96); opacity: 0.78; }
          50% { transform: scale(1.12); opacity: 1; }
        }
        @keyframes faroSparkRise {
          0% { transform: translate3d(0, 14px, 0) scale(0.7); opacity: 0; }
          22% { opacity: 0.95; }
          100% { transform: translate3d(var(--dx, 8px), -92px, 0) scale(1); opacity: 0; }
        }
        .faro-beam-rotator {
          animation: faroBeamSweep 5.6s linear infinite;
          will-change: transform;
        }
        .faro-ripple {
          animation: faroRippleExpand 2.8s cubic-bezier(0.23, 1, 0.32, 1) infinite;
          will-change: transform, opacity;
        }
        .faro-core-pulse {
          animation: faroBeaconPulse 2.1s ease-in-out infinite;
          will-change: transform, opacity;
        }
        .faro-spark {
          animation: faroSparkRise var(--dur, 3s) cubic-bezier(0.23, 1, 0.32, 1) infinite;
          animation-delay: var(--delay, 0s);
          will-change: transform, opacity;
        }
        @media (prefers-reduced-motion: reduce) {
          .faro-beam-rotator,
          .faro-ripple,
          .faro-core-pulse,
          .faro-spark {
            animation: none !important;
          }
        }
      `}</style>

      {/* ── Escena del Faro Encendido ── */}
      <motion.div
        initial={{ opacity: 0, transform: reduceMotion ? 'scale(1)' : 'scale(0.93) translateY(10px)' }}
        animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
        transition={{ duration: 0.5, ease: EASE_OUT }}
        className="relative flex flex-col items-center text-center mb-7"
      >
        <div className="relative w-64 h-60 flex items-center justify-center select-none pointer-events-none">
          {/* Resplandor atmosférico de encendido */}
          <div
            className="faro-core-pulse absolute w-56 h-56 rounded-full"
            style={{
              top: '2px',
              background: 'radial-gradient(circle, rgba(230,255,0,0.34) 0%, rgba(230,255,0,0.10) 42%, transparent 72%)',
            }}
          />

          {/* Ondas expansivas desde la linterna del faro */}
          {!reduceMotion && (
            <>
              <span
                className="faro-ripple absolute w-36 h-36 rounded-full border border-[rgba(230,255,0,0.45)]"
                style={{ top: '20px', animationDelay: '0s' }}
              />
              <span
                className="faro-ripple absolute w-36 h-36 rounded-full border border-[rgba(230,255,0,0.3)]"
                style={{ top: '20px', animationDelay: '0.9s' }}
              />
              <span
                className="faro-ripple absolute w-36 h-36 rounded-full border border-[rgba(230,255,0,0.2)]"
                style={{ top: '20px', animationDelay: '1.8s' }}
              />
            </>
          )}

          {/* Doble haz de luz giratorio centrado en la linterna (y ≈ 88px) */}
          <div
            className="faro-beam-rotator absolute w-60 h-60 rounded-full"
            style={{
              top: '-32px',
              background:
                'conic-gradient(from 0deg, rgba(230,255,0,0.88) 0deg, rgba(230,255,0,0.22) 26deg, transparent 54deg, transparent 154deg, rgba(230,255,0,0.88) 180deg, rgba(230,255,0,0.22) 206deg, transparent 234deg, transparent 334deg, rgba(230,255,0,0.88) 360deg)',
              WebkitMaskImage: ANILLO_MASK,
              maskImage: ANILLO_MASK,
            }}
          />

          {/* Partículas ascendentes doradas/lima */}
          {!reduceMotion &&
            CHISPAS.map((c, idx) => (
              <span
                key={idx}
                className="faro-spark absolute w-1.5 h-1.5 rounded-full bg-[var(--color-primary-fixed)] shadow-[0_0_10px_rgba(230,255,0,0.9)]"
                style={{
                  left: c.left,
                  top: '112px',
                  ['--delay' as string]: c.delay,
                  ['--dur' as string]: c.dur,
                  ['--dx' as string]: c.dx,
                }}
              />
            ))}

          {/* SVG arquitectónico del Faro Faros */}
          <svg
            viewBox="0 0 220 220"
            className="relative z-10 w-52 h-52 overflow-visible drop-shadow-[0_12px_28px_rgba(0,0,0,0.65)]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="faroTowerGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#26282B" />
                <stop offset="55%" stopColor="#141619" />
                <stop offset="100%" stopColor="#0A0B0D" />
              </linearGradient>
              <linearGradient id="faroStripeLime" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#E6FF00" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#B8CC00" stopOpacity="0.85" />
              </linearGradient>
              <radialGradient id="faroLanternGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="38%" stopColor="#E6FF00" />
                <stop offset="100%" stopColor="#E6FF00" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Haces laterales fijos sutiles (profundidad volumétrica) */}
            <polygon
              points="110,72 12,34 12,102"
              fill="url(#faroLanternGlow)"
              opacity="0.22"
            />
            <polygon
              points="110,72 208,34 208,102"
              fill="url(#faroLanternGlow)"
              opacity="0.22"
            />

            {/* Cúpula superior y pararrayos */}
            <line x1="110" y1="30" x2="110" y2="42" stroke="#E6FF00" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="110" cy="29" r="2.8" fill="#E6FF00" />
            <path d="M94 54 Q110 36 126 54 Z" fill="#181A1E" stroke="rgba(230,255,0,0.55)" strokeWidth="1.5" />

            {/* Linterna encendida (corazón del faro) */}
            <rect
              x="96"
              y="54"
              width="28"
              height="26"
              rx="4"
              fill="rgba(230,255,0,0.2)"
              stroke="#E6FF00"
              strokeWidth="2"
            />
            <circle cx="110" cy="67" r="18" fill="url(#faroLanternGlow)" />
            <circle cx="110" cy="67" r="7.5" fill="#FFFFFF" />

            {/* Balcón / galería */}
            <rect x="88" y="80" width="44" height="6" rx="3" fill="#E6FF00" />
            <rect x="91" y="86" width="38" height="4" rx="1.5" fill="#1F2227" />

            {/* Cuerpo cónico de la torre */}
            <polygon
              points="93,90 127,90 139,178 81,178"
              fill="url(#faroTowerGrad)"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="1.5"
            />

            {/* Franjas diagonales/horizontales de identidad Faros */}
            <polygon points="90,114 130,114 132.5,130 87.5,130" fill="url(#faroStripeLime)" />
            <polygon points="85.5,146 134.5,146 137,160 83,160" fill="rgba(230,255,0,0.22)" />

            {/* Ventanas iluminadas en cascada */}
            <rect x="106.5" y="98" width="7" height="10" rx="3.5" fill="#E6FF00" />
            <rect x="106.5" y="134" width="7" height="9" rx="3.5" fill="#E6FF00" opacity="0.9" />
            <rect x="105.5" y="164" width="9" height="14" rx="4" fill="#E6FF00" opacity="0.85" />

            {/* Base rocosa / muelle y ondas de agua iluminadas */}
            <path
              d="M62 184 Q110 172 158 184 L166 194 L54 194 Z"
              fill="#15181D"
              stroke="rgba(230,255,0,0.35)"
              strokeWidth="1.4"
            />
            <path
              d="M36 198 Q62 191 88 198 T140 198 T186 198"
              fill="none"
              stroke="#E6FF00"
              strokeWidth="2"
              strokeLinecap="round"
              opacity="0.75"
            />
            <path
              d="M52 207 Q82 201 110 207 T168 207"
              fill="none"
              stroke="rgba(230,255,0,0.38)"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <motion.div
          initial={{ opacity: 0, transform: reduceMotion ? 'translateY(0px)' : 'translateY(8px)' }}
          animate={{ opacity: 1, transform: 'translateY(0px)' }}
          transition={{ duration: 0.35, delay: 0.1, ease: EASE_OUT }}
          className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[rgba(230,255,0,0.14)] border border-[rgba(230,255,0,0.45)] shadow-[0_0_24px_rgba(230,255,0,0.2)] mb-3"
        >
          <span className="material-symbols-outlined text-[16px] text-[var(--color-primary-fixed)]">bolt</span>
          <span className="label-caps text-[10px] text-[var(--color-primary-fixed)]">
            {modo === 'aprobado' ? 'Renovación activa · Faro encendido' : 'Renovación lista · Todo sigue igual'}
          </span>
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, transform: reduceMotion ? 'translateY(0px)' : 'translateY(10px)' }}
          animate={{ opacity: 1, transform: 'translateY(0px)' }}
          transition={{ duration: 0.4, delay: 0.16, ease: EASE_OUT }}
          className="font-display text-[clamp(2rem,6vw,3.1rem)] font-black text-white uppercase tracking-tighter leading-none"
        >
          ¡Ya se renovó tu plan!
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, transform: reduceMotion ? 'translateY(0px)' : 'translateY(8px)' }}
          animate={{ opacity: 1, transform: 'translateY(0px)' }}
          transition={{ duration: 0.4, delay: 0.22, ease: EASE_OUT }}
          className="text-sm text-[var(--color-on-surface-variant)]/80 max-w-md mt-3 leading-relaxed"
        >
          Tu faro sigue encendido: conservamos exactamente tu mismo plan, horario y lugar sin repetir ningún paso.
        </motion.p>
      </motion.div>

      {/* ── Tarjeta con toda la información conservada intacta + nueva fecha extendida ── */}
      <motion.div
        initial={{ opacity: 0, transform: reduceMotion ? 'scale(1)' : 'scale(0.97) translateY(12px)' }}
        animate={{ opacity: 1, transform: 'scale(1) translateY(0px)' }}
        transition={{ duration: 0.42, delay: 0.26, ease: EASE_OUT }}
        className="rounded-[2rem] liquid-glass border border-[rgba(230,255,0,0.28)] p-6 md:p-8 shadow-[0_0_45px_rgba(230,255,0,0.08)]"
      >
        <div className="relative z-10 space-y-5">
          {/* Banner destacado de extensión */}
          <div className="rounded-2xl bg-[rgba(230,255,0,0.09)] border border-[rgba(230,255,0,0.3)] p-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <span className="label-caps text-[9px] text-[var(--color-primary-fixed)] block">
                Vigencia extendida (+{detalle.diasSumados} días)
              </span>
              <p className="font-display text-lg md:text-xl font-black text-white mt-0.5">
                Hasta el {detalle.nuevoVencimientoTexto}
              </p>
            </div>
            {detalle.sesionesSumadas != null && detalle.sesionesSumadas > 0 && (
              <div className="shrink-0 text-right px-3.5 py-2 rounded-xl bg-black/40 border border-white/10">
                <span className="font-display text-xl font-black text-[var(--color-primary-fixed)] leading-none block">
                  +{detalle.sesionesSumadas}
                </span>
                <span className="label-caps text-[8px] text-white/60">sesiones</span>
              </div>
            )}
          </div>

          {/* Lista de condiciones intactas */}
          <div className="divide-y divide-white/8">
            {filasConservadas.map((fila, idx) => (
              <motion.div
                key={fila.label}
                initial={{ opacity: 0, transform: reduceMotion ? 'translateY(0px)' : 'translateY(6px)' }}
                animate={{ opacity: 1, transform: 'translateY(0px)' }}
                transition={{ duration: 0.3, delay: 0.32 + idx * 0.05, ease: EASE_OUT }}
                className="py-3.5 first:pt-1 last:pb-1 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="material-symbols-outlined text-[19px] text-[var(--color-primary-fixed)] mt-0.5 shrink-0">
                    {fila.icon}
                  </span>
                  <div className="min-w-0">
                    <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/55 block">
                      {fila.label}
                    </span>
                    <p className="text-sm font-semibold text-white mt-0.5 break-words">{fila.valor}</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[rgba(16,185,129,0.14)] border border-[rgba(16,185,129,0.3)] text-[var(--color-success-emerald)] label-caps text-[8px] shrink-0 mt-0.5">
                  <span className="material-symbols-outlined text-[12px]">check</span>
                  Igual
                </span>
              </motion.div>
            ))}
          </div>

          {detalle.monto != null && detalle.monto > 0 && (
            <div className="pt-3 border-t border-white/10 flex items-center justify-between">
              <span className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/55">
                Comprobante registrado
              </span>
              <span className="font-display text-lg font-black text-[var(--color-primary-fixed)]">
                {fmtCOP(detalle.monto)}
              </span>
            </div>
          )}

          {/* Estado claro de acreditación */}
          <div className="rounded-xl bg-white/[0.03] border border-white/10 px-4 py-3 flex items-center gap-3">
            <span className="material-symbols-outlined text-[18px] text-[var(--color-success-emerald)] shrink-0">
              verified
            </span>
            <p className="text-xs text-[var(--color-on-surface-variant)]/75 leading-relaxed">
              {modo === 'aprobado'
                ? 'Tu pago ya fue verificado por administración y tus clases quedaron extendidas automáticamente.'
                : 'Ya recibimos tu comprobante. Administración validará la transferencia y acreditará tus días automáticamente.'}
            </p>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <Link href={destinoInicio} className="flex-1">
              <Button fullWidth size="lg">
                <span className="material-symbols-outlined text-[18px]">bolt</span>
                Volver a mi entrenamiento
              </Button>
            </Link>
          </div>
        </div>
      </motion.div>
    </div>
  )
}
