// Publica en Supabase lo leido de Canvas y del calendario, con la misma
// logica que worker/supabase.py: upsert del ramo y sus hijas, poda de lo
// que ya no esta, y `inicial` solo en la primera publicacion de un ramo.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { type CursoCanvas, FUENTES_ARCHIVOS_NUBE, rol, type Snapshot } from "./canvas.ts";
import type { FilaEvento } from "./calendario.ts";

const TABLAS_HIJAS = ["announcements", "assignments", "modules", "module_items", "files"] as const;
const TABLAS_CON_INICIAL = new Set(["announcements", "assignments", "files"]);

function revisar(error: { message: string } | null, donde: string) {
  if (error) throw new Error(`Supabase en ${donde}: ${error.message}`);
}

/**
 * Agrega los ramos nuevos (con el nombre de Canvas) y marca cuales siguen
 * activos. A los ramos que ya existian no se les cambia el nombre ni el
 * orden: pueden venir de ramos.yaml con nombres elegidos a mano.
 * Devuelve los ramos visibles y activos, que son los que se sincronizan.
 */
export async function publicarCursos(
  sb: SupabaseClient,
  userId: string,
  base: string,
  activos: CursoCanvas[],
): Promise<{ canvas_id: number; initial_published_at: string | null }[]> {
  const nuevos = activos.map((c) => ({
    user_id: userId,
    canvas_id: c.id,
    name: c.name ?? c.course_code ?? `Ramo ${c.id}`,
    role: rol(c),
    canvas_url: `${base}/courses/${c.id}`,
  }));
  if (nuevos.length) {
    const { error } = await sb
      .from("courses")
      .upsert(nuevos, { onConflict: "user_id,canvas_id", ignoreDuplicates: true });
    revisar(error, "courses (nuevos)");
  }

  const idsActivos = activos.map((c) => c.id);
  // Rol al dia (alguien puede pasar a ser ayudante) y activo = true.
  for (const c of activos) {
    const { error } = await sb
      .from("courses")
      .update({ role: rol(c), activo: true, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("canvas_id", c.id);
    revisar(error, "courses (activo)");
  }
  let inactivos = sb.from("courses").update({ activo: false }).eq("user_id", userId);
  if (idsActivos.length) inactivos = inactivos.not("canvas_id", "in", `(${idsActivos.join(",")})`);
  revisar((await inactivos).error, "courses (inactivos)");

  const { data, error } = await sb
    .from("courses")
    .select("canvas_id, initial_published_at")
    .eq("user_id", userId)
    .eq("visible", true)
    .eq("activo", true);
  revisar(error, "courses (leer)");
  return data ?? [];
}

export async function publicarCurso(
  sb: SupabaseClient,
  userId: string,
  cid: number,
  snap: Snapshot,
  primeraVez: boolean,
): Promise<Record<string, number>> {
  const conteos: Record<string, number> = {};
  for (const tabla of TABLAS_HIJAS) {
    const crudas = snap[tabla] as { canvas_id: number }[];
    const filas = crudas.map((f) => ({
      ...f,
      user_id: userId,
      ...(primeraVez && TABLAS_CON_INICIAL.has(tabla) ? { inicial: true } : {}),
    }));
    if (filas.length) {
      const { error } = await sb.from(tabla).upsert(filas, { onConflict: "user_id,canvas_id" });
      revisar(error, tabla);
    }
    let poda = sb.from(tabla).delete().eq("user_id", userId).eq("course_id", cid);
    if (crudas.length) poda = poda.not("canvas_id", "in", `(${crudas.map((f) => f.canvas_id).join(",")})`);
    if (tabla === "files") poda = poda.in("source", [...FUENTES_ARCHIVOS_NUBE]);
    revisar((await poda).error, `${tabla} (poda)`);
    conteos[tabla] = filas.length;
  }

  if (primeraVez) {
    const { error } = await sb
      .from("courses")
      .update({ initial_published_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("canvas_id", cid)
      .is("initial_published_at", null);
    revisar(error, "courses (publicado)");
  }
  return conteos;
}

export async function publicarEventos(
  sb: SupabaseClient,
  userId: string,
  filas: FilaEvento[],
  desde: Date,
  hasta: Date,
): Promise<number> {
  if (filas.length) {
    const { error } = await sb
      .from("calendar_events")
      .upsert(
        filas.map((f) => ({ ...f, user_id: userId, updated_at: new Date().toISOString() })),
        { onConflict: "user_id,google_id" },
      );
    revisar(error, "calendar_events");
  }
  let poda = sb
    .from("calendar_events")
    .delete()
    .eq("user_id", userId)
    .gte("start_at", desde.toISOString())
    .lt("start_at", hasta.toISOString());
  if (filas.length) {
    const ids = filas.map((f) => `"${f.google_id.replaceAll('"', "")}"`).join(",");
    poda = poda.not("google_id", "in", `(${ids})`);
  }
  revisar((await poda).error, "calendar_events (poda)");
  return filas.length;
}
