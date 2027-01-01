import type { SupabaseClient } from "@supabase/supabase-js";
import { cronometro } from "@/lib/clases";
import { fechaEntrega, fechaLarga, MS_POR_DIA } from "@/lib/fechas";
import { claveDia, hora, nombreDia, ramoDeEvento } from "@/lib/horario";
import { textoDeHtml } from "@/lib/textoPlano";
import { descargar, leerArchivo, MaterialIlegible } from "./material";

// Lo que Claude puede leer y guardar. Cada funcion recibe un cliente de
// Supabase con el token de quien se conecto: RLS y los candados de la
// migracion 0006 deciden que se ve, no este archivo.

/** Un problema que se le cuenta a Claude tal cual. */
export class ErrorConsulta extends Error {}

function datos<T>(r: { data: unknown; error: { message: string } | null }): T {
  if (r.error) {
    console.error("mcp:", r.error.message);
    throw new ErrorConsulta("No se pudo leer la información. Intenta de nuevo en un momento.");
  }
  return r.data as T;
}

type Ramo = { canvas_id: number; name: string; role: string; visible?: boolean; activo?: boolean };

const ramosDe = async (sb: SupabaseClient) =>
  datos<Ramo[]>(await sb.from("courses").select("canvas_id, name, role, visible, activo").order("name"));

const nombres = (ramos: Ramo[]) => new Map(ramos.map((r) => [r.canvas_id, r.name]));

/** Corta un texto largo e indica como seguir. */
function recortar(texto: string, max: number): string {
  return texto.length <= max ? texto : `${texto.slice(0, max).trimEnd()}… [recortado]`;
}

export async function misRamos(sb: SupabaseClient): Promise<string> {
  const [ramos, clases, guias] = await Promise.all([
    ramosDe(sb),
    sb.from("recordings").select("course_id").eq("status", "transcrita"),
    sb.from("guides").select("course_id"),
  ]);
  const contar = (filas: { course_id: number | null }[], id: number) =>
    filas.filter((f) => f.course_id === id).length;
  const c = datos<{ course_id: number | null }[]>(clases);
  const g = datos<{ course_id: number | null }[]>(guias);
  const visibles = ramos.filter((r) => r.visible !== false && r.activo !== false);
  if (visibles.length === 0) return "No hay ramos activos en este momento.";
  return visibles
    .map(
      (r) =>
        `- ${r.name} (ramo_id ${r.canvas_id})${r.role === "ta" ? ", como ayudante" : ""}: ` +
        `${contar(c, r.canvas_id)} clases transcritas, ${contar(g, r.canvas_id)} guías`,
    )
    .join("\n");
}

export async function queViene(sb: SupabaseClient, dias: number, ahora = new Date()): Promise<string> {
  const hasta = new Date(ahora.getTime() + dias * MS_POR_DIA);
  const [ramos, eventosRes, tareasRes, dichasRes] = await Promise.all([
    ramosDe(sb),
    sb.from("calendar_events").select("title, location, start_at, end_at, all_day, kind")
      .gte("end_at", ahora.toISOString()).lte("start_at", hasta.toISOString()).order("start_at"),
    sb.from("assignments").select("canvas_id, course_id, name, canvas_due_at, entregada")
      .gte("canvas_due_at", ahora.toISOString()).lte("canvas_due_at", hasta.toISOString()).order("canvas_due_at"),
    sb.from("class_moments").select("recording_id, course_id, titulo, cita, fecha, inicio_s").eq("tipo", "fecha")
      .gte("fecha", claveDia(ahora)).lte("fecha", claveDia(hasta)).order("fecha"),
  ]);
  const nombre = nombres(ramos);
  type Ev = { title: string; location: string | null; start_at: string; end_at: string; all_day: boolean; kind: string };
  const eventos = datos<Ev[]>(eventosRes);
  const cuando = (e: Ev) =>
    `${nombreDia(claveDia(e.start_at))}${e.all_day ? "" : `, ${hora(e.start_at)}–${hora(e.end_at)}`}`;
  const lineaEvento = (e: Ev) => {
    const r = ramoDeEvento(e.title, ramos);
    return `- ${cuando(e)}: ${e.title}${r ? ` (ramo_id ${r.canvas_id})` : ""}${e.location ? `, ${e.location}` : ""}`;
  };
  const tareas = datos<{ canvas_id: number; course_id: number; name: string; canvas_due_at: string; entregada: boolean }[]>(
    tareasRes,
  );
  const dichas = datos<
    { recording_id: string; course_id: number | null; titulo: string; cita: string; fecha: string; inicio_s: number }[]
  >(dichasRes);

  const bloque = (titulo: string, lineas: string[]) =>
    `## ${titulo}\n${lineas.length ? lineas.join("\n") : "Nada."}`;
  return [
    `Hoy es ${fechaLarga(ahora)} (hora de Chile). Próximos ${dias} días.`,
    bloque("Evaluaciones en el calendario", eventos.filter((e) => e.kind === "evaluacion").map(lineaEvento)),
    bloque(
      "Entregas de Canvas",
      tareas.map(
        (t) =>
          `- ${fechaEntrega(t.canvas_due_at)}: ${t.name}, ${nombre.get(t.course_id) ?? "otro ramo"} ` +
          `(tarea_id ${t.canvas_id})${t.entregada ? " [YA ENTREGADA]" : ""}`,
      ),
    ),
    bloque(
      "Fechas que se dijeron en clase",
      dichas.map(
        (d) =>
          `- ${nombreDia(d.fecha)}: ${d.titulo}${d.course_id ? `, ${nombre.get(d.course_id) ?? ""}` : ""}. ` +
          `Se dijo: "${d.cita}" (clase_id ${d.recording_id}, minuto ${cronometro(Number(d.inicio_s))})`,
      ),
    ),
    bloque("Clases", eventos.filter((e) => e.kind === "clase").slice(0, 40).map(lineaEvento)),
  ].join("\n\n");
}

