"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconoAjustes,
  IconoHorario,
  IconoInicio,
  IconoOnda,
} from "@/components/Iconos";

export const PESTANAS = [
  { href: "/", etiqueta: "Inicio", Icono: IconoInicio },
  { href: "/horario", etiqueta: "Horario", Icono: IconoHorario },
  { href: "/grabaciones", etiqueta: "Clases", Icono: IconoOnda },
  { href: "/ajustes", etiqueta: "Ajustes", Icono: IconoAjustes },
] as const;

const SIN_PESTANAS = ["/login", "/auth", "/acerca", "/privacidad", "/grabar", "/sin-conexion", "/oauth"];

export function pestanaActiva(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/" || pathname.startsWith("/ramo") || pathname.startsWith("/anuncio") || pathname.startsWith("/tarea");
  // Clases y guias comparten pestana.
  if (href === "/grabaciones" && pathname.startsWith("/guias")) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Barra de pestanas inferior estilo iOS, solo en pantallas chicas (en
 * escritorio la navegacion va en el encabezado). Translucida y respetando
 * la zona segura del iPhone.
 */
export function BarraPestanas() {
  const pathname = usePathname();
  if (SIN_PESTANAS.some((r) => pathname === r || pathname.startsWith(`${r}/`))) {
    return null;
  }
  return (
    <>
      {/* Espacio para que el contenido no quede tapado por la barra. */}
      <div aria-hidden className="h-[calc(4.5rem+env(safe-area-inset-bottom))] md:hidden" />
      <nav
        aria-label="Secciones"
        className="material fixed inset-x-0 bottom-0 z-20 border-t border-borde/70 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <ul className="mx-auto grid h-16 max-w-md grid-cols-4">
          {PESTANAS.map(({ href, etiqueta, Icono }) => {
            const activa = pestanaActiva(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={activa ? "page" : undefined}
                  className={`presionable flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                    activa ? "text-acento" : "text-texto-3"
                  }`}
                >
                  <Icono className="h-6 w-6" />
                  {etiqueta}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
