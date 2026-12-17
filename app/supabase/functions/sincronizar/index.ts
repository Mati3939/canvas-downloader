// Edge function `sincronizar`: lo que hacia el trabajador del PC, ahora en
// la nube. La llama pg_cron cada hora (para todos los usuarios con
// configuracion) y la app con el boton "Sincronizar ahora" (solo para quien
// la llama). Registra cada corrida en worker_runs, igual que antes.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { autorizar, clienteAdmin, CORS, respuesta, sanitizar } from "../_shared/acceso.ts";
import { CanvasApi, cursosActivos, LecturaFallida, snapshotCurso, TokenInvalido } from "../_shared/canvas.ts";
import { leerEventos, MARCA_HORARIO_POR_DEFECTO, ventana } from "../_shared/calendario.ts";
import { publicarCurso, publicarCursos, publicarEventos } from "../_shared/publicar.ts";

type Resultado = { ok: boolean; error?: string; aviso?: string; conteos?: Record<string, number> };

type Config = {
  user_id: string;
  canvas_url: string | null;
  horario_marca: string | null;
};
type Secretos = { user_id: string; canvas_token: string | null; calendario_ics_url: string | null };

async function sincronizarCanvas(
  sb: SupabaseClient,
  userId: string,
  base: string,
  token: string,
  resultados: Record<string, Resultado>,
): Promise<string> {
  const api = new CanvasApi(base, token);
  try {
    await api.objeto("/users/self");
  } catch (e) {
    if (e instanceof TokenInvalido) {
      resultados._canvas = { ok: false, error: e.message };
      return "token_invalido";
    }
    throw e;
  }

  const activos = await cursosActivos(api);
  const aSincronizar = await publicarCursos(sb, userId, api.base, activos);
  const nombre = new Map(activos.map((c) => [c.id, c.name ?? String(c.id)]));

  let estado = "ok";
  for (const curso of aSincronizar) {
    const cid = curso.canvas_id;
    const etiqueta = nombre.get(cid) ?? String(cid);
    try {
      const snap = await snapshotCurso(api, cid);
      const conteos = await publicarCurso(sb, userId, cid, snap, curso.initial_published_at === null);
      resultados[etiqueta] = { ok: true, conteos };
    } catch (e) {
      // Un ramo que falla no detiene a los demas; no se poda con datos parciales.
      const mensaje = sanitizar(e instanceof Error ? e.message : String(e));
      resultados[etiqueta] = { ok: false, error: mensaje };
      if (!(e instanceof LecturaFallida)) console.error(`ramo ${cid}:`, mensaje);
      estado = "error";
    }
  }
  return estado;
}

async function sincronizarCalendario(
  sb: SupabaseClient,
  userId: string,
  url: string,
  marca: string,
  resultados: Record<string, Resultado>,
): Promise<string> {
  const resp = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (resp.status === 404 || resp.status === 403 || resp.status === 401) {
    await resp.body?.cancel();
    resultados._calendario = {
      ok: false,
      error: `Google respondio ${resp.status}: la direccion iCal ya no es valida`,
    };
    return "direccion_invalida";
  }
  if (!resp.ok) {
    await resp.body?.cancel();
    throw new Error(`Google Calendar respondio ${resp.status}`);
  }
  const [desde, hasta] = ventana();
  const filas = leerEventos(await resp.text(), desde, hasta, marca);
  const n = await publicarEventos(sb, userId, filas, desde, hasta);
  resultados._calendario = { ok: true, conteos: { calendar_events: n } };
  return "ok";
}

async function sincronizarUsuario(sb: SupabaseClient, cfg: Config, sec: Secretos) {
  const userId = cfg.user_id;
  const { data: corrida, error } = await sb
    .from("worker_runs")
    .insert({ user_id: userId, started_at: new Date().toISOString(), summary: { origen: "nube" } })
    .select("id")
    .single();
  if (error) throw new Error(`worker_runs: ${error.message}`);

  const resultados: Record<string, Resultado> = {};
  const cambios: Record<string, string | null> = { ultimo_error: null };

  if (cfg.canvas_url && sec.canvas_token) {
    try {
      cambios.canvas_estado = await sincronizarCanvas(
        sb,
        userId,
        cfg.canvas_url,
        sec.canvas_token,
        resultados,
      );
    } catch (e) {
      const mensaje = sanitizar(e instanceof Error ? e.message : String(e));
      resultados._canvas = { ok: false, error: mensaje };
      cambios.canvas_estado = "error";
      cambios.ultimo_error = mensaje;
    }
  }
  if (sec.calendario_ics_url) {
    try {
      cambios.calendario_estado = await sincronizarCalendario(
        sb,
        userId,
        sec.calendario_ics_url,
        cfg.horario_marca || MARCA_HORARIO_POR_DEFECTO,
        resultados,
      );
    } catch (e) {
      const mensaje = sanitizar(e instanceof Error ? e.message : String(e));
      resultados._calendario = { ok: false, error: mensaje };
      cambios.calendario_estado = "error";
      cambios.ultimo_error = mensaje;
    }
  }

  const ok = Object.keys(resultados).length > 0 && Object.values(resultados).every((r) => r.ok);
  await sb
    .from("worker_runs")
    .update({ finished_at: new Date().toISOString(), ok, summary: { origen: "nube", ...resultados } })
    .eq("id", corrida.id);
  await sb.from("sync_config").update(cambios).eq("user_id", userId);
  return { ok, resultados };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return respuesta({ error: "usa POST" }, 405);

  const sb = clienteAdmin();
  const llamador = await autorizar(req, sb);
  if (!llamador) return respuesta({ error: "no autorizado" }, 401);

  let consultaConfig = sb.from("sync_config").select("user_id, canvas_url, horario_marca");
  let consultaSecretos = sb.from("sync_secrets").select("user_id, canvas_token, calendario_ics_url");
  if (llamador.tipo === "usuario") {
    consultaConfig = consultaConfig.eq("user_id", llamador.userId);
    consultaSecretos = consultaSecretos.eq("user_id", llamador.userId);
  }
  const [{ data: configs, error: e1 }, { data: secretos, error: e2 }] = await Promise.all([
    consultaConfig,
    consultaSecretos,
  ]);
  if (e1 || e2) return respuesta({ error: "no se pudo leer la configuracion" }, 500);

  const secretoPorUsuario = new Map((secretos ?? []).map((s) => [s.user_id, s as Secretos]));
  const salida: Record<string, { ok: boolean }> = {};
  for (const cfg of (configs ?? []) as Config[]) {
    const sec = secretoPorUsuario.get(cfg.user_id);
    if (!sec || (!sec.canvas_token && !sec.calendario_ics_url)) continue;
    try {
      const { ok } = await sincronizarUsuario(sb, cfg, sec);
      salida[cfg.user_id] = { ok };
    } catch (e) {
      console.error("usuario", cfg.user_id, sanitizar(e instanceof Error ? e.message : String(e)));
      salida[cfg.user_id] = { ok: false };
    }
  }

  if (llamador.tipo === "usuario") {
    const propio = salida[llamador.userId];
    return respuesta(propio ?? { ok: false, error: "falta configurar Canvas o el calendario en Ajustes" });
  }
  return respuesta({ usuarios: Object.keys(salida).length });
});
