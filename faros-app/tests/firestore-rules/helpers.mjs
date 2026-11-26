// ============================================================
// FAROS — Pruebas de firestore.rules · utilidades compartidas
//
// Estas pruebas corren SOLO contra el emulador de Firestore (`npm run test:rules`
// lo levanta con un proyecto `demo-*`, que nunca puede tocar el proyecto real).
// Cargan el firestore.rules real del repo — no una copia — y ejercitan cada
// regla con un usuario de cada rol, igual que lo haría el SDK web.
//
// Usuarios de prueba (todos existen en `usuarios/{uid}`, salvo `sinPerfil`):
//   admin1                  admin
//   prof1, prof2            profesores
//   alum1, alum2            estudiantes con Plan Virtual vigente ("Mateo V.", "Camila R.")
//   presencial              estudiante SIN Plan Virtual
//   vencido                 estudiante con el Plan Virtual vencido ("Vera V.")
//   suspendido              estudiante con activo:false (y plan vigente: lo que falla es la suspensión)
//   profSuspendido          profesor con activo:false
//   sinPerfil               autenticado pero SIN documento en usuarios
// ============================================================

import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { setLogLevel } from 'firebase/firestore'

export { assertFails, assertSucceeds }

// El SDK registra como ERROR cada denegación, y aquí la mayoría son las que se ESPERAN (un
// `assertFails` que pasa): sin esto, una cuarta parte de la salida es ruido que tapa los fallos reales.
// Las aserciones, no el log, son la fuente de verdad.
setLogLevel('silent')

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** Prefijo `demo-`: el emulador lo trata como proyecto de mentira, sin credenciales ni red. */
export const PROYECTO = 'demo-faros'

/**
 * Reglas a probar: por defecto el firestore.rules del repo. `RULES_FILE=ruta` permite probar una
 * VARIANTE sin tocar el archivo real (p. ej. un cambio propuesto, o un sabotaje a propósito para
 * comprobar que estas pruebas lo detectan).
 */
const ARCHIVO_REGLAS = process.env.RULES_FILE ? resolve(process.env.RULES_FILE) : resolve(RAIZ, 'firestore.rules')

/** usuarios/{uid}.accesoVirtual, como lo escribe el admin al aprobar el plan (días < 0 = vencido). */
export const accesoVirtual = (nombre, dias = 30) => ({ hasta: Date.now() + dias * 86_400_000, nombre })

export const USUARIOS = {
  admin1: { rol: 'admin' },
  prof1: { rol: 'profesor' },
  prof2: { rol: 'profesor' },
  alum1: { rol: 'estudiante', accesoVirtual: accesoVirtual('Mateo V.') },
  alum2: { rol: 'estudiante', accesoVirtual: accesoVirtual('Camila R.') },
  presencial: { rol: 'estudiante' },
  vencido: { rol: 'estudiante', accesoVirtual: accesoVirtual('Vera V.', -1) },
  suspendido: { rol: 'estudiante', activo: false, accesoVirtual: accesoVirtual('Sara S.') },
  profSuspendido: { rol: 'profesor', activo: false },
}

export async function crearEntorno() {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error(
      'FIRESTORE_EMULATOR_HOST no está definida: estas pruebas solo corren contra el emulador. '
      + 'Usa `npm run test:rules` (necesita Java 21+).',
    )
  }
  return initializeTestEnvironment({
    projectId: PROYECTO,
    firestore: { rules: readFileSync(ARCHIVO_REGLAS, 'utf8') },
  })
}

/** Limpia el emulador, crea los usuarios y deja que cada archivo siembre sus propios datos. */
export async function reiniciar(entorno, sembrarExtra) {
  await entorno.clearFirestore()
  await entorno.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore()
    for (const [uid, datos] of Object.entries(USUARIOS)) {
      await d.doc(`usuarios/${uid}`).set({
        nombres: uid, apellidos: 'Prueba', cedula: '1', email: `${uid}@prueba.co`, ...datos,
      })
    }
    if (sembrarExtra) await sembrarExtra(d)
  })
}

/** Firestore (API compat) como lo vería ese usuario; `null` = sin sesión. */
export function como(entorno, uid) {
  const ctx = uid ? entorno.authenticatedContext(uid) : entorno.unauthenticatedContext()
  return ctx.firestore()
}

/** Copia de `obj` sin `campo` — una clave AUSENTE es distinta de una clave en null para las reglas. */
export function sin(obj, campo) {
  const copia = { ...obj }
  delete copia[campo]
  return copia
}

export const repetir = (caracter, n) => caracter.repeat(n)