export async function verRamo(sb: SupabaseClient, ramoId: number): Promise<string> {
  const de = (tabla: string, columnas: string) => sb.from(tabla).select(columnas).eq("course_id", ramoId);
  const [ramoRes, perfilRes, anunciosRes, tareasRes, modulosRes, itemsRes, archivosRes] = await Promise.all([
    sb.from("courses").select("name, role").eq("canvas_id", ramoId).maybeSingle(),
    de("course_profiles", "profile_md").maybeSingle(),
    de("announcements", "title, message_html, posted_at").order("posted_at", { ascending: false }).limit(12),
    de("assignments", "canvas_id, name, description_html, canvas_due_at, entregada").order("canvas_due_at"),
    de("modules", "canvas_id, name, position").order("position"),
    de("module_items", "module_id, title, type, file_id, position").order("position"),
    de("files", "canvas_id, name, source, source_label"),
  ]);
  const ramo = datos<{ name: string; role: string } | null>(ramoRes);
  if (!ramo) throw new ErrorConsulta(`No hay un ramo con ramo_id ${ramoId}. Usa mis_ramos para ver los ids.`);
  const perfil = datos<{ profile_md: string } | null>(perfilRes);
  const anuncios = datos<{ title: string; message_html: string; posted_at: string }[]>(anunciosRes);
  const tareas = datos<
    { canvas_id: number; name: string; description_html: string; canvas_due_at: string | null; entregada: boolean }[]
  >(tareasRes);
  const modulos = datos<{ canvas_id: number; name: string }[]>(modulosRes);
  const items = datos<{ module_id: number; title: string; type: string; file_id: number | null }[]>(itemsRes);
  const archivos = datos<{ canvas_id: number; name: string; source: string; source_label: string }[]>(archivosRes);

  const enModulos = new Set(items.map((i) => i.file_id).filter(Boolean));
  const sueltos = archivos.filter((a) => !enModulos.has(a.canvas_id));
  return [
    `# ${ramo.name} (ramo_id ${ramoId})`,
    `## Cómo se enseña y se evalúa este ramo\n${perfil?.profile_md || "Todavía no hay un perfil. Se puede escribir con guardar_perfil_ramo."}`,
    `## Material por módulo\n${
      modulos
        .map((m) => {
          const suyos = items.filter((i) => i.module_id === m.canvas_id);
          return `### ${m.name}\n${
            suyos.map((i) => `- ${i.title}${i.file_id ? ` (archivo_id ${i.file_id})` : ` [${i.type}]`}`).join("\n") ||
            "Vacío."
          }`;
        })
        .join("\n") || "Sin módulos."
    }`,
    sueltos.length
      ? `## Otros archivos\n${sueltos.slice(0, 80).map((a) => `- ${a.name} (archivo_id ${a.canvas_id}), ${a.source_label}`).join("\n")}`
      : "",
    `## Tareas\n${
      tareas
        .map(
          (t) =>
            `- ${t.name} (tarea_id ${t.canvas_id}), ${t.canvas_due_at ? fechaEntrega(t.canvas_due_at) : "sin fecha"}` +
            `${t.entregada ? " [ya entregada]" : ""}\n  ${recortar(textoDeHtml(t.description_html).replace(/\n+/g, " "), 400)}`,
        )
        .join("\n") || "Sin tareas."
    }`,
    `## Últimos anuncios\n${
      anuncios
        .map((a) => `### ${a.title} (${fechaEntrega(a.posted_at)})\n${recortar(textoDeHtml(a.message_html), 1500)}`)
        .join("\n") || "Sin anuncios."
    }`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function misClases(sb: SupabaseClient, ramoId?: number): Promise<string> {
  let q = sb.from("recordings").select("id, title, course_id, started_at, status, summary_md")
    .order("started_at", { ascending: false }).limit(60);
  if (ramoId) q = q.eq("course_id", ramoId);
  const [ramos, res] = await Promise.all([ramosDe(sb), q]);
  const nombre = nombres(ramos);
  const clases = datos<
    { id: string; title: string; course_id: number | null; started_at: string; status: string; summary_md: string | null }[]
  >(res);
  if (clases.length === 0) return "No hay clases grabadas todavía.";
  return clases
    .map(
      (c) =>
        `- ${fechaEntrega(c.started_at)}: ${c.title}${c.course_id ? `, ${nombre.get(c.course_id) ?? ""}` : ""} ` +
        `(clase_id ${c.id})${c.status === "transcrita" ? "" : " [todavía sin transcripción]"}` +
        `${c.summary_md ? `\n  ${c.summary_md}` : ""}`,
    )
    .join("\n");
}

/** Cuanto texto entrega cada lectura: una clase de dos horas son dos o tres. */
const CARACTERES_POR_LECTURA = 45_000;

export async function leerClase(sb: SupabaseClient, claseId: string, desdeMinuto = 0): Promise<string> {
  const [claseRes, momentosRes, tramosRes] = await Promise.all([
    sb.from("recordings").select("title, started_at, status, summary_md").eq("id", claseId).maybeSingle(),
    sb.from("class_moments").select("tipo, titulo, cita, inicio_s, fecha").eq("recording_id", claseId).order("n"),
    sb.from("transcript_segments").select("inicio_s, hablante, texto").eq("recording_id", claseId)
      .gte("inicio_s", desdeMinuto * 60).order("n"),
  ]);
  const clase = datos<{ title: string; started_at: string; status: string; summary_md: string | null } | null>(claseRes);
  if (!clase) throw new ErrorConsulta(`No hay una clase con clase_id ${claseId}. Usa mis_clases para ver los ids.`);
  const momentos = datos<{ tipo: string; titulo: string; cita: string; inicio_s: number; fecha: string | null }[]>(
    momentosRes,
  );
  const tramos = datos<{ inicio_s: number; hablante: string | null; texto: string }[]>(tramosRes);
  if (tramos.length === 0) {
    return clase.status === "transcrita"
      ? "No hay más transcripción desde ese minuto."
      : "Esta clase todavía no termina de transcribirse.";
  }
  let texto = "";
  let sigue: number | null = null;
  for (const t of tramos) {
    const linea = `[${cronometro(Number(t.inicio_s))}] ${t.hablante ? `${t.hablante}: ` : ""}${t.texto}\n`;
    if (texto.length + linea.length > CARACTERES_POR_LECTURA) {
      sigue = Math.floor(Number(t.inicio_s) / 60);
      break;
    }
    texto += linea;
  }
  const NOMBRE_TIPO: Record<string, string> = { tema: "Tema", importante: "Importante", fecha: "Fecha" };
  return [
    `# ${clase.title}, ${fechaLarga(clase.started_at)}`,
    desdeMinuto === 0 && clase.summary_md ? `## Resumen automático\n${clase.summary_md}` : "",
    desdeMinuto === 0 && momentos.length
      ? `## Momentos\n${momentos
          .map(
            (m) =>
              `- [${cronometro(Number(m.inicio_s))}] ${NOMBRE_TIPO[m.tipo] ?? m.tipo}: ${m.titulo}` +
              `${m.fecha ? ` (${m.fecha})` : ""}. "${m.cita}"`,
          )
          .join("\n")}`
      : "",
    `## Transcripción automática${desdeMinuto ? ` desde el minuto ${desdeMinuto}` : ""}\n${texto.trim()}`,
    sigue !== null ? `[La clase sigue: vuelve a leerla con desde_minuto ${sigue}]` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export async function buscarEnTodo(sb: SupabaseClient, texto: string, ramoId?: number): Promise<string> {
  const [ramos, res] = await Promise.all([
    ramosDe(sb),
    sb.rpc("buscar", { p_texto: texto, p_limite: 25, p_curso: ramoId ?? null }),
  ]);
  const nombre = nombres(ramos);
  const filas = datos<
    { tipo: string; id: string; course_id: number | null; titulo: string; extracto: string; fecha: string | null; inicio_s: number | null }[]
  >(res);
  if (filas.length === 0) return `Nada sobre "${texto}". Prueba con otra palabra o con una sola.`;
  const ID: Record<string, string> = {
    clase: "clase_id",
    anuncio: "anuncio",
    tarea: "tarea_id",
    archivo: "archivo_id",
    guia: "guia_id",
  };
  return filas
    .map(
      (f) =>
        `- ${f.tipo.toUpperCase()} "${f.titulo}"${f.course_id ? `, ${nombre.get(f.course_id) ?? ""}` : ""}` +
        `${f.fecha ? `, ${fechaEntrega(f.fecha)}` : ""} (${ID[f.tipo] ?? "id"} ${f.id}` +
        `${f.inicio_s !== null ? `, minuto ${cronometro(Number(f.inicio_s))}` : ""})\n  ${f.extracto}`,
    )
    .join("\n");
}

