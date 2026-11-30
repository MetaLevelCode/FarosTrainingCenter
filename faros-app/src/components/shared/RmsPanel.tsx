'use client'

// ============================================================
// FAROS — RMs y porcentajes de carga
// Panel compartido: el alumno lo ve en /dashboard/rms y el profesor
// en /portal/alumnos/[uid] (carga marcas a nombre del alumno).
// Por ejercicio muestra la marca vigente y, al abrirla, la tabla de
// porcentajes (50 %–120 %, en lb y kg), un cálculo rápido por % y la
// evolución histórica.
// ============================================================

import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { Button, Card, Input, Spinner } from '@/components/ui'
import { crearRm, eliminarRm, getRmsAlumno } from '@/lib/firestore'
import {
  EJERCICIOS_RM, cargaPorcentaje, convertir, formatearPeso,
  resumirPorEjercicio, tablaPorcentajes, type ResumenEjercicio,
} from '@/lib/rm'
import type { MarcaRm, UnidadRm } from '@/lib/types'

const EASE = [0.22, 1, 0.36, 1] as const
const OTRO = '__otro__'

function hoyISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Mediodía local: evita que la zona horaria corra la fecha un día.
function isoAMs(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d, 12).getTime()
}

function fechaCorta(ms: number): string {
  return new Date(ms).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })
}

function Evolucion({ historial, unidad }: { historial: MarcaRm[]; unidad: UnidadRm }) {
  if (historial.length < 2) return null
  const valores = historial.map((m) => convertir(m.valor, m.unidad, unidad))
  const min = Math.min(...valores)
  const max = Math.max(...valores)
  const rango = max - min || 1
  const W = 300
  const H = 72
  const pad = 8
  const puntos = valores.map((v, i) => {
    const x = pad + (i / (valores.length - 1)) * (W - pad * 2)
    const y = H - pad - ((v - min) / rango) * (H - pad * 2)
    return { x, y }
  })
  return (
    <div>
      <p className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 mb-2">Evolución ({unidad})</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-20" role="img"
        aria-label={`Evolución de ${formatearPeso(valores[0])} a ${formatearPeso(valores[valores.length - 1])} ${unidad}`}>
        <polyline
          points={puntos.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none" stroke="var(--color-primary-fixed)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
        />
        {puntos.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r="3" fill="var(--color-primary-fixed)" />
        ))}
      </svg>
    </div>
  )
}

