'use client'

// ============================================================
// FAROS — Zona Virtual · editor del entrenamiento de un día (staff)
// Lo que el profesor define para UN día de UN alumno: tipo, título,
// series, nivel de carga (alimenta el mapa de calor y la gráfica del
// alumno), duración, distancia, lugar y enlace. Puede repetir el mismo
// plan en las semanas siguientes. Guardar sobre un día existente cambia
// solo el contenido: lo que el alumno ya marcó como realizado se conserva.
// ============================================================

import { useState, type FormEvent } from 'react'
import { Button, Input } from '@/components/ui'
import { CampoTexto, Chip, Icono, Interruptor } from '../ui'
import { NIVELES_CARGA, TIPOS_DIA } from '@/lib/virtual/carga'
import { esUrlValida } from '@/lib/virtual/enlaces'
import { etiquetaDia } from '@/lib/virtual/fechas'
import type {
  AlumnoVirtual, EntrenamientoEditable, EntrenamientoVirtual, NivelCarga, TipoDia,
} from '@/lib/virtual/tipos'

const plural = (dia: string) => (/s$/i.test(dia) ? dia : `${dia}s`)

/** Número entero opcional: vacío → null; inválido → undefined. */
function entero(texto: string, min: number, max: number): number | null | undefined {
  if (texto.trim() === '') return null
  const n = Number(texto)
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined
}

