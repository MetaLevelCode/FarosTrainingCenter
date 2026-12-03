// ============================================================
// POST /api/personalizadas/extender
// Llamado tras aprobar la renovación de un plan personalizado.
// Extiende las ocurrencias de clase desde el fin del rango previo
// hasta la nueva fecha de vencimiento usando Admin SDK.
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { getAdminAuth, getAdminDb } from '@/lib/admin'
import { rateLimit, clientIp } from '@/lib/ratelimit'
import { log } from '@/lib/logger'
import { ocurrenciasSemanales, normalizarFranjas } from '@/lib/recurrencia'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  const ip = clientIp(req)
  const limited = rateLimit(req, 'personalizadas:extender', { max: 30, windowMs: 60_000 })
  if (limited) {
    log.warn({ scope: 'personalizadas', event: 'rate_limited', action: 'extender', ip })
    return limited
  }

  try {
    const token = req.headers.get('authorization')?.replace('Bearer ', '')
    if (!token) return NextResponse.json({ error: 'Sin autorización' }, { status: 401 })

    const decoded = await getAdminAuth().verifyIdToken(token)
    const uid = decoded.uid
    const db = getAdminDb()

    const requesterSnap = await db.collection('usuarios').doc(uid).get()
    const requester = requesterSnap.data()
    if (requester?.rol !== 'admin') {
      return NextResponse.json({ error: 'No autorizado. Solo administradores pueden extender clases.' }, { status: 403 })
    }

    const body = (await req.json().catch(() => ({}))) as {
      alumnoId?: string
      hastaTs?: number
    }
    const { alumnoId, hastaTs } = body
    if (!alumnoId || !hastaTs || typeof hastaTs !== 'number') {
      return NextResponse.json({ error: 'alumnoId y hastaTs son obligatorios' }, { status: 400 })
    }

    const solSnap = await db.collection('solicitudes_personalizadas')
      .where('alumnoId', '==', alumnoId)
      .where('estado', '==', 'aceptada')
      .orderBy('respondidoEn', 'desc')
      .limit(1)
      .get()

    let solDoc = solSnap.docs[0] ?? null
    let sol: Record<string, any> | null = solDoc ? solDoc.data() : null

    // Fallback: si el plan personalizado se creó sin doc 'aceptada' en
    // solicitudes_personalizadas, buscar horario congelado en su suscripción.
    if (!sol) {
      const suscSnap = await db.collection('suscripciones')
        .where('usuarioId', '==', alumnoId)
        .orderBy('creadoEn', 'desc')
        .limit(3)
        .get()
      const conHorario = suscSnap.docs
        .map((d) => d.data())
        .find((s) => s.seleccion?.tipo === 'personal' && s.seleccion?.profesorId && Array.isArray(s.seleccion?.franjas) && s.seleccion.franjas.length > 0)
      if (!conHorario) {
        return NextResponse.json({ ok: true, clasesCreadas: 0, mensaje: 'No hay solicitud previa aceptada' })
      }
      const alumnoSnap = await db.collection('usuarios').doc(alumnoId).get()
      const al = alumnoSnap.data()
      sol = {
        profesorId: conHorario.seleccion.profesorId,
        franjas: conHorario.seleccion.franjas,
        direccion: conHorario.seleccion.direccion ?? null,
        personas: conHorario.seleccion.personas ?? 1,
        grupoId: conHorario.grupoId ?? null,
        nombreAlumno: al ? `${al.nombres ?? ''} ${al.apellidos ?? ''}`.trim() : 'Alumno',
      }
    }

    let estudiantesInscritos: string[] = [alumnoId]
    let cupoMaximo: number = sol.personas ?? 1
    if (sol.grupoId) {
      const grupoSnap = await db.collection('grupos_personalizados').doc(sol.grupoId).get()
      if (grupoSnap.exists) {
        const grupo = grupoSnap.data()!
        estudiantesInscritos = (grupo.miembros ?? []).map((m: { uid: string }) => m.uid)
        cupoMaximo = grupo.personasMax ?? cupoMaximo
      }
    }

    const franjas = normalizarFranjas(sol)
    if (franjas.length === 0) {
      return NextResponse.json({ ok: true, clasesCreadas: 0, mensaje: 'Sin franjas válidas' })
    }

    const ahora = Date.now()
    const desde = new Date(Math.max(ahora, sol.rangoGeneradoHasta ?? 0))
    if (desde.getTime() >= hastaTs) {
      return NextResponse.json({ ok: true, clasesCreadas: 0, mensaje: 'El rango ya estaba cubierto' })
    }

    // Obtener datos del profesor para sede y nombre
    const profSnap = await db.collection('usuarios').doc(sol.profesorId).get()
    const profData = profSnap.exists ? profSnap.data() : null
    const nombreInstructor = profData
      ? `${profData.nombres ?? ''} ${profData.apellidos ?? ''}`.trim()
      : undefined
    const nombreClase = `Personalizada — ${sol.nombreAlumno ?? 'Alumno'}`

    const batch = db.batch()
    const nuevosIds: string[] = []

    for (const f of franjas) {
      const ocurrencias = ocurrenciasSemanales(f.dow, f.horaInicio, f.horaFin, desde, hastaTs)
      for (const oc of ocurrencias) {
        const claseRef = db.collection('clases').doc()
        batch.set(claseRef, {
          claseId: claseRef.id,
          catalogo_codigo: 'personalizada',
          nombre_clase: nombreClase,
          instructor_id: sol.profesorId,
          nombre_instructor: nombreInstructor,
          sede: profData?.sede ?? '',
          direccion: sol.direccion ?? null,
          fecha_hora_inicio: oc.inicio,
          fecha_hora_fin: oc.fin,
          cupo_maximo: cupoMaximo,
          estudiantes_inscritos: estudiantesInscritos,
          estado: 'programada',
          creadoEn: ahora,
          actualizadoEn: ahora,
        })
        nuevosIds.push(claseRef.id)
      }
    }

    if (nuevosIds.length > 0) {
      if (solDoc) {
        batch.update(solDoc.ref, {
          clasesGeneradas: [...(sol.clasesGeneradas ?? []), ...nuevosIds],
          rangoGeneradoHasta: hastaTs,
        })
      }
      await batch.commit()
    }

    log.info({
      scope: 'personalizadas',
      event: 'extendida_servidor',
      ip,
      uid,
      alumnoId,
      clasesCreadas: nuevosIds.length,
    })

    return NextResponse.json({ ok: true, clasesCreadas: nuevosIds.length })
  } catch (err: any) {
    if ((err?.code ?? '').startsWith('auth/')) {
      return NextResponse.json({ error: 'Token inválido o expirado' }, { status: 401 })
    }
    log.error({ scope: 'personalizadas', event: 'extender_error', ip, err })
    return NextResponse.json({ error: err?.message || 'Error interno del servidor' }, { status: 500 })
  }
}
