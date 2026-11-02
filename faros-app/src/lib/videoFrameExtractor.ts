// ============================================================
// FAROS TRAINING - Extractor de Fotogramas de Video (Web/PWA)
// Extrae 10-15 frames clave espaciados uniformemente
// ============================================================

export interface OpcionesExtraccion {
  maxFrames?: number
  calidadJpeg?: number // 0.0 - 1.0
  anchoMaximo?: number // Redimensionar para optimizar ancho de banda
  onProgreso?: (porcentaje: number) => void
}

/**
 * Extrae fotogramas clave de un archivo de video en el navegador usando HTML5 Video y Canvas.
 * Retorna un arreglo de strings base64 (formato data:image/jpeg;base64,... o solo base64).
 */
export async function extraerFramesDeVideo(
  videoFile: File | Blob,
  opciones: OpcionesExtraccion = {}
): Promise<string[]> {
  const {
    maxFrames = 12,
    calidadJpeg = 0.75,
    anchoMaximo = 640,
    onProgreso,
  } = opciones

  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    video.playsInline = true

    const videoUrl = URL.createObjectURL(videoFile)
    video.src = videoUrl

    video.onloadedmetadata = async () => {
      try {
        const duracion = video.duration
        if (!duracion || isNaN(duracion) || duracion <= 0) {
          URL.revokeObjectURL(videoUrl)
          return reject(new Error('No se pudo determinar la duración del video.'))
        }

        // Calcular timestamps uniformemente distribuidos evitando extremos vacíos
        const timestamps: number[] = []
        const margen = duracion * 0.05 // evitar el 5% inicial y final
        const tiempoUtil = duracion - margen * 2
        const paso = tiempoUtil / Math.max(1, maxFrames - 1)

        for (let i = 0; i < maxFrames; i++) {
          timestamps.push(margen + paso * i)
        }

        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          URL.revokeObjectURL(videoUrl)
          return reject(new Error('No se pudo inicializar canvas 2D.'))
        }

        // Calcular resolución optimizada manteniendo relación de aspecto
        const videoRatio = video.videoWidth / video.videoHeight
        let canvasWidth = Math.min(video.videoWidth, anchoMaximo)
        let canvasHeight = Math.round(canvasWidth / videoRatio)
        canvas.width = canvasWidth
        canvas.height = canvasHeight

        const framesBase64: string[] = []

        // Función auxiliar para esperar el salto de frame
        const capturarEnTiempo = (t: number): Promise<string> => {
          return new Promise((res) => {
            const onSeeked = () => {
              video.removeEventListener('seeked', onSeeked)
              ctx.drawImage(video, 0, 0, canvasWidth, canvasHeight)
              // data:image/jpeg;base64,...
              const dataUrl = canvas.toDataURL('image/jpeg', calidadJpeg)
              res(dataUrl)
            }
            video.addEventListener('seeked', onSeeked)
            video.currentTime = t
          })
        }

        for (let i = 0; i < timestamps.length; i++) {
          const t = timestamps[i]
          const dataUrl = await capturarEnTiempo(t)
          framesBase64.push(dataUrl)

          if (onProgreso) {
            onProgreso(Math.round(((i + 1) / timestamps.length) * 100))
          }
        }

        URL.revokeObjectURL(videoUrl)
        resolve(framesBase64)
      } catch (err) {
        URL.revokeObjectURL(videoUrl)
        reject(err)
      }
    }

    video.onerror = () => {
      URL.revokeObjectURL(videoUrl)
      reject(new Error('Error al cargar el archivo de video en el navegador.'))
    }
  })
}
