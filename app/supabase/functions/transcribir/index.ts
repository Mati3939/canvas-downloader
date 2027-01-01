// Edge function `transcribir`: todo lo que pasa con una clase despues de
// grabarla.
//
// 1. Transcribe las partes pendientes, de a una, con Gemini Transcribe.
// 2. Cuando estan todas, arma los tramos de la clase (lo que se lee, se
//    busca y se toca para escuchar).
// 3. Saca el resumen, los temas, lo importante y las fechas, y descarta lo
//    que no este respaldado por una cita de la transcripcion.
// 4. Borra el audio que ya cumplio su plazo, salvo el que se pidio guardar.
//
// La llama la app al terminar cada parte y al detener la grabacion (solo
// para lo propio), y pg_cron cada 2 minutos para retomar lo que haya quedado
// pendiente. Responde altiro y sigue trabajando en segundo plano, dentro del
// limite de tiempo de la funcion.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { autorizar, clienteAdmin, CORS, respuesta, sanitizar } from "../_shared/acceso.ts";
import {
  comprobar,
  ESQUEMA_ANALISIS,
  instruccionesAnalisis,
  type RespuestaAnalisis,
  textoParaAnalisis,
} from "../_shared/analisis.ts";
import { ErrorGemini, pedirJson, transcribir } from "../_shared/gemini.ts";
import { textoDeTramos, type Tramo, unirPartes, vocabularioDelRamo } from "../_shared/tramos.ts";

// Global del runtime de Supabase Edge Functions.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const MAX_INTENTOS = 3;
/** No se empieza otro trabajo si ya pasaron estos segundos (la funcion
 * gratuita tiene ~150 s de reloj y un pedido a Gemini puede tomar ~60 s). */
const PRESUPUESTO_S = 60;
/** Dias que se guarda el audio (el mismo plazo del cron en la 0006). */
const DIAS_AUDIO = 21;

type Parte = {
  recording_id: string;
  idx: number;
  user_id: string;
  storage_path: string;
  mime_type: string;
};
type Clase = { id: string; user_id: string; course_id: number | null; started_at: string };

const mensajeDe = (e: unknown) => sanitizar(e instanceof Error ? e.message : String(e));

// ------------------------------------------------------------------ 1. transcribir

/** Terminos del ramo de esta clase, para que se escriban bien. */
async function vocabulario(sb: SupabaseClient, p: Parte, cache: Map<string, string[]>) {
  const guardado = cache.get(p.recording_id);
  if (guardado) return guardado;
  let terminos: string[] = [];
  const { data: clase } = await sb.from("recordings").select("course_id").eq("id", p.recording_id)
    .maybeSingle();
  if (clase?.course_id) {
    const deRamo = (tabla: string, col: string) =>
      sb.from(tabla).select(col).eq("user_id", p.user_id).eq("course_id", clase.course_id).limit(400);
    const [ramo, modulos, items, tareas] = await Promise.all([
      sb.from("courses").select("name").eq("user_id", p.user_id).eq("canvas_id", clase.course_id)
        .maybeSingle(),
      deRamo("modules", "name"),
      deRamo("module_items", "title"),
      deRamo("assignments", "name"),
    ]);
    const textos = [modulos, items, tareas].flatMap((r) =>
      ((r.data ?? []) as unknown as Record<string, string>[]).map((f) => f.name ?? f.title ?? "")
    );
    terminos = vocabularioDelRamo(ramo.data?.name ?? "", textos);
  }
  cache.set(p.recording_id, terminos);
  return terminos;
}

