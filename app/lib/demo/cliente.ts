import type { SupabaseClient } from "@supabase/supabase-js";
import { datosDemo, type TablasDemo, USUARIO_DEMO } from "./datos";

// Un doble de Supabase con lo que usa la app: filtros, orden y limites sobre
// arreglos en memoria. Nada se guarda ni sale del navegador.

type Fila = Record<string, unknown>;
type Respuesta = { data: unknown; error: null };

const comparar = (a: unknown, b: unknown) => {
  if (typeof a === "number" || typeof b === "number") return Number(a) - Number(b);
  // Fechas ISO con distinta zona: se comparan como instantes.
  const [ta, tb] = [a, b].map((v) => (/^\d{4}-\d{2}-\d{2}T/.test(String(v)) ? Date.parse(String(v)) : NaN));
  if (!Number.isNaN(ta) && !Number.isNaN(tb)) return ta - tb;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
};

class Consulta implements PromiseLike<Respuesta> {
  #filas: Fila[];
  #una = false;
  constructor(filas: Fila[]) {
    this.#filas = [...filas];
  }
  #filtrar(fn: (f: Fila) => boolean) {
    this.#filas = this.#filas.filter(fn);
    return this;
  }
  select() {
    return this;
  }
  eq(c: string, v: unknown) {
    return this.#filtrar((f) => f[c] === v);
  }
  in(c: string, v: unknown[]) {
    return this.#filtrar((f) => v.includes(f[c]));
  }
  not(c: string, op: string, v: unknown) {
    return this.#filtrar((f) => (op === "is" ? (f[c] ?? null) !== v : f[c] !== v));
  }
  is(c: string, v: unknown) {
    return this.#filtrar((f) => (f[c] ?? null) === v);
  }
  gt(c: string, v: unknown) {
    return this.#filtrar((f) => f[c] != null && comparar(f[c], v) > 0);
  }
  gte(c: string, v: unknown) {
    return this.#filtrar((f) => f[c] != null && comparar(f[c], v) >= 0);
  }
  lt(c: string, v: unknown) {
    return this.#filtrar((f) => f[c] != null && comparar(f[c], v) < 0);
  }
  lte(c: string, v: unknown) {
    return this.#filtrar((f) => f[c] != null && comparar(f[c], v) <= 0);
  }
  order(c: string, { ascending = true }: { ascending?: boolean } = {}) {
    this.#filas.sort((a, b) => comparar(a[c], b[c]) * (ascending ? 1 : -1));
    return this;
  }
  limit(n: number) {
    this.#filas = this.#filas.slice(0, n);
    return this;
  }
  maybeSingle() {
    this.#una = true;
    return this;
  }
  single() {
    return this.maybeSingle();
  }
  then<A = Respuesta, B = never>(
    ok?: ((r: Respuesta) => A | PromiseLike<A>) | null,
    mal?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    const data = this.#una ? (this.#filas[0] ?? null) : this.#filas;
    return Promise.resolve({ data, error: null }).then(ok, mal);
  }
}

