// ============================================================
// Script de Reinicio de Base de Datos para Producción (1 de Octubre)
// Faros Training Center
//
// Acciones:
// 1. CONSERVA:
//    - Profesores (usuarios con rol == 'profesor') con su disponibilidadPersonal.
//    - Administradores (usuarios con rol == 'admin').
//    - Colección 'grupos' (clases grupales con horarios y coaches).
//    - 'sedes', 'tarifas', 'catalogo', 'planes'.
//    - Sincroniza 'perfiles_publicos' para todos los profesores.
// 2. ELIMINA / LIMPIA:
//    - Estudiantes (usuarios con rol == 'estudiante') en Firestore y Firebase Auth.
//    - Clases personalizadas (en 'clases' con catalogo_codigo == 'personalizada').
//    - Solicitudes personalizadas ('solicitudes_personalizadas').
//    - Grupos personalizados ('grupos_personalizados').
//    - Suscripciones ('suscripciones').
//    - Transacciones ('transacciones').
//    - Movimientos financieros ('movimientos').
//    - Asistencias ('asistencias') y cancelaciones ('cancelaciones').
//    - Notificaciones ('notificaciones').
//    - Sugerencias de prueba ('sugerencias').
//    - Canales de chat personalizados en 'mensajes'.
//    - Comprobantes de pago en Firebase Storage ('comprobantes/').
//    - En profesores: resetea clasesDadas a 0, limpia suscripcionesActivas / estadisticas de prueba.
//
// Uso:
//   node scripts/reset-db.mjs --dry-run
//   node scripts/reset-db.mjs --execute
// ============================================================

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { initializeApp, cert, applicationDefault } from 'firebase-admin/app'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
import { getStorage } from 'firebase-admin/storage'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const keyPath = path.resolve(__dirname, '../../serviceAccountKey.json')

let cred
if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
  cred = cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY))
} else if (fs.existsSync(keyPath)) {
  cred = cert(JSON.parse(fs.readFileSync(keyPath, 'utf8')))
} else {
  cred = applicationDefault()
}

const app = initializeApp({
  credential: cred,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || 'faros-training-center.firebasestorage.app',
})

const db = getFirestore(app)
const auth = getAuth(app)
const storage = getStorage(app)
const bucket = storage.bucket()

const isExecute = process.argv.includes('--execute')
const isDryRun = !isExecute

console.log('====================================================')
console.log(` MODO: ${isExecute ? '⚡ EJECUCIÓN REAL (MUTANTE)' : '🔍 DRY-RUN (SOLO LECTURA)'}`)
console.log('====================================================\n')

