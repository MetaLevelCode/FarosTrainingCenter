// ============================================================
// FAROS TRAINING - Biblioteca de Ejercicios
// Portado del motor de ejercicios de Khor
// ============================================================

import rawExercises from '@/data/exercises_data.json'

export interface Ejercicio {
  id: string
  name: string
  bodyPart: string
  equipment: string
  target: string
  secondaryMuscles: string[]
  instructions: string[]
  description?: string
  difficulty?: string
  category?: string
}

export const LISTA_EJERCICIOS: Ejercicio[] = rawExercises as Ejercicio[]

/**
 * Busca ejercicios por nombre (búsqueda insensible a mayúsculas/minúsculas).
 */
export function buscarEjercicios(query: string, limite = 30): Ejercicio[] {
  const q = query.trim().toLowerCase()
  if (!q) return LISTA_EJERCICIOS.slice(0, limite)

  return LISTA_EJERCICIOS.filter((e) =>
    e.name.toLowerCase().includes(q) ||
    e.target.toLowerCase().includes(q) ||
    e.bodyPart.toLowerCase().includes(q)
  ).slice(0, limite)
}

/**
 * Obtiene un ejercicio por su ID único (ej. "0001").
 */
export function obtenerEjercicioPorId(id: string): Ejercicio | undefined {
  const cleanId = id.trim()
  return LISTA_EJERCICIOS.find((e) => e.id === cleanId)
}

/**
 * Filtros combinados por parte del cuerpo, equipamiento y dificultad.
 */
export function filtrarEjercicios(opciones: {
  bodyPart?: string
  equipment?: string
  target?: string
  difficulty?: string
  query?: string
  limite?: number
}): Ejercicio[] {
  const { bodyPart, equipment, target, difficulty, query, limite = 50 } = opciones
  const q = query?.trim().toLowerCase()

  return LISTA_EJERCICIOS.filter((e) => {
    if (bodyPart && e.bodyPart.toLowerCase() !== bodyPart.toLowerCase()) return false
    if (equipment && e.equipment.toLowerCase() !== equipment.toLowerCase()) return false
    if (target && e.target.toLowerCase() !== target.toLowerCase()) return false
    if (difficulty && e.difficulty?.toLowerCase() !== difficulty.toLowerCase()) return false
    if (q && !e.name.toLowerCase().includes(q)) return false
    return true
  }).slice(0, limite)
}

/**
 * Lista única de partes del cuerpo disponibles en el catálogo.
 */
export function obtenerPartesDelCuerpo(): string[] {
  const parts = new Set<string>()
  for (const e of LISTA_EJERCICIOS) {
    if (e.bodyPart) parts.add(e.bodyPart)
  }
  return Array.from(parts).sort()
}

/**
 * Lista única de equipamiento requerido.
 */
export function obtenerEquipamientos(): string[] {
  const equips = new Set<string>()
  for (const e of LISTA_EJERCICIOS) {
    if (e.equipment) equips.add(e.equipment)
  }
  return Array.from(equips).sort()
}
