import Link from "next/link";
import { IconoMicrofono } from "@/components/Iconos";
import type { MomentoClase } from "@/lib/clases";
import { hora } from "@/lib/horario";

function enlaceGrabar(googleId?: string) {
  return googleId ? `/grabar?evento=${encodeURIComponent(googleId)}` : "/grabar";
}

function minutosHasta(fecha: string, ahora: Date) {
  return Math.max(0, Math.round((new Date(fecha).getTime() - ahora.getTime()) / 60000));
}

function duracion(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Boton principal de la app: grande, rojo y con el microfono. */
export function BotonGrabar({
  href,
  texto,
  secundario = false,
}: {
  href: string;
  texto: string;
  secundario?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`presionable flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl text-[17px] font-semibold ${
        secundario
          ? "bg-superficie-2/80 text-rojo"
          : "bg-rojo text-white shadow-[0_8px_24px_-6px_var(--rojo)]"
      }`}
    >
      <IconoMicrofono className="h-[22px] w-[22px]" />
      {texto}
    </Link>
  );
}

/**
 * Lo primero que se ve al abrir la app: la clase de este momento segun el
 * horario, con el boton para grabarla. Si no hay clase en curso, la
 * siguiente de hoy; si no quedan, la opcion de grabar igual.
 */
export function TarjetaClaseAhora({
  momento,
  color,
  nombreRamo,
  ahora,
}: {
  momento: MomentoClase;
  color?: string;
  nombreRamo?: string;
  ahora: Date;
}) {
  const tinte = color ?? "var(--acento)";

  if (momento.tipo === "nada") {
    return (
      <section className="flex flex-col gap-4 rounded-[28px] bg-superficie p-5 shadow-tarjeta">
        <div className="flex flex-col gap-1">
          <p className="text-[13px] font-semibold tracking-wide text-texto-2 uppercase">
            Sin clases ahora
          </p>
          <h1 className="text-[22px] leading-tight font-bold tracking-tight text-texto">
            No te quedan clases hoy
          </h1>
        </div>
        <BotonGrabar href="/grabar" texto="Grabar igual" secundario />
      </section>
    );
  }

  const { clase } = momento;
  const etiqueta =
    momento.tipo === "ahora"
      ? "Ahora"
      : momento.tipo === "pronto"
        ? `Empieza en ${momento.minutos} min`
        : `Más tarde · ${hora(clase.start_at)}`;
  const detalle =
    momento.tipo === "ahora"
      ? `Termina en ${duracion(minutosHasta(clase.end_at, ahora))}`
      : `${hora(clase.start_at)}–${hora(clase.end_at)}`;
  const enVivo = momento.tipo !== "mas-tarde";

  return (
    <section
      className="relative isolate overflow-hidden rounded-[28px] bg-superficie p-5 shadow-tarjeta"
      aria-label="Clase actual"
    >
      {/* Brillo del color del ramo detras del vidrio. */}
      <div
        aria-hidden
        className="absolute -top-24 -right-16 -z-10 h-64 w-64 rounded-full opacity-35 blur-3xl"
        style={{ backgroundColor: tinte }}
      />
      <div
        aria-hidden
        className="absolute -bottom-28 -left-20 -z-10 h-56 w-56 rounded-full opacity-20 blur-3xl"
        style={{ backgroundColor: tinte }}
      />
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          {enVivo ? (
            <span className="relative flex h-2.5 w-2.5">
              <span className="latido absolute inset-0 rounded-full bg-rojo" />
              <span className="relative h-2.5 w-2.5 rounded-full bg-rojo" />
            </span>
          ) : null}
          <span className="text-[13px] font-semibold tracking-wide text-texto-2 uppercase">
            {etiqueta}
          </span>
        </div>

        <div className="flex flex-col gap-1">
          <h1 className="text-[26px] leading-[1.15] font-bold tracking-tight text-balance text-texto">
            {clase.title || "Clase"}
          </h1>
          <p className="text-[15px] text-texto-2">
            {[nombreRamo && nombreRamo !== clase.title ? nombreRamo : null, clase.location, detalle]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>

        <BotonGrabar
          href={enlaceGrabar(clase.google_id)}
          texto={enVivo ? "Grabar esta clase" : "Grabar ahora igual"}
          secundario={!enVivo}
        />
      </div>
    </section>
  );
}
