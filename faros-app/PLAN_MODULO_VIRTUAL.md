# Plan de Acción: Módulo de Entrenamiento y Rendimiento Virtual — Faros Training Center

> **Visión y Enfoque:** Plataforma deportiva de alto rendimiento integrada en el ecosistema Faros (estética profesional, modo oscuro `#050505` con acentos neón `#e6ff00`). Reemplaza cualquier estética infantil o mapa de caricatura por un **Dashboard Deportivo de Alto Nivel** centrado en métricas reales de natación y acondicionamiento, cronogramas de carga con mapa de calor, registro de marcas personales, leaderboard competitivo con podio, biblioteca de recursos multimedia (incluyendo animaciones 3D nativas) y sistema de mensajería dual (privado 1 a 1 y canal de anuncios oficial).

---

## 1. Arquitectura de Módulos Solicitados

```mermaid
flowchart TD
    subgraph PlanVirtual["Portal / Dashboard del Plan Virtual"]
        M1["1. Dashboard Principal\n- Plan de clase del día\n- Cumplimiento (ej. 20/30) y rachas\n- Estado/vencimiento suscripción\n- Calendario 3 meses (Heatmap de carga)\n- Gráficas (Evolución por estilo + Carga mensual)"]
        M2["2. Mis Tiempos (Marcas Personales)\n- Libre: 50m a 1500m\n- Libre Larga: 2000m a 5000m\n- Espalda: 50m a 200m\n- Pecho: 50m a 200m\n- Mariposa: 50m a 200m\n- Combinado: 200m y 400m"]
        M3["3. Leaderboard (Ranking)\n- Podio visual (1°, 2°, 3°)\n- Filtro dinámico por estilo y distancia\n- Tabla general de posiciones"]
        M4["4. Libro de Ejercicios (Biblioteca)\n- Repositorio de drills y técnica\n- Visor 3D nativo Faros (ModelViewer3D)\n- Enlaces y videos externos (YouTube/Vimeo)"]
        M5["5. Comunicación (Chat Dual)\n- Chat Privado 1-a-1 (Alumno ↔ Coach)\n- Aula Virtual (Anuncios: solo lectura para alumnos)"]
    end
```

---

## 2. Especificación Detallada de los 5 Módulos

### Módulo 1: Panel de Control (Dashboard) del Usuario (`/dashboard/virtual`)

El centro neurálgico del atleta al ingresar al plan virtual:

1. **Plan de Clase del Día:**
   - Tarjeta destacada con el entrenamiento asignado para la fecha actual (o el siguiente entrenamiento pendiente).
   - Detalle estructurado de la sesión:
     - Calentamiento (metros, drills de activación).
     - Serie Principal (volumen, estilo, intensidades y descansos).
     - Vuelta a la calma / regenerativo.
     - Botón de acción: *"Completar entrenamiento"* para computar el avance.
2. **Métricas de Progreso y Cumplimiento:**
   - Indicador visual numérico de cumplimiento: `Entrenamientos realizados: 20/30` con barra de progreso porcentual.
   - Contador de racha de semanas/días activos entrenando de forma consecutiva.
3. **Estado de la Suscripción / Plan:**
   - Fecha de vencimiento exacta (ej. *"Vence el 24 de Noviembre, 2026"*).
   - Días restantes de membresía activa y badge de estado (`Activo` en esmeralda o `Por vencer` en ámbar).
4. **Cronograma de Carga — Calendario Trimestral (Heatmap de 3 Meses):**
   - Vista interactiva de 3 meses continuos (mes anterior, actual y siguiente, o trimestre actual).
   - **Sistema de mapa de calor por nivel de exigencia de la sesión:**
     - ⚪ *Descanso / Regenerativo* (Sin carga programada).
     - 🟢 *Carga Ligera / Técnica* (Volumen suave, enfoque biomecánico).
     - 🟡 *Carga Media / Aeróbica* (Desarrollo de capacidad aeróbica).
     - 🔴 *Carga Alta / Exigente* (Alta intensidad, umbral anaeróbico o series de velocidad).
     - 🟣 *Test / Control de Tiempo* (Toma oficial de marca o evaluación).
   - Indicador sobre cada día que tenga clase o sesión programada, con clic interactivo para ver el resumen de la sesión de ese día.