export async function leerMaterial(sb: SupabaseClient, archivoId: number, desdePagina = 1): Promise<string> {
  const { data, error } = await sb.functions.invoke("material", { body: { archivo_id: archivoId } });
  if (error || !data?.url) {
    const detalle = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null);
    throw new ErrorConsulta(`No se pudo abrir el archivo: ${detalle?.error ?? "Canvas no respondió"}.`);
  }
  try {
    const { paginas, unidad } = await leerArchivo(data.nombre, await descargar(data.url));
    let texto = "";
    let i = desdePagina - 1;
    for (; i < paginas.length; i++) {
      const bloque = `--- ${unidad} ${i + 1} ---\n${paginas[i]}\n`;
      if (texto && texto.length + bloque.length > CARACTERES_POR_LECTURA) break;
      texto += recortar(bloque, CARACTERES_POR_LECTURA);
    }
    if (!texto) return `El archivo tiene ${paginas.length} ${unidad}s; no hay nada desde la ${desdePagina}.`;
    return (
      `# ${data.nombre} (${paginas.length} ${unidad}${paginas.length === 1 ? "" : "s"})\n\n${texto.trim()}` +
      (i < paginas.length ? `\n\n[Sigue: vuelve a leerlo con desde_pagina ${i + 1}]` : "")
    );
  } catch (e) {
    if (e instanceof MaterialIlegible) throw new ErrorConsulta(e.message);
    console.error("mcp material:", e instanceof Error ? e.message : e);
    throw new ErrorConsulta("No se pudo leer el archivo: puede estar dañado o protegido.");
  }
}

