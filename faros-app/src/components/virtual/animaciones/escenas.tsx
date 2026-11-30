'use client'

// ============================================================
// FAROS — Zona Virtual · escenas de las animaciones nativas
// Esquemas en SVG, calculados (no videos): cada escena recibe `t`, el
// avance dentro del ciclo (0 a 1), y dibuja ese instante. El reproductor
// (index.tsx) mueve `t` con requestAnimationFrame, así que se pueden
// pausar, arrastrar y ver en cámara lenta. Lienzo común: 640 × 360.
// Son diagramas didácticos, no representaciones anatómicas exactas.
// ============================================================

import type { ReactNode } from 'react'

type Pt = [number, number]

const SULFURO = '#e6ff00'
const AGUA = '#3987e5'
const CUERPO = 'rgba(255,255,255,0.16)'
const CUERPO_LINEA = 'rgba(255,255,255,0.38)'
const GUIA = 'rgba(255,255,255,0.2)'

export interface FaseAnimacion {
  /** Fin de la fase dentro del ciclo (0-1, acumulado). */
  hasta: number
  nombre: string
  texto: string
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const suave = (t: number) => t * t * (3 - 2 * t)

function bezier([p0, p1, p2, p3]: [Pt, Pt, Pt, Pt], t: number): Pt {
  const u = 1 - t
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]
}

function Lienzo({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 640 360" className="w-full h-auto block" role="img" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
      <rect width="640" height="360" fill="#0c0c0c" />
      {children}
    </svg>
  )
}

// ── Ciclo de brazada de crol (vista lateral; el nadador avanza hacia la derecha) ──

const LINEA_AGUA = 150
const HOMBRO: Pt = [388, 176]
const BRAZO = 80
const ANTEBRAZO = 84

// Una curva por fase: así cada fase se resalta y dura lo que debe (el recobro es rápido, el tirón no).
const TRAYECTORIA: { hasta: number; p: [Pt, Pt, Pt, Pt] }[] = [
  { hasta: 0.12, p: [[500, 148], [506, 165], [498, 186], [488, 200]] },   // entrada
  { hasta: 0.30, p: [[488, 200], [478, 222], [455, 240], [428, 242]] },   // agarre
  { hasta: 0.55, p: [[428, 242], [395, 246], [355, 244], [322, 232]] },   // tirón
  { hasta: 0.72, p: [[322, 232], [292, 222], [258, 200], [236, 168]] },   // empuje
  { hasta: 1.0,  p: [[236, 168], [250, 78], [470, 54], [500, 148]] },     // recobro (por el aire)
]

export const FASES_BRAZADA: FaseAnimacion[] = [
  { hasta: 0.12, nombre: 'Entrada', texto: 'La mano entra al agua frente al hombro, con los dedos primero y el codo alto.' },
  { hasta: 0.30, nombre: 'Agarre', texto: 'Estira el brazo hacia adelante y flexiona la muñeca y el codo para "agarrar" el agua con el antebrazo.' },
  { hasta: 0.55, nombre: 'Tirón', texto: 'Con el codo alto, lleva la mano bajo el cuerpo: aquí está la mayor parte de la propulsión.' },
  { hasta: 0.72, nombre: 'Empuje', texto: 'Termina el movimiento empujando el agua hacia atrás hasta extender el brazo junto al muslo.' },
  { hasta: 1.0,  nombre: 'Recobro', texto: 'Saca la mano por la cadera y llévala relajada al frente con el codo alto, para volver a entrar.' },
]

function posicionMano(t: number): { punto: Pt; indice: number } {
  let desde = 0
  for (let i = 0; i < TRAYECTORIA.length; i++) {
    const s = TRAYECTORIA[i]
    if (t <= s.hasta) return { punto: bezier(s.p, (t - desde) / (s.hasta - desde)), indice: i }
    desde = s.hasta
  }
  return { punto: TRAYECTORIA[0].p[0], indice: 0 }
}

