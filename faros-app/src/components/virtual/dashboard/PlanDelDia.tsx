'use client'

// ============================================================
// FAROS — Zona Virtual · Plan de clase del día
// El entrenamiento asignado para hoy (o para el día elegido en el
// calendario): tipo, carga, duración, lugar y las series, con el botón
// para marcarlo como realizado.
// ============================================================

import { useState } from 'react'
import { Badge, Button, Card } from '@/components/ui'
import { EstadoVacio, Icono, RELLENO } from '../ui'
import { NIVELES_CARGA, TIPOS_DIA, infoCarga, lineasDeDescripcion } from '@/lib/virtual/carga'
import { etiquetaDia } from '@/lib/virtual/fechas'
import { urlSegura } from '@/lib/virtual/enlaces'
import type { EntrenamientoVirtual } from '@/lib/virtual/tipos'

const METROS = new Intl.NumberFormat('es-CO')

/** Cinco muescas con los colores de la rampa de carga; las encendidas son las del nivel. */
export function MedidorCarga({ nivel, className = '' }: { nivel: number; className?: string }) {
  const info = infoCarga(nivel)
  return (
    <div
      role="img"
      aria-label={nivel === 0 ? 'Carga: descanso' : `Carga ${nivel} de 5: ${info.nombre}`}
      className={`flex items-center gap-1 ${className}`}
    >
      {NIVELES_CARGA.slice(1).map((n) => (
        <span
          key={n.nivel}
          className="h-2 w-6 rounded-full"
          style={{ background: n.nivel <= nivel ? n.fondo : 'rgba(255,255,255,0.1)' }}
        />
      ))}
    </div>
  )
}

export function DetalleEntrenamiento({ fecha, hoy, entrenamiento, onMarcar }: {
  fecha: string
  hoy: string
  entrenamiento: EntrenamientoVirtual
  onMarcar: (fecha: string, completado: boolean) => Promise<void>
}) {
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const tipo = TIPOS_DIA[entrenamiento.tipo]
  const info = infoCarga(entrenamiento.tipo === 'descanso' ? 0 : entrenamiento.carga)
  const lineas = lineasDeDescripcion(entrenamiento.descripcion)
  const esDescanso = entrenamiento.tipo === 'descanso'
  // Se puede marcar lo de hoy y lo atrasado; adelantarse a un día futuro no.
  const puedeMarcar = !esDescanso && fecha <= hoy
  const enlace = urlSegura(entrenamiento.enlace)

  async function alternar() {
    setGuardando(true)
    setError(null)
    try {
      await onMarcar(fecha, !entrenamiento.completado)
    } catch {
      setError('No se pudo guardar. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="primary"><Icono nombre={tipo.icon} className="text-[14px]" />{tipo.label}</Badge>
        {entrenamiento.completado && <Badge variant="success"><Icono nombre="check_circle" className="text-[14px]" />Realizado</Badge>}
        <span className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/60">
          {fecha === hoy ? 'Hoy · ' : ''}{etiquetaDia(fecha)}
        </span>
      </div>

      <div>
        <h3 className="font-display text-3xl md:text-4xl font-black text-white uppercase tracking-tight leading-none break-words">
          {entrenamiento.titulo}
        </h3>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-4">
          <div className="flex items-center gap-3">
            <MedidorCarga nivel={entrenamiento.tipo === 'descanso' ? 0 : entrenamiento.carga} />
            <span className="label-caps text-[10px] text-white">{info.nombre}</span>
          </div>
          {entrenamiento.duracionMin != null && (
            <span className="flex items-center gap-1.5 text-[13px] text-[var(--color-on-surface-variant)]">
              <Icono nombre="schedule" className="text-[16px]" />{entrenamiento.duracionMin} min
            </span>
          )}
          {entrenamiento.distanciaM != null && entrenamiento.distanciaM > 0 && (
            <span className="flex items-center gap-1.5 text-[13px] text-[var(--color-on-surface-variant)]">
              <Icono nombre="straighten" className="text-[16px]" />{METROS.format(entrenamiento.distanciaM)} m
            </span>
          )}
          {entrenamiento.lugar && (
            <span className="flex items-center gap-1.5 text-[13px] text-[var(--color-on-surface-variant)]">
              <Icono nombre="location_on" className="text-[16px]" />{entrenamiento.lugar}
            </span>
          )}
        </div>
      </div>

      {lineas.length > 0 && (
        <ul className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.06] bg-white/[0.02]">
          {lineas.map((l, i) => (
            <li key={i} className="flex gap-4 px-4 py-3">
              {l.titulo && (
                <span className="label-caps text-[10px] text-[var(--color-primary-fixed)] w-28 shrink-0 pt-0.5">{l.titulo}</span>
              )}
              <span className="text-[14px] text-[var(--color-on-surface)] min-w-0 break-words">{l.detalle}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {puedeMarcar && (
          <Button
            onClick={alternar}
            loading={guardando}
            variant={entrenamiento.completado ? 'ghost' : 'primary'}
            aria-pressed={entrenamiento.completado}
          >
            <Icono nombre={entrenamiento.completado ? 'undo' : 'check'} className="text-[18px]" />
            {entrenamiento.completado ? 'Deshacer' : 'Marcar como realizado'}
          </Button>
        )}
        {enlace && (
          <a
            href={enlace}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 label-caps text-[11px] text-[var(--color-primary-fixed)] hover:underline px-2 py-3 [@media(pointer:coarse)]:min-h-[44px]"
          >
            <Icono nombre="open_in_new" className="text-[16px]" />
            {entrenamiento.tipo === 'clase_en_vivo' ? 'Abrir la sala' : 'Abrir enlace'}
          </a>
        )}
        {fecha > hoy && !esDescanso && (
          <span className="text-[12px] text-[var(--color-on-surface-variant)]/60">Podrás marcarlo cuando llegue el día.</span>
        )}
      </div>
      {error && <p className="text-[12px] text-[var(--color-danger-crimson)]" role="alert">{error}</p>}
    </div>
  )
}

/** Tarjeta principal del dashboard: lo de HOY. Sin plan, muestra qué viene después. */
export function PlanDelDia({ hoy, entrenamiento, proximo, cargando, error, onMarcar }: {
  hoy: string
  entrenamiento: EntrenamientoVirtual | null
  proximo: EntrenamientoVirtual | null
  cargando: boolean
  error: string | null
  onMarcar: (fecha: string, completado: boolean) => Promise<void>
}) {
  return (
    <Card padding="lg" className={`${RELLENO} h-full`}>
      <p className="label-caps text-[var(--color-primary-fixed)] mb-5 tracking-[0.25em]">Plan de clase de hoy</p>

      {cargando ? (
        <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Cargando tu plan">
          <div className="h-6 w-40 rounded-full bg-white/10" />
          <div className="h-10 w-3/4 rounded-lg bg-white/10" />
          <div className="h-24 rounded-xl bg-white/5" />
        </div>
      ) : error ? (
        <EstadoVacio icono="cloud_off" titulo="No pudimos cargar tu plan" texto={error} />
      ) : entrenamiento ? (
        <DetalleEntrenamiento fecha={hoy} hoy={hoy} entrenamiento={entrenamiento} onMarcar={onMarcar} />
      ) : (
        <EstadoVacio
          icono="event_available"
          titulo="Hoy no tienes entrenamiento asignado"
          texto={proximo
            ? `Lo próximo: ${etiquetaDia(proximo.fecha)} · ${proximo.titulo}.`
            : 'Cuando tu entrenador publique tu próximo entrenamiento lo verás aquí.'}
        />
      )}
    </Card>
  )
}
