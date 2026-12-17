import Link from "next/link";
import { Encabezado } from "@/components/Encabezado";
import { IconoChevron, IconoMicrofono } from "@/components/Iconos";
import { MensajeError } from "@/components/MensajeError";
import { PastillaEstado } from "@/components/PastillaEstado";
import { RefrescoAutomatico } from "@/components/RefrescoAutomatico";
import { colorRamo } from "@/lib/colores";
import { fechaEntrega } from "@/lib/fechas";
import {
  COLUMNAS_GRABACION_LISTA,
  estadoVisible,
  minutosGrabados,
  textoDuracion,
  type Grabacion,
  type ParteResumen,
} from "@/lib/grabaciones";
import { createClient } from "@/lib/supabase/server";
import type { Curso } from "@/lib/tipos";

type Fila = Grabacion & { recording_parts: ParteResumen[] };

export default async function PaginaGrabaciones() {
  const supabase = await createClient();
  const [grabRes, cursosRes] = await Promise.all([
    supabase
      .from("recordings")
      .select(COLUMNAS_GRABACION_LISTA)
      .order("started_at", { ascending: false })
      .limit(100),
    supabase.from("courses").select("canvas_id, name, position"),
  ]);
  if (grabRes.error) {
    console.error("Error de Supabase cargando grabaciones:", grabRes.error.message);
    return <MensajeError mensaje="No se pudieron cargar tus clases grabadas." />;
  }

  const filas = (grabRes.data ?? []) as unknown as Fila[];
  const cursos = new Map(
    ((cursosRes.data ?? []) as Pick<Curso, "canvas_id" | "name" | "position">[]).map((c) => [c.canvas_id, c]),
  );
  const enProceso = filas.some((g) => estadoVisible(g, g.recording_parts).enProceso);

  return (
    <>
      <Encabezado />
      <RefrescoAutomatico activo={enProceso} />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6 lg:py-10">
        <div className="flex items-end justify-between gap-3">
          <h1 className="text-[34px] leading-none font-bold tracking-tight text-texto">Clases</h1>
          <Link
            href="/grabar"
            className="presionable flex h-10 items-center gap-1.5 rounded-full bg-rojo px-4 text-[15px] font-semibold text-white"
          >
            <IconoMicrofono className="h-[18px] w-[18px]" />
            Grabar
          </Link>
        </div>

        {filas.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-[28px] bg-superficie px-6 py-12 text-center shadow-tarjeta">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-rojo-suave text-rojo">
              <IconoMicrofono className="h-7 w-7" />
            </span>
            <p className="text-[17px] font-semibold text-texto">Todavía no grabas clases</p>
            <p className="max-w-xs text-[15px] text-texto-2">
              Cuando estés en clase, abre el inicio y toca “Grabar esta clase”. La transcripción
              aparece aquí.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-borde/80 overflow-hidden rounded-[20px] bg-superficie shadow-tarjeta">
            {filas.map((g) => {
              const curso = g.course_id ? cursos.get(g.course_id) : undefined;
              const estado = estadoVisible(g, g.recording_parts);
              const minutos = minutosGrabados(g.recording_parts);
              return (
                <li key={g.id}>
                  <Link
                    href={`/grabaciones/${g.id}`}
                    className="presionable flex items-center gap-3 px-4 py-3.5 hover:bg-superficie-2/60"
                  >
                    <span
                      aria-hidden
                      className="h-9 w-1 shrink-0 rounded-full"
                      style={{ backgroundColor: curso ? colorRamo(curso) : "var(--texto-3)" }}
                    />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[16px] font-medium text-texto">{g.title}</span>
                      <span className="truncate text-[13px] text-texto-2 capitalize">
                        {fechaEntrega(g.started_at)}
                        {minutos > 0 ? ` · ${textoDuracion(minutos)}` : ""}
                      </span>
                    </span>
                    <PastillaEstado estado={estado} />
                    <IconoChevron className="h-4 w-4 shrink-0 text-texto-3" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
