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

    const body = await req.json() as { seleccion?: SeleccionPlan; renovarSuscripcionId?: string }
    const renovarId = typeof body?.renovarSuscripcionId === 'string' ? body.renovarSuscripcionId : null
    if (!renovarId && !body?.seleccion?.tipo) {
      return NextResponse.json({ error: 'Selección inválida' }, { status: 400 })
    }

    const db = getAdminDb()

    // Renovación: la selección (plan, grupo, frecuencia, coach…) se toma de
    // la suscripción previa guardada en el servidor, nunca del cliente — así
    // el alumno no vuelve a pasar por el wizard y no puede alterar el plan
    // renovado. El horario/dirección de los personalizados ya vive en su
    // solicitud aceptada (aprobarTransaccion extiende esas mismas clases).
    let seleccion = body.seleccion as SeleccionPlan
    let renovacionDe: string | null = null
    if (renovarId) {
      const suscSnap = await db.collection('suscripciones').doc(renovarId).get()
      const susc = suscSnap.data()
      if (!suscSnap.exists || !susc || susc.usuarioId !== uid) {
        return NextResponse.json({ error: 'Plan no encontrado' }, { status: 404 })
      }
      if (!susc.seleccion?.tipo || susc.estado === 'cancelada') {
        return NextResponse.json({ error: 'Este plan no se puede renovar automáticamente. Elige un plan nuevo.' }, { status: 409 })
      }

      // Solo se renueva cuando está por vencer, vencido o sin sesiones: antes
      // de eso el pago nuevo no suma al plan vigente y se perdería tiempo.
      const ahoraMs = Date.now()
      const vigente = susc.estado === 'activa'
        && (susc.fecha_vencimiento ?? 0) > ahoraMs + 7 * 86_400_000
        && (susc.seleccion?.tipo === 'virtual' || (susc.sesiones_restantes ?? 0) > 0)
      if (vigente) {
        return NextResponse.json({ error: 'Tu plan aún tiene días y sesiones disponibles. Podrás renovarlo cuando falten 7 días o menos.' }, { status: 409 })
      }

      // Grupos compartidos: solo quien compró (jefe) renueva el grupo.
      if (susc.grupoId) {
        const grupoSnap = await db.collection('grupos_personalizados').doc(susc.grupoId).get()
        if (grupoSnap.exists && grupoSnap.data()?.jefeId !== uid) {
          return NextResponse.json({ error: 'Solo quien adquirió el plan puede renovarlo' }, { status: 403 })
        }
      }

      // Personalizado: sin horario aceptado previo no hay clases que extender.
      if (susc.seleccion.tipo === 'personal') {
        const solSnap = await db.collection('solicitudes_personalizadas')
          .where('alumnoId', '==', uid)
          .where('estado', '==', 'aceptada')
          .limit(1)
          .get()
        if (solSnap.empty) {
          return NextResponse.json({ error: 'No encontramos un horario aceptado para renovar. Solicita tu horario de nuevo.' }, { status: 409 })
        }
      }

      seleccion = susc.seleccion as SeleccionPlan
      renovacionDe = renovarId
    }

    // Evita duplicar el cobro: una sola transacción pendiente por alumno.
    const pendienteSnap = await db.collection('transacciones')
      .where('usuarioId', '==', uid)
      .where('estado', '==', 'pendiente')
      .limit(1)
      .get()
    if (renovacionDe && !pendienteSnap.empty) {
      return NextResponse.json({ error: 'Ya tienes un pago pendiente de revisión' }, { status: 409 })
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
      ...(renovacionDe ? { renovacion: true, suscripcionRenovadaId: renovacionDe } : {}),
    })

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
