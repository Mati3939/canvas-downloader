import { NextResponse } from "next/server";
import { COOKIE_DEMO, HAY_DEMO } from "@/lib/demo/modo";
import { rutaSegura } from "@/lib/redireccion";

/** Entra a la vista de ejemplo, o sale con ?salir. */
export function GET(req: Request) {
  if (!HAY_DEMO) return new NextResponse("No encontrada", { status: 404 });
  const url = new URL(req.url);
  const salir = url.searchParams.has("salir");
  const destino = salir ? "/login" : rutaSegura(url.searchParams.get("ir"));
  // Relativa: detras del proxy de Vercel req.url puede traer otro host.
  const respuesta = new NextResponse(null, { status: 307, headers: { Location: destino } });
  if (salir) respuesta.cookies.delete(COOKIE_DEMO);
  else respuesta.cookies.set(COOKIE_DEMO, "1", { path: "/", sameSite: "lax", maxAge: 86_400 });
  return respuesta;
}
