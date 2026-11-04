'use client'

// ============================================================
// FAROS — Zona Virtual · Ranking
// Clasificación de los alumnos virtuales por prueba: el alumno elige un
// estilo y una distancia y el ranking se filtra a esa prueba. Solo
// cuentan las marcas que cada alumno decidió publicar, con su nombre
// abreviado. Podio gráfico + tu posición + tabla completa.
// ============================================================

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Card } from '@/components/ui'
import { useAuth } from '@/contexts/AuthContext'
import { VirtualPage } from '@/components/virtual/VirtualPage'
import { SelectorPrueba } from '@/components/virtual/SelectorPrueba'
import { BotonLink, EncabezadoPagina, EstadoVacio, Icono, Reveal, RELLENO } from '@/components/virtual/ui'
import { Podio } from '@/components/virtual/ranking/Podio'
import { TablaRanking } from '@/components/virtual/ranking/TablaRanking'
import { useTiempos, useTiemposPublicos } from '@/hooks/useVirtual'
import { getPrueba } from '@/lib/virtual/pruebas'
import { formatDelta, formatTiempo, rankingPrueba, type EntradaRanking } from '@/lib/virtual/tiempos'

/** Cuánto le falta a `tiempoCs` para el puesto anterior y para el primero ("0.28 s"). */
function distanciaA(pos: number, tiempoCs: number, ranking: EntradaRanking[]): string {
  if (pos === 1) return 'Vas de primero. ¡Defiende ese tiempo!'
  const alLider = formatDelta(tiempoCs - ranking[0].tiempoCs).replace('+', '')
  if (pos === 2) return `A ${alLider} del primero.`
  const alAnterior = formatDelta(tiempoCs - ranking[pos - 2].tiempoCs).replace('+', '')
  return `A ${alAnterior} del puesto ${pos - 1} y a ${alLider} del primero.`
}

export default function RankingPage() {
  return (
    <VirtualPage title="Ranking">
      <Ranking />
    </VirtualPage>
  )
}

function Ranking() {
  const { user } = useAuth()
  const [prueba, setPrueba] = useState('libre-50')
  const { tiempos, pruebaCargada, cargando, refrescando, error } = useTiemposPublicos(prueba)
  const { tiempos: mios } = useTiempos(user?.uid)

  // Mientras llega la prueba nueva se sigue mostrando la anterior, atenuada.
  const pruebaVista = pruebaCargada ?? prueba
  const info = getPrueba(pruebaVista)!
  const ranking = useMemo(() => rankingPrueba(tiempos, pruebaVista), [tiempos, pruebaVista])

  const yo = ranking.find((r) => r.alumnoId === user?.uid)
  const miMejor = mios.filter((t) => t.prueba === pruebaVista).sort((a, b) => a.tiempoCs - b.tiempoCs)[0]

  return (
    <div className="space-y-8">
      <Reveal>
        <EncabezadoPagina eyebrow="Clasificación" titulo="Ranking" />
      </Reveal>

      {/* Filtro: una sola fila, encima de todo lo que filtra */}
      <Reveal delay={0.05}>
        <Card>
          <SelectorPrueba valor={prueba} onChange={setPrueba} />
        </Card>
      </Reveal>

      {error ? (
        <Card><EstadoVacio icono="cloud_off" titulo="No pudimos cargar el ranking" texto={error} /></Card>
      ) : cargando ? (
        <Card padding="lg" className={RELLENO}>
          <div className="grid grid-cols-3 gap-6 items-end max-w-2xl mx-auto animate-pulse" aria-busy="true" aria-label="Cargando ranking">
            {[124, 168, 92].map((h, i) => <div key={i} className="rounded-t-2xl bg-white/5" style={{ height: h }} />)}
          </div>
        </Card>
      ) : (
        <div className={`space-y-6 transition-opacity duration-200 ${refrescando ? 'opacity-60' : ''}`}>
          <Reveal delay={0.1}>
            <Card padding="lg" className={RELLENO}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-8">
                <h3 className="font-display text-headline-md font-extrabold text-white uppercase tracking-tight">{info.nombre}</h3>
                <span className="text-[12px] text-[var(--color-on-surface-variant)]/70">
                  {ranking.length === 0 ? 'Sin marcas públicas' : `${ranking.length} ${ranking.length === 1 ? 'atleta' : 'atletas'} en el ranking`}
                </span>
              </div>

              {ranking.length === 0 ? (
                <EstadoVacio
                  icono="emoji_events"
                  titulo="Nadie ha publicado una marca aquí"
                  texto="Sé el primero: registra tu tiempo en esta prueba y publícalo para abrir el podio."
                  accion={<BotonLink href="/virtual/tiempos">Registrar mi marca</BotonLink>}
                />
              ) : (
                <Podio ranking={ranking} yoId={user?.uid} />
              )}
            </Card>
          </Reveal>

          {/* Tu posición */}
          <Reveal delay={0.12}>
            {yo ? (
              <div className="rounded-2xl border border-[rgba(230,255,0,0.3)] bg-[rgba(230,255,0,0.06)] p-5 flex items-center gap-4">
                <span className="font-display text-2xl font-black text-[var(--color-primary-fixed)] w-12 text-center shrink-0">#{yo.pos}</span>
                <div className="flex-1 min-w-0">
                  <p className="font-display font-black text-white uppercase tracking-tight">Tu posición en {info.nombre}</p>
                  <p className="text-[12px] text-[var(--color-on-surface-variant)]/70 mt-0.5">
                    {distanciaA(yo.pos, yo.tiempoCs, ranking)}
                  </p>
                </div>
                <span className="font-display text-xl font-black text-white shrink-0">{formatTiempo(yo.tiempoCs)}</span>
              </div>
            ) : (
              <Card>
                <p className="text-sm text-[var(--color-on-surface-variant)] flex items-start gap-3">
                  <Icono nombre={miMejor ? 'lock' : 'timer'} className="text-[20px] shrink-0 mt-0.5" />
                  <span>
                    {miMejor
                      ? <>Tienes una marca en {info.nombre} (<strong className="text-white">{formatTiempo(miMejor.tiempoCs)}</strong>) pero es privada. Publícala en <Link href="/virtual/tiempos" className="text-[var(--color-primary-fixed)] hover:underline">Mis tiempos</Link> para aparecer aquí.</>
                      : <>Aún no tienes marca en {info.nombre}. Regístrala en <Link href="/virtual/tiempos" className="text-[var(--color-primary-fixed)] hover:underline">Mis tiempos</Link> y publícala para entrar al ranking.</>}
                  </span>
                </p>
              </Card>
            )}
          </Reveal>

          {ranking.length > 0 && (
            <Reveal delay={0.15}>
              <TablaRanking ranking={ranking} yoId={user?.uid} prueba={info.nombre} />
            </Reveal>
          )}
        </div>
      )}
    </div>
  )
}
