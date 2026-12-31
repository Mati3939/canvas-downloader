"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { IconoNube } from "@/components/Iconos";
import { grabacionesLocales, partesLocales } from "@/lib/grabacion/almacen";
import { subirPendientes } from "@/lib/grabacion/subidas";
import { createClient } from "@/lib/supabase/client";

const RUTAS_PUBLICAS = ["/login", "/auth", "/acerca", "/privacidad", "/sin-conexion", "/oauth"];

/**
 * Sube en segundo plano las partes de grabaciones que quedaron guardadas en
 * el telefono (sin senal en la sala, app cerrada, etc.). Corre al abrir la
 * app y cada vez que vuelve la conexion, y muestra cuantas faltan.
 */
export function SubidasPendientes() {
  const pathname = usePathname();
  const [quedan, setQuedan] = useState(0);
  const publica = RUTAS_PUBLICAS.some((r) => pathname.startsWith(r));
  // En /grabar la propia grabadora sube y muestra su progreso.
  const oculta = publica || pathname.startsWith("/grabar");

  useEffect(() => {
    if (publica || typeof indexedDB === "undefined") return;
    let cancelado = false;
    const sb = createClient();
    const pasada = async () => {
      try {
        const [{ data }, locales] = await Promise.all([
          sb.auth.getSession(),
          grabacionesLocales(),
        ]);
        const userId = data.session?.user.id;
        if (!userId || cancelado) return;
        if (locales.length === 0 && (await partesLocales()).length === 0) {
          setQuedan(0);
          return;
        }
        const n = await subirPendientes(sb, userId);
        if (!cancelado) setQuedan(n);
      } catch {
        // Sin IndexedDB o sin red: se reintenta en la proxima pasada.
      }
    };
    pasada();
    const intervalo = setInterval(pasada, 60_000);
    window.addEventListener("online", pasada);
    return () => {
      cancelado = true;
      clearInterval(intervalo);
      window.removeEventListener("online", pasada);
    };
  }, [publica]);

  if (oculta || quedan === 0) return null;
  return (
    <div
      role="status"
      className="material fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex w-max items-center gap-2 rounded-full border border-borde/70 px-4 py-2 text-xs font-medium text-texto shadow-tarjeta md:bottom-6"
    >
      <IconoNube className="h-4 w-4 text-acento" />
      {quedan === 1
        ? "Queda 1 parte de una clase por subir"
        : `Quedan ${quedan} partes de clases por subir`}
    </div>
  );
}
