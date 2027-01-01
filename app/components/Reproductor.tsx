"use client";

import { IconoPausa, IconoReproducir, IconoSaltar15 } from "@/components/Iconos";
import { cronometro } from "@/lib/clases";
import type { useReproductor } from "@/lib/grabacion/useReproductor";

/** Barra flotante para escuchar la clase, sobre la barra de pestanas. */
export function Reproductor({ r }: { r: ReturnType<typeof useReproductor>[2] }) {
  const avance = r.total > 0 ? (r.tiempo / r.total) * 100 : 0;
  return (
    <section
      aria-label="Audio de la clase"
      className="material fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-2xl rounded-[24px] border border-borde/60 px-4 pt-3 pb-2.5 shadow-[0_12px_40px_rgb(0_0_0/0.18)] md:bottom-5"
    >
      <input
        type="range"
        min={0}
        max={Math.max(1, Math.round(r.total))}
        value={Math.round(r.tiempo)}
        onChange={(e) => void r.irA(Number(e.target.value), r.sonando)}
        aria-label="Posición en la clase"
        aria-valuetext={cronometro(r.tiempo)}
        className="deslizador w-full"
        style={{ "--avance": `${avance}%` } as React.CSSProperties}
      />
      <div className="grid grid-cols-[1fr_auto_1fr] items-center">
        <span className="text-[13px] text-texto-2 tabular-nums">
          {cronometro(r.tiempo)} / {cronometro(r.total)}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void r.irA(Math.max(0, r.tiempo - 15), r.sonando)}
            aria-label="Retroceder 15 segundos"
            className="presionable flex h-11 w-11 items-center justify-center rounded-full text-texto"
          >
            <IconoSaltar15 className="h-7 w-7" />
          </button>
          <button
            type="button"
            onClick={r.alternar}
            aria-label={r.sonando ? "Pausar" : "Escuchar la clase"}
            className="presionable flex h-12 w-12 items-center justify-center rounded-full bg-acento text-white"
          >
            {r.cargando ? (
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
            ) : r.sonando ? (
              <IconoPausa className="h-6 w-6" />
            ) : (
              <IconoReproducir className="h-6 w-6" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void r.irA(Math.min(r.total, r.tiempo + 15), r.sonando)}
            aria-label="Avanzar 15 segundos"
            className="presionable flex h-11 w-11 items-center justify-center rounded-full text-texto"
          >
            <IconoSaltar15 adelante className="h-7 w-7" />
          </button>
        </div>
        <button
          type="button"
          onClick={r.cambiarVelocidad}
          aria-label={`Velocidad ${r.velocidad}. Tocar para cambiarla`}
          className="presionable justify-self-end rounded-full bg-superficie-2/80 px-3 py-1.5 text-[13px] font-semibold text-texto tabular-nums"
        >
          {String(r.velocidad).replace(".", ",")}×
        </button>
      </div>
      {r.error ? <p className="pt-1 text-center text-[13px] text-rojo">{r.error}</p> : null}
    </section>
  );
}
