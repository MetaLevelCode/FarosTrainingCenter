// ============================================================
// FAROS — Zona Virtual · Fechas y calendario
// Todo el módulo trabaja con días calendario 'yyyy-MM-dd' en hora de
// Colombia (UTC-5 fijo, ver lib/recurrencia.ts) en vez de timestamps:
// un entrenamiento "del 12" es el 12 para todos sin que la zona horaria
// del navegador lo corra de día, y las consultas por rango de Firestore
// son una simple comparación de strings.
// ============================================================

import { fechaIsoColombia } from '@/lib/recurrencia'

/** mes: 1-12 */
export interface MesRef { anio: number; mes: number }

export const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]
export const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
/** Semana que empieza el lunes, como el resto de la app. */
export const DIAS_SEMANA_CORTOS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const DIAS_SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']

const pad = (n: number) => String(n).padStart(2, '0')

export const hoyIso = () => fechaIsoColombia(Date.now())

export const aIso = (anio: number, mes: number, dia: number) => `${anio}-${pad(mes)}-${pad(dia)}`

export function desdeIso(iso: string): { anio: number; mes: number; dia: number } {
  const [anio, mes, dia] = iso.split('-').map(Number)
  return { anio, mes, dia }
}

/** yyyy-MM-dd bien formado y que existe en el calendario (no "2026-02-31"). */
export function esIsoValido(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false
  const { anio, mes, dia } = desdeIso(iso)
  const d = new Date(Date.UTC(anio, mes - 1, dia))
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia
}

export function sumarDias(iso: string, n: number): string {
  const { anio, mes, dia } = desdeIso(iso)
  const d = new Date(Date.UTC(anio, mes - 1, dia + n))
  return aIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

/** Días de diferencia b − a (negativo si b es anterior). */
export function diferenciaDias(a: string, b: string): number {
  const A = desdeIso(a), B = desdeIso(b)
  return Math.round((Date.UTC(B.anio, B.mes - 1, B.dia) - Date.UTC(A.anio, A.mes - 1, A.dia)) / 86_400_000)
}

/** 0 = lunes … 6 = domingo. */
export function diaSemanaLunes(iso: string): number {
  const { anio, mes, dia } = desdeIso(iso)
  return (new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay() + 6) % 7
}

export const mesDe = (iso: string): MesRef => {
  const { anio, mes } = desdeIso(iso)
  return { anio, mes }
}

export const claveMes = (iso: string) => iso.slice(0, 7)

export function diasEnMes({ anio, mes }: MesRef): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate()
}

export function sumarMeses({ anio, mes }: MesRef, n: number): MesRef {
  const total = anio * 12 + (mes - 1) + n
  return { anio: Math.floor(total / 12), mes: (total % 12) + 1 }
}

/** `cantidad` meses consecutivos a partir de `inicio`. */
export const ventanaMeses = (inicio: MesRef, cantidad: number): MesRef[] =>
  Array.from({ length: cantidad }, (_, i) => sumarMeses(inicio, i))

/** Primer y último día (inclusive) cubiertos por una lista de meses consecutivos. */
export function rangoDeMeses(meses: MesRef[]): { desde: string; hasta: string } {
  const primero = meses[0]
  const ultimo = meses[meses.length - 1]
  return { desde: aIso(primero.anio, primero.mes, 1), hasta: aIso(ultimo.anio, ultimo.mes, diasEnMes(ultimo)) }
}

export const nombreMes = (m: MesRef) => `${MESES[m.mes - 1]} ${m.anio}`

/** "lunes 12 de octubre" — sin año, para listas y paneles de detalle. */
export function etiquetaDia(iso: string): string {
  const { anio, mes, dia } = desdeIso(iso)
  const dow = (new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay() + 6) % 7
  return `${DIAS_SEMANA[dow]} ${dia} de ${MESES[mes - 1].toLowerCase()}`
}

export interface CeldaMes {
  iso: string | null   // null = hueco antes del día 1 o después del último
  dia: number | null
}

/** Cuadrícula del mes en filas de 7 (lunes primero), con huecos nulos al inicio y al final. */
export function semanasDelMes(m: MesRef): CeldaMes[][] {
  const total = diasEnMes(m)
  const hueco = diaSemanaLunes(aIso(m.anio, m.mes, 1))
  const celdas: CeldaMes[] = [
    ...Array.from({ length: hueco }, () => ({ iso: null, dia: null })),
    ...Array.from({ length: total }, (_, i) => ({ iso: aIso(m.anio, m.mes, i + 1), dia: i + 1 })),
  ]
  while (celdas.length % 7 !== 0) celdas.push({ iso: null, dia: null })
  const semanas: CeldaMes[][] = []
  for (let i = 0; i < celdas.length; i += 7) semanas.push(celdas.slice(i, i + 7))
  return semanas
}
