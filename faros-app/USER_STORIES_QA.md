# User Stories — QA manual

**Propósito:** recorrer la app como usuarios reales (no solo leer código) para
encontrar bugs de UI/UX que el code review no atrapa. Cada historia se prueba
paso a paso en el navegador; las anotaciones y bugs encontrados quedan aquí.

**Cómo se usa:** al terminar de probar una historia, marcar su estado y anotar
lo encontrado. Si aparece un bug, anotarlo con suficiente detalle para poder
arreglarlo después (o el link al commit que lo arregló).

Estados: 🔲 Pendiente · 🔄 En progreso · ✅ Sin bugs · 🐛 Bugs encontrados (ver notas)

**Cobertura:** esta versión (2026-08-23) cubre TODO lo que hay en la app hoy —
los 5 tipos de plan, mensajería, plan virtual, racha, clases personalizadas,
PWA, y cada pantalla de los 3 roles. Si agregas una función nueva, agrégale
su historia acá antes de darla por terminada.

**Actualización 2026-11-30:** se agregaron las historias de la **Zona Virtual**
(ZV1–ZV9 alumno, ZP1–ZP3 profesor, ZA1–ZA2 admin, ZS1–ZS2 transversales), la
regresión de la fusión (ZR1) y las funciones nuevas RMs (N1–N2) y disponibilidad
de profesores (N3). Están al final, antes del resumen de bugs.

---

## Visitante (sin cuenta)

### V1 — Explora la landing
**Como** visitante, **quiero** navegar la página de inicio sin cuenta,
**para** entender qué ofrece el club antes de registrarme.

Pasos:
1. `/` → probar el nav de escritorio (Inicio/Info/Planes/Media) — el link
   activo debe resaltar según la sección visible al hacer scroll
2. En mobile, probar el dock flotante inferior (mismos 4 accesos)
3. Botones "Iniciar Sesión" y "Comenzar" (o "Mi Panel" si ya hay sesión) →
   deben llevar a `/login` o al home del rol correspondiente
4. Revisar la grilla de media (las imágenes son decorativas, sin acción) y
   la sección de testimonios

**Estado:** 🐛 Bugs encontrados (ver notas)

**Notas / bugs:**
-
Bug 1. = ✅ (CORREGIDO) En la parte de los planes en la pwa El logo de faors y la x de salida choca con la hora
Bug 2. = ✅ (CORREGIDO) Los botones de redes sociales, abajo del todo en la pwa, no llevan a ningun lado 

---


### V2 — Arma un plan como invitado y lo recupera al loguearse
**Como** visitante sin cuenta, **quiero** poder armar mi plan en el wizard
ANTES de registrarme, **para** no perder lo que ya elegí si tengo que crear
cuenta a mitad de camino.

Pasos:
1. Sin sesión iniciada, entrar directo a `/dashboard/planes`
2. Armar cualquier plan hasta el paso de resumen → "Solicitar"
3. Debe pedir crear cuenta o iniciar sesión (no debe perder la selección)
4. Registrarse/loguearse → verificar que el plan armado se restaura solo y
   salta directo al resumen (localStorage `faros-plan-pendiente` o similar)

**Estado:** Bugs encontrados (ver notas)

**Notas / bugs:**
-
Bug 1. = ✅ (CORREGIDO) La foto de perfil no deja centrarla, pone la foto tal cual, no deja tiene opción de edición basica, hacerle zoom, centrarla, rotarla.

Bug 2. = ✅ (CORREGIDO) Si es un plan personalizado, o de conjuntos, cuando me registro aparecen las sedes ya predeterminadas (todas), si es de conjunto la sede deberia ser los conjuntos que se tienen, o el de ellos donde se va adquirir el servicio. Lo mismo con el personalizado. Y el virtual. 

Bug 3. = ✅ (CORREGIDO) Me manda al dashbboard y me dice que no tengo plan, cuando lo solicito si se guarda. Pero seria bueno que arranque en la parte donde solicito el plan para luego pagar, no al dashboard.

Bug 4. = ✅ (CORREGIDO) En mi plan a la medida donde subo el comprobante no me dicen cuentas bancarias para hacer la tranferencia. crea un espacio para poner las cuentas y debajo del titulo (TU PLAN A LA MEDIDA) el valor para tener en cuental.
---

## Estudiante

### E1 — Alumno nuevo compra su primer plan
**Como** visitante sin cuenta, **quiero** registrarme, armar mi plan y subir mi
comprobante de pago, **para** quedar en revisión y que el club active mi plan.
 
Pasos:
1. Landing → "Comenzar" / "Inscríbete ahora" → `/registro`
2. Llenar formulario: nombres, apellidos, tipo/número de documento, teléfono,
   teléfono de emergencia, sede, EPS, dificultades médicas (opcional), correo,
   contraseña + confirmar — probar cada validación (campo vacío, email sin
   `@`, contraseña <6 caracteres, contraseñas que no coinciden)
3. Probar la foto de perfil opcional (subir, ver preview) — el registro no
   debe fallar si la foto falla al subir
4. Armar plan en el wizard (`/dashboard/planes`)
5. Confirmar solicitud → subir comprobante (imagen y PDF, y probar el límite
   de tamaño)
6. Verificar banner de "Pago en revisión" en `/dashboard`

**Estado:** 🐛 Bugs encontrados (probado por el usuario 2026-08-23)

**Notas / bugs:**
- **(Abierto, no crítico)** Al entrar a `/dashboard` la página no arranca
  arriba del todo (donde está el saludo) — carga desplazada a la mitad del
  contenido.