5. **Gráficas de Rendimiento Deportivo:**
   - **Gráfica 1 (Evolución por Estilo de Natación):**
     - Selector con tabs para cada estilo (`Libre`, `Espalda`, `Pecho`, `Mariposa`, `Combinado`).
     - Curva temporal mostrando la reducción de tiempos en su distancia de referencia (ej. evolución histórica en los 100m Libre).
   - **Gráfica 2 (Fluctuación de Carga Mensual):**
     - Gráfico lineal / de área que proyecta el volumen semanal en metros nadados o puntaje de carga de entrenamiento a lo largo de las 4 semanas del mes, permitiendo ver picos de sobrecarga y semanas de descarga.

---

### Módulo 2: Perfil y Registro de Tiempos ("Mis Tiempos")

Espacio donde los atletas registran y gestionan de forma autónoma sus marcas oficiales o de control en piscina:

1. **Categorización Oficial de Pruebas:**
   - 🏊 **Estilo Libre:** `50m`, `100m`, `200m`, `400m`, `800m`, `1500m`.
   - 🌊 **Estilo Libre (Larga Duración / Fondo):** `2000m`, `3000m`, `5000m`.
   - 🏊‍♂️ **Estilo Espalda:** `50m`, `100m`, `200m`.
   - 🐸 **Estilo Pecho (Braza):** `50m`, `100m`, `200m`.
   - 🦋 **Estilo Mariposa:** `50m`, `100m`, `200m`.
   - 🔄 **Estilo Combinado (Medley):** `200m`, `400m`.
2. **Formulario de Registro Rápido:**
   - Selector en dos pasos: **Estilo** → **Distancia**.
   - Ingreso de tiempo con máscara estricta de cronómetro: `Minutos : Segundos . Centésimas` (ej. `01:04.35` para 100m Libre).
   - Tipo de piscina: `Piscina Corta (25m)`, `Piscina Larga (50m)` o `Aguas Abiertas`.
   - Fecha de la toma de tiempo y notas opcionales (ej. *"Con aletas"*, *"Paso de prueba test"*, *"Sede UTP"*).
3. **Historial de Marcas y Récords Personales (PR):**
   - Detección automática del mejor tiempo histórico (Personal Record).
   - Tarjetas resumen con la mejor marca del atleta en cada estilo y distancia.
   - Opción para publicar la marca al Leaderboard general de Faros.

---

### Módulo 3: Sistema de Clasificación (Leaderboard Dinámico)

Ranking interactivo y competitivo para los atletas del club:

1. **Podio Gráfico (Puestos 1°, 2° y 3°):**
   - Visualización de podio en alturas escalonadas:
     - 🥇 **1° Lugar (Oro):** Avatar / Foto, Nombre del atleta, Tiempo récord destacado, diferencia de tiempo con el segundo.
     - 🥈 **2° Lugar (Plata):** Avatar, Nombre, Tiempo.
     - 🥉 **3° Lugar (Bronce):** Avatar, Nombre, Tiempo.
2. **Filtro Dinámico por Estilo y Distancia:**
   - Barra de filtros con menú desplegable o chips:
     - Estilo (`Libre`, `Espalda`, `Pecho`, `Mariposa`, `Combinado`).
     - Distancia (`50m`, `100m`, `200m`, `400m`, etc.).
     - Tipo de alberca (`25m` o `50m`).
   - Al cambiar la selección, el podio y la lista se actualizan al instante sin recargar la página.