async function procesarParte(sb: SupabaseClient, p: Parte, clave: string, cache: Map<string, string[]>) {
  try {
    const { data: blob, error } = await sb.storage.from("grabaciones").download(p.storage_path);
    if (error || !blob) {
      throw new ErrorGemini(`no se pudo bajar el audio: ${error?.message ?? "vacio"}`, true);
    }
    const { tramos, origen } = await transcribir(
      new Uint8Array(await blob.arrayBuffer()),
      p.mime_type,
      clave,
      await vocabulario(sb, p, cache),
    );
    const { error: e2 } = await sb
      .from("recording_parts")
      .update({
        status: "transcrita",
        segments: tramos,
        transcript: textoDeTramos(tramos),
        finish_reason: origen,
        last_error: null,
      })
      .eq("recording_id", p.recording_id)
      .eq("idx", p.idx);
    if (e2) throw new Error(`no se pudo guardar la transcripcion: ${e2.message}`);
  } catch (e) {
    const reintentable = !(e instanceof ErrorGemini) || e.reintentable;
    console.error(`parte ${p.recording_id}/${p.idx}:`, mensajeDe(e));
    await sb
      .from("recording_parts")
      .update({
        status: "error",
        last_error: mensajeDe(e),
        // Un error que no se arregla reintentando agota los intentos altiro.
        ...(reintentable ? {} : { attempts: MAX_INTENTOS }),
      })
      .eq("recording_id", p.recording_id)
      .eq("idx", p.idx);
  }
}

// ------------------------------------------------------------------ 2. cerrar

/** Cierra las clases ya subidas: transcrita si todas sus partes lo estan,
 * error si alguna agoto sus intentos. */
async function cerrarClases(sb: SupabaseClient, userId: string | null) {
  let q = sb.from("recordings").select("id, user_id").eq("status", "subida");
  if (userId) q = q.eq("user_id", userId);
  const { data: clases } = await q;
  for (const g of clases ?? []) {
    const { data: partes } = await sb
      .from("recording_parts")
      .select("idx, duration_s, transcript, segments, status, attempts")
      .eq("recording_id", g.id);
    if (!partes || partes.length === 0) continue;
    if (partes.every((p) => p.status === "transcrita")) {
      const tramos = unirPartes(partes);
      const { error } = await sb.from("transcript_segments").upsert(
        tramos.map((t, n) => ({
          recording_id: g.id,
          n,
          user_id: g.user_id,
          inicio_s: t.inicio,
          hablante: t.hablante,
          texto: t.texto,
        })),
        { onConflict: "recording_id,n" },
      );
      if (error) {
        console.error(`tramos ${g.id}:`, error.message);
        continue;
      }
      await sb
        .from("recordings")
        .update({ status: "transcrita", transcript: textoDeTramos(tramos), analisis_estado: "pendiente" })
        .eq("id", g.id)
        .eq("status", "subida");
    } else if (partes.some((p) => p.status === "error" && p.attempts >= MAX_INTENTOS)) {
      await sb.from("recordings").update({ status: "error" }).eq("id", g.id).eq("status", "subida");
    }
  }
}

// ------------------------------------------------------------------ 3. resumen

/** Una clase de menos palabras que esto no tiene nada que resumir. */
const MIN_PALABRAS = 80;

