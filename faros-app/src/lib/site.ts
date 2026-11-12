// ============================================================
// FAROS — Constantes públicas del sitio (SEO y contacto)
// Se configuran por variable de entorno para no tocar código al
// cambiar de dominio o de número.
// ============================================================

/** URL pública de producción, sin barra final. Base de OG, sitemap y robots. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'https://farostraining.com'
).replace(/\/+$/, '')

/**
 * Enlace de WhatsApp de Faros (formato internacional, solo dígitos, ej. 573001234567).
 * Si no está configurado, el enlace no se muestra en el pie.
 */
const WHATSAPP_DIGITOS = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || '').replace(/\D/g, '')
export const WHATSAPP_URL = WHATSAPP_DIGITOS ? `https://wa.me/${WHATSAPP_DIGITOS}` : null
