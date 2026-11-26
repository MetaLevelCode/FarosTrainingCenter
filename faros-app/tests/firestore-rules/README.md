# Pruebas de `firestore.rules`

Prueban las reglas de seguridad contra el **emulador de Firestore**, con un usuario de cada rol
(admin, profesor, estudiante con y sin Plan Virtual o con el plan vencido, suspendido, sin perfil).
Cargan el `firestore.rules` real del repo.

```bash
npm run test:rules
```

## Requisitos

- **Java 21 o superior.** El emulador es un programa Java y `firebase-tools` lo exige.
  El lanzador (`run.mjs`) lo busca en el PATH, en `JAVA_HOME` y en las carpetas habituales de
  instalación, así que funciona aunque la terminal se haya abierto antes de instalar Java.
  Para instalarlo: `winget install EclipseAdoptium.Temurin.21.JRE` (Windows),
  `brew install --cask temurin@21` (macOS) o `sudo apt install openjdk-21-jre-headless` (Linux).
- `npm install` (trae `firebase-tools` y `@firebase/rules-unit-testing`, ambas devDependencies).
- La primera vez, `firebase-tools` descarga el jar del emulador (~137 MB) a `~/.cache/firebase/emulators`.

## Seguridad: no toca producción

Se ejecuta con el proyecto `demo-faros`. Los proyectos `demo-*` son locales: el emulador no usa
credenciales ni habla con Firebase real. Además `helpers.mjs` se niega a correr si no encuentra
`FIRESTORE_EMULATOR_HOST` (que solo define el emulador).

## Qué cubre

| Archivo | Reglas |
|---|---|
| `00-sanidad.test.mjs` | El emulador aplica las reglas del repo (no unas abiertas) |
| `acceso-virtual.test.mjs` | `usuarios/{uid}.accesoVirtual`: solo lo escriben el admin y el servidor |
| `virtual-entrenamientos.test.mjs` | Plan por día: el profesor escribe, el alumno solo marca "realizado"; consultas |
| `virtual-tiempos.test.mjs` | Marcas: plan vigente, nombre del perfil, fecha no futura, hora del servidor, privadas vs. públicas, moderación |
| `virtual-recursos.test.mjs` | Biblioteca: la leen staff y alumnos con plan; solo staff escribe, enlaces solo http(s) |
| `aula-virtual.test.mjs` | Aula Virtual de solo lectura para alumnos con plan, rol firmado real + regresión de `dm:` y `grupo:` |

## Cómo escribir una prueba nueva

- Una clave **ausente** no es lo mismo que una clave en `null`: leerla en una regla es un error de
  evaluación y deniega. Usa `sin(obj, 'campo')` para probar ese caso.
- Una regla de lectura **no filtra**: niega la consulta entera si no puede garantizar que todos los
  documentos que devolvería son legibles. Para las consultas (`where`) prueba tanto la que la app
  hace (debe pasar) como la que omite el filtro (debe fallar).
- Para probar una **creación** usa un id que no exista ya: si existe, `set()` es una actualización.
- `assertFails` solo pasa con `permission-denied`: un error de otro tipo (id inválido, etc.) no
  cuenta como "regla que deniega".
- Los archivos corren uno tras otro (`--test-concurrency=1`) porque comparten emulador y se limpian
  entre pruebas.

## Opciones

```bash
npm run test:rules -- tiempos                    # solo los archivos cuyo nombre contenga "tiempos"
npm run test:rules -- --test-name-pattern=Aula   # solo las pruebas cuyo nombre contenga "Aula"
```

## Comprobar que las pruebas de verdad protegen

Todo en verde no demuestra que las pruebas detecten algo. Para comprobarlo, sabotea una regla en una
**copia** y córrelas contra ella: deben fallar. `RULES_FILE` hace que usen esa copia sin tocar
`firestore.rules`.

```bash
cp firestore.rules /tmp/sabotaje.rules
# edita la copia, por ejemplo quita `&& isProfesor()` de la regla de escritura del Aula
RULES_FILE=/tmp/sabotaje.rules npm run test:rules -- aula
```

Cuando se escribieron las pruebas se hizo con 30 sabotajes distintos (más 5 reglas demasiado estrictas,
para vigilar también lo permitido): los 30 fueron detectados. Si cambias una regla y ninguna prueba falla
al sabotearla, falta una prueba.