/** Codo por cinemática inversa de dos huesos; se toma la solución más alta (codo alto, como en la técnica correcta). */
function codoPara(mano: Pt): { codo: Pt; mano: Pt } {
  const dx = mano[0] - HOMBRO[0]
  const dy = mano[1] - HOMBRO[1]
  const alcance = BRAZO + ANTEBRAZO - 0.5
  const d0 = Math.hypot(dx, dy)
  const k = d0 > alcance ? alcance / d0 : 1
  const d = d0 * k
  const cos = (BRAZO * BRAZO + d * d - ANTEBRAZO * ANTEBRAZO) / (2 * BRAZO * d)
  const delta = Math.acos(Math.max(-1, Math.min(1, cos)))
  const base = Math.atan2(dy, dx)
  const candidatos = [base - delta, base + delta].map((a): Pt => [HOMBRO[0] + BRAZO * Math.cos(a), HOMBRO[1] + BRAZO * Math.sin(a)])
  return { codo: candidatos[0][1] < candidatos[1][1] ? candidatos[0] : candidatos[1], mano: [HOMBRO[0] + dx * k, HOMBRO[1] + dy * k] }
}

const trazoCompleto = (idx?: number) =>
  TRAYECTORIA.map((s, i) => ({ s, i }))
    .filter(({ i }) => idx === undefined || i === idx)
    .map(({ s, i }) => `${idx === undefined && i > 0 ? '' : `M${s.p[0][0]} ${s.p[0][1]} `}C${s.p[1][0]} ${s.p[1][1]} ${s.p[2][0]} ${s.p[2][1]} ${s.p[3][0]} ${s.p[3][1]}`)
    .join(' ')

export function EscenaBrazadaCrol({ t }: { t: number }) {
  const { punto, indice } = posicionMano(t)
  const { codo, mano } = codoPara(punto)

  return (
    <Lienzo>
      {/* agua */}
      <rect x="0" y={LINEA_AGUA} width="640" height={360 - LINEA_AGUA} fill={AGUA} opacity="0.09" />
      <line x1="0" x2="640" y1={LINEA_AGUA} y2={LINEA_AGUA} stroke={AGUA} strokeOpacity="0.7" strokeWidth="1.5" />

      {/* cuerpo: piernas, tronco y cabeza (mira hacia abajo) */}
      <line x1="226" y1="182" x2="118" y2="196" stroke={CUERPO} strokeWidth="14" strokeLinecap="round" />
      <ellipse cx="318" cy="178" rx="104" ry="18" fill={CUERPO} stroke={CUERPO_LINEA} />
      <circle cx="444" cy="174" r="20" fill={CUERPO} stroke={CUERPO_LINEA} />

      {/* trayectoria de la mano, con la fase actual resaltada */}
      <path d={trazoCompleto()} fill="none" stroke={GUIA} strokeWidth="2" strokeLinecap="round" />
      <path d={trazoCompleto(indice)} fill="none" stroke={SULFURO} strokeWidth="3.5" strokeLinecap="round" />

      {/* brazo */}
      <polyline points={`${HOMBRO[0]},${HOMBRO[1]} ${codo[0]},${codo[1]} ${mano[0]},${mano[1]}`} fill="none" stroke={SULFURO} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
      <circle cx={HOMBRO[0]} cy={HOMBRO[1]} r="7" fill="#0c0c0c" stroke={SULFURO} strokeWidth="3" />
      <circle cx={mano[0]} cy={mano[1]} r="8" fill={SULFURO} stroke="#0c0c0c" strokeWidth="2" />

      <text x="20" y="34" fill="rgba(255,255,255,0.55)" fontSize="13">Vista lateral · el nadador avanza →</text>
    </Lienzo>
  )
}

// ── Patada de aleteo (vista lateral, brazos estirados al frente) ──

const CADERA: Pt = [360, 188]
const MUSLO = 92
const CANILLA = 88
const PIE = 24

export const FASES_PATADA: FaseAnimacion[] = [
  { hasta: 0.5, nombre: 'Una pierna baja, la otra sube', texto: 'El movimiento nace en la cadera, no en la rodilla: la pierna se mueve casi estirada y la canilla "late" detrás del muslo.' },
  { hasta: 1.0, nombre: 'Se invierten', texto: 'Las piernas alternan sin parar. Tobillos sueltos, pies apenas rozando la superficie y amplitud corta.' },
]

