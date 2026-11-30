// ============================================================
// virtual_tiempos/{id} — marcas personales autodeclaradas
//   · `publico:true` las hace visibles para todos (ranking); si no, solo su dueño
//   · el alumno crea las suyas, cambia SOLO publico/nota y las borra
//   · registrar o dejar pública una marca exige Plan Virtual vigente
//   · el nombre es el de su perfil (accesoVirtual.nombre), la fecha no es
//     futura y la hora de registro la pone el servidor
//   · el tiempo y la prueba no se editan (una marca no "mejora" en silencio)
//   · el staff puede borrar marcas dudosas (moderación)
// ============================================================

import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import firebase from 'firebase/compat/app'
import 'firebase/compat/firestore'
import { assertFails, assertSucceeds, como, crearEntorno, reiniciar, repetir, sin } from './helpers.mjs'

const COL = 'virtual_tiempos'

/** serverTimestamp(): lo que manda la app y lo único que aceptan las reglas en creadoEn. */
const horaServidor = () => firebase.firestore.FieldValue.serverTimestamp()

/** 'yyyy-MM-dd' en Colombia (UTC-5) desplazado `dias` desde hoy. */
const diaColombia = (dias) => new Date(Date.now() - 5 * 3_600_000 + dias * 86_400_000).toISOString().slice(0, 10)

const marca = (sobre = {}) => ({
  alumnoId: 'alum1', nombreAlumno: 'Mateo V.', prueba: 'libre-50', tiempoCs: 3245, fecha: '2026-10-20',
  publico: true, nota: null, creadoEn: horaServidor(), ...sobre,
})

// Las 20 pruebas del catálogo (src/lib/virtual/pruebas.ts): reglas y código deben coincidir.
const PRUEBAS = [
  'libre-50', 'libre-100', 'libre-200', 'libre-400', 'libre-800', 'libre-1500',
  'libre_larga-2000', 'libre_larga-3000', 'libre_larga-5000',
  'espalda-50', 'espalda-100', 'espalda-200',
  'pecho-50', 'pecho-100', 'pecho-200',
  'mariposa-50', 'mariposa-100', 'mariposa-200',
  'combinado-200', 'combinado-400',
]

async function sembrar(d) {
  await d.doc(`${COL}/a1-pub`).set(marca())
  await d.doc(`${COL}/a1-priv`).set(marca({ publico: false, tiempoCs: 3200 }))
  await d.doc(`${COL}/a2-pub`).set(marca({ alumnoId: 'alum2', nombreAlumno: 'Camila R.', tiempoCs: 3300 }))
  await d.doc(`${COL}/a2-priv`).set(marca({ alumnoId: 'alum2', nombreAlumno: 'Camila R.', publico: false }))
  await d.doc(`${COL}/a2-pub-100`).set(marca({ alumnoId: 'alum2', nombreAlumno: 'Camila R.', prueba: 'libre-100', tiempoCs: 7000 }))
}

let entorno
before(async () => { entorno = await crearEntorno() })
after(async () => { await entorno.cleanup() })
beforeEach(() => reiniciar(entorno, sembrar))
const db = (uid) => como(entorno, uid)

// ── Lectura de una marca ────────────────────────────────────

describe('lectura de una marca (get)', () => {
  it('el dueño lee su marca pública', () => assertSucceeds(db('alum1').doc(`${COL}/a1-pub`).get()))
  it('el dueño lee su marca PRIVADA', () => assertSucceeds(db('alum1').doc(`${COL}/a1-priv`).get()))
  it('otro alumno lee la marca PÚBLICA', () => assertSucceeds(db('alum2').doc(`${COL}/a1-pub`).get()))
  it('otro alumno NO lee la marca PRIVADA', () => assertFails(db('alum2').doc(`${COL}/a1-priv`).get()))
  it('un profesor lee las públicas', () => assertSucceeds(db('prof1').doc(`${COL}/a1-pub`).get()))
  it('un profesor NO lee las privadas de un alumno', () => assertFails(db('prof1').doc(`${COL}/a1-priv`).get()))
  it('el admin lee todo', async () => {
    await assertSucceeds(db('admin1').doc(`${COL}/a1-priv`).get())
    await assertSucceeds(db('admin1').doc(`${COL}/a1-pub`).get())
  })
  it('sin sesión NO', () => assertFails(db(null).doc(`${COL}/a1-pub`).get()))
  it('un alumno suspendido NO lee las públicas de otros', () => assertFails(db('suspendido').doc(`${COL}/a1-pub`).get()))
  it('un profesor suspendido NO lee las públicas', () => assertFails(db('profSuspendido').doc(`${COL}/a1-pub`).get()))
  it('un autenticado sin documento en usuarios NO lee las públicas', () => assertFails(db('sinPerfil').doc(`${COL}/a1-pub`).get()))
})

