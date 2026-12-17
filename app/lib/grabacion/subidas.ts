"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  borrarGrabacion,
  borrarParte,
  grabacionesLocales,
  guardarGrabacion,
  partesLocales,
  type GrabacionLocal,
} from "./almacen";

export const BUCKET = "grabaciones";

/** Extension del archivo segun el formato que entrega el navegador. */
export function extension(mime: string): string {
  const base = mime.split(";")[0].trim();
  if (base === "audio/mp4" || base === "audio/aac") return "m4a";
  if (base === "audio/webm") return "webm";
  if (base === "audio/ogg") return "ogg";
  return "audio";
}

export function rutaParte(
  userId: string,
  recordingId: string,
  idx: number,
  mime: string,
): string {
  return `${userId}/${recordingId}/${String(idx).padStart(3, "0")}.${extension(mime)}`;
}

const DUPLICADO = "23505";

async function asegurarFila(
  sb: SupabaseClient,
  userId: string,
  g: GrabacionLocal,
): Promise<boolean> {
  if (g.creada) return true;
  const { error } = await sb.from("recordings").insert({
    id: g.id,
    user_id: userId,
    title: g.title,
    course_id: g.courseId,
    calendar_google_id: g.calendarGoogleId,
    started_at: g.startedAt,
    status: "grabando",
  });
  if (error && error.code !== DUPLICADO) return false;
  await guardarGrabacion({ ...g, creada: true });
  return true;
}

/** Pide a la nube que empiece a transcribir lo que ya subio. */
export function avisarTranscripcion(sb: SupabaseClient) {
  sb.functions.invoke("transcribir", { body: {} }).catch(() => {});
}

let cola: Promise<unknown> = Promise.resolve();

/**
 * Sube todo lo que quedo en el telefono y cierra las grabaciones que el
 * usuario ya detuvo. Devuelve cuantas partes siguen pendientes. Las pasadas
 * se hacen de a una, en orden: una llamada nueva espera a la anterior y
 * despues revisa de nuevo (asi no se pierde una parte recien guardada).
 */
export function subirPendientes(
  sb: SupabaseClient,
  userId: string,
): Promise<number> {
  const siguiente = cola.then(() => pasada(sb, userId));
  cola = siguiente.catch(() => {});
  return siguiente;
}

async function pasada(sb: SupabaseClient, userId: string): Promise<number> {
  const grabaciones = new Map(
    (await grabacionesLocales()).map((g) => [g.id, g]),
  );
  const creadas = new Set<string>();
  for (const g of grabaciones.values()) {
    if (await asegurarFila(sb, userId, g)) creadas.add(g.id);
  }

  let subidas = 0;
  const partes = (await partesLocales()).sort((a, b) => a.idx - b.idx);
  for (const p of partes) {
    // Sin la fila de la grabacion, la base no acepta la parte.
    if (grabaciones.has(p.recordingId) && !creadas.has(p.recordingId)) continue;
    const { error: errSubida } = await sb.storage
      .from(BUCKET)
      .upload(p.path, p.blob, { contentType: p.mime, upsert: false });
    // Si ya estaba arriba (un intento anterior que no alcanzo a borrar la
    // copia local), se sigue igual.
    const yaEstaba =
      errSubida &&
      /exists|duplicate/i.test(`${errSubida.message} ${"statusCode" in errSubida ? errSubida.statusCode : ""}`);
    if (errSubida && !yaEstaba) continue;

    const { error: errFila } = await sb.from("recording_parts").insert({
      recording_id: p.recordingId,
      idx: p.idx,
      user_id: userId,
      storage_path: p.path,
      mime_type: p.mime,
      size_bytes: p.blob.size,
      duration_s: Math.round(p.durationS * 10) / 10,
    });
    if (errFila && errFila.code !== DUPLICADO) continue;
    await borrarParte(p.path);
    subidas++;
  }
  if (subidas > 0) avisarTranscripcion(sb);

  const quedan = await partesLocales();
  for (const g of grabaciones.values()) {
    if (!g.detenida || !creadas.has(g.id)) continue;
    if (quedan.some((p) => p.recordingId === g.id)) continue;
    const { error } = await sb
      .from("recordings")
      .update({ status: "subida", ended_at: g.endedAt ?? new Date().toISOString() })
      .eq("id", g.id);
    if (!error) {
      await borrarGrabacion(g.id);
      avisarTranscripcion(sb);
    }
  }
  return quedan.length;
}