function DetalleEjercicio({ resumen, onBorrar }: { resumen: ResumenEjercicio; onBorrar: (m: MarcaRm) => void }) {
  const { actual, historial } = resumen
  const [pctTexto, setPctTexto] = useState('70')
  const tabla = useMemo(() => tablaPorcentajes(actual.valor, actual.unidad), [actual.valor, actual.unidad])
  const otra: UnidadRm = actual.unidad === 'lb' ? 'kg' : 'lb'

  const pct = Number(pctTexto.replace(',', '.'))
  const pctValido = Number.isFinite(pct) && pct > 0 && pct <= 200
  const cargaRapida = pctValido ? cargaPorcentaje(actual.valor, pct) : null
  const cargaRapidaOtra = pctValido ? cargaPorcentaje(convertir(actual.valor, actual.unidad, otra), pct) : null

  return (
    <div className="mt-5 pt-5 border-t border-white/10 space-y-6">
      {/* ── Cálculo rápido ── */}
      <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4">
        <p className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 mb-3">Cálculo rápido</p>
        <div className="flex items-end gap-3 flex-wrap">
          <div className="w-28">
            <Input
              label="Porcentaje" type="text" inputMode="decimal" value={pctTexto}
              onChange={(e) => setPctTexto(e.target.value)} endAdornment={<span className="text-xs text-white/40">%</span>}
            />
          </div>
          <p className="font-display text-2xl font-black text-[var(--color-primary-fixed)] pb-2.5">
            {cargaRapida !== null ? `${formatearPeso(cargaRapida)} ${actual.unidad}` : '—'}
          </p>
          {cargaRapidaOtra !== null && (
            <p className="text-sm text-[var(--color-on-surface-variant)]/60 pb-3">
              ≈ {formatearPeso(cargaRapidaOtra)} {otra}
            </p>
          )}
        </div>
      </div>

      {/* ── Tabla de porcentajes ── */}
      <div>
        <p className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 mb-2">Porcentajes de carga</p>
        <div className="rounded-2xl border border-white/10 overflow-hidden">
          <table className="w-full text-left">
            <thead className="bg-white/5">
              <tr>
                {['%', actual.unidad.toUpperCase(), otra.toUpperCase()].map((h) => (
                  <th key={h} className="px-4 py-2.5 label-caps text-[9px] text-[var(--color-on-surface-variant)]/50">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {tabla.map((f) => (
                <tr key={f.porcentaje} className={f.porcentaje === 100 ? 'bg-[rgba(230,255,0,0.06)]' : ''}>
                  <td className="px-4 py-2 text-sm font-black text-white">{f.porcentaje}%</td>
                  <td className="px-4 py-2 text-sm text-white">{formatearPeso(f.enUnidad)}</td>
                  <td className="px-4 py-2 text-sm text-[var(--color-on-surface-variant)]/60">{formatearPeso(f.enOtra)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Evolucion historial={historial} unidad={actual.unidad} />

      {/* ── Historial ── */}
      <div>
        <p className="label-caps text-[9px] text-[var(--color-on-surface-variant)]/50 mb-2">Historial</p>
        <ul className="divide-y divide-white/5 rounded-2xl border border-white/10">
          {[...historial].reverse().map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="text-sm font-black text-white">{formatearPeso(m.valor)} {m.unidad}</span>
              <span className="text-xs text-[var(--color-on-surface-variant)]/50 flex-1">{fechaCorta(m.fecha)}</span>
              <button
                type="button" onClick={() => onBorrar(m)}
                aria-label={`Eliminar marca de ${formatearPeso(m.valor)} ${m.unidad}`}
                className="w-9 h-9 flex items-center justify-center rounded-lg text-white/30 hover:text-[var(--color-danger-crimson)] hover:bg-white/5 transition-colors duration-200"
              >
                <span className="material-symbols-outlined text-[18px]">delete</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export function RmsPanel({ alumnoId, registradoPor }: { alumnoId: string; registradoPor: string }) {
  const [marcas, setMarcas] = useState<MarcaRm[]>([])
  const [cargando, setCargando] = useState(true)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)

  const [seleccion, setSeleccion] = useState<string>(EJERCICIOS_RM[0])
  const [propio, setPropio] = useState('')
  const [valorTexto, setValorTexto] = useState('')
  const [unidad, setUnidad] = useState<UnidadRm>('lb')
  const [fecha, setFecha] = useState(hoyISO)
  const [guardando, setGuardando] = useState(false)
  const [errorForm, setErrorForm] = useState<string | null>(null)
  const [abierto, setAbierto] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    setCargando(true)
    getRmsAlumno(alumnoId)
      .then((lista) => { if (vivo) setMarcas(lista) })
      .catch((e) => { console.error(e); if (vivo) setErrorCarga('No se pudieron cargar los RMs.') })
      .finally(() => { if (vivo) setCargando(false) })
    return () => { vivo = false }
  }, [alumnoId])

  const resumenes = useMemo(() => resumirPorEjercicio(marcas), [marcas])
  async function guardar(e: React.FormEvent) {
    e.preventDefault()
    setErrorForm(null)
    const ejercicio = (seleccion === OTRO ? propio : seleccion).trim()
    const valor = Number(valorTexto.replace(',', '.'))
    if (!ejercicio) return setErrorForm('Escribe el nombre del ejercicio.')
    if (ejercicio.length > 60) return setErrorForm('El nombre del ejercicio es muy largo (máximo 60).')
    if (!Number.isFinite(valor) || valor <= 0) return setErrorForm('Ingresa un peso mayor a 0.')
    if (valor > 2000) return setErrorForm('Ese peso no parece correcto.')
    if (!fecha) return setErrorForm('Elige la fecha de la marca.')

    setGuardando(true)
    try {
      const nueva = await crearRm({ alumnoId, ejercicio, valor, unidad, fecha: isoAMs(fecha), registradoPor })
      setMarcas((prev) => [nueva, ...prev])
      setAbierto(ejercicio.toLowerCase())
      setValorTexto('')
      setPropio('')
    } catch (err) {
      console.error(err)
      setErrorForm('No se pudo guardar la marca. Intenta de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  async function borrar(m: MarcaRm) {
    if (!window.confirm(`¿Eliminar la marca de ${formatearPeso(m.valor)} ${m.unidad} en ${m.ejercicio}?`)) return
    try {
      await eliminarRm(m.id)
      setMarcas((prev) => prev.filter((x) => x.id !== m.id))
    } catch (err) {
      console.error(err)
      setErrorForm('No se pudo eliminar la marca.')
    }
  }

  return (
    <div className="space-y-8">
      {/* ── Registrar marca ── */}
      <Card>
        <form onSubmit={guardar} className="space-y-4">
          <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight">Registrar RM</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <label htmlFor="rm-ejercicio" className="label-caps text-[10px] text-[var(--color-on-surface-variant)]">Ejercicio</label>
              <select
                id="rm-ejercicio" value={seleccion} onChange={(e) => setSeleccion(e.target.value)}
                className="bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-[rgba(230,255,0,0.5)] focus:outline-none"
              >
                {EJERCICIOS_RM.map((x) => <option key={x} value={x} className="bg-[#0a0a0a]">{x}</option>)}
                <option value={OTRO} className="bg-[#0a0a0a]">Otro…</option>
              </select>
            </div>
            {seleccion === OTRO && (
              <Input label="Nombre del ejercicio" value={propio} maxLength={60} onChange={(e) => setPropio(e.target.value)} />
            )}
            <Input
              label="Peso" type="text" inputMode="decimal" placeholder="100" value={valorTexto}
              onChange={(e) => setValorTexto(e.target.value)}
            />
            <div className="flex flex-col gap-2">
              <span className="label-caps text-[10px] text-[var(--color-on-surface-variant)]">Unidad</span>
              <div className="flex gap-1 bg-white/5 border border-white/10 rounded-xl p-1 w-fit" role="group" aria-label="Unidad">
                {(['lb', 'kg'] as const).map((u) => (
                  <button
                    key={u} type="button" onClick={() => setUnidad(u)} aria-pressed={unidad === u}
                    className={`px-5 py-2 text-xs font-black rounded-lg uppercase tracking-widest transition-colors duration-200 ${
                      unidad === u ? 'bg-[var(--color-primary-fixed)] text-black' : 'text-white/40 hover:text-white'
                    }`}
                  >{u}</button>
                ))}
              </div>
            </div>
            <Input label="Fecha" type="date" value={fecha} max={hoyISO()} onChange={(e) => setFecha(e.target.value)} />
          </div>
          {errorForm && (
            <p role="alert" className="text-[11px] text-[var(--color-danger-crimson)] bg-[rgba(239,68,68,0.1)] border border-[rgba(239,68,68,0.2)] rounded-xl px-4 py-2.5">
              {errorForm}
            </p>
          )}
          <Button type="submit" loading={guardando}>Guardar marca</Button>
        </form>
      </Card>

      {/* ── Marcas vigentes ── */}
      {cargando ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : errorCarga ? (
        <Card><p className="text-sm text-[var(--color-danger-crimson)] text-center py-6">{errorCarga}</p></Card>
      ) : resumenes.length === 0 ? (
        <Card>
          <p className="text-sm text-[var(--color-on-surface-variant)]/60 text-center py-8">
            Aún no hay RMs registrados. Agrega el primero arriba y verás tu tabla de porcentajes.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {resumenes.map((r, i) => {
            const clave = r.ejercicio.toLowerCase()
            const esAbierto = abierto === clave
            const anterior = r.historial.length > 1 ? r.historial[r.historial.length - 2] : null
            const delta = anterior ? r.actual.valor - convertir(anterior.valor, anterior.unidad, r.actual.unidad) : null
            return (
              <motion.div
                key={clave}
                initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: Math.min(i, 6) * 0.04, ease: EASE }}
              >
                <Card>
                  <button
                    type="button" onClick={() => setAbierto(esAbierto ? null : clave)} aria-expanded={esAbierto}
                    className="w-full flex items-center gap-4 text-left"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="font-display font-black text-white uppercase tracking-tight truncate">{r.ejercicio}</p>
                      <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/50 mt-0.5">
                        {fechaCorta(r.actual.fecha)}
                        {delta !== null && delta !== 0 && (
                          <span className={delta > 0 ? ' text-[var(--color-success-emerald)]' : ' text-[var(--color-danger-crimson)]'}>
                            {' · '}{delta > 0 ? '+' : ''}{formatearPeso(Math.round(delta * 10) / 10)} {r.actual.unidad}
                          </span>
                        )}
                      </p>
                    </div>
                    <span className="font-display text-2xl font-black text-[var(--color-primary-fixed)] shrink-0">
                      {formatearPeso(r.actual.valor)} <span className="text-sm">{r.actual.unidad}</span>
                    </span>
                    <span className={`material-symbols-outlined text-white/40 transition-transform duration-200 ${esAbierto ? 'rotate-180' : ''}`}>
                      expand_more
                    </span>
                  </button>
                  {esAbierto && <DetalleEjercicio resumen={r} onBorrar={borrar} />}
                </Card>
              </motion.div>
            )
          })}
        </div>
      )}
    </div>
  )
}
