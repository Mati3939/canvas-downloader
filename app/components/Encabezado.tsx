"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PESTANAS, pestanaActiva } from "@/components/BarraPestanas";
import { IconoBuscar } from "@/components/Iconos";

/**
 * Barra superior translucida comun a las paginas con sesion. En el
 * telefono solo muestra el nombre (las secciones van en la barra de
 * pestanas de abajo); en escritorio lleva la navegacion.
 */
export function Encabezado() {
  const pathname = usePathname();
  return (
    <header className="material-fondo sticky top-0 z-20 border-b border-borde/60 pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-12 w-full max-w-[1800px] items-center justify-between px-4 lg:px-8 2xl:px-12">
        <Link
          href="/"
          className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-texto"
        >
          <span
            aria-hidden
            className="h-6 w-6 rounded-[7px] bg-gradient-to-br from-acento to-[#5e5ce6] shadow-sm"
          />
          Better Canvas
        </Link>
        <div className="flex items-center gap-1">
        <nav className="hidden items-center gap-1 text-sm md:flex">
          {PESTANAS.map(({ href, etiqueta }) => {
            const activa = pestanaActiva(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={activa ? "page" : undefined}
                className={`presionable rounded-full px-3 py-1.5 ${
                  activa
                    ? "bg-superficie font-medium text-texto shadow-tarjeta"
                    : "text-texto-2 hover:text-texto"
                }`}
              >
                {etiqueta}
              </Link>
            );
          })}
        </nav>
        <Link
          href="/buscar"
          aria-label="Buscar"
          aria-current={pathname === "/buscar" ? "page" : undefined}
          className={`presionable -mr-2 flex h-11 w-11 items-center justify-center rounded-full ${
            pathname === "/buscar" ? "text-acento" : "text-texto-2 hover:text-texto"
          }`}
        >
          <IconoBuscar className="h-[22px] w-[22px]" />
        </Link>
        </div>
      </div>
    </header>
  );
}