- **(Corregido)** Durante la prueba se descubrió que en el paso de elegir
  grupo/horario del wizard los cupos disponibles estaban hardcodeados — ya
  se corrigió y quedó conectado a los cupos reales.

---

### E2 — Login
**Como** usuario con cuenta, **quiero** iniciar sesión y llegar a donde
corresponde, **para** entrar directo a mi rol sin pasos extra.

Pasos:
1. `/login` con credenciales incorrectas → debe mostrar el error, no crashear
2. Login correcto sin `?next=` → debe ir al home de su rol (alumno→`/dashboard`,
   profesor→`/portal`, admin→`/admin`)
3. Entrar a una URL protegida sin sesión (ej. `/dashboard/planes`) → debe
   redirigir a `/login?next=/dashboard/planes` y, tras loguearse, volver ahí
4. Probar manualmente `?next=` con una URL externa (ej.
   `/login?next=https://evil.com`) → debe IGNORARSE ese destino (guard
   anti open-redirect) y mandar al home del rol
5. Con la app ya iniciada como PWA instalada y sesión activa, confirmar que
   `/` redirige solo al home del rol

**Estado:** ✅ Sin bugs

**Notas / bugs:**
-
Todo funciona a la perfección
---

### E3 — Alumno con plan activo se inscribe y cancela una clase
**Como** alumno con plan activo, **quiero** ver las clases disponibles,
inscribirme a una, y poder cancelarla, **para** organizar mi semana de
entrenamiento.

Pasos:
1. `/dashboard/asistencia` → ver "Clases disponibles"
2. Inscribirse a una clase → verificar que aparece en "Mis clases" y que el
   contador de sesiones restantes bajó
3. Cancelar la inscripción (fuera de la ventana de 2h) → verificar que el
   contador de sesiones se devolvió
4. Intentar cancelar una clase dentro de la ventana de 2h → debe bloquearse

**Estado:** 🐛 Bugs encontrados (corregidos, pendiente re-probar)

**Notas / bugs:**
- El contador de sesiones restantes no bajaba al inscribirse (bug de cliente:
  `AuthContext` nunca refrescaba el perfil tras la acción — el backend sí
  descontaba bien). Fix: nueva `refreshUser()`, llamada tras inscribir/cancelar.
- Se podía ver e inscribirse a clases de OTRA sede (la query no filtraba por
  sede). Fix: filtro en cliente + validación server-side + índice nuevo.
- "Mis clases" quedaba al final de la página, después de toda la lista de
  disponibles — costaba confirmar que la inscripción funcionó. Fix: se
  reordenó, "Mis clases" va primero.
- (Encontrado de paso) "Clase del Día" en `/dashboard` era 100% mock. Fix:
  ahora busca la clase real de hoy y muestra el plan real subido por el
  profesor.
- (Idem) "Tu semana" siempre mostraba los 6 días en gris. Fix: se derivan de
  sus clases inscritas reales.
- Un error nativo del navegador (Safari/iOS, probablemente IndexedDB al
  refrescar el token) se mostraba crudo y en inglés en el banner de error al
  inscribir/cancelar. Fix: `postConToken()` traduce cualquier falla que no
  venga de la API a un mensaje en español.

Pendiente: volver a probar los 4 pasos originales con los fixes ya
desplegados (especialmente cancelar dentro de la ventana de 2h).

Segundo Intento de esta User Story:

- ✅ (CORREGIDO) Funciona bien todo, pero se tiene configuarado que se muestre solo la clase mas proxima y las demas mas agrupadas, pero en ningun texto aparece eso. Tiene el titulo de mis clases y solo aparece esa y mas abajo las otras agrupadas por grupo. Quiero que tenga sus respectivos titulos para que sea claro, "Proxima clase", demas clases.

- ✅ (CORREGIDO) No me gusta que el boton sea "asistencia" ya que es mas que eso, desde ahi se maneja todo lo de clases, el boton deberia decir clases y asi 


---

### E4 — Wizard: Plan Grupal
**Como** alumno, **quiero** armar un plan Grupal, **para** entrenar en grupo
en una sede fija.

Pasos:
1. `/dashboard/planes` → elegir "Grupal UTP"
2. Elegir un grupo (verificar que muestra cupos disponibles REALES, no la
   capacidad total fija — y que bloquea si está lleno)
3. Elegir frecuencia (1x/2x/3x semana) → el precio debe recalcularse en vivo
4. Confirmar resumen y precio final antes de solicitar

**Estado:** ✅ Sin bugs 

**Notas / bugs:**
-
Todo funciona a la perfección.

---

### E5 — Wizard: Plan Personalizado (armar + agendar franja con profesor)
**Como** alumno, **quiero** armar un plan Personalizado — eligiendo modalidad,
combinación (disciplina) y frecuencia — y luego agendar mi horario con un
profesor específico, **para** entrenar 1-a-1 (o en pareja, familia, grupo
reducido) la disciplina que quiera, a mi medida.

Pasos, wizard:
1. Elegir "Personalizado" → elegir modalidad (Individual/Pareja/Familia/Grupo
   reducido)
2. Si la modalidad es Pareja/Familia/Grupo reducido, aparece el paso
   "¿Adquirir el plan o unirte a uno?" (ver E5.2) — "Adquirir plan" sigue el
   flujo normal; Individual no pasa por este paso