3. **Tabla General de Posiciones (4° puesto en adelante):**
   - Número de posición, foto/avatar, nombre del atleta, tiempo registrado, fecha de la marca.
   - **Resaltado especial:** Si el usuario autenticado está en la lista, su fila aparece destacada con un borde neón `#e6ff00` y un indicador flotante *"Tu posición: #7"*.

---

### Módulo 4: Biblioteca de Recursos (Libro de Ejercicios)

Repositorio centralizado de contenidos técnicos y pedagógicos:

1. **Estructura del Repositorio:**
   - Categorías de consulta rápida:
     - 🏊‍♂️ *Técnica de Estilos* (Fase acuática, agarre, tirón, empuje, rolido).
     - 🦵 *Drills y Patada* (Ejercicios con tabla, aletas, snorkel).
     - 🔄 *Salidas y Virajes* (Vuelta olímpica, viraje de espalda, salida desde el partidor).
     - 🏋️ *Preparación Física en Seco* (Fuerza funcional, movilidad articular, prevención de manguito rotador).
2. **Formatos Multimedia Compatibles:**
   - **Animaciones Nativas 3D Integradas:**
     - Embebe nuestro componente [`ModelViewer3D.tsx`](file:///Users/santiagoguerra/desktop/OwnProyects/FarosTrainingCenter/faros-app/src/components/shared/ModelViewer3D.tsx) con los avatares Faros hombre/mujer con sombrero, permitiendo al alumno rotar la cámara 360°, pausar el movimiento y analizar la trayectoria articular.
   - **Videos y Recursos Externos:**
     - Reproductor embebido optimizado para videos de YouTube o Vimeo mediante [`lib/video.ts`](file:///Users/santiagoguerra/desktop/OwnProyects/FarosTrainingCenter/faros-app/src/lib/video.ts).
     - Enlaces a infografías, manuales y guías técnicas en PDF.
3. **Buscador y Filtro por Categoría:**
   - Barra de búsqueda en tiempo real por palabra clave (ej. *"viraje"*, *"patada mariposa"*, *"respiración bilateral"*).

---

### Módulo 5: Módulo de Comunicación (Chat Dual)

Dos canales estrictamente separados bajo la infraestructura de Firestore:

1. **Modalidad 1: Chat Privado (1 a 1 Alumno ↔ Entrenador):**
   - Identificador de canal: `dm:{profesorId}:{alumnoId}` (según [`src/lib/mensajes.ts`](file:///Users/santiagoguerra/desktop/OwnProyects/FarosTrainingCenter/faros-app/src/lib/mensajes.ts)).
   - Canal bidireccional en tiempo real:
     - El alumno puede consultar dudas sobre la carga del entrenamiento, reportar molestias físicas o consultar ajustes técnicos.
     - El profesor asignado puede responder con notas, indicaciones y correcciones directas.
2. **Modalidad 2: Aula Virtual (Canal General de Anuncios):**
   - Identificador de canal: `grupo:aula-virtual` o `canal:anuncios-virtuales`.
   - **Restricción de Permisos Estricta:**
     - **Alumnos:** Modo **SOLO LECTURA**. Los alumnos pueden ver los mensajes, descargar adjuntos o enlaces compartidos, pero la caja de texto para escribir está oculta/bloqueada para su rol.
     - **Profesores y Administradores:** Permiso de escritura total para publicar comunicados oficiales, cambios de cronograma, avisos de competencias, tips técnicos semanales o enlaces a clases en vivo.
   - Reforzado tanto en la interfaz de usuario como en las reglas de seguridad de Firestore (`firestore.rules`).

---

## 3. Modelo de Datos en Firestore (`src/lib/types.ts`)

### 3.1. Pruebas y Tiempos de Natación (`tiempos_natacion/{tiempoId}`)

```ts
export type EstiloNatacion = 'libre' | 'libre_larga' | 'espalda' | 'pecho' | 'mariposa' | 'combinado';

export type DistanciaNatacion =
  | '50m' | '100m' | '200m' | '400m' | '800m' | '1500m'
  | '2000m' | '3000m' | '5000m';

export interface TiempoNatacion {
  id: string;
  usuarioId: string;
  usuarioNombre: string;
  usuarioFoto?: string | null;
  estilo: EstiloNatacion;
  distancia: DistanciaNatacion;
  tiempoMs: number;          // Tiempo total en milisegundos (permite ordenar con precisión)
  tiempoFormateado: string;  // "01:04.35" (MM:SS.cc)
  tipoPiscina: '25m' | '50m' | 'aguas_abiertas';
  esRecordPersonal: boolean;
  publicoEnLeaderboard: boolean;
  notas?: string;
  fecha: number;             // Timestamp epoch ms
  creadoEn: number;
}
```

### 3.2. Sesiones con Nivel de Carga y Metros (`rutinas_virtuales/{id}/sesiones/{sesionId}`)

```ts
export type NivelCargaSesion = 'descanso' | 'ligera' | 'media' | 'alta' | 'test';

export interface SesionVirtualDetallada extends SesionVirtual {
  fechaProgramada?: string;     // Formato 'YYYY-MM-DD' para pintar en el calendario de 3 meses
  nivelCarga: NivelCargaSesion; // Para el mapa de calor
  metrosTotales?: number;       // ej. 2500m
  estiloPrincipal?: EstiloNatacion;
  bloques?: {
    tipo: 'calentamiento' | 'principal' | 'secundario' | 'regenerativo';
    descripcion: string;
    metros?: number;
    ejercicios?: Array<{
      nombre: string;
      repeticiones: string;
      descanso: string;
      recursoId?: string; // ID en el libro de ejercicios
    }>;
  }[];
}
```

### 3.3. Libro de Ejercicios (`biblioteca_ejercicios/{ejercicioId}`)

```ts
export interface RecursoEjercicio {
  id: string;
  titulo: string;
  categoria: 'estilos' | 'drills' | 'virajes_salidas' | 'seco_fuerza' | 'movilidad';
  estiloAsociado?: EstiloNatacion | 'general';
  descripcion: string;
  puntosClave: string[];
  tipoMedia: 'modelo_3d' | 'video_externo' | 'imagen_infografia';
  modelo3dUrl?: string;     // ej. "/models/avatar_squat.glb"
  animacionNombre?: string;
  videoUrl?: string;        // ej. "https://youtube.com/..."
  miniaturaUrl?: string;
  creadoEn: number;
}
```

### 3.4. Control de Permisos del Aula Virtual (`mensajes/{canalId}`)

```ts
export interface CanalInfo {
  id: string;               // ej. 'grupo:aula-virtual'
  tipo: 'grupo' | 'dm' | 'anuncios';
  nombre: string;
  descripcion?: string;
  soloLecturaAlumnos: boolean; // true para Aula Virtual
  creadoPor: string;
}
```

---

## 4. Plan de Implementación por Fases (Roadmap de Desarrollo)

### Fase 1: Arquitectura de Tipos y Almacenamiento en Firestore
- [ ] Definir los tipos de datos en [`src/lib/types.ts`](file:///Users/santiagoguerra/desktop/OwnProyects/FarosTrainingCenter/faros-app/src/lib/types.ts) (`TiempoNatacion`, `EstiloNatacion`, `DistanciaNatacion`, `SesionVirtualDetallada`, `NivelCargaSesion`, `RecursoEjercicio`).
- [ ] Crear las funciones CRUD en [`src/lib/firestore.ts`](file:///Users/santiagoguerra/desktop/OwnProyects/FarosTrainingCenter/faros-app/src/lib/firestore.ts) para guardar y consultar tiempos de natación, calcular el Récord Personal (PR) y obtener el ranking filtrado.
- [ ] Actualizar [`firestore.rules`](file:///Users/santiagoguerra/desktop/OwnProyects/FarosTrainingCenter/faros-app/firestore.rules) para:
  - Permitir a los alumnos registrar y consultar sus tiempos de natación.
  - Asegurar que en el canal `grupo:aula-virtual`, los alumnos tengan permiso de lectura pero solo profesores/administradores puedan escribir mensajes.

### Fase 2: Módulo "Mis Tiempos" y Formulario de Registro
- [ ] Crear el componente `src/components/virtual/RegistroTiemposModal.tsx` con el selector de estilo, distancia estándar y máscara `MM:SS.cc`.
- [ ] Crear la vista `src/components/virtual/MisTiemposTab.tsx` que agrupa las mejores marcas por estilo en tarjetas deportivas y muestra el historial completo de marcas.

### Fase 3: Leaderboard (Sistema de Clasificación con Podio)
- [ ] Crear `src/components/virtual/LeaderboardPodio.tsx`: Podio escalonado gráfico (1° Oro, 2° Plata, 3° Bronce) con avatares e información de marcas.
- [ ] Crear la barra de filtros dinámicos (selector por estilo y distancia).
- [ ] Crear la tabla de posiciones complementaria (4° lugar en adelante) con resaltado del puesto del usuario en sesión.

### Fase 4: Dashboard Principal con Calendario Trimestral y Gráficas
- [ ] Crear `src/components/virtual/CalendarioCargaTrimestral.tsx`: Vista de 3 meses interactiva con mapa de calor por nivel de exigencia (`descanso`, `ligera`, `media`, `alta`, `test`) y sesiones programadas.
- [ ] Crear `src/components/virtual/GraficasRendimientoVirtual.tsx`:
  - Gráfico de evolución temporal por estilo de natación seleccionado.
  - Gráfico lineal de fluctuación de carga mensual (volumen semanal).
- [ ] Integrar el Plan de Clase del Día y las métricas de cumplimiento (`Entrenamientos: 20/30`, estado y fecha de vencimiento de suscripción).

### Fase 5: Biblioteca de Recursos (Libro de Ejercicios)
- [ ] Crear `src/components/virtual/LibroEjerciciosTab.tsx` con filtros por categoría técnica.
- [ ] Tarjetas con soporte multimedia dual:
  - Visor 3D nativo Faros ([`ModelViewer3D.tsx`](file:///Users/santiagoguerra/desktop/OwnProyects/FarosTrainingCenter/faros-app/src/components/shared/ModelViewer3D.tsx)).
  - Reproductor o enlace externo para videos técnicos complementarios.

### Fase 6: Módulo de Comunicación Dual (Chat Privado + Aula Virtual)
- [ ] Crear `src/components/virtual/ChatVirtualManager.tsx`:
  - Tab 1: **Chat Privado 1-a-1** con el entrenador asignado.
  - Tab 2: **Aula Virtual (Canal de Anuncios)** con banner informativo *"Canal oficial de anuncios de Faros"*, donde la barra de envío de mensajes se desactiva para alumnos y solo está disponible para profesores y administradores.

---

## 5. Criterios de Validación

1. **Dashboard:** Muestra de forma nítida la clase de hoy, la barra de cumplimiento (ej. 20/30), la fecha de vencimiento del plan, el calendario de calor de 3 meses y las dos gráficas de rendimiento.
2. **Marcas:** El usuario puede registrar un tiempo en cualquiera de las pruebas estándar (ej. 100m Libre, 200m Pecho) con formato `MM:SS.cc` y se clasifica de inmediato.
3. **Leaderboard:** Al cambiar el filtro a *100m Libre*, el podio se actualiza inmediatamente mostrando los 3 atletas más rápidos en esa prueba exacta.
4. **Biblioteca:** Permite explorar los ejercicios y visualizar tanto la animación 3D nativa como videos externos.
5. **Chat:** El alumno puede chatear en privado con su coach, y al entrar al Aula Virtual puede leer los anuncios oficiales sin poder escribir.
6. **Compilación y Tipado:** `npx tsc --noEmit` y `npm run build` limpios en todo el proyecto.
