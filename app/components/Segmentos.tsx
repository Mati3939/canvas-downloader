"use client";

import Link from "next/link";

const CAJA = "flex w-full rounded-[12px] bg-superficie-2/80 p-0.5";
const opcion = (activa: boolean) =>
  `flex h-9 flex-1 items-center justify-center rounded-[10px] text-[14px] transition-colors ${
    activa ? "bg-superficie font-semibold text-texto shadow-tarjeta" : "font-medium text-texto-2"
  }`;

/** Control segmentado de iOS para cambiar de vista en la misma pagina. */
export function Segmentos<T extends string>({
  opciones,
  valor,
  alCambiar,
}: {
  opciones: { valor: T; etiqueta: string }[];
  valor: T;
  alCambiar: (v: T) => void;
}) {
  return (
    <div className={CAJA} role="group">
      {opciones.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={o.valor === valor}
          onClick={() => alCambiar(o.valor)}
          className={opcion(o.valor === valor)}
        >
          {o.etiqueta}
        </button>
      ))}
    </div>
  );
}

/** El mismo control cuando cada opcion es otra pagina. */
export function SegmentosEnlace({ opciones }: { opciones: { href: string; etiqueta: string; activa: boolean }[] }) {
  return (
    <nav className={CAJA}>
      {opciones.map((o) => (
        <Link key={o.href} href={o.href} aria-current={o.activa ? "page" : undefined} className={opcion(o.activa)}>
          {o.etiqueta}
        </Link>
      ))}
    </nav>
  );
}
