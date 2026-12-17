import type { EstadoVisible } from "@/lib/grabaciones";

const TONOS: Record<EstadoVisible["tono"], string> = {
  rojo: "bg-rojo-suave text-rojo",
  acento: "bg-acento-suave text-acento",
  exito: "bg-exito-suave text-exito",
  aviso: "bg-aviso-suave text-aviso",
  neutro: "bg-superficie-2 text-texto-2",
};

/** Pastilla de estado de una grabacion (Grabando, Transcribiendo 2/6...). */
export function PastillaEstado({ estado }: { estado: EstadoVisible }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${TONOS[estado.tono]}`}
    >
      {estado.enProceso ? (
        <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
      ) : null}
      {estado.texto}
    </span>
  );
}
