// Quien puede llamar a las edge functions: el cron de la base (con el
// secreto `cron_secret` de Vault en el header x-cron-secret) o el usuario
// desde la app (con su sesion de Supabase, y entonces solo sobre sus datos).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export type Llamador = { tipo: "cron" } | { tipo: "usuario"; userId: string };

export function clienteAdmin(): SupabaseClient {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

function igualesEnTiempoConstante(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let dif = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) {
    dif |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  }
  return dif === 0;
}

export async function autorizar(req: Request, admin: SupabaseClient): Promise<Llamador | null> {
  const delCron = req.headers.get("x-cron-secret");
  if (delCron) {
    // El secreto vive en Vault (lo usa pg_cron); como respaldo, el secreto
    // CRON_SECRET de las funciones si alguien lo configuro.
    const secreto = Deno.env.get("CRON_SECRET");
    if (secreto && igualesEnTiempoConstante(secreto, delCron)) return { tipo: "cron" };
    const { data } = await admin.rpc("es_secreto_cron", { p_secreto: delCron });
    if (data === true) return { tipo: "cron" };
    return null;
  }
  const auth = req.headers.get("authorization") ?? "";
  const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!jwt) return null;
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data.user) return null;
  return { tipo: "usuario", userId: data.user.id };
}

export function respuesta(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

/** Nunca devolver ni registrar un token: corta todo lo que parezca uno. */
export function sanitizar(texto: string): string {
  return texto
    .replace(/\b\d{4,6}~[A-Za-z0-9]{20,}\b/g, "[token]")
    .replace(/(access_token|key|token)=[^&\s]+/gi, "$1=[oculto]")
    .slice(0, 500);
}
