# User Stories — QA de la Zona Virtual y funciones nuevas

**Propósito:** recorrer la Zona Virtual (y lo que se integró con ella) como usuarios
reales, **sin afectar la app que ya está corriendo**. Es el complemento de
[`USER_STORIES_QA.md`](USER_STORIES_QA.md): mismo formato, mismos estados.

Estados: 🔲 Pendiente · 🔄 En progreso · ✅ Sin bugs · 🐛 Bugs encontrados (ver notas)

**Contenido:** Zona Virtual (ZV1–ZV9 alumno, ZP1–ZP3 profesor, ZA1–ZA2 admin,
ZS1–ZS2 transversales) · regresión de la fusión (ZR1) · RMs (N1–N2) ·
disponibilidad de profesores (N3). Creado el 2026-11-30.

---

# Cómo probar sin tocar producción

## Léelo primero: dónde está el riesgo

- **`faros-app/.env.local` apunta al proyecto REAL** (`faros-training-center`) y trae su
  llave de servicio. Si corres `npm run dev` con ese archivo, la app que abres en
  `localhost` **lee y escribe en la base de datos real** (usuarios, pagos, comprobantes).
  La app no tiene emuladores conectados: no hay un "localhost aislado" por defecto.
- **`scripts/reset-db.mjs` borra** estudiantes, pagos, asistencias y chats. Usa
  `serviceAccountKey.json` de la raíz, que es de producción. No lo corras (ni
  `backfill-*`) para "limpiar" una prueba. `--dry-run` solo muestra qué haría.
- **Las reglas no viajan con el código.** Subir código a GitHub no despliega
  `firestore.rules`: la Zona Virtual y los RMs necesitan las reglas nuevas publicadas
  en Firebase, y eso es un paso aparte (`firebase deploy --only firestore:rules`).
  Mientras no estén, probar contra producción dará `permission-denied`.
- `.firebaserc` deja como proyecto por defecto **producción**: en cualquier comando de
  `firebase` pasa siempre `--project <el-de-pruebas>`.
- Antes de unir esta rama a la que App Hosting despliega, confirma en Firebase Console →
  App Hosting → `faros-app` cuál es esa rama (no se ve desde el repo).

Hay tres niveles de prueba. Empieza por el 1.

## Nivel 1 — Modo demo (sin riesgo, ~3 minutos)

Si la app arranca **sin** `NEXT_PUBLIC_FIREBASE_API_KEY`, entra en *modo demo*: usuarios de
ejemplo y datos en el navegador (`localStorage`), sin conexión a ningún Firebase. Como
`.env.local` no se versiona, basta una copia limpia del repo:

```bash
# desde la raíz del repo; --detach porque frontend-nextjs ya está abierta en tu carpeta
git worktree add --detach ../faros-qa frontend-nextjs
cd ../faros-qa/faros-app
npm install
npm run dev -- -p 3100        # http://localhost:3100/login
```

En `/login` aparece la etiqueta **"Modo demo"** con 4 botones: **Estudiante**, **Virtual**,
**Profesor**, **Admin**. Cada botón rellena las credenciales; después pulsa **Iniciar sesión**.

| Botón | Usuario | Sirve para |
|---|---|---|
| Virtual | `virtual@faros.com` (Mateo Vargas) | Alumno con Plan Virtual de 12 días; entra directo a `/virtual` |
| Estudiante | `estudiante@faros.com` (Carlos Méndez) | Alumno **sin** Plan Virtual: `/virtual` debe mostrar "Aún no tienes Plan Virtual" |
| Profesor | `profesor@faros.com` (Ana Torres) | Planificador con 2 alumnos demo (Mateo Vargas y Laura Pardo), biblioteca, mensajes |
| Admin | `admin@faros.com` (Luis Faros) | Menú "Zona Virtual" → planificador de todos |

Las contraseñas están en `src/contexts/AuthContext.tsx` (solo existen en modo demo; en
producción nunca se activa).

Cosas a saber:
- **Dónde viven los datos demo:** plan, tiempos, recursos y chat se guardan en el
  navegador (claves `faros-virtual-demo-v1` y `faros-virtual-demo-chat-v1`). Para
  **reiniciar la demo**: DevTools → Application → Local Storage → borrar esas dos claves.
- **Se ve un error rojo `auth/invalid-api-key` en la consola** y el contador "1 issue" de
  Next: es normal en modo demo (no hay credenciales), no es un bug de la zona.
- Cada historia se prueba una vez por rol: al cambiar de usuario, pulsa **Salir** antes.
- El `README.md` aún lista usuarios demo de una versión anterior (`alumno@`, `entrenador@`);
  los vigentes son los de la tabla de arriba.
- **Limitación:** demo no ejecuta reglas de Firestore, ni el pago/aprobación real, ni
  vencimientos reales. Eso se prueba en los niveles 2 y 3.

Para quitar la copia cuando termines: `git worktree remove ../faros-qa`.

## Nivel 2 — Reglas de seguridad con emulador (sin riesgo, ~1 minuto)

Prueba `firestore.rules` contra un emulador local de Firestore con el proyecto de
juguete `demo-faros`: no usa credenciales ni habla con Firebase real (el arnés se niega a
correr si no detecta el emulador).

```bash
cd faros-app
npm install                 # una vez; trae firebase-tools y rules-unit-testing
npm run test:rules          # 399 pruebas al 2026-11-30
npm run test:rules -- tiempos   # solo los archivos cuyo nombre contenga "tiempos"
```

Requiere **Java 21+** (`java -version`); la primera vez descarga el emulador (~137 MB).
Cubre ZS1 completo y buena parte de ZV6, ZV8 y ZP1. **No** cubre las reglas de `rms` ni
`fecha_comprobante`: esas se verifican a mano (N1, ZR1).

## Nivel 3 — Proyecto Firebase de pruebas (para flujos reales)

Hace falta para lo que depende de datos reales: comprar y aprobar un plan, vencimientos,
roles de verdad, Storage. Es un **segundo proyecto de Firebase**, separado de producción.

