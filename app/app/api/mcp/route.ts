import { createMcpHandler, getPublicOrigin, withMcpAuth } from "mcp-handler";
import { INSTRUCCIONES, registrarHerramientas } from "@/lib/mcp/servidor";
import { clientePara, verificarToken } from "@/lib/mcp/sesion";

// Servidor MCP de Better Canvas: lo que Claude usa para leer los ramos y
// guardar guias, sin API key. La persona se conecta una vez con OAuth (ver
// app/oauth/consent) y cada pedido corre con su propio token.

/** Leer un PDF grande puede tomar varios segundos. */
export const maxDuration = 60;

function atender(req: Request): Promise<Response> {
  const origen = getPublicOrigin(req);
  const handler = createMcpHandler(
    (server) => registrarHerramientas(server, { clientePara, origen }),
    { serverInfo: { name: "better-canvas", version: "1.0.0" }, instructions: INSTRUCCIONES, maxSubscriptions: 0 },
  );
  return withMcpAuth(handler, verificarToken, {
    required: true,
    resourceMetadataPath: "/.well-known/oauth-protected-resource/api/mcp",
  })(req);
}

export { atender as GET, atender as POST, atender as DELETE };
