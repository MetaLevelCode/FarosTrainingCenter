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
import { getAdminAuth, getAdminDb } from '@/lib/admin'
import { rateLimit, clientIp } from '@/lib/ratelimit'
import { log } from '@/lib/logger'
import { dowColombia, horaColombia, normalizarFranjas, esClasePersonalDelAlumno } from '@/lib/recurrencia'
import type { FranjaDisponibilidad } from '@/lib/types'

export const runtime = 'nodejs'

export async function GET(req: NextRequest) {
  const ip = clientIp(req)
  const limited = rateLimit(req, 'profesores:publico', { max: 60, windowMs: 60_000 })
  if (limited) return limited

  try {
    const db = getAdminDb()

    // Auth OPCIONAL: el wizard de /planes también se usa sin sesión. Con
    // sesión válida, los horarios que la propia alumna ya tiene con el
    // profesor (renovación) no se reportan como ocupados — se devuelven
    // aparte en `propios` para que el wizard los preseleccione.
    let alumnoUid: string | null = null
    const token = req.headers.get('authorization')?.replace('Bearer ', '')
    if (token) {
      try {
        alumnoUid = (await getAdminAuth().verifyIdToken(token)).uid
      } catch {
        alumnoUid = null // token vencido: se trata como visitante
      }
    }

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

    // Último horario ACEPTADO de la alumna: sirve para preseleccionar aunque
    // sus clases futuras ya se hayan acabado (plan vencido hace unos días).
    const franjasAceptadasPorProfesor = new Map<string, FranjaDisponibilidad[]>()
    if (alumnoUid) {
      const aceptadasSnap = await db.collection('solicitudes_personalizadas')
        .where('alumnoId', '==', alumnoUid)
        .where('estado', '==', 'aceptada')
        .orderBy('respondidoEn', 'desc')
        .limit(5)
        .get()
      aceptadasSnap.docs.forEach((d) => {
        const sol = d.data()
        if (!franjasAceptadasPorProfesor.has(sol.profesorId)) {
          franjasAceptadasPorProfesor.set(sol.profesorId, normalizarFranjas(sol) as FranjaDisponibilidad[])
        }
      })
    }

    const profesores = profesoresDocs.map((doc) => {
      const d = doc.data()
      const profId = doc.id
      const disponibilidad = (d.disponibilidadPersonal ?? []) as FranjaDisponibilidad[]

      const ocupadosSet = new Set<string>()
      const propiosSet = new Set<string>()
      clasesActivas
        .filter((c) => c.instructor_id === profId)
        .forEach((c) => {
          const clave = `${dowColombia(c.fecha_hora_inicio)}:${horaColombia(c.fecha_hora_inicio)}`
          if (alumnoUid && esClasePersonalDelAlumno(c, alumnoUid)) propiosSet.add(clave)
          else ocupadosSet.add(clave)
        })

      solsActivas
        .filter((s) => s.profesorId === profId)
        .forEach((s) => {
          const esPropia = !!alumnoUid && s.alumnoId === alumnoUid
          normalizarFranjas(s).forEach((f) => {
            const clave = `${f.dow}:${f.horaInicio}`
            if (esPropia) propiosSet.add(clave)
            else ocupadosSet.add(clave)
          })
        })

      // Horario aceptado anterior: preferido, pero solo si nadie más lo tomó.
      ;(franjasAceptadasPorProfesor.get(profId) ?? []).forEach((f) => {
        const clave = `${f.dow}:${f.horaInicio}`
        if (!ocupadosSet.has(clave)) propiosSet.add(clave)
      })

      return {
        uid: profId,
        nombres: d.nombres ?? '',
        apellidos: d.apellidos ?? '',
        foto_perfil: d.foto_perfil ?? null,
        disponibilidadPersonal: disponibilidad,
        ocupados: Array.from(ocupadosSet),
        propios: Array.from(propiosSet),
      }
    })

    return NextResponse.json({ profesores })
  } catch (err: any) {
    log.error({ scope: 'profesores', event: 'publico_error', ip, err })
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}
