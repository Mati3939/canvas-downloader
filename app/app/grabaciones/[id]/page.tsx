import Link from "next/link";
import { notFound } from "next/navigation";
import { BotonReintentar, BotonTerminar } from "@/components/AccionesGrabacion";
import { AjustesClase } from "@/components/AjustesClase";
import { ClaseGrabada } from "@/components/ClaseGrabada";
import { Encabezado } from "@/components/Encabezado";
import { IconoAtras } from "@/components/Iconos";
import { MensajeError } from "@/components/MensajeError";
import { PastillaEstado } from "@/components/PastillaEstado";
import { RefrescoAutomatico } from "@/components/RefrescoAutomatico";
import { fechaLarga } from "@/lib/fechas";
import {
  borradoDeAudio,
  estadoVisible,
  minutosGrabados,
  textoDuracion,
  tramosDeTexto,
  type Grabacion,
  type Momento,
  type ParteResumen,
  type Tramo,
} from "@/lib/grabaciones";
import { createClient } from "@/lib/supabase/server";

type Fila = Grabacion & { recording_parts: (ParteResumen & { storage_path: string })[] };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function PaginaGrabacion({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const [{ id }, { t }] = await Promise.all([params, searchParams]);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const [{ data, error }, tramosRes, momentosRes] = await Promise.all([
    supabase
      .from("recordings")
      .select("*, recording_parts(idx, status, duration_s, attempts, last_error, storage_path)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("transcript_segments").select("inicio_s, hablante, texto").eq("recording_id", id).order("n"),
    supabase
      .from("class_moments")
      .select("tipo, titulo, cita, inicio_s, fecha")
      .eq("recording_id", id)
      .order("n"),
  ]);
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
  // Los numeros `numeric` de Postgres pueden llegar como texto.
  const conNumero = <T extends { inicio_s: number }>(f: T): T => ({ ...f, inicio_s: Number(f.inicio_s) });
  const guardados = ((tramosRes.data ?? []) as Tramo[]).map(conNumero);
  const tramos = guardados.length ? guardados : tramosDeTexto(g.transcript ?? "");
  const momentos = ((momentosRes.data ?? []) as Momento[]).map(conNumero);
  const resumiendo =
    g.status === "transcrita" && (g.analisis_estado === "pendiente" || g.analisis_estado === "procesando");
  const segundo = Number(t);

  return (
    <>
      <Encabezado />
      <RefrescoAutomatico activo={estado.enProceso || resumiendo} />
      <main
        className={`mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-4 lg:py-8 ${
          tramos.length > 0 && !g.audio_borrado_at ? "pb-32 lg:pb-36" : ""
        }`}
      >
        <Link href="/grabaciones" className="presionable -ml-1 flex w-max items-center gap-0.5 text-[17px] text-acento">
          <IconoAtras className="h-5 w-5" />
          Clases
        </Link>

        <header className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-3">
            <h1 className="text-[28px] leading-tight font-bold tracking-tight text-balance text-texto [overflow-wrap:anywhere]">{g.title}</h1>
            {g.status !== "transcrita" ? (
              <span className="pt-1.5">
                <PastillaEstado estado={estado} />
              </span>
            ) : resumiendo ? (
              <span className="pt-1.5">
                <PastillaEstado estado={{ texto: "Resumiendo", tono: "acento", enProceso: true }} />
              </span>
            ) : null}
          </div>
          <p className="text-[15px] text-texto-2 first-letter:uppercase">
            {[
              nombreRamo !== g.title ? nombreRamo : null,
              fechaLarga(g.started_at),
              minutos > 0 ? textoDuracion(minutos) : null,
            ]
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

        {tramos.length > 0 ? (
          <ClaseGrabada
            titulo={g.title}
            resumen={g.summary_md}
            momentos={momentos}
            tramos={tramos}
            partes={
              g.audio_borrado_at
                ? []
                : partes.map((p) => ({ ruta: p.storage_path, duracion: Number(p.duration_s) }))
            }
            texto={g.transcript ?? ""}
            inicial={t && Number.isFinite(segundo) && segundo >= 0 ? segundo : null}
          />
        ) : null}

        {g.status !== "grabando" ? (
          <AjustesClase
            id={g.id}
            conservar={g.conservar_audio === true}
            seBorra={borradoDeAudio(g)?.toISOString() ?? null}
            audioBorrado={Boolean(g.audio_borrado_at)}
            rutas={partes.map((p) => p.storage_path)}
          />
        ) : null}
      </main>
    </>
  );
}
