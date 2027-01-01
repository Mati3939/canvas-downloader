/** Direcciones a las que se puede entregar acceso. Cualquiera puede registrar
 * una app en el servidor de OAuth, asi que lo que importa no es el nombre
 * que dice tener, sino a donde vuelve el permiso. */
const VUELTAS_PERMITIDAS = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];

export function vueltaPermitida(redirectUri: string): boolean {
  return VUELTAS_PERMITIDAS.includes(redirectUri);
}
