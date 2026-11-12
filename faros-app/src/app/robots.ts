import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site'

// Solo la parte pública se indexa. Paneles, API y el laboratorio
// (accesible solo por enlace directo) quedan fuera de los buscadores.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/dashboard', '/portal', '/api/', '/lab', '/offline'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
