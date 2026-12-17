import { AjustesFormulario } from "@/components/AjustesFormulario";
import { Encabezado } from "@/components/Encabezado";
import { COLUMNAS_CONFIG_SYNC, type ConfigSync } from "@/lib/sincronizacion";
import { createClient } from "@/lib/supabase/server";
import type { CorridaTrabajador, Curso } from "@/lib/tipos";

export default async function PaginaAjustes() {
  const supabase = await createClient();
  const [configRes, cursosRes, corridaRes, avisosRes] = await Promise.all([
    supabase.from("sync_config").select(COLUMNAS_CONFIG_SYNC).maybeSingle(),
    supabase
      .from("courses")
      .select("*")
      .order("position", { ascending: true, nullsFirst: false })
      .order("name", { ascending: true }),
    supabase
      .from("worker_runs")
      .select("*")
      .not("finished_at", "is", null)
      .order("finished_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("avisos_preferencias").select("clases, anuncios, entregas").maybeSingle(),
  ]);

  const cursos = ((cursosRes.data ?? []) as Curso[]).filter((c) => c.activo !== false);

  return (
    <>
      <Encabezado />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-6 lg:py-10">
        <h1 className="text-[34px] leading-none font-bold tracking-tight text-texto">Ajustes</h1>
        <AjustesFormulario
          config={configRes.error ? null : ((configRes.data ?? null) as ConfigSync | null)}
          faltaMigracion={Boolean(configRes.error)}
          cursos={cursos.map((c) => ({ canvas_id: c.canvas_id, name: c.name, visible: c.visible !== false }))}
          corrida={(corridaRes.data ?? null) as CorridaTrabajador | null}
          preferenciasAvisos={avisosRes.error ? null : (avisosRes.data ?? null)}
        />
      </main>
    </>
  );
}