export function EditorEntrenamiento({ alumno, fecha, existente, onGuardar, onEliminar }: {
  alumno: AlumnoVirtual
  fecha: string
  existente: EntrenamientoVirtual | null
  onGuardar: (datos: EntrenamientoEditable, semanasMas: number) => Promise<void>
  onEliminar: () => Promise<void>
}) {
  const [tipo, setTipo] = useState<TipoDia>(existente?.tipo ?? 'entrenamiento')
  const [titulo, setTitulo] = useState(existente?.titulo ?? '')
  const [descripcion, setDescripcion] = useState(existente?.descripcion ?? '')
  const [carga, setCarga] = useState<NivelCarga>(existente?.carga ?? 3)
  const [duracion, setDuracion] = useState(existente?.duracionMin != null ? String(existente.duracionMin) : '')
  const [distancia, setDistancia] = useState(existente?.distanciaM != null ? String(existente.distanciaM) : '')
  const [lugar, setLugar] = useState(existente?.lugar ?? '')
  const [enlace, setEnlace] = useState(existente?.enlace ?? '')
  const [repetir, setRepetir] = useState(false)
  const [semanas, setSemanas] = useState('4')
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)

  const descanso = tipo === 'descanso'
  const diaSemana = etiquetaDia(fecha).split(' ')[0]

  function elegirTipo(nuevo: TipoDia) {
    setTipo(nuevo)
    if (nuevo === 'descanso') setCarga(0)
    else if (carga === 0) setCarga(3)
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!titulo.trim()) return setError('Ponle un título al día (por ejemplo, "Series de velocidad").')
    if (titulo.trim().length > 120) return setError('El título no puede pasar de 120 caracteres.')
    if (descripcion.length > 4000) return setError('Las series no pueden pasar de 4000 caracteres.')
    const dur = entero(duracion, 1, 600)
    if (dur === undefined) return setError('La duración debe ser un número entero de minutos, entre 1 y 600.')
    const dist = entero(distancia, 0, 100000)
    if (dist === undefined) return setError('La distancia debe ser un número entero de metros.')
    if (enlace.trim() && !esUrlValida(enlace)) return setError('El enlace debe empezar por https:// (o http://).')
    const mas = repetir ? Number(semanas) : 0
    if (repetir && (!Number.isInteger(mas) || mas < 1 || mas > 12)) return setError('Repetir: entre 1 y 12 semanas más.')

    setError(null)
    setGuardando(true)
    try {
      await onGuardar({
        alumnoId: alumno.uid,
        profesorId: alumno.profesorId,
        fecha,
        tipo,
        titulo: titulo.trim(),
        descripcion: descripcion.trim(),
        carga: descanso ? 0 : carga,
        duracionMin: dur,
        distanciaM: dist,
        lugar: lugar.trim() || null,
        enlace: enlace.trim() || null,
      }, mas)
    } catch (err) {
      console.error(err)
      setError('No se pudo guardar. Revisa tu conexión e intenta de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  async function borrar() {
    setGuardando(true)
    setError(null)
    try { await onEliminar() } catch (err) {
      console.error(err)
      setError('No se pudo borrar el plan de este día.')
      setGuardando(false)
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-5" noValidate>
      <div>
        <p className="label-caps text-[var(--color-primary-fixed)] tracking-[0.2em] mb-1">{alumno.nombre}</p>
        <h3 className="font-display text-2xl font-black text-white uppercase tracking-tight capitalize">{etiquetaDia(fecha)}</h3>
        {existente?.completado && (
          <p className="text-[12px] text-[var(--color-success-emerald)] mt-1 flex items-center gap-1.5">
            <Icono nombre="check_circle" className="text-[16px]" />El alumno ya lo marcó como realizado
          </p>
        )}
      </div>

      <div role="group" aria-label="Tipo de día">
        <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/60 mb-2">Tipo</p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(TIPOS_DIA) as TipoDia[]).map((t) => (
            <Chip key={t} activo={tipo === t} onClick={() => elegirTipo(t)}>{TIPOS_DIA[t].label}</Chip>
          ))}
        </div>
      </div>

      <Input label="Título" value={titulo} maxLength={120} onChange={(e) => setTitulo(e.target.value)} placeholder={descanso ? 'Descanso activo' : 'Series de velocidad'} />

      {!descanso && (
        <div role="group" aria-label="Nivel de carga">
          <p className="label-caps text-[10px] text-[var(--color-on-surface-variant)]/60 mb-2">Carga (alimenta el mapa de calor del alumno)</p>
          <div className="grid grid-cols-5 gap-2">
            {NIVELES_CARGA.slice(1).map((n) => (
              <button
                key={n.nivel}
                type="button"
                onClick={() => setCarga(n.nivel)}
                aria-pressed={carga === n.nivel}
                aria-label={`Carga ${n.nivel}: ${n.nombre}. ${n.descripcion}`}
                className={`rounded-xl border px-1 py-2.5 flex flex-col items-center gap-1.5 select-none active:scale-[0.96] [@media(pointer:coarse)]:min-h-[56px] transition-[transform,border-color,background-color] duration-150 ${
                  carga === n.nivel ? 'border-white bg-white/10' : 'border-white/10 bg-white/[0.03] hover:border-white/30'
                }`}
              >
                <span className="h-5 w-full max-w-[34px] rounded-md" style={{ background: n.fondo }} aria-hidden="true" />
                <span className="text-[11px] font-bold text-white">{n.nivel}</span>
                <span className="text-[9px] text-[var(--color-on-surface-variant)] leading-none truncate max-w-full">{n.nombre}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <CampoTexto
        label="Series"
        value={descripcion}
        rows={6}
        maxLength={4000}
        onChange={setDescripcion}
        placeholder={'Calentamiento: 400 m libre suave\nSerie principal: 8x100 libre a 1:35\nVuelta a la calma: 200 m espalda'}
        ayuda="Una por línea. Con «Título: detalle» el alumno la ve ordenada."
      />

      <div className="grid grid-cols-2 gap-4">
        <Input label="Duración (min)" type="number" inputMode="numeric" min={1} max={600} value={duracion} onChange={(e) => setDuracion(e.target.value)} placeholder="60" />
        <Input label="Distancia (m)" type="number" inputMode="numeric" min={0} max={100000} value={distancia} onChange={(e) => setDistancia(e.target.value)} placeholder="2400" />
      </div>

      <Input label="Lugar" value={lugar} maxLength={160} onChange={(e) => setLugar(e.target.value)} placeholder="Tu piscina habitual · En vivo, Google Meet" />
      <Input label="Enlace (sala en vivo o video)" type="url" value={enlace} onChange={(e) => setEnlace(e.target.value)} placeholder="https://meet.google.com/…" />

      <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 space-y-3">
        <Interruptor
          activo={repetir}
          onChange={setRepetir}
          etiqueta={`Repetir en los próximos ${plural(diaSemana)}`}
          ayuda="Copia este mismo plan a las semanas siguientes. Lo que el alumno ya marcó como realizado se conserva."
        />
        {repetir && (
          <Input label="Semanas más (1 a 12)" type="number" inputMode="numeric" min={1} max={12} value={semanas} onChange={(e) => setSemanas(e.target.value)} />
        )}
      </div>

      {error && (
        <p className="text-[13px] text-[var(--color-danger-crimson)] flex items-start gap-2" role="alert">
          <Icono nombre="error" className="text-[18px] shrink-0" />{error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={guardando}>{existente ? 'Guardar cambios' : 'Asignar entrenamiento'}</Button>
        {existente && (confirmando ? (
          <span className="flex items-center gap-2">
            <Button type="button" variant="danger" size="sm" loading={guardando} onClick={borrar}>Sí, borrar</Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmando(false)}>No</Button>
          </span>
        ) : (
          <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmando(true)}>
            <Icono nombre="delete" className="text-[18px]" />Borrar día
          </Button>
        ))}
      </div>
    </form>
  )
}
