// ============================================================
// FAROS — Zona Virtual · enlaces
// Todo enlace que escribe un profesor y se muestra como <a href> pasa
// por aquí: solo http(s). Un `javascript:` o `data:` en un href es XSS.
// firestore.rules aplica la misma restricción al guardar; esto cubre
// datos viejos o escritos por otra vía.
// ============================================================

export function urlSegura(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url.trim())
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null
  } catch {
    return null
  }
}

/**
 * Para validar lo que escribe el staff antes de guardar: solo https://.
 * (urlSegura sigue aceptando http:// para mostrar datos viejos.)
 */
export const esUrlValida = (url: string) => urlSegura(url)?.startsWith('https://') ?? false
