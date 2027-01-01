"use client";

import { useEffect, useRef, useState } from "react";
import { BotonCopiar } from "@/components/AccionesGrabacion";
import { Reproductor } from "@/components/Reproductor";
import { Segmentos } from "@/components/Segmentos";
import { cronometro } from "@/lib/clases";
import type { ParteAudio } from "@/lib/grabacion/reproduccion";
import { tramoActual } from "@/lib/grabacion/reproduccion";
import { useReproductor } from "@/lib/grabacion/useReproductor";
import type { Momento, Tramo } from "@/lib/grabaciones";
import { nombreDia } from "@/lib/horario";

type Vista = "resumen" | "transcripcion";

/** El minuto como boton: al tocarlo, la clase suena desde ahi. */
function Minuto({ s, alTocar }: { s: number; alTocar?: (s: number) => void }) {
  const clase = "shrink-0 rounded-full px-2.5 py-1 text-[13px] font-semibold tabular-nums";
  if (!alTocar) return <span className={`${clase} bg-superficie-2 text-texto-2`}>{cronometro(s)}</span>;
  return (
    <button
      type="button"
      onClick={() => alTocar(s)}
      aria-label={`Escuchar desde ${cronometro(s)}`}
      className={`presionable ${clase} bg-acento-suave text-acento`}
    >
      {cronometro(s)}
    </button>
  );
}

function Resumen({
  resumen,
  momentos,
  alTocar,
}: {
  resumen: string | null;
  momentos: Momento[];
  alTocar?: (s: number) => void;
}) {
  const destacados = momentos.filter((m) => m.tipo !== "tema");
  const temas = momentos.filter((m) => m.tipo === "tema");
  return (
    <div className="flex flex-col gap-5">
      {resumen ? (
        <p className="rounded-[20px] bg-superficie p-5 text-[17px] leading-relaxed text-texto shadow-tarjeta">{resumen}</p>
      ) : null}
      {destacados.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-[20px] font-bold tracking-tight text-texto">Lo que se marcó</h2>
          <ul className="divide-y divide-borde/80 overflow-hidden rounded-[20px] bg-superficie shadow-tarjeta">
            {destacados.map((m) => (
              <li key={`${m.inicio_s}-${m.titulo}`} className="flex items-start gap-3 px-4 py-3.5">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  {m.tipo === "fecha" ? (
                    <span className="text-[13px] font-semibold text-aviso first-letter:uppercase">
                      {m.fecha ? nombreDia(m.fecha) : "Fecha dicha en clase"}
                    </span>
                  ) : null}
                  <span className="text-[16px] leading-snug font-semibold text-texto">{m.titulo}</span>
                  <span className="text-[14px] leading-snug text-texto-2">“{m.cita}”</span>
                </div>
                <Minuto s={m.inicio_s} alTocar={alTocar} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {temas.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-[20px] font-bold tracking-tight text-texto">Temas</h2>
          <ul className="divide-y divide-borde/80 overflow-hidden rounded-[20px] bg-superficie shadow-tarjeta">
            {temas.map((m) => (
              <li key={`${m.inicio_s}-${m.titulo}`} className="flex items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1 text-[16px] text-texto">{m.titulo}</span>
                <Minuto s={m.inicio_s} alTocar={alTocar} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="px-1 text-[13px] leading-snug text-texto-2">
        Lo arma Gemini. Cada punto lleva la frase que se dijo: lo que no aparece en la transcripción se descarta.
      </p>
    </div>
  );
}

/**
 * Una clase ya transcrita: resumen o transcripcion completa, y el audio, que
 * salta al minuto que se toque. `inicial` viene de ?t= (busqueda y avisos).
 */
export function ClaseGrabada({
  titulo,
  resumen,
  momentos,
  tramos,
  partes,
  texto,
  inicial,
}: {
  titulo: string;
  resumen: string | null;
  momentos: Momento[];
  tramos: Tramo[];
  partes: ParteAudio[];
  texto: string;
  inicial: number | null;
}) {
  const hayResumen = Boolean(resumen) || momentos.length > 0;
  const [vista, setVista] = useState<Vista>(hayResumen && inicial === null ? "resumen" : "transcripcion");
  const [audio, eventos, r] = useReproductor(partes, titulo);
  const hayAudio = partes.length > 0;
  const tocar = hayAudio ? (s: number) => void r.irA(s) : undefined;
  const activo = r.usado ? tramoActual(tramos, r.tiempo) : inicial !== null ? tramoActual(tramos, inicial) : -1;

  // Al llegar desde la busqueda o un aviso, muestra el minuto pedido.
  const lista = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (inicial === null) return;
    lista.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "center" });
  }, [inicial]);

  return (
    <>
      {hayResumen ? (
        <Segmentos
          opciones={[
            { valor: "resumen", etiqueta: "Resumen" },
            { valor: "transcripcion", etiqueta: "Transcripción" },
          ]}
          valor={vista}
          alCambiar={setVista}
        />
      ) : null}

      {vista === "resumen" ? (
        <Resumen resumen={resumen} momentos={momentos} alTocar={tocar} />
      ) : (
        <section className="flex flex-col gap-2 rounded-[20px] bg-superficie py-4 shadow-tarjeta">
          <div className="flex items-center justify-between gap-3 px-5">
            <p className="text-[13px] text-texto-2">{hayAudio ? "Toca una frase para escucharla" : "Transcripción automática"}</p>
            <BotonCopiar texto={texto} />
          </div>
          <ol ref={lista} className="flex flex-col">
            {tramos.map((t, i) => {
              const cambia = t.hablante !== null && t.hablante !== tramos[i - 1]?.hablante;
              const contenido = (
                <>
                  <span className="w-11 shrink-0 pt-[3px] font-mono text-[12px] text-texto-3 tabular-nums">
                    {cronometro(t.inicio_s)}
                  </span>
                  <span className="min-w-0 flex-1">
                    {cambia ? (
                      <span
                        className={`block text-[13px] font-semibold ${t.hablante === "Profe" ? "text-acento" : "text-texto-2"}`}
                      >
                        {t.hablante}
                      </span>
                    ) : null}
                    {t.texto}
                  </span>
                </>
              );
              const clase = `flex w-full gap-3 px-5 py-2 text-left text-[16px] leading-relaxed text-texto ${
                i === activo ? "bg-acento-suave" : ""
              }`;
              return (
                <li key={i} aria-current={i === activo ? "true" : undefined}>
                  {tocar ? (
                    <button type="button" onClick={() => tocar(t.inicio_s)} className={`${clase} transition-colors hover:bg-superficie-2/60`}>
                      {contenido}
                    </button>
                  ) : (
                    <div className={clase}>{contenido}</div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {hayAudio ? (
        <>
          <audio ref={audio} preload="none" {...eventos} />
          <Reproductor r={r} />
        </>
      ) : null}
    </>
  );
}