export async function guardarGuia(
  sb: SupabaseClient,
  origen: string,
  g: { titulo: string; contenido: string; ramoId?: number; guiaId?: string },
): Promise<string> {
  const fila = {
    title: g.titulo.trim().slice(0, 200),
    content_md: g.contenido,
    ...(g.ramoId ? { course_id: g.ramoId } : {}),
  };
  const res = g.guiaId
    ? await sb.from("guides").update({ ...fila, updated_at: new Date().toISOString() }).eq("id", g.guiaId).select("id").maybeSingle()
    : await sb.from("guides").insert(fila).select("id").single();
  const guardada = datos<{ id: string } | null>(res);
  if (!guardada) throw new ErrorConsulta(`No hay una guía con guia_id ${g.guiaId}.`);
  return `Guardada (guia_id ${guardada.id}). Se lee en ${origen}/guias/${guardada.id}`;
}

export async function leerGuia(sb: SupabaseClient, guiaId: string): Promise<string> {
  const g = datos<{ title: string; content_md: string } | null>(
    await sb.from("guides").select("title, content_md").eq("id", guiaId).maybeSingle(),
  );
  if (!g) throw new ErrorConsulta(`No hay una guía con guia_id ${guiaId}.`);
  return `# ${g.title}\n\n${g.content_md}`;
}

export async function guardarPerfil(sb: SupabaseClient, userId: string, ramoId: number, perfil: string) {
  datos(
    await sb.from("course_profiles").upsert(
      { user_id: userId, course_id: ramoId, profile_md: perfil.slice(0, 20_000), updated_at: new Date().toISOString() },
      { onConflict: "user_id,course_id" },
    ),
  );
  return "Perfil del ramo guardado.";
}