3. Elegir combinación (Natación / Ejercicio funcional / Rumbaterapia /
   Natación + Acuagym) — antes "Conjuntos" era un tipo de plan aparte, ahora
   es este paso dentro de Personalizado, cruzado con la modalidad. Probar
   una combinación sin precio cargado para esa modalidad (ej. recién
   fusionado, "Rumbaterapia + Pareja") → debe mostrar "Por confirmar", no
   romper el wizard ni dejar solicitar con un precio inventado
4. Elegir frecuencia (1x/2x/3x — ya no hay tope de 2x para las combinaciones
   que antes eran Conjuntos) → precio recalculado (por persona si aplica),
   si la modalidad es por persona probar el contador de personas (mín/máx)

Pasos, agendar franja (una vez el plan está activo, en
`SolicitudPersonalizada` dentro de `/dashboard/asistencia`):
5. Elegir un profesor (solo deben aparecer los que tienen al menos N días
   distintos declarados, N = la frecuencia semanal elegida en el paso 4 — ej.
   con plan 3x/semana, un profesor con disponibilidad en solo 2 días no debe
   aparecer)
6. Con plan 2x o 3x/semana, la pantalla debe pedir esa cantidad de filas
   "Día + Hora", una por sesión, sin dejar repetir el mismo día en dos filas
7. Elegir día y horario dentro de la disponibilidad de ese profesor, en
   cada fila
8. "Solicitar estos horarios" (o "este horario" si el plan es 1x/semana) →
   debe quedar en estado "Esperando respuesta del profesor" listando TODAS
   las franjas pedidas, con botón "Cancelar solicitud"
9. Probar pedir horarios a un segundo profesor mientras el primero sigue
   pendiente → debe rechazarlo (409)
10. Cancelar la solicitud pendiente → debe volver a poder pedir otra
11. Cuando el profesor acepta, verificar que se generen automáticamente las
    clases recurrentes del mes para CADA una de las N franjas (ej. plan
   3x/semana → 3 clases/semana, no 1) y aparezca el mensaje de horario fijo
   asignado con las N franjas listadas.

**Estado:** 🔲 Pendiente

**Notas / bugs:**
- **(Corregido)** Reportado por el usuario 2026-08-26: sin importar la
  frecuencia semanal elegida al comprar (1x/2x/3x), el flujo de agendar solo
  dejaba pedir UNA franja y por lo tanto solo se generaba 1 clase/semana.
  Fix: `SolicitudPersonalizada` ahora guarda un array `franjas` (antes un
  único `dow/horaInicio/horaFin`) y la UI pide tantas filas día+hora como
  indique `suscripcionActiva.week`.

