import assert from "node:assert/strict";
import {
  CanvasApi,
  estaEntregada,
  LecturaFallida,
  siguiente,
  snapshotCurso,
  TokenInvalido,
} from "./canvas.ts";

const BASE = "https://udd.instructure.com";

function fetchFalso(rutas: Record<string, { status?: number; body: unknown; link?: string }>): typeof fetch {
  return ((entrada: string | URL | Request) => {
    const url = new URL(String(entrada));
    const clave = url.pathname +
      (url.searchParams.get("page") ? `?page=${url.searchParams.get("page")}` : "");
    const r = rutas[clave] ?? rutas[url.pathname];
    if (!r) return Promise.resolve(new Response("[]", { status: 404 }));
    const headers = new Headers({ "content-type": "application/json" });
    if (r.link) headers.set("link", r.link);
    return Promise.resolve(new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers }));
  }) as typeof fetch;
}

Deno.test("sigue la paginacion del header Link", async () => {
  const api = new CanvasApi(
    BASE,
    "t",
    fetchFalso({
      "/api/v1/courses/1/assignments": {
        body: [{ id: 1 }],
        link: `<${BASE}/api/v1/courses/1/assignments?page=2&per_page=100>; rel="next"`,
      },
      "/api/v1/courses/1/assignments?page=2": { body: [{ id: 2 }] },
    }),
  );
  const items = await api.lista<{ id: number }>("/courses/1/assignments");
  assert.deepEqual(items.map((i) => i.id), [1, 2]);
  assert.equal(siguiente('<a>; rel="prev", <b>; rel="next"'), "b");
});

Deno.test("401 en /users/self es token invalido", async () => {
  const api = new CanvasApi(BASE, "t", fetchFalso({ "/api/v1/users/self": { status: 401, body: {} } }));
  await assert.rejects(() => api.objeto("/users/self"), TokenInvalido);
});

Deno.test("snapshot: archivos de modulos, carpetas y anuncios sin repetir", async () => {
  const api = new CanvasApi(
    BASE,
    "t",
    fetchFalso({
      "/api/v1/courses/7/discussion_topics": {
        body: [
          {
            id: 10,
            title: "Bienvenida",
            message: "<p>hola</p>",
            posted_at: "2026-11-01T12:00:00Z",
            html_url: "u",
            attachments: [{
              id: 300,
              display_name: "pauta.pdf",
              size: 5,
              updated_at: "2026-11-01T00:00:00Z",
            }],
          },
          { id: 11, title: "Programado", posted_at: null },
        ],
      },
      "/api/v1/courses/7/assignments": { body: [{ id: 20, name: "Tarea 1", due_at: null }] },
      "/api/v1/courses/7/modules": {
        body: [{
          id: 30,
          name: "Semana 1",
          position: 1,
          items: [
            { id: 31, type: "File", content_id: 100, title: "Clase 1" },
            { id: 32, type: "File", content_id: 200, title: "Guía" },
          ],
        }],
      },
      "/api/v1/courses/7/folders": { body: [{ id: 5, full_name: "course files/Guías" }] },
      // La pestana Archivos esta oculta.
      "/api/v1/courses/7/files": { status: 403, body: {} },
      "/api/v1/courses/7/files/100": {
        body: { id: 100, display_name: "clase1.pdf", size: 10, updated_at: "2026-11-02T00:00:00Z" },
      },
      "/api/v1/courses/7/files/200": {
        body: { id: 200, display_name: "guia.pdf", size: 20, updated_at: "2026-11-02T00:00:00Z" },
      },
    }),
  );
  const snap = await snapshotCurso(api, 7);
  assert.deepEqual(snap.announcements.map((a) => a.canvas_id), [10]);
  assert.equal(snap.assignments[0].canvas_url, `${BASE}/courses/7/assignments/20`);
  assert.deepEqual(snap.module_items.map((i) => i.file_id), [100, 200]);
  assert.deepEqual(
    snap.files.map((f) => [f.canvas_id, f.source, f.source_label]),
    [[100, "modulos", "Semana 1"], [200, "modulos", "Semana 1"], [300, "anuncios", "Bienvenida"]],
  );
});

Deno.test("un 500 persistente es lectura fallida, no lista vacia", async () => {
  const api = new CanvasApi(
    BASE,
    "t",
    fetchFalso({ "/api/v1/courses/8/assignments": { status: 500, body: {} } }),
  );
  await assert.rejects(() => snapshotCurso(api, 8), LecturaFallida);
});

Deno.test("una tarea enviada, con nota o eximida ya no esta pendiente", () => {
  assert.equal(estaEntregada({ id: 1 }), false);
  assert.equal(
    estaEntregada({ id: 1, submission: { workflow_state: "unsubmitted", submitted_at: null } }),
    false,
  );
  assert.equal(
    estaEntregada({
      id: 1,
      submission: { workflow_state: "submitted", submitted_at: "2026-11-01T00:00:00Z" },
    }),
    true,
  );
  assert.equal(estaEntregada({ id: 1, submission: { workflow_state: "graded" } }), true);
  assert.equal(estaEntregada({ id: 1, submission: { workflow_state: "unsubmitted", excused: true } }), true);
});
