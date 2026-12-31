// Lectura de Canvas desde la nube: el reemplazo de worker/snapshot.py.
// Todas las llamadas son GET con el token del usuario. Arma las mismas
// filas que publicaba el trabajador del PC, para que la app no note la
// diferencia.

export class TokenInvalido extends Error {
  constructor() {
    super("Canvas rechazo el token (vencido o revocado)");
  }
}

/** Fallo leer algo del ramo por una razon distinta de una pestana oculta:
 * no se debe podar el ramo con datos parciales. */
export class LecturaFallida extends Error {}

type Fetch = typeof fetch;

export class CanvasApi {
  readonly base: string;
  #token: string;
  #fetch: Fetch;

  constructor(base: string, token: string, fetchImpl: Fetch = fetch) {
    this.base = base.replace(/\/+$/, "");
    this.#token = token;
    this.#fetch = fetchImpl;
  }

  async #pedir(url: string): Promise<Response> {
    let ultimo: unknown;
    for (let intento = 0; intento < 3; intento++) {
      try {
        const resp = await this.#fetch(url, {
          headers: { Authorization: `Bearer ${this.#token}` },
          signal: AbortSignal.timeout(30_000),
        });
        if (resp.status === 429 || resp.status >= 500) {
          ultimo = new LecturaFallida(`Canvas ${resp.status} en ${rutaSinQuery(url)}`);
          await resp.body?.cancel();
          await esperar(1000 * (intento + 1));
          continue;
        }
        return resp;
      } catch (e) {
        ultimo = e;
        await esperar(1000 * (intento + 1));
      }
    }
    throw ultimo instanceof LecturaFallida
      ? ultimo
      : new LecturaFallida(`sin respuesta de Canvas en ${rutaSinQuery(url)}`);
  }

  #url(ruta: string, params: Record<string, string | string[]> = {}): string {
    const u = new URL(`${this.base}/api/v1${ruta}`);
    for (const [k, v] of Object.entries(params)) {
      for (const valor of Array.isArray(v) ? v : [v]) {
        u.searchParams.append(k, valor);
      }
    }
    return u.toString();
  }

  /** GET de un objeto. 401 en /users/self = token invalido. */
  async objeto<T>(ruta: string, params: Record<string, string | string[]> = {}): Promise<T> {
    const resp = await this.#pedir(this.#url(ruta, params));
    if (resp.status === 401 && ruta === "/users/self") {
      await resp.body?.cancel();
      throw new TokenInvalido();
    }
    if (!resp.ok) {
      await resp.body?.cancel();
      throw new ErrorHttp(resp.status, rutaSinQuery(resp.url || ruta));
    }
    return (await resp.json()) as T;
  }

  /** GET paginado (sigue el header Link rel="next"). */
  async lista<T>(ruta: string, params: Record<string, string | string[]> = {}): Promise<T[]> {
    const items: T[] = [];
    let url: string | null = this.#url(ruta, { per_page: "100", ...params });
    let paginas = 0;
    while (url && paginas < 50) {
      const resp = await this.#pedir(url);
      if (!resp.ok) {
        await resp.body?.cancel();
        throw new ErrorHttp(resp.status, rutaSinQuery(url));
      }
      items.push(...((await resp.json()) as T[]));
      url = siguiente(resp.headers.get("link"));
      paginas++;
    }
    return items;
  }
}

export class ErrorHttp extends Error {
  constructor(readonly status: number, ruta: string) {
    super(`Canvas ${status} en ${ruta}`);
  }
}

function rutaSinQuery(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url.split("?")[0];
  }
}

function esperar(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export function siguiente(link: string | null): string | null {
  if (!link) return null;
  for (const parte of link.split(",")) {
    const m = parte.match(/<([^>]+)>\s*;\s*rel="next"/);
    if (m) return m[1];
  }
  return null;
}

/** Un 401/403/404 en un listado = la pestana esta oculta para este
 * usuario: lista vacia. Cualquier otro error es una lectura fallida. */
export async function listarOVacio<T>(fn: () => Promise<T[]>): Promise<T[]> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ErrorHttp && [401, 403, 404].includes(e.status)) return [];
    if (e instanceof LecturaFallida) throw e;
    throw new LecturaFallida(e instanceof Error ? e.message : String(e));
  }
}

// ------------------------------------------------------------------ tipos

export type CursoCanvas = {
  id: number;
  name?: string;
  course_code?: string;
  workflow_state?: string;
  access_restricted_by_date?: boolean;
  enrollments?: { type?: string; role?: string; enrollment_state?: string }[];
};

type Adjunto = {
  id: number;
  display_name?: string;
  filename?: string;
  size?: number;
  updated_at?: string;
  modified_at?: string;
};

export type TopicoCanvas = {
  id: number;
  title?: string;
  message?: string;
  posted_at?: string | null;
  html_url?: string;
  attachments?: Adjunto[];
};

export type TareaCanvas = {
  id: number;
  name?: string;
  description?: string | null;
  due_at?: string | null;
  unlock_at?: string | null;
  created_at?: string;
  html_url?: string;
  submission?: { workflow_state?: string; submitted_at?: string | null; excused?: boolean | null } | null;
};

