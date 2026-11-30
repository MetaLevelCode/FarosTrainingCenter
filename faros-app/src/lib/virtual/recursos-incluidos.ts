// ============================================================
// FAROS — Zona Virtual · Recursos incluidos en la app
// Animaciones nativas que viajan con el código (no viven en Firestore):
// la biblioteca nunca arranca vacía y funciona sin conexión. Los
// recursos que suben admin/profesor (enlaces externos y más) se suman
// a estos desde virtual_recursos. Cada `animacionId` tiene su componente
// en components/virtual/animaciones.
// ============================================================

import type { CategoriaRecurso, NivelRecurso, RecursoVirtual } from './tipos'

export const CATEGORIAS_RECURSO: { id: CategoriaRecurso; label: string }[] = [
  { id: 'libre',       label: 'Libre' },
  { id: 'espalda',     label: 'Espalda' },
  { id: 'pecho',       label: 'Pecho' },
  { id: 'mariposa',    label: 'Mariposa' },
  { id: 'combinado',   label: 'Combinado' },
  { id: 'tecnica',     label: 'Técnica' },
  { id: 'respiracion', label: 'Respiración' },
  { id: 'fuerza',      label: 'Fuerza' },
  { id: 'movilidad',   label: 'Movilidad' },
]

export const NIVELES_RECURSO: { id: NivelRecurso; label: string }[] = [
  { id: 'basico',     label: 'Básico' },
  { id: 'intermedio', label: 'Intermedio' },
  { id: 'avanzado',   label: 'Avanzado' },
]

export const etiquetaCategoria = (id: CategoriaRecurso) => CATEGORIAS_RECURSO.find((c) => c.id === id)?.label ?? id
export const etiquetaNivel = (id: NivelRecurso) => NIVELES_RECURSO.find((n) => n.id === id)?.label ?? id

const incluido = (r: Omit<RecursoVirtual, 'url' | 'creadoPor' | 'creadoEn' | 'actualizadoEn' | 'incluido' | 'tipo'>): RecursoVirtual => ({
  ...r,
  tipo: 'animacion',
  url: null,
  creadoPor: null,
  creadoEn: 0,
  actualizadoEn: 0,
  incluido: true,
})

export const RECURSOS_INCLUIDOS: RecursoVirtual[] = [
  incluido({
    id: 'incluido-brazada-crol',
    titulo: 'Ciclo de brazada de crol',
    descripcion: 'Las cinco fases de la brazada en cámara lenta: entrada, agarre, tirón, empuje y recobro. Sigue la trayectoria de la mano.',
    categoria: 'libre',
    nivel: 'basico',
    animacionId: 'brazada-crol',
  }),
  incluido({
    id: 'incluido-patada-aleteo',
    titulo: 'Patada de aleteo',
    descripcion: 'Patada alterna que nace en la cadera, con piernas largas, tobillos sueltos y amplitud corta.',
    categoria: 'tecnica',
    nivel: 'basico',
    animacionId: 'patada-aleteo',
  }),
  incluido({
    id: 'incluido-respiracion-bilateral',
    titulo: 'Respiración bilateral cada 3 brazadas',
    descripcion: 'Respira alternando lados cada tres brazadas para equilibrar la técnica y mantener la línea del cuerpo.',
    categoria: 'respiracion',
    nivel: 'intermedio',
    animacionId: 'respiracion-bilateral',
  }),
]
