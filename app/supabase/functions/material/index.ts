// Edge function `material`: presta por unos minutos la direccion de descarga
// de un archivo de Canvas, para que el conector de Claude pueda leer su
// texto.
//
// Es la unica funcion que acepta el token de una app conectada. El token de
// Canvas no sale de aqui: se usa para pedirle a Canvas la direccion temporal
// del archivo, y solo de archivos que ya estan en la lista del usuario.
import { autorizar, clienteAdmin, CORS, respuesta, sanitizar } from "../_shared/acceso.ts";
import { CanvasApi } from "../_shared/canvas.ts";

/** Mas grande que esto casi siempre es un video o un escaneo. */
const MAX_BYTES = 25 * 1024 * 1024;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return respuesta({ error: "usa POST" }, 405);
  const sb = clienteAdmin();
  const llamador = await autorizar(req, sb, { appsConectadas: true });
  if (llamador?.tipo !== "usuario") return respuesta({ error: "no autorizado" }, 401);

  const cuerpo = await req.json().catch(() => ({}));
  const id = Number(cuerpo?.archivo_id);
  if (!Number.isSafeInteger(id) || id <= 0) return respuesta({ error: "falta archivo_id" }, 400);

  const [{ data: archivo }, { data: cfg }, { data: sec }] = await Promise.all([
    sb.from("files").select("name, size, course_id").eq("user_id", llamador.userId).eq("canvas_id", id)
      .maybeSingle(),
    sb.from("sync_config").select("canvas_url").eq("user_id", llamador.userId).maybeSingle(),
    sb.from("sync_secrets").select("canvas_token").eq("user_id", llamador.userId).maybeSingle(),
  ]);
  if (!archivo) return respuesta({ error: "ese archivo no está en tus ramos" }, 404);
  if (archivo.size > MAX_BYTES) return respuesta({ error: "el archivo pesa más de 25 MB" }, 413);
  if (!cfg?.canvas_url || !sec?.canvas_token) return respuesta({ error: "Canvas no está conectado" }, 409);

  try {
    const api = new CanvasApi(cfg.canvas_url, sec.canvas_token);
    const f = await api.objeto<{ url?: string }>(`/courses/${archivo.course_id}/files/${id}`);
    if (!f.url?.startsWith("https://")) {
      return respuesta({ error: "Canvas no deja descargar ese archivo" }, 403);
    }
    return respuesta({ nombre: archivo.name, url: f.url });
  } catch (e) {
    return respuesta({ error: sanitizar(e instanceof Error ? e.message : String(e)) }, 502);
  }
});
