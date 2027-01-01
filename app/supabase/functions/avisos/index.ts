// Edge function `avisos`: notificaciones push al celular.
//
// - pg_cron la llama cada 5 minutos (solo si hay alguien suscrito) y manda
//   lo que toque: la clase que empieza, anuncios nuevos de Canvas y entregas
//   o pruebas a menos de 24 horas. Cada aviso se manda una sola vez.
// - La app la llama con la sesion del usuario para pedir la clave publica
//   VAPID ({accion: "clave"}) o mandarse un aviso de prueba ({accion: "probar"}).
//
// El par de claves VAPID se crea aqui la primera vez y queda en la tabla
// push_vapid, que solo puede leer la service key.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { autorizar, clienteAdmin, CORS, respuesta, sanitizar } from "../_shared/acceso.ts";
import { type Aviso, elegirAvisos, mensajePush, type Preferencias } from "../_shared/avisos.ts";
import { type ClavesVapid, enviar, generarClavesVapid, type Suscripcion } from "../_shared/webpush.ts";

const APP = Deno.env.get("APP_URL") ?? "https://better-canvas-umber.vercel.app";
const CONTACTO = Deno.env.get("AVISOS_CONTACTO") ?? APP;
const MAX_POR_CORRIDA = 8;
const PREFERENCIAS_BASE: Preferencias = { clases: true, anuncios: true, entregas: true };

async function clavesVapid(sb: SupabaseClient): Promise<ClavesVapid> {
  const { data } = await sb.from("push_vapid").select("publica, privada").eq("id", 1).maybeSingle();
  if (data) return data as ClavesVapid;
  const nuevas = await generarClavesVapid();
  await sb.from("push_vapid").upsert({ id: 1, ...nuevas }, { onConflict: "id", ignoreDuplicates: true });
  // Si otra llamada la creo al mismo tiempo, gana la que quedo guardada.
  const { data: guardada, error } = await sb.from("push_vapid").select("publica, privada").eq("id", 1)
    .single();
  if (error || !guardada) throw new Error(`no se pudo guardar la clave VAPID: ${error?.message}`);
  return guardada as ClavesVapid;
}

async function mandar(sb: SupabaseClient, subs: Suscripcion[], avisos: Aviso[], claves: ClavesVapid) {
  let enviados = 0;
  const vencidas = new Set<string>();
  for (const aviso of avisos) {
    for (const sub of subs) {
      if (vencidas.has(sub.endpoint)) continue;
      try {
        const r = await enviar(sub, mensajePush(aviso, APP), claves, CONTACTO);
        if (r === "ok") enviados++;
        if (r === "vencida") vencidas.add(sub.endpoint);
      } catch (e) {
        console.error("push", sanitizar(String(e)));
      }
    }
  }
  if (vencidas.size) await sb.from("push_suscripciones").delete().in("endpoint", [...vencidas]);
  return enviados;
}

async function avisosDeUsuario(sb: SupabaseClient, userId: string, ahora: Date): Promise<Aviso[]> {
  const t = ahora.getTime();
  const iso = (ms: number) => new Date(t + ms).toISOString();
  const H = 3_600_000;
  const [pref, cursos, eventos, anuncios, entregas, fechasDichas, guias] = await Promise.all([
    sb.from("avisos_preferencias").select("clases, anuncios, entregas").eq("user_id", userId).maybeSingle(),
    sb.from("courses").select("canvas_id, name, visible, activo").eq("user_id", userId),
    sb.from("calendar_events").select("google_id, title, start_at, all_day, kind").eq("user_id", userId)
      .gte("start_at", iso(-0.25 * H)).lte("start_at", iso(25 * H)),
    sb.from("announcements").select("canvas_id, course_id, title, inicial, first_seen_at").eq(
      "user_id",
      userId,
    )
      .eq("inicial", false).gte("first_seen_at", iso(-12 * H)),
    sb.from("assignments").select("canvas_id, course_id, name, canvas_due_at").eq("user_id", userId)
      .eq("entregada", false).gt("canvas_due_at", iso(0)).lte("canvas_due_at", iso(24 * H)),
    sb.from("class_moments").select("recording_id, n, course_id, titulo, fecha, inicio_s").eq(
      "user_id",
      userId,
    )
      .eq("tipo", "fecha").gte("fecha", iso(0).slice(0, 10)).lte("fecha", iso(48 * H).slice(0, 10)),
    sb.from("guides").select("id, title, created_at").eq("user_id", userId).gte("created_at", iso(-12 * H)),
  ]);
  const ramos = new Map<number, string>();
  for (const c of cursos.data ?? []) {
    if (c.visible !== false && c.activo !== false) ramos.set(c.canvas_id, c.name);
  }
  return elegirAvisos(
    {
      preferencias: (pref.data as Preferencias | null) ?? PREFERENCIAS_BASE,
      eventos: eventos.data ?? [],
      anuncios: anuncios.data ?? [],
      entregas: entregas.data ?? [],
      fechasDichas: fechasDichas.data ?? [],
      guias: guias.data ?? [],
      ramos,
    },
    ahora,
  );
}

