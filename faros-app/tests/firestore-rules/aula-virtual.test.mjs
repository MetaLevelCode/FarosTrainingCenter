// ============================================================
// Aula Virtual: canal fijo `mensajes/aula:virtual/items`
//   · LECTURA: el staff y los alumnos con Plan Virtual vigente
//   · ESCRITURA: solo admin y profesor — el alumno queda en solo lectura,
//     aunque falsifique el rol con el que firma el mensaje
//   · en TODOS los canales el rol firmado (autorRol) es el real: un profesor
//     no sale como Admin ni un alumno como Coach
// + pruebas de REGRESIÓN de los canales que ya existían (dm: y grupo:), para
//   demostrar que agregar el Aula no abrió ni rompió nada.
// ============================================================

import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { assertFails, assertSucceeds, como, crearEntorno, reiniciar, repetir, sin } from './helpers.mjs'

const AULA = 'mensajes/aula:virtual/items'
const DM = 'mensajes/dm:prof1:alum1/items'
const GRUPO = 'mensajes/grupo:knowill/items'

const mensaje = (sobre = {}) => ({ autorId: 'prof1', autorNombre: 'Ana', autorRol: 'entrenador', texto: 'Aviso para todos', ts: 1000, ...sobre })
const delAlumno = (sobre = {}) => mensaje({ autorId: 'alum1', autorNombre: 'Mateo', autorRol: 'alumno', texto: 'Hola profe', ...sobre })

async function sembrar(d) {
  await d.doc(`${AULA}/m1`).set(mensaje())
  await d.doc(`${DM}/d1`).set(mensaje())
  await d.doc('mensajes/grupo:knowill').set({ participantes: ['alum1'] })
  await d.doc(`${GRUPO}/g1`).set(mensaje())
  await d.doc('mensajes/aula:otra/items/o1').set(mensaje())   // un canal "parecido" que NO es el Aula
}

let entorno
before(async () => { entorno = await crearEntorno() })
after(async () => { await entorno.cleanup() })
beforeEach(() => reiniciar(entorno, sembrar))
const db = (uid) => como(entorno, uid)

// ── Aula: lectura ───────────────────────────────────────────

describe('Aula Virtual · lectura', () => {
  it('un alumno lee un aviso', () => assertSucceeds(db('alum1').doc(`${AULA}/m1`).get()))
  it('un alumno lista los avisos', async () => {
    const snap = await assertSucceeds(db('alum1').collection(AULA).orderBy('ts').get())
    assert.equal(snap.size, 1)
  })
  it('cualquier alumno con Plan Virtual, aunque no tenga nada que ver con el aviso', () => assertSucceeds(db('alum2').collection(AULA).get()))
  it('un alumno sin Plan Virtual NO', () => assertFails(db('presencial').collection(AULA).get()))
  it('un alumno con el plan vencido NO', () => assertFails(db('vencido').collection(AULA).get()))
  it('un profesor lee', () => assertSucceeds(db('prof2').collection(AULA).get()))
  it('el admin lee', () => assertSucceeds(db('admin1').collection(AULA).get()))

  it('sin sesión NO', () => assertFails(db(null).collection(AULA).get()))
  it('un alumno suspendido NO', () => assertFails(db('suspendido').collection(AULA).get()))
  it('un profesor suspendido NO', () => assertFails(db('profSuspendido').collection(AULA).get()))
  it('un autenticado sin documento en usuarios NO', () => assertFails(db('sinPerfil').collection(AULA).get()))

  it('el documento de control del canal no lo lee un alumno (no hay participantes que listar)', () =>
    assertFails(db('alum1').doc('mensajes/aula:virtual').get()))
  it('ni un profesor', () => assertFails(db('prof1').doc('mensajes/aula:virtual').get()))
  it('el admin sí', () => assertSucceeds(db('admin1').doc('mensajes/aula:virtual').get()))
})

// ── Aula: escritura ─────────────────────────────────────────

