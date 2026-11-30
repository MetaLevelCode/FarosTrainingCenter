// ============================================================
// FAROS — RMs y porcentajes de carga
// Lógica pura (sin Firebase) para que se pueda probar aislada.
// ============================================================

import type { MarcaRm, UnidadRm } from './types'

export const LB_POR_KG = 2.20462262185

/** Ejercicios sugeridos; el alumno también puede escribir uno propio. */
export const EJERCICIOS_RM = [
  'Snatch', 'Clean', 'Clean & Jerk', 'Front Squat', 'Back Squat',
  'Overhead Squat', 'Deadlift', 'Bench Press', 'Shoulder Press',
  'Push Press', 'Thruster', 'Power Clean', 'Power Snatch',
] as const

/** Porcentajes de la tabla: 50 % a 120 %, de 5 en 5. */
export const PORCENTAJES_TABLA: number[] = Array.from({ length: 15 }, (_, i) => 50 + i * 5)

export function convertir(valor: number, de: UnidadRm, a: UnidadRm): number {
  if (de === a) return valor
  return de === 'lb' ? valor / LB_POR_KG : valor * LB_POR_KG
}

/** Peso a cargar para un porcentaje del RM, redondeado a 0,5 (los discos no dan más). */
export function cargaPorcentaje(rm: number, porcentaje: number): number {
  return Math.round((rm * porcentaje / 100) * 2) / 2
}

export function formatearPeso(valor: number): string {
  return Number.isInteger(valor) ? String(valor) : valor.toFixed(1).replace('.', ',')
}

export interface FilaPorcentaje {
  porcentaje: number
  enUnidad: number   // en la unidad del RM
  enOtra: number     // en la otra unidad
}

export function tablaPorcentajes(rm: number, unidad: UnidadRm): FilaPorcentaje[] {
  const otra: UnidadRm = unidad === 'lb' ? 'kg' : 'lb'
  return PORCENTAJES_TABLA.map((porcentaje) => {
    const enUnidad = cargaPorcentaje(rm, porcentaje)
    return { porcentaje, enUnidad, enOtra: cargaPorcentaje(convertir(rm, unidad, otra), porcentaje) }
  })
}

export interface ResumenEjercicio {
  ejercicio: string
  actual: MarcaRm
  historial: MarcaRm[]   // de la más vieja a la más nueva
}

/** Agrupa por ejercicio (sin distinguir mayúsculas) y toma la marca más reciente por fecha. */
export function resumirPorEjercicio(marcas: MarcaRm[]): ResumenEjercicio[] {
  const grupos = new Map<string, MarcaRm[]>()
  for (const m of marcas) {
    const clave = m.ejercicio.trim().toLowerCase()
    grupos.set(clave, [...(grupos.get(clave) ?? []), m])
  }
  return [...grupos.values()]
    .map((lista) => {
      const historial = [...lista].sort((a, b) => a.fecha - b.fecha || a.creadoEn - b.creadoEn)
      const actual = historial[historial.length - 1]
      return { ejercicio: historial[0].ejercicio, actual, historial }
    })
    .sort((a, b) => a.ejercicio.localeCompare(b.ejercicio, 'es'))
}
