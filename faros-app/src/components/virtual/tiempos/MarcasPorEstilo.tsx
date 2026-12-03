'use client'

// ============================================================
// FAROS — Zona Virtual · mis marcas por estilo y distancia
// Todas las pruebas estándar agrupadas por estilo, cada una con su mejor
// marca (o vacía), y el historial de la prueba elegida con la opción de
// publicarla/ocultarla del ranking o borrarla.
// ============================================================

import { useState } from 'react'
import { Badge, Button, Card } from '@/components/ui'
import { Icono, Interruptor, RELLENO } from '../ui'
import { ESTILOS, getPrueba } from '@/lib/virtual/pruebas'
import { desdeIso, MESES_CORTOS } from '@/lib/virtual/fechas'
import { formatDelta, formatTiempo, mejoresMarcas } from '@/lib/virtual/tiempos'
import type { TiempoVirtual } from '@/lib/virtual/tipos'

const fechaCorta = (iso: string) => {
  const { anio, mes, dia } = desdeIso(iso)
  return `${dia} ${MESES_CORTOS[mes - 1].toLowerCase()} ${anio}`
}

export function MarcasPorEstilo({ tiempos, seleccionada, onSeleccionar }: {
  tiempos: TiempoVirtual[]
  seleccionada: string
  onSeleccionar: (clave: string) => void
}) {
  const mejores = mejoresMarcas(tiempos)
  const conteo = new Map<string, number>()
  for (const t of tiempos) conteo.set(t.prueba, (conteo.get(t.prueba) ?? 0) + 1)

  return (
    <div className="space-y-7">
      {ESTILOS.map((estilo) => (
        <section key={estilo.id} aria-label={estilo.nombre}>
          <h3 className="label-caps text-[11px] text-white mb-3">{estilo.nombre}</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
            {estilo.distancias.map((d) => {
              const clave = `${estilo.id}-${d}`
              const mejor = mejores.get(clave)
              const elegida = clave === seleccionada
              return (
                <button
                  key={clave}
                  type="button"
                  onClick={() => onSeleccionar(clave)}
                  aria-pressed={elegida}
                  aria-label={`${getPrueba(clave)!.nombre}: ${mejor ? `mejor marca ${formatTiempo(mejor.tiempoCs)}` : 'sin marca'}`}
                  className={`text-left rounded-xl border p-3.5 min-h-[88px] flex flex-col justify-between select-none active:scale-[0.97] transition-[transform,background-color,border-color] duration-150 ${
                    elegida
                      ? 'border-[rgba(230,255,0,0.55)] bg-[rgba(230,255,0,0.08)]'
                      : 'border-white/[0.08] bg-white/[0.03] hover:border-white/25'
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="label-caps text-[10px] text-[var(--color-on-surface-variant)]">{d} m</span>
                    {mejor && (
                      <Icono
                        nombre={mejor.publico ? 'public' : 'lock'}
                        className="text-[14px] text-[var(--color-on-surface-variant)]/60"
                      />
                    )}
                  </span>
                  <span className={`font-display text-xl font-black leading-none mt-2 ${mejor ? 'text-white' : 'text-white/25'}`}>
                    {mejor ? formatTiempo(mejor.tiempoCs) : '—'}
                  </span>
                  <span className="text-[10px] text-[var(--color-on-surface-variant)]/50 mt-1.5">
                    {conteo.get(clave) ? `${conteo.get(clave)} ${conteo.get(clave) === 1 ? 'marca' : 'marcas'}` : 'Sin marca'}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

/** Historial de una prueba: de la marca más reciente a la más antigua, con la mejora de cada una frente a la anterior. */
export function HistorialPrueba({ prueba, tiempos, onCambiarPublico, onEliminar }: {
  prueba: string
  tiempos: TiempoVirtual[]
  onCambiarPublico: (id: string, publico: boolean) => Promise<void>
  onEliminar: (id: string) => Promise<void>
}) {
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const info = getPrueba(prueba)!
  const cronologico = tiempos
    .filter((t) => t.prueba === prueba)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.creadoEn - b.creadoEn)
  const mejor = cronologico.reduce<TiempoVirtual | null>((m, t) => (!m || t.tiempoCs < m.tiempoCs ? t : m), null)
  const filas = [...cronologico].reverse().map((t) => {
    const i = cronologico.indexOf(t)
    return { t, delta: i > 0 ? t.tiempoCs - cronologico[i - 1].tiempoCs : null }
  })

  async function ejecutar(id: string, accion: () => Promise<void>) {
    setOcupado(id)
    setError(null)
    try { await accion() } catch (e) {
      console.error(e)
      setError('No se pudo completar la acción. Intenta de nuevo.')
    } finally {
      setOcupado(null)
      setConfirmando(null)
    }
  }

  return (
    <Card padding="lg" className={RELLENO}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
        <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight">{info.nombre}</h3>
        <span className="text-[12px] text-[var(--color-on-surface-variant)]/70">
          {filas.length === 0 ? 'Sin marcas todavía' : `${filas.length} ${filas.length === 1 ? 'marca' : 'marcas'}`}
        </span>
      </div>

      {filas.length === 0 ? (
        <p className="text-sm text-[var(--color-on-surface-variant)]/60 py-6 text-center">
          Aún no registras marcas en esta prueba. Usa el formulario para guardar la primera.
        </p>
      ) : (
        <ul className="divide-y divide-white/[0.06]">
          {filas.map(({ t, delta }) => (
            <li key={t.id} className="py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
              <div className="flex items-center gap-4 sm:w-[260px] shrink-0">
                <p className="font-display text-2xl font-black text-white leading-none">{formatTiempo(t.tiempoCs)}</p>
                <div className="min-w-0">
                  <p className="text-[12px] text-[var(--color-on-surface)]">{fechaCorta(t.fecha)}</p>
                  <p className="text-[11px] text-[var(--color-on-surface-variant)]/70 flex items-center gap-1">
                    {delta === null ? 'Primera marca' : (
                      <>
                        <Icono nombre={delta < 0 ? 'arrow_downward' : delta > 0 ? 'arrow_upward' : 'remove'} className={`text-[14px] ${delta < 0 ? 'text-[var(--color-success-emerald)]' : ''}`} />
                        <span className={delta < 0 ? 'text-[var(--color-success-emerald)]' : ''}>{delta === 0 ? 'Igual que la anterior' : formatDelta(delta)}</span>
                      </>
                    )}
                  </p>
                  {mejor?.id === t.id && (
                    <div className="mt-1.5"><Badge variant="primary"><Icono nombre="military_tech" className="text-[14px]" />Mejor marca</Badge></div>
                  )}
                </div>
              </div>

              <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2">
                {t.nota && <span className="text-[12px] text-[var(--color-on-surface-variant)] break-words">{t.nota}</span>}
              </div>

              <div className="flex items-center gap-3 sm:justify-end">
                <div className="w-[190px]">
                  <Interruptor
                    activo={t.publico}
                    deshabilitado={ocupado === t.id}
                    onChange={(v) => ejecutar(t.id, () => onCambiarPublico(t.id, v))}
                    etiqueta={t.publico ? 'En el ranking' : 'Privada'}
                  />
                </div>
                {confirmando === t.id ? (
                  <span className="flex items-center gap-1.5">
                    <Button size="sm" variant="danger" loading={ocupado === t.id} onClick={() => ejecutar(t.id, () => onEliminar(t.id))}>Borrar</Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmando(null)}>No</Button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmando(t.id)}
                    aria-label={`Borrar la marca ${formatTiempo(t.tiempoCs)} del ${fechaCorta(t.fecha)}`}
                    className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--color-on-surface-variant)]/60 hover:text-[var(--color-danger-crimson)] hover:bg-white/5 transition-colors"
                  >
                    <Icono nombre="delete" className="text-[20px]" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="text-[12px] text-[var(--color-danger-crimson)] mt-3" role="alert">{error}</p>}
    </Card>
  )
}
