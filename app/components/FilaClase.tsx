import Link from "next/link";
import { IconoChevron } from "@/components/Iconos";
import { PastillaEstado } from "@/components/PastillaEstado";
import { fechaEntrega } from "@/lib/fechas";
import { estadoVisible, minutosGrabados, textoDuracion, type FilaGrabacion } from "@/lib/grabaciones";

/** Fila de una clase grabada. El estado solo aparece si falta algo. */
export function FilaClase({ clase, color }: { clase: FilaGrabacion; color?: string }) {
  const minutos = minutosGrabados(clase.recording_parts);
  return (
    <li>
      <Link href={`/grabaciones/${clase.id}`} className="presionable flex items-center gap-3 px-4 py-3.5 hover:bg-superficie-2/60">
        <span aria-hidden className="h-9 w-1 shrink-0 rounded-full" style={{ backgroundColor: color ?? "var(--texto-3)" }} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[16px] font-medium text-texto">{clase.title}</span>
          <span className="truncate text-[13px] text-texto-2 first-letter:uppercase">
            {fechaEntrega(clase.started_at)}
            {minutos > 0 ? ` · ${textoDuracion(minutos)}` : ""}
          </span>
        </span>
        {clase.status !== "transcrita" ? (
          <PastillaEstado estado={estadoVisible(clase, clase.recording_parts)} />
        ) : null}
        <IconoChevron className="h-4 w-4 shrink-0 text-texto-3" />
      </Link>
    </li>
  );
}