1. En [Firebase Console](https://console.firebase.google.com) crea un proyecto nuevo
   (ej. `faros-pruebas`). Activa **Authentication** (correo/contraseña) y **Firestore**.
   **Storage es opcional:** en proyectos nuevos exige el plan Blaze (con tarjeta) y la cuenta
   de facturación puede haber llegado a su máximo de proyectos vinculados. **Sin Storage todo
   funciona salvo subir archivos**: el comprobante de pago y la foto de perfil. El demo actual
   (`faros-demo-30d17`) está así. La compra se recorre igual hasta la aprobación (ver ZV1).
2. Usa la **misma copia limpia** del nivel 1 (`../faros-qa/faros-app`) y crea ahí su propio
   `.env.local` con las credenciales del proyecto de pruebas (las `NEXT_PUBLIC_FIREBASE_*` y,
   para las rutas del servidor, su `FIREBASE_SERVICE_ACCOUNT_KEY`). **Nunca copies el
   `.env.local` de producción a esa carpeta.** Sin esa llave, las rutas `/api/*` (compras,
   aprobaciones, acceso virtual) usan las credenciales de tu sesión de `gcloud`, que
   podrían apuntar a otro proyecto: **no pruebes compras ni pagos hasta ponerla.**
3. **Blinda la copia antes de desplegar nada.** Dos archivos del repo apuntan a producción
   y en esa carpeta hay que cambiarlos (sin commitearlos):
   - `.firebaserc`: cambia `"default"` por el proyecto de pruebas.
   - `firebase.json` → `storage.bucket`: viene fijo con el bucket de producción
     (`faros-training-center.firebasestorage.app`); ponle el del proyecto de pruebas.
     Si no, `firebase deploy --only storage` aplicaría las reglas al bucket **real**
     aunque pases `--project`.
   - No despliegues App Hosting desde esa carpeta: `apphosting.yaml` trae las variables
     públicas de producción.

   Después publica reglas e índices **solo** en el proyecto de pruebas:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes --project faros-pruebas
   firebase deploy --only storage --project faros-pruebas   # solo si activaste Storage
   ```
4. Arranca (`npm run dev -- -p 3100`) y **verifica antes de empezar** que apunta al de
   pruebas: `grep PROJECT_ID .env.local` debe decir `faros-pruebas`, y en DevTools →
   Network las llamadas a Firestore deben llevar ese nombre de proyecto.
5. **Carga los datos de ejemplo con el script** (en vez de crear todo a mano). Desde la
   carpeta `faros-app` del repo normal, apuntando al `.env.local` de la copia de pruebas:
   ```bash
   node --env-file=../../faros-qa/faros-app/.env.local scripts/seed-demo.mjs            # ensayo, no escribe
   node --env-file=../../faros-qa/faros-app/.env.local scripts/seed-demo.mjs --execute  # escribe
   ```
   El script **se niega a correr** contra producción (solo acepta proyectos de su lista
   `PERMITIDOS`), solo usa `FIREBASE_SERVICE_ACCOUNT_KEY` y es repetible: volver a correrlo
   restablece los datos. La contraseña de todas las cuentas es la constante `PASSWORD_DEMO`
   del propio script. Crea estas cuentas (correos `@faros-demo.test`):

   | Correo | Rol / estado | Historias |
   |---|---|---|
   | `admin@` | Admin | ZA1, ZA2, ZP3 |
   | `coach1@` | Profesor P1 (entrenador de A, B y los rivales 1 y 2) | ZP1–ZP3 |
   | `coach2@` | Profesor P2 (sin alumnos de A/B) | aislamiento en ZP1, ZS1 |
   | `virtual-a@` | **Alumno A**: solo Plan Virtual vigente (28 días) | ZV3–ZV9 |
   | `virtual-b@` | **Alumno B**: Plan Virtual + plan grupal presencial | ZV3 |
   | `sinplan-c@` | **Alumno C**: sin ningún plan | ZV1, ZV2 |
   | `vencido-d@` | **Alumno D**: Plan Virtual vencido hace 5 días | ZV2, ZA2 |
   | `rival1@` – `rival3@` | Alumnos con plan y marcas públicas | ZV7 (ranking) |

   También deja 2 sedes, 2 grupos, tarifas, 90 días de plan diario para A y B, 14 marcas,
   4 recursos de biblioteca, 2 avisos del Aula y un chat de A con su entrenador. Las clases
   presenciales no se siembran: B no verá clases en `/dashboard/asistencia`.
   Para recorrer **ZV1** (la compra) usa a C: el script no deja ninguna compra hecha.
6. Para ZA2 y vencimientos, el admin edita la suscripción del alumno desde `/admin/usuarios`.

**Reglas de oro:** una carpeta = un proyecto; nunca correr `scripts/` ni `firebase deploy`
sin `--project`; si dudas a qué base apuntas, no pruebes.

## Qué se puede probar dónde

| Historia | Demo (nivel 1) | Reglas (nivel 2) | Proyecto de pruebas (nivel 3) |
|---|---|---|---|
| ZV1 compra y aprobación | — | — | ✅ |
| ZV2 sin plan / vencido | ◐ sin plan (botón Estudiante) | — | ✅ vencido |
| ZV3 menú y redirecciones | ◐ | — | ✅ (alumno B con plan presencial) |
| ZV4–ZV5 panel y calendario | ✅ | — | ✅ |
| ZV6–ZV7 tiempos y ranking | ✅ | ◐ validaciones | ✅ (necesita 2+ alumnos) |
| ZV8 biblioteca | ✅ | ◐ | ✅ |
| ZV9 mensajes | ✅ (chat local) | ◐ | ✅ |
| ZP1–ZP3 profesor | ✅ | ◐ | ✅ (P1 vs P2) |
| ZA1 admin planificador | ✅ | — | ✅ |
| ZA2 vencimientos | — | — | ✅ |
| ZS1 seguridad | — | ✅ (+ consola en nivel 3) | ✅ |
| ZS2 móvil / PWA | ✅ (emulación 375 px) | — | ✅ (celular real) |
| ZR1 regresión | ◐ pantallas | — | ✅ |
| N1–N3 RMs y disponibilidad | ◐ UI | ◐ | ✅ (las reglas de `rms` solo aquí) |

✅ se puede probar completo · ◐ parcial · — no aplica

---

## Re-verificación del 2026-12-02

Sobre `frontend-nextjs` con los commits de renovación, en una copia aislada con emuladores
locales de Auth, Firestore y Storage (sin tocar producción ni el demo en la nube).
PC (1280 y 1024 px) y celular **emulado** (375 px). No se probó en iPhone real ni simulador.
Las notas anteriores se conservan; donde contradicen, vale la re-verificación.

---

## Historias

**Qué es:** área aparte (`/virtual/*` para el alumno, `/portal/virtual/*` para
el staff) para quien entrena a distancia con un entrenador. NO es un rol nuevo:
es un estudiante con una suscripción `tipo:'virtual'` vigente. Convive con el
Plan Virtual de videos de siempre (`/dashboard/virtual`, `/portal/virtual`),
que aparece como "Rutina en video" dentro de la zona. Se integró a
`frontend-nextjs` el 2026-11-30; **nunca se ha probado con cuentas reales** —
ver `PLAN_MODULO_VIRTUAL.md`.

**Cuentas que hacen falta para recorrerla** (crearlas antes de empezar):

| Cuenta | Cómo prepararla |
|---|---|
| **Alumno A** (solo virtual) | `virtual-a@` — ya viene con su Plan Virtual vigente y 90 días de plan (script de datos, nivel 3). Sin script: alumno nuevo que compra el Virtual con P1 y el admin aprueba |
| **Alumno B** (virtual + presencial) | `virtual-b@` — viene con plan presencial + Virtual. Sin script: alumno con un plan presencial activo que además compra Virtual con P1 |
| **Alumno C** (sin plan virtual) | `sinplan-c@` — sin ningún plan; **es quien recorre la compra en ZV1** |
| **Alumno D** (virtual vencido) | `vencido-d@` — viene vencido hace 5 días. Sin script: el admin le pone el vencimiento en el pasado (ver ZA2) |
| **Profesor P1** | Entrenador elegido por A y B |
| **Profesor P2** | Otro profesor SIN alumnos virtuales (para verificar aislamiento) |
| **Admin** | Cualquier admin |

**Dónde probar cada historia (demo, reglas o proyecto de pruebas):** ver la tabla de
"Qué se puede probar dónde" arriba. Todo se hace **sin tocar producción**.

### Alumno virtual

### ZV1 — Compra, aprobación y acceso a la zona
**Como** alumno nuevo, **quiero** comprar el Plan Virtual y entrar a la Zona
Virtual cuando el club apruebe mi pago, **para** empezar a entrenar a distancia.

Usa al **alumno C** (`sinplan-c@`): en el proyecto demo A y B ya traen su plan.

Pasos:
1. Como alumno C, `/dashboard/planes` → "Virtual" → debe pedir **solo el
   entrenador** (sin sede, grupo ni frecuencia) → elegir P1 (ver también E8)
2. Resumen: el precio es el fijo mensual de `/admin/planes` (tab Tarifas) y
   dice acceso ilimitado, no un número de sesiones
3. Solicitar → se crea la transacción y aparece el paso de subir comprobante.
   **En el demo sin Storage ese paso falla o no deja subir el archivo: es esperado,
   no es un bug** (con Storage activo, subir el comprobante y verificar que
   `/dashboard` muestra "Pago en revisión"). Aun así, salir de ahí y entrar a mano a
   `/virtual` → debe mostrar "Aún no tienes Plan Virtual" (no el panel)
4. Como admin, `/admin/finanzas` → la transacción de C aparece **pendiente**
   (sin botón de ver comprobante si no se subió) → "Aprobar" (ver A1)
5. Volver como alumno C (recargar o volver a entrar): `/dashboard` debe
   **redirigirlo solo a `/virtual`** (su único plan vigente es el Virtual);
   el panel carga sin quedarse en un spinner infinito
6. Como P1, `/portal/virtual` → el alumno C ya aparece con su rutina (sin
   sesiones todavía) y `/portal/virtual/planificador` lo lista en el selector
7. Como P2, confirmar que C **no** aparece en ninguno de los dos
8. Como admin, `/admin/finanzas` → el movimiento de ingreso del plan quedó
   registrado con el nombre del alumno y su contexto

**Estado:** ✅ Sin bugs

**Notas / bugs:**
- *Recorrido previo (2026-11-30, demo sin Storage, alumno C):* los pasos 1 a 7 salieron
  como se describe. Se aprobó sin comprobante; quedó `accesoVirtual` con el nombre "Daniela R.",
  la rutina con Ana Torres y el movimiento "Plan Virtual — Daniela Ríos" por $120.000. Al
  entrar, `/dashboard` redirigió a `/virtual` y el panel mostró "Hoy no tienes entrenamiento
  asignado" y vencimiento a 30 días. Después se restableció el demo.
- **Hallazgo abierto (posible bug, no es de la Zona Virtual):** con la transacción pendiente y
  **sin** comprobante, `/dashboard` muestra a la vez el aviso "Falta el comprobante de pago"
  y el panel "Solicitud en revisión — Ya recibimos tu solicitud **y tu comprobante** de
  pago". Se contradicen. Verificar si pasa igual en los planes presenciales (E1) y con un
  comprobante realmente subido (en ese caso solo debería verse el segundo).

**Re-verificación 2026-12-02 (emuladores locales):**
- PC: compra completa con C. El wizard pide solo el entrenador, $120.000, acceso ilimitado.
- 🐛 **Confirmado el hallazgo abierto:** sin comprobante salen a la vez "Falta el comprobante de pago" y "Ya recibimos tu solicitud y tu comprobante".
- Con Storage (emulador) el comprobante sube bien, queda "Pago en revisión" y el admin lo aprueba; el movimiento sale como "Plan Virtual — Daniela Ríos".

**Corregido 2026-12-02 (verificado en emuladores, PC y celular emulado):**
- El banner de "Solicitud en revisión" ya no dice que llegó el comprobante si falta (`Semanario` recibe `conComprobante`).

---

### ZV2 — Entrar sin Plan Virtual o con el plan vencido
**Como** alumno sin plan o con plan vencido, **quiero** que la app me explique
qué pasó y cómo activarlo, **para** no ver pantallas rotas ni datos ajenos.

Pasos:
1. Como alumno C, abrir a mano `/virtual`, `/virtual/tiempos`,
   `/virtual/ranking`, `/virtual/biblioteca` y `/virtual/mensajes` → todas
   deben mostrar "Aún no tienes Plan Virtual" con el botón "Ver planes"
   (`/dashboard/planes`), sin cargar datos de la zona
2. Como alumno D (vencido), las mismas rutas → "Tu Plan Virtual venció" con
   botón "Renovar plan"
3. Alumno C con plan presencial: su menú sigue siendo el presencial de
   siempre (sin "Zona Virtual") y su `/dashboard` NO se redirige
4. Sin sesión: abrir `/virtual` → debe mandar a `/login?next=/virtual` y,
   tras entrar, volver ahí
5. Entrar a `/virtual` como profesor o admin → no debe mostrarles la pantalla
   de alumno (ver ZP1/ZA1 para su entrada)

**Estado:** ✅ Bugs corregidos · 🔲 quedan pasos sin probar (ver notas)

**Notas / bugs:**
- Paso 1 (Alumno C): Bloqueado / no repetible; ya tenía plan activo de ZV1 y no se corrieron scripts de reset.
- Paso 2 (Alumno D vencido): Aprobado; en rutas virtuales muestra "Tu Plan Virtual venció" y el botón "Renovar plan" sin datos internos.
- Paso 3 (Alumno B): En el demo figura con plan virtual activo (`PLAN: VIRTUAL`), mostrando `/dashboard` y vista de plan virtual (con Ana Torres).
- Paso 4 (Sin sesión): Sin sesión redirige a `/login` (sin `?next=/virtual` en la URL); al entrar con `vencido-d@faros-demo.test` accede al panel y en `/virtual` muestra plan vencido.
- Paso 5 (Coach y Admin): `coach1` y `admin` muestran sus vistas de rol (clases y Panel Admin) y no la vista de alumno.

**Re-verificación 2026-12-02 (emuladores locales):**
- Paso 1 ✅: C (sin plan) ve "Aún no tienes Plan Virtual" en las 5 rutas.
- Paso 4 🐛: sin sesión manda a `/login` sin `?next=/virtual` y tras entrar cae en `/dashboard` (`useRoleGuard` hace `replace('/login')`).
- Paso 3 🔲: falta un alumno sin Plan Virtual pero con plan presencial (el script no lo siembra).

**Corregido 2026-12-02 (verificado en emuladores, PC y celular emulado):**
- Sin sesión, `/virtual/...` manda a `/login?next=...` y tras entrar vuelve ahí. Al pulsar **Salir** va a `/login` sin `next` (si no, quien entre después caería en la pantalla de la persona anterior). Sigue sin probar el paso 3.

---

### ZV3 — Navegación: menú de la zona vs menú presencial
**Como** alumno virtual, **quiero** moverme por mi zona con un menú propio y
volver a lo presencial si lo tengo, **para** no perderme entre dos mundos.

Pasos:
1. Alumno A en `/virtual`: el menú debe ser el de la zona (Panel, Mis
   tiempos, Ranking, Biblioteca, Mensajes, Rutina en video, Perfil) y el
   logo debe llevar a `/virtual`
2. "Rutina en video" → `/dashboard/virtual` y el menú **no** debe cambiar
   al presencial (sigue siendo el de la zona)
3. Alumno B en `/dashboard`: el menú es el presencial **con** un "Zona Virtual"
   justo después de "Dashboard"; al entrar a `/virtual` cambia al menú de la
   zona; y su `/dashboard` NO lo redirige (tiene plan presencial vigente)
4. Cada ítem del menú resalta cuando estás en esa pantalla
5. Con el plan de A a punto de vencer, ir a Panel → tarjeta del plan debe
   avisar "Queda N días" / "Vence pronto" / "Vence hoy" y mostrar "Renovar plan"

**Estado:** ✅ Sin bugs

**Notas / bugs:**
- Mateo: Menú de zona (Panel, Mis tiempos, Ranking, Biblioteca, Mensajes, Rutina en video, Perfil), logo a `/virtual`, "Rutina en video" mantiene menú de zona y el ítem activo resalta.
- Panel de Mateo: Muestra `VIRTUAL` (`ACTIVO`), `Vence el 28 de diciembre de 2026`, `Quedan 28 días` y `Tu entrenador: Ana Torres`; sin estado próximo a vencer ni "Renovar plan" en el seed actual.
- Laura: En `/dashboard` muestra plan presencial sin redirigir; al entrar a `/virtual` cambia a la vista/menú de la zona.

**Re-verificación 2026-12-02 (emuladores locales):**
- Paso 5 ✅: con vencimiento a 3 días sale "Vence pronto", "Quedan 3 días" y "Renovar plan". Pasos 1 a 4 según el recorrido anterior.

---

### ZV4 — Panel: plan de hoy y progreso
**Como** alumno virtual, **quiero** ver qué me toca hoy y marcarlo cuando lo
termine, **para** llevar mi cumplimiento.

Pasos (requiere que P1 ya haya cargado días — ver ZP1):
1. `/virtual` → "Hola, <nombre>"; el plan de hoy muestra título, nivel de
   carga, series (una por línea), duración, distancia, lugar y el enlace
   (sala en vivo o video) si existe
2. Día sin plan asignado → "Hoy no tienes entrenamiento asignado" y, si hay,
   el próximo entrenamiento
3. Día de descanso → se ve como descanso, **sin** botón de marcar
4. Botón "Marcar como realizado" → cambia al instante; recargar y comprobar
   que persiste; desmarcarlo y que vuelve atrás
5. La tarjeta "Entrenamientos realizados" (progreso del ciclo de 30 días)
   sube/baja al marcar y desmarcar
6. Tarjeta del plan: "Vence el <fecha>" y el nombre del entrenador; con un
   alumno sin entrenador asignado debe mostrar un texto genérico, no romper
7. Con red cortada (modo avión) al marcar: error visible, no queda marcado
   falsamente

**Estado:** ✅ Sin bugs

**Notas / bugs:**

- Paso 7 (sin red al marcar): Al hacer clic sin conexión no apareció ningún mensaje de error visible y [quedó marcado falsamente / no quedó marcado] en [Chrome / Opera / Opera GX] con la cuenta de prueba.

**Re-verificación 2026-12-02 (emuladores locales):**
- Paso 7 🐛 (corte de red **simulado** bloqueando las peticiones desde la página): al marcar un día queda "Realizado" y tras 15 s no sale ningún error.

**Corregido 2026-12-02 (verificado en emuladores, PC y celular emulado):**
- Sin conexión ya no marca: sale "No se pudo guardar. Revisa tu conexión…" y el día queda sin marcar (`useEntrenamientos.marcar` revisa `navigator.onLine`).

---

### ZV5 — Cronograma de carga (calendario de 3 meses)
**Como** alumno virtual, **quiero** ver mi carga de los próximos meses de un
vistazo, **para** planear mi semana.

Pasos:
1. `/virtual` → "Cronograma de carga": 3 meses; cada día con plan tiene el
   color de su nivel (0 Descanso, 1 Recuperación … 5 Máxima); la leyenda
   coincide con los colores
2. Flechas "Mes anterior / Mes siguiente" desplazan la ventana de 3 meses;
   el chip "Hoy" vuelve al mes actual
3. Tocar un día **con** plan → "Detalle del día" con todo el contenido y el
   botón de marcar (si es hoy o pasado)
4. Tocar un día **sin** plan → "Sin entrenamiento asignado" con la fecha
5. Botón de vista tabla → mismo contenido en tabla accesible; volver al
   calendario
6. "Rendimiento": chips de mes cambian la gráfica "Carga del mes"; la
   gráfica de evolución muestra tus marcas (vacía si no hay) y también tiene
   vista tabla
7. Navegar solo con teclado (Tab/Enter) por los días y los chips

**Estado:** ✅ Sin bugs

**Notas / bugs:**
- Sin bugs. Probado en Chrome (Mac) con virtual-a@faros-demo.test: el cronograma de 3 meses, la leyenda de colores por nivel, las flechas de cambio de mes, el chip "Hoy", el detalle al hacer clic en días con y sin entrenamiento, la vista tabla, la sección "Rendimiento" y la navegación con teclado funcionaron según lo esperado.


---

### ZV6 — Mis tiempos: registrar, publicar y borrar marcas
**Como** alumno virtual, **quiero** registrar mis marcas por prueba y decidir
cuáles se publican, **para** seguir mi mejora y competir sano.

Pasos:
1. `/virtual/tiempos` sin marcas → "Aún no registras marcas."
2. Registrar una marca válida (ej. Libre 50 m, `32.45`) con fecha de hoy y
   nota opcional → aparece en su prueba; probar también `1:05.32`
3. Validaciones (cada una debe mostrar su mensaje, sin guardar):
   - texto no numérico → "Escribe el tiempo como 32.45 o 1:05.32…"
   - un tiempo imposible (ej. `5.00` en 100 m) → "…más rápido que cualquier
     récord…"
   - un tiempo absurdo (ej. `99:00.00` en 50 m) → "…demasiado lento…"
   - fecha futura → "La fecha no puede ser futura."
4. Marcar una marca como **pública** y otra como **privada**; la mejor marca
   de cada prueba se resalta ("Mejor marca")
5. Cambiar pública↔privada y editar la nota de una marca existente
6. Borrar una marca → debe pedir confirmación y desaparecer también del
   ranking si era pública
7. Alumno D (vencido): puede ocultar/borrar sus marcas, pero **no** registrar
   nuevas ni publicar una privada (ver ZV2)

**Estado:** ✅ Sin bugs

**Notas / bugs:**

- **Paso 3 (Validación de tiempo absurdo):** Al ingresar `99:00.00` en 50 m muestra el error de formato `"Escribe el tiempo como 32.45 o 1:05.32 (minutos:segundos.centésimas)."` en lugar del mensaje esperado `"...demasiado lento..."`.
- **Paso 4 (UI / Superposición):** La insignia amarilla `"MEJOR MARCA"` se superpone encima del interruptor y etiqueta `"En el ranking"` en la fila de la mejor marca, cortando el texto.
- **Paso 6 (Borrado y ranking):** Al pulsar el botón de eliminar marca la borra directamente sin pedir diálogo de confirmación, y si la marca era pública sigue apareciendo en `/virtual/ranking` tras eliminarla.
- **Paso 7 (Alumno D - plan vencido):** Muestra el aviso `"Tu plan venció"` bloqueando el registro de nuevas marcas y la publicación en ranking, permitiendo ocultar o borrar marcas existentes.

**Re-verificación 2026-12-02 (emuladores locales):**
- Paso 3 🐛 confirmado: `99:00.00` en 50 m da el error de formato; `45:00.00` sí da "demasiado lento". `5.00` y texto no numérico, correctos.
- Paso 4 🐛 confirmado a **1024 px**: "Mejor marca" tapa el interruptor. A 1280 px y 375 px se ve bien.
- Paso 6 ✅ **no se reprodujo**: pide confirmación (Borrar / No) y la marca borrada sale del ranking.

**Corregido 2026-12-02 (verificado en emuladores, PC y celular emulado):**
- `99:00.00` en 50 m da "demasiado lento" (sin horas se aceptan hasta 99 minutos). "Mejor marca" va debajo de la fecha y ya no pisa el interruptor a 1024 px.

---

### ZV7 — Ranking
**Como** alumno virtual, **quiero** ver cómo voy frente a los demás en cada
prueba, **para** motivarme.

Pasos (requiere que al menos 2 alumnos con plan hayan publicado marcas):
1. `/virtual/ranking` → elegir estilo y distancia en el selector; el podio
   y la tabla se filtran a esa prueba
2. Prueba sin marcas públicas → "Nadie ha publicado una marca aquí" con el
   texto de invitación
3. Solo aparecen marcas **públicas**, con nombre abreviado ("Carlos M."); una
   marca privada tuya no sale, y en el contador "N atletas" no cuenta
4. "Tu posición en <prueba>" refleja tu mejor marca pública; si publicas una
   mejor, sube; si la ocultas, desaparece del ranking
5. Empate de tiempos: gana quien la registró primero
6. Alumno D (vencido) no puede ver el ranking (ver ZV2)

**Estado:** ✅ Sin bugs

**Notas / bugs:**

- **Pasos 1, 2, 5 y 6:** Funcionan correctamente (filtrado por estilo/distancia en podio y tabla, mensaje `"Nadie ha publicado una marca aquí"` en pruebas vacías, desempate dando prioridad a quien registró primero y bloqueo de acceso a `/virtual/ranking` para Alumno D con plan vencido).
- **Pasos 3 y 4 (Visibilidad de marcas privadas en ranking):** Al apagar el switch de una marca pública (`30.00`) para ocultarla como privada, no desaparece del ranking y el usuario sigue figurando en 2.º lugar. Asimismo, al registrar una marca nueva como privada (sin marcar publicar), también se ve reflejada en el ranking.

**Re-verificación 2026-12-02 (emuladores locales):**
- Pasos 3 y 4 ✅ **no se reprodujo**: una marca privada nueva no aparece (sigue la mejor pública); al ocultar todas, sale del ranking y se avisa que la marca es privada.

---

### ZV8 — Biblioteca de ejercicios (vista del alumno)
**Como** alumno virtual, **quiero** consultar videos y animaciones de
técnica, **para** mejorar mis ejercicios.

Pasos:
1. `/virtual/biblioteca` → tarjetas con título, categoría y nivel; filtrar por
   "Categoría" y por texto; sin resultados → "No encontramos recursos"
2. Abrir una **animación** nativa (brazada de crol, patada de aleteo,
   respiración bilateral) → se reproduce dentro de la app
3. Abrir un recurso con enlace de YouTube/Vimeo → video embebido; con otra
   URL → se abre en pestaña nueva (`noopener`), sin romper la página
4. Confirmar que el alumno **no** ve botones de crear, editar ni borrar

**Estado:** ✅ Sin bugs

**Notas / bugs:**

- **Pasos 1 al 4:** Tarjetas con título, categoría y nivel; filtrado por `"Categoría"` y texto con mensaje `"No encontramos recursos"` sin resultados; animaciones nativas y enlaces/videos reproducidos dentro de la app sin romper la página; sin botones de crear, editar ni borrar para el alumno.


---

### ZV9 — Mensajes del alumno: chat con el entrenador y Aula Virtual
**Como** alumno virtual, **quiero** hablar con mi entrenador y leer los avisos
generales, **para** resolver dudas y enterarme de novedades.

Pasos:
1. `/virtual/mensajes` → lista con el **chat privado** con P1 y el **Aula
   Virtual**; sin conversación elegida dice "Elige una conversación."
2. Enviar un mensaje a P1 → aparece en la burbuja con tu nombre y foto; P1 lo
   ve en `/portal/virtual/mensajes` (ver ZP3) y puede responder
3. Abrir el Aula Virtual → se leen los avisos; en lugar del campo de texto
   debe verse "Canal de anuncios: solo profesores y administradores pueden
   escribir." (sin input)
4. Cambiar entre chats → la conversación anterior no debe quedarse visible
5. Alumno sin entrenador asignado: el chat privado no debe aparecer ni romper
   la pantalla
6. En móvil/PWA (iOS), el teclado no debe tapar el campo de texto (ya hubo un
   bug así en E11)

**Estado:** ✅ Bugs corregidos · 🔲 quedan pasos sin probar (ver notas)

**Notas / bugs:**
- **Pasos 1 al 4:** OK. Lista muestra chat privado con P1 y Aula Virtual con mensaje `"Elige una conversación."` al inicio; envío de mensaje a P1 funciona con burbuja, nombre y foto; Aula Virtual muestra avisos con `"Canal de anuncios: solo profesores y administradores pueden escribir."` sin input; cambio entre chats limpia la conversación anterior.
- **Paso 5:** No aplica con los datos demo actuales: en `scripts/seed-demo.mjs` todos los alumnos con plan virtual (`demo-alumno-a`, `demo-alumno-b`, `demo-alumno-d`, `demo-rival-1` a `3`) tienen entrenador asignado (`demo-coach1` o `demo-coach2`).
- **Paso 6:** No verificado en dispositivo físico (iPhone/Safari) porque al acceder por IP local en la red Wi-Fi la app se queda cargando (emuladores/backend apuntando a `localhost` bloquean el acceso externo). Pendiente validar teclado en despliegue o túnel HTTPS.

**Re-verificación 2026-12-02 (emuladores locales):**
- Celular emulado (375 px): el mensaje se envía y el campo usa 16 px.
- 🐛 El botón flotante del menú **tapa el botón de enviar** del chat.
- Paso 6 🔲: teclado de iOS sin probar (el Mac no tiene Xcode completo). Paso 5 🔲: no hay alumno sin entrenador.

**Corregido 2026-12-02 (verificado en emuladores, PC y celular emulado):**
- Los 4 chats (Zona Virtual y presenciales, alumno y staff) ocultan el botón flotante, como se diseñó en 9942f69 y se perdió en la fusión. Sigue sin probar el teclado de iOS.

---

### Profesor

### ZP1 — Planificador: asignar el entrenamiento de cada día
**Como** profesor, **quiero** asignar a cada alumno virtual su entrenamiento y
nivel de carga por día, **para** que lo vea en su panel y calendario.

Pasos:
1. Como P1, menú "Plan Virtual" → pestaña **Planificador**: el selector
   "Alumno" lista solo a A y B (P2 no tiene ninguno → "Aún no tienes alumnos
   con Plan Virtual")
2. Tocar un día del calendario → editor lateral; crear un plan: tipo
   (Entrenamiento / Clase en vivo / Descanso), título, nivel de carga 1-5,
   series (una por línea), duración, distancia, lugar y enlace → "Plan
   guardado." y el día se pinta del color del nivel
3. Validaciones (cada una con su mensaje): título vacío o >120; series >4000;
   duración no entera o fuera de 1-600; distancia no entera; enlace que no
   empiece por `https://`
4. Tipo "Descanso" → el selector de nivel de carga desaparece y el día se
   guarda con carga 0 (se pinta como descanso para el alumno, sin botón de
   marcar); un día **futuro** tampoco se puede marcar como realizado
5. Editar un día ya creado → conserva si el alumno ya lo había marcado
   completado (el profesor no lo desmarca)
6. Activar "Repetir en los próximos…" con 3 semanas → crea el mismo plan en
   las 3 semanas siguientes ("Plan guardado y repetido en 3 semanas más");
   probar 0 y 13 → debe rechazarlos (permitido 1-12)
7. Borrar un día → pide confirmación y desaparece; "Día borrado."
8. Entrar como alumno A y comprobar que cada día quedó **idéntico** a lo que
   se cargó (plan de hoy, calendario, detalle)
9. Como P2, forzar el `uid` de A en la URL/consola no debe permitir leer ni
   escribir sus planes (ver ZS1)

**Estado:** ✅ Sin bugs

**Notas / bugs:**
- **Paso 1:** En `coach1@faros-demo.test` el selector "Alumno" incluye también a Andrés Gómez, Daniela Ríos y Sofía Ramírez además de A y B.
- **Paso 2:** Se creó el plan de entrenamiento en el calendario y pintó el día según el nivel de carga.
- **Paso 3:** Permitió guardar con título largo (>120 caracteres) y valores altos en series (`40000x50`) sin bloquear ni mostrar error de validación.
- **Paso 4:** Al elegir "Descanso" se ocultó el selector de carga y guardó el día sin carga.
- **Paso 5:** Al editar un día ya marcado como realizado por el alumno, guardó y conservó el estado completado.
- **Paso 6:** Repetir en 3 semanas funcionó y validó el rango permitido (`1–12`, rechazando `0` y `13`).
- **Paso 7:** Borrar un día pidió confirmación y al confirmar eliminó el día mostrando `"Día borrado."`.
- **Paso 8:** Como Alumno A (`virtual-a@faros-demo.test`) se mostraron los datos cargados en su vista.
- **Paso 9:** Como P2 (`coach2@faros-demo.test`) no se mostraron ni cargaron planes de Alumno A.

**Re-verificación 2026-12-02 (emuladores locales):**
- Validaciones ✅: título vacío, duración 700 y 1.5, distancia 1.5. El título está limitado a 120 en el campo; `40000x50` es texto válido (el límite es 4000 caracteres).
- Paso 3 (menor): acepta enlace `http://`; la historia pide solo `https://`, pero el código y las reglas permiten ambos. Decidir cuál vale.
- Paso 1: los alumnos extra son esperados (B, rivales 1 y 2, y C tras comprar son de P1).

**Corregido 2026-12-02 (verificado en emuladores, PC y celular emulado):**
- El planificador y la biblioteca solo aceptan enlaces `https://` (`esUrlValida`). Las reglas siguen aceptando `http://`, así que los datos viejos se muestran igual.

---

### ZP2 — Biblioteca (staff): crear, editar y borrar recursos
**Como** profesor o admin, **quiero** agregar material de apoyo, **para** que
mis alumnos lo consulten.

Pasos:
1. `/virtual/biblioteca` como P1 → se ven los controles de crear/editar/borrar
   (el alumno no los tiene — ZV8)
2. Crear un recurso tipo **Enlace** (título, descripción, categoría, nivel y
   URL de YouTube) y otro tipo **Animación** → ambos aparecen para el alumno
3. Validaciones: título vacío o >120; descripción >1000; enlace que no
   empiece por `https://` (también probar `javascript:alert(1)` → rechazado)
4. Editar el enlace y borrar un recurso (con confirmación)
5. Las 3 animaciones incluidas **no** deben ofrecer editar ni borrar
6. Cualquier profesor/admin puede editar recursos creados por otro (la
   biblioteca es compartida)

**Estado:** ✅ Sin bugs

**Notas / bugs:**
- **Paso 1:** En `/virtual/biblioteca` como `coach1@faros-demo.test` se muestran los controles para crear, editar y borrar recursos.
- **Paso 2:** Se crearon los recursos de tipo **Enlace** (`VIRAJE ESPALDA PASO A PASO`) y **Animación** (`ESPALDA NADADO`), y ambos aparecieron visibles para el alumno (`virtual-a@faros-demo.test`).
- **Paso 3:** Al dejar el título vacío bloqueó el guardado solicitando ingresar un título.
- **Paso 4:** Al editar e intentar dejar el título vacío exigió título; se completó la edición y borrado con confirmación.
- **Paso 5:** Las animaciones incluidas (ej. `RESPIRACIÓN BILATERAL CADA 3 BRAZADAS`) no muestran opciones para editar ni borrar.
- **Paso 6:** Con `coach2@faros-demo.test` se pudo editar recursos creados previamente y demás elementos compartidos de la biblioteca.


---

### ZP3 — Mensajes del staff: Aula Virtual y chats privados
**Como** profesor, **quiero** publicar avisos a todos los alumnos virtuales y
hablar con cada uno, **para** guiar al grupo y resolver dudas.

Pasos:
1. Como P1, `/portal/virtual/mensajes` → el Aula Virtual y un chat privado
   por cada alumno asignado (A y B)
2. Publicar un aviso en el Aula → lo ven todos los alumnos con plan vigente
   (A, B) y **no** lo ve C ni D
3. Responderle a A en su chat privado → A lo recibe
4. Como admin, la misma pantalla muestra el Aula (puede publicar) pero **no**
   los chats privados 1 a 1; sus mensajes salen con la insignia "Admin"
5. Como alumno A, intentar escribir en el Aula → no hay campo de texto
   (ver ZV9 y ZS1)

**Estado:** ✅ Sin bugs

**Notas / bugs:**

- **Paso 1:** En `/portal/virtual/mensajes` como `coach1@faros-demo.test` se muestra el Aula Virtual y chats privados, listando también otros usuarios además de A y B (Andrés Gómez, Daniela Ríos, Laura Pardo y Sofía Ramírez).
- **Paso 2:** El aviso publicado en el Aula Virtual desde `coach1@faros-demo.test` sí apareció en la cuenta del alumno (`virtual-a@faros-demo.test`). *(Validación con cuentas C/D o planes vencidos pendiente).*
- **Paso 3:** En la vista de mensajes/chats de `coach1@faros-demo.test` se mostró `"Aún no tienes conversaciones."` al intentar gestionar el chat privado con el alumno, quedando el envío/recepción privada sin poder completarse.
- **Paso 4:** Pendiente de probar por falta de credencial de administrador en esta sesión.
- **Paso 5:** Como alumno (`virtual-a@faros-demo.test`) no hay campo de texto para publicar en el Aula Virtual; solo permite ver el aula y el chat con la coach.

**Re-verificación 2026-12-02 (emuladores locales):**
- Paso 3 ✅ **no se reprodujo**: P1 abre el chat de A, lee su mensaje y responde (no se volvió a entrar como A a verlo). "Aún no tienes conversaciones" es la pantalla presencial `/portal/mensajes`.
- Paso 4 ✅: el admin solo ve el Aula y puede publicar. Paso 2: C (antes de comprar) y D no pueden leer el Aula (ver ZS1).

---

### Admin

### ZA1 — Admin cubre la zona de cualquier profesor
**Como** admin, **quiero** ver y planificar a cualquier alumno virtual, **para**
cubrir a un profesor si hace falta.

Pasos:
1. Menú "Zona Virtual" → abre el Planificador; el selector lista a **todos**
   los alumnos virtuales de cualquier profesor (A y B, y los de otros)
2. Planificar un día de un alumno de P1 → el alumno lo ve igual que si lo
   hubiera hecho P1, y P1 también lo ve en su planificador
3. Editar y borrar un día creado por P1
4. Pestañas: el admin ve Planificador, Mensajes y Biblioteca, **sin** "Rutinas
   en video" (esas se gestionan en `/admin/planes`, ver A5)

**Estado:** ✅ Sin bugs

**Notas / bugs:**
- **Paso 1:** Con `admin@faros-demo.test` en Zona Virtual -> Planificador, el selector lista a todos los alumnos virtuales de cualquier profesor.
- **Paso 2:** Planificar un día para un alumno de P1 (`coach1@faros-demo.test`) refleja el mismo contenido en el alumno y en el planificador de P1.
- **Paso 3:** Como admin se pudo editar y borrar un día creado por P1.
- **Paso 4:** En la vista de admin se siguen mostrando videos anteriores y rutinas de ejercicios en lugar de excluir "Rutinas en video" de esta sección (debe gestionarse en `/admin/planes`).

**Re-verificación 2026-12-02 (emuladores locales):**
- Paso 4 ✅ **no se reprodujo**: en la Zona Virtual el admin ve solo Planificador, Mensajes y Biblioteca. "Rutinas en video" es solo para profesor.

---

### ZA2 — Admin extiende, acorta o vence un Plan Virtual
**Como** admin, **quiero** ajustar el vencimiento de un Plan Virtual desde la
ficha del usuario, **para** corregir pagos o dar prórrogas, y que el acceso
del alumno se actualice solo.

Pasos:
1. `/admin/usuarios` → abrir al alumno A → editar su suscripción virtual:
   cambiar fecha de vencimiento y estado
2. **Extender** (fecha futura más lejana) → A sigue entrando y su tarjeta
   "Vence el" muestra la nueva fecha
3. **Vencer** (fecha pasada o estado vencida) → al recargar, A ve "Tu Plan
   Virtual venció" (ZV2) y ya no puede registrar marcas ni leer biblioteca/Aula
4. **Reactivar** con fecha futura → A vuelve a entrar sin pasos extra
5. Aprobar la compra de un **segundo** Plan Virtual a un alumno que ya tiene
   uno → el acceso queda hasta el vencimiento más lejano
6. Plan virtual aprobado **antes** de que existiera el campo `accesoVirtual`:
   al entrar a la zona debe repararse solo (una pantalla de carga breve,
   luego contenido normal; sin quedarse atascado)

**Estado:** ✅ Sin bugs

**Notas / bugs:**
- **Paso 1:** Abierta la ficha de virtual-a@faros-demo.test en /admin/usuarios con su plan Virtual activo.
- **Paso 2:** Extender el vencimiento al 28 de enero de 2027 desde administración se reflejó en la vista del alumno.
- **Paso 3:** Al vencer el plan desde administración, Mateo vio ESTADO: Vencido, 0 sesiones restantes y el aviso TU PLAN ESTÁ VENCIDO.
- **Paso 4:** Al asignar fecha futura (28 DE ENERO DE 2027), en Asistencia aparece PLAN ACTIVO con la nueva fecha, pero la insignia sigue en VENCIDO y muestra 0 SESIONES RESTANTES (desfase de estado/contador).
- **Pasos 5 y 6:** Sin flujo disponible en el entorno demo (localhost:3000 / scripts/seed-demo.mjs) para aprobar un segundo plan virtual ni simular un registro legado sin accesoVirtual.

**Re-verificación 2026-12-02 (emuladores locales):**
- Paso 3 ✅: al vencer, `accesoVirtual` queda en null.
- Paso 4 🐛 (de usabilidad): cambiar solo la fecha a una futura deja el estado en "vencida". Al elegir "activa" el acceso vuelve de inmediato. Sugerido: pasar a "activa" al poner fecha futura.
- Paso 5 ✅: con dos planes virtuales el acceso llega hasta el vencimiento más lejano. Ojo: renovar antes de tiempo no acumula días, los planes se traslapan.
- Paso 6 ✅: al quitar `accesoVirtual` a un alumno, al entrar a la zona se repara solo.

**Corregido 2026-12-02 (verificado en emuladores, PC y celular emulado):**
- Al elegir la fecha, el estado se ajusta solo: fecha futura → activa, fecha pasada → vencida. Reactivar ya no deja el plan en "vencida"; `accesoVirtual` vuelve.

---

### Transversales

### ZS1 — Seguridad: lo que las reglas deben negar aunque se salte la pantalla
**Como** responsable del club, **quiero** que las reglas de Firestore impidan
trampas aunque alguien use la consola, **para** que el ranking y el acceso
sean confiables.

Pasos (con DevTools como el alumno indicado; Firestore debe responder
`permission-denied`):
1. Alumno C o D → leer `virtual_recursos` y `mensajes/aula:virtual/items` →
   denegado; crear una marca en `virtual_tiempos` → denegado
2. Alumno A → escribirse a sí mismo `accesoVirtual` en su perfil (ej. con un
   `hasta` lejano) → denegado
3. Alumno A → crear una marca con `nombreAlumno` distinto al de su perfil,
   con fecha de mañana, con `creadoEn` inventado o con tiempo < 15 s →
   denegado
4. Alumno A → editar el `tiempoCs` o la `prueba` de una marca ya publicada →
   denegado (solo se puede cambiar `publico` y `nota`)
5. Alumno A → editar título/contenido de un entrenamiento suyo (solo puede
   cambiar `completado`/`completadoEn`) o leer el de otro alumno → denegado
6. Alumno A → escribir en el Aula Virtual → denegado; escribir en un chat con
   `autorRol:'entrenador'` → denegado (el rol debe ser el real)
7. Profesor P2 → leer o escribir entrenamientos de un alumno que no es suyo →
   denegado; crear un recurso con enlace `javascript:` → denegado
8. Suite automática (en una terminal, con Java 21+): `npm run test:rules` →
   debe pasar completa (399 pruebas al 2026-11-30)

**Estado:** ✅ Sin bugs

**Notas / bugs:** 
  - `npm run test:rules`: 399/399 pruebas aprobadas.
  - **Alumno C (`demo-alumno-c`, sin plan):** Escritura en `virtual_tiempos` denegada (`403 PERMISSION_DENIED`). Lectura directa por REST API en `virtual_recursos` y `mensajes/aula:virtual/items` respondió `200 OK`.
  - **Alumno A (`demo-alumno-a`):** Todas las operaciones restringidas denegadas con `403 PERMISSION_DENIED` (auto-asignar `accesoVirtual`, crear marca con nombre/tiempo inválido, editar `tiempoCs`, leer entrenamiento de otro alumno, editar `titulo` propio, escribir en `mensajes/aula:virtual/items` y enviar mensajes con `autorRol: 'entrenador'`).
  - **Profesor P2 (`demo-coach2`):** Todas las operaciones restringidas denegadas con `403 PERMISSION_DENIED` (leer y editar entrenamientos de `demo-alumno-a` asignado a `demo-coach1`, y publicar recurso con URL `javascript:alert(1)`).

**Re-verificación 2026-12-02 (emuladores locales):**
- Paso 1 ✅ **no se reprodujo**: C sin plan y D vencido reciben `permission-denied` al leer biblioteca y Aula y al crear marcas. El `200` anterior fue con C ya con plan (comprado en ZV1).

---

### ZS2 — Móvil, PWA y accesibilidad de la zona
**Como** alumno que entrena desde el celular, **quiero** que la zona se vea y
funcione bien en pantalla chica, **para** usarla en la piscina.

Pasos (celular real o emulación 375 px, y la PWA instalada):
1. Panel, calendario de 3 meses y gráficas: sin desbordes horizontales; los
   días son tocables con el dedo (objetivo ≥44 px)
2. Formulario de marca y editor de entrenamiento: el teclado no tapa el
   botón de guardar ni los errores
3. Chat: teclado y zoom de iOS al enfocar el campo (ver E11/E14)
4. Navegación con teclado y lector de pantalla: botones con nombre, estados de
   carga anunciados, vistas "tabla" como alternativa a calendario y gráficas
5. Sin conexión: el panel muestra error en vez de quedarse cargando

**Estado:** ✅ Bugs corregidos · 🔲 quedan pasos sin probar (ver notas)

**Notas / bugs:**

- **Desbordes y tamaño táctil (375 px):** Se detectaron 4 elementos que superan los 375 px de ancho (`div.absolute.-top-24.-right-16.w-80.h-80`, `img.object-cover` y 2 contenedores con `will-change-transform`) y 1 botón menor a 44 px (`button.w-9.h-9`, 36x36 px). Visualmente, en pantalla de 375 px el banner "Instala Faros" recorta el botón amarillo de instalar hacia el borde derecho y el botón flotante amarillo se solapa parcialmente con el botón `RENOVAR PLAN`.
- **Formularios y chat (Pasos 2 y 3):** No aplicables en la vista actual debido a que la cuenta de prueba (`demo-alumno-a`) presenta el plan en estado vencido.
- **Teclado y vista tabla (Paso 4):** La navegación con la tecla `Tab` recorre correctamente todos los elementos interactivos; calendario activo, gráficas y vistas "tabla" no están visibles en la vista de plan vencido.
- **Sin conexión (Paso 5):** Al activar modo `Offline` en DevTools y recargar, el navegador muestra la pantalla nativa de error (`ERR_INTERNET_DISCONNECTED`) en lugar de un aviso o estado offline propio de la aplicación.

**Re-verificación 2026-12-02 (emuladores locales):**
- Celular emulado 375 px: sin scroll horizontal en panel, tiempos, ranking y biblioteca; campos a 16 px.
- 🐛 Objetivos táctiles menores a 44 px: días del calendario (37 px), flechas de mes (40 px), avatar (36 px).
- 🐛 El botón flotante tapa el botón de enviar del chat (ver ZV9).
- 🔲 Pendiente: celular real, PWA instalada, lector de pantalla y sin conexión (paso 5, requiere build de producción).

**Corregido 2026-12-02 (verificado en emuladores, PC y celular emulado):**
- En pantallas táctiles: días del calendario de 44 px de alto (el ancho lo limitan las 7 columnas: 37 px a 375 px), flechas de mes y avatar de 44×44. El chat ya no queda tapado. Sigue pendiente celular real, PWA, lector de pantalla y sin conexión.

---

### Regresión de la integración

La Zona Virtual se fusionó sobre `frontend-nextjs` con conflictos en 30
archivos (finanzas, planes, mensajería, menú, reglas…). Estas historias
comprueban que **nada de lo anterior se rompió**.

### ZR1 — Regresión tras la fusión
**Como** equipo, **quiero** confirmar que lo que ya funcionaba sigue igual,
**para** poder publicar con confianza.

Pasos:
1. **Finanzas** (`/admin/finanzas`): lista, filtro por mes, detalle de
   movimiento con contexto y datos del alumno, visor de comprobante (abrir y
   descargar), exportar a Excel
2. **Aprobar un pago** presencial: el movimiento sale con la descripción
   "<plan> — <alumno>", fecha del comprobante y datos del alumno (no la fecha
   del clic de aprobación)
3. **Renovación en un clic** (`/dashboard/planes`): alumno con plan por
   vencer ve el botón, genera la transacción de renovación y NO puede
   renovar uno que aún tiene días y sesiones
4. **Subir comprobante** como alumno: queda con su fecha de comprobante
5. **Lab 3D** (`/lab` y `/dashboard/lab`): carga con CSP (sin errores de
   `blob:` en la consola)
6. **Mensajería presencial** (`/dashboard/mensajes`, `/portal/mensajes`):
   grupo y privado funcionan; el Aula Virtual **no** aparece ahí
7. **Menú sin sesión**: en la landing, el botón "Ingresar" aparece cuando no
   hay sesión y el logo lleva a `/`
8. **Admin → Usuarios**: buscar por cédula numérica y sin tildes ("jose" →
   "José"); sin errores en alumnos importados sin email
9. **SEO**: `/robots.txt`, `/sitemap.xml` y el botón de WhatsApp del pie (solo
   si hay número configurado)
10. Consola del navegador: sin errores rojos en ninguna de las pantallas
    anteriores

**Estado:** ✅ Sin bugs

**Notas / bugs:**
- **Finanzas y aprobación de pago (Pasos 1 y 2):** La lista de movimientos, el filtro por mes, el desglose con datos/contexto del alumno y la exportación a Excel funcionan correctamente. Al aprobar el pago pendiente (`Plan Virtual` de Laura Pardo), el movimiento queda registrado como `Plan Virtual — Laura Pardo` con la fecha del comprobante (`2 de dic`) y datos del alumno.
- **Renovación en un clic (Paso 3):** En `/dashboard/planes`, el plan presencial vigente con sesiones disponibles no permite renovación anticipada, mientras que el plan vencido habilita el botón `RENOVAR MISMO PLAN` y genera la solicitud correctamente.
- **Subir comprobante (Paso 4):** Al intentar adjuntar la imagen del comprobante desde `http://localhost:3000` (`SubirComprobante.tsx:112`), la petición a Firebase Storage (`firebasestorage.googleapis.com/v0/b/faros-demo-30d17.firebasestorage...`) es bloqueada por política CORS (`net::ERR_FAILED`), dejando la carga detenida en `ENVIANDO... 0%`.
- **Lab 3D y mensajería (Pasos 5 y 6):** Tanto `/lab` como `/dashboard/lab` cargan el modelo 3D sin errores de `blob:` ni de CSP en consola. En `/dashboard/mensajes` no aparece el canal de Aula Virtual (muestra estado vacío en la cuenta demo).
- **Menú sin sesión y Admin → Usuarios (Pasos 7 y 8):** En la landing pública aparecen el botón `INICIAR SESIÓN` y el logo apuntando a `/`. En `/admin/usuarios`, la búsqueda por cédula y sin tildes (`julian` → `Julián Castro`) filtra correctamente sin errores en consola.
- **SEO (Paso 9):** `/sitemap.xml` genera el XML válido y el enlace de WhatsApp en el pie de página abre correctamente el contacto configurado (`MetaLevel Code`), pero `/robots.txt` devuelve `404 This page could not be found`.
- **Consola del navegador (Paso 10):** Sin errores rojos en las vistas navegadas, a excepción del bloqueo CORS en Firebase Storage al subir comprobante desde `localhost:3000`.

**Re-verificación 2026-12-02 (emuladores locales):**
- 🐛 **Nuevo:** en `/dashboard/planes`, un Plan Virtual con 25 días por delante sale como "VENCIDO 27 DE DIC" y ofrece renovar, porque se evalúa `sesiones_restantes <= 0` y el virtual tiene 0.
- Paso 4 ✅: con Storage el comprobante sube; el bloqueo CORS anterior era del demo sin Storage.
- Paso 9 ✅ **no se reprodujo**: `/robots.txt` responde 200.

**Corregido 2026-12-02 (verificado en emuladores, PC y celular emulado):**
- El Plan Virtual ya no sale "VENCIDO" ni ofrece renovar por tener 0 sesiones; el servidor (`/api/transacciones`) aplica el mismo criterio: 409 con días por delante y 200 si está vencido.

---

### Otras funciones nuevas integradas

### N1 — Alumno registra sus RMs y usa la tabla de porcentajes
**Como** alumno, **quiero** guardar mi marca máxima por ejercicio y ver cuánto
cargar al 70 %, 85 % o el porcentaje que pida mi entrenador, **para** no
calcularlo a mano.

Pasos:
1. Menú "Mis RMs" → `/dashboard/rms` sin marcas: mensaje de que aún no hay
2. Registrar un RM: ejercicio de la lista (o "Otro…" con nombre propio),
   peso, unidad lb/kg y fecha → aparece como tarjeta con la marca vigente
3. Validaciones: ejercicio vacío o >60; peso vacío, ≤0 o >2000; fecha vacía
4. Abrir la tarjeta: "Cálculo rápido" con porcentaje editable (coma o punto)
   muestra la carga en la unidad del RM y su equivalente en la otra; la
   tabla va de 50 % a 120 % de 5 en 5, con el 100 % resaltado y redondeo a 0,5
5. Registrar una segunda marca del mismo ejercicio (con otra fecha o unidad):
   la vigente es la más reciente por fecha, se ve la diferencia (+/−) y
   aparece "Evolución" y el historial
6. Borrar una marca del historial (con confirmación) → la vigente se recalcula
7. Un alumno no puede ver ni tocar los RMs de otro (ver N2 y las reglas)

**Estado:** ✅ Sin bugs

**Notas / bugs:**
- **Estado vacío y registro (Pasos 1 y 2):** En `/dashboard/rms` sin marcas se muestra el mensaje `"Aún no hay RMs registrados. Agrega el primero arriba y verás tu tabla de porcentajes."`. Al registrar un RM (probado con `Snatch` y con `Otro...` → `ESPALDA NADADO` con `100 kg`), se muestra la tarjeta con la marca vigente.
- **Validaciones (Paso 3):** El formulario valida entradas inválidas (por ejemplo, muestra `"Ingresa un peso mayor a 0."` al intentar guardar sin un peso válido).
- **Cálculo rápido y tabla de porcentajes (Paso 4):** El porcentaje en `Cálculo rápido` es editable (probado con `70` y `82.5`) mostrando carga en la unidad del RM y su equivalente en la otra unidad (`kg` / `lb`), y la tabla de `Porcentajes de carga` calcula de `5` en `5` con redondeo a `0,5`.
- **Evolución, historial y eliminación (Pasos 5 y 6):** Al registrar otra marca del mismo ejercicio con fecha posterior (`02/12/2026`), se actualiza la tarjeta y la evolución/historial; al eliminar con confirmación, vuelve al estado anterior sin errores.
- **Aislamiento entre alumnos (Paso 7):** Verificado en `/dashboard/rms` desde la sesión de alumno; queda pendiente probar el cruce entre dos cuentas de alumno distintas si no se cuenta con credenciales de una segunda cuenta activa en el entorno local.

**Re-verificación 2026-12-02 (emuladores locales):**
- Paso 7 ✅ (reglas): A no puede listar, leer, borrar ni crear RMs de B.

---

### N2 — Profesor y admin consultan y cargan RMs de un alumno
**Como** profesor, **quiero** ver y registrar las marcas de mis alumnos,
**para** prescribir cargas por porcentaje.

Pasos:
1. `/portal/alumnos` → columna "RMs" con el enlace "Ver" por alumno →
   `/portal/alumnos/<uid>` con el nombre del alumno y "Estudiantes" para volver
2. Cargar un RM a nombre del alumno → el alumno lo ve en `/dashboard/rms`
3. Un uid inexistente o que no sea de un estudiante → "Estudiante no
   encontrado"
4. Borrar un RM del alumno desde el panel

**Estado:** ✅ Sin bugs

**Notas / bugs:**
- **Listado y vista de estudiante (Paso 1):** En `/portal/alumnos` aparece la columna `"RMs"` con el enlace `"Ver"` por alumno, redirigiendo a `/portal/alumnos/<uid>` (probado con `demo-alumno-b` / Laura Pardo) con su nombre y el botón `"← ESTUDIANTES"` para volver.
- **Carga de RM y visibilidad en alumno (Paso 2):** Al registrar un RM desde el panel (`Snatch`, `100 kg`), el estudiante lo visualiza correctamente en `/dashboard/rms` con su tabla de porcentajes.
- **Manejo de UID inválido (Paso 3):** Al navegar a `/portal/alumnos/no-existe-123`, la vista muestra correctamente `"ESTUDIANTE NO ENCONTRADO"` sin errores en consola.
- **Eliminación desde el panel (Paso 4):** Se elimina el RM del estudiante desde `/portal/alumnos/demo-alumno-b` sin inconvenientes.


---

### N3 — Disponibilidad de profesores: franja a medias al guardar
**Como** profesor (o admin editando a un profesor), **quiero** que "Guardar" no
borre mi disponibilidad si dejé una franja sin agregar, **para** no perder
horarios por un descuido.

Pasos (en `/portal/perfil` y en `/admin/usuarios` → profesor → disponibilidad):
1. Elegir día y horas pero **no** pulsar "Agregar" → aparece el aviso "Tienes
   una franja sin agregar…"
2. Pulsar "Guardar" → la franja se incluye y se guarda; el aviso desaparece
3. Con una hora de inicio posterior a la de fin, o solapada con otra franja →
   mensaje de error y **no** se guarda
4. Sin ninguna franja y sin nada guardado antes → "Aún no hay ninguna
   franja…" en vez de guardar vacío
5. Con franjas ya guardadas, quitarlas todas y guardar **sí** debe permitirse

**Estado:** ✅ Sin bugs

**Notas / bugs:**
- **Franja sin agregar y guardado automático (Pasos 1 y 2):** Al seleccionar día y horario sin pulsar `"Agregar"`, se muestra el aviso `"Tienes una franja sin agregar…"`; al pulsar `"Guardar"` directamente, la franja se incluye, se persiste correctamente y el aviso desaparece (verificado en `/portal/perfil` y `/admin/usuarios`).
- **Validaciones de rango horario y solapamiento (Paso 3):** Al ingresar una hora de inicio posterior a la de fin (probado con `10:00 AM` a `08:00 AM`) o solapada con otra franja existente, muestra el mensaje de error correspondiente y bloquea el guardado. *(Nota menor de UX: el control nativo de hora en formato 12h AM/PM limita la entrada directa de valores mayores a `12`).*
- **Estado vacío y limpieza de franjas previas (Pasos 4 y 5):** Se permite eliminar todas las franjas guardadas previamente y guardar la disponibilidad vacía; cuando no existen franjas previas ni pendientes, se muestra el aviso `"Aún no hay ninguna franja…"` evitando guardados vacíos accidentales.


---
