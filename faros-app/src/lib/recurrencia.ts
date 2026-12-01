// ============================================================
// FAROS — Recurrencia semanal (clases personalizadas)
// Generaliza la lógica de "próxima ocurrencia" que ya usa
// scripts/api/seed-clases/route.ts para las clases personalizadas:
// dado un día de la semana + franja horaria fijos, genera TODAS las
// ocurrencias semanales entre `desde` y `hastaTs` (exclusivo).
// ============================================================

function parseHora(hhmm: string): { h: number; m: number } {
  const [h, m] = hhmm.split(':').map(Number)
  return { h, m }
}

// Duración fija de una clase personalizada — el profesor declara una
// franja de disponibilidad (puede ser de varias horas), pero cada clase
// dura esto. El alumno elige un horario de inicio dentro de la franja,
// no la franja completa (ver slotsDisponibles).
export const DURACION_PERSONALIZADA_MIN = 60

// Colombia opera con zona horaria UTC-5 fija (sin horario de verano).
export const COLOMBIA_OFFSET_HOURS = -5
export const COLOMBIA_OFFSET_MS = COLOMBIA_OFFSET_HOURS * 60 * 60 * 1000

/** Convierte una fecha o timestamp a componentes locales de Colombia. */
export function toColombiaDate(dateOrTs: Date | number): Date {
  const utc = typeof dateOrTs === 'number' ? dateOrTs : dateOrTs.getTime()
  return new Date(utc + COLOMBIA_OFFSET_MS)
}

/** Construye un timestamp UTC a partir de componentes de fecha/hora en Colombia. */
export function fromColombiaComponents(
  year: number, month: number, day: number, hours: number, minutes: number = 0,
): number {
  return Date.UTC(year, month, day, hours - COLOMBIA_OFFSET_HOURS, minutes, 0, 0)
}