export type ItemCanvas = {
  id: number;
  position?: number;
  title?: string;
  type?: string;
  content_id?: number;
  external_url?: string;
  html_url?: string;
};

export type ModuloCanvas = {
  id: number;
  name?: string;
  position?: number;
  unlock_at?: string | null;
  items?: ItemCanvas[];
};

export type ArchivoCanvas = {
  id: number;
  display_name?: string;
  filename?: string;
  size?: number;
  updated_at?: string;
  modified_at?: string;
  folder_id?: number;
};

export type CarpetaCanvas = { id: number; full_name?: string };

// ------------------------------------------------------------------ filas

const ROLES_AYUDANTIA = new Set([
  "TeacherEnrollment",
  "TaEnrollment",
  "DesignerEnrollment",
  "teacher",
  "ta",
  "designer",
]);

export function rol(curso: CursoCanvas): "student" | "ta" {
  return (curso.enrollments ?? []).some((e) => ROLES_AYUDANTIA.has(e.type ?? "")) ? "ta" : "student";
}

export function filaAnuncio(t: TopicoCanvas, cid: number) {
  return {
    canvas_id: t.id,
    course_id: cid,
    title: t.title ?? "",
    message_html: t.message ?? "",
    posted_at: t.posted_at,
    canvas_url: t.html_url ?? "",
    attachment_ids: (t.attachments ?? []).map((a) => a.id),
  };
}

/** Ya no hay nada que entregar: se envio, tiene nota o se eximio. */
export function estaEntregada(t: TareaCanvas): boolean {
  const s = t.submission;
  if (!s) return false;
  return Boolean(s.submitted_at) || s.excused === true ||
    ["submitted", "graded", "pending_review"].includes(s.workflow_state ?? "");
}

export function filaTarea(t: TareaCanvas, cid: number, base: string) {
  return {
    canvas_id: t.id,
    course_id: cid,
    name: t.name ?? "",
    description_html: t.description ?? "",
    canvas_due_at: t.due_at ?? null,
    unlock_at: t.unlock_at ?? null,
    canvas_created_at: t.created_at ?? new Date(0).toISOString(),
    canvas_url: t.html_url ?? `${base}/courses/${cid}/assignments/${t.id}`,
    entregada: estaEntregada(t),
  };
}

export function filaModulo(m: ModuloCanvas, cid: number) {
  return {
    canvas_id: m.id,
    course_id: cid,
    name: m.name ?? "",
    position: m.position ?? 0,
    unlock_at: m.unlock_at ?? null,
  };
}

export function filaItem(it: ItemCanvas, mid: number, cid: number) {
  return {
    canvas_id: it.id,
    course_id: cid,
    module_id: mid,
    position: it.position ?? 0,
    title: it.title ?? "",
    type: it.type ?? "",
    file_id: it.type === "File" ? (it.content_id ?? null) : null,
    external_url: it.type === "ExternalUrl" ? (it.external_url ?? null) : null,
    canvas_url: it.html_url || null,
  };
}

export type FilaArchivo = {
  canvas_id: number;
  course_id: number;
  name: string;
  size: number;
  modified_at: string;
  source: "modulos" | "anuncios" | "archivos";
  source_label: string;
  canvas_url: string;
};

/** Las fuentes de archivos que la nube sabe leer (y por lo tanto podar).
 * 'tareas' y 'mensajes' venian del descargador del PC y se dejan quietas. */
export const FUENTES_ARCHIVOS_NUBE = ["modulos", "anuncios", "archivos"] as const;

function filaArchivo(
  a: Adjunto | ArchivoCanvas,
  cid: number,
  base: string,
  source: FilaArchivo["source"],
  etiqueta: string,
): FilaArchivo | null {
  const modificado = a.modified_at ?? a.updated_at;
  if (a.size == null || !modificado) return null;
  return {
    canvas_id: a.id,
    course_id: cid,
    name: a.display_name ?? a.filename ?? `archivo-${a.id}`,
    size: a.size,
    modified_at: modificado,
    source,
    source_label: etiqueta,
    canvas_url: `${base}/courses/${cid}/files/${a.id}`,
  };
}

/** Une archivos de Modulos, Archivos y Anuncios sin repetir ids. Un mismo
 * archivo se muestra donde el profe lo puso a proposito: modulo primero,
 * despues carpeta y al final adjunto de un anuncio. */
export function unirArchivos(
  cid: number,
  base: string,
  deModulos: { archivo: ArchivoCanvas; modulo: string }[],
  deCarpetas: { archivo: ArchivoCanvas; carpeta: string }[],
  deAnuncios: { adjunto: Adjunto; anuncio: string }[],
): FilaArchivo[] {
  const porId = new Map<number, FilaArchivo>();
  const agregar = (f: FilaArchivo | null) => {
    if (f && !porId.has(f.canvas_id)) porId.set(f.canvas_id, f);
  };
  for (const { archivo, modulo } of deModulos) {
    agregar(filaArchivo(archivo, cid, base, "modulos", modulo));
  }
  for (const { archivo, carpeta } of deCarpetas) {
    agregar(filaArchivo(archivo, cid, base, "archivos", carpeta));
  }
  for (const { adjunto, anuncio } of deAnuncios) {
    agregar(filaArchivo(adjunto, cid, base, "anuncios", anuncio));
  }
  return [...porId.values()];
}

