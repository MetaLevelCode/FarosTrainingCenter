'use client'

// ============================================================
// FAROS TRAINING - Componente de Análisis y Corrección de Técnica
// Sube o graba video, extrae frames y evalúa con Gemini Vision
// ============================================================

import React, { useState } from 'react'
import { extraerFramesDeVideo } from '@/lib/videoFrameExtractor'
import { AnalisisTecnica } from '@/lib/tecnicaBiomecanica'

interface AnalizadorTecnicaProps {
  exerciseName?: string
  onAnalisisCompleto?: (resultado: AnalisisTecnica) => void
  className?: string
}

export function AnalizadorTecnica({
  exerciseName,
  onAnalisisCompleto,
  className = '',
}: AnalizadorTecnicaProps) {
  const [fase, setFase] = useState<'idle' | 'extrayendo' | 'analizando' | 'listo' | 'error'>('idle')
  const [progreso, setProgreso] = useState<number>(0)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [resultado, setResultado] = useState<AnalisisTecnica | null>(null)

  const procesarVideo = async (file: File) => {
    try {
      setErrorMsg(null)
      setFase('extrayendo')
      setProgreso(0)

      // 1. Extraer fotogramas en cliente
      const frames = await extraerFramesDeVideo(file, {
        maxFrames: 12,
        anchoMaximo: 640,
        calidadJpeg: 0.75,
        onProgreso: (p) => setProgreso(p),
      })

      // 2. Enviar frames al servidor para análisis con Gemini Vision
      setFase('analizando')
      const res = await fetch('/api/lab/tecnica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          frames,
          exerciseName,
        }),
      })

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || 'Error al procesar el análisis de técnica.')
      }

      const data: AnalisisTecnica = await res.json()
      setResultado(data)
      setFase('listo')
      onAnalisisCompleto?.(data)
    } catch (err: any) {
      console.error('Error en análisis de técnica:', err)
      setErrorMsg(err.message || 'Ocurrió un error inesperado al analizar el video.')
      setFase('error')
    }
  }

  const reiniciar = () => {
    setFase('idle')
    setProgreso(0)
    setErrorMsg(null)
    setResultado(null)
  }

  return (
    <div className={`p-5 rounded-2xl bg-neutral-900 border border-white/10 text-white ${className}`}>
      {/* Encabezado */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="font-bold text-lg text-white flex items-center gap-2">
            <span>📹</span> Faros AI Coach — Análisis de Técnica
          </h3>
          <p className="text-xs text-white/60">
            {exerciseName
              ? `Evaluación biomecánica para: ${exerciseName}`
              : 'Sube un video de tu ejercicio para evaluar tu ejecución en tiempo real'}
          </p>
        </div>
        {resultado && (
          <button
            onClick={reiniciar}
            className="text-xs px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition-all"
          >
            Nuevo análisis
          </button>
        )}
      </div>

      {/* Estado: IDLE (Selección de archivo) */}
      {fase === 'idle' && (
        <label className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-white/20 hover:border-cyan-400 rounded-xl cursor-pointer transition-all bg-white/5 hover:bg-white/10">
          <input
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) procesarVideo(file)
            }}
          />
          <div className="w-12 h-12 rounded-full bg-cyan-500/20 text-cyan-400 flex items-center justify-center mb-3 text-xl">
            ↑
          </div>
          <p className="font-semibold text-sm mb-1">Toca para seleccionar o grabar video</p>
          <p className="text-xs text-white/50">MP4, MOV o WebM (máx. 10-15 seg recomendados)</p>
        </label>
      )}

      {/* Estado: Extrayendo frames */}
      {fase === 'extrayendo' && (
        <div className="py-8 text-center">
          <div className="w-10 h-10 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm font-semibold text-white">Extrayendo secuencias de movimiento...</p>
          <p className="text-xs text-cyan-400 font-mono mt-1">{progreso}%</p>
        </div>
      )}

      {/* Estado: Analizando con Gemini */}
      {fase === 'analizando' && (
        <div className="py-8 text-center">
          <div className="w-10 h-10 border-2 border-purple-400 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm font-semibold text-white">Analizando biomecánica con Gemini Vision...</p>
          <p className="text-xs text-white/50 mt-1">Evaluando postura, rango articular, tempo y seguridad</p>
        </div>
      )}

      {/* Estado: Error */}
      {fase === 'error' && (
        <div className="p-4 rounded-xl bg-red-950/40 border border-red-500/30 text-center">
          <p className="text-red-400 text-sm font-medium mb-3">{errorMsg}</p>
          <button
            onClick={reiniciar}
            className="text-xs px-4 py-2 rounded-lg bg-red-500 text-white font-semibold hover:bg-red-600 transition-all"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Estado: Resultado */}
      {fase === 'listo' && resultado && (
        <div className="space-y-4">
          {/* Tarjeta de Resumen con Score */}
          <div className="flex items-center justify-between p-4 rounded-xl bg-white/5 border border-white/10">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-white/50 font-bold">Ejercicio Detectado</span>
              <h4 className="text-xl font-black text-cyan-300">{resultado.exercise_detected}</h4>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-xs text-white/60">Seguridad:</span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                    resultado.safety_verdict === 'SAFE'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : resultado.safety_verdict === 'RISK_LOW'
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                      : 'bg-red-500/20 text-red-300 border border-red-500/30'
                  }`}
                >
                  {resultado.safety_verdict === 'SAFE'
                    ? 'Seguro'
                    : resultado.safety_verdict === 'RISK_LOW'
                    ? 'Riesgo Bajo'
                    : 'Riesgo Alto de Lesión'}
                </span>
              </div>
            </div>

            {/* Score Circular */}
            <div className="flex flex-col items-center">
              <div
                className={`w-16 h-16 rounded-full flex flex-col items-center justify-center font-black text-xl border-2 ${
                  resultado.overall_score >= 80
                    ? 'border-emerald-400 text-emerald-400 bg-emerald-950/30'
                    : resultado.overall_score >= 50
                    ? 'border-amber-400 text-amber-400 bg-amber-950/30'
                    : 'border-red-400 text-red-400 bg-red-950/30'
                }`}
              >
                {resultado.overall_score}
                <span className="text-[9px] font-normal opacity-70">/100</span>
              </div>
            </div>
          </div>

          {/* Consejo Principal */}
          {resultado.main_tip && (
            <div className="p-3.5 rounded-xl bg-cyan-950/40 border border-cyan-500/30 flex gap-3 items-start">
              <span className="text-lg">💡</span>
              <div>
                <p className="text-xs font-bold text-cyan-300 uppercase tracking-wide">Consejo Clave del Coach</p>
                <p className="text-xs text-white/90 mt-0.5">{resultado.main_tip}</p>
              </div>
            </div>
          )}

          {/* Lista de Criterios Biomecánicos */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-white/50 px-1">Desglose Técnico</p>
            {resultado.checks.map((check, idx) => (
              <div
                key={idx}
                className="p-3 rounded-lg bg-white/[0.03] border border-white/5 flex items-start justify-between gap-3"
              >
                <div>
                  <p className="text-xs font-semibold text-white">{check.name}</p>
                  <p className="text-xs text-white/60 mt-0.5">{check.detail}</p>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase shrink-0 ${
                    check.status === 'OK'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : check.status === 'WARNING'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-red-500/20 text-red-300'
                  }`}
                >
                  {check.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
