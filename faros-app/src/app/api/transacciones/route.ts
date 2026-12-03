// ============================================================
// POST /api/transacciones
// Crea una solicitud de plan en Firestore usando Admin SDK.
// El precio se calcula en el servidor — el cliente nunca declara el monto.
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { getAdminAuth, getAdminDb } from '@/lib/admin'
import { calcularPrecio, resumenPlan, TARIFAS_FALLBACK } from '@/lib/planes'
import type { SeleccionPlan } from '@/lib/planes'
import type { Tarifas } from '@/lib/types'
import { rateLimit, clientIp } from '@/lib/ratelimit'
import { log } from '@/lib/logger'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  const ip = clientIp(req)
  // 10 solicitudes por IP por minuto — un alumno legítimo hace 1 cada tanto
  const limited = rateLimit(req, 'transacciones', { max: 10, windowMs: 60_000 })
  if (limited) {
    log.warn({ scope: 'transacciones', event: 'rate_limited', ip })
    return limited
  }

  try {
    const token = req.headers.get('authorization')?.replace('Bearer ', '')
    if (!token) {
      return NextResponse.json({ error: 'Sin autorización' }, { status: 401 })
    }

    const decoded = await getAdminAuth().verifyIdToken(token)
    const uid = decoded.uid

    const body = await req.json() as {
      seleccion?: SeleccionPlan
      renovarSuscripcionId?: string
      solicitudId?: string
    }
    const renovarId = typeof body?.renovarSuscripcionId === 'string' ? body.renovarSuscripcionId : null
    const solicitudIdBody = typeof body?.solicitudId === 'string' ? body.solicitudId : null
    if (!renovarId && !solicitudIdBody && !body?.seleccion?.tipo) {
      return NextResponse.json({ error: 'Selección inválida' }, { status: 400 })
    }

    const db = getAdminDb()

    // Si ya tiene una transacción pendiente SIN comprobante, reutilizarla de
    // forma idempotente para no bloquear al alumno si recargó o reintentó.
    // Solo bloqueamos si ya subió comprobante y está en revisión de admin.
    const pendienteSnap = await db.collection('transacciones')
      .where('usuarioId', '==', uid)
      .where('estado', '==', 'pendiente')
      .limit(1)
      .get()
    if (!pendienteSnap.empty) {
      const pendDoc = pendienteSnap.docs[0]
      const pend = pendDoc.data()
      if (pend.comprobante_url) {
        return NextResponse.json({ error: 'Ya tienes un comprobante en revisión por administración' }, { status: 409 })
      }
      if (renovarId && pend.suscripcionRenovadaId === renovarId) {
        return NextResponse.json({ transaccionId: pendDoc.id })
      }
      if (solicitudIdBody && pend.solicitudId === solicitudIdBody) {
        return NextResponse.json({ transaccionId: pendDoc.id })
      }
    }

    let seleccion = body.seleccion as SeleccionPlan
    let renovacionDe: string | null = null
    let solicitudVinculada: string | null = null

    // Reintentar pago de una solicitud personalizada con horario ya aceptado
    // cuya transacción previa fue rechazada (ej. comprobante ilegible).
    if (solicitudIdBody) {
      const solSnap = await db.collection('solicitudes_personalizadas').doc(solicitudIdBody).get()
      const sol = solSnap.data()
      if (!solSnap.exists || !sol || sol.alumnoId !== uid) {
        return NextResponse.json({ error: 'Solicitud no encontrada' }, { status: 404 })
      }
      if (sol.estado !== 'horario_aceptado') {
        return NextResponse.json({ error: 'Esta solicitud no está lista para pago' }, { status: 409 })
      }
      if (!sol.seleccion?.tipo) {
        return NextResponse.json({ error: 'La solicitud no tiene selección de plan asociada' }, { status: 409 })
      }
      seleccion = sol.seleccion as SeleccionPlan
      solicitudVinculada = solicitudIdBody
    }

    // Renovación directa: toma la selección exacta de la suscripción previa
    // (plan, sede, grupo, frecuencia, horario y dirección) sin volver a pedir
    // nada al alumno ni bloquear por ventana de 7 días (aprobarTransaccion
    // suma los días sobre su vencimiento vigente).
    if (renovarId) {
      const suscSnap = await db.collection('suscripciones').doc(renovarId).get()
      const susc = suscSnap.data()
      if (!suscSnap.exists || !susc || susc.usuarioId !== uid) {
        return NextResponse.json({ error: 'Plan no encontrado' }, { status: 404 })
      }
      if (!susc.seleccion?.tipo || susc.estado === 'cancelada') {
        return NextResponse.json({ error: 'Este plan no se puede renovar automáticamente. Elige un plan nuevo.' }, { status: 409 })
      }

      // Grupos compartidos: solo quien compró (jefe) renueva el grupo.
      if (susc.grupoId && susc.seleccion.tipo === 'personal') {
        const grupoSnap = await db.collection('grupos_personalizados').doc(susc.grupoId).get()
        if (grupoSnap.exists && grupoSnap.data()?.jefeId !== uid) {
          return NextResponse.json({ error: 'Solo quien adquirió el plan puede renovarlo' }, { status: 403 })
        }
      }

      let selRenovada: Record<string, any> = { ...susc.seleccion }
      if (susc.seleccion.tipo === 'personal' && (!selRenovada.franjas || !selRenovada.profesorId)) {
        const solSnap = await db.collection('solicitudes_personalizadas')
          .where('alumnoId', '==', uid)
          .where('estado', '==', 'aceptada')
          .orderBy('respondidoEn', 'desc')
          .limit(1)
          .get()
        if (!solSnap.empty) {
          const sol = solSnap.docs[0].data()
          selRenovada = {
            ...selRenovada,
            profesorId: sol.profesorId ?? selRenovada.profesorId ?? null,
            franjas: sol.franjas ?? selRenovada.franjas ?? [],
            direccion: sol.direccion ?? selRenovada.direccion ?? '',
          }
        }
      }

      seleccion = selRenovada as SeleccionPlan
      renovacionDe = renovarId
    }

    const userSnap = await db.collection('usuarios').doc(uid).get()
    if (!userSnap.exists) {
      return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 })
    }
    const u = userSnap.data()!
    if (u.rol !== 'estudiante') {
      return NextResponse.json({ error: 'Solo estudiantes pueden solicitar planes' }, { status: 403 })
    }
    if (u.activo === false) {
      return NextResponse.json({ error: 'Tu cuenta está suspendida' }, { status: 403 })
    }

    const tarifasSnap = await db.collection('tarifas').doc('actual').get()
    const tarifas = tarifasSnap.exists ? (tarifasSnap.data() as Tarifas) : TARIFAS_FALLBACK

    let precio = calcularPrecio(seleccion, tarifas)
    let nombrePlantilla: string | null = null

    if (seleccion.tipo === 'plantilla' && seleccion.planId) {
      const planSnap = await db.collection('planes').doc(seleccion.planId).get()
      if (planSnap.exists) {
        const p = planSnap.data() as any
        precio = {
          disponible: true,
          total: p.precio_total,
          porPersona: null,
          personas: 1,
          detalleFrecuencia: `${p.sesiones_incluidas} sesiones totales`,
        }
        nombrePlantilla = p.nombre ?? null
      }
    }

    const resumen = resumenPlan(seleccion)
    const now = Date.now()

    const ref = db.collection('transacciones').doc()
    await ref.set({
      transaccionId: ref.id,
      usuarioId: uid,
      nombre_usuario: `${u.nombres} ${u.apellidos}`,
      seleccion,
      nombre_plan: nombrePlantilla ?? resumen.titulo,
      planId: seleccion.planId ?? '',
      monto: precio.disponible ? precio.total : 0,
      monto_disponible: precio.disponible,
      estado: 'pendiente',
      comprobante_url: null,
      fecha_solicitud: now,
      creadoEn: now,
      ...(solicitudVinculada ? { solicitudId: solicitudVinculada } : {}),
      ...(renovacionDe ? { renovacion: true, suscripcionRenovadaId: renovacionDe } : {}),
    })

    if (solicitudVinculada) {
      await db.collection('solicitudes_personalizadas').doc(solicitudVinculada).update({
        transaccionId: ref.id,
      })
    }

    log.info({
      scope: 'transacciones', event: renovacionDe ? 'renovacion_creada' : 'creada', ip, uid,
      transaccionId: ref.id,
      monto_disponible: precio.disponible,
      monto: precio.disponible ? precio.total : 0,
    })
    return NextResponse.json({ transaccionId: ref.id })
  } catch (err: any) {
    const code: string = err?.code ?? ''
    if (code.startsWith('auth/')) {
      return NextResponse.json({ error: 'Token inválido o expirado' }, { status: 401 })
    }
    log.error({ scope: 'transacciones', event: 'internal_error', ip, err })
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}
