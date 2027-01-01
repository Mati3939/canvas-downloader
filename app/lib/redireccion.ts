/** Donde iba la persona cuando se le pidio iniciar sesion. */
export const COOKIE_DESTINO = "bc_destino";

/**
 * Valida el `next` del callback de OAuth: solo rutas internas. Un valor
 * como "https://evil.com" o "//evil.com" redirigiria fuera del sitio.
 */
export function rutaSegura(next: string | null, porDefecto = "/"): string {
  if (!next) return porDefecto;
  if (!next.startsWith("/")) return porDefecto;
  // El navegador salta los tabs y saltos de linea, y lee "\" como "/".
  if (next.startsWith("//") || /[\\\u0000-\u001f]/.test(next)) return porDefecto;
  return next;
}