// ── Consultas (el ranking y "mis tiempos") ──────────────────

describe('lectura de colecciones (list)', () => {
  it('el ranking: públicas de una prueba (la consulta exacta de la app, con limit)', async () => {
    const snap = await assertSucceeds(
      db('alum2').collection(COL).where('publico', '==', true).where('prueba', '==', 'libre-50').limit(1000).get(),
    )
    assert.deepEqual(snap.docs.map((x) => x.id).sort(), ['a1-pub', 'a2-pub'])
    assert.ok(snap.docs.every((x) => x.data().publico === true))
  })

  it('"mis tiempos": todas las propias, públicas y privadas', async () => {
    const snap = await assertSucceeds(db('alum1').collection(COL).where('alumnoId', '==', 'alum1').get())
    assert.equal(snap.size, 2)
  })

  it('públicas de un alumno concreto', () =>
    assertSucceeds(db('alum2').collection(COL).where('publico', '==', true).where('alumnoId', '==', 'alum1').get()))

  it('un profesor ve el ranking', () =>
    assertSucceeds(db('prof1').collection(COL).where('publico', '==', true).where('prueba', '==', 'libre-50').get()))

  it('el admin lista toda la colección, privadas incluidas', async () => {
    const snap = await assertSucceeds(db('admin1').collection(COL).get())
    assert.equal(snap.size, 5)
  })

  it('el alumno NO lista sin filtro (traería privadas ajenas)', () => assertFails(db('alum1').collection(COL).get()))
  it('NO lista solo por prueba (sin filtrar por publico)', () => assertFails(db('alum1').collection(COL).where('prueba', '==', 'libre-50').get()))
  it('NO lista las de otro alumno sin filtrar por publico', () => assertFails(db('alum1').collection(COL).where('alumnoId', '==', 'alum2').get()))
  it('NO lista las PRIVADAS (publico == false) de nadie más', () => assertFails(db('alum1').collection(COL).where('publico', '==', false).get()))
  it('un profesor NO lista sin filtrar por publico', () => assertFails(db('prof1').collection(COL).get()))
  it('sin sesión NO', () => assertFails(db(null).collection(COL).where('publico', '==', true).get()))
  it('un alumno suspendido NO ve el ranking', () =>
    assertFails(db('suspendido').collection(COL).where('publico', '==', true).where('prueba', '==', 'libre-50').get()))
})

// ── Creación ────────────────────────────────────────────────

const VALIDAS = [
  ['una marca pública', marca()],
  ['una marca privada', marca({ publico: false })],
  ['con nota', marca({ nota: 'Piscina de 25 m, competencia interna' })],
  ['nota de exactamente 280 caracteres', marca({ nota: repetir('n', 280) })],
  ['el tiempo mínimo (1500 cs = 15 s)', marca({ tiempoCs: 1500 })],
  ['el tiempo máximo (4320000 cs = 12 h)', marca({ prueba: 'libre_larga-5000', tiempoCs: 4320000 })],
  ['una marca de hoy (en Colombia)', marca({ fecha: diaColombia(0) })],
  ['una fecha con ceros a la izquierda (5 de enero)', marca({ fecha: '2026-01-05' })],
  ...PRUEBAS.map((p) => [`la prueba ${p}`, marca({ prueba: p })]),
]

