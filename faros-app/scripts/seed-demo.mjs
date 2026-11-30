// ============================================================
// FAROS — Datos de ejemplo para el proyecto DEMO de Firebase
//
// Deja un proyecto de PRUEBAS listo para recorrer las historias de
// USER_STORIES_QA_VIRTUAL.md: cuentas de cada rol y de cada estado del
// Plan Virtual, catálogo, plan diario de 3 meses, marcas, biblioteca,
// chat y Aula Virtual.
//
// SEGURIDAD — este script NUNCA debe tocar producción:
//   · Solo corre con la llave de servicio de un proyecto de la lista
//     PERMITIDOS, y se niega si es uno de PRODUCCION.
//   · La llave viene SOLO de FIREBASE_SERVICE_ACCOUNT_KEY: no lee
//     serviceAccountKey.json ni credenciales de gcloud (a diferencia de
//     reset-db.mjs).
//   · Sin --execute solo muestra qué haría (dry-run).
//
// Uso (con el .env.local de la copia de pruebas, NO el de producción):
//   node --env-file=../faros-qa/faros-app/.env.local scripts/seed-demo.mjs
//   node --env-file=../faros-qa/faros-app/.env.local scripts/seed-demo.mjs --execute
//
// Es idempotente: UIDs e ids fijos, así que volver a correrlo restablece
// los datos de ejemplo (y la contraseña de las cuentas) sin duplicar.
// ============================================================

