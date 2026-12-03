// ============================================================
// FAROS — Zona Virtual · Marcas, ranking y evolución
// Lógica pura (sin Firebase ni React): parseo y formato de tiempos,
// mejores marcas, ranking por prueba y mejora acumulada por estilo.
// Los tiempos se guardan en centésimas de segundo (entero) para no
// arrastrar errores de punto flotante al comparar marcas.
// ============================================================

import { ESTILOS, PRUEBAS, getPrueba, type Estilo } from './pruebas'
import { aIso, MESES_CORTOS, type MesRef, sumarMeses, mesDe } from './fechas'
import type { TiempoVirtual } from './tipos'

// ── Formato ─────────────────────────────────────────────────

/**
 * "32.45" · "32,45" · "1:05.32" · "1:02:10.5" → centésimas.
 * null si no es un tiempo válido: segundos/minutos fuera de rango, más de
 * dos decimales, o segundos ≥ 60 sin minutos (se pide "1:15.20", no "75.20",
 * para no adivinar lo que quiso decir quien escribe).
 */
export function parseTiempo(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.')
  if (!limpio) return null
  const partes = limpio.split(':')
  if (partes.length > 3) return null

  const ultimo = partes[partes.length - 1]
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(ultimo)) return null
  if (partes.slice(0, -1).some((p) => !/^\d{1,2}$/.test(p))) return null

  const segundos = parseFloat(ultimo)
  if (segundos >= 60) return null

  const [horas, minutos] = partes.length === 3
    ? [Number(partes[0]), Number(partes[1])]
    : [0, partes.length === 2 ? Number(partes[0]) : 0]
  // Con horas, los minutos van de 0 a 59; sin horas se aceptan hasta 99
  // ("99:00.00") y el rango por prueba decide si es demasiado lento.
  if (partes.length === 3 && minutos >= 60) return null

  const cs = Math.round(segundos * 100) + (minutos * 60 + horas * 3600) * 100
  return cs > 0 ? cs : null
}

const dos = (n: number) => String(n).padStart(2, '0')

/** 3245 → "32.45" · 6532 → "1:05.32" · 372010 → "1:02:00.10" */
export function formatTiempo(cs: number): string {
  const total = Math.max(0, Math.round(cs))
  const centesimas = total % 100
  const segundosTotales = Math.floor(total / 100)
  const s = segundosTotales % 60
  const m = Math.floor(segundosTotales / 60) % 60
  const h = Math.floor(segundosTotales / 3600)
  if (h > 0) return `${h}:${dos(m)}:${dos(s)}.${dos(centesimas)}`
  if (m > 0) return `${m}:${dos(s)}.${dos(centesimas)}`
  return `${s}.${dos(centesimas)}`
}

/** Diferencia con signo para mostrar mejoras: -85 → "−0.85 s". */
export function formatDelta(deltaCs: number): string {
  const signo = deltaCs < 0 ? '−' : deltaCs > 0 ? '+' : ''
  const abs = Math.abs(deltaCs)
  const texto = abs >= 6000 ? formatTiempo(abs) : `${Math.floor(abs / 100)}.${dos(abs % 100)} s`
  return `${signo}${texto}`
}

/** "Carlos Andrés" + "Méndez Ruiz" → "Carlos M." — lo único del nombre que ve el ranking. */
export function abreviarNombre(nombres: string, apellidos: string): string {
  const primerNombre = nombres.trim().split(/\s+/)[0] ?? ''
  const inicial = apellidos.trim().charAt(0).toUpperCase()
  return [primerNombre, inicial ? `${inicial}.` : ''].filter(Boolean).join(' ') || 'Atleta'
}

// ── Mejores marcas ──────────────────────────────────────────

const esMejor = (a: TiempoVirtual, que: TiempoVirtual) =>
  a.tiempoCs < que.tiempoCs || (a.tiempoCs === que.tiempoCs && a.fecha < que.fecha)

/** Mejor marca (la más rápida) del alumno en cada prueba. */
export function mejoresMarcas(tiempos: TiempoVirtual[]): Map<string, TiempoVirtual> {
  const mejores = new Map<string, TiempoVirtual>()
  for (const t of tiempos) {
    const actual = mejores.get(t.prueba)
    if (!actual || esMejor(t, actual)) mejores.set(t.prueba, t)
  }
  return mejores
}

/** Cuánto mejoró la última marca respecto a la anterior en la misma prueba (negativo = más rápido). */
export function mejoraReciente(tiempos: TiempoVirtual[], prueba: string): number | null {
  const lista = tiempos
    .filter((t) => t.prueba === prueba)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.creadoEn - b.creadoEn)
  if (lista.length < 2) return null
  return lista[lista.length - 1].tiempoCs - lista[lista.length - 2].tiempoCs
}

// ── Ranking ─────────────────────────────────────────────────