const INVALIDAS = [
  ['alumnoId de otro alumno', marca({ alumnoId: 'alum2' })],
  ['prueba inventada', marca({ prueba: 'libre-75' })],
  ['estilo inventado', marca({ prueba: 'delfin-50' })],
  ['distancia que ese estilo no tiene', marca({ prueba: 'espalda-400' })],
  ['prueba vacía', marca({ prueba: '' })],
  ['prueba con mayúsculas', marca({ prueba: 'Libre-50' })],
  ['tiempo 1499 (bajo el mínimo)', marca({ tiempoCs: 1499 })],
  ['tiempo 4320001 (sobre el máximo)', marca({ tiempoCs: 4320001 })],
  ['tiempo 0', marca({ tiempoCs: 0 })],
  ['tiempo negativo', marca({ tiempoCs: -3245 })],
  ['tiempo decimal', marca({ tiempoCs: 3245.5 })],
  ['tiempo como texto', marca({ tiempoCs: '3245' })],
  ['fecha sin ceros', marca({ fecha: '2026-1-5' })],
  ['mes 13', marca({ fecha: '2026-13-01' })],
  ['mes 99 (rompería la tabla del ranking de los demás)', marca({ fecha: '2026-99-01' })],
  ['día 32', marca({ fecha: '2026-10-32' })],
  ['fecha vacía', marca({ fecha: '' })],
  ['publico como texto', marca({ publico: 'si' })],
  ['publico en null', marca({ publico: null })],
  ['nota de 281 caracteres', marca({ nota: repetir('n', 281) })],
  ['nota que no es texto', marca({ nota: 5 })],
  ['nombre de 61 caracteres', marca({ nombreAlumno: repetir('a', 61) })],
  ['nombre que no es texto', marca({ nombreAlumno: 7 })],
  ['un nombre distinto al de su perfil', marca({ nombreAlumno: 'Mateo Vargas' })],
  ['el nombre de otro alumno', marca({ nombreAlumno: 'Camila R.' })],
  ['una marca de mañana (en Colombia)', marca({ fecha: diaColombia(1) })],
  ['una fecha muy en el futuro', marca({ fecha: '2099-01-01' })],
  ['creadoEn puesto por el navegador', marca({ creadoEn: Date.now() })],
  ['creadoEn con otra hora', marca({ creadoEn: firebase.firestore.Timestamp.fromMillis(Date.now() - 60_000) })],
  ['un campo de más', marca({ extra: 'x' })],
  ['falta la clave nota', sin(marca(), 'nota')],
  ['falta la clave publico', sin(marca(), 'publico')],
  ['falta la clave creadoEn', sin(marca(), 'creadoEn')],
  ['falta la clave fecha', sin(marca(), 'fecha')],
  ['creadoEn como texto', marca({ creadoEn: 'ahora' })],
]

describe('creación', () => {
  for (const [nombre, datos] of VALIDAS) {
    it(`acepta ${nombre}`, () => assertSucceeds(db('alum1').collection(COL).add(datos)))
  }
  for (const [nombre, datos] of INVALIDAS) {
    it(`rechaza ${nombre}`, () => assertFails(db('alum1').collection(COL).add(datos)))
  }

  it('cada alumno firma con el nombre de su propio perfil', () =>
    assertSucceeds(db('alum2').collection(COL).add(marca({ alumnoId: 'alum2', nombreAlumno: 'Camila R.' }))))
  it('rechaza a un alumno sin Plan Virtual', () => assertFails(db('presencial').collection(COL).add(marca({ alumnoId: 'presencial' }))))
  it('rechaza a un alumno con el plan vencido', () =>
    assertFails(db('vencido').collection(COL).add(marca({ alumnoId: 'vencido', nombreAlumno: 'Vera V.' }))))
  it('rechaza a un profesor (las marcas son de los alumnos)', () => assertFails(db('prof1').collection(COL).add(marca({ alumnoId: 'prof1' }))))
  it('rechaza al admin', () => assertFails(db('admin1').collection(COL).add(marca({ alumnoId: 'admin1' }))))
  it('rechaza a un alumno suspendido', () =>
    assertFails(db('suspendido').collection(COL).add(marca({ alumnoId: 'suspendido', nombreAlumno: 'Sara S.' }))))
  it('rechaza sin sesión', () => assertFails(db(null).collection(COL).add(marca())))
})

// ── Actualización ───────────────────────────────────────────

