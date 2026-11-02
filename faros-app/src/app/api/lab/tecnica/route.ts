// ============================================================
// POST /api/lab/tecnica
// Analiza la técnica biomecánica de un ejercicio usando
// Gemini Vision a partir de frames de video enviados en base64.
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { rateLimit, clientIp } from '@/lib/ratelimit'
import { log } from '@/lib/logger'
import {
  buildKnownExercisePrompt,
  buildUnknownExercisePrompt,
  AnalisisTecnica,
} from '@/lib/tecnicaBiomecanica'

export const runtime = 'nodejs'

const MODELO = 'gemini-2.5-flash'
const MAX_FRAMES = 15

export async function POST(req: NextRequest) {
  const ip = clientIp(req)
  const limited = rateLimit(req, 'lab:tecnica', { max: 15, windowMs: 5 * 60_000 })
  if (limited) return limited

  try {
    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) {
      return NextResponse.json(
        { error: 'La IA no está configurada en el servidor (falta GEMINI_API_KEY).' },
        { status: 503 }
      )
    }

    const body = (await req.json().catch(() => ({}))) as {
      frames?: string[]
      exerciseName?: string
    }

    const rawFrames = Array.isArray(body.frames) ? body.frames : []
    if (rawFrames.length === 0) {
      return NextResponse.json(
        { error: 'Debes enviar al menos un frame de video para analizar.' },
        { status: 400 }
      )
    }

    // Limitar a máximo 15 frames para optimizar tokens y tiempo de respuesta
    const frames = rawFrames.slice(0, MAX_FRAMES)
    const prompt = body.exerciseName
      ? buildKnownExercisePrompt(body.exerciseName)
      : buildUnknownExercisePrompt()

    // Preparar contenido multimodal para la API de Gemini
    const parts: any[] = []

    for (const frame of frames) {
      // Extraer datos base64 limpios si viene en formato data:image/jpeg;base64,...
      const base64Data = frame.includes(';base64,')
        ? frame.split(';base64,')[1]
        : frame

      parts.push({
        inline_data: {
          mime_type: 'image/jpeg',
          data: base64Data,
        },
      })
    }

    // Agregar el prompt de texto al final
    parts.push({ text: prompt })

    const contents = [{ role: 'user', parts }]

    // Reintentos automáticos
    let res: Response | null = null
    let errBody = ''
    for (let intento = 0; intento < 3; intento++) {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents,
            generationConfig: {
              temperature: 0.2, // Baja temperatura para análisis técnico consistente
              response_mime_type: 'application/json',
            },
          }),
        }
      )
      if (res.ok) break
      errBody = await res.text().catch(() => '')
      if (res.status !== 503 || intento === 2) break
      await new Promise((r) => setTimeout(r, 1500 * (intento + 1)))
    }

    if (!res || !res.ok) {
      log.error({
        scope: 'lab-tecnica',
        event: 'gemini_error',
        ip,
        status: res?.status,
        errBody: errBody.slice(0, 500),
      })
      return NextResponse.json(
        { error: 'No se pudo conectar con el motor de IA biomecánica. Intenta nuevamente.' },
        { status: 502 }
      )
    }

    const data = await res.json()
    const textoRespuesta: string = (data?.candidates?.[0]?.content?.parts ?? [])
      .map((p: { text?: string }) => p.text ?? '')
      .join('')

    if (!textoRespuesta.trim()) {
      return NextResponse.json(
        { error: 'La IA no devolvió un análisis válido.' },
        { status: 502 }
      )
    }

    // Limpiar posibles bloques ```json ... ``` si el modelo los incluyó
    const jsonLimpio = textoRespuesta
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim()

    let analisis: AnalisisTecnica
    try {
      analisis = JSON.parse(jsonLimpio)
    } catch (parseError) {
      log.error({
        scope: 'lab-tecnica',
        event: 'json_parse_error',
        textoRespuesta: textoRespuesta.slice(0, 300),
      })
      return NextResponse.json(
        { error: 'Error procesando la respuesta técnica de la IA.' },
        { status: 500 }
      )
    }

    log.info({
      scope: 'lab-tecnica',
      event: 'ok',
      ip,
      ejercicio: analisis.exercise_detected,
      score: analisis.overall_score,
      seguridad: analisis.safety_verdict,
    })

    return NextResponse.json(analisis)
  } catch (err: any) {
    log.error({ scope: 'lab-tecnica', event: 'error', ip, err })
    return NextResponse.json({ error: 'Error interno en el servidor.' }, { status: 500 })
  }
}
