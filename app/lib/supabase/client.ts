import { createBrowserClient } from "@supabase/ssr";
import { clienteDemo } from "@/lib/demo/cliente";
import { COOKIE_DEMO } from "@/lib/demo/modo";

/**
 * Cliente de Supabase para usar en client components (navegador).
 */
export function createClient() {
  if (process.env.NEXT_PUBLIC_MODO_DEMO === "1" && typeof document !== "undefined" && document.cookie.includes(`${COOKIE_DEMO}=`)) {
    return clienteDemo();
  }
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
