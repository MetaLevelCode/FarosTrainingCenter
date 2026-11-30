// ============================================================
// FAROS — Zona Virtual · Catálogo de pruebas
// Pruebas estándar en las que un alumno puede registrar marcas. La clave
// de una prueba es `${estilo}-${distancia}` (ej. 'libre-50') y es lo que
// se guarda en virtual_tiempos.prueba. firestore.rules valida contra esta
// MISMA lista (función pruebaVirtualValida): si se agrega o quita una
// prueba aquí hay que reflejarlo allá.
// ============================================================

export type Estilo = 'libre' | 'libre_larga' | 'espalda' | 'pecho' | 'mariposa' | 'combinado'

export interface EstiloInfo {
  id: Estilo
  nombre: string        // título completo
  corto: string         // chips, leyendas y nombre de la prueba
  distancias: number[]  // metros
}

export const ESTILOS: EstiloInfo[] = [
  { id: 'libre',       nombre: 'Estilo libre',            corto: 'Libre',       distancias: [50, 100, 200, 400, 800, 1500] },
  { id: 'libre_larga', nombre: 'Libre · larga duración',  corto: 'Libre larga', distancias: [2000, 3000, 5000] },
  { id: 'espalda',     nombre: 'Espalda',                 corto: 'Espalda',     distancias: [50, 100, 200] },
  { id: 'pecho',       nombre: 'Pecho',                   corto: 'Pecho',       distancias: [50, 100, 200] },
  { id: 'mariposa',    nombre: 'Mariposa',                corto: 'Mariposa',    distancias: [50, 100, 200] },
  { id: 'combinado',   nombre: 'Combinado',               corto: 'Combinado',   distancias: [200, 400] },
]

export interface Prueba {
  clave: string
  estilo: Estilo
  distancia: number
  nombre: string   // 'Libre 50 m'
}

export const claveDePrueba = (estilo: Estilo, distancia: number) => `${estilo}-${distancia}`

export const PRUEBAS: Prueba[] = ESTILOS.flatMap((e) =>
  e.distancias.map((distancia) => ({
    clave: claveDePrueba(e.id, distancia),
    estilo: e.id,
    distancia,
    nombre: `${e.corto} ${distancia} m`,
  })),
)

const POR_CLAVE = new Map(PRUEBAS.map((p) => [p.clave, p]))
const ESTILO_POR_ID = new Map(ESTILOS.map((e) => [e.id, e]))

export const getPrueba = (clave: string): Prueba | undefined => POR_CLAVE.get(clave)
export const esPruebaValida = (clave: string) => POR_CLAVE.has(clave)
export const getEstilo = (id: Estilo): EstiloInfo => ESTILO_POR_ID.get(id)!
export const pruebasDeEstilo = (estilo: Estilo): Prueba[] => PRUEBAS.filter((p) => p.estilo === estilo)

/**
 * Rango verosímil (centésimas) para atrapar errores de tipeo al registrar
 * una marca: por debajo del mínimo sería más rápido que un récord mundial
 * (~2.4 m/s en 50 m), por encima del máximo es más lento que ~0.12 m/s.
 * No es una validación deportiva — las marcas son autodeclaradas.
 */
export function rangoPlausibleCs(distancia: number): { min: number; max: number } {
  return {
    min: Math.round((distancia / 2.6) * 100),
    max: Math.round((distancia / 0.12) * 100),
  }
}
