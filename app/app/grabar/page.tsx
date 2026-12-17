import { redirect } from "next/navigation";
import { Grabadora } from "@/components/Grabadora";
import { colorRamo } from "@/lib/colores";
import { momentoClase } from "@/lib/clases";
import { MS_POR_DIA } from "@/lib/fechas";
import { COLUMNAS_EVENTO, hora, ramoDeEvento, type EventoResumen } from "@/lib/horario";
import { createClient } from "@/lib/supabase/server";
import type { Curso } from "@/lib/tipos";

/**
 * Pantalla de grabacion. Con ?evento=<id> graba esa clase del horario; sin
 * el, usa la clase de este momento si hay una, o una grabacion suelta.
 */
export default async function PaginaGrabar({
  searchParams,
}: {
  searchParams: Promise<{ evento?: string }>;
}) {
  const { evento } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) redirect("/login");

  const ahora = new Date();
  const [eventoRes, eventosRes, cursosRes] = await Promise.all([
    evento
      ? supabase
          .from("calendar_events")
          .select(COLUMNAS_EVENTO)
          .eq("google_id", evento)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    evento
      ? Promise.resolve({ data: [] })
      : supabase
          .from("calendar_events")
          .select(COLUMNAS_EVENTO)
          .gte("start_at", new Date(ahora.getTime() - MS_POR_DIA).toISOString())
          .lte("start_at", new Date(ahora.getTime() + MS_POR_DIA).toISOString()),
    supabase.from("courses").select("*"),
  ]);

  let clase = (eventoRes.data ?? null) as EventoResumen | null;
  if (!clase) {
    const m = momentoClase((eventosRes.data ?? []) as EventoResumen[], ahora);
    if (m.tipo === "ahora" || m.tipo === "pronto") clase = m.clase;
  }
  const cursos = (cursosRes.data ?? []) as Curso[];
  const curso = clase ? ramoDeEvento(clase.title, cursos) : null;

  return (
    <Grabadora
      userId={userId}
      titulo={clase?.title || "Clase sin horario"}
      subtitulo={
        clase
          ? [curso && curso.name !== clase.title ? curso.name : null, clase.location, `${hora(clase.start_at)}–${hora(clase.end_at)}`]
              .filter(Boolean)
              .join(" · ")
          : "Se guardará en tus clases grabadas"
      }
      color={curso ? colorRamo(curso) : undefined}
      courseId={curso?.canvas_id ?? null}
      calendarGoogleId={clase?.google_id ?? null}
    />
  );
}