async function suscripciones(sb: SupabaseClient, userId?: string) {
  let q = sb.from("push_suscripciones").select("user_id, endpoint, p256dh, auth");
  if (userId) q = q.eq("user_id", userId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const porUsuario = new Map<string, Suscripcion[]>();
  for (const s of data ?? []) {
    const lista = porUsuario.get(s.user_id) ?? [];
    lista.push({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth });
    porUsuario.set(s.user_id, lista);
  }
  return porUsuario;
}

async function corridaProgramada(sb: SupabaseClient) {
  const ahora = new Date();
  const porUsuario = await suscripciones(sb);
  if (porUsuario.size === 0) return { usuarios: 0, enviados: 0 };
  const claves = await clavesVapid(sb);
  let enviados = 0;
  for (const [userId, subs] of porUsuario) {
    const todos = await avisosDeUsuario(sb, userId, ahora);
    if (todos.length === 0) continue;
    // El tope va despues de quitar lo ya enviado: si no, con mas de 8 avisos
    // vigentes los ultimos no saldrian nunca.
    const { data: previos } = await sb.from("avisos_enviados").select("clave").eq("user_id", userId)
      .in("clave", todos.map((a) => a.clave));
    const yaEnviados = new Set((previos ?? []).map((x) => x.clave));
    const candidatos = todos.filter((a) => !yaEnviados.has(a.clave)).slice(0, MAX_POR_CORRIDA);
    if (candidatos.length === 0) continue;
    // Se marca antes de enviar: solo salen los que no estaban marcados.
    const { data: nuevos, error } = await sb
      .from("avisos_enviados")
      .upsert(candidatos.map((a) => ({ user_id: userId, clave: a.clave })), {
        onConflict: "user_id,clave",
        ignoreDuplicates: true,
      })
      .select("clave");
    if (error) {
      console.error("avisos_enviados", error.message);
      continue;
    }
    const marcados = new Set((nuevos ?? []).map((n) => n.clave));
    enviados += await mandar(sb, subs, candidatos.filter((a) => marcados.has(a.clave)), claves);
  }
  // Limpieza: lo enviado hace mas de 30 dias ya no puede repetirse.
  await sb.from("avisos_enviados").delete().lt(
    "enviado_at",
    new Date(ahora.getTime() - 30 * 86_400_000).toISOString(),
  );
  return { usuarios: porUsuario.size, enviados };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const sb = clienteAdmin();
  const llamador = await autorizar(req, sb);
  if (!llamador) return respuesta({ error: "no autorizado" }, 401);

  try {
    if (llamador.tipo === "cron") return respuesta(await corridaProgramada(sb));

    const cuerpo = await req.json().catch(() => ({}));
    if (cuerpo?.accion === "clave") {
      const claves = await clavesVapid(sb);
      return respuesta({ publica: claves.publica });
    }
    if (cuerpo?.accion === "probar") {
      const subs = (await suscripciones(sb, llamador.userId)).get(llamador.userId) ?? [];
      if (subs.length === 0) return respuesta({ error: "Este usuario no tiene avisos activados." }, 400);
      const enviados = await mandar(
        sb,
        subs,
        [{
          clave: "prueba",
          titulo: "Avisos activados",
          cuerpo: "Así te van a llegar los avisos de Better Canvas.",
          url: "/ajustes",
        }],
        await clavesVapid(sb),
      );
      return respuesta({ ok: enviados > 0, enviados });
    }
    return respuesta({ error: "accion desconocida" }, 400);
  } catch (e) {
    return respuesta({ error: sanitizar(String(e)) }, 500);
  }
});