function pierna(fase: number): { rodilla: Pt; tobillo: Pt; punta: Pt } {
  const muslo = Math.PI + 0.14 * Math.sin(fase)
  const rodilla: Pt = [CADERA[0] + MUSLO * Math.cos(muslo), CADERA[1] + MUSLO * Math.sin(muslo)]
  // La canilla va con retraso respecto al muslo: eso es el "látigo" de la patada.
  const canilla = muslo + 0.38 * Math.sin(fase - 0.9)
  const tobillo: Pt = [rodilla[0] + CANILLA * Math.cos(canilla), rodilla[1] + CANILLA * Math.sin(canilla)]
  const punta: Pt = [tobillo[0] + PIE * Math.cos(canilla + 0.45), tobillo[1] + PIE * Math.sin(canilla + 0.45)]
  return { rodilla, tobillo, punta }
}

export function EscenaPatada({ t }: { t: number }) {
  const fase = t * Math.PI * 2
  const piernas = [pierna(fase + Math.PI), pierna(fase)] // la lejana va primero (queda detrás y más tenue)

  return (
    <Lienzo>
      <rect x="0" y={LINEA_AGUA} width="640" height={360 - LINEA_AGUA} fill={AGUA} opacity="0.09" />
      <line x1="0" x2="640" y1={LINEA_AGUA} y2={LINEA_AGUA} stroke={AGUA} strokeOpacity="0.7" strokeWidth="1.5" />

      {/* tronco, cabeza y brazos estirados al frente */}
      <ellipse cx="430" cy="180" rx="78" ry="17" fill={CUERPO} stroke={CUERPO_LINEA} />
      <circle cx="520" cy="176" r="19" fill={CUERPO} stroke={CUERPO_LINEA} />
      <line x1="470" y1="172" x2="604" y2="168" stroke={CUERPO} strokeWidth="11" strokeLinecap="round" />

      {piernas.map((p, i) => {
        const cercana = i === 1
        const color = cercana ? SULFURO : 'rgba(230,255,0,0.4)'
        return (
          <g key={i}>
            <polyline
              points={`${CADERA[0]},${CADERA[1]} ${p.rodilla[0]},${p.rodilla[1]} ${p.tobillo[0]},${p.tobillo[1]} ${p.punta[0]},${p.punta[1]}`}
              fill="none" stroke={color} strokeWidth={cercana ? 10 : 8} strokeLinecap="round" strokeLinejoin="round"
            />
            {/* salpicadura cuando el pie rompe la superficie */}
            {p.tobillo[1] < LINEA_AGUA + 2 && (
              <g stroke="rgba(255,255,255,0.7)" strokeWidth="2" strokeLinecap="round">
                <line x1={p.punta[0] - 6} y1={LINEA_AGUA - 4} x2={p.punta[0] - 12} y2={LINEA_AGUA - 14} />
                <line x1={p.punta[0] + 2} y1={LINEA_AGUA - 4} x2={p.punta[0] + 2} y2={LINEA_AGUA - 16} />
                <line x1={p.punta[0] + 10} y1={LINEA_AGUA - 4} x2={p.punta[0] + 17} y2={LINEA_AGUA - 13} />
              </g>
            )}
          </g>
        )
      })}
      <circle cx={CADERA[0]} cy={CADERA[1]} r="7" fill="#0c0c0c" stroke={SULFURO} strokeWidth="3" />
      <text x="20" y="34" fill="rgba(255,255,255,0.55)" fontSize="13">Vista lateral · patada con brazos al frente</text>
    </Lienzo>
  )
}

// ── Respiración bilateral cada 3 brazadas (vista desde arriba; avanza hacia arriba) ──

const BRAZADAS = 6
const RESPIRA: Record<number, 1 | -1> = { 0: 1, 3: -1 }   // brazada 1 → derecha · brazada 4 → izquierda

export const FASES_RESPIRACION: FaseAnimacion[] = Array.from({ length: BRAZADAS }, (_, i) => ({
  hasta: (i + 1) / BRAZADAS,
  nombre: `Brazada ${i + 1} · brazo ${i % 2 === 0 ? 'derecho' : 'izquierdo'}`,
  texto: RESPIRA[i] === 1
    ? 'Respira hacia la derecha: gira la cabeza con el hombro, sin levantarla, e inhala rápido.'
    : RESPIRA[i] === -1
      ? 'Respira hacia la izquierda: al alternar de lado cada tres brazadas se equilibra la técnica.'
      : 'Cabeza abajo, mirada al fondo, y exhala por la nariz y la boca de forma continua.',
}))

