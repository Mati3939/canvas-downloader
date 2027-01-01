import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_DESTINO, rutaSegura } from "@/lib/redireccion";
import { createClient } from "@/lib/supabase/server";

/**
 * Intercambia el code de OAuth por una sesion y vuelve a la pagina
 * principal, o a la que se queria abrir antes de iniciar sesion (la guarda
 * proxy.ts en una cookie), validada con rutaSegura para que no se pueda usar
 * para redirigir fuera del sitio.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const galletas = await cookies();
  const next = rutaSegura(galletas.get(COOKIE_DESTINO)?.value ?? null);

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      galletas.delete(COOKIE_DESTINO);
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/login`);
}
