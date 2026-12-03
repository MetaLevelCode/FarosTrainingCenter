// ============================================================
// FAROS — Firestore helpers
// Carga diferida del SDK (mismo patrón que lib/firebase.ts).
// Todos los helpers son async y usan getFirebase() internamente.
// ============================================================

import { getFirebase } from './firebase'
import { notifPayload } from './notificaciones'
import type {
  Usuario, Catalogo, Plan, Suscripcion, Transaccion,
  Clase, Asistencia, Movimiento, Categoria, UserRole,
  Sede, Grupo, Tarifas, RutinaVirtual, SesionVirtual,
  Sugerencia, PerfilPublico, SuscripcionActiva, FranjaDisponibilidad, MarcaRm, UnidadRm,
} from './types'

// ── Utilidades internas ──────────────────────────────────────

function docToId<T extends object>(snap: any): T {
  // snap.id (el path real del doc) siempre debe ganar sobre cualquier
  // campo `id` guardado dentro de los datos — por eso va al final del spread.
  return { ...snap.data(), id: snap.id } as T
}

// ── usuarios ─────────────────────────────────────────────────

/**
 * Usuario usa `uid` (no `id`) como su campo de identidad, y el whitelist
 * de creación en firestore.rules NO permite guardar `uid` dentro de los
 * datos del doc — solo vive como el path (usuarios/{uid}). docToId no lo
 * sabe (solo fija `id`), así que sin esto `uid` queda undefined para
 * TODO usuario real, y cualquier .find(x => x.uid === uid) hace match
 * con el primer usuario de la lista en vez del correcto.
 */
function docToUsuario(snap: any): Usuario {
  return { ...snap.data(), uid: snap.id } as Usuario
}

