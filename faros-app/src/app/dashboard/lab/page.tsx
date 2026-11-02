'use client'

// ============================================================
// FAROS LAB — Laboratorio Biomecánico & Modelo 3D
// Integración de modelos 3D con esqueleto y análisis de técnica con IA
// ============================================================

import React, { useState } from 'react'
import { motion } from 'motion/react'
import { useAuth } from '@/contexts/AuthContext'
import { AppShell } from '@/components/layout/AppShell'
import { Spinner } from '@/components/ui'
import { ModelViewer3D } from '@/components/shared/ModelViewer3D'
import { AnalizadorTecnica } from '@/components/shared/AnalizadorTecnica'
import { buscarEjercicios, obtenerPartesDelCuerpo, Ejercicio } from '@/lib/ejercicios'

export default function FarosLabPage() {
  const { user, loading } = useAuth()
  const [tab, setTab] = useState<'3d' | 'ia' | 'catalogo'>('3d')
  const [modeloUrl, setModeloUrl] = useState<string>('/models/avatar_female_squat.glb')
  const [ejercicioSeleccionado, setEjercicioSeleccionado] = useState<string>('Sentadilla')
  const [queryBusqueda, setQueryBusqueda] = useState<string>('')
  const [parteCuerpo, setParteCuerpo] = useState<string>('')

  const partes = obtenerPartesDelCuerpo()
  const ejerciciosFiltrados = buscarEjercicios(queryBusqueda, 20).filter((e) =>
    parteCuerpo ? e.bodyPart.toLowerCase() === parteCuerpo.toLowerCase() : true
  )

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#050505]">
        <Spinner size="lg" />
      </div>
    )
  }

  return (
    <AppShell title="Faros Lab" hideFab={!user}>
      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Título de la sección */}
        <div className="mb-6">
          <p className="text-xs uppercase font-mono tracking-widest text-cyan-400 mb-1">
            Módulos Khor Biomecánica
          </p>
          <h1 className="text-3xl font-black text-white tracking-tight">Faros Lab</h1>
          <p className="text-sm text-white/60 mt-1">
            Visualizador 3D de modelos con esqueleto, catálogo de ejercicios y corrección técnica con IA.
          </p>
        </div>

        {/* Pestañas de navegación */}
        <div className="flex gap-2 p-1.5 rounded-xl bg-neutral-900 border border-white/10 mb-8 max-w-md">
          <button
            onClick={() => setTab('3d')}
            className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
              tab === '3d' ? 'bg-cyan-500 text-black shadow-md' : 'text-white/70 hover:text-white'
            }`}
          >
            Modelo 3D
          </button>
          <button
            onClick={() => setTab('ia')}
            className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
              tab === 'ia' ? 'bg-cyan-500 text-black shadow-md' : 'text-white/70 hover:text-white'
            }`}
          >
            Análisis de Video (IA)
          </button>
          <button
            onClick={() => setTab('catalogo')}
            className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${
              tab === 'catalogo' ? 'bg-cyan-500 text-black shadow-md' : 'text-white/70 hover:text-white'
            }`}
          >
            Catálogo Ejercicios
          </button>
        </div>

        {/* Contenido según pestaña */}
        {tab === '3d' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-6"
          >
            {/* Selector de Modelos / Animaciones */}
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="text-xs text-white/50 font-bold uppercase tracking-wider">Avatar / Ejercicio:</span>
              <button
                type="button"
                onClick={() => setModeloUrl('/models/avatar_female_squat.glb')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                  modeloUrl === '/models/avatar_female_squat.glb'
                    ? 'bg-cyan-500 text-black shadow-lg shadow-cyan-500/20'
                    : 'bg-white/10 text-white/80 hover:bg-white/20'
                }`}
              >
                🏋️‍♀️ Sentadilla (Femenino) ✨
              </button>
              <button
                type="button"
                onClick={() => setModeloUrl('/models/avatar_squat.glb')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                  modeloUrl === '/models/avatar_squat.glb'
                    ? 'bg-cyan-500 text-black shadow-lg shadow-cyan-500/20'
                    : 'bg-white/10 text-white/80 hover:bg-white/20'
                }`}
              >
                🏋️‍♂️ Sentadilla (Masculino)
              </button>
              <button
                type="button"
                onClick={() => setModeloUrl('/models/avatar_female.glb')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                  modeloUrl === '/models/avatar_female.glb'
                    ? 'bg-cyan-500 text-black shadow-lg shadow-cyan-500/20'
                    : 'bg-white/10 text-white/80 hover:bg-white/20'
                }`}
              >
                👩 Femenino (Caminar/Correr)
              </button>
              <button
                type="button"
                onClick={() => setModeloUrl('/models/avatar.glb')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                  modeloUrl === '/models/avatar.glb'
                    ? 'bg-cyan-500 text-black shadow-lg shadow-cyan-500/20'
                    : 'bg-white/10 text-white/80 hover:bg-white/20'
                }`}
              >
                🏃 Masculino (Caminar/Correr)
              </button>
            </div>

            <div className="p-4 rounded-xl bg-neutral-900 border border-white/10 flex flex-col md:flex-row gap-4 items-center justify-between">
              <div className="flex-1 w-full">
                <label className="block text-xs font-mono uppercase text-white/50 mb-1">
                  Ruta o URL del Modelo (.glb)
                </label>
                <input
                  type="text"
                  value={modeloUrl}
                  onChange={(e) => setModeloUrl(e.target.value)}
                  placeholder="https://.../mi_modelo.glb o /models/mi_modelo.glb"
                  className="w-full px-3 py-2 text-xs rounded-lg bg-black border border-white/20 text-white focus:outline-none focus:border-cyan-400 font-mono"
                />
              </div>
            </div>

            <ModelViewer3D
              modelUrl={modeloUrl}
              autoRotate={false}
              cameraControls={true}
              autoplay={true}
              className="w-full h-[520px]"
            />
          </motion.div>
        )}

        {tab === 'ia' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-4"
          >
            <div className="p-4 rounded-xl bg-neutral-900 border border-white/10">
              <label className="block text-xs font-mono uppercase text-white/50 mb-2">
                Ejercicio a Evaluar (Opcional - dejar vacío para detección automática)
              </label>
              <input
                type="text"
                value={ejercicioSeleccionado}
                onChange={(e) => setEjercicioSeleccionado(e.target.value)}
                placeholder="Ej. Sentadilla, Press de Banca, Peso Muerto"
                className="w-full px-3 py-2 text-xs rounded-lg bg-black border border-white/20 text-white focus:outline-none focus:border-cyan-400"
              />
            </div>

            <AnalizadorTecnica
              exerciseName={ejercicioSeleccionado.trim() || undefined}
            />
          </motion.div>
        )}

        {tab === 'catalogo' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="text"
                value={queryBusqueda}
                onChange={(e) => setQueryBusqueda(e.target.value)}
                placeholder="Buscar por nombre o músculo..."
                className="w-full px-3 py-2 text-xs rounded-lg bg-neutral-900 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
              />
              <select
                value={parteCuerpo}
                onChange={(e) => setParteCuerpo(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-neutral-900 border border-white/10 text-white focus:outline-none focus:border-cyan-400 capitalize"
              >
                <option value="">Todas las partes del cuerpo</option>
                {partes.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
              {ejerciciosFiltrados.map((ej: Ejercicio) => (
                <div
                  key={ej.id}
                  className="p-4 rounded-xl bg-neutral-900/60 border border-white/5 hover:border-white/20 transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400">
                        {ej.bodyPart}
                      </span>
                      <span className="text-[10px] text-white/40 uppercase font-mono">
                        {ej.equipment}
                      </span>
                    </div>
                    <h4 className="font-bold text-white capitalize text-sm">{ej.name}</h4>
                    <p className="text-xs text-white/50 mt-1 line-clamp-2">
                      {ej.description || ej.instructions.join(' ')}
                    </p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-white/5 flex items-center justify-between text-[11px] text-white/60">
                    <span>Target: <b className="text-white">{ej.target}</b></span>
                    <button
                      onClick={() => {
                        setEjercicioSeleccionado(ej.name)
                        setTab('ia')
                      }}
                      className="text-cyan-400 hover:underline"
                    >
                      Evaluar técnica →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </div>
    </AppShell>
  )
}
