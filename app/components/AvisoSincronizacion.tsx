import Link from "next/link";
import { IconoAlerta, IconoChevron, IconoNube } from "@/components/Iconos";
import type { Aviso } from "@/lib/sincronizacion";

/** Aviso sobre la sincronizacion (token por vencer, falta configurar...)
 * que lleva a Ajustes. */
export function AvisoSincronizacion({ aviso }: { aviso: Aviso }) {
  const alerta = aviso.nivel === "alerta";
  return (
    <Link
      href="/ajustes"
      className={`presionable flex items-center gap-3 rounded-2xl p-4 shadow-tarjeta ${
        alerta ? "bg-aviso-suave" : "bg-superficie"
      }`}
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
          alerta ? "bg-aviso/15 text-aviso" : "bg-acento-suave text-acento"
        }`}
      >
        {alerta ? <IconoAlerta className="h-5 w-5" /> : <IconoNube className="h-5 w-5" />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={`text-[15px] font-semibold ${alerta ? "text-aviso" : "text-texto"}`}>
          {aviso.titulo}
        </span>
        <span className="text-[13px] leading-snug text-texto-2">{aviso.texto}</span>
      </span>
      <IconoChevron className="h-4 w-4 shrink-0 text-texto-3" />
    </Link>
  );
}