export async function getUsuario(uid: string): Promise<Usuario | null> {
  const [{ db }, { doc, getDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const snap = await getDoc(doc(db, 'usuarios', uid))
  return snap.exists() ? docToUsuario(snap) : null
}

export async function getUsuarios(filtroRol?: UserRole): Promise<Usuario[]> {
  const [{ db }, { collection, query, where, getDocs, orderBy }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const col = collection(db, 'usuarios')
  const q = filtroRol
    ? query(col, where('rol', '==', filtroRol), orderBy('apellidos'))
    : query(col, orderBy('apellidos'))
  const snap = await getDocs(q)
  return snap.docs.map(docToUsuario)
}

export async function setUsuarioActivo(uid: string, activo: boolean): Promise<void> {
  const [{ db }, { doc, updateDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  // Guardamos estado en un campo `activo` booleano
  await updateDoc(doc(db, 'usuarios', uid), { activo })
}

/**
 * Lista pública de profesores (nombres/apellidos/rol, sin PII) para el
 * wizard de inscripción abierto a invitados — ver `perfiles_publicos/{uid}`
 * en firestore.rules. A diferencia de getUsuarios('profesor'), esta
 * colección sí es legible sin sesión iniciada.
 */
export async function getPerfilesPublicos(): Promise<PerfilPublico[]> {
  const [{ db }, { collection, query, orderBy, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const q = query(collection(db, 'perfiles_publicos'), orderBy('apellidos'))
  const snap = await getDocs(q)
  return snap.docs.map((d) => ({ ...d.data(), uid: d.id }) as PerfilPublico)
}

/** Guarda solo el link de Storage — la imagen ya vive comprimida ahí, nunca en Firestore. */
export async function updateFotoPerfil(uid: string, url: string): Promise<void> {
  const [{ db }, { doc, updateDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await updateDoc(doc(db, 'usuarios', uid), { foto_perfil: url })
}

export async function actualizarDisponibilidadProfesor(
  uid: string,
  disponibilidad: FranjaDisponibilidad[],
): Promise<void> {
  const [{ db }, { doc, updateDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await updateDoc(doc(db, 'usuarios', uid), {
    disponibilidadPersonal: disponibilidad,
  })
}

// ── catalogo ─────────────────────────────────────────────────

export async function getCatalogo(): Promise<Catalogo[]> {
  const [{ db }, { collection, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const snap = await getDocs(collection(db, 'catalogo'))
  return snap.docs.map(docToId<Catalogo>)
}

// ── planes ───────────────────────────────────────────────────

export async function getPlanes(soloActivos = true): Promise<Plan[]> {
  const [{ db }, { collection, query, where, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const col = collection(db, 'planes')
  const q = soloActivos ? query(col, where('estado', '==', true)) : query(col)
  const snap = await getDocs(q)
  return snap.docs.map(docToId<Plan>)
}

export async function getPlan(planId: string): Promise<Plan | null> {
  const [{ db }, { doc, getDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const snap = await getDoc(doc(db, 'planes', planId))
  return snap.exists() ? docToId<Plan>(snap) : null
}

// ── suscripciones ────────────────────────────────────────────

export async function getSuscripcionesUsuario(usuarioId: string): Promise<Suscripcion[]> {
  const [{ db }, { collection, query, where, getDocs, orderBy }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const q = query(
    collection(db, 'suscripciones'),
    where('usuarioId', '==', usuarioId),
    orderBy('creadoEn', 'desc'),
  )
  const snap = await getDocs(q)
  return snap.docs.map(docToId<Suscripcion>)
}

/**
 * Permite a un administrador modificar la fecha de vencimiento, sesiones restantes
 * y estado de una suscripción activa/vencida directamente desde el panel de administración.
 * Sincroniza atómicamente:
 * 1. suscripciones/{suscripcionId}
 * 2. usuarios/{usuarioId}.suscripcionesActivas[suscripcionId] (y suscripcionActiva legacy)
 * 3. grupos_personalizados/{grupoId} si el plan tiene un grupo asociado
 */
export async function actualizarSuscripcionAdmin(params: {
  usuarioId: string
  suscripcionId: string
  fechaVencimiento: number
  sesionesRestantes?: number
  estado?: 'activa' | 'vencida'
}): Promise<void> {
  const [{ db }, { doc, getDoc, writeBatch }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])

  const { usuarioId, suscripcionId, fechaVencimiento, sesionesRestantes, estado } = params
  const now = Date.now()
  const nuevoEstado = estado ?? (fechaVencimiento > now ? 'activa' : 'vencida')

  const batch = writeBatch(db)

  // 1. suscripciones/{suscripcionId}
  const suscRef = doc(db, 'suscripciones', suscripcionId)
  const suscSnap = await getDoc(suscRef)

  const updateSuscPayload: Record<string, any> = {
    fecha_vencimiento: fechaVencimiento,
    estado: nuevoEstado,
    actualizadoEn: now,
  }
  if (typeof sesionesRestantes === 'number') {
    updateSuscPayload.sesiones_restantes = sesionesRestantes
  }
  if (suscSnap.exists()) {
    batch.update(suscRef, updateSuscPayload)
  }

  // 2. usuarios/{usuarioId}
  const userRef = doc(db, 'usuarios', usuarioId)
  const userSnap = await getDoc(userRef)
  if (userSnap.exists()) {
    const userData = userSnap.data()
    const updateUserPayload: Record<string, any> = {}

    const entryExistente = userData.suscripcionesActivas?.[suscripcionId]
    if (entryExistente) {
      updateUserPayload[`suscripcionesActivas.${suscripcionId}.fechaVencimiento`] = fechaVencimiento
      updateUserPayload[`suscripcionesActivas.${suscripcionId}.estado`] = nuevoEstado
      if (typeof sesionesRestantes === 'number') {
        updateUserPayload[`suscripcionesActivas.${suscripcionId}.sesionesRestantes`] = sesionesRestantes
      }
    }

    if (userData.suscripcionActiva?.suscripcionId === suscripcionId) {
      updateUserPayload['suscripcionActiva.fechaVencimiento'] = fechaVencimiento
      updateUserPayload['suscripcionActiva.estado'] = nuevoEstado
      if (typeof sesionesRestantes === 'number') {
        updateUserPayload['suscripcionActiva.sesionesRestantes'] = sesionesRestantes
      }
    }

    if (!entryExistente && suscSnap.exists()) {
      const sData = suscSnap.data()
      const nuevaEntrada: SuscripcionActiva = {
        suscripcionId,
        planId: sData.planId ?? '',
        nombrePlan: sData.nombre_plan ?? 'Plan',
        sesionesRestantes: typeof sesionesRestantes === 'number' ? sesionesRestantes : (sData.sesiones_restantes ?? 0),
        sesionesCompradas: sData.sesiones_compradas ?? 0,
        fechaVencimiento,
        estado: nuevoEstado,
        tipo: sData.seleccion?.tipo,
        grupoId: sData.grupoId ?? null,
      }
      updateUserPayload[`suscripcionesActivas.${suscripcionId}`] = nuevaEntrada
      if (!userData.suscripcionActiva || userData.suscripcionActiva.suscripcionId === suscripcionId) {
        updateUserPayload.suscripcionActiva = nuevaEntrada
      }
    }

    // Zona Virtual: extender, acortar o vencer un plan cambia lo que dejan
    // hacer las reglas (usuarios/{uid}.accesoVirtual).
    const { calcularAccesoVirtual } = await import('./virtual/acceso')
    const entradaFinal = entryExistente
      ? { ...entryExistente, fechaVencimiento, estado: nuevoEstado }
      : updateUserPayload[`suscripcionesActivas.${suscripcionId}`]
    const acceso = calcularAccesoVirtual({
      ...userData,
      suscripcionesActivas: { ...userData.suscripcionesActivas, ...(entradaFinal && { [suscripcionId]: entradaFinal }) },
    })
    const accesoPrevio = userData.accesoVirtual ?? null
    if (acceso?.hasta !== accesoPrevio?.hasta || acceso?.nombre !== accesoPrevio?.nombre) {
      updateUserPayload.accesoVirtual = acceso
    }

    if (Object.keys(updateUserPayload).length > 0) {
      batch.update(userRef, updateUserPayload)
    }

    const grupoId = entryExistente?.grupoId ?? suscSnap.data()?.grupoId
    if (grupoId) {
      const grupoRef = doc(db, 'grupos_personalizados', grupoId)
      batch.update(grupoRef, {
        fechaVencimiento,
        actualizadoEn: now,
      })
    }
  }

  await batch.commit()
}

// ── transacciones ────────────────────────────────────────────

export async function getTransacciones(estado?: Transaccion['estado']): Promise<Transaccion[]> {
  const [{ db }, { collection, query, where, getDocs, orderBy }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const col = collection(db, 'transacciones')
  const q = estado
    ? query(col, where('estado', '==', estado), orderBy('creadoEn', 'desc'))
    : query(col, orderBy('creadoEn', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map(docToId<Transaccion>)
}

/**
 * Aprueba una transacción usando el precio y la selección CONGELADOS
 * en la propia tx (lo que vio el alumno en el wizard). Ya no depende
 * de la colección planes/ — el admin no elige plantilla.
 *
 * Opcionalmente el admin puede overridear el monto (descuento acordado).
 */
// Alfabeto sin caracteres ambiguos (sin 0/O, 1/I) para códigos de grupo
// legibles al dictarlos por teléfono/whatsapp.
const ALFABETO_CODIGO_GRUPO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function generarCodigoGrupo(): string {
  let codigo = ''
  for (let i = 0; i < 6; i++) {
    codigo += ALFABETO_CODIGO_GRUPO[Math.floor(Math.random() * ALFABETO_CODIGO_GRUPO.length)]
  }
  return codigo
}

export async function aprobarTransaccion(
  transaccionId: string,
  adminUid: string,
  opts?: { montoOverride?: number; diasOverride?: number; fechaVencimientoOverride?: number },
): Promise<void> {
  const [{ db }, { doc, collection, runTransaction, deleteField }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const { sesionesDelPlan, duracionDiasDelPlan, resumenPlan, PERSONALES } = await import('./planes')
  const { claveModalidadActiva, vencimientoSuscripcionMs } = await import('./types')
  const { calcularAccesoVirtual } = await import('./virtual/acceso')

  let selAprobada: import('./planes').SeleccionPlan | undefined
  let usuarioIdAprobado = ''
  let fechaVencimientoNueva = 0
  let solicitudIdVinculada: string | null = null
  let suscripcionIdNueva = ''

  await runTransaction(db, async (tx) => {
    const txRef = doc(db, 'transacciones', transaccionId)
    const txSnap = await tx.get(txRef)
    if (!txSnap.exists()) throw new Error('Transacción no encontrada')
    const t = txSnap.data() as Transaccion
    if (t.estado !== 'pendiente') throw new Error('La transacción ya fue procesada')
    if (!t.seleccion) throw new Error('La transacción no tiene selección de plan')

    const sel = t.seleccion
    const now = Date.now()

    // Plantilla (Plan Especial): sesionesDelPlan/duracionDiasDelPlan no
    // conocen la plantilla real (son stubs para este tipo) — hay que leer
    // el doc de planes/ antes de cualquier escritura (regla de las
    // transacciones de Firestore, igual que la lectura del profesor de
    // abajo).
    interface PlantillaData { nombre?: string; sesiones_incluidas?: number; duracion_dias?: number }
    let plantilla: PlantillaData | null = null
    if (sel.tipo === 'plantilla' && sel.planId) {
      const planSnap = await tx.get(doc(db, 'planes', sel.planId))
      if (planSnap.exists()) plantilla = planSnap.data() as PlantillaData
    }

    const sesionesBase = plantilla?.sesiones_incluidas ?? sesionesDelPlan(sel)
    const dias = opts?.diasOverride ?? plantilla?.duracion_dias ?? duracionDiasDelPlan(sel)
    const monto = Number.isFinite(opts?.montoOverride) ? (opts!.montoOverride as number) : t.monto
    const resumen = resumenPlan(sel)
    const nombrePlan = plantilla?.nombre ?? t.nombre_plan ?? resumen.titulo

    // Lectura del alumno ANTES de cualquier escritura para tener su nombre y datos actualizados
    const usuarioSnap = await tx.get(doc(db, 'usuarios', t.usuarioId))
    const usuarioActual = usuarioSnap.exists() ? usuarioSnap.data() : null
    const nombreAlumno = (
      usuarioActual ? `${usuarioActual.nombres ?? ''} ${usuarioActual.apellidos ?? ''}`.trim() : ''
    ) || t.nombre_usuario?.trim() || 'Alumno'

    // Lectura del profesor asignado ANTES de cualquier escritura — las
    // transacciones de Firestore exigen que todos los get() vayan primero.
    let nombreProfesorVirtual = ''
    if (sel.tipo === 'virtual' && sel.profesorVirtualId) {
      const profSnap = await tx.get(doc(db, 'usuarios', sel.profesorVirtualId))
      if (profSnap.exists()) {
        const p = profSnap.data()
        nombreProfesorVirtual = `${p.nombres ?? ''} ${p.apellidos ?? ''}`.trim()
      }
    }
    // Plan Virtual: firestore.rules lee usuarios/{uid}.accesoVirtual, que se
    // recalcula abajo con este plan incluido. Reusa el perfil ya leído arriba
    // (usuarioActual): en una transacción todas las lecturas van antes de escribir.
    const alumnoVirtual = sel.tipo === 'virtual' ? (usuarioActual ?? {}) : null

    // Modalidades personales "por persona" (pareja/familia/reducido) y
    // Vacaciones comparten un grupo con código — ver
    // grupos_personalizados/{codigo}. Toda lectura va ANTES de cualquier
    // escritura (regla de las transacciones de Firestore), por eso este
    // bloque vive acá.
    const subPersonal = sel.tipo === 'personal' && sel.personalId
      ? PERSONALES.find((p) => p.id === sel.personalId)
      : null
    const esModalidadGrupal = !!subPersonal?.porPersona && subPersonal.personasMax > 1
    const esPlanGrupal = esModalidadGrupal || sel.tipo === 'vacaciones'

    let grupoRef: ReturnType<typeof doc> | null = null
    let grupoEsNuevo = false

    const entradasActuales: Record<string, any> = usuarioActual?.suscripcionesActivas ?? {}

    if (esPlanGrupal) {
      const mismaSubModalidad = Object.values(entradasActuales).find((s: any) =>
        s?.esJefeGrupo && s?.grupoId
        && (sel.tipo === 'vacaciones' ? s.tipo === 'vacaciones' : (s.tipo === 'personal' && s.personalId === sel.personalId)))
      const grupoIdActual = mismaSubModalidad
        ? (mismaSubModalidad as any).grupoId
        : (usuarioActual?.suscripcionActiva?.esJefeGrupo ? usuarioActual.suscripcionActiva.grupoId : null)

      if (grupoIdActual) {
        const existenteRef = doc(db, 'grupos_personalizados', grupoIdActual)
        const existenteSnap = await tx.get(existenteRef)
        if (existenteSnap.exists()) grupoRef = existenteRef
      }

      if (!grupoRef) {
        for (let intento = 0; intento < 5; intento++) {
          const candidatoRef = doc(db, 'grupos_personalizados', generarCodigoGrupo())
          const candidatoSnap = await tx.get(candidatoRef)
          if (!candidatoSnap.exists()) {
            grupoRef = candidatoRef
            grupoEsNuevo = true
            break
          }
        }
        if (!grupoRef) throw new Error('No se pudo generar un código de grupo único, intenta de nuevo')
      }
    }

    // Detectar suscripciones previas de esta misma modalidad (o la indicada en
    // t.suscripcionRenovadaId) ANTES de cualquier escritura para:
    //  1) extender la fecha de vencimiento sin perder días vigentes restantes,
    //  2) arrastrar sesiones vigentes si aún no había vencido, y
    //  3) cerrar/reemplazar la entrada vieja en suscripcionesActivas sin dejar duplicados.
    const claveNueva = claveModalidadActiva({
      tipo: sel.tipo ?? undefined,
      personalId: sel.tipo === 'personal' ? sel.personalId : null,
      combinacionId: sel.tipo === 'personal' ? sel.combinacionId : null,
      grupoId: grupoRef?.id ?? (sel.tipo === 'grupal' || sel.tipo === 'conjunto' ? sel.grupoId : null),
      planId: t.planId ?? '',
      nombrePlan,
    })

    const idsPreviosSet = new Set<string>()
    if (t.suscripcionRenovadaId) idsPreviosSet.add(t.suscripcionRenovadaId)
    for (const [idPrev, entry] of Object.entries(entradasActuales)) {
      if (!entry) continue
      const claveEntry = claveModalidadActiva({
        tipo: entry.tipo,
        personalId: entry.personalId ?? null,
        combinacionId: entry.combinacionId ?? null,
        grupoId: entry.grupoId ?? null,
        planId: entry.planId ?? '',
        nombrePlan: entry.nombrePlan ?? '',
      })
      if (claveEntry === claveNueva) idsPreviosSet.add(idPrev)
    }
    if (usuarioActual?.suscripcionActiva?.suscripcionId) {
      const leg = usuarioActual.suscripcionActiva
      const claveLeg = claveModalidadActiva({
        tipo: leg.tipo,
        personalId: leg.personalId ?? null,
        combinacionId: leg.combinacionId ?? null,
        grupoId: leg.grupoId ?? null,
        planId: leg.planId ?? '',
        nombrePlan: leg.nombrePlan ?? '',
      })
      if (claveLeg === claveNueva) idsPreviosSet.add(leg.suscripcionId)
    }

    const idsPrevios = [...idsPreviosSet]
    const prevSnaps = await Promise.all(idsPrevios.map((idPrev) => tx.get(doc(db, 'suscripciones', idPrev))))

    let maxVencimientoPrevio = 0
    let sesionesVigentesPrevias = 0
    for (const idPrev of idsPrevios) {
      const mem = entradasActuales[idPrev]
      if (mem) {
        const vMs = vencimientoSuscripcionMs(mem.fechaVencimiento)
        if (vMs > maxVencimientoPrevio) maxVencimientoPrevio = vMs
      }
    }
    for (const pSnap of prevSnaps) {
      if (!pSnap.exists()) continue
      const pData = pSnap.data()
      if (pData.estado === 'cancelada') continue
      const vMs = vencimientoSuscripcionMs(pData.fecha_vencimiento)
      if (vMs > maxVencimientoPrevio) maxVencimientoPrevio = vMs
      if (pData.estado === 'activa' && vMs > now) {
        sesionesVigentesPrevias = Math.max(sesionesVigentesPrevias, Number(pData.sesiones_restantes) || 0)
      }
    }

    const esRenovacionEfectiva = Boolean(t.renovacion || idsPrevios.length > 0)
    const baseVencimiento = maxVencimientoPrevio > now ? maxVencimientoPrevio : now
    const fechaVencimiento = opts?.fechaVencimientoOverride ?? (baseVencimiento + dias * 86_400_000)
    const sesionesExtra = (sel.tipo !== 'virtual' && maxVencimientoPrevio > now) ? sesionesVigentesPrevias : 0
    const sesiones = sesionesBase + sesionesExtra

    // 1. Crear suscripción (y cerrar las previas de la misma modalidad)
    const suscRef = doc(collection(db, 'suscripciones'))
    for (const pSnap of prevSnaps) {
      if (pSnap.exists() && pSnap.data().estado === 'activa') {
        tx.update(pSnap.ref, {
          estado: 'vencida',
          renovadaPor: suscRef.id,
          actualizadoEn: now,
        })
      }
    }

    tx.set(suscRef, {
      suscripcionId: suscRef.id,
      usuarioId: t.usuarioId,
      planId: t.planId ?? '',
      nombre_plan: nombrePlan,
      sesiones_compradas: sesiones,
      sesiones_restantes: sesiones,
      fecha_compra: now,
      fecha_vencimiento: fechaVencimiento,
      estado: 'activa',
      seleccion: sel,
      monto_pagado: monto,
      grupoId: grupoRef?.id ?? null,
      ...(esRenovacionEfectiva ? { renovacion: true } : {}),
      creadoEn: now,
    })

    // 1b. Crear o extender el grupo compartido (pareja/familia/reducido, o Vacaciones)
    const personasMaxGrupo = sel.tipo === 'vacaciones' ? sel.ninos : sel.personas
    if (esPlanGrupal && grupoRef) {
      if (grupoEsNuevo) {
        tx.set(grupoRef, {
          codigo: grupoRef.id,
          jefeId: t.usuarioId,
          tipo: sel.tipo === 'vacaciones' ? 'vacaciones' : 'personal',
          personalId: sel.tipo === 'personal' ? sel.personalId : null,
          personasMax: personasMaxGrupo,
          miembros: [
            sel.tipo === 'vacaciones'
              ? { uid: t.usuarioId, nombre: t.nombre_usuario ?? '', ninos: sel.ninos }
              : { uid: t.usuarioId, nombre: t.nombre_usuario ?? '' },
          ],
          miembrosIds: [t.usuarioId],
          suscripcionId: suscRef.id,
          fechaVencimiento,
          estado: 'activo',
          creadoEn: now,
          actualizadoEn: now,
        })
      } else {
        // Renovación: se extiende el mismo grupo sin tocar `miembros`.
        tx.update(grupoRef, {
          personalId: sel.tipo === 'personal' ? sel.personalId : null,
          personasMax: personasMaxGrupo,
          suscripcionId: suscRef.id,
          fechaVencimiento,
          estado: 'activo',
          actualizadoEn: now,
        })
      }
    }

    // 2. Actualizar transacción
    tx.update(txRef, {
      estado: 'aprobada',
      fecha_revision: now,
      adminQueAprobo: adminUid,
      monto,  // registra el monto real (útil si hubo override)
      suscripcionCreada: { suscripcionId: suscRef.id, fechaActivacion: now },
    })

    // 3. Actualizar usuario.suscripcionActiva/suscripcionesActivas reemplazando
    // cualquier periodo viejo de esta misma modalidad para no acumular duplicados.
    const grupoIdDenorm = grupoRef?.id ?? ((sel.tipo === 'grupal' || sel.tipo === 'conjunto') ? sel.grupoId : null)
    const entradaSuscripcion = {
      suscripcionId: suscRef.id,
      planId: t.planId ?? '',
      nombrePlan,
      sesionesRestantes: sesiones,
      sesionesCompradas: sesiones,
      fechaVencimiento,
      estado: 'activa' as const,
      tipo: sel.tipo,
      combinacionId: sel.tipo === 'personal' ? sel.combinacionId : null,
      personalId: sel.tipo === 'personal' ? sel.personalId : null,
      personas: sel.tipo === 'personal' ? sel.personas : null,
      week: sel.tipo === 'personal' ? sel.week : null,
      ninos: sel.tipo === 'vacaciones' ? sel.ninos : null,
      grupoId: grupoIdDenorm,
      esJefeGrupo: esPlanGrupal,
    }

    const borradosPrevios: Record<string, any> = {}
    const mapaSinPrevios: Record<string, any> = { ...entradasActuales }
    for (const idPrev of idsPrevios) {
      if (idPrev !== suscRef.id && entradasActuales[idPrev]) {
        borradosPrevios[`suscripcionesActivas.${idPrev}`] = deleteField()
        delete mapaSinPrevios[idPrev]
      }
    }
    mapaSinPrevios[suscRef.id] = entradaSuscripcion

    tx.update(doc(db, 'usuarios', t.usuarioId), {
      ...borradosPrevios,
      suscripcionActiva: entradaSuscripcion,
      [`suscripcionesActivas.${suscRef.id}`]: entradaSuscripcion,
      ...(alumnoVirtual && {
        accesoVirtual: calcularAccesoVirtual({
          ...alumnoVirtual,
          suscripcionesActivas: mapaSinPrevios,
        }),
      }),
    })

    // 4. Crear movimiento de ingreso enriquecido con datos del alumno y contexto
    const movRef = doc(collection(db, 'movimientos'))
    const esPersonalizada = !!t.solicitudId || sel.tipo === 'personal'
    const contextoAprobacion = esRenovacionEfectiva
      ? `Renovación de plan (${nombrePlan}) para ${nombreAlumno}`
      : esPersonalizada
        ? `Aprobación de plan personalizado (${nombrePlan}) para ${nombreAlumno}`
        : `Aprobación de suscripción (${nombrePlan}) para ${nombreAlumno}`

    tx.set(movRef, {
      movimientoId: movRef.id,
      tipo: 'ingreso',
      monto,
      categoriaId: 'planes',
      categoriaNombre: 'Planes',
      descripcion: `${nombrePlan} — ${nombreAlumno}`,
      contexto: contextoAprobacion,
      fecha: t.fecha_comprobante ?? now,
      origen: 'transaccion_aprobada',
      transaccionId,
      usuarioId: t.usuarioId,
      nombreUsuario: nombreAlumno,
      planNombre: nombrePlan,
      solicitudId: t.solicitudId ?? null,
      comprobanteUrl: t.comprobante_url ?? null,
      adminAprobador: adminUid,
      creadoEn: now,
    })

    // 4b. Notificar al alumno — en renovaciones abre directo la celebración del faro.
    const venceTexto = new Date(fechaVencimiento).toLocaleDateString('es-CO', {
      day: '2-digit', month: 'long', year: 'numeric',
    })
    const notifRef = doc(collection(db, 'notificaciones'))
    tx.set(notifRef, notifPayload({
      destinatarioId: t.usuarioId,
      tipo: 'plan_aprobado',
      titulo: esRenovacionEfectiva ? '¡Tu plan fue renovado!' : 'Tu plan fue aprobado',
      mensaje: esRenovacionEfectiva
        ? `${nombrePlan} quedó extendido hasta el ${venceTexto}. Todo tu horario y lugar siguen igual.`
        : `${nombrePlan} ya está activo hasta el ${venceTexto}.`,
      enlace: esRenovacionEfectiva ? `/dashboard/renovar?aprobado=1&susc=${suscRef.id}` : '/dashboard/planes',
      actorId: adminUid,
    }))

    // 5. Plan Virtual: crear la rutina en la primera activación (en renovación conserva la suya).
    if (sel.tipo === 'virtual' && sel.profesorVirtualId && !esRenovacionEfectiva) {
      const rutinaRef = doc(collection(db, 'rutinas_virtuales'))
      tx.set(rutinaRef, {
        rutinaId: rutinaRef.id,
        alumnoId: t.usuarioId,
        profesorId: sel.profesorVirtualId,
        nombre: 'Plan virtual',
        estado: 'activa',
        creadoEn: now,
        actualizadoEn: now,
        nombre_alumno: t.nombre_usuario ?? '',
        nombre_profesor: nombreProfesorVirtual,
      })
    }

    selAprobada = sel
    usuarioIdAprobado = t.usuarioId
    fechaVencimientoNueva = fechaVencimiento
    solicitudIdVinculada = t.solicitudId ?? null
    suscripcionIdNueva = suscRef.id
  })

  // Si la transacción proviene de una solicitud personalizada con horario ya
  // aceptado por el profesor, generar las clases reales ahora que el pago está aprobado.
  if (solicitudIdVinculada) {
    await activarClasesDeSolicitud(solicitudIdVinculada, suscripcionIdNueva, fechaVencimientoNueva)
  } else if (selAprobada?.tipo === 'personal') {
    // Renovación de clase personalizada: extiende las mismas clases hasta la nueva fecha.
    await extenderClasesPersonalizadas(usuarioIdAprobado, fechaVencimientoNueva)
  }
}

async function extenderClasesPersonalizadas(alumnoId: string, hastaTs: number): Promise<void> {
  const { getAuth } = await import('firebase/auth')
  const token = await getAuth().currentUser?.getIdToken()
  if (!token) throw new Error('No autenticado para extender clases personalizadas')

  const res = await fetch('/api/personalizadas/extender', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ alumnoId, hastaTs }),
  })

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || `Error ${res.status} al extender clases personalizadas`)
  }
}

async function activarClasesDeSolicitud(solicitudId: string, suscripcionId: string, hastaTs: number): Promise<void> {
  const { getAuth } = await import('firebase/auth')
  const token = await getAuth().currentUser?.getIdToken()
  if (!token) throw new Error('No autenticado para activar clases de la solicitud')

  const res = await fetch(`/api/personalizadas/${solicitudId}/activar`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ suscripcionId, hastaTs }),
  })

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error || `Error ${res.status} al activar clases de la solicitud`)
  }
}

export async function rechazarTransaccion(
  transaccionId: string,
  adminUid: string,
  motivo: string,
): Promise<void> {
  const [{ db }, { doc, updateDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await updateDoc(doc(db, 'transacciones', transaccionId), {
    estado: 'rechazada',
    fecha_revision: Date.now(),
    adminQueAprobo: adminUid,
    motivo_rechazo: motivo,
  })
}

// ── clases ───────────────────────────────────────────────────

export async function getClasesProfesor(instructorId: string): Promise<Clase[]> {
  const [{ db }, { collection, query, where, getDocs, orderBy }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const q = query(
    collection(db, 'clases'),
    where('instructor_id', '==', instructorId),
    orderBy('fecha_hora_inicio', 'desc'),
  )
  const snap = await getDocs(q)
  return snap.docs.map(docToId<Clase>)
}

/** Todas las clases ordenadas cronológicamente (para supervisión de admin). */
export async function getTodasClases(): Promise<Clase[]> {
  const [{ db }, { collection, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const snap = await getDocs(collection(db, 'clases'))
  return snap.docs
    .map(docToId<Clase>)
    .sort((a, b) => (b.fecha_hora_inicio ?? 0) - (a.fecha_hora_inicio ?? 0))
}

/** Clases (sesiones) donde el alumno está inscrito, programadas o en curso. */
export async function getClasesAlumno(uid: string): Promise<Clase[]> {
  const [{ db }, { collection, query, where, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const q = query(
    collection(db, 'clases'),
    where('estudiantes_inscritos', 'array-contains', uid),
    where('estado', 'in', ['programada', 'en_curso']),
  )
  const snap = await getDocs(q)
  return snap.docs.map(docToId<Clase>)
}

export async function getClasesDisponibles(sede: string): Promise<Clase[]> {
  const [{ db }, { collection, query, where, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const q = query(
    collection(db, 'clases'),
    where('sede', '==', sede),
    where('estado', '==', 'programada'),
  )
  const snap = await getDocs(q)
  // Las personalizadas ya tienen dueño fijo — no son un cupo abierto para
  // inscripción libre (mismo criterio que dashboard/asistencia/page.tsx).
  return snap.docs.map(docToId<Clase>).filter((c) => c.catalogo_codigo !== 'personalizada')
}

export async function updateObservacionesClase(
  claseId: string, observaciones: string, instructorId: string,
): Promise<void> {
  const [{ db }, { doc, writeBatch, increment }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const batch = writeBatch(db)
  batch.update(doc(db, 'clases', claseId), {
    observaciones_profesor: observaciones,
    estado: 'finalizada',
    actualizadoEn: Date.now(),
  })
  // Acumulado histórico del profesor (perfil: "Clases dictadas").
  batch.update(doc(db, 'usuarios', instructorId), { clasesDadas: increment(1) })
  await batch.commit()
}

/** Guarda el plan de clase (lo ve el alumno). Rules ya permiten este campo. */
export async function updateClasePlan(claseId: string, plan: string[]): Promise<void> {
  const [{ db }, { doc, updateDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await updateDoc(doc(db, 'clases', claseId), {
    plan,
    actualizadoEn: Date.now(),
  })
}

// ── asistencias ──────────────────────────────────────────────

export async function getAsistenciasClase(claseId: string): Promise<Asistencia[]> {
  const [{ db }, { collection, query, where, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const q = query(collection(db, 'asistencias'), where('claseId', '==', claseId))
  const snap = await getDocs(q)
  return snap.docs.map(docToId<Asistencia>)
}

/**
 * Registra o corrige la asistencia del alumno a una clase.
 *
 * Pasa por POST /api/clases/[claseId]/asistencia (Admin SDK) en vez de
 * escribir directo con el SDK cliente: el server valida que quien marca
 * sea el instructor de ESA clase y que el alumno esté en
 * estudiantes_inscritos — algo que firestore.rules no puede atar entre
 * la escritura a `asistencias` y la escritura hermana a
 * `usuarios/{uid}.estadisticas` (son documentos distintos, evaluados de
 * forma independiente).
 *
 * La sesión ya se descontó de sesionesRestantes al inscribirse
 * (POST /api/clases/[id]/inscribir) — marcar asistencia NO vuelve a
 * tocar el saldo, solo corrige las estadísticas de asistencia:
 *   nuevo=true, previo=false|null → +1 clasesAsistidas
 *   nuevo=false, previo=true      → -1 clasesAsistidas
 *   sin cambio                    → solo actualiza timestamp
 *
 * `tasaAsistencia` se recalcula como asistidas / reservadas y se guarda
 * de forma denormalizada para que los rankings no la calculen a mano.
 */
export async function registrarAsistencia(
  claseId: string,
  usuarioId: string,
  asistio: boolean,
  _profesorId: string,
): Promise<void> {
  const { getAuth } = await import('firebase/auth')
  const idToken = await getAuth().currentUser?.getIdToken()
  if (!idToken) throw new Error('No hay sesión activa')

  const res = await fetch(`/api/clases/${claseId}/asistencia`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ usuarioId, asistio }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? 'No se pudo registrar la asistencia')
  const huboCambio = Boolean(data.huboCambio)

  // Mantiene fresca la racha cacheada (ver lib/racha-server.ts) apenas
  // cambia la asistencia — best-effort: si falla (ej. sin conexión, esto
  // se llama también al reintentar la cola offline en PendienteSync), la
  // racha queda desactualizada hasta el próximo evento o hasta que
  // GET /api/ranking la recalcule de forma perezosa. Nunca debe tumbar el
  // registro de asistencia, que ya se guardó arriba.
  if (huboCambio) {
    try {
      await fetch('/api/racha/recalcular', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ usuarioId }),
      })
    } catch (err) {
      console.error('[registrarAsistencia] no se pudo refrescar la racha', err)
    }
  }
}

export async function getTransaccionesUsuario(usuarioId: string): Promise<Transaccion[]> {
  const [{ db }, { collection, query, where, getDocs, orderBy }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const q = query(
    collection(db, 'transacciones'),
    where('usuarioId', '==', usuarioId),
    orderBy('creadoEn', 'desc'),
  )
  const snap = await getDocs(q)
  return snap.docs.map(docToId<Transaccion>)
}

export async function updateComprobanteTransaccion(
  transaccionId: string,
  comprobanteUrl: string,
  uid: string,
  nombreUsuario?: string,
): Promise<void> {
  const [{ db }, { doc, updateDoc, addDoc, collection }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  // fecha_comprobante = día en que el alumno envió el pago; al aprobar, el
  // ingreso se registra con esa fecha y no con la del clic de aprobación.
  await updateDoc(doc(db, 'transacciones', transaccionId), {
    comprobante_url: comprobanteUrl,
    fecha_comprobante: Date.now(),
  })

  // Aviso para el grupo admin — no sabemos sus uid desde el cliente, por
  // eso va con paraRol en vez de destinatarioId (ver firestore.rules).
  await addDoc(collection(db, 'notificaciones'), notifPayload({
    paraRol: 'admin',
    tipo: 'comprobante_subido',
    titulo: 'Nuevo comprobante para revisar',
    mensaje: `${nombreUsuario ?? 'Un alumno'} subió un comprobante de pago.`,
    enlace: '/admin/finanzas',
    actorId: uid,
  }))
}

// ── movimientos ──────────────────────────────────────────────

export async function getMovimientos(limite = 50): Promise<Movimiento[]> {
  const [{ db }, { collection, query, orderBy, limit, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const q = query(collection(db, 'movimientos'), orderBy('fecha', 'desc'), limit(limite))
  const snap = await getDocs(q)
  return snap.docs.map(docToId<Movimiento>)
}

/**
 * Trae TODOS los movimientos desde una fecha (ms) en adelante — sin tope
 * de cantidad. A diferencia de getMovimientos(limite), que corta por
 * cantidad y puede omitir movimientos dentro de la ventana si el club
 * supera ese número, esta filtra por rango real de fecha.
 */
export async function getMovimientosDesde(desde: number): Promise<Movimiento[]> {
  const [{ db }, { collection, query, where, orderBy, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const q = query(
    collection(db, 'movimientos'),
    where('fecha', '>=', desde),
    orderBy('fecha', 'desc'),
  )
  const snap = await getDocs(q)
  return snap.docs.map(docToId<Movimiento>)
}

export async function addMovimiento(data: Omit<Movimiento, 'id' | 'movimientoId' | 'creadoEn'>): Promise<void> {
  const [{ db }, { collection, doc, setDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const ref = doc(collection(db, 'movimientos'))
  await setDoc(ref, {
    ...data,
    movimientoId: ref.id,
    creadoEn: Date.now(),
  })
}

export async function updateMovimiento(
  id: string,
  data: Partial<Omit<Movimiento, 'id' | 'movimientoId' | 'creadoEn'>>,
): Promise<void> {
  const [{ db }, { doc, updateDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await updateDoc(doc(db, 'movimientos', id), {
    ...data,
    actualizadoEn: Date.now(),
  })
}

export async function eliminarMovimiento(id: string): Promise<void> {
  const [{ db }, { doc, deleteDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await deleteDoc(doc(db, 'movimientos', id))
}

export async function eliminarTransaccion(id: string): Promise<void> {
  const [{ db }, { doc, deleteDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await deleteDoc(doc(db, 'transacciones', id))
}

// ── planes CRUD ──────────────────────────────────────────────

type PlanEditable = Omit<Plan, 'id' | 'planId' | 'creadoEn'>

/**
 * Verifica los invariantes que debe cumplir un plan antes de escribirlo.
 * Lanza Error con mensaje descriptivo si algo está mal.
 */
function validarPlan(data: Partial<PlanEditable>) {
  if ('nombre' in data) {
    if (typeof data.nombre !== 'string' || data.nombre.trim().length === 0) {
      throw new Error('El nombre del plan no puede estar vacío.')
    }
    if (data.nombre.length > 120) throw new Error('El nombre del plan es demasiado largo.')
  }
  if ('precio_total' in data) {
    if (typeof data.precio_total !== 'number' || !Number.isFinite(data.precio_total) || data.precio_total <= 0) {
      throw new Error('El precio total debe ser un número mayor a 0.')
    }
  }
  if ('sesiones_incluidas' in data) {
    if (!Number.isInteger(data.sesiones_incluidas) || (data.sesiones_incluidas as number) <= 0) {
      throw new Error('Las sesiones incluidas deben ser un entero mayor a 0.')
    }
  }
  if ('duracion_dias' in data) {
    if (!Number.isInteger(data.duracion_dias) || (data.duracion_dias as number) <= 0) {
      throw new Error('La duración en días debe ser un entero mayor a 0.')
    }
  }
  if ('catalogo_codigo' in data) {
    if (typeof data.catalogo_codigo !== 'string' || data.catalogo_codigo.trim().length === 0) {
      throw new Error('El código del catálogo es obligatorio.')
    }
  }
  if ('sede' in data) {
    if (typeof data.sede !== 'string' || data.sede.trim().length === 0) {
      throw new Error('La sede es obligatoria.')
    }
  }
}

export async function crearPlan(data: PlanEditable): Promise<string> {
  // catalogo_codigo y sede son opcionales en el tipo Plan (legacy / sin uso
  // en el formulario de Plantillas, que usa sede_aplica) — no forzarlos acá
  // o crearPlan queda inutilizable para toda plantilla que no los llene.
  validarPlan({
    nombre: data.nombre,
    precio_total: data.precio_total,
    sesiones_incluidas: data.sesiones_incluidas,
    duracion_dias: data.duracion_dias,
  })

  const [{ db }, { collection, doc, addDoc, updateDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const ref = await addDoc(collection(db, 'planes'), {
    ...data,
    planId: '',
    creadoEn: Date.now(),
  })
  await updateDoc(ref, { planId: ref.id })
  return ref.id
}

export async function actualizarPlan(
  planId: string,
  data: Partial<PlanEditable>,
): Promise<void> {
  validarPlan(data)
  const [{ db }, { doc, updateDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await updateDoc(doc(db, 'planes', planId), data)
}

export const archivarPlan = (planId: string) => actualizarPlan(planId, { estado: false })

// ── usuarios rol ─────────────────────────────────────────────

/**
 * Cambiar el rol pasa por Admin SDK (en vez de updateDoc directo) porque
 * también hay que sincronizar `perfiles_publicos/{uid}` — ver
 * POST /api/admin/usuarios/[uid]/rol y la nota de schema en firestore.rules.
 */
export async function setUsuarioRol(uid: string, rol: UserRole): Promise<void> {
  const { getAuth } = await import('firebase/auth')
  const idToken = await getAuth().currentUser?.getIdToken()
  const res = await fetch(`/api/admin/usuarios/${uid}/rol`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ rol }),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.error ?? 'No se pudo cambiar el rol.')
  }
}


// ── categorias ───────────────────────────────────────────────

export async function getCategorias(): Promise<Categoria[]> {
  const [{ db }, { collection, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const snap = await getDocs(collection(db, 'categorias'))
  return snap.docs.map(docToId<Categoria>)
}

export async function crearCategoria(data: Omit<Categoria, 'id' | 'categoriaId'>): Promise<string> {
  if (!data.nombre?.trim()) throw new Error('El nombre de la categoría no puede estar vacío.')
  const [{ db }, { collection, doc, setDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const ref = doc(collection(db, 'categorias'))
  await setDoc(ref, { ...data, nombre: data.nombre.trim(), categoriaId: ref.id })
  return ref.id
}

// ── sedes ────────────────────────────────────────────────────

/**
 * Firestore SDK rechaza `undefined` (rompe con 'Cannot read properties
 * of undefined (reading M_ID)') y tampoco acepta instancias de clase con
 * métodos ni referencias circulares. `JSON.parse(JSON.stringify(x))`
 * garantiza plain data y ya de paso elimina las claves con `undefined`.
 */
function toPlainData<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj))
}

/** Compat: nombre anterior por si algún caller la usaba. */
const stripUndefined = toPlainData

export async function getSedes(soloActivas = true): Promise<Sede[]> {
  const [{ db }, { collection, query, where, orderBy, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const col = collection(db, 'sedes')
  const q = soloActivas
    ? query(col, where('activo', '==', true), orderBy('orden'))
    : query(col, orderBy('orden'))
  const snap = await getDocs(q)
  return snap.docs.map(docToId<Sede>)
}

export async function upsertSede(id: string, data: Omit<Sede, 'id' | 'creadoEn' | 'actualizadoEn'>): Promise<void> {
  const [{ db }, { doc, setDoc, getDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const ref = doc(db, 'sedes', id)
  const existente = await getDoc(ref)
  const now = Date.now()
  const payload = stripUndefined({
    ...data,
    actualizadoEn: now,
    // creadoEn solo en la primera escritura
    ...(existente.exists() ? {} : { creadoEn: now }),
  })
  await setDoc(ref, payload, { merge: true })
}

export async function eliminarSede(id: string): Promise<void> {
  const [{ db }, { doc, deleteDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await deleteDoc(doc(db, 'sedes', id))
}

// ── grupos ───────────────────────────────────────────────────

export async function getGrupos(sedeCodigo?: string): Promise<Grupo[]> {
  const [{ db }, { collection, query, where, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const col = collection(db, 'grupos')
  const q = sedeCodigo ? query(col, where('sedeCodigo', '==', sedeCodigo)) : query(col)
  const snap = await getDocs(q)
  return snap.docs.map(docToId<Grupo>)
}

export async function upsertGrupo(id: string, data: Omit<Grupo, 'id' | 'creadoEn' | 'actualizadoEn'>): Promise<void> {
  const [{ db }, { doc, setDoc, getDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const ref = doc(db, 'grupos', id)
  const existente = await getDoc(ref)
  const now = Date.now()
  const payload = stripUndefined({
    ...data,
    actualizadoEn: now,
    ...(existente.exists() ? {} : { creadoEn: now }),
  })
  await setDoc(ref, payload, { merge: true })
}

/**
 * Al (re)asignar el coach de un grupo, las clases YA generadas para ese
 * grupo (ver /api/seed-clases, que las crea con nombre_clase == grupo.nombre)
 * quedan con el instructor_id viejo — nada las vuelve a tocar solo por
 * editar grupos/{id}.coach. Esto empuja el nuevo instructor a las clases
 * futuras (estado 'programada') de ese grupo. Devuelve cuántas se tocaron,
 * para que el admin sepa si de verdad había algo que sincronizar.
 */
export async function sincronizarInstructorGrupo(
  nombreGrupo: string, instructorId: string, nombreInstructor: string,
): Promise<number> {
  const [{ db }, { collection, query, where, getDocs, writeBatch }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const q = query(
    collection(db, 'clases'),
    where('nombre_clase', '==', nombreGrupo),
    where('estado', '==', 'programada'),
  )
  const snap = await getDocs(q)
  const porTocar = snap.docs.filter((d) => d.data().instructor_id !== instructorId)
  if (porTocar.length === 0) return 0
  const batch = writeBatch(db)
  const now = Date.now()
  for (const d of porTocar) {
    batch.update(d.ref, { instructor_id: instructorId, nombre_instructor: nombreInstructor, actualizadoEn: now })
  }
  await batch.commit()
  return porTocar.length
}

export async function eliminarGrupo(id: string): Promise<void> {
  const [{ db }, { doc, deleteDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await deleteDoc(doc(db, 'grupos', id))
}

// ── tarifas ──────────────────────────────────────────────────

export async function getTarifas(): Promise<Tarifas | null> {
  const [{ db }, { doc, getDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const snap = await getDoc(doc(db, 'tarifas', 'actual'))
  return snap.exists() ? (snap.data() as Tarifas) : null
}

export async function actualizarTarifas(data: Omit<Tarifas, 'actualizadoEn'>, actualizadoPor?: string): Promise<void> {
  const [{ db }, { doc, setDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const payload = stripUndefined({
    ...data,
    actualizadoEn: Date.now(),
    ...(actualizadoPor ? { actualizadoPor } : {}),
  })
  await setDoc(doc(db, 'tarifas', 'actual'), payload)
}

// ── rutinas_virtuales (Plan Virtual) ──────────────────────────
// Normalmente la rutina se crea sola al aprobar la transacción (ver
// aprobarTransaccion()) — crearRutinaVirtual() cubre el caso de que un
// profesor/admin necesite armar una a mano.

export async function crearRutinaVirtual(data: {
  alumnoId: string; profesorId: string; nombre: string
  nombreAlumno?: string; nombreProfesor?: string
}): Promise<string> {
  const [{ db }, { collection, doc, setDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const now = Date.now()
  const ref = doc(collection(db, 'rutinas_virtuales'))
  await setDoc(ref, {
    rutinaId: ref.id,
    alumnoId: data.alumnoId,
    profesorId: data.profesorId,
    nombre: data.nombre,
    estado: 'activa',
    creadoEn: now,
    actualizadoEn: now,
    ...(data.nombreAlumno ? { nombre_alumno: data.nombreAlumno } : {}),
    ...(data.nombreProfesor ? { nombre_profesor: data.nombreProfesor } : {}),
  })
  return ref.id
}

/** Todas las rutinas (para la pestaña Virtual del admin) — sin filtrar por profesor. */
export async function getTodasRutinasVirtuales(): Promise<RutinaVirtual[]> {
  const [{ db }, { collection, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const snap = await getDocs(collection(db, 'rutinas_virtuales'))
  return snap.docs.map(docToId<RutinaVirtual>)
}

/** Rutinas de los alumnos asignados a un profesor (para /portal/virtual). */
export async function getRutinasProfesor(profesorId: string): Promise<RutinaVirtual[]> {
  const [{ db }, { collection, query, where, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const snap = await getDocs(query(collection(db, 'rutinas_virtuales'), where('profesorId', '==', profesorId)))
  return snap.docs.map(docToId<RutinaVirtual>)
}

/** Rutina activa de un alumno (para /dashboard/virtual). Null si no tiene. */
export async function getRutinaAlumno(alumnoId: string): Promise<RutinaVirtual | null> {
  const [{ db }, { collection, query, where, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const snap = await getDocs(query(
    collection(db, 'rutinas_virtuales'),
    where('alumnoId', '==', alumnoId),
    where('estado', '==', 'activa'),
  ))
  if (snap.empty) return null
  return docToId<RutinaVirtual>(snap.docs[0])
}

export async function getSesionesVirtuales(rutinaId: string): Promise<SesionVirtual[]> {
  const [{ db }, { collection, query, orderBy, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const snap = await getDocs(query(collection(db, 'rutinas_virtuales', rutinaId, 'sesiones'), orderBy('orden', 'asc')))
  return snap.docs.map(docToId<SesionVirtual>)
}

/** Solo el profesor/admin dueño de la rutina puede crear/editar contenido. */
export async function crearSesionVirtual(rutinaId: string, data: {
  titulo: string; descripcion: string; videoUrl: string; orden: number
}): Promise<string> {
  const [{ db }, { collection, addDoc, updateDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const now = Date.now()
  const ref = await addDoc(collection(db, 'rutinas_virtuales', rutinaId, 'sesiones'), {
    sesionId: '',
    titulo: data.titulo,
    descripcion: data.descripcion,
    videoUrl: data.videoUrl,
    orden: data.orden,
    completada: false,
    completadaEn: null,
    creadoEn: now,
    actualizadoEn: now,
  })
  await updateDoc(ref, { sesionId: ref.id })
  return ref.id
}

export async function actualizarSesionVirtual(rutinaId: string, sesionId: string, data: {
  titulo?: string; descripcion?: string; videoUrl?: string; orden?: number
}): Promise<void> {
  const [{ db }, { doc, updateDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await updateDoc(doc(db, 'rutinas_virtuales', rutinaId, 'sesiones', sesionId), {
    ...data,
    actualizadoEn: Date.now(),
  })
}

export async function eliminarSesionVirtual(rutinaId: string, sesionId: string): Promise<void> {
  const [{ db }, { doc, deleteDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await deleteDoc(doc(db, 'rutinas_virtuales', rutinaId, 'sesiones', sesionId))
}

/** El alumno dueño de la rutina — únicos campos que las reglas le dejan tocar. */
export async function marcarSesionVirtual(rutinaId: string, sesionId: string, completada: boolean): Promise<void> {
  const [{ db }, { doc, updateDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await updateDoc(doc(db, 'rutinas_virtuales', rutinaId, 'sesiones', sesionId), {
    completada,
    completadaEn: completada ? Date.now() : null,
  })
}

// ── rms ──────────────────────────────────────────────────────

/** Todas las marcas de un alumno, de la más reciente a la más vieja. */
export async function getRmsAlumno(alumnoId: string): Promise<MarcaRm[]> {
  const [{ db }, { collection, query, where, getDocs }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const snap = await getDocs(query(collection(db, 'rms'), where('alumnoId', '==', alumnoId)))
  // Se ordena acá y no con orderBy() para no exigir un índice compuesto.
  return snap.docs.map(docToId<MarcaRm>).sort((a, b) => b.fecha - a.fecha || b.creadoEn - a.creadoEn)
}

export async function crearRm(data: {
  alumnoId: string; ejercicio: string; valor: number; unidad: UnidadRm; fecha: number; registradoPor: string
}): Promise<MarcaRm> {
  const [{ db }, { collection, addDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const payload = { ...data, ejercicio: data.ejercicio.trim(), tipo: 'peso' as const, creadoEn: Date.now() }
  const ref = await addDoc(collection(db, 'rms'), payload)
  return { ...payload, id: ref.id }
}

export async function eliminarRm(id: string): Promise<void> {
  const [{ db }, { doc, deleteDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await deleteDoc(doc(db, 'rms', id))
}

// ── sugerencias ──────────────────────────────────────────────

export async function getTodasSugerencias(): Promise<Sugerencia[]> {
  const [{ db }, { collection, getDocs, orderBy, query }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const q = query(collection(db, 'sugerencias'), orderBy('createdAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map(docToId<Sugerencia>)
}

export async function getSugerenciasUsuario(uid: string): Promise<Sugerencia[]> {
  const [{ db }, { collection, getDocs, orderBy, query, where }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  const q = query(collection(db, 'sugerencias'), where('uid', '==', uid), orderBy('createdAt', 'desc'))
  const snap = await getDocs(q)
  return snap.docs.map(docToId<Sugerencia>)
}

export async function responderSugerencia(id: string, respuesta: string): Promise<void> {
  const [{ db }, { doc, updateDoc }] = await Promise.all([
    getFirebase(), import('firebase/firestore'),
  ])
  await updateDoc(doc(db, 'sugerencias', id), {
    respuesta,
    leida: true,
    respondidaAt: Date.now()
  })
}
