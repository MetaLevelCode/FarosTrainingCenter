'use client'

// ============================================================
// FAROS — Zona Virtual · Mensajes del staff
// El profesor ve el Aula Virtual (donde SÍ puede escribir: es el canal
// de anuncios para todos) y un chat privado con cada alumno virtual
// que tiene asignado. El admin ve el Aula Virtual: puede publicar avisos
// pero no participa en los chats privados 1 a 1.
// ============================================================

import { useEffect, useMemo, useState } from 'react'
import { useRoleGuard } from '@/hooks/useRoleGuard'
import { GuardedShell } from '@/components/layout/AppShell'
import { ChatShell, type CanalItem } from '@/components/shared/ChatShell'
import { BarraStaff } from '@/components/virtual/staff/BarraStaff'
import { EncabezadoPagina, Reveal } from '@/components/virtual/ui'
import { getAlumnosVirtuales } from '@/lib/virtual/datos'
import { canalPrivado, enviarMensaje } from '@/lib/mensajes'
import { CANAL_AULA_VIRTUAL, type AlumnoVirtual } from '@/lib/virtual/tipos'

const STAFF = ['profesor', 'admin'] as const

export default function MensajesStaffPage() {
  const { authorized, loading, user } = useRoleGuard([...STAFF])
  const [alumnos, setAlumnos] = useState<AlumnoVirtual[]>([])
  const [cargando, setCargando] = useState(true)
  const esProfesor = user?.rol === 'profesor'

  useEffect(() => {
    if (!user) return
    if (!esProfesor) { setCargando(false); return }
    getAlumnosVirtuales(user.uid)
      .then(setAlumnos)
      .catch(console.error)
      .finally(() => setCargando(false))
  }, [user, esProfesor])

  const canales: CanalItem[] = useMemo(() => {
    const lista: CanalItem[] = [{
      id: CANAL_AULA_VIRTUAL,
      titulo: 'Aula Virtual',
      subtitulo: 'Anuncios para todos los usuarios',
      icon: 'campaign',
      vacio: 'Aún no hay anuncios. Escribe el primero: lo verán todos los usuarios.',
      placeholder: 'Publica un aviso para todos…',
    }]
    if (user && esProfesor) {
      for (const a of alumnos) {
        lista.push({
          id: canalPrivado(user.uid, a.uid),
          titulo: a.nombre,
          subtitulo: 'Chat privado',
          icon: 'person',
          vacio: `Empieza la conversación con ${a.nombre}.`,
          placeholder: `Escríbele a ${a.nombre.split(' ')[0]}…`,
        })
      }
    }
    return lista
  }, [alumnos, user, esProfesor])

  async function enviar(canalId: string, texto: string) {
    if (!user) return
    await enviarMensaje(canalId, user.uid, user.nombres.split(' ')[0], esProfesor ? 'entrenador' : 'admin', texto, user.foto_perfil)
  }

  return (
    <GuardedShell authorized={authorized} loading={loading} title="Zona Virtual" hideFab>
      <div className="space-y-6">
        <Reveal>
          <EncabezadoPagina eyebrow="Zona Virtual" titulo="Mensajes" />
        </Reveal>
        <Reveal delay={0.05}><BarraStaff /></Reveal>
        <Reveal delay={0.1}>
          <ChatShell
            canales={canales}
            yoId={user?.uid ?? ''}
            cargando={cargando}
            onEnviar={enviar}
            sinCanales="Elige una conversación."
          />
        </Reveal>
      </div>
    </GuardedShell>
  )
}
