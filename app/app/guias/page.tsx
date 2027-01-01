import Link from "next/link";
import { Encabezado } from "@/components/Encabezado";
import { COLUMNAS_GUIA, FilaGuia, type GuiaResumen } from "@/components/FilaGuia";
import { IconoGuia } from "@/components/Iconos";
import { MensajeError } from "@/components/MensajeError";
import { SegmentosEnlace } from "@/components/Segmentos";
import { colorRamo } from "@/lib/colores";
import { createClient } from "@/lib/supabase/server";
import type { Curso } from "@/lib/tipos";

export default async function PaginaGuias() {
  const supabase = await createClient();
  const ahora = new Date();
  const [guiasRes, cursosRes] = await Promise.all([
    supabase.from("guides").select(COLUMNAS_GUIA).order("updated_at", { ascending: false }).limit(200),
    supabase.from("courses").select("canvas_id, name, position"),
  ]);
  if (guiasRes.error) {
    console.error("Error de Supabase cargando guias:", guiasRes.error.message);
    return <MensajeError mensaje="No se pudieron cargar tus guías." />;
  }
  const guias = (guiasRes.data ?? []) as GuiaResumen[];
  const cursos = new Map(
    ((cursosRes.data ?? []) as Pick<Curso, "canvas_id" | "name" | "position">[]).map((c) => [c.canvas_id, c]),
  );

  return (
    <>
      <Encabezado />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6 lg:py-10">
        <h1 className="flex h-10 items-center text-[34px] leading-none font-bold tracking-tight text-texto">Guías</h1>
        <SegmentosEnlace
          opciones={[
            { href: "/grabaciones", etiqueta: "Clases", activa: false },
            { href: "/guias", etiqueta: "Guías", activa: true },
          ]}
        />
        {guias.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-[28px] bg-superficie px-6 py-12 text-center shadow-tarjeta">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-acento-suave text-acento">
              <IconoGuia className="h-7 w-7" />
            </span>
            <p className="text-[17px] font-semibold text-texto">Todavía no tienes guías</p>
            <p className="max-w-xs text-[15px] text-texto-2">
              Conecta Claude y pídele una guía de cualquier ramo. La arma con tus clases y tu material, y queda aquí.
            </p>
            <Link href="/ajustes#claude" className="presionable flex h-11 items-center rounded-full bg-acento px-5 text-[15px] font-semibold text-white">
              Conectar Claude
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-borde/80 overflow-hidden rounded-[20px] bg-superficie shadow-tarjeta">
            {guias.map((g) => {
              const curso = g.course_id ? cursos.get(g.course_id) : undefined;
              return (
                <FilaGuia key={g.id} guia={g} ahora={ahora} nombreRamo={curso?.name} color={curso ? colorRamo(curso) : undefined} />
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
