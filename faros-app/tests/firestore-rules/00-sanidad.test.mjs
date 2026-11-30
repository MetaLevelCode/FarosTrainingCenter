// ============================================================
// Sanidad del arnés: antes de confiar en que las demás pruebas "pasan", hay
// que saber que el emulador está aplicando NUESTRAS reglas y no unas abiertas
// (un emulador con reglas por defecto o que no cargó el archivo daría pruebas
// de "debe fallar" en verde por la razón equivocada, o de "debe pasar" sin
// haber evaluado nada).
// ============================================================

import { after, before, beforeEach, describe, it } from 'node:test'
import { assertFails, assertSucceeds, como, crearEntorno, reiniciar } from './helpers.mjs'

let entorno
before(async () => { entorno = await crearEntorno() })
after(async () => { await entorno.cleanup() })
beforeEach(() => reiniciar(entorno))

describe('el emulador aplica las reglas del repo', () => {
  it('una colección sin regla se deniega, incluso para el admin', async () => {
    await assertFails(como(entorno, 'admin1').doc('coleccion_inexistente/x').set({ a: 1 }))
    await assertFails(como(entorno, 'admin1').doc('coleccion_inexistente/x').get())
  })

  it('sin sesión no se lee ni se escribe en las colecciones del módulo', async () => {
    for (const ruta of ['virtual_entrenamientos/x', 'virtual_tiempos/x', 'virtual_recursos/x', 'mensajes/aula:virtual/items/x']) {
      await assertFails(como(entorno, null).doc(ruta).get())
      await assertFails(como(entorno, null).doc(ruta).set({ a: 1 }))
    }
  })

  it('las reglas de virtual_* están cargadas: el admin puede crear un recurso válido', async () => {
    await assertSucceeds(como(entorno, 'admin1').doc('virtual_recursos/prueba').set({
      titulo: 'Sanidad', descripcion: '', categoria: 'tecnica', nivel: 'basico', tipo: 'animacion',
      url: null, animacionId: 'brazada-crol', creadoPor: 'admin1', creadoEn: 1, actualizadoEn: 1,
    }))
  })

  it('los usuarios de prueba se resolvieron: cada rol se reconoce (admin escribe usuarios, estudiante no)', async () => {
    await assertSucceeds(como(entorno, 'admin1').doc('usuarios/alum1').get())
    await assertFails(como(entorno, 'alum2').doc('usuarios/alum1').get())
  })
})
