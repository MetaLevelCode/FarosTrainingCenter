'use client'

// ============================================================
// FAROS — Zona Virtual · Mis tiempos
// El alumno registra de forma autónoma sus marcas personales en las
// pruebas estándar (libre, libre larga duración, espalda, pecho,
// mariposa y combinado) y decide cuáles publica en el ranking.
// ============================================================

import { useMemo, useState } from 'react'
import { Card } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { VirtualPage } from '@/components/virtual/VirtualPage'
import { EncabezadoPagina, EstadoVacio, Reveal, RELLENO } from '@/components/virtual/ui'
import { FormularioTiempo, type DatosMarca } from '@/components/virtual/tiempos/FormularioTiempo'
import { HistorialPrueba, MarcasPorEstilo } from '@/components/virtual/tiempos/MarcasPorEstilo'
import { useTiempos } from '@/hooks/useVirtual'
import { hoyIso } from '@/lib/virtual/fechas'
import { abreviarNombre, mejoresMarcas } from '@/lib/virtual/tiempos'

export default function TiemposPage() {
  return (
    <VirtualPage title="Mis tiempos">
      <Tiempos />
    </VirtualPage>
  )
}

function Tiempos() {
  const { user } = useAuth()
  const { tiempos, cargando, error, agregar, cambiarPublico, eliminar } = useTiempos(user?.uid)
  const [prueba, setPrueba] = useState('libre-50')
  const hoy = hoyIso()

  const mejores = useMemo(() => mejoresMarcas(tiempos), [tiempos])
  const publicadas = tiempos.filter((t) => t.publico).length
  const pruebasConMarca = mejores.size

  async function guardar(datos: DatosMarca) {
    if (!user) return
    // Las reglas exigen el nombre guardado en accesoVirtual; abreviarNombre solo sirve en modo demo.
    const nombreAlumno = user.accesoVirtual?.nombre ?? abreviarNombre(user.nombres, user.apellidos)
    await agregar({ alumnoId: user.uid, nombreAlumno, ...datos })
  }

  return (
    <div className="space-y-8">
      <Reveal>
        <EncabezadoPagina eyebrow="Marcas personales" titulo="Mis tiempos" />
        {!cargando && !error && (
          <p className="text-[13px] text-[var(--color-on-surface-variant)]/70 mt-4">
            {tiempos.length === 0
              ? 'Aún no registras marcas.'
              : `${tiempos.length} ${tiempos.length === 1 ? 'marca' : 'marcas'} en ${pruebasConMarca} ${pruebasConMarca === 1 ? 'prueba' : 'pruebas'} · ${publicadas} en el ranking`}
          </p>
        )}
      </Reveal>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Reveal delay={0.05} className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-28">
          <Card padding="lg" className={RELLENO}>
            <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight mb-5">Registrar marca</h3>
            <FormularioTiempo
              prueba={prueba}
              onPrueba={setPrueba}
              mejor={mejores.get(prueba)}
              hoy={hoy}
              onGuardar={guardar}
            />
          </Card>
        </Reveal>

        <div className="lg:col-span-7 xl:col-span-8 space-y-6">
          {error ? (
            <Card><EstadoVacio icono="cloud_off" titulo="No pudimos cargar tus tiempos" texto={error} /></Card>
          ) : cargando ? (
            <Card padding="lg" className={RELLENO}>
              <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Cargando tus marcas">
                {[0, 1, 2].map((i) => <div key={i} className="h-24 rounded-xl bg-white/5" />)}
              </div>
            </Card>
          ) : (
            <>
              <Reveal delay={0.1}>
                <Card padding="lg" className={RELLENO}>
                  <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight mb-1">Mejores marcas</h3>
                  <p className="text-[12px] text-[var(--color-on-surface-variant)]/70 mb-6">
                    Toca una prueba para ver su historial y registrar una nueva marca en ella.
                  </p>
                  <MarcasPorEstilo tiempos={tiempos} seleccionada={prueba} onSeleccionar={setPrueba} />
                </Card>
              </Reveal>
              <Reveal delay={0.15}>
                <HistorialPrueba prueba={prueba} tiempos={tiempos} onCambiarPublico={cambiarPublico} onEliminar={eliminar} />
              </Reveal>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
