import Link from "next/link";
import { IconoOnda } from "@/components/Iconos";
import { PuntoRamo } from "@/components/PuntoRamo";
import { nombreDia } from "@/lib/horario";

export type FechaDicha = {
  recording_id: string;
  n: number;
  course_id: number | null;
  titulo: string;
  fecha: string;
  inicio_s: number;
};

/** Una fecha que se dijo en clase y no esta en Canvas. Abre el minuto en que
 * se dijo, para comprobarla. */
export function FilaDicha({ dicha, nombreRamo, colorRamo }: { dicha: FechaDicha; nombreRamo?: string; colorRamo?: string }) {
  return (
    <li>
      <Link
        href={`/grabaciones/${dicha.recording_id}?t=${Math.floor(Number(dicha.inicio_s))}`}
        className="presionable flex items-center justify-between gap-3 rounded-2xl bg-superficie p-4 shadow-tarjeta hover:bg-superficie-2"
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-center gap-2 text-xs text-texto-2">
            {colorRamo ? <PuntoRamo color={colorRamo} /> : null}
            <span className="truncate">{nombreRamo ?? "Clase"}</span>
          </span>
          <span className="text-sm font-medium text-texto [overflow-wrap:anywhere]">{dicha.titulo}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
          <span className="rounded-full bg-aviso-suave px-2 py-0.5 text-xs font-semibold text-aviso first-letter:uppercase">
            {nombreDia(dicha.fecha)}
          </span>
          <span className="flex items-center gap-1 text-xs text-texto-2">
            <IconoOnda className="h-3.5 w-3.5" /> Se dijo en clase
          </span>
        </span>
      </Link>
    </li>
  );
}