/** "course files/Semana 3/Guías" -> "Semana 3/Guías" ("Archivos" en la raiz). */
export function nombreCarpeta(fullName: string | undefined): string {
  const sinRaiz = (fullName ?? "").replace(/^course files\/?/i, "");
  return sinRaiz || "Archivos";
}

export type Snapshot = {
  announcements: ReturnType<typeof filaAnuncio>[];
  assignments: ReturnType<typeof filaTarea>[];
  modules: ReturnType<typeof filaModulo>[];
  module_items: ReturnType<typeof filaItem>[];
  files: FilaArchivo[];
};

const MAX_ARCHIVOS_SUELTOS = 120;

/** Lee de Canvas todo lo que se publica de un ramo. */
export async function snapshotCurso(api: CanvasApi, cid: number): Promise<Snapshot> {
  const base = api.base;
  const [topicos, tareas, modulos, carpetas, archivosCurso] = await Promise.all([
    listarOVacio(() =>
      api.lista<TopicoCanvas>(`/courses/${cid}/discussion_topics`, { only_announcements: "true" })
    ),
    listarOVacio(() => api.lista<TareaCanvas>(`/courses/${cid}/assignments`, { "include[]": "submission" })),
    listarOVacio(() => api.lista<ModuloCanvas>(`/courses/${cid}/modules`, { "include[]": "items" })),
    listarOVacio(() => api.lista<CarpetaCanvas>(`/courses/${cid}/folders`)),
    listarOVacio(() => api.lista<ArchivoCanvas>(`/courses/${cid}/files`)),
  ]);

  // Un anuncio demorado tiene posted_at null hasta que se publica.
  const anuncios = topicos.filter((t) => t.posted_at);

  // Si el modulo tiene demasiados items, Canvas no los incluye: se piden aparte.
  for (const m of modulos) {
    if (!m.items) {
      m.items = await listarOVacio(() => api.lista<ItemCanvas>(`/courses/${cid}/modules/${m.id}/items`));
    }
  }

  const archivoPorId = new Map(archivosCurso.map((a) => [a.id, a]));
  const carpetaPorId = new Map(carpetas.map((c) => [c.id, nombreCarpeta(c.full_name)]));

  // Archivos de modulos que no aparecen en Archivos (pestana oculta o
  // archivo fuera de ella): se pide su metadata de a uno, con tope.
  const faltantes = new Set<number>();
  for (const m of modulos) {
    for (const it of m.items ?? []) {
      if (it.type === "File" && it.content_id && !archivoPorId.has(it.content_id)) {
        faltantes.add(it.content_id);
      }
    }
  }
  const sueltos = [...faltantes].slice(0, MAX_ARCHIVOS_SUELTOS);
  for (let i = 0; i < sueltos.length; i += 10) {
    const lote = await Promise.all(
      sueltos.slice(i, i + 10).map(async (fid) => {
        try {
          return await api.objeto<ArchivoCanvas>(`/courses/${cid}/files/${fid}`);
        } catch (e) {
          if (e instanceof ErrorHttp && [401, 403, 404].includes(e.status)) return null;
          throw new LecturaFallida(e instanceof Error ? e.message : String(e));
        }
      }),
    );
    for (const a of lote) if (a) archivoPorId.set(a.id, a);
  }

  const deModulos = modulos.flatMap((m) =>
    (m.items ?? [])
      .filter((it) => it.type === "File" && it.content_id && archivoPorId.has(it.content_id))
      .map((it) => ({ archivo: archivoPorId.get(it.content_id!)!, modulo: m.name ?? "Módulo" }))
  );
  const deCarpetas = archivosCurso.map((a) => ({
    archivo: a,
    carpeta: carpetaPorId.get(a.folder_id ?? -1) ?? "Archivos",
  }));
  const deAnuncios = anuncios.flatMap((t) =>
    (t.attachments ?? []).map((adjunto) => ({ adjunto, anuncio: t.title ?? "Anuncio" }))
  );

  return {
    announcements: anuncios.map((t) => filaAnuncio(t, cid)),
    assignments: tareas.map((t) => filaTarea(t, cid, base)),
    modules: modulos.map((m) => filaModulo(m, cid)),
    module_items: modulos.flatMap((m) => (m.items ?? []).map((it) => filaItem(it, m.id, cid))),
    files: unirArchivos(cid, base, deModulos, deCarpetas, deAnuncios),
  };
}

/** Ramos activos del usuario en Canvas (alumno o ayudante). */
export async function cursosActivos(api: CanvasApi): Promise<CursoCanvas[]> {
  const cursos = await api.lista<CursoCanvas>("/courses", {
    enrollment_state: "active",
    "state[]": "available",
  });
  return cursos.filter((c) => c.name && !c.access_restricted_by_date);
}
