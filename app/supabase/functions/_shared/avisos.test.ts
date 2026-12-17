import assert from "node:assert/strict";
import { cuando, elegirAvisos, esDeNoche, type Preferencias } from "./avisos.ts";

const todo: Preferencias = { clases: true, anuncios: true, entregas: true };
const ramos = new Map([[1, "Cálculo Multivariable"]]);
// Miercoles 17 de diciembre de 2026, 10:00 en Santiago (UTC-3).
const ahora = new Date("2026-12-17T13:00:00Z");

function avisos(extra: Partial<Parameters<typeof elegirAvisos>[0]>, momento = ahora) {
  return elegirAvisos(
    { preferencias: todo, eventos: [], anuncios: [], entregas: [], ramos, ...extra },
    momento,
  );
}

Deno.test("avisa la clase que empieza y no la de mas tarde", () => {
  const r = avisos({
    eventos: [
      {
        google_id: "a_1",
        title: "[Horario] Cálculo",
        start_at: "2026-12-17T13:03:00Z",
        all_day: false,
        kind: "clase",
      },
      { google_id: "b_1", title: "Física", start_at: "2026-12-17T15:00:00Z", all_day: false, kind: "clase" },
      { google_id: "c_1", title: "Química", start_at: "2026-12-17T12:40:00Z", all_day: false, kind: "clase" },
    ],
  });
  assert.equal(r.length, 1);
  assert.equal(r[0].titulo, "Va a empezar Cálculo");
  assert.equal(r[0].url, "/grabar?evento=a_1");
  assert.equal(r[0].clave, "clase:a_1");
});

Deno.test("avisa anuncios nuevos de ramos visibles, no los iniciales", () => {
  const r = avisos({
    anuncios: [
      {
        canvas_id: 9,
        course_id: 1,
        title: "Cambio de sala",
        inicial: false,
        first_seen_at: "2026-12-17T12:50:00Z",
      },
      { canvas_id: 8, course_id: 1, title: "Viejo", inicial: true, first_seen_at: "2026-12-17T12:50:00Z" },
      {
        canvas_id: 7,
        course_id: 2,
        title: "Ramo oculto",
        inicial: false,
        first_seen_at: "2026-12-17T12:50:00Z",
      },
    ],
  });
  assert.deepEqual(r.map((a) => a.clave), ["anuncio:9"]);
  assert.equal(r[0].titulo, "Anuncio nuevo en Cálculo Multivariable");
});

Deno.test("avisa entregas y pruebas a menos de 24 horas", () => {
  const r = avisos({
    entregas: [
      { canvas_id: 5, course_id: 1, name: "Tarea 3", canvas_due_at: "2026-12-18T02:59:00Z" },
      { canvas_id: 6, course_id: 1, name: "Tarea 4", canvas_due_at: "2026-12-20T02:59:00Z" },
    ],
    eventos: [
      {
        google_id: "p_1",
        title: "Solemne 2",
        start_at: "2026-12-18T11:30:00Z",
        all_day: false,
        kind: "evaluacion",
      },
    ],
  });
  assert.deepEqual(r.map((a) => a.titulo), ["Entrega hoy a las 23:59", "Evaluación mañana a las 08:30"]);
  assert.equal(r[0].cuerpo, "Tarea 3 · Cálculo Multivariable");
});

Deno.test("de noche espera, salvo las clases", () => {
  const noche = new Date("2026-12-17T04:00:00Z"); // 01:00 en Santiago
  assert.ok(esDeNoche(noche));
  assert.ok(!esDeNoche(ahora));
  const r = avisos(
    {
      entregas: [{ canvas_id: 5, course_id: 1, name: "Tarea 3", canvas_due_at: "2026-12-17T10:00:00Z" }],
      anuncios: [{
        canvas_id: 9,
        course_id: 1,
        title: "x",
        inicial: false,
        first_seen_at: "2026-12-17T03:50:00Z",
      }],
    },
    noche,
  );
  assert.equal(r.length, 0);
});

Deno.test("cuando dice hoy, mañana o el dia", () => {
  assert.equal(cuando(new Date("2026-12-19T13:00:00Z"), ahora), "el sábado a las 10:00");
  assert.equal(cuando(new Date("2026-12-18T04:00:00Z"), ahora, true), "mañana");
});

Deno.test("respeta las preferencias", () => {
  const r = elegirAvisos(
    {
      preferencias: { clases: false, anuncios: true, entregas: false },
      eventos: [
        {
          google_id: "a_1",
          title: "Cálculo",
          start_at: "2026-12-17T13:00:00Z",
          all_day: false,
          kind: "clase",
        },
      ],
      anuncios: [],
      entregas: [{ canvas_id: 5, course_id: 1, name: "Tarea 3", canvas_due_at: "2026-12-18T02:59:00Z" }],
      ramos,
    },
    ahora,
  );
  assert.equal(r.length, 0);
});