describe('actualización por el dueño', () => {
  const ruta = `${COL}/a1-pub`
  it('publica / oculta la marca', async () => {
    await assertSucceeds(db('alum1').doc(ruta).update({ publico: false }))
    await assertSucceeds(db('alum1').doc(ruta).update({ publico: true }))
  })
  it('agrega una nota', () => assertSucceeds(db('alum1').doc(ruta).update({ nota: 'Con aletas no cuenta' })))
  it('quita la nota (null)', () => assertSucceeds(db('alum1').doc(ruta).update({ nota: null })))
  it('cambia publico y nota a la vez', () => assertSucceeds(db('alum1').doc(ruta).update({ publico: false, nota: 'Privada por ahora' })))

  it('NO puede "mejorar" el tiempo', () => assertFails(db('alum1').doc(ruta).update({ tiempoCs: 2000 })))
  it('NO puede cambiar la prueba', () => assertFails(db('alum1').doc(ruta).update({ prueba: 'libre-100' })))
  it('NO puede cambiar la fecha', () => assertFails(db('alum1').doc(ruta).update({ fecha: '2026-01-01' })))
  it('NO puede cambiar el nombre mostrado', () => assertFails(db('alum1').doc(ruta).update({ nombreAlumno: 'Otro N.' })))
  it('NO puede cedérsela a otro alumno', () => assertFails(db('alum1').doc(ruta).update({ alumnoId: 'alum2' })))
  it('NO puede tocar creadoEn', () => assertFails(db('alum1').doc(ruta).update({ creadoEn: 1 })))
  it('NO puede añadir campos', () => assertFails(db('alum1').doc(ruta).update({ extra: 1 })))
  it('NO acepta publico que no sea booleano', () => assertFails(db('alum1').doc(ruta).update({ publico: 'si' })))
  it('NO acepta una nota de 281 caracteres', () => assertFails(db('alum1').doc(ruta).update({ nota: repetir('n', 281) })))
  it('NO acepta una nota que no sea texto', () => assertFails(db('alum1').doc(ruta).update({ nota: 5 })))
  it('no mezcla un cambio permitido con uno prohibido', () => assertFails(db('alum1').doc(ruta).update({ publico: false, tiempoCs: 2000 })))
})

describe('actualización sin Plan Virtual vigente', () => {
  beforeEach(() => reiniciar(entorno, async (d) => {
    await d.doc(`${COL}/v-pub`).set(marca({ alumnoId: 'vencido', nombreAlumno: 'Vera V.' }))
    await d.doc(`${COL}/v-priv`).set(marca({ alumnoId: 'vencido', nombreAlumno: 'Vera V.', publico: false }))
  }))
  it('oculta su marca pública', () => assertSucceeds(db('vencido').doc(`${COL}/v-pub`).update({ publico: false })))
  it('edita la nota de una privada', () => assertSucceeds(db('vencido').doc(`${COL}/v-priv`).update({ nota: 'Solo para mí' })))
  it('borra las suyas', () => assertSucceeds(db('vencido').doc(`${COL}/v-pub`).delete()))
  it('NO publica una privada', () => assertFails(db('vencido').doc(`${COL}/v-priv`).update({ publico: true })))
  it('NO cambia la nota de una pública (la verían todos)', () => assertFails(db('vencido').doc(`${COL}/v-pub`).update({ nota: 'Nueva' })))
})

describe('actualización por otros', () => {
  const ruta = `${COL}/a1-pub`
  it('otro alumno NO publica ni oculta la marca ajena', () => assertFails(db('alum2').doc(ruta).update({ publico: false })))
  it('un profesor NO edita marcas', () => assertFails(db('prof1').doc(ruta).update({ publico: false })))
  it('ni siquiera el admin edita: modera borrando', () => assertFails(db('admin1').doc(ruta).update({ nota: 'editada' })))
  it('un alumno suspendido NO edita ni las suyas', async () => {
    await reiniciar(entorno, async (d) => { await d.doc(`${COL}/s1`).set(marca({ alumnoId: 'suspendido' })) })
    await assertFails(db('suspendido').doc(`${COL}/s1`).update({ publico: false }))
  })
  it('sin sesión NO', () => assertFails(db(null).doc(ruta).update({ publico: false })))
})

// ── Borrado ─────────────────────────────────────────────────

describe('borrado', () => {
  it('el dueño borra su marca', () => assertSucceeds(db('alum1').doc(`${COL}/a1-pub`).delete()))
  it('el dueño borra una marca privada', () => assertSucceeds(db('alum1').doc(`${COL}/a1-priv`).delete()))
  it('un profesor modera: borra una marca dudosa', () => assertSucceeds(db('prof1').doc(`${COL}/a2-pub`).delete()))
  it('el admin modera', () => assertSucceeds(db('admin1').doc(`${COL}/a2-pub`).delete()))
  it('otro alumno NO borra marcas ajenas', () => assertFails(db('alum2').doc(`${COL}/a1-pub`).delete()))
  it('sin sesión NO', () => assertFails(db(null).doc(`${COL}/a1-pub`).delete()))
})
