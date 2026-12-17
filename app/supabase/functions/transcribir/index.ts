// Edge function `transcribir`: toma partes de grabaciones pendientes, las
// transcribe con Gemini de a una y, cuando una grabacion ya subio todas sus
// partes y todas estan transcritas, arma la transcripcion completa.
//
// La llama la app al terminar cada parte y al detener la grabacion (solo
// para sus propias partes), y pg_cron cada 2 minutos para retomar lo que
// haya quedado pendiente. Responde altiro y sigue trabajando en segundo
// plano, dentro del limite de tiempo de la funcion.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { autorizar, clienteAdmin, CORS, respuesta, sanitizar } from "../_shared/acceso.ts";
import { ErrorGemini, MODELO_POR_DEFECTO, transcribir, unirPartes } from "../_shared/gemini.ts";

// Global del runtime de Supabase Edge Functions.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const MAX_INTENTOS = 3;
/** No se empieza otra parte si ya pasaron estos segundos (la funcion
 * gratuita tiene ~150 s de reloj y un pedido a Gemini puede tomar ~60 s). */
const PRESUPUESTO_S = 70;

type Parte = {
  recording_id: string;
  idx: number;
  user_id: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  duration_s: number;
  attempts: number;
};

async function procesarParte(sb: SupabaseClient, p: Parte, clave: string, modelo: string) {
  try {
    const { data: blob, error } = await sb.storage.from("grabaciones").download(p.storage_path);
    if (error || !blob) {
      throw new ErrorGemini(`no se pudo bajar el audio: ${error?.message ?? "vacio"}`, true);
    }
    const audio = new Uint8Array(await blob.arrayBuffer());
    const { texto, finishReason } = await transcribir(
      audio,
      p.mime_type,
      p.idx,
      Number(p.duration_s) / 60,
      clave,
      modelo,
    );
    await sb
      .from("recording_parts")
      .update({ status: "transcrita", transcript: texto, finish_reason: finishReason, last_error: null })
      .eq("recording_id", p.recording_id)
      .eq("idx", p.idx);
  } catch (e) {
    const reintentable = !(e instanceof ErrorGemini) || e.reintentable;
    const mensaje = sanitizar(e instanceof Error ? e.message : String(e));
    console.error(`parte ${p.recording_id}/${p.idx}:`, mensaje);
    await sb
      .from("recording_parts")
      .update({
        status: "error",
        last_error: mensaje,
        // Un error que no se arregla reintentando agota los intentos altiro.
        ...(reintentable ? {} : { attempts: MAX_INTENTOS }),
      })
      .eq("recording_id", p.recording_id)
      .eq("idx", p.idx);
  }
}

/** Cierra las grabaciones ya subidas: transcrita si todas sus partes lo
 * estan, error si alguna agoto sus intentos. */
async function cerrarGrabaciones(sb: SupabaseClient, userId: string | null) {
  let q = sb.from("recordings").select("id").eq("status", "subida");
  if (userId) q = q.eq("user_id", userId);
  const { data: grabaciones } = await q;
  for (const g of grabaciones ?? []) {
    const { data: partes } = await sb
      .from("recording_parts")
      .select("idx, duration_s, transcript, status, attempts")
      .eq("recording_id", g.id);
    if (!partes || partes.length === 0) continue;
    if (partes.every((p) => p.status === "transcrita")) {
      await sb
        .from("recordings")
        .update({ status: "transcrita", transcript: unirPartes(partes) })
        .eq("id", g.id)
        .eq("status", "subida");
    } else if (partes.some((p) => p.status === "error" && p.attempts >= MAX_INTENTOS)) {
      await sb.from("recordings").update({ status: "error" }).eq("id", g.id).eq("status", "subida");
    }
  }
}

async function trabajar(sb: SupabaseClient, userId: string | null) {
  const clave = Deno.env.get("GEMINI_API_KEY");
  const modelo = Deno.env.get("GEMINI_MODEL") || MODELO_POR_DEFECTO;
  const inicio = Date.now();
  if (clave) {
    while ((Date.now() - inicio) / 1000 < PRESUPUESTO_S) {
      const { data, error } = await sb.rpc("tomar_parte_pendiente", {
        p_user_id: userId,
        p_max_intentos: MAX_INTENTOS,
      });
      if (error) {
        console.error("tomar_parte_pendiente:", error.message);
        break;
      }
      const parte = (data as Parte[] | null)?.[0];
      if (!parte) break;
      await procesarParte(sb, parte, clave, modelo);
    }
  } else {
    console.warn("Falta el secreto GEMINI_API_KEY: las partes quedan pendientes.");
  }
  await cerrarGrabaciones(sb, userId);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return respuesta({ error: "usa POST" }, 405);

  const sb = clienteAdmin();
  const llamador = await autorizar(req, sb);
  if (!llamador) return respuesta({ error: "no autorizado" }, 401);

  const userId = llamador.tipo === "usuario" ? llamador.userId : null;
  EdgeRuntime.waitUntil(
    trabajar(sb, userId).catch((e) => console.error("transcribir:", sanitizar(String(e)))),
  );
  return respuesta({ ok: true, gemini: Boolean(Deno.env.get("GEMINI_API_KEY")) }, 202);
});
