'use client'

// ============================================================
// FAROS TRAINING - Visor 3D Interactivo de Ejercicios
// Usa @google/model-viewer empaquetado localmente (100% offline y CSP-safe)
// ============================================================

import React, { useEffect, useRef, useState } from 'react'

interface ModelViewer3DProps {
  modelUrl: string
  alt?: string
  autoRotate?: boolean
  cameraControls?: boolean
  autoplay?: boolean
  animationName?: string
  className?: string
  backgroundColor?: string
  onLoadSuccess?: () => void
  onLoadError?: (err: string) => void
}

export function ModelViewer3D({
  modelUrl,
  alt = 'Modelo 3D de ejercicio',
  autoRotate = false,
  cameraControls = true,
  autoplay = true,
  animationName,
  className = 'w-full h-[400px]',
  backgroundColor = 'transparent',
  onLoadSuccess,
  onLoadError,
}: ModelViewer3DProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<HTMLElement | null>(null)
  const [cargando, setCargando] = useState(true)
  const [progreso, setProgreso] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [animaciones, setAnimaciones] = useState<string[]>([])
  const [animacionActiva, setAnimacionActiva] = useState<string>(animationName || '')

  useEffect(() => {
    let cancelado = false

    const inicializarVisor = async () => {
      try {
        setCargando(true)
        setError(null)
        setProgreso(0)

        // Cargar @google/model-viewer desde node_modules (seguro contra CSP)
        await import('@google/model-viewer')

        if (cancelado) return
        const container = containerRef.current
        if (!container) return

        // Limpiar contenedor previo
        container.innerHTML = ''

        const el = document.createElement('model-viewer')
        el.setAttribute('src', modelUrl)
        el.setAttribute('alt', alt)
        if (autoRotate) el.setAttribute('auto-rotate', '')
        if (cameraControls) el.setAttribute('camera-controls', '')
        if (autoplay) el.setAttribute('autoplay', '')
        el.setAttribute('environment-image', 'neutral')
        el.setAttribute('tone-mapping', 'neutral')
        el.setAttribute('exposure', '1.0')
        el.setAttribute('shadow-intensity', '0.7')
        el.setAttribute('shadow-softness', '0.8')
        el.setAttribute(
          'style',
          `width: 100%; height: 100%; background-color: ${backgroundColor}; outline: none; display: block;`
        )
        el.setAttribute('camera-orbit', '0deg 75deg 105%')
        el.setAttribute('min-camera-orbit', 'auto auto 5%')
        el.setAttribute('max-camera-orbit', 'auto auto 500%')

        // Evento de progreso de descarga del modelo
        const handleProgress = (event: any) => {
          if (cancelado) return
          const pct = Math.round((event.detail?.totalProgress ?? 0) * 100)
          setProgreso(pct)
        }

        // Evento de carga completa del modelo 3D
        const handleLoad = () => {
          if (cancelado) return
          setCargando(false)
          setProgreso(100)

          const mv = el as any

          // Calibración PBR: corregir sobre-exposición de brillo specular en materiales Meshy
          if (mv.model?.materials) {
            for (const mat of mv.model.materials) {
              if (mat.pbrMetallicRoughness) {
                // Si el modelo tiene roughness casi cero (espejo/cerámica brillante), suavizarlo a mate natural
                mat.pbrMetallicRoughness.setRoughnessFactor(0.8)
                mat.pbrMetallicRoughness.setMetallicFactor(0.05)
              }
            }
          }

          const available = (mv.availableAnimations as string[]) || []
          setAnimaciones(available)

          if (available.length > 0) {
            const sel = animationName || available[0]
            setAnimacionActiva(sel)
            mv.animationName = sel
            if (autoplay && typeof mv.play === 'function') {
              mv.play()
            }
          }
          onLoadSuccess?.()
        }

        // Evento de error
        const handleError = (e: any) => {
          if (cancelado) return
          setCargando(false)
          console.error('Error cargando modelo 3D:', e)
          const msg = 'No se pudo procesar el modelo 3D. Verifica el archivo.'
          setError(msg)
          onLoadError?.(msg)
        }

        el.addEventListener('progress', handleProgress)
        el.addEventListener('load', handleLoad)
        el.addEventListener('error', handleError)

        container.appendChild(el)
        viewerRef.current = el
      } catch (err: any) {
        if (cancelado) return
        setCargando(false)
        console.error('Error inicializando model-viewer:', err)
        setError(err.message || 'Error cargando el motor 3D.')
      }
    }

    inicializarVisor()

    return () => {
      cancelado = true
      if (viewerRef.current && containerRef.current?.contains(viewerRef.current)) {
        containerRef.current.removeChild(viewerRef.current)
      }
      viewerRef.current = null
    }
  }, [modelUrl, autoRotate, cameraControls, autoplay, backgroundColor, animationName, alt, onLoadSuccess, onLoadError])

  const cambiarAnimacion = (nombre: string) => {
    setAnimacionActiva(nombre)
    if (viewerRef.current) {
      const mv = viewerRef.current as any
      mv.animationName = nombre
      if (typeof mv.play === 'function') {
        mv.play()
      }
    }
  }

  return (
    <div className={`relative flex flex-col rounded-2xl overflow-hidden border border-white/10 bg-neutral-950 ${className}`}>
      {/* Contenedor del elemento model-viewer */}
      <div ref={containerRef} className="w-full h-full flex-1" />

      {/* Overlay de Carga con Porcentaje */}
      {cargando && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 backdrop-blur-sm z-10 p-4">
          <div className="w-10 h-10 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mb-3" />
          <p className="text-xs font-mono uppercase tracking-wider text-cyan-300 font-bold">
            Cargando modelo 3D {progreso > 0 ? `${progreso}%` : ''}
          </p>
          <div className="w-48 h-1.5 bg-white/10 rounded-full mt-3 overflow-hidden">
            <div
              className="h-full bg-cyan-400 transition-all duration-200"
              style={{ width: `${Math.max(5, progreso)}%` }}
            />
          </div>
          <p className="text-[10px] text-white/40 mt-2 font-mono">
            {progreso < 100 ? 'Descargando malla y texturas...' : 'Iniciando esqueleto y animaciones...'}
          </p>
        </div>
      )}

      {/* Overlay de Error */}
      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 p-6 z-10 text-center">
          <p className="text-red-400 text-sm font-semibold mb-2">Error al cargar 3D</p>
          <p className="text-xs text-white/60 mb-4">{error}</p>
        </div>
      )}

      {/* Selector de animaciones del esqueleto (Running, Walking, etc.) */}
      {animaciones.length > 0 && !cargando && (
        <div className="absolute bottom-3 left-3 right-3 flex items-center gap-2 overflow-x-auto p-2 rounded-xl bg-black/70 backdrop-blur-md border border-white/10 z-20">
          <span className="text-[10px] uppercase font-bold tracking-wider text-white/50 pl-1 shrink-0">Animación:</span>
          {animaciones.map((anim) => (
            <button
              key={anim}
              type="button"
              onClick={() => cambiarAnimacion(anim)}
              className={`px-3 py-1.5 text-xs rounded-lg transition-all shrink-0 font-medium ${
                animacionActiva === anim
                  ? 'bg-cyan-500 text-black font-bold shadow-md'
                  : 'bg-white/10 text-white/80 hover:bg-white/20'
              }`}
            >
              {anim}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
