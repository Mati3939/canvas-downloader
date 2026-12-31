"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { TarjetaHueso } from "@/components/Esqueleto";
import { IconoBuscar } from "@/components/Iconos";
import { destacar, destino, detalleDe, NOMBRE_TIPO, type Resultado } from "@/lib/buscar";
import { fechaCorta } from "@/lib/fechas";
import { createClient } from "@/lib/supabase/client";

type RamoCorto = { nombre: string; color: string };

function Destacado({ texto, q }: { texto: string; q: string }) {
  return destacar(texto, q).map((t, i) =>
    t.marca ? (
      <mark key={i} className="rounded-[4px] bg-acento-suave text-acento">
        {t.texto}
      </mark>
    ) : (
      t.texto
    ),
  );
}

export function Buscador({ inicial, ramos }: { inicial: string; ramos: Record<number, RamoCorto> }) {
  const [q, setQ] = useState(inicial);
  const [respuesta, setRespuesta] = useState<{ q: string; filas: Resultado[] | null }>({ q: "", filas: [] });
  const campo = useRef<HTMLInputElement>(null);
  const limpio = q.trim();
  const buscable = limpio.length >= 2;

  useEffect(() => {
    // La direccion guarda la busqueda, para volver a ella con "atras".
    const url = new URL(window.location.href);
    if (limpio) url.searchParams.set("q", limpio);
    else url.searchParams.delete("q");
    window.history.replaceState(window.history.state, "", url);
    if (!buscable) return;
    let vigente = true;
    const espera = setTimeout(async () => {
      const { data, error } = await createClient().rpc("buscar", { p_texto: limpio, p_limite: 40 });
      if (error) console.error("buscar:", error.message);
      if (vigente) setRespuesta({ q: limpio, filas: error ? null : ((data ?? []) as Resultado[]) });
    }, 250);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [limpio, buscable]);

  const cargando = buscable && respuesta.q !== limpio;
  const { filas } = respuesta;

  return (
    <div className="flex flex-col gap-4">
      <label className="flex h-12 items-center gap-2.5 rounded-[14px] bg-superficie-2/80 px-3.5 text-texto-2">
        <IconoBuscar className="h-5 w-5 shrink-0" />
        <input
          ref={campo}
          type="search"
          autoFocus
          enterKeyHint="search"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && campo.current?.blur()}
          placeholder="Algo que se dijo, un anuncio, un archivo"
          aria-label="Buscar"
          className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-texto outline-none placeholder:text-texto-2"
        />
        {q ? (
          <button
            type="button"
            aria-label="Borrar"
            onClick={() => {
              setQ("");
              campo.current?.focus();
            }}
            className="presionable -mr-2 flex h-11 w-9 shrink-0 items-center justify-center"
          >
            <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-texto-3 text-superficie">
              <svg viewBox="0 0 10 10" className="h-2 w-2" aria-hidden>
                <path
                  d="M1.5 1.5l7 7m0-7l-7 7"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </button>
        ) : null}
      </label>

      <div aria-live="polite" aria-busy={cargando}>
        {!buscable ? (
          <p className="px-1 text-[15px] text-texto-2">
            Busca en tus clases grabadas, anuncios, tareas, material y guías. En las clases te lleva al minuto
            exacto.
          </p>
        ) : cargando ? (
          <div className="flex flex-col gap-2">
            <TarjetaHueso />
            <TarjetaHueso />
            <TarjetaHueso />
          </div>
        ) : filas === null ? (
          <p className="px-1 text-[15px] text-texto-2">
            No se pudo buscar. Revisa tu conexión e intenta otra vez.
          </p>
        ) : filas.length === 0 ? (
          <p className="px-1 text-[15px] text-texto-2">
            Nada sobre “{limpio}”. Prueba con una sola palabra o con otra parecida.
          </p>
        ) : (
          <ul className="divide-y divide-borde/80 overflow-hidden rounded-[20px] bg-superficie shadow-tarjeta">
            {filas.map((r) => {
              const ramo = r.course_id ? ramos[r.course_id] : undefined;
              const contenido = (
                <>
                  <span
                    aria-hidden
                    className="mt-1 w-1 shrink-0 self-stretch rounded-full"
                    style={{ backgroundColor: ramo?.color ?? "var(--texto-3)" }}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[13px] text-texto-2">
                      <span className="font-semibold text-texto">{NOMBRE_TIPO[r.tipo]}</span>
                      {[
                        ramo && ramo.nombre !== r.titulo ? ramo.nombre : null,
                        r.fecha ? fechaCorta(r.fecha) : null,
                        detalleDe(r),
                      ]
                        .filter(Boolean)
                        .map((x) => ` · ${x}`)
                        .join("")}
                    </span>
                    <span className="text-[16px] leading-snug font-medium text-texto [overflow-wrap:anywhere]">
                      <Destacado texto={r.titulo} q={limpio} />
                    </span>
                    {r.extracto ? (
                      <span className="line-clamp-3 text-[14px] leading-snug text-texto-2 [overflow-wrap:anywhere]">
                        <Destacado texto={r.extracto} q={limpio} />
                      </span>
                    ) : null}
                  </span>
                </>
              );
              const clase = "presionable flex gap-3 px-4 py-3.5 hover:bg-superficie-2/60";
              return (
                <li key={`${r.tipo}-${r.id}-${r.inicio_s ?? ""}`}>
                  {r.tipo === "archivo" ? (
                    <a href={destino(r)} target="_blank" rel="noopener noreferrer" className={clase}>
                      {contenido}
                    </a>
                  ) : (
                    <Link href={destino(r)} className={clase}>
                      {contenido}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
