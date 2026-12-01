// ============================================================
// POST /api/personalizadas/[id]/aceptar
// El profesor (dueño de la solicitud) o un admin la acepta: re-valida
// disponibilidad + plan del alumno con datos frescos, chequea que no
// choque con ninguna Clase real del profesor, y genera el lote de
// clases recurrentes desde ahora hasta que vence el plan del alumno.
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { getAdminAuth, getAdminDb } from '@/lib/admin'
import { rateLimit, clientIp } from '@/lib/ratelimit'
import { log } from '@/lib/logger'
import { ocurrenciasSemanales, dowColombia, horaColombia, franjaContenida, haySolape, normalizarFranjas, esClasePersonalDelAlumno } from '@/lib/recurrencia'
import { notifPayload } from '@/lib/notificaciones'
import { canalGrupo } from '@/lib/mensajes'

export const runtime = 'nodejs'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const ip = clientIp(req)
  const limited = rateLimit(req, 'personalizadas:aceptar', { max: 15, windowMs: 60_000 })
  if (limited) {
    log.warn({ scope: 'personalizadas', event: 'rate_limited', action: 'aceptar', ip })
    return limited
  }

  try {
    const token = req.headers.get('authorization')?.replace('Bearer ', '')
    if (!token) return NextResponse.json({ error: 'Sin autorización' }, { status: 401 })

    const decoded = await getAdminAuth().verifyIdToken(token)
    const uid = decoded.uid
    const { id } = await params
    const db = getAdminDb()

    const body = await req.json().catch(() => null) as { mensaje?: string } | null
    const mensajeProfesor = body?.mensaje?.trim().slice(0, 500) || null

    const resultado = await db.runTransaction(async (tx) => {
      const solRef = db.collection('solicitudes_personalizadas').doc(id)
      const [solSnap, requesterSnap] = await Promise.all([
        tx.get(solRef),
        tx.get(db.collection('usuarios').doc(uid)),
      ])

      if (!solSnap.exists) return { error: 'Solicitud no encontrada', status: 404 }
      const sol = solSnap.data()!
      if (sol.estado !== 'pendiente') return { error: 'Esta solicitud ya fue respondida', status: 409 }

      const requester = requesterSnap.data()
      const esDueno = sol.profesorId === uid
      const esAdmin = requester?.rol === 'admin'
      if (!esDueno && !esAdmin) return { error: 'No autorizado', status: 403 }

      const [profesorSnap, alumnoSnap, grupoSnap] = await Promise.all([
        tx.get(db.collection('usuarios').doc(sol.profesorId)),
        tx.get(db.collection('usuarios').doc(sol.alumnoId)),
        sol.grupoId ? tx.get(db.collection('grupos_personalizados').doc(sol.grupoId)) : Promise.resolve(null),
      ])
      if (!profesorSnap.exists || !alumnoSnap.exists) return { error: 'Usuario no encontrado', status: 404 }
      const profesor = profesorSnap.data()!
      const alumno = alumnoSnap.data()!

      // Modalidades grupales (pareja/familia/reducido): inscribir a TODO
      // el grupo en cada clase, no solo al jefe que pidió el horario —
      // el profesor debe ver y llamar a lista a todos los del grupo.
      const grupo = grupoSnap && grupoSnap.exists ? grupoSnap.data()! : null
      const estudiantesInscritos: string[] = grupo
        ? (grupo.miembros ?? []).map((m: { uid: string }) => m.uid)
        : [sol.alumnoId]
      const cupoMaximo: number = grupo?.personasMax ?? (sol.personas ?? 1)

      // Re-validar disponibilidad: pudo cambiar desde que se solicitó.
      // normalizarFranjas cubre solicitudes viejas (creadas antes de que
      // se guardara el array `franjas`) que solo tienen dow/horaInicio/horaFin sueltos.
      const solFranjas = normalizarFranjas(sol)
      const disponibilidad: Array<{ dow: number; horaInicio: string; horaFin: string }> = profesor.disponibilidadPersonal ?? []
      for (const f of solFranjas) {
        if (!franjaContenida(f.dow, f.horaInicio, f.horaFin, disponibilidad)) {
          return { error: 'Alguna franja ya no está en tu disponibilidad declarada', status: 409 }
        }
      }

      const nombreAlumno = sol.nombreAlumno ?? 'Alumno'
      const nombreInstructor = `${profesor.nombres ?? ''} ${profesor.apellidos ?? ''}`.trim()
      const ahora = Date.now()

      // CASO 1: Solicitud previa al pago (sin suscripción activa aún)
      if (!sol.suscripcionId) {
        const hasta = ahora + 30 * 86_400_000
        const clasesQuery = db.collection('clases')
          .where('instructor_id', '==', sol.profesorId)
          .where('fecha_hora_inicio', '>=', ahora)
          .where('fecha_hora_inicio', '<', hasta)
          .orderBy('fecha_hora_inicio', 'desc')
        const clasesSnap = await tx.get(clasesQuery)
        // Las clases personalizadas del propio alumno (periodo anterior aún
        // vigente) no son choque: puede renovar el mismo horario.
        const clasesReales = clasesSnap.docs
          .map((d) => d.data())
          .filter((c) => c.estado !== 'cancelada' && !esClasePersonalDelAlumno(c, sol.alumnoId))

        for (const f of solFranjas) {
          const choque = clasesReales.some((c) => {
            if (dowColombia(c.fecha_hora_inicio) !== f.dow) return false
            const horaInicioC = horaColombia(c.fecha_hora_inicio)
            const horaFinC = horaColombia(c.fecha_hora_fin)
            return haySolape(f.horaInicio, f.horaFin, horaInicioC, horaFinC)
          })
          if (choque) return { error: 'Alguno de los horarios ya está ocupado por otra clase', status: 409 }
        }

        // Crear la transacción de pago pendiente
        const txRef = db.collection('transacciones').doc()
        tx.set(txRef, {
          transaccionId: txRef.id,
          usuarioId: sol.alumnoId,
          nombre_usuario: nombreAlumno,
          seleccion: sol.seleccion,
          nombre_plan: sol.nombrePlan ?? 'Plan personalizado',
          solicitudId: id,
          monto: sol.monto ?? 0,
          monto_disponible: true,
          estado: 'pendiente',
          comprobante_url: null,
          fecha_solicitud: ahora,
          creadoEn: ahora,
        })

        tx.update(solRef, {
          estado: 'horario_aceptado',
          respondidoEn: ahora,
          mensajeProfesor,
          transaccionId: txRef.id,
        })

        const notifRef = db.collection('notificaciones').doc()
        tx.set(notifRef, notifPayload({
          destinatarioId: sol.alumnoId,
          tipo: 'clase_aceptada',
          titulo: '¡Horario aceptado por tu profesor!',
          mensaje: `${nombreInstructor || 'Tu profesor'} aceptó tu horario. Ya puedes realizar el pago para confirmar tu plan.`,
          enlace: '/dashboard/planes',
          actorId: uid,
        }))

        return { ok: true as const, horarioAceptado: true, transaccionId: txRef.id }
      }

      // CASO 2: Solicitud con suscripción activa (renovación / reagendamiento)
      const mapaAlumno: Record<string, any> = alumno.suscripcionesActivas
        ?? (alumno.suscripcionActiva?.suscripcionId ? { [alumno.suscripcionActiva.suscripcionId]: alumno.suscripcionActiva } : {})
      const susc = mapaAlumno[sol.suscripcionId] ?? alumno.suscripcionActiva
      if (!susc || susc.tipo !== 'personal' || susc.estado !== 'activa' || susc.fechaVencimiento <= Date.now()) {
        return { error: 'El alumno ya no tiene un plan personalizado activo', status: 409 }
      }

      const hasta = susc.fechaVencimiento as number
      const clasesQuery = db.collection('clases')
        .where('instructor_id', '==', sol.profesorId)
        .where('fecha_hora_inicio', '>=', ahora)
        .where('fecha_hora_inicio', '<', hasta)
        .orderBy('fecha_hora_inicio', 'desc')
      const clasesSnap = await tx.get(clasesQuery)
      const clasesVigentes = clasesSnap.docs
        .map((d) => d.data())
        .filter((c) => c.estado !== 'cancelada')
      // Las clases del propio alumno no son choque (puede conservar su
      // horario), pero tampoco se vuelven a crear: se omiten abajo.
      const clasesReales = clasesVigentes.filter((c) => !esClasePersonalDelAlumno(c, sol.alumnoId))
      const iniciosPropios = new Set<number>(
        clasesVigentes
          .filter((c) => esClasePersonalDelAlumno(c, sol.alumnoId))
          .map((c) => c.fecha_hora_inicio as number),
      )

      for (const f of solFranjas) {
        const choque = clasesReales.some((c) => {
          if (dowColombia(c.fecha_hora_inicio) !== f.dow) return false
          const horaInicioC = horaColombia(c.fecha_hora_inicio)
          const horaFinC = horaColombia(c.fecha_hora_fin)
          return haySolape(f.horaInicio, f.horaFin, horaInicioC, horaFinC)
        })
        if (choque) return { error: 'Alguno de los horarios ya está ocupado por otra clase', status: 409 }
      }

      const clasesGeneradas: string[] = []
      for (const f of solFranjas) {
        const ocurrencias = ocurrenciasSemanales(f.dow, f.horaInicio, f.horaFin, new Date(ahora), hasta)
        for (const oc of ocurrencias) {
          if (iniciosPropios.has(oc.inicio)) continue
          const claseRef = db.collection('clases').doc()
          tx.set(claseRef, {
            claseId: claseRef.id,
            catalogo_codigo: 'personalizada',
            nombre_clase: `Personalizada — ${nombreAlumno}`,
            instructor_id: sol.profesorId,
            nombre_instructor: nombreInstructor || undefined,
            sede: profesor.sede ?? alumno.sede ?? '',
            direccion: sol.direccion ?? null,
            fecha_hora_inicio: oc.inicio,
            fecha_hora_fin: oc.fin,
            cupo_maximo: cupoMaximo,
            estudiantes_inscritos: estudiantesInscritos,
            estado: 'programada',
            creadoEn: ahora,
            actualizadoEn: ahora,
          })
          clasesGeneradas.push(claseRef.id)
        }
      }

      if (clasesGeneradas.length > 0) {
        const nombreClase = `Personalizada — ${nombreAlumno}`
        tx.set(db.collection('mensajes').doc(canalGrupo(nombreClase)), {
          tipo: 'grupo',
          nombre: nombreClase,
          participantes: FieldValue.arrayUnion(...estudiantesInscritos, sol.profesorId),
          actualizadoEn: ahora,
        }, { merge: true })
      }

      tx.update(solRef, {
        estado: 'aceptada',
        respondidoEn: ahora,
        clasesGeneradas,
        rangoGeneradoHasta: hasta,
        mensajeProfesor,
      })

      const notifRef = db.collection('notificaciones').doc()
      tx.set(notifRef, notifPayload({
        destinatarioId: sol.alumnoId,
        tipo: 'clase_aceptada',
        titulo: 'Tu horario fue aceptado',
        mensaje: `${nombreInstructor || 'Tu profesor'} aceptó tu solicitud de clase personalizada.`,
        enlace: '/dashboard/asistencia',
        actorId: uid,
      }))

      return { ok: true as const, clasesCreadas: clasesGeneradas.length }
    })

    if ('error' in resultado) {
      log.info({ scope: 'personalizadas', event: 'aceptar_rechazado', ip, uid, solicitudId: id, motivo: resultado.error })
      return NextResponse.json({ error: resultado.error }, { status: resultado.status as number })
    }
    log.info({ scope: 'personalizadas', event: 'aceptada', ip, uid, solicitudId: id, clasesCreadas: resultado.clasesCreadas })
    return NextResponse.json({ ok: true, clasesCreadas: resultado.clasesCreadas })
  } catch (err: any) {
    if ((err?.code ?? '').startsWith('auth/')) {
      return NextResponse.json({ error: 'Token inválido o expirado' }, { status: 401 })
    }
    log.error({ scope: 'personalizadas', event: 'aceptar_error', ip, err })
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}