export function EscenaRespiracion({ t }: { t: number }) {
  const ventana = Math.min(BRAZADAS - 1, Math.floor(t * BRAZADAS))
  const u = t * BRAZADAS - ventana                 // avance dentro de la brazada actual (0-1)
  const lado = RESPIRA[ventana]
  // La cabeza gira hacia el lado de la respiración y vuelve en la misma brazada.
  const giro = lado ? lado * 62 * Math.sin(Math.PI * u) : 0
  const derechoTira = ventana % 2 === 0

  // El brazo que tira va del frente (y=104) al muslo (y=262); el otro hace el recobro de vuelta.
  const manoY = (tira: boolean) => (tira ? lerp(104, 262, suave(u)) : lerp(262, 104, suave(u)))
  const cx = 320

  return (
    <Lienzo>
      {/* línea de tiempo: 6 brazadas */}
      <g>
        {Array.from({ length: BRAZADAS }, (_, i) => {
          const x = 66 + i * 86
          const activa = i === ventana
          return (
            <g key={i}>
              <rect x={x} y="40" width="76" height="44" rx="10" fill={activa ? 'rgba(230,255,0,0.14)' : 'rgba(255,255,255,0.05)'} stroke={activa ? SULFURO : 'rgba(255,255,255,0.14)'} strokeWidth={activa ? 2 : 1} />
              <text x={x + 38} y="60" textAnchor="middle" fill={activa ? '#fff' : 'rgba(255,255,255,0.6)'} fontSize="15" fontWeight="700">{i + 1}</text>
              <text x={x + 38} y="77" textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize="11">{i % 2 === 0 ? 'Der.' : 'Izq.'}</text>
              {RESPIRA[i] && (
                <g>
                  <circle cx={x + 38} cy="104" r="11" fill={activa ? SULFURO : 'rgba(255,255,255,0.1)'} />
                  <text x={x + 38} y="108" textAnchor="middle" fill={activa ? '#000' : 'rgba(255,255,255,0.7)'} fontSize="12" fontWeight="800">{RESPIRA[i] === 1 ? '→' : '←'}</text>
                </g>
              )}
            </g>
          )
        })}
        <text x="66" y="128" fill="rgba(255,255,255,0.45)" fontSize="11">● marca la brazada en que se respira, alternando de lado</text>
      </g>

      {/* nadador visto desde arriba */}
      <g transform="translate(0, 40)">
        <ellipse cx={cx} cy="236" rx="30" ry="76" fill={CUERPO} stroke={CUERPO_LINEA} />
        <line x1={cx - 52} y1="196" x2={cx + 52} y2="196" stroke={CUERPO_LINEA} strokeWidth="2" />
        {/* brazos: el que tira baja hacia el muslo mientras el otro vuelve adelante */}
        <line x1={cx + 52} y1="196" x2={cx + 64} y2={manoY(derechoTira)} stroke={derechoTira ? SULFURO : 'rgba(230,255,0,0.4)'} strokeWidth="9" strokeLinecap="round" />
        <line x1={cx - 52} y1="196" x2={cx - 64} y2={manoY(!derechoTira)} stroke={!derechoTira ? SULFURO : 'rgba(230,255,0,0.4)'} strokeWidth="9" strokeLinecap="round" />
        {/* cabeza con la nariz marcada; gira para respirar */}
        <g transform={`rotate(${giro} ${cx} 162)`}>
          <circle cx={cx} cy="162" r="22" fill={CUERPO} stroke={CUERPO_LINEA} />
          <polygon points={`${cx - 6},142 ${cx + 6},142 ${cx},128`} fill={lado && Math.abs(giro) > 12 ? SULFURO : 'rgba(255,255,255,0.5)'} />
        </g>
      </g>
      <text x="20" y="344" fill="rgba(255,255,255,0.55)" fontSize="13">Vista desde arriba · el nadador avanza ↑</text>
    </Lienzo>
  )
}