/** Extrae la hora local de Colombia en formato HH:mm a partir de un timestamp. */
export function horaColombia(ts: number): string {
  const d = toColombiaDate(ts)
  const hh = String(d.getUTCHours()).padStart(2, '0')
  const mm = String(d.getUTCMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

/** Fecha calendario (yyyy-MM-dd) del día colombiano al que pertenece `ts`. */
export function fechaIsoColombia(ts: number): string {
  const d = toColombiaDate(ts)
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(d.getUTCDate()).padStart(2, '0')
  return `${d.getUTCFullYear()}-${mm}-${dd}`
}

/** Timestamp UTC del inicio (00:00 Colombia) del día al que pertenece `ts`. */
export function inicioDiaColombia(ts: number): number {
  const d = toColombiaDate(ts)
  return fromColombiaComponents(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0)
}

/** Timestamp UTC del final (23:59:59.999 Colombia) del día especificado en formato yyyy-MM-dd. */
export function isoAFechaVencimientoColombia(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number)
  return fromColombiaComponents(y, m - 1, d, 23, 59) + 59_999
}

/** Timestamp UTC del final (23:59:59.999 Colombia) del último día del mes del timestamp dado (por defecto hoy). */
export function finDeMesColombia(ts: number = Date.now()): number {
  const d = toColombiaDate(ts)
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth()
  const ultimoDia = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return fromColombiaComponents(y, m, ultimoDia, 23, 59) + 59_999
}

/** Días restantes hasta el final del mes en Colombia (ej: del día 14 al 31 son 17 días). Mínimo 1. */
export function diasHastaFinDeMesColombia(ts: number = Date.now()): number {
  const d = toColombiaDate(ts)
  const diaHoy = d.getUTCDate()
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth()
  const ultimoDia = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return Math.max(1, ultimoDia - diaHoy)
}

/** Extrae el día de la semana (0=Dom...6=Sáb) en Colombia a partir de un timestamp. */
export function dowColombia(ts: number): number {
  return toColombiaDate(ts).getUTCDay()
}

export function sumarMinutos(hhmm: string, minutos: number): string {
  const { h, m } = parseHora(hhmm)
  const total = h * 60 + m + minutos
  const hh = Math.floor(total / 60)
  const mm = total % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

/** Horarios de inicio posibles (cada uno de `duracionMin`) dentro de una franja. */
export function slotsDisponibles(
  horaInicio: string, horaFin: string, duracionMin: number = DURACION_PERSONALIZADA_MIN,
): string[] {
  const slots: string[] = []
  let cursor = horaInicio
  while (sumarMinutos(cursor, duracionMin) <= horaFin) {
    slots.push(cursor)
    cursor = sumarMinutos(cursor, duracionMin)
  }
  return slots
}

/** Próxima fecha (Date) para un dow+hora en Colombia, N semanas adelante de `desde`. */
function proximaFecha(dow: number, horaStr: string, semanaOffset: number, desde: Date): Date {
  const { h, m } = parseHora(horaStr)
  const colDesde = toColombiaDate(desde)
  const colYear = colDesde.getUTCFullYear()
  const colMonth = colDesde.getUTCMonth()
  const colDay = colDesde.getUTCDate()
  const colDow = colDesde.getUTCDay()
  const colHours = colDesde.getUTCHours()
  const colMinutes = colDesde.getUTCMinutes()

  let diff = (dow - colDow + 7) % 7
  const yaPaso = colHours > h || (colHours === h && colMinutes >= m)
  if (diff === 0 && yaPaso) diff = 7

  const targetDay = colDay + diff + semanaOffset * 7
  const targetTs = fromColombiaComponents(colYear, colMonth, targetDay, h, m)
  return new Date(targetTs)
}

/**
 * Compatibilidad hacia atrás: antes de que SolicitudPersonalizada guardara
 * un array `franjas`, cada solicitud tenía un único `dow/horaInicio/horaFin`
 * suelto. Cualquier código que lea `franjas` de un doc de Firestore debe
 * pasar por acá — solicitudes viejas (pendientes/aceptadas antes del cambio)
 * siguen vivas en la base y no se migran retroactivamente.
 */
export function normalizarFranjas(sol: {
  franjas?: Array<{ dow: number; horaInicio: string; horaFin: string }>
  dow?: number; horaInicio?: string; horaFin?: string
}): Array<{ dow: number; horaInicio: string; horaFin: string }> {
  if (sol.franjas) return sol.franjas
  if (sol.dow != null && sol.horaInicio && sol.horaFin) {
    return [{ dow: sol.dow, horaInicio: sol.horaInicio, horaFin: sol.horaFin }]
  }
  return []
}

/** ¿La franja pedida (dow+horaInicio+horaFin) cabe dentro de alguna franja declarada? */
export function franjaContenida(
  dow: number, horaInicio: string, horaFin: string,
  franjas: Array<{ dow: number; horaInicio: string; horaFin: string }>,
): boolean {
  return franjas.some((f) =>
    f.dow === dow && f.horaInicio <= horaInicio && f.horaFin >= horaFin)
}

/** ¿Los rangos horarios [aInicio,aFin) y [bInicio,bFin) (strings 'HH:mm') se solapan? */
export function haySolape(aInicio: string, aFin: string, bInicio: string, bFin: string): boolean {
  return aInicio < bFin && bInicio < aFin
}

/**
 * ¿Es esta Clase una sesión personalizada que ya tiene el alumno?
 *
 * Al renovar, sus clases del periodo anterior siguen en el calendario del
 * profesor (hasta que vence el plan) y ocupan justo el horario que el alumno
 * quiere conservar. Esas clases NO deben contarse como "ocupado por otro" ni
 * bloquear su propia renovación; solo cuentan las de otros alumnos o las
 * grupales.
 */
export function esClasePersonalDelAlumno(
  clase: { catalogo_codigo?: string; estudiantes_inscritos?: string[] },
  alumnoId: string,
): boolean {
  return clase.catalogo_codigo === 'personalizada'
    && (clase.estudiantes_inscritos ?? []).includes(alumnoId)
}

export interface Ocurrencia {
  inicio: number
  fin: number
}

// Tope duro (~1 año a 1x/semana) — guarda barata contra datos corruptos
// (ej. una fechaVencimiento mal seteada generando cientos de clases).
const MAX_OCURRENCIAS = 60

/**
 * Todas las ocurrencias semanales de un dow+franja horaria entre `desde`
 * (inclusive) y `hastaTs` (exclusivo) calculadas en hora local de Colombia.
 */
export function ocurrenciasSemanales(
  dow: number,
  horaInicioStr: string,
  horaFinStr: string,
  desde: Date,
  hastaTs: number,
): Ocurrencia[] {
  const { h: hFin, m: mFin } = parseHora(horaFinStr)
  const ocurrencias: Ocurrencia[] = []
  for (let semana = 0; ocurrencias.length < MAX_OCURRENCIAS; semana++) {
    const inicioDate = proximaFecha(dow, horaInicioStr, semana, desde)
    const inicio = inicioDate.getTime()
    if (inicio >= hastaTs) break

    const colInicio = toColombiaDate(inicio)
    const fin = fromColombiaComponents(
      colInicio.getUTCFullYear(),
      colInicio.getUTCMonth(),
      colInicio.getUTCDate(),
      hFin,
      mFin,
    )
    ocurrencias.push({ inicio, fin })
  }
  return ocurrencias
}
