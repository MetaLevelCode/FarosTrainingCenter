// ============================================================
// POST /api/personalizadas/[id]/activar
// Llamado por el servidor / admin tras aprobar la transacción de pago
// de una clase personalizada.
// Valida la solicitud (en estado 'horario_aceptado'), lee la suscripción
// vinculada, genera las clases recurrentes en Firestore y activa la solicitud.
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { getAdminAuth, getAdminDb } from '@/lib/admin'
import { rateLimit, clientIp } from '@/lib/ratelimit'
import { log } from '@/lib/logger'
import { ocurrenciasSemanales, normalizarFranjas, esClasePersonalDelAlumno } from '@/lib/recurrencia'
import { notifPayload } from '@/lib/notificaciones'
import { canalGrupo } from '@/lib/mensajes'

export const runtime = 'nodejs'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const ip = clientIp(req)
  const limited = rateLimit(req, 'personalizadas:activar', { max: 30, windowMs: 60_000 })
  if (limited) {
    log.warn({ scope: 'personalizadas', event: 'rate_limited', action: 'activar', ip })
    return limited
  }

  try {
    const token = req.headers.get('authorization')?.replace('Bearer ', '')
    if (!token) return NextResponse.json({ error: 'Sin autorización' }, { status: 401 })

    const decoded = await getAdminAuth().verifyIdToken(token)
    const uid = decoded.uid
    const { id } = await params
    const db = getAdminDb()

    // Requester must be admin
    const requesterSnap = await db.collection('usuarios').doc(uid).get()
    const requester = requesterSnap.data()
    if (requester?.rol !== 'admin') {
      return NextResponse.json({ error: 'No autorizado. Solo administradores pueden activar solicitudes.' }, { status: 403 })
    }

    const body = (await req.json().catch(() => ({}))) as {
      suscripcionId?: string
      hastaTs?: number
    }

    const solRef = db.collection('solicitudes_personalizadas').doc(id)
    const solSnap = await solRef.get()
    if (!solSnap.exists) {
      return NextResponse.json({ error: 'Solicitud no encontrada' }, { status: 404 })
    }

    const sol = solSnap.data()!

    // Si ya está aceptada y activa, responder ok idempotente
    if (sol.estado === 'aceptada') {
      return NextResponse.json({
        ok: true,
        mensaje: 'La solicitud ya estaba activada',
        clasesCreadas: (sol.clasesGeneradas ?? []).length,
      })
    }

    if (sol.estado !== 'horario_aceptado') {
      return NextResponse.json({
        error: `La solicitud está en estado '${sol.estado}', no en 'horario_aceptado'`,
      }, { status: 409 })
    }

    // Resolver suscripción y fecha de vencimiento
    let suscripcionId = body?.suscripcionId || sol.suscripcionId
    let hastaTs = body?.hastaTs

    if (!suscripcionId && sol.transaccionId) {
      const txSnap = await db.collection('transacciones').doc(sol.transaccionId).get()
      if (txSnap.exists) {
        suscripcionId = txSnap.data()?.suscripcionCreada?.suscripcionId
      }
    }

    if (!suscripcionId) {
      return NextResponse.json({ error: 'No se encontró la suscripción vinculada' }, { status: 400 })
    }

    if (!hastaTs) {
      const suscSnap = await db.collection('suscripciones').doc(suscripcionId).get()
      if (!suscSnap.exists) {
        return NextResponse.json({ error: 'Suscripción no encontrada en la base de datos' }, { status: 404 })
      }
      hastaTs = suscSnap.data()?.fecha_vencimiento
    }

    if (!hastaTs || typeof hastaTs !== 'number') {
      return NextResponse.json({ error: 'Fecha de vencimiento inválida' }, { status: 400 })
    }

    // Resolver participantes (grupo o individual)
    let estudiantesInscritos: string[] = [sol.alumnoId]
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
      return NextResponse.json({ error: 'La solicitud no contiene franjas horarias válidas' }, { status: 400 })
    }

    const ahora = Date.now()
    const desde = new Date(ahora)
    if (desde.getTime() >= hastaTs) {
      return NextResponse.json({ error: 'La suscripción ya se encuentra vencida' }, { status: 400 })
    }

    // Obtener datos del profesor para sede y nombre
    const profSnap = await db.collection('usuarios').doc(sol.profesorId).get()
    const profData = profSnap.exists ? profSnap.data() : null
    const nombreInstructor = profData
      ? `${profData.nombres ?? ''} ${profData.apellidos ?? ''}`.trim()
      : undefined

    // Renovación con el mismo horario: las clases del periodo anterior siguen
    // vigentes hasta que vence ese plan. No se duplican — se omiten las
    // ocurrencias que el alumno ya tiene con este profesor a esa misma hora.
    const existentesSnap = await db.collection('clases')
      .where('instructor_id', '==', sol.profesorId)
      .where('fecha_hora_inicio', '>=', ahora)
      .where('fecha_hora_inicio', '<', hastaTs)
      .orderBy('fecha_hora_inicio', 'desc')
      .get()
    const iniciosPropios = new Set<number>(
      existentesSnap.docs
        .map((d) => d.data())
        .filter((c) => c.estado !== 'cancelada' && esClasePersonalDelAlumno(c, sol.alumnoId))
        .map((c) => c.fecha_hora_inicio as number),
    )

    const batch = db.batch()
    const nuevosIds: string[] = []
    const nombreClase = `Personalizada — ${sol.nombreAlumno ?? 'Alumno'}`

    for (const f of franjas) {
      const ocurrencias = ocurrenciasSemanales(f.dow, f.horaInicio, f.horaFin, desde, hastaTs)
      for (const oc of ocurrencias) {
        if (iniciosPropios.has(oc.inicio)) continue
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

    batch.update(solRef, {
      estado: 'aceptada',
      suscripcionId,
      clasesGeneradas: nuevosIds,
      rangoGeneradoHasta: hastaTs,
    })

    // Canal de mensajería del grupo
    const canalRef = db.collection('mensajes').doc(canalGrupo(nombreClase))
    batch.set(canalRef, {
      tipo: 'grupo',
      nombre: nombreClase,
      participantes: FieldValue.arrayUnion(...estudiantesInscritos, sol.profesorId),
      actualizadoEn: ahora,
    }, { merge: true })

    // Notificar al profesor
    const notifProfRef = db.collection('notificaciones').doc()
    batch.set(notifProfRef, notifPayload({
      destinatarioId: sol.profesorId,
      tipo: 'plan_aprobado',
      titulo: 'Alumno confirmado',
      mensaje: `El pago de ${sol.nombreAlumno ?? 'un alumno'} fue aprobado. Las clases ya están en tu calendario.`,
      enlace: '/portal',
      actorId: uid,
    }))

    // Notificar al alumno
    const notifAlumRef = db.collection('notificaciones').doc()
    batch.set(notifAlumRef, notifPayload({
      destinatarioId: sol.alumnoId,
      tipo: 'clase_aceptada',
      titulo: '¡Clases confirmadas!',
      mensaje: `Tu pago fue aprobado y tus clases personalizadas ya están programadas.`,
      enlace: '/dashboard/asistencia',
      actorId: uid,
    }))

    await batch.commit()

    log.info({
      scope: 'personalizadas',
      event: 'activada_servidor',
      ip,
      uid,
      solicitudId: id,
      clasesCreadas: nuevosIds.length,
    })

    return NextResponse.json({ ok: true, clasesCreadas: nuevosIds.length })
  } catch (err: any) {
    if ((err?.code ?? '').startsWith('auth/')) {
      return NextResponse.json({ error: 'Token inválido o expirado' }, { status: 401 })
    }
    log.error({ scope: 'personalizadas', event: 'activar_error', ip, err })
    return NextResponse.json({ error: err?.message || 'Error interno del servidor' }, { status: 500 })
  }
}