---`

### E5.1 — Alumno cancela una sesión puntual de clase personalizada
**Como** alumno con plan personalizado y horario semanal fijo acordado,
**quiero** poder cancelar una clase específica (ej. un viernes puntual) con
más de 2 horas de anticipación, **para** liberar al profesor ese día y
recuperar mi sesión sin perder las clases de las siguientes semanas.

Pasos:
1. Con un horario personalizado activo y clases generadas (ej. 4 viernes del mes),
   entrar a `/dashboard/asistencia` (sección Mis clases)
2. Cancelar la inscripci ón de UNA sola sesión (con > 2h de anticipación)
3. Verificar que el contador de sesiones restantes del alumno aumenta en +1
4. Verificar que SOLO esa sesión se retira de "Mis clases", y que las sesiones
   de los viernes de las semanas siguientes permanecen intactas y programadas
5. Verificar que el banner de horario fijo acordado se mantiene visible (la franja
   semanal no se altera por cancelar una fecha puntual)

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### E5.2 — Plan Personalizado grupal: código para invitar y ver a tu grupo
**Como** alumno que compra un plan Pareja/Familia/Grupo reducido, **quiero**
recibir un código para invitar al resto de mi grupo y ver quién ya se unió,
**para** que no sea yo el único inscrito aunque pagué por varias personas.

Pasos:
1. Comprar un plan Pareja (2 personas) o Familia/Grupo reducido (elegir de 3
   a 5 en el contador) con "Adquirir plan" → esperar aprobación del admin
2. Con el plan ya activo, entrar a `/dashboard/planes` → debe aparecer la
   tarjeta "Tu grupo" con un código de 6 caracteres y botón de copiar
3. Con otra cuenta de alumno SIN plan activo, ir al wizard → elegir la misma
   modalidad → "Ya tengo un código — unirme a un plan" → pegar el código →
   debe quedar con plan activo de inmediato, sin pasar por admin ni subir
   comprobante (es gratis, ya está pagado por el jefe)
4. Verificar en ambas cuentas que la tarjeta "Tu grupo" lista a los dos (el
   jefe con badge "Jefe")
5. Probar unirse con un código ya lleno (ej. Pareja con 2/2) → debe
   rechazarlo (409 "Este grupo ya está lleno")
6. Probar unirse con un código inventado → debe rechazarlo (404 "Código
   inválido")
7. Probar unirse con una cuenta que ya tiene un plan activo propio → debe
   rechazarlo (409 "Ya tienes un plan activo")
8. El jefe agenda su horario (ver E5) → una vez el profesor acepta, verificar
   que TODOS los miembros del grupo (no solo el jefe) queden con "Tus clases
   ya aparecen en Mis clases arriba"

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### E6 — Wizard: Plan Conjunto (grupo con horario fijo por sede)
**Como** alumno, **quiero** armar un plan Conjunto eligiendo un grupo con
horario fijo en una sede, **para** combinar natación con otra disciplina en
un ambiente grupal — igual que Grupal, pero con una combinación adicional.

Nota (2026-08-26): además de este flujo, las mismas 3 combinaciones
(Natación+Acuagym, Ejercicio funcional, Rumbaterapia) también están
disponibles dentro de Personalizado como el paso "combinación" (ver E5,
pasos 3-4) para quien las quiera 1-a-1 o en grupo cerrado con horario
libre, en vez de en un grupo fijo por sede. Ambos flujos coexisten.

Pasos:
1. Elegir "Conjuntos" → debe listar SOLO grupos de categoría Conjunto (ej.
   "Tulcán II · Natación + Acuagym") — los grupos de natación Grupal
   (Knowill, Estrellas) NO deben aparecer acá, y viceversa (probar
   "Grupal" y confirmar que Tulcán II tampoco aparece ahí)
2. Cada grupo debe mostrar sede, horarios fijos, combinación, nivel,
   coach y cupos disponibles — igual que el paso de Grupal
3. Elegir frecuencia (1x/2x/3x, sin tope — a diferencia del viejo Conjuntos
   que topaba en 2x) → precio por sesión en vivo según `conjuntoPorSesion`
4. Un grupo lleno debe aparecer deshabilitado ("Grupo lleno"), igual que
   en Grupal

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### E7 — Wizard: Vacaciones deportivas (Adquirir o Unirse, como los planes grupales)
**Como** padre/alumno, **quiero** inscribir niños al programa de vacaciones
— comprando yo o uniéndome gratis con el código de otro padre —, **para**
que varias familias puedan compartir un mismo cupo grupal, igual que
Pareja/Familia/Grupo reducido en Personalizado.

Pasos, Adquirir:
1. Elegir "Vacaciones deportivas" → aparece el paso "¿Adquirir el plan o
   unirte a uno?" (siempre, no solo si hay más de 1 niño) → "Adquirir plan"
2. Probar el contador de niños (1 a 10) → precio = tarifa × niños, en vivo
3. Confirmar que el resumen dice "Programa de 2 semanas", no una frecuencia
   semanal (no aplica acá)
4. Al aprobar el pago (admin), el comprador debe ver la tarjeta "Tu grupo"
   con un código de 6 caracteres — el badge de cupos debe decir
   "N / total niños", no personas

Pasos, Unirse (otra cuenta, sin plan activo):
5. Wizard → "Vacaciones deportivas" → "Unirme a Plan" → pegar el código →
   debe pedir un contador aparte "¿Cuántos de tus niños vas a inscribir?"
   (1 a 10) ANTES del botón "Entrar con código" — a diferencia de
   Personalizado, acá sí hace falta este dato porque un miembro puede
   aportar más de un niño
6. Unirse con más niños de los que quedan de cupo (ej. grupo con 1 cupo
   libre, pedir 2) → debe rechazarlo con el mensaje de cupos restantes,
   no un genérico "grupo lleno"
7. Verificar que la tarjeta "Tu grupo" lista a cada miembro con su cantidad
   de niños (ej. "María González · 2 niños"), y que el total del badge
   suma los niños de todos, no la cantidad de miembros
8. Unirse con una cuenta que ya tiene un plan activo propio → debe
   rechazarlo (409 "Ya tienes un plan activo"), igual que en Personalizado

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### E8 — Wizard: Plan Virtual (nuevo)
**Como** alumno, **quiero** armar un plan Virtual eligiendo mi entrenador,
**para** tener una rutina remota sin ir a una sede.

Pasos:
1. Elegir "Virtual" → NO debe pedir sede, grupo ni frecuencia
2. Elegir un entrenador de la lista (debe listar profesores reales)
3. Confirmar que el precio es fijo mensual y dice "Acceso ilimitado mientras
   esté activo" (no una cantidad de sesiones)
4. Solicitar → admin aprueba en `/admin/finanzas` (ver A1)
5. Verificar que apenas se aprueba, el alumno ya tiene su rutina creada (aún
   sin sesiones) — chequear como el profesor asignado en `/portal/virtual`

**Estado:** 🔲 Pendiente

**Notas / bugs:**
- Feature construida esta sesión, nunca probada con cuentas reales — ver
  PLAN_DE_CIERRE.md 6.18.

---

### E9 — Plan Virtual: ver rutina y completar sesiones
**Como** alumno con Plan Virtual activo, **quiero** ver mi rutina y marcar
las sesiones que ya hice, **para** llevar mi propio progreso.

Pasos (requiere que un profesor ya haya agregado sesiones — ver P6):
1. `/dashboard/virtual` → si no hay rutina asignada, debe mostrar el estado
   vacío correspondiente, no un error
2. Con sesiones cargadas: cada una debe mostrar el video (si el link es de
   YouTube/Vimeo, embebido directo en la página; si no lo reconoce, un link
   "Ver video" en vez de romper)
3. Marcar una sesión como completada → la barra de progreso y el contador
   ("X de Y completadas") deben actualizarse al toque
4. Desmarcarla → debe volver atrás sin problema
5. Confirmar que el alumno NO puede editar título/descripción/video de una
   sesión (solo el check de completada existe en su vista)

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### E10 — Dashboard general del alumno
**Como** alumno, **quiero** ver mi estado de suscripción, mi racha, mi
asistencia y mi ranking, **para** hacer seguimiento a mi progreso.

Pasos:
1. `/dashboard` → revisar banner de estado del plan (activo/vencido/pendiente)
2. Revisar la Racha (el faro animado junto a "Hola, {nombre}") — debe verse
   apagado (gris, sin glow) en 0, y encendido con glow + haz girando cuando
   hay racha activa
3. Revisar el gráfico "Asistencia semanal" — debe mostrar datos reales de las
   últimas 6 semanas, no un patrón fijo
4. Revisar "Tu semana" (Semanario) — debe marcar los días reales en los que
   el alumno tiene clase
5. Revisar la tarjeta "Mensajes" (vista previa) → botón "Ver mensajes" lleva
   a `/dashboard/mensajes`
6. `/dashboard/planes` con plan activo → debe mostrar resumen, no el wizard

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### E11 — Mensajería del alumno (muro grupal + privado)
**Como** alumno, **quiero** comentar en el muro de mi grupo y escribirle en
privado a mi profesor, **para** comunicarme sin depender de otro canal.

Pasos:
1. `/dashboard/mensajes` → confirmar que aparece una tab de "Muro" por cada
   grupo en el que está inscrito, y una tab de DM por cada profesor distinto
   con el que tiene clases
2. Enviar un mensaje al muro grupal → debe verse en tiempo real desde otra
   sesión (ej. el profesor en `/portal`)
3. Enviar un DM al profesor → debe verse solo entre esos dos
4. Cambiar de una conversación a otra → NO debe seguir mostrando los
   mensajes de la conversación anterior mientras carga la nueva
5. En mobile, confirmar que la lista y el chat se turnan la pantalla completa
   (con botón de volver), no un bloque chico
6. Abrir el teclado para escribir → no debe hacer zoom raro ni cortar el chat
   (probar específicamente en iPhone/Safari)
7. Confirmar que las burbujas de mensaje muestran la foto de perfil real (si
   el usuario tiene una), no solo iniciales

**Estado:** 🔲 Pendiente

**Notas / bugs:**
- Ya probado y corregido en sesión de desarrollo (permisos de grupo, chat
  cortado por teclado, fotos, conversación vieja al cambiar de chat) — esta
  pasada es para confirmar que sigue sin regresiones.

---

### E12 — Ranking
**Como** alumno, **quiero** ver mi posición frente a mis compañeros de sede,
**para** motivarme.

Pasos:
1. `/dashboard/ranking` → revisar podio (top 3), tarjeta "Tu posición", tabla
   completa
2. Probar el toggle "General" / "Mensual"

**Estado:** 🔲 Pendiente

**Notas / bugs:**
- ⚠️ Revisar en código: el toggle "Mensual" no parece cambiar realmente la
  consulta de datos (queda igual que "General") — confirmar en pantalla si
  es un bug real o si ya se resolvió.

---

### E13 — Perfil del alumno
**Como** alumno, **quiero** ver mis datos, cambiar mi foto y mandar una
sugerencia, **para** mantener mi cuenta al día y dar feedback.

Pasos:
1. `/dashboard/perfil` → cambiar la foto de perfil (debe comprimirse y
   reflejarse en el header/avatar en todos lados)
2. Revisar que los datos (cédula, celular, correo, sede, nivel, emergencia)
   se ven correctos y son de solo lectura
3. Escribir y enviar una sugerencia → botón debe deshabilitarse y mostrar
   "Enviada ✓" un momento
4. "Cerrar sesión" → debe volver a `/login`

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### E14 — Instalar la PWA
**Como** alumno, **quiero** instalar la app en mi teléfono, **para** usarla
como una app nativa.

Pasos:
1. En Android/Chrome: esperar el banner de instalación (~4s), probar
   "Instalar" y también la "X" de descartar (no debe volver a aparecer por
   14 días)
2. En iPhone/Safari: debe mostrar instrucciones manuales ("Toca compartir →
   Agregar a inicio"), no el prompt nativo (no existe en iOS)
3. Con la app ya instalada, abrirla — no debe mostrar el banner de nuevo
4. Desconectar internet y navegar → debe mostrar la pantalla "Sin conexión"
   en vez de un error genérico del navegador, con botón "Reintentar"

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

## Profesor

### P1 — Profesor usa su calendario del día a día
**Como** profesor, **quiero** ver mis clases en el calendario, subir el plan de
clase, marcar asistencia y finalizar la clase, **para** llevar el registro de
mis sesiones.

Pasos:
1. `/portal` → abrir una clase del día
2. Subir/editar plan de clase
3. Marcar asistencia de uno o más alumnos
4. Escribir observaciones y "Guardar y finalizar clase"
5. Verificar en `/portal/perfil` que "Clases dictadas" subió
6. Probar el muro de mensajes y el chat privado con un alumno DENTRO de la
   tarjeta de la clase — ya es real (Firestore, tiempo real), no demo local

**Estado:** 🔲 Pendiente

**Notas / bugs:**
- (Corrección al texto original de esta historia) La mensajería dejó de ser
  "demo local" — ahora es real con `onSnapshot`. Revisar paso 6 con eso en
  mente.

---

### P2 — Profesor revisa Mis Clases y Estudiantes
**Como** profesor, **quiero** ver la vista alterna de mis clases y la lista de
mis alumnos, **para** tener otra forma de revisar mi carga.

Pasos:
1. `/portal/clases` → verificar que las clases y el estado coinciden con `/portal`
2. Abrir la tab de Asistencia de una clase → los nombres y fotos de los
   alumnos deben verse reales (no un uid crudo sin foto)
3. `/portal/alumnos` → verificar que solo aparecen alumnos inscritos en sus
   clases (no todos los del club); probar el buscador y los filtros
   (Todos/Activos/Vencidos/Sin plan)

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### P3 — Mensajería dedicada del profesor
**Como** profesor, **quiero** un lugar centralizado para ver todos mis chats,
**para** no tener que entrar clase por clase a buscar un mensaje.

Pasos:
1. `/portal/mensajes` → confirmar que lista TODOS los grupos que dicta (no
   solo el de la clase seleccionada en el calendario) + un DM por cada
   alumno distinto entre todas sus clases
2. Enviar un mensaje al muro de un grupo y un DM → deben coincidir con lo que
   ve el alumno del otro lado (ver E11)
3. Confirmar que la lista muestra el último mensaje real + hora de cada
   conversación, no un subtítulo genérico

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### P4 — Profesor gestiona disponibilidad y solicitudes de clase personalizada
**Como** profesor, **quiero** declarar mis horarios disponibles y aceptar o
rechazar solicitudes de alumnos, **para** organizar mis clases 1-a-1.

Pasos:
1. `/portal/perfil` → agregar una franja de disponibilidad (día + desde/hasta)
2. Probar validaciones: hora de inicio después de la de fin (debe
   rechazarlo), franja que se solapa con una ya agregada (debe rechazarlo)
3. Quitar una franja → "Guardar disponibilidad"
4. Con una solicitud pendiente de un alumno con plan 2x o 3x/semana (ver E5):
   la bandeja debe listar TODAS las franjas pedidas, no solo una
5. Aceptarla → debe generar las clases recurrentes reales de CADA franja
   hasta el vencimiento del plan del alumno, y chocar si ya hay una clase en
   cualquiera de esos horarios
6. Rechazar otra solicitud sin escribir motivo → debe bloquearlo (400); con
   motivo, debe guardarlo y notificar el rechazo

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### P4.1 — Profesor visualiza cancelación puntual de clase personalizada
**Como** profesor, **quiero** ver en mi calendario diario de `/portal` cuándo
una sesión personalizada quedó sin alumnos (0 alumnos) porque el estudiante
canceló puntualmente esa fecha, **para** saber con anticipación que no debo
desplazarme ese día sin que se afecte el resto del mes.

Pasos:
1. Con una clase personalizada recurrente activa (ej. generada en P4/E5), hacer
   que el alumno cancele solo la sesión de hoy o de esta semana (ver E5.1)
2. Entrar a `/portal` con la cuenta de profesor y seleccionar la fecha cancelada
3. Verificar que la tarjeta de la clase en ese día indica claramente "0 alumnos"
   (o estado sin inscritos)
4. Navegar en el calendario a la semana siguiente y confirmar que la clase
   personalizada de ese día sigue programada y con el alumno inscrito normalmente

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### P4.2 — Profesor pasa lista a todo el grupo de un plan personalizado compartido
**Como** profesor, **quiero** ver a TODOS los integrantes de un grupo
Pareja/Familia/Grupo reducido en la clase generada, **para** llamar a lista
completa y no solo a quien compró el plan.

Pasos:
1. Con un grupo de al menos 2 personas ya unidas (ver E5.2) y el jefe con
   horario ya aceptado (ver P4)
2. Entrar a `/portal/clases`, abrir esa clase personalizada → pestaña
   "Asistencia"
3. Verificar que aparecen TODOS los miembros del grupo, no solo el jefe que
   agendó el horario
4. Marcar asistencia de cada uno por separado → debe guardarse
   individualmente
5. Que se una una persona nueva al grupo DESPUÉS de que el horario ya estaba
   aceptado (con clases futuras ya generadas) → verificar que aparece en las
   próximas clases (no en las que ya pasaron)

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### P5 — Profesor gestiona el Plan Virtual de sus alumnos
**Como** profesor, **quiero** armar y editar la rutina virtual de cada uno de
mis alumnos, **para** que tengan contenido para entrenar remoto.

Pasos:
1. `/portal/virtual` → confirmar que solo aparecen SUS alumnos asignados
   (no los de otros profesores)
2. Abrir un alumno → agregar una sesión (título, descripción, link de
   YouTube o Vimeo) → confirmar que se guarda y aparece en la lista
3. Editar una sesión existente (cambiar título/descripción/link)
4. Borrar una sesión → debe pedir confirmación
5. Pegar un link que NO sea de YouTube/Vimeo → debe avisar que no lo
   reconoce (pero igual guardarlo como link plano, sin romper nada)
6. Confirmar que el profesor NO puede marcar una sesión como completada por
   el alumno (ese control no debe existir de este lado)

**Estado:** 🔲 Pendiente

**Notas / bugs:**
- Feature construida esta sesión, nunca probada con cuentas reales — ver
  PLAN_DE_CIERRE.md 6.18.

---

### P6 — Perfil del profesor
**Como** profesor, **quiero** ver mis datos y cambiar mi foto, **para**
mantener mi cuenta al día.

Pasos:
1. `/portal/perfil` → cambiar foto de perfil
2. Revisar "Acumulado del mes" (clases dictadas)
3. "Cerrar sesión"

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

## Admin

### A1 — Admin aprueba/rechaza un pago
**Como** admin, **quiero** revisar una solicitud pendiente con su comprobante y
aprobarla o rechazarla, **para** activar (o no) el plan del alumno.

Pasos:
1. `/admin/finanzas` → abrir una transacción pendiente, ver comprobante
2. Aprobar → verificar que el alumno pasa a "Activo" y aparece el movimiento
3. (con otra tx) Rechazar con motivo → verificar que el alumno lo ve reflejado
4. Aprobar específicamente una solicitud de Plan Virtual → confirmar que se
   crea la rutina automáticamente y el profesor elegido ya la ve en
   `/portal/virtual` (ver E8/P5)

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### A2 — Dashboard admin
**Como** admin, **quiero** ver el estado general del negocio y accesos
rápidos, **para** tener una vista de control.

Pasos:
1. `/admin` → revisar las 4 KPIs (ingresos/egresos del mes, atletas activos,
   pagos pendientes) y el gráfico de ingresos de los últimos 6 meses
2. Revisar la cola de "Pagos pendientes" → "Ver todas en Finanzas"
3. Probar los 4 accesos rápidos (Usuarios/Finanzas/Planes/Clases)
4. Probar los 3 botones de siembra (con confirmación cada uno):
   - "Sembrar catálogo" → repuebla sedes/grupos/tarifas
   - "Crear clases" → pide un correo de profesor, genera 4 semanas de clases
   - "Reparar canales de mensajes" → agrega miembros faltantes a los muros
     de grupo (solo agrega, nunca quita)

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### A3 — Vista detallada del usuario en el directorio
**Como** admin, **quiero** poder ver la información detallada de los estudiantes y profesores directamente desde el directorio de usuarios, **para** no tener que navegar entre diferentes vistas y gestionar rápidamente sus accesos y conocer su estado.

Pasos:
1. `/admin/usuarios` → revisar la tabla y constatar que aparece la columna de "Plan Activo".
2. Tocar sobre una fila de usuario → debe abrirse un modal centrado con la ficha completa del usuario.
3. Verificar que el modal muestra la información correcta de identidad, plan actual, estadísticas de asistencia y nivel/dificultades.
4. Interactuar con el botón del modal para suspender o reactivar al usuario y ver que el cambio se aplica correctamente y se cierra el modal.

**Estado:** ✅ Implementado y probado

**Notas / bugs:**
- 

---

### A3 — Admin gestiona catálogo: Sedes y Grupos
**Como** admin, **quiero** crear/editar sedes y grupos, **para** mantener la
oferta física al día.

Pasos:
1. `/admin/planes` → tab Sedes: crear una sede, editarla, marcarla
   inactiva/activa
2. Tab Grupos: crear un grupo asociado a una sede, con horarios; editarlo
3. Elegir categoría "Conjunto" al crear/editar un grupo → debe aparecer el
   select de Combinación (obligatorio, sin él no deja guardar) — probar
   categoría "Grupal" y confirmar que el select de Combinación desaparece
4. Confirmar que la fila del grupo en la lista muestra el badge de
   categoría (Grupal/Conjunto) y, si es Conjunto, el nombre de la
   combinación
5. Probar "Diagnóstico Firestore" (botón arriba a la derecha) → debe hacer un
   ciclo de escritura+lectura+borrado y mostrar éxito o el error real

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### A4 — Admin gestiona Tarifas (los 5 tipos de plan)
**Como** admin, **quiero** ajustar los precios de cada tipo de plan,
**para** mantener el catálogo de precios al día.

Pasos:
1. Tab Tarifas → editar el precio de Grupal (por sesión, las 3 frecuencias)
2. Editar el precio de Conjuntos (por sesión, las 3 frecuencias) — mismo
   layout que Grupal, campo `conjuntoPorSesion` independiente. Confirmar
   que un doc de Tarifas de antes de este cambio (sin este campo) no rompe
   la pantalla — debe rellenarse solo con un valor por defecto
3. Sección Personales: agrupada por combinación (Natación / Ejercicio
   funcional / Rumbaterapia / Natación+Acuagym), con una fila por modalidad
   (individual/pareja/familia/reducido) dentro de cada una — 16 filas en
   total. Confirmar que al abrir el tab por primera vez tras el cambio que
   fusionó Conjuntos en Personalizado aparecen las 12 filas nuevas sin que
   se haya perdido ningún precio ya cargado
4. Dejar alguna combinación×modalidad nueva en blanco = "por confirmar" y
   verificar que el wizard lo respeta (ver E5, paso 3)
5. Editar precio de Vacaciones (por niño)
6. Editar precio de Virtual (mensual fijo)
7. "Guardar cambios" → volver al wizard del alumno y confirmar que el precio
   nuevo se refleja ahí, tanto en Personalizado/Grupal/Vacaciones/Virtual
   como en Conjuntos (ver E6)

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

### A5 — Admin gestiona el Plan Virtual de cualquier alumno
**Como** admin, **quiero** poder gestionar la rutina virtual de cualquier
alumno (no solo las de mis propios alumnos, porque el admin no tiene
alumnos propios), **para** cubrir a un profesor si hace falta.

Pasos:
1. `/admin/planes` → tab Virtual → confirmar que aparecen las rutinas de
   TODOS los alumnos, de cualquier profesor asignado
2. Agregar/editar/borrar una sesión de un alumno que NO es del profesor con
   el que estás logueado (o sea, probando como admin) → debe funcionar igual
   que en `/portal/virtual` (mismo componente)

**Estado:** 🔲 Pendiente

**Notas / bugs:**
- Feature construida esta sesión, nunca probada con cuentas reales — ver
  PLAN_DE_CIERRE.md 6.18.

---

### A6 — Admin gestiona Plantillas
**Como** admin, **quiero** crear planes ad-hoc con nombre propio, **para**
casos especiales (promos, descuentos) que no encajan en los 5 tipos
estándar.

Pasos:
1. Tab Plantillas → crear una plantilla (nombre, sesiones, precio, duración,
   sede)
2. Editarla, archivarla

**Estado:** ✅ Implementado y probado

**Notas / bugs:**
- (Resuelto) El usuario solicitó explícitamente habilitar las plantillas en el wizard para los alumnos (opción "Especiales"). La funcionalidad se integró con éxito.

---

### A7 — Admin gestiona usuarios
**Como** admin, **quiero** cambiar el rol de un usuario y suspender cuentas,
**para** mantener el equipo y la membresía al día.

Pasos:
1. `/admin/usuarios` → buscar por nombre/cédula/email, probar los filtros
   (Todos/Estudiantes/Profesores)
2. Cambiar el rol de un estudiante a profesor (con el diálogo de
   confirmación) → verificar que afecta a la cuenta CORRECTA (bug crítico ya
   corregido, ver PLAN_DE_CIERRE 6.6 — re-probar igual)
3. Suspender una cuenta → esa persona no debe poder usar la app (ver
   `CuentaSuspendida`); reactivarla
4. Confirmar que NO hay ningún control de rol/suspensión sobre una cuenta de
   admin (ni la propia ni otra) — no deben aparecer botones ahí

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

## Zona Virtual (módulo nuevo)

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
| **Alumno A** (solo virtual) | Nuevo; compra Plan Virtual con el profesor P1 y el admin aprueba (ver ZV1). No debe tener ningún plan presencial |
| **Alumno B** (virtual + presencial) | Alumno con un plan presencial activo que además compra Plan Virtual con P1 |
| **Alumno C** (sin plan virtual) | Alumno con o sin plan presencial, nunca compró Virtual |
| **Alumno D** (virtual vencido) | Como A, pero el admin le pone el vencimiento en el pasado (ver ZA2) |
| **Profesor P1** | Entrenador elegido por A y B |
| **Profesor P2** | Otro profesor SIN alumnos virtuales (para verificar aislamiento) |
| **Admin** | Cualquier admin |

*Modo demo (solo desarrollo, sin credenciales de Firebase):* existe el usuario
`virtual@faros.com` (botón "Virtual" en `/login`, contraseña en `AuthContext`)
con un Plan Virtual de 12 días y de entrenador al profesor demo. Sirve para ver
las pantallas, **no** prueba las reglas de Firestore ni el flujo de aprobación.

### Alumno virtual

### ZV1 — Compra, aprobación y acceso a la zona
**Como** alumno nuevo, **quiero** comprar el Plan Virtual y entrar a la Zona
Virtual cuando el club apruebe mi pago, **para** empezar a entrenar a distancia.

Pasos:
1. Como alumno A, `/dashboard/planes` → "Virtual" → debe pedir **solo el
   entrenador** (sin sede, grupo ni frecuencia) → elegir P1 (ver también E8)
2. Resumen: el precio es el fijo mensual de `/admin/planes` (tab Tarifas) y
   dice acceso ilimitado, no un número de sesiones
3. Solicitar y subir comprobante → `/dashboard` muestra "Pago en revisión";
   mientras tanto, entrar a mano a `/virtual` → debe mostrar "Aún no tienes
   Plan Virtual" (no el panel)
4. Como admin, `/admin/finanzas` → aprobar la transacción (ver A1)
5. Volver como alumno A (recargar o volver a entrar): `/dashboard` debe
   **redirigirlo solo a `/virtual`** (su único plan vigente es el Virtual);
   el panel carga sin quedarse en un spinner infinito
6. Como P1, `/portal/virtual` → el alumno A ya aparece con su rutina (sin
   sesiones todavía) y `/portal/virtual/planificador` lo lista en el selector
7. Como P2, confirmar que A **no** aparece en ninguno de los dos

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente (el punto 8 ya pasa: 399/399 el 2026-11-30)

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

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

**Estado:** 🔲 Pendiente

**Notas / bugs:**
-

---

## Resumen de bugs encontrados (se llena al final)

| # | Historia | Bug | Severidad | Estado |
|---|---|---|---|---|
| 1 | E3 | Contador de sesiones no baja al inscribirse (cliente no refresca perfil) | Alta | ✅ Corregido (`ce9c8a8`) |
| 2 | E3 | Se puede inscribir a clases de otra sede | Media | ✅ Corregido (`ce9c8a8`) |
| 3 | E3 | "Mis clases" al final de la página, difícil confirmar inscripción | Baja | ✅ Corregido (`ce9c8a8`) |
| 4 | E3 | "Clase del Día" en dashboard 100% hardcodeada | Alta | ✅ Corregido (`ce9c8a8`) |
| 5 | E3 | "Tu semana" siempre en gris, sin días reales | Media | ✅ Corregido (`ce9c8a8`) |
| 6 | E3 | Error nativo del navegador (en inglés) se mostraba crudo al inscribir/cancelar | Media | ✅ Corregido |
| 7 | E11 | Mensajería grupal no dejaba enviar (alumnos pre-existentes sin backfill) | Alta | ✅ Corregido |
| 8 | E11 | Cancelar clase fallaba si el canal de mensajes del grupo no existía aún | Media | ✅ Corregido |
| 9 | E11 | Conversación anterior seguía visible al cambiar de chat | Media | ✅ Corregido |
| 10 | E11/E14 | Zoom raro de iOS al enfocar inputs del chat | Media | ✅ Corregido |
| 11 | E11/E14 | Chat cortado por el teclado en iOS (modo PWA) | Alta | ✅ Corregido |
| 12 | E11 | Fotos de perfil no se veían en las burbujas de mensaje | Baja | ✅ Corregido |
| 13 | P2 | `/portal/clases` mostraba uid crudo sin nombre/foto en asistencia | Media | ✅ Corregido |
| 14 | E12 | Toggle "Mensual" del ranking no cambia la consulta de datos | Baja | 🔲 Por confirmar en pantalla |