describe('Aula Virtual · escritura', () => {
  it('un profesor publica un aviso', () => assertSucceeds(db('prof1').collection(AULA).add(mensaje())))
  it('un profesor publica con foto', () => assertSucceeds(db('prof1').collection(AULA).add(mensaje({ autorFoto: 'https://ejemplo.co/foto.jpg' }))))
  it('un profesor firma como entrenador', () => assertSucceeds(db('prof1').collection(AULA).add(mensaje({ autorRol: 'entrenador' }))))
  it('un profesor NO firma como admin', () => assertFails(db('prof1').collection(AULA).add(mensaje({ autorRol: 'admin' }))))
  it('el admin publica como admin', () => assertSucceeds(db('admin1').collection(AULA).add(mensaje({ autorId: 'admin1', autorNombre: 'Luis', autorRol: 'admin' }))))
  it('el admin publica como entrenador', () => assertSucceeds(db('admin1').collection(AULA).add(mensaje({ autorId: 'admin1', autorRol: 'entrenador' }))))
  it('acepta un texto de exactamente 2000 caracteres', () => assertSucceeds(db('prof1').collection(AULA).add(mensaje({ texto: repetir('t', 2000) }))))

  // El alumno NO escribe, ni diciendo que es otra cosa.
  it('un alumno NO escribe en el Aula', () => assertFails(db('alum1').collection(AULA).add(delAlumno())))
  it('un alumno NO escribe haciéndose pasar por entrenador', () => assertFails(db('alum1').collection(AULA).add(delAlumno({ autorRol: 'entrenador' }))))
  it('un alumno NO escribe haciéndose pasar por admin', () => assertFails(db('alum1').collection(AULA).add(delAlumno({ autorRol: 'admin' }))))
  it('un alumno NO escribe poniendo el uid de un profesor', () => assertFails(db('alum1').collection(AULA).add(mensaje({ autorId: 'prof1' }))))

  // El staff no puede falsificar quién habla.
  it('un profesor NO firma como alumno en el Aula', () => assertFails(db('prof1').collection(AULA).add(mensaje({ autorRol: 'alumno' }))))
  it('un profesor NO publica a nombre de otro profesor', () => assertFails(db('prof1').collection(AULA).add(mensaje({ autorId: 'prof2' }))))
  it('un profesor NO publica con un rol inventado', () => assertFails(db('prof1').collection(AULA).add(mensaje({ autorRol: 'superadmin' }))))

  it('rechaza un texto de 2001 caracteres', () => assertFails(db('prof1').collection(AULA).add(mensaje({ texto: repetir('t', 2001) }))))
  it('rechaza un texto que no es texto', () => assertFails(db('prof1').collection(AULA).add(mensaje({ texto: 42 }))))
  it('rechaza un campo de más', () => assertFails(db('prof1').collection(AULA).add(mensaje({ extra: 'x' }))))
  it('rechaza sin la clave texto', () => assertFails(db('prof1').collection(AULA).add(sin(mensaje(), 'texto'))))
  it('rechaza sin la clave autorRol', () => assertFails(db('prof1').collection(AULA).add(sin(mensaje(), 'autorRol'))))

  it('un profesor suspendido NO publica', () => assertFails(db('profSuspendido').collection(AULA).add(mensaje({ autorId: 'profSuspendido' }))))
  it('sin sesión NO publica', () => assertFails(db(null).collection(AULA).add(mensaje())))
  it('un autenticado sin documento en usuarios NO publica', () => assertFails(db('sinPerfil').collection(AULA).add(mensaje({ autorId: 'sinPerfil' }))))

  // Solo el id EXACTO es el Aula: un nombre parecido no es un canal de anuncios.
  it('un profesor NO escribe en un canal "aula:" parecido', async () => {
    await assertFails(db('prof1').collection('mensajes/aula:otra/items').add(mensaje()))
    await assertFails(db('prof1').collection('mensajes/aula:Virtual/items').add(mensaje()))
    await assertFails(db('prof1').collection('mensajes/aula:virtual2/items').add(mensaje()))
  })
  it('un alumno NO lee un canal "aula:" parecido', () => assertFails(db('alum1').collection('mensajes/aula:otra/items').get()))
})

describe('Aula Virtual · editar y borrar', () => {
  it('el admin edita un aviso', () => assertSucceeds(db('admin1').doc(`${AULA}/m1`).update({ texto: 'Corregido' })))
  it('el admin borra un aviso', () => assertSucceeds(db('admin1').doc(`${AULA}/m1`).delete()))
  it('un profesor NO edita ni su propio aviso (v1: sin editar)', () => assertFails(db('prof1').doc(`${AULA}/m1`).update({ texto: 'Editado' })))
  it('un profesor NO borra', () => assertFails(db('prof1').doc(`${AULA}/m1`).delete()))
  it('un alumno NO edita', () => assertFails(db('alum1').doc(`${AULA}/m1`).update({ texto: 'Editado' })))
  it('un alumno NO borra', () => assertFails(db('alum1').doc(`${AULA}/m1`).delete()))
})

// ── Regresión: chat privado dm:<profesor>:<alumno> ──────────

