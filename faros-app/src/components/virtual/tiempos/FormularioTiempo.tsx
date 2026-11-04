'use client'

// ============================================================
// FAROS — Zona Virtual · registrar una marca
// Tiempo en texto libre ("32.45", "1:05.32") validado contra un rango
// verosímil para la distancia — atrapa errores de tipeo, no es una
// validación deportiva (las marcas son autodeclaradas). Publicar en el
// ranking es opt-in: por defecto la marca queda privada.
// ============================================================

import { useState, type FormEvent } from 'react'
import { Button, Input } from '@/components/ui'
import { Icono, Interruptor } from '../ui'
import { SelectorPrueba } from '../SelectorPrueba'
import { getPrueba, rangoPlausibleCs } from '@/lib/virtual/pruebas'
import { esIsoValido } from '@/lib/virtual/fechas'
import { formatDelta, formatTiempo, parseTiempo } from '@/lib/virtual/tiempos'
import type { TiempoVirtual } from '@/lib/virtual/tipos'

export interface DatosMarca {
  prueba: string
  tiempoCs: number
  fecha: string
  publico: boolean
  nota: string | null
}

export function FormularioTiempo({ prueba, onPrueba, mejor, hoy, onGuardar }: {
  prueba: string
  onPrueba: (clave: string) => void
  /** Mejor marca actual del alumno en esta prueba (para avisar si la supera). */
  mejor: TiempoVirtual | undefined
  hoy: string
  onGuardar: (datos: DatosMarca) => Promise<void>
}) {
  const [texto, setTexto] = useState('')
  const [fecha, setFecha] = useState(hoy)
  const [publico, setPublico] = useState(false)
  const [nota, setNota] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  const info = getPrueba(prueba)!
  const parseado = parseTiempo(texto)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setExito(null)

    const tiempoCs = parseTiempo(texto)
    if (tiempoCs === null) return setError('Escribe el tiempo como 32.45 o 1:05.32 (minutos:segundos.centésimas).')
    const { min, max } = rangoPlausibleCs(info.distancia)
    if (tiempoCs < min) return setError(`Ese tiempo es más rápido que cualquier récord en ${info.distancia} m. Revísalo.`)
    if (tiempoCs > max) return setError('Ese tiempo parece demasiado lento para la distancia. Revísalo.')
    if (!esIsoValido(fecha) || fecha > hoy) return setError('La fecha no puede ser futura.')

    setError(null)
    setGuardando(true)
    try {
      await onGuardar({ prueba, tiempoCs, fecha, publico, nota: nota.trim() || null })
      setExito(
        !mejor || tiempoCs < mejor.tiempoCs
          ? `¡Nueva mejor marca en ${info.nombre}! ${formatTiempo(tiempoCs)}${mejor ? ` (${formatDelta(tiempoCs - mejor.tiempoCs)})` : ''}`
          : `Marca guardada: ${formatTiempo(tiempoCs)} en ${info.nombre}.`,
      )
      setTexto('')
      setNota('')
    } catch (err) {
      console.error(err)
      setError('No se pudo guardar la marca. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-5" noValidate>
      <SelectorPrueba valor={prueba} onChange={(c) => { onPrueba(c); setError(null); setExito(null) }} />

      <div>
        <Input
          label={`Tiempo en ${info.nombre}`}
          value={texto}
          onChange={(e) => { setTexto(e.target.value); setError(null) }}
          placeholder={info.distancia >= 400 ? '5:12.40' : '32.45'}
          inputMode="decimal"
          autoComplete="off"
          aria-describedby="ayuda-tiempo"
        />
        <p id="ayuda-tiempo" className="text-[12px] text-[var(--color-on-surface-variant)]/70 mt-2 min-h-[18px]">
          {parseado !== null
            ? <>Se guardará como <strong className="text-white">{formatTiempo(parseado)}</strong></>
            : 'Formato: segundos.centésimas (32.45) o minutos:segundos.centésimas (1:05.32).'}
          {mejor && <> · Tu mejor marca: <strong className="text-white">{formatTiempo(mejor.tiempoCs)}</strong></>}
        </p>
      </div>

      <Input label="Fecha de la marca" type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />

      <Input
        label="Nota (opcional)"
        value={nota}
        maxLength={140}
        onChange={(e) => setNota(e.target.value)}
        placeholder="Piscina de 25 m, competencia interna…"
      />

      <Interruptor
        activo={publico}
        onChange={setPublico}
        etiqueta="Publicar en el ranking"
        ayuda="Los demás alumnos verán tu nombre abreviado y esta marca. Puedes cambiarlo cuando quieras."
      />

      {error && (
        <p className="text-[13px] text-[var(--color-danger-crimson)] flex items-start gap-2" role="alert">
          <Icono nombre="error" className="text-[18px] shrink-0" />{error}
        </p>
      )}
      {exito && (
        <p className="text-[13px] text-[var(--color-success-emerald)] flex items-start gap-2" role="status">
          <Icono nombre="check_circle" className="text-[18px] shrink-0" />{exito}
        </p>
      )}

      <Button type="submit" fullWidth loading={guardando}>Guardar marca</Button>
    </form>
  )
}