export interface EntradaRanking {
  pos: number
  alumnoId: string
  nombre: string
  tiempoCs: number
  fecha: string
  marcaId: string
}

/**
 * Ranking de una prueba: la mejor marca PÚBLICA de cada alumno, de más
 * rápida a más lenta. Empate exacto → gana quien la logró primero, y si
 * también coincide la fecha, quien la registró antes: cada posición es única.
 */
export function rankingPrueba(tiempos: TiempoVirtual[], prueba: string): EntradaRanking[] {
  const mejorPorAlumno = new Map<string, TiempoVirtual>()
  for (const t of tiempos) {
    if (t.prueba !== prueba || !t.publico) continue
    const actual = mejorPorAlumno.get(t.alumnoId)
    if (!actual || esMejor(t, actual)) mejorPorAlumno.set(t.alumnoId, t)
  }
  return [...mejorPorAlumno.values()]
    .sort((a, b) => a.tiempoCs - b.tiempoCs || a.fecha.localeCompare(b.fecha) || a.creadoEn - b.creadoEn)
    .map((t, i) => ({
      pos: i + 1,
      alumnoId: t.alumnoId,
      nombre: t.nombreAlumno,
      tiempoCs: t.tiempoCs,
      fecha: t.fecha,
      marcaId: t.id,
    }))
}

// ── Evolución por estilo ────────────────────────────────────

export interface SerieEvolucion {
  estilo: Estilo
  nombre: string
  /** % de mejora acumulada al cierre de cada mes de `meses`; null = aún sin marcas en ese estilo. */
  valores: (number | null)[]
}

export interface Evolucion {
  meses: MesRef[]
  etiquetas: string[]   // "Oct", "Nov"… alineadas con `meses`
  series: SerieEvolucion[]
}

const MESES_VENTANA = 12

/**
 * Mejora acumulada por estilo, mes a mes. Para cada prueba se toma como
 * base la PRIMERA marca registrada y se mide cuánto bajó la mejor marca
 * conseguida hasta fin de ese mes (% sobre la base). Un estilo con varias
 * distancias promedia sus pruebas. Cada serie solo sube o se mantiene: es
 * la mejor marca acumulada, no la del mes, así un mal día no la hunde.
 */
export function evolucionPorEstilo(tiempos: TiempoVirtual[], hoy: string): Evolucion {
  const mesHoy = mesDe(hoy)
  const todas = tiempos.filter((t) => getPrueba(t.prueba))
  if (todas.length === 0) return { meses: [], etiquetas: [], series: [] }

  const primerMes = mesDe(todas.reduce((min, t) => (t.fecha < min ? t.fecha : min), todas[0].fecha))
  const piso = sumarMeses(mesHoy, -(MESES_VENTANA - 1))
  let inicio = primerMes.anio * 12 + primerMes.mes > piso.anio * 12 + piso.mes ? primerMes : piso
  // Con un solo mes no hay línea que dibujar: se muestra también el anterior.
  if (inicio.anio === mesHoy.anio && inicio.mes === mesHoy.mes) inicio = sumarMeses(mesHoy, -1)

  const meses: MesRef[] = []
  for (let m = inicio; m.anio * 12 + m.mes <= mesHoy.anio * 12 + mesHoy.mes; m = sumarMeses(m, 1)) meses.push(m)
  // 'yyyy-MM-31' no siempre existe, pero como string es ≥ cualquier día de ese mes: sirve de corte.
  const finDeMes = meses.map((m) => aIso(m.anio, m.mes, 31))

  const porPrueba = new Map<string, TiempoVirtual[]>()
  for (const t of todas) {
    const lista = porPrueba.get(t.prueba)
    if (lista) lista.push(t)
    else porPrueba.set(t.prueba, [t])
  }
  for (const lista of porPrueba.values()) lista.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.creadoEn - b.creadoEn)

  const series: SerieEvolucion[] = []
  for (const estilo of ESTILOS) {
    const pruebasDelEstilo = PRUEBAS.filter((p) => p.estilo === estilo.id && porPrueba.has(p.clave))
    if (pruebasDelEstilo.length === 0) continue

    const valores = finDeMes.map((corte) => {
      const mejoras: number[] = []
      for (const p of pruebasDelEstilo) {
        const lista = porPrueba.get(p.clave)!
        const base = lista[0].tiempoCs
        const hasta = lista.filter((t) => t.fecha <= corte)
        if (hasta.length === 0) continue
        const mejor = Math.min(...hasta.map((t) => t.tiempoCs))
        mejoras.push(((base - mejor) / base) * 100)
      }
      if (mejoras.length === 0) return null
      return Math.round((mejoras.reduce((a, b) => a + b, 0) / mejoras.length) * 10) / 10
    })
    series.push({ estilo: estilo.id, nombre: estilo.corto, valores })
  }

  return { meses, etiquetas: meses.map((m) => MESES_CORTOS[m.mes - 1]), series }
}
