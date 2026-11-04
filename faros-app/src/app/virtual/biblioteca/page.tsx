'use client'

// ============================================================
// FAROS — Zona Virtual · Biblioteca de recursos (libro de ejercicios)
// Material de apoyo para los entrenamientos: animaciones nativas
// incluidas en la app y enlaces externos (video embebido de YouTube/
// Vimeo, o cualquier URL en otra pestaña). Los alumnos la consultan;
// admin y profesores además crean, editan y borran enlaces.
// ============================================================

import { useMemo, useState } from 'react'
import { Button, Card } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { VirtualPage } from '@/components/virtual/VirtualPage'
import { Chip, EncabezadoPagina, EstadoVacio, Icono, Reveal } from '@/components/virtual/ui'
import { Modal } from '@/components/virtual/Modal'
import { RecursoCard } from '@/components/virtual/biblioteca/RecursoCard'
import { FormularioRecurso } from '@/components/virtual/biblioteca/FormularioRecurso'
import { ANIMACIONES, ReproductorAnimacion } from '@/components/virtual/animaciones'
import { useRecursos } from '@/hooks/useVirtual'
import { CATEGORIAS_RECURSO, etiquetaCategoria, etiquetaNivel } from '@/lib/virtual/recursos-incluidos'
import { embedUrlFromVideoUrl } from '@/lib/video'
import { urlSegura } from '@/lib/virtual/enlaces'
import type { CategoriaRecurso, RecursoVirtual } from '@/lib/virtual/tipos'

type Visor = { recurso: RecursoVirtual; embed: string | null }

export default function BibliotecaPage() {
  return (
    <VirtualPage title="Biblioteca" staff>
      <Biblioteca />
    </VirtualPage>
  )
}

function Biblioteca() {
  const { user } = useAuth()
  const esStaff = user?.rol === 'profesor' || user?.rol === 'admin'
  const { recursos, cargando, error, guardar, eliminar } = useRecursos()

  const [categoria, setCategoria] = useState<CategoriaRecurso | 'todas'>('todas')
  const [busqueda, setBusqueda] = useState('')
  const [visor, setVisor] = useState<Visor | null>(null)
  const [editando, setEditando] = useState<RecursoVirtual | 'nuevo' | null>(null)

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return recursos.filter((r) =>
      (categoria === 'todas' || r.categoria === categoria)
      && (!q || r.titulo.toLowerCase().includes(q) || r.descripcion.toLowerCase().includes(q)),
    )
  }, [recursos, categoria, busqueda])

  // Solo se ofrecen categorías que tienen algo: un chip que lleva a una lista vacía es ruido.
  const categoriasConContenido = useMemo(
    () => CATEGORIAS_RECURSO.filter((c) => recursos.some((r) => r.categoria === c.id)),
    [recursos],
  )

  function abrir(r: RecursoVirtual) {
    if (r.tipo === 'animacion') return setVisor({ recurso: r, embed: null })
    const embed = embedUrlFromVideoUrl(r.url ?? '')
    if (embed) return setVisor({ recurso: r, embed })
    const segura = urlSegura(r.url)
    if (segura) window.open(segura, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="space-y-8">
      <Reveal>
        <EncabezadoPagina eyebrow="Libro de ejercicios" titulo="Biblioteca">
          {esStaff && (
            <Button onClick={() => setEditando('nuevo')}>
              <Icono nombre="add" className="text-[20px]" />Nuevo recurso
            </Button>
          )}
        </EncabezadoPagina>
      </Reveal>

      {/* Filtros: una sola fila, encima de lo que filtran */}
      <Reveal delay={0.05}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Categoría">
            <Chip activo={categoria === 'todas'} onClick={() => setCategoria('todas')}>Todos</Chip>
            {categoriasConContenido.map((c) => (
              <Chip key={c.id} activo={categoria === c.id} onClick={() => setCategoria(c.id)}>{c.label}</Chip>
            ))}
          </div>
          <label className="relative block lg:w-72">
            <span className="sr-only">Buscar en la biblioteca</span>
            <Icono nombre="search" className="absolute left-4 top-1/2 -translate-y-1/2 text-[20px] text-[var(--color-on-surface-variant)]/50" />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar…"
              className="w-full bg-white/[0.04] border border-white/20 rounded-full pl-11 pr-5 py-3 text-[14px] text-white placeholder:text-white/30 focus:border-[rgba(230,255,0,0.5)] focus:outline-none transition-colors"
            />
          </label>
        </div>
      </Reveal>

      {error && <p className="text-[13px] text-[var(--color-on-surface-variant)] flex items-start gap-2" role="status"><Icono nombre="info" className="text-[18px] shrink-0" />{error}</p>}

      {cargando ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 animate-pulse" aria-busy="true" aria-label="Cargando biblioteca">
          {[0, 1, 2].map((i) => <div key={i} className="h-[340px] rounded-2xl bg-white/[0.04]" />)}
        </div>
      ) : visibles.length === 0 ? (
        <Card><EstadoVacio icono="search_off" titulo="No encontramos recursos" texto="Prueba con otra categoría o con otra palabra." /></Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {visibles.map((r, i) => (
            <Reveal key={r.id} delay={Math.min(i, 8) * 0.04}>
              <RecursoCard
                recurso={r}
                puedeGestionar={esStaff}
                onAbrir={() => abrir(r)}
                onEditar={() => setEditando(r)}
                onEliminar={() => eliminar(r.id)}
              />
            </Reveal>
          ))}
        </div>
      )}

      {/* Visor: animación nativa o video embebido */}
      <Modal abierto={!!visor} titulo={visor?.recurso.titulo ?? ''} onCerrar={() => setVisor(null)}>
        {visor && (
          <div className="space-y-5">
            {visor.recurso.tipo === 'animacion' && visor.recurso.animacionId ? (
              <ReproductorAnimacion id={visor.recurso.animacionId} />
            ) : visor.embed ? (
              <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black border border-white/10">
                <iframe
                  src={visor.embed}
                  title={visor.recurso.titulo}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 text-[11px] text-[var(--color-on-surface-variant)]">
              <span>{etiquetaCategoria(visor.recurso.categoria)}</span>·<span>{etiquetaNivel(visor.recurso.nivel)}</span>
              {visor.recurso.tipo === 'animacion' && visor.recurso.animacionId && (<>·<span>{ANIMACIONES[visor.recurso.animacionId].nombre}</span></>)}
            </div>
            {visor.recurso.descripcion && (
              <p className="text-[14px] text-[var(--color-on-surface)] leading-relaxed">{visor.recurso.descripcion}</p>
            )}
            {visor.embed && urlSegura(visor.recurso.url) && (
              <a href={urlSegura(visor.recurso.url)!} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 label-caps text-[11px] text-[var(--color-primary-fixed)] hover:underline">
                <Icono nombre="open_in_new" className="text-[16px]" />Abrir en otra pestaña
              </a>
            )}
          </div>
        )}
      </Modal>

      {/* Crear / editar (staff) */}
      <Modal
        abierto={editando !== null}
        titulo={editando === 'nuevo' ? 'Nuevo recurso' : 'Editar recurso'}
        onCerrar={() => setEditando(null)}
        ancho="max-w-xl"
      >
        {editando !== null && (
          <FormularioRecurso
            inicial={editando === 'nuevo' ? null : editando}
            onCancelar={() => setEditando(null)}
            onGuardar={async (datos) => {
              await guardar(editando === 'nuevo' ? null : editando.id, datos, user!.uid)
              setEditando(null)
            }}
          />
        )}
      </Modal>
    </div>
  )
}
