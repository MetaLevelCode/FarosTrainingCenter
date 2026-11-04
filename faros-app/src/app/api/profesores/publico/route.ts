// ============================================================
// GET /api/profesores/publico
// Devuelve el subconjunto seguro de cada profesor (nombres, apellidos,
// foto_perfil, disponibilidadPersonal) para pantallas YA autenticadas
// que necesitan más que perfiles_publicos/{uid} (que solo trae
// nombres/apellidos/rol para el wizard sin login): mensajes (avatar de
// chat) y SolicitudPersonalizada (franjas para clases 1-a-1). Nunca
// cédula/teléfono/email/EPS/dificultades.
//
// Cualquier usuario autenticado puede llamarla — firestore.rules no
// deja que un alumno lea usuarios/{uid} de otro usuario directo, así
// que el filtrado por rol y la selección de campos se hacen acá,
// server-side con Admin SDK.
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/admin'
import { rateLimit, clientIp } from '@/lib/ratelimit'
import { log } from '@/lib/logger'
import { dowColombia, horaColombia, normalizarFranjas } from '@/lib/recurrencia'
import type { FranjaDisponibilidad } from '@/lib/types'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const ip = clientIp(req)
  const limited = rateLimit(req, 'profesores:publico', { max: 60, windowMs: 60_000 })
  if (limited) return limited

  try {
    const db = getAdminDb()
    const snap = await db.collection('usuarios').where('rol', '==', 'profesor').get()
    const profesoresDocs = snap.docs.filter((doc) => doc.data().activo !== false)

    const ahora = Date.now()
    const clasesSnap = await db.collection('clases')
      .where('fecha_hora_inicio', '>=', ahora)
      .get()
    const clasesActivas = clasesSnap.docs
      .map((d) => d.data())
      .filter((c) => c.estado !== 'cancelada')

    const solSnap = await db.collection('solicitudes_personalizadas')
      .where('estado', 'in', ['pendiente', 'horario_aceptado'])
      .get()
    const solsActivas = solSnap.docs.map((d) => d.data())

    const profesores = profesoresDocs.map((doc) => {
      const d = doc.data()
      const profId = doc.id
      const disponibilidad = (d.disponibilidadPersonal ?? []) as FranjaDisponibilidad[]

      const ocupadosSet = new Set<string>()
      clasesActivas
        .filter((c) => c.instructor_id === profId)
        .forEach((c) => {
          ocupadosSet.add(`${dowColombia(c.fecha_hora_inicio)}:${horaColombia(c.fecha_hora_inicio)}`)
        })

      solsActivas
        .filter((s) => s.profesorId === profId)
        .forEach((s) => {
          const frs = normalizarFranjas(s)
          frs.forEach((f) => {
            ocupadosSet.add(`${f.dow}:${f.horaInicio}`)
          })
        })

      return {
        uid: profId,
        nombres: d.nombres ?? '',
        apellidos: d.apellidos ?? '',
        foto_perfil: d.foto_perfil ?? null,
        disponibilidadPersonal: disponibilidad,
        ocupados: Array.from(ocupadosSet),
      }
    })

    return NextResponse.json({ profesores })
  } catch (err: any) {
    log.error({ scope: 'profesores', event: 'publico_error', ip, err })
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}
