// ============================================================
// POST /api/virtual/acceso
// Recalcula usuarios/{uid}.accesoVirtual de QUIEN LLAMA a partir de sus
// suscripciones (ver lib/virtual/acceso.ts). aprobarTransaccion() y
// actualizarSuscripcionAdmin() ya lo escriben; esta ruta cubre los planes
// virtuales aprobados antes de que existiera el campo, que si no quedarían
// sin biblioteca, Aula ni marcas hasta la próxima renovación. La llama
// useAccesoVirtual cuando el plan vigente vence después de `hasta`.
// Sin body: solo toca el perfil propio, y el valor sale de campos que el
// alumno no puede escribir (firestore.rules).
// ============================================================

import { NextRequest, NextResponse } from 'next/server'
import { getAdminAuth, getAdminDb } from '@/lib/admin'
import { rateLimit, clientIp } from '@/lib/ratelimit'
import { log } from '@/lib/logger'
import { calcularAccesoVirtual } from '@/lib/virtual/acceso'
import type { Usuario } from '@/lib/types'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  const ip = clientIp(req)
  const limited = rateLimit(req, 'virtual:acceso', { max: 10, windowMs: 60_000 })
  if (limited) {
    log.warn({ scope: 'virtual', event: 'rate_limited', ip })
    return limited
  }

  try {
    const token = req.headers.get('authorization')?.replace('Bearer ', '')
    if (!token) return NextResponse.json({ error: 'Sin autorización' }, { status: 401 })
    const { uid } = await getAdminAuth().verifyIdToken(token)

    const db = getAdminDb()
    const ref = db.collection('usuarios').doc(uid)
    const accesoVirtual = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref)
      if (!snap.exists) return null
      const usuario = snap.data() as Usuario
      const previo = usuario.accesoVirtual ?? null
      const calculado = calcularAccesoVirtual(usuario)
      if (calculado?.hasta === previo?.hasta) return previo
      // El nombre del ranking lo fija el admin al aprobar: quien llama no lo refresca.
      const nuevo = calculado && previo?.nombre ? { ...calculado, nombre: previo.nombre } : calculado
      tx.update(ref, { accesoVirtual: nuevo })
      return nuevo
    })
    return NextResponse.json({ ok: true, accesoVirtual })
  } catch (err: any) {
    if ((err?.code ?? '').startsWith('auth/')) {
      return NextResponse.json({ error: 'Token inválido o expirado' }, { status: 401 })
    }
    log.error({ scope: 'virtual', event: 'acceso_error', ip, err })
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 })
  }
}