const plano = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Version simple de la funcion `buscar` de la base. */
function buscar(t: TablasDemo, texto: string, curso: number | null) {
  const palabras = plano(texto).split(/[^a-z0-9]+/).filter((w) => w.length > 2).map((w) => w.slice(0, Math.max(4, w.length - 2)));
  if (palabras.length === 0) return [];
  const calza = (s: string) => palabras.every((w) => plano(s).includes(w));
  const extracto = (s: string) => {
    const cerca = Math.max(0, plano(s).indexOf(palabras[0]) - 60);
    const i = cerca ? s.indexOf(" ", cerca) + 1 : 0;
    return (i ? "…" : "") + s.slice(i, i + 200) + (s.length > i + 200 ? "…" : "");
  };
  const clases = new Map(t.recordings.map((r) => [r.id, r]));
  const sinHtml = (h: unknown) => String(h).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const filas = [
    ...t.transcript_segments.filter((s) => calza(String(s.texto))).map((s) => {
      const r = clases.get(s.recording_id)!;
      return { tipo: "clase", id: r.id, course_id: r.course_id, titulo: r.title, extracto: extracto(String(s.texto)), fecha: r.started_at, inicio_s: s.inicio_s, enlace: null };
    }),
    ...t.guides.filter((g) => calza(`${g.title} ${g.content_md}`)).map((g) => ({ tipo: "guia", id: g.id, course_id: g.course_id, titulo: g.title, extracto: extracto(String(g.content_md)), fecha: g.updated_at, inicio_s: null, enlace: null })),
    ...t.announcements.filter((a) => calza(`${a.title} ${sinHtml(a.message_html)}`)).map((a) => ({ tipo: "anuncio", id: String(a.canvas_id), course_id: a.course_id, titulo: a.title, extracto: extracto(sinHtml(a.message_html)), fecha: a.posted_at, inicio_s: null, enlace: null })),
    ...t.assignments.filter((a) => calza(`${a.name} ${sinHtml(a.description_html)}`)).map((a) => ({ tipo: "tarea", id: String(a.canvas_id), course_id: a.course_id, titulo: a.name, extracto: extracto(sinHtml(a.description_html)), fecha: a.canvas_due_at, inicio_s: null, enlace: null })),
    ...t.files.filter((f) => calza(`${f.name} ${f.source_label}`)).map((f) => ({ tipo: "archivo", id: String(f.canvas_id), course_id: f.course_id, titulo: f.name, extracto: String(f.source_label), fecha: f.modified_at, inicio_s: null, enlace: f.canvas_url })),
  ];
  return filas.filter((f) => curso === null || f.course_id === curso);
}

export function clienteDemo(): SupabaseClient {
  const t = datosDemo(new Date());
  const ok = (data: unknown = null) => Promise.resolve({ data, error: null });
  // Sin internet falla igual que el de verdad: asi se ve lo que queda en el telefono.
  const sinRed = () => typeof window !== "undefined" && !navigator.onLine;
  const falla = () => Promise.resolve({ data: null, error: { message: "Sin conexión" } });
  const usuario = { id: USUARIO_DEMO, email: "ejemplo@ejemplo.cl" };
  return {
    from(tabla: string) {
      const filas = (t as unknown as Record<string, Fila[]>)[tabla] ?? [];
      return {
        select: () => new Consulta(filas),
        insert: (f: Fila) => sinRed() ? falla() : new Consulta([{ id: "00000000-0000-4000-8000-0000000000ff", ...f }]),
        upsert: (f: Fila) => new Consulta([f]),
        update: () => new Consulta(filas),
        delete: () => new Consulta(filas),
      };
    },
    rpc: (fn: string, args: { p_texto?: string; p_curso?: number | null } = {}) =>
      ok(fn === "buscar" ? buscar(t, args.p_texto ?? "", args.p_curso ?? null) : null),
    functions: { invoke: () => ok({ ok: true }) },
    storage: {
      from: () => ({
        upload: () => (sinRed() ? falla() : ok({})),
        remove: () => ok([]),
        createSignedUrls: (rutas: string[]) =>
          ok(rutas.map((path) => ({ path, signedUrl: `/demo/audio?p=${path.match(/(\d+)\.\w+$/)?.[1] ?? 0}`, error: null }))),
      }),
    },
    auth: {
      getClaims: () => ok({ claims: { sub: USUARIO_DEMO, email: usuario.email } }),
      getSession: () => ok({ session: null }),
      getUser: () => ok({ user: usuario }),
      signOut: () => ok(),
      oauth: {
        listGrants: () => ok([{ client: { id: "demo", name: "Claude", uri: "", logo_uri: "" }, scopes: [], granted_at: t.guides[0].created_at }]),
        revokeGrant: () => ok({}),
        getAuthorizationDetails: () =>
          ok({
            authorization_id: "demo",
            redirect_uri: "https://claude.ai/api/mcp/auth_callback",
            client: { id: "demo", name: "Claude", uri: "", logo_uri: "" },
            user: usuario,
            scope: "",
          }),
        approveAuthorization: () => ok({ redirect_url: "/ajustes" }),
        denyAuthorization: () => ok({ redirect_url: "/ajustes" }),
      },
    },
  } as unknown as SupabaseClient;
}
