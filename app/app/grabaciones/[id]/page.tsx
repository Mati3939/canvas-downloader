import Link from "next/link";
import { notFound } from "next/navigation";
import { BotonCopiar, BotonReintentar, BotonTerminar } from "@/components/AccionesGrabacion";
import { Encabezado } from "@/components/Encabezado";
import { IconoAtras } from "@/components/Iconos";
import { MensajeError } from "@/components/MensajeError";
import { PastillaEstado } from "@/components/PastillaEstado";
import { RefrescoAutomatico } from "@/components/RefrescoAutomatico";
import { fechaLarga } from "@/lib/fechas";
import {
  estadoVisible,
  minutosGrabados,
  textoDuracion,
  type Grabacion,
  type ParteResumen,
} from "@/lib/grabaciones";
import { createClient } from "@/lib/supabase/server";

type Fila = Grabacion & { recording_parts: ParteResumen[] };

const UUID = /^[0-9a-f-]{36}$/i;

/** Parrafos de la transcripcion, separando la marca [mm:ss] del texto. */
function parrafos(texto: string) {
  return texto
    .split(/\n{2,}|\n(?=\[\d)/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const m = p.match(/^\[((?:\d+:)?\d{1,2}:\d{2})\]\s*/);
      return m ? { marca: m[1], texto: p.slice(m[0].length) } : { marca: null, texto: p };
    });
}

export default async function PaginaGrabacion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("recordings")
    .select("*, recording_parts(idx, status, duration_s, attempts, last_error)")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("Error de Supabase cargando la grabacion:", error.message);
    return <MensajeError mensaje="No se pudo cargar esta clase." />;
  }
  if (!data) notFound();

  const g = data as unknown as Fila;
  let nombreRamo: string | null = null;
  if (g.course_id) {
    const { data: curso } = await supabase
      .from("courses")
      .select("name")
      .eq("canvas_id", g.course_id)
      .maybeSingle();
    nombreRamo = curso?.name ?? null;
  }
  const partes = [...g.recording_parts].sort((a, b) => a.idx - b.idx);
  const estado = estadoVisible(g, partes);
  const minutos = minutosGrabados(partes);
  const fallidas = partes.filter((p) => p.status === "error");

  return (
    <>
      <Encabezado />
      <RefrescoAutomatico activo={estado.enProceso} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-4 lg:py-8">
        <Link href="/grabaciones" className="presionable -ml-1 flex w-max items-center gap-0.5 text-[17px] text-acento">
          <IconoAtras className="h-5 w-5" />
          Clases
        </Link>

        <header className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-[28px] leading-tight font-bold tracking-tight text-balance text-texto [overflow-wrap:anywhere]">{g.title}</h1>
            <span className="pt-1.5">
              <PastillaEstado estado={estado} />
            </span>
          </div>
          <p className="text-[15px] text-texto-2 first-letter:uppercase">
            {[nombreRamo, fechaLarga(g.started_at), minutos > 0 ? textoDuracion(minutos) : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </header>

        {g.status === "grabando" ? (
          <section className="flex flex-col gap-3 rounded-[20px] bg-superficie p-4 shadow-tarjeta">
            <p className="text-[15px] text-texto-2">
              Esta grabación no se detuvo. Si la clase ya terminó, termínala para transcribir lo que alcanzó a
              subir ({partes.length} {partes.length === 1 ? "parte" : "partes"}).
            </p>
            <BotonTerminar id={g.id} />
          </section>
        ) : null}

        {estado.enProceso && g.status === "subida" ? (
          <section className="flex flex-col gap-3 rounded-[20px] bg-superficie p-4 shadow-tarjeta">
            <p className="text-[15px] text-texto">Transcribiendo por partes de 10 minutos</p>
            <div className="flex gap-1">
              {partes.map((p) => (
                <span
                  key={p.idx}
                  title={`Parte ${p.idx + 1}`}
                  className={`h-2 flex-1 rounded-full ${
                    p.status === "transcrita"
                      ? "bg-exito"
                      : p.status === "procesando"
                        ? "brillo"
                        : p.status === "error"
                          ? "bg-aviso"
                          : "bg-superficie-2"
                  }`}
                />
              ))}
            </div>
            <p className="text-[13px] text-texto-2">Puedes cerrar la app: sigue en la nube.</p>
          </section>
        ) : null}

        {fallidas.length > 0 && g.status !== "transcrita" ? (
          <section className="flex flex-col gap-2 rounded-[20px] bg-aviso-suave p-4">
            <p className="text-[15px] font-semibold text-aviso">
              {fallidas.length === 1 ? "Una parte no se pudo transcribir" : `${fallidas.length} partes no se pudieron transcribir`}
            </p>
            <p className="text-[13px] text-texto-2">
              {fallidas[0].last_error ?? "Error desconocido"}. Se reintenta sola hasta 3 veces.
            </p>
            <BotonReintentar />
          </section>
        ) : null}

        {g.transcript ? (
          <section className="flex flex-col gap-3 rounded-[20px] bg-superficie p-5 shadow-tarjeta">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[20px] font-bold tracking-tight text-texto">Transcripción</h2>
              <BotonCopiar texto={g.transcript} />
            </div>
            <div className="flex flex-col gap-3 text-[16px] leading-relaxed text-texto">
              {parrafos(g.transcript).map((p, i) => (
                <p key={i}>
                  {p.marca ? (
                    <span className="mr-2 font-mono text-[12px] text-texto-3 tabular-nums">{p.marca}</span>
                  ) : null}
                  {p.texto}
                </p>
              ))}
            </div>
          </section>
        ) : null}
      </main>
    </>
  );
}
