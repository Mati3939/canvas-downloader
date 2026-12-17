"use client";

import type { ReactNode } from "react";

/** Grupo de ajustes estilo iOS: titulo chico arriba, tarjeta y nota abajo. */
export function Grupo({ titulo, nota, children }: { titulo: string; nota?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className="px-4 text-[13px] tracking-wide text-texto-2 uppercase">{titulo}</h2>
      <div className="divide-y divide-borde/80 overflow-hidden rounded-[20px] bg-superficie shadow-tarjeta">
        {children}
      </div>
      {nota ? <p className="px-4 text-[13px] leading-snug text-texto-2">{nota}</p> : null}
    </section>
  );
}

export function Interruptor({
  activo,
  alCambiar,
  etiqueta,
}: {
  activo: boolean;
  alCambiar: (v: boolean) => void;
  etiqueta: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      onClick={() => alCambiar(!activo)}
      className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 ${
        activo ? "bg-exito" : "bg-superficie-2"
      }`}
    >
      <span
        className={`absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgb(0_0_0/0.15)] transition-transform duration-200 ${
          activo ? "translate-x-5" : ""
        }`}
      />
    </button>
  );
}
