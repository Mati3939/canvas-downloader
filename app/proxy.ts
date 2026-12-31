import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_DEMO, HAY_DEMO } from "@/lib/demo/modo";
import { COOKIE_DESTINO } from "@/lib/redireccion";

// /sin-conexion no muestra datos: es la grabadora que abre el service worker
// cuando no hay senal. /api/mcp y su descubrimiento validan su propio token.
const RUTAS_PUBLICAS = [
  "/login",
  "/auth/callback",
  "/acerca",
  "/privacidad",
  "/sin-conexion",
  "/api/mcp",
  "/.well-known/oauth-protected-resource",
  ...(HAY_DEMO ? ["/demo"] : []),
];

function esRutaPublica(pathname: string) {
  return RUTAS_PUBLICAS.some(
    (ruta) => pathname === ruta || pathname.startsWith(`${ruta}/`),
  );
}

/**
 * Protege todas las rutas salvo las publicas (login, callback de OAuth,
 * acerca y privacidad): sin sesion, redirige a /login. Sigue el patron getAll/setAll de @supabase/ssr para
 * refrescar la sesion en cada peticion.
 */
export async function proxy(request: NextRequest) {
  // La vista de ejemplo no usa Supabase (ver lib/demo): no hay sesion que
  // revisar. En produccion HAY_DEMO es siempre false.
  if (HAY_DEMO && (request.cookies.has(COOKIE_DEMO) || request.nextUrl.pathname === "/demo")) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // getClaims verifica el JWT localmente con las claves publicas del
  // proyecto (sin ir al servidor de Auth en cada navegacion) y refresca la
  // sesion si vencio.
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims && !esRutaPublica(request.nextUrl.pathname)) {
    const destino = request.nextUrl.pathname + request.nextUrl.search;
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const respuesta = NextResponse.redirect(url);
    // Se vuelve a donde iba (por ejemplo, a aprobar la conexion con Claude)
    // con una cookie y no con ?next=, porque Supabase compara la direccion de
    // vuelta completa contra su lista de permitidas.
    if (destino !== "/") {
      respuesta.cookies.set(COOKIE_DESTINO, destino, {
        httpOnly: true,
        secure: url.protocol === "https:",
        sameSite: "lax",
        maxAge: 600,
        path: "/",
      });
    }
    return respuesta;
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/).*)",
  ],
};