async function run() {
  // 1. Auditar usuarios
  const usuariosSnap = await db.collection('usuarios').get()
  const profesores = []
  const admins = []
  const estudiantes = []
  const otrosUsuarios = []

  for (const doc of usuariosSnap.docs) {
    const data = doc.data()
    const item = { uid: doc.id, ...data }
    if (data.rol === 'profesor') {
      profesores.push(item)
    } else if (data.rol === 'admin') {
      admins.push(item)
    } else if (data.rol === 'estudiante') {
      estudiantes.push(item)
    } else {
      otrosUsuarios.push(item)
    }
  }

  console.log(`📋 USUARIOS TOTALES: ${usuariosSnap.size}`)
  console.log(`  - Profesores a MANTENER (${profesores.length}):`)
  profesores.forEach(p => console.log(`      ✓ ${p.nombres} ${p.apellidos} (${p.email}) - UID: ${p.uid}`))
  console.log(`  - Admins a MANTENER (${admins.length}):`)
  admins.forEach(a => console.log(`      ✓ ${a.nombres || 'Admin'} ${a.apellidos || ''} (${a.email}) - UID: ${a.uid}`))
  console.log(`  - Estudiantes a ELIMINAR (${estudiantes.length}):`)
  estudiantes.forEach(e => console.log(`      ✗ ${e.nombres} ${e.apellidos} (${e.email}) - UID: ${e.uid}`))

  if (otrosUsuarios.length > 0) {
    console.log(`  - Otros usuarios sin rol claro (${otrosUsuarios.length}):`)
    otrosUsuarios.forEach(o => console.log(`      ? ${o.email} (rol: ${o.rol})`))
  }

  // 2. Clases: distinguir grupales vs personalizadas
  const clasesSnap = await db.collection('clases').get()
  const clasesPersonalizadas = []
  const clasesGrupales = []

  for (const doc of clasesSnap.docs) {
    const data = doc.data()
    if (data.catalogo_codigo === 'personalizada' || data.nombre_clase?.startsWith('Personalizada — ')) {
      clasesPersonalizadas.push({ id: doc.id, ...data })
    } else {
      clasesGrupales.push({ id: doc.id, ...data })
    }
  }

  console.log(`\n📅 CLASES:`)
  console.log(`  - Clases personalizadas a ELIMINAR (${clasesPersonalizadas.length})`)
  clasesPersonalizadas.forEach(c => console.log(`      ✗ ${c.nombre_clase} (${c.id})`))
  console.log(`  - Clases grupales a MANTENER (limpiando inscritos de prueba): (${clasesGrupales.length})`)
  clasesGrupales.forEach(c => console.log(`      ✓ ${c.nombre_clase} (${c.id}) - Inscritos: ${c.estudiantes_inscritos?.length || 0}`))

  // 3. Solicitudes personalizadas
  const solSnap = await db.collection('solicitudes_personalizadas').get()
  console.log(`\n📩 SOLICITUDES PERSONALIZADAS a ELIMINAR: ${solSnap.size}`)
  solSnap.docs.forEach(d => console.log(`      ✗ Solicitud ${d.id} (${d.data().nombreAlumno})`))

  // 4. Grupos personalizados
  const gpSnap = await db.collection('grupos_personalizados').get()
  console.log(`\n👥 GRUPOS PERSONALIZADOS a ELIMINAR: ${gpSnap.size}`)

  // 5. Suscripciones
  const suscSnap = await db.collection('suscripciones').get()
  console.log(`\n💳 SUSCRIPCIONES a ELIMINAR: ${suscSnap.size}`)
  suscSnap.docs.forEach(d => console.log(`      ✗ Suscripción ${d.id} (Usuario: ${d.data().usuarioId})`))

  // 6. Transacciones y Movimientos
  const txSnap = await db.collection('transacciones').get()
  console.log(`\n💰 TRANSACCIONES a ELIMINAR: ${txSnap.size}`)
  txSnap.docs.forEach(d => console.log(`      ✗ Tx ${d.id}: $${d.data().monto} (${d.data().nombre_usuario})`))

  const movSnap = await db.collection('movimientos').get()
  console.log(`\n📊 MOVIMIENTOS a ELIMINAR: ${movSnap.size}`)
  movSnap.docs.forEach(d => console.log(`      ✗ Mov ${d.id}: $${d.data().monto} - ${d.data().descripcion}`))

  // 7. Asistencias y Cancelaciones
  const asistSnap = await db.collection('asistencias').get()
  console.log(`\n📝 ASISTENCIAS a ELIMINAR: ${asistSnap.size}`)
  const cancSnap = await db.collection('cancelaciones').get()
  console.log(`❌ CANCELACIONES a ELIMINAR: ${cancSnap.size}`)

  // 8. Notificaciones y Sugerencias
  const notifSnap = await db.collection('notificaciones').get()
  console.log(`\n🔔 NOTIFICACIONES a ELIMINAR: ${notifSnap.size}`)
  const sugSnap = await db.collection('sugerencias').get()
  console.log(`💡 SUGERENCIAS a ELIMINAR: ${sugSnap.size}`)

  // 9. Mensajes / Canales
  const msgSnap = await db.collection('mensajes').get()
  console.log(`\n💬 CANALES DE MENSAJES a ELIMINAR: ${msgSnap.size}`)
  msgSnap.docs.forEach(d => console.log(`      ✗ Canal ${d.id} (${d.data().nombre || d.id})`))

  // 10. Storage comprobantes
  let comprobantesFiles = []
  try {
    const [files] = await bucket.getFiles({ prefix: 'comprobantes/' })
    comprobantesFiles = files
    console.log(`\n📁 STORAGE: Archivos en comprobantes/ a ELIMINAR: ${comprobantesFiles.length}`)
  } catch (err) {
    console.warn('No se pudo listar comprobantes en storage:', err.message)
  }

  // Si estamos en dry-run, salir aquí
  if (isDryRun) {
    console.log('\n----------------------------------------------------')
    console.log('✅ DRY-RUN COMPLETADO CON ÉXITO.')
    console.log('Para ejecutar los cambios reales, ejecuta:')
    console.log('node scripts/reset-db.mjs --execute')
    console.log('----------------------------------------------------')
    return
  }

  // ==========================================================
  // EJECUCIÓN REAL
  // ==========================================================
  console.log('\n🚀 INICIANDO LIMPIEZA REAL...')

  // Helper para procesar batches
  async function deleteDocs(docs, label) {
    if (docs.length === 0) return
    console.log(`  Borrando ${docs.length} documentos de ${label}...`)
    const CHUNK_SIZE = 400
    for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
      const chunk = docs.slice(i, i + CHUNK_SIZE)
      const batch = db.batch()
      for (const d of chunk) {
        batch.delete(d.ref || d)
      }
      await batch.commit()
    }
  }

  // A. Borrar Clases Personalizadas
  await deleteDocs(clasesPersonalizadas.map(c => db.collection('clases').doc(c.id)), 'clases personalizadas')

  // B. Limpiar estudiantes_inscritos en Clases Grupales
  if (clasesGrupales.length > 0) {
    console.log(`  Limpiando estudiantes_inscritos de ${clasesGrupales.length} clases grupales...`)
    const batch = db.batch()
    for (const cg of clasesGrupales) {
      batch.update(db.collection('clases').doc(cg.id), {
        estudiantes_inscritos: [],
        cargosSuscripcion: {},
        actualizadoEn: Date.now(),
      })
    }
    await batch.commit()
  }

  // C. Borrar Solicitudes Personalizadas
  await deleteDocs(solSnap.docs, 'solicitudes_personalizadas')

  // D. Borrar Grupos Personalizados
  await deleteDocs(gpSnap.docs, 'grupos_personalizados')

  // E. Borrar Suscripciones
  await deleteDocs(suscSnap.docs, 'suscripciones')

  // F. Borrar Transacciones
  await deleteDocs(txSnap.docs, 'transacciones')

  // G. Borrar Movimientos
  await deleteDocs(movSnap.docs, 'movimientos')

  // H. Borrar Asistencias y Cancelaciones
  await deleteDocs(asistSnap.docs, 'asistencias')
  await deleteDocs(cancSnap.docs, 'cancelaciones')

  // I. Borrar Notificaciones y Sugerencias
  await deleteDocs(notifSnap.docs, 'notificaciones')
  await deleteDocs(sugSnap.docs, 'sugerencias')

  // J. Borrar Canales de Mensajes y sus subcolecciones
  for (const doc of msgSnap.docs) {
    const itemsSnap = await doc.ref.collection('items').get()
    if (!itemsSnap.empty) {
      await deleteDocs(itemsSnap.docs, `mensajes/${doc.id}/items`)
    }
    await doc.ref.delete()
  }

  // K. Borrar Estudiantes en Firestore y Firebase Auth
  console.log(`  Borrando ${estudiantes.length} estudiantes de Firestore y Firebase Auth...`)
  for (const est of estudiantes) {
    // Firestore
    await db.collection('usuarios').doc(est.uid).delete()
    // Firebase Auth
    try {
      await auth.deleteUser(est.uid)
      console.log(`    ✓ Auth eliminado: ${est.email} (${est.uid})`)
    } catch (authErr) {
      console.warn(`    ⚠️ Error al borrar auth ${est.uid}: ${authErr.message}`)
    }
    // Avatar en storage si existe
    try {
      await bucket.file(`perfiles/${est.uid}/avatar.jpg`).delete({ ignoreNotFound: true })
    } catch (_) {}
  }

  // L. Borrar archivos en storage (comprobantes/)
  if (comprobantesFiles.length > 0) {
    console.log(`  Borrando ${comprobantesFiles.length} comprobantes en Storage...`)
    for (const f of comprobantesFiles) {
      try {
        await f.delete()
      } catch (err) {
        console.warn(`    ⚠️ Error borrando ${f.name}: ${err.message}`)
      }
    }
  }

  // M. Limpiar / Resetear profesores para el nuevo inicio
  console.log('  Actualizando profesores (limpiando estadísticas / pruebas)...')
  const batchProfes = db.batch()
  for (const prof of profesores) {
    const ref = db.collection('usuarios').doc(prof.uid)
    batchProfes.update(ref, {
      clasesDadas: 0,
      suscripcionActiva: FieldValue.delete(),
      suscripcionesActivas: {},
      estadisticas: FieldValue.delete(),
    })
  }
  await batchProfes.commit()

  // N. Sincronizar perfiles_publicos para todos los profesores
  console.log('  Sincronizando perfiles_publicos para todos los profesores...')
  const batchPub = db.batch()
  for (const prof of profesores) {
    batchPub.set(db.collection('perfiles_publicos').doc(prof.uid), {
      nombres: prof.nombres ?? '',
      apellidos: prof.apellidos ?? '',
      rol: 'profesor',
    })
  }
  await batchPub.commit()

  console.log('\n====================================================')
  console.log('🎉 REINICIO DE BASE DE DATOS COMPLETADO CON ÉXITO!')
  console.log('====================================================')
}

run().catch(console.error)