describe('regresión · chat privado (dm:)', () => {
  it('el alumno de la conversación lee y escribe', async () => {
    await assertSucceeds(db('alum1').doc(`${DM}/d1`).get())
    await assertSucceeds(db('alum1').collection(DM).add(delAlumno()))
  })
  it('el profesor de la conversación lee y escribe', async () => {
    await assertSucceeds(db('prof1').collection(DM).get())
    await assertSucceeds(db('prof1').collection(DM).add(mensaje()))
  })
  it('el admin lee y escribe', async () => {
    await assertSucceeds(db('admin1').collection(DM).get())
    await assertSucceeds(db('admin1').collection(DM).add(mensaje({ autorId: 'admin1', autorRol: 'admin' })))
  })

  it('otro alumno NO lee', () => assertFails(db('alum2').collection(DM).get()))
  it('otro alumno NO escribe', () => assertFails(db('alum2').collection(DM).add(delAlumno({ autorId: 'alum2' }))))
  it('otro profesor NO lee', () => assertFails(db('prof2').collection(DM).get()))
  it('otro profesor NO escribe', () => assertFails(db('prof2').collection(DM).add(mensaje({ autorId: 'prof2' }))))
  it('el alumno NO escribe a nombre del profesor', () => assertFails(db('alum1').collection(DM).add(mensaje({ autorId: 'prof1' }))))
  it('el alumno NO firma como entrenador ni como admin', async () => {
    await assertFails(db('alum1').collection(DM).add(delAlumno({ autorRol: 'entrenador' })))
    await assertFails(db('alum1').collection(DM).add(delAlumno({ autorRol: 'admin' })))
  })
  it('el profesor NO firma como admin ni como alumno', async () => {
    await assertFails(db('prof1').collection(DM).add(mensaje({ autorRol: 'admin' })))
    await assertFails(db('prof1').collection(DM).add(mensaje({ autorRol: 'alumno' })))
  })
  it('el admin también puede firmar como entrenador (el portal lo hace)', () =>
    assertSucceeds(db('admin1').collection(DM).add(mensaje({ autorId: 'admin1', autorRol: 'entrenador' }))))
  it('sin sesión NO', () => assertFails(db(null).collection(DM).get()))
  it('nadie edita ni borra (solo admin)', async () => {
    await assertFails(db('alum1').doc(`${DM}/d1`).delete())
    await assertFails(db('prof1').doc(`${DM}/d1`).update({ texto: 'x' }))
    await assertSucceeds(db('admin1').doc(`${DM}/d1`).delete())
  })
  it('el Aula NO abrió los privados: un alumno que lee el Aula sigue sin leer el dm ajeno', async () => {
    await assertSucceeds(db('alum2').collection(AULA).get())
    await assertFails(db('alum2').collection(DM).get())
  })
})

// ── Regresión: muro de grupo grupo:<slug> ───────────────────

describe('regresión · muro de grupo (grupo:)', () => {
  it('un participante lee y escribe', async () => {
    await assertSucceeds(db('alum1').collection(GRUPO).get())
    await assertSucceeds(db('alum1').collection(GRUPO).add(delAlumno()))
  })
  it('un alumno que NO es participante NO lee ni escribe', async () => {
    await assertFails(db('alum2').collection(GRUPO).get())
    await assertFails(db('alum2').collection(GRUPO).add(delAlumno({ autorId: 'alum2' })))
  })
  it('un participante NO firma como entrenador ni como admin', async () => {
    await assertFails(db('alum1').collection(GRUPO).add(delAlumno({ autorRol: 'entrenador' })))
    await assertFails(db('alum1').collection(GRUPO).add(delAlumno({ autorRol: 'admin' })))
  })
  it('un profesor que no está en la lista de participantes NO entra', () => assertFails(db('prof1').collection(GRUPO).get()))
  it('el admin entra', () => assertSucceeds(db('admin1').collection(GRUPO).get()))
  it('el documento de control del grupo solo lo lee el admin', async () => {
    await assertFails(db('alum1').doc('mensajes/grupo:knowill').get())
    await assertSucceeds(db('admin1').doc('mensajes/grupo:knowill').get())
  })
  it('un alumno NO se agrega a sí mismo como participante', () =>
    assertFails(db('alum2').doc('mensajes/grupo:knowill').update({ participantes: ['alum1', 'alum2'] })))
  it('el Aula NO abrió los grupos: un alumno que lee el Aula sigue sin leer un grupo ajeno', async () => {
    await assertSucceeds(db('alum2').collection(AULA).get())
    await assertFails(db('alum2').collection(GRUPO).get())
  })
})