import { initializeApp, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

const PERMITIDOS = ['faros-demo-30d17']
const PRODUCCION = ['faros-training-center']

/** Contraseña de TODAS las cuentas demo (solo existen en el proyecto de pruebas). */
const PASSWORD_DEMO = 'FarosDemo#2026'

const EJECUTAR = process.argv.includes('--execute')

function abortar(msg) {
  console.error(`\n✖ ${msg}\n`)
  process.exit(1)
}

// ── Guardas: qué proyecto es ────────────────────────────────

const crudo = process.env.FIREBASE_SERVICE_ACCOUNT_KEY
if (!crudo) {
  abortar('Falta FIREBASE_SERVICE_ACCOUNT_KEY. Corre con --env-file=<.env.local de la copia de pruebas>. '
    + 'No se usa ninguna otra credencial a propósito.')
}
let llave
try { llave = JSON.parse(crudo) } catch { abortar('FIREBASE_SERVICE_ACCOUNT_KEY no es un JSON válido.') }

const PROYECTO = llave.project_id
if (PRODUCCION.includes(PROYECTO)) abortar(`"${PROYECTO}" es PRODUCCIÓN. Este script nunca corre ahí.`)
if (!PERMITIDOS.includes(PROYECTO)) {
  abortar(`"${PROYECTO}" no está en PERMITIDOS (${PERMITIDOS.join(', ')}). `
    + 'Si es tu proyecto de pruebas, agrégalo a esa lista en este archivo.')
}
for (const v of ['NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'GOOGLE_CLOUD_PROJECT', 'GCLOUD_PROJECT']) {
  if (process.env[v] && process.env[v] !== PROYECTO) {
    abortar(`${v}="${process.env[v]}" no coincide con la llave (${PROYECTO}). Revisa de qué carpeta sacas el .env.local.`)
  }
}

// ── Fechas (días calendario en hora de Colombia, UTC-5) ────

const ahora = Date.now()
const DIA = 86_400_000
const isoColombia = (ms) => new Date(ms - 5 * 3_600_000).toISOString().slice(0, 10)
const hoy = isoColombia(ahora)
const sumarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const dowLunes = (iso) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7   // 0 = lunes
const mediodiaMs = (iso) => new Date(`${iso}T17:00:00Z`).getTime()              // 12:00 en Colombia

// ── Cuentas ─────────────────────────────────────────────────

const D = '@faros-demo.test'
const CUENTAS = [
  { uid: 'demo-admin',   rol: 'admin',      nombres: 'Luisa',   apellidos: 'Admin Demo',  email: `admin${D}`,     nota: 'Admin: aprueba pagos, edita planes, cubre a cualquier profesor' },
  { uid: 'demo-coach1',  rol: 'profesor',   nombres: 'Ana',     apellidos: 'Torres',      email: `coach1${D}`,    nota: 'Profesor P1: entrenador de A, B y los rivales 1 y 2' },
  { uid: 'demo-coach2',  rol: 'profesor',   nombres: 'Carlos',  apellidos: 'Mejía',       email: `coach2${D}`,    nota: 'Profesor P2: sin alumnos de A/B (prueba de aislamiento)' },
  { uid: 'demo-alumno-a', rol: 'estudiante', nombres: 'Mateo',  apellidos: 'Vargas',      email: `virtual-a${D}`, nota: 'Alumno A: SOLO Plan Virtual vigente (28 días)' },
  { uid: 'demo-alumno-b', rol: 'estudiante', nombres: 'Laura',  apellidos: 'Pardo',       email: `virtual-b${D}`, nota: 'Alumno B: Plan Virtual vigente + plan grupal presencial' },
  { uid: 'demo-alumno-c', rol: 'estudiante', nombres: 'Daniela', apellidos: 'Ríos',       email: `sinplan-c${D}`, nota: 'Alumno C: sin ningún plan (compra el Virtual en ZV1)' },
  { uid: 'demo-alumno-d', rol: 'estudiante', nombres: 'Julián', apellidos: 'Castro',      email: `vencido-d${D}`, nota: 'Alumno D: Plan Virtual VENCIDO hace 5 días' },
  { uid: 'demo-rival-1', rol: 'estudiante', nombres: 'Sofía',   apellidos: 'Ramírez',     email: `rival1${D}`,    nota: 'Rival 1 (ranking): Plan Virtual vigente, coach P1' },
  { uid: 'demo-rival-2', rol: 'estudiante', nombres: 'Andrés',  apellidos: 'Gómez',       email: `rival2${D}`,    nota: 'Rival 2 (ranking): Plan Virtual vigente, coach P1' },
  { uid: 'demo-rival-3', rol: 'estudiante', nombres: 'Camila',  apellidos: 'Torres',      email: `rival3${D}`,    nota: 'Rival 3 (ranking): Plan Virtual vigente, coach P2' },
]
const porUid = Object.fromEntries(CUENTAS.map((c) => [c.uid, c]))
const nombreCompleto = (c) => `${c.nombres} ${c.apellidos}`
/** "Carlos M." — igual que abreviarNombre() de lib/virtual/tiempos.ts */
const abreviado = (c) => `${c.nombres.split(' ')[0]} ${c.apellidos.trim().charAt(0)}.`

// Planes virtuales: quién, con qué coach y cuándo vence.
const VIRTUALES = [
  { alumno: 'demo-alumno-a', coach: 'demo-coach1', vence: ahora + 28 * DIA },
  { alumno: 'demo-alumno-b', coach: 'demo-coach1', vence: ahora + 20 * DIA },
  { alumno: 'demo-alumno-d', coach: 'demo-coach1', vence: ahora - 5 * DIA },   // vencido
  { alumno: 'demo-rival-1',  coach: 'demo-coach1', vence: ahora + 25 * DIA },
  { alumno: 'demo-rival-2',  coach: 'demo-coach1', vence: ahora + 18 * DIA },
  { alumno: 'demo-rival-3',  coach: 'demo-coach2', vence: ahora + 22 * DIA },
]

// ── Documentos a escribir ───────────────────────────────────

const docs = []   // [ruta, datos]
const poner = (ruta, datos) => docs.push([ruta, datos])

const seleccion = (tipo, extra = {}) => ({
  tipo, grupoId: null, personalId: null, combinacionId: null, planId: null,
  week: 2, personas: 2, ninos: 1, profesorVirtualId: null, ...extra,
})

// Catálogo
poner('sedes/utp', { codigo: 'UTP', nombre: 'UTP', direccion: 'Universidad Tecnológica de Pereira', activo: true, orden: 1, creadoEn: ahora, actualizadoEn: ahora })
poner('sedes/tulcan', { codigo: 'TULCAN', nombre: 'Tulcán II', activo: true, orden: 2, creadoEn: ahora, actualizadoEn: ahora })
poner('grupos/estrellas-utp', {
  nombre: 'Estrellas UTP', sedeCodigo: 'UTP', horarios: ['Lun · 6:00 PM', 'Mié · 6:00 PM'], nivel: 'Intermedio',
  coach: nombreCompleto(porUid['demo-coach1']), coachId: 'demo-coach1', cupoMaximo: 12, disponible: true,
  categoria: 'grupal', creadoEn: ahora, actualizadoEn: ahora,
})
poner('grupos/delfines-tulcan', {
  nombre: 'Delfines Tulcán', sedeCodigo: 'TULCAN', horarios: ['Mar · 5:00 PM', 'Jue · 5:00 PM'], nivel: 'Básico',
  coach: nombreCompleto(porUid['demo-coach2']), coachId: 'demo-coach2', cupoMaximo: 10, disponible: true,
  categoria: 'grupal', creadoEn: ahora, actualizadoEn: ahora,
})
poner('tarifas/actual', {
  version: 1, actualizadoEn: ahora, actualizadoPor: 'seed-demo',
  grupoPorSesion: { 1: 15000, 2: 12000, 3: 10000 },
  conjuntoPorSesion: { 1: 65000, 2: 60000, 3: 55000 },
  personales: {
    individual: { categoria: 'NP', porPersona: false, personasMin: 1, personasMax: 1, precios: { 4: 150000, 8: 280000, 12: 390000 } },
    pareja: { categoria: 'NP', porPersona: true, personasMin: 2, personasMax: 2, precios: { 4: 115000, 8: 200000, 12: 250000 } },
    familia: { categoria: 'NP', porPersona: true, personasMin: 3, personasMax: 5, precios: { 4: 110000, 8: 190000, 12: 240000 } },
    reducido: { categoria: 'NP', porPersona: true, personasMin: 3, personasMax: 5, precios: { 4: 80000, 8: 140000, 12: 190000 } },
  },
  vacacionesPorNino: 150000,
  virtualPorMes: 120000,
})
poner('categorias/planes', { categoriaId: 'planes', nombre: 'Planes', tipo: 'ingreso', color: '#e6ff00' })

// Usuarios
for (const c of CUENTAS) {
  const base = {
    nombres: c.nombres, apellidos: c.apellidos, cedula: `10${String(CUENTAS.indexOf(c) + 1).padStart(8, '0')}`,
    email: c.email, rol: c.rol, activo: true, fecha_registro: ahora - 60 * DIA,
    telefono: '+57 300 000 0000', sede: 'UTP',
  }
  if (c.rol === 'profesor') {
    Object.assign(base, {
      clasesDadas: 0,
      disponibilidadPersonal: [
        { dow: 1, horaInicio: '14:00', horaFin: '16:00' },
        { dow: 3, horaInicio: '14:00', horaFin: '16:00' },
      ],
    })
    poner(`perfiles_publicos/${c.uid}`, { uid: c.uid, nombres: c.nombres, apellidos: c.apellidos, rol: 'profesor' })
  }
  if (c.rol === 'estudiante') {
    Object.assign(base, {
      nivel: 'Intermedio',
      estadisticas: { clasesReservadas: 0, clasesAsistidas: 0, tasaAsistencia: 0 },
      suscripcionActiva: null,
      suscripcionesActivas: {},
    })
  }
  poner(`usuarios/${c.uid}`, base)
}

// Suscripciones: la fuente de verdad (suscripciones/) y su copia en el perfil
const perfilDe = (uid) => docs.find(([ruta]) => ruta === `usuarios/${uid}`)[1]

for (const v of VIRTUALES) {
  const alumno = porUid[v.alumno]
  const coach = porUid[v.coach]
  const id = `susc-virtual-${v.alumno}`
  const compra = v.vence - 30 * DIA
  poner(`suscripciones/${id}`, {
    suscripcionId: id, usuarioId: v.alumno, planId: '', nombre_plan: 'Virtual',
    sesiones_compradas: 0, sesiones_restantes: 0, fecha_compra: compra, fecha_vencimiento: v.vence,
    estado: 'activa', creadoEn: compra, monto_pagado: 120000,
    seleccion: seleccion('virtual', { profesorVirtualId: v.coach }),
  })
  const entrada = {
    suscripcionId: id, planId: '', nombrePlan: 'Virtual', sesionesRestantes: 0, sesionesCompradas: 0,
    fechaVencimiento: v.vence, estado: 'activa', tipo: 'virtual',
  }
  const perfil = perfilDe(v.alumno)
  perfil.suscripcionesActivas[id] = entrada
  perfil.suscripcionActiva = entrada
  perfil.accesoVirtual = { hasta: v.vence, nombre: abreviado(alumno) }

  // La rutina del Plan Virtual (une al alumno con su profesor). Al vencido se le archiva.
  const rutina = `rutina-${v.alumno}`
  poner(`rutinas_virtuales/${rutina}`, {
    rutinaId: rutina, alumnoId: v.alumno, profesorId: v.coach, nombre: 'Plan virtual',
    estado: v.alumno === 'demo-alumno-d' ? 'archivada' : 'activa',
    creadoEn: compra, actualizadoEn: compra,
    nombre_alumno: nombreCompleto(alumno), nombre_profesor: nombreCompleto(coach),
  })
}

// Alumno B también tiene un plan presencial (así no se redirige a /virtual)
{
  const id = 'susc-grupal-demo-alumno-b'
  const vence = ahora + 20 * DIA
  poner(`suscripciones/${id}`, {
    suscripcionId: id, usuarioId: 'demo-alumno-b', planId: '', nombre_plan: 'Grupal 2 veces por semana',
    sesiones_compradas: 8, sesiones_restantes: 8, fecha_compra: ahora - 10 * DIA, fecha_vencimiento: vence,
    estado: 'activa', creadoEn: ahora - 10 * DIA, monto_pagado: 96000,
    seleccion: seleccion('grupal', { grupoId: 'estrellas-utp' }), grupoId: null,
  })
  const entrada = {
    suscripcionId: id, planId: '', nombrePlan: 'Grupal 2 veces por semana', sesionesRestantes: 8, sesionesCompradas: 8,
    fechaVencimiento: vence, estado: 'activa', tipo: 'grupal', grupoId: null,
  }
  perfilDe('demo-alumno-b').suscripcionesActivas[id] = entrada
}

// Sesiones de video del Plan Virtual de A (pantalla "Rutina en video")
;[
  ['Calentamiento y movilidad', 'Rutina de 10 minutos antes de entrar al agua.', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'],
  ['Técnica de brazada', 'Crol con foco en el agarre y la rotación.', 'https://vimeo.com/76979871'],
  ['Enlace que no es video', 'Un enlace que no es de YouTube ni Vimeo: debe abrirse como link.', 'https://www.example.com/plan-de-fuerza'],
].forEach(([titulo, descripcion, videoUrl], i) => {
  const id = `sesion-${i + 1}`
  poner(`rutinas_virtuales/rutina-demo-alumno-a/sesiones/${id}`, {
    sesionId: id, titulo, descripcion, videoUrl, orden: i + 1,
    completada: i === 0, completadaEn: i === 0 ? ahora - 2 * DIA : null,
    creadoEn: ahora - 20 * DIA, actualizadoEn: ahora - 20 * DIA,
  })
})

// Plan diario de la Zona Virtual: 30 días atrás y 60 adelante, para A y B
const SEMANA = [
  { tipo: 'entrenamiento', titulo: 'Base aeróbica', carga: 2, min: 50, m: 2000, lugar: 'Tu piscina habitual', enlace: null,
    desc: 'Calentamiento: 400 m libre suave\nTécnica: 6x50 con aletas, foco en el agarre\nSerie principal: 5x400 libre a ritmo constante, 30 s de pausa\nVuelta a la calma: 200 m espalda suave' },
  { tipo: 'entrenamiento', titulo: 'Series de velocidad', carga: 4, min: 55, m: 2200, lugar: 'Tu piscina habitual', enlace: null,
    desc: 'Calentamiento: 600 m mixto\nSerie principal: 12x50 al 95 %, salida cada 1:10\nVuelta a la calma: 300 m suave' },
  { tipo: 'descanso', titulo: 'Descanso activo', carga: 0, min: null, m: null, lugar: null, enlace: null,
    desc: 'Movilidad de hombros y cadera, 15 minutos. Hidratación y sueño.' },
  { tipo: 'clase_en_vivo', titulo: 'Técnica en vivo', carga: 3, min: 60, m: 1800, lugar: 'En vivo · Meet', enlace: 'https://meet.google.com/abc-defg-hij',
    desc: 'Clase en vivo con el entrenador: corrección de brazada y respiración.\nLlega 5 minutos antes con la cámara lista.' },
  { tipo: 'entrenamiento', titulo: 'Umbral', carga: 4, min: 60, m: 2800, lugar: 'Tu piscina habitual', enlace: null,
    desc: 'Calentamiento: 500 m libre\nSerie principal: 4x500 en umbral, 45 s de pausa\nVuelta a la calma: 300 m suave' },
  { tipo: 'entrenamiento', titulo: 'Fondo largo', carga: 5, min: 80, m: 3500, lugar: 'Aguas abiertas o piscina larga', enlace: null,
    desc: 'Nado continuo de 3000 m a ritmo cómodo, con 500 m finales progresivos.' },
  { tipo: 'descanso', titulo: 'Descanso', carga: 0, min: null, m: null, lugar: null, enlace: null,
    desc: 'Día libre. Camina 30 minutos si te apetece.' },
]
for (const alumno of ['demo-alumno-a', 'demo-alumno-b']) {
  const coach = VIRTUALES.find((v) => v.alumno === alumno).coach
  for (let n = -30; n <= 60; n++) {
    const fecha = sumarDias(hoy, n)
    const plan = SEMANA[dowLunes(fecha)]
    const hecho = n < 0 && plan.tipo !== 'descanso' && (n + 30) % 7 !== 3   // algunos días pasados sin marcar
    poner(`virtual_entrenamientos/${alumno}_${fecha}`, {
      alumnoId: alumno, profesorId: coach, fecha, tipo: plan.tipo, titulo: plan.titulo, descripcion: plan.desc,
      carga: plan.carga, duracionMin: plan.min, distanciaM: plan.m, lugar: plan.lugar, enlace: plan.enlace,
      completado: hecho, completadoEn: hecho ? mediodiaMs(fecha) + 3_600_000 : null,
      creadoEn: ahora - 35 * DIA, actualizadoEn: ahora - 35 * DIA,
    })
  }
}

// Marcas (tiempos en centésimas). nombreAlumno = el del perfil, como exigen las reglas.
const MARCAS = [
  ['demo-alumno-a', 'libre-50', 3245, -12, true], ['demo-alumno-a', 'libre-50', 3390, -40, true],
  ['demo-alumno-a', 'libre-100', 7288, -12, true], ['demo-alumno-a', 'espalda-50', 4012, -20, false],
  ['demo-alumno-a', 'pecho-100', 9510, -25, true],
  ['demo-alumno-b', 'libre-50', 3290, -8, true], ['demo-alumno-b', 'libre-100', 7410, -8, false],
  ['demo-rival-1', 'libre-50', 3102, -10, true], ['demo-rival-1', 'libre-100', 6950, -10, true],
  ['demo-rival-1', 'espalda-50', 3688, -18, true],
  ['demo-rival-2', 'libre-50', 3350, -15, true], ['demo-rival-2', 'libre-100', 7410, -15, true],
  ['demo-rival-3', 'libre-50', 3225, -9, true], ['demo-rival-3', 'mariposa-100', 8420, -30, true],
]
MARCAS.forEach(([uid, prueba, tiempoCs, dias, publico], i) => {
  const fecha = sumarDias(hoy, dias)
  poner(`virtual_tiempos/marca-${String(i + 1).padStart(2, '0')}`, {
    alumnoId: uid, nombreAlumno: abreviado(porUid[uid]), prueba, tiempoCs, fecha, publico,
    nota: publico ? null : 'Marca privada de prueba', creadoEn: mediodiaMs(fecha),
  })
})

// Biblioteca (las 3 animaciones incluidas viven en el código, no se siembran)
;[
  ['Técnica de crol: brazada completa', 'Agarre, tracción y recobro explicados paso a paso.', 'libre', 'basico', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'],
  ['Respiración bilateral en seco', 'Ejercicio para practicar el ritmo respiratorio fuera del agua.', 'respiracion', 'basico', 'https://vimeo.com/76979871'],
  ['Movilidad de hombro antes de nadar', 'Rutina de 8 minutos para proteger el hombro.', 'movilidad', 'intermedio', 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'],
  ['Plan de fuerza para nadadores', 'Documento externo (se abre en otra pestaña).', 'fuerza', 'avanzado', 'https://www.example.com/plan-fuerza'],
].forEach(([titulo, descripcion, categoria, nivel, url], i) => {
  poner(`virtual_recursos/recurso-${i + 1}`, {
    titulo, descripcion, categoria, nivel, tipo: 'enlace', url, animacionId: null,
    creadoPor: 'demo-coach1', creadoEn: ahora - (10 - i) * DIA, actualizadoEn: ahora - (10 - i) * DIA,
  })
})

// Chat: Aula Virtual (anuncios) y un privado entre A y su entrenador
const mensaje = (autor, rol, texto, ts) => ({
  autorId: autor.uid, autorNombre: autor.nombres.split(' ')[0], autorRol: rol, texto, ts,
})
poner('mensajes/aula:virtual/items/aviso-1', mensaje(porUid['demo-coach1'], 'entrenador', 'Bienvenidos a la Zona Virtual. Aquí publicaré los avisos generales de la semana.', ahora - 3 * DIA))
poner('mensajes/aula:virtual/items/aviso-2', mensaje(porUid['demo-admin'], 'admin', 'Recuerden registrar sus marcas y publicarlas si quieren aparecer en el ranking.', ahora - 1 * DIA))
const dm = 'dm:demo-coach1:demo-alumno-a'
poner(`mensajes/${dm}/items/m1`, mensaje(porUid['demo-alumno-a'], 'alumno', 'Hola profe, ¿la serie del jueves es con aletas?', ahora - 2 * DIA))
poner(`mensajes/${dm}/items/m2`, mensaje(porUid['demo-coach1'], 'entrenador', 'Hola Mateo. Sí, 6x50 con aletas y foco en el agarre.', ahora - 2 * DIA + 600_000))

// ── Resumen / dry-run ───────────────────────────────────────

console.log(`\nProyecto destino: ${PROYECTO}`)
console.log(`Modo: ${EJECUTAR ? 'EJECUTAR (escribe)' : 'DRY-RUN (no escribe nada; usa --execute)'}`)
console.log(`Cuentas de Auth: ${CUENTAS.length} · documentos de Firestore: ${docs.length}`)
const porColeccion = {}
for (const [ruta] of docs) porColeccion[ruta.split('/')[0]] = (porColeccion[ruta.split('/')[0]] ?? 0) + 1
console.log('Por colección:', Object.entries(porColeccion).map(([k, n]) => `${k} ${n}`).join(' · '))

if (!EJECUTAR) {
  console.log('\nCuentas que se crearían:')
  for (const c of CUENTAS) console.log(`  ${c.email.padEnd(32)} ${c.nota}`)
  console.log('\nNo se escribió nada.\n')
  process.exit(0)
}

// ── Escritura ───────────────────────────────────────────────

const app = initializeApp({ credential: cert(llave), projectId: PROYECTO })
const auth = getAuth(app)
const db = getFirestore(app)

for (const c of CUENTAS) {
  const datos = { email: c.email, password: PASSWORD_DEMO, displayName: nombreCompleto(c), emailVerified: true, disabled: false }
  try {
    await auth.createUser({ uid: c.uid, ...datos })
  } catch (e) {
    if (e.code === 'auth/uid-already-exists') await auth.updateUser(c.uid, datos)
    else abortar(`No se pudo crear ${c.email}: ${e.code ?? e.message}`)
  }
}
console.log(`✔ Auth: ${CUENTAS.length} cuentas listas`)

for (let i = 0; i < docs.length; i += 400) {
  const lote = db.batch()
  for (const [ruta, datos] of docs.slice(i, i + 400)) lote.set(db.doc(ruta), datos)
  await lote.commit()
}
console.log(`✔ Firestore: ${docs.length} documentos escritos`)

console.log('\nCuentas (contraseña de todas: la constante PASSWORD_DEMO de este archivo):')
for (const c of CUENTAS) console.log(`  ${c.email.padEnd(32)} ${c.nota}`)
console.log('')
process.exit(0)
