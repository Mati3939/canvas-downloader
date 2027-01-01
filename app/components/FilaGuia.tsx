import Link from "next/link";
import { IconoChevron } from "@/components/Iconos";
import { tiempoRelativo } from "@/lib/fechas";

export type GuiaResumen = { id: string; title: string; course_id: number | null; updated_at: string };
export const COLUMNAS_GUIA = "id, title, course_id, updated_at";

export function FilaGuia({
  guia,
  nombreRamo,
  color,
  ahora,
}: {
  guia: GuiaResumen;
  nombreRamo?: string;
  color?: string;
  ahora: Date;
}) {
  return (
    <li>
      <Link href={`/guias/${guia.id}`} className="presionable flex items-center gap-3 px-4 py-3.5 hover:bg-superficie-2/60">
        <span aria-hidden className="h-9 w-1 shrink-0 rounded-full" style={{ backgroundColor: color ?? "var(--texto-3)" }} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[16px] font-medium text-texto [overflow-wrap:anywhere]">{guia.title}</span>
          <span className="truncate text-[13px] text-texto-2">
            {[nombreRamo, tiempoRelativo(guia.updated_at, ahora)].filter(Boolean).join(" · ")}
          </span>
        </span>
        <IconoChevron className="h-4 w-4 shrink-0 text-texto-3" />
      </Link>
    </li>
  );
}