async function analizar(sb: SupabaseClient, clase: Clase, clave: string) {
  try {
    const [{ data: filas, error }, { data: ramo }] = await Promise.all([
      sb.from("transcript_segments").select("inicio_s, hablante, texto").eq("recording_id", clase.id).order(
        "n",
      )
        .limit(5000),
      clase.course_id
        ? sb.from("courses").select("name").eq("user_id", clase.user_id).eq("canvas_id", clase.course_id)
          .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    if (error) throw new Error(error.message);
    const tramos: Tramo[] = (filas ?? []).map((f) => ({
      inicio: Number(f.inicio_s),
      hablante: f.hablante,
      texto: f.texto,
    }));
    const inicio = new Date(clase.started_at);
    const palabras = tramos.reduce((s, t) => s + t.texto.split(/\s+/).length, 0);
    const { resumen, momentos, descartados } = palabras < MIN_PALABRAS
      ? { resumen: "", momentos: [], descartados: 0 }
      : comprobar(
        await pedirJson<RespuestaAnalisis>(
          clave,
          instruccionesAnalisis(ramo?.name ?? null, inicio),
          textoParaAnalisis(tramos),
          ESQUEMA_ANALISIS,
        ),
        tramos,
        inicio,
      );
    if (descartados) console.log(`resumen ${clase.id}: ${descartados} puntos sin cita, descartados`);

    await sb.from("class_moments").delete().eq("recording_id", clase.id);
    if (momentos.length) {
      const { error: e } = await sb.from("class_moments").insert(
        momentos.map((m, n) => ({
          ...m,
          n,
          recording_id: clase.id,
          user_id: clase.user_id,
          course_id: clase.course_id,
        })),
      );
      if (e) throw new Error(e.message);
    }
    await sb.from("recordings").update({ summary_md: resumen || null, analisis_estado: "listo" }).eq(
      "id",
      clase.id,
    );
  } catch (e) {
    console.error(`resumen ${clase.id}:`, mensajeDe(e));
    const reintentable = !(e instanceof ErrorGemini) || e.reintentable;
    await sb
      .from("recordings")
      .update({ analisis_estado: "error", ...(reintentable ? {} : { analisis_intentos: MAX_INTENTOS }) })
      .eq("id", clase.id);
  }
}

// ------------------------------------------------------------------ 4. audio viejo

async function borrarAudioViejo(sb: SupabaseClient) {
  const limite = new Date(Date.now() - DIAS_AUDIO * 86_400_000).toISOString();
  const { data: clases } = await sb
    .from("recordings")
    .select("id, recording_parts(storage_path)")
    .eq("status", "transcrita")
    .eq("conservar_audio", false)
    .is("audio_borrado_at", null)
    .lt("ended_at", limite)
    .limit(20);
  for (const c of clases ?? []) {
    const rutas = (c.recording_parts as { storage_path: string }[]).map((p) => p.storage_path);
    if (rutas.length) {
      const { error } = await sb.storage.from("grabaciones").remove(rutas);
      if (error) {
        console.error(`borrar audio ${c.id}:`, error.message);
        continue;
      }
    }
    await sb.from("recordings").update({ audio_borrado_at: new Date().toISOString() }).eq("id", c.id);
  }
}

// ------------------------------------------------------------------ todo junto

async function trabajar(sb: SupabaseClient, userId: string | null) {
  const clave = Deno.env.get("GEMINI_API_KEY");
  const inicio = Date.now();
  const quedaTiempo = () => (Date.now() - inicio) / 1000 < PRESUPUESTO_S;
  const tomar = async <T>(funcion: string): Promise<T | null> => {
    const { data, error } = await sb.rpc(funcion, { p_user_id: userId, p_max_intentos: MAX_INTENTOS });
    if (error) console.error(`${funcion}:`, error.message);
    return (data as T[] | null)?.[0] ?? null;
  };

  if (!clave) console.warn("Falta el secreto GEMINI_API_KEY: las partes quedan pendientes.");
  const cache = new Map<string, string[]>();
  while (clave && quedaTiempo()) {
    const parte = await tomar<Parte>("tomar_parte_pendiente");
    if (!parte) break;
    await procesarParte(sb, parte, clave, cache);
  }
  await cerrarClases(sb, userId);
  while (clave && quedaTiempo()) {
    const clase = await tomar<Clase>("tomar_analisis_pendiente");
    if (!clase) break;
    await analizar(sb, clase, clave);
  }
  if (!userId) await borrarAudioViejo(sb);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return respuesta({ error: "usa POST" }, 405);

  const sb = clienteAdmin();
  const llamador = await autorizar(req, sb);
  if (!llamador) return respuesta({ error: "no autorizado" }, 401);

  const userId = llamador.tipo === "usuario" ? llamador.userId : null;
  EdgeRuntime.waitUntil(
    trabajar(sb, userId).catch((e) => console.error("transcribir:", mensajeDe(e))),
  );
  return respuesta({ ok: true, gemini: Boolean(Deno.env.get("GEMINI_API_KEY")) }, 202);
});
