// ============================================================
// FAROS — Corre las pruebas de firestore.rules contra el emulador
//
//   npm run test:rules
//
// El emulador de Firestore es un programa Java (firebase-tools exige Java 21+).
// Este lanzador lo busca por ti — en el PATH, en JAVA_HOME y en los lugares donde
// suelen instalarse los JDK — para que funcione aunque la terminal se haya abierto
// ANTES de instalar Java (su PATH queda desactualizado hasta reabrirla). Luego:
//   1. levanta el emulador con un proyecto `demo-*` (nunca toca el proyecto real),
//   2. corre cada *.test.mjs de esta carpeta, uno tras otro (comparten emulador),
//   3. lo apaga y devuelve el código de salida de las pruebas.
//
// Opciones (después de `--`):
//   npm run test:rules -- tiempos                      solo los archivos cuyo nombre contenga "tiempos"
//   npm run test:rules -- --test-name-pattern=Aula     solo las pruebas cuyo nombre contenga "Aula"
//   RULES_FILE=otras.rules npm run test:rules          probar una variante de las reglas (ver helpers.mjs)
// ============================================================

import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { delimiter, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = dirname(fileURLToPath(import.meta.url))
const RAIZ = resolve(AQUI, '..', '..')
const JAVA_MINIMO = 21
const EN_WINDOWS = process.platform === 'win32'
const EJECUTABLE = EN_WINDOWS ? 'java.exe' : 'java'

/** Versión mayor de un Java ("1.8.0_402" → 8, "21.0.2" → 21), o null si no se puede ejecutar. */
function versionMayor(java) {
  const r = spawnSync(java, ['-version'], { encoding: 'utf8' })
  if (r.error || r.status !== 0) return null
  const m = /version "(\d+)(?:\.(\d+))?/.exec(`${r.stderr}${r.stdout}`)
  if (!m) return null
  return m[1] === '1' ? Number(m[2]) : Number(m[1])
}

function candidatos() {
  const lista = ['java']   // 1) el que ya esté en el PATH
  if (process.env.JAVA_HOME) lista.push(join(process.env.JAVA_HOME, 'bin', EJECUTABLE))   // 2) JAVA_HOME
  // 3) Carpetas donde se instalan los JDK/JRE
  const bases = EN_WINDOWS
    ? ['Eclipse Adoptium', 'Java', 'Microsoft', 'Amazon Corretto', 'Zulu'].map((d) => process.env.ProgramFiles && join(process.env.ProgramFiles, d))
    : ['/usr/lib/jvm', '/Library/Java/JavaVirtualMachines']
  for (const base of bases) {
    if (!base || !existsSync(base)) continue
    for (const carpeta of readdirSync(base)) {
      lista.push(join(base, carpeta, 'bin', EJECUTABLE), join(base, carpeta, 'Contents', 'Home', 'bin', EJECUTABLE))
    }
  }
  return lista
}

function buscarJava() {
  const viejos = []
  for (const c of candidatos()) {
    if (c !== 'java' && !existsSync(c)) continue
    const v = versionMayor(c)
    if (v === null) continue
    if (v >= JAVA_MINIMO) return { binario: c, version: v, viejos }
    viejos.push(`Java ${v} en ${c === 'java' ? 'el PATH' : c}`)
  }
  return { binario: null, viejos }
}

const java = buscarJava()
if (!java.binario) {
  console.error(`\n✖ No encontré Java ${JAVA_MINIMO} o superior. El emulador de Firestore lo necesita.`)
  if (java.viejos.length) console.error(`  Solo hay versiones anteriores: ${java.viejos.join('; ')}.`)
  console.error(`\n  Instálalo y vuelve a correr \`npm run test:rules\`:`)
  console.error(`    Windows : winget install EclipseAdoptium.Temurin.21.JRE`)
  console.error(`    macOS   : brew install --cask temurin@21`)
  console.error(`    Linux   : sudo apt install openjdk-21-jre-headless\n`)
  process.exit(1)
}

const cli = join(RAIZ, 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js')
if (!existsSync(cli)) {
  console.error('✖ Falta firebase-tools. Corre `npm install` en la raíz del proyecto.')
  process.exit(1)
}

// Si el Java encontrado no está en el PATH, se antepone SOLO para este proceso.
const env = { ...process.env }
if (java.binario !== 'java') {
  const clave = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH'   // en Windows suele llamarse "Path"
  env[clave] = `${dirname(java.binario)}${delimiter}${env[clave] ?? ''}`
}
console.log(`› Java ${java.version} (${java.binario === 'java' ? 'del PATH' : java.binario})`)

// Argumentos: los que empiezan con "-" van a `node --test`; los demás filtran por nombre de archivo
// (ej. `npm run test:rules -- tiempos` corre solo virtual-tiempos.test.mjs).
const argumentos = process.argv.slice(2)
const banderas = argumentos.filter((a) => a.startsWith('-'))
const filtros = argumentos.filter((a) => !a.startsWith('-'))

// Los archivos se listan a mano: así no dependemos de que cada shell expanda el comodín igual.
const archivos = readdirSync(AQUI)
  .filter((f) => f.endsWith('.test.mjs') && (filtros.length === 0 || filtros.some((x) => f.includes(x))))
  .sort()
  .map((f) => relative(RAIZ, join(AQUI, f)).split('\\').join('/'))
if (archivos.length === 0) {
  console.error(`✖ Ningún archivo de pruebas coincide con: ${filtros.join(', ')}`)
  process.exit(1)
}
const guion = ['node', '--test', '--test-concurrency=1', ...banderas, ...archivos].join(' ')

const r = spawnSync(
  process.execPath,
  [cli, 'emulators:exec', '--only', 'firestore', '--project', 'demo-faros', guion],
  { cwd: RAIZ, env, stdio: 'inherit' },
)
process.exit(r.status ?? 1)
