// ============================================================
// usuarios/{uid}.accesoVirtual — lo que abre la Zona Virtual en las reglas
//   · lo escriben el admin (aprobar / editar un plan) y el servidor
//   · el alumno no se lo da, no lo extiende ni cambia su nombre de ranking,
//     tampoco al registrarse
//   · lo que abre en cada colección se prueba en su propio archivo
// ============================================================

import { after, before, beforeEach, describe, it } from 'node:test'
import { accesoVirtual, assertFails, assertSucceeds, como, crearEntorno, reiniciar } from './helpers.mjs'

let entorno
before(async () => { entorno = await crearEntorno() })
after(async () => { await entorno.cleanup() })
beforeEach(() => reiniciar(entorno))
const db = (uid) => como(entorno, uid)

const registro = (sobre = {}) => ({
  nombres: 'Nuevo', apellidos: 'Alumno', cedula: '9', email: 'nuevo@prueba.co', rol: 'estudiante', ...sobre,
})

describe('usuarios/{uid}.accesoVirtual', () => {
  it('un alumno sin plan NO se da acceso', () =>
    assertFails(db('presencial').doc('usuarios/presencial').update({ accesoVirtual: accesoVirtual('Pedro P.') })))
  it('un alumno con el plan vencido NO lo extiende', () =>
    assertFails(db('vencido').doc('usuarios/vencido').update({ 'accesoVirtual.hasta': Date.now() + 86_400_000 })))
  it('un alumno NO cambia el nombre con el que sale en el ranking', () =>
    assertFails(db('alum1').doc('usuarios/alum1').update({ 'accesoVirtual.nombre': 'Otro N.' })))
  it('NO se lo pone al registrarse', () =>
    assertFails(db('sinPerfil').doc('usuarios/sinPerfil').set(registro({ accesoVirtual: accesoVirtual('Nuevo A.') }))))
  it('un profesor NO lo escribe', () =>
    assertFails(db('prof1').doc('usuarios/presencial').update({ accesoVirtual: accesoVirtual('Pedro P.') })))

  // Controles: lo anterior falla por el campo, no porque todo esté cerrado.
  it('el registro normal sigue funcionando', () => assertSucceeds(db('sinPerfil').doc('usuarios/sinPerfil').set(registro())))
  it('el alumno sigue editando el resto de su perfil', () =>
    assertSucceeds(db('alum1').doc('usuarios/alum1').update({ telefono: '3001234567' })))

  it('lo que escribe el admin abre la Zona Virtual al instante', async () => {
    await assertFails(db('presencial').collection('virtual_recursos').get())
    await assertSucceeds(db('admin1').doc('usuarios/presencial').update({ accesoVirtual: accesoVirtual('Pedro P.') }))
    await assertSucceeds(db('presencial').collection('virtual_recursos').get())
  })
  it('y quitarlo la cierra', async () => {
    await assertSucceeds(db('alum1').collection('virtual_recursos').get())
    await assertSucceeds(db('admin1').doc('usuarios/alum1').update({ accesoVirtual: null }))
    await assertFails(db('alum1').collection('virtual_recursos').get())
  })
})
