import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL_SUPABASE = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const CLAVE = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SIN_SESION = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

/** Un cliente que actua como la persona del token: nunca usa la service key. */
export function clientePara(token: string): SupabaseClient {
  return createClient(URL_SUPABASE(), CLAVE(), {
    ...SIN_SESION,
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

export type Reclamos = Record<string, unknown> | null | undefined;

/**
 * Solo valen los tokens que Supabase Auth emitio a una app conectada por
 * OAuth (`client_id`) de este mismo proyecto. El token de sesion normal de la
 * app no sirve aqui: asi nunca se salta los candados de las apps conectadas.
 */
export function revisarReclamos(r: Reclamos, emisor: string, ahora = Date.now()) {
  if (!r || typeof r.sub !== "string" || !r.sub) return null;
  if (r.iss !== emisor) return null;
  if (r.role !== "authenticated" || r.aud !== "authenticated") return null;
  if (typeof r.client_id !== "string" || !r.client_id) return null;
  if (typeof r.exp !== "number" || r.exp * 1000 <= ahora) return null;
  return { userId: r.sub, clientId: r.client_id, vence: r.exp };
}

const lector = () => createClient(URL_SUPABASE(), CLAVE(), SIN_SESION);

export async function verificarToken(_req: Request, token?: string) {
  if (!token) return undefined;
  // getClaims verifica la firma con las claves publicas del proyecto (o con
  // el servidor de Auth si el proyecto usa la clave antigua).
  const { data, error } = await lector().auth.getClaims(token);
  if (error) return undefined;
  const s = revisarReclamos(data?.claims as Reclamos, `${URL_SUPABASE()}/auth/v1`);
  if (!s) return undefined;
  return { token, clientId: s.clientId, scopes: [], expiresAt: s.vence, extra: { userId: s.userId } };
}
