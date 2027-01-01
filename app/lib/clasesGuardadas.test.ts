import { describe, expect, it } from "vitest";
import { borradoDeAudio, tramosDeTexto } from "./grabaciones";
import { proximasEntregas } from "./tareas";
import { textoDeHtml } from "./textoPlano";

describe("audio que se borra solo", () => {
  const g = { ended_at: "2026-11-01T12:00:00Z", status: "transcrita" as const, conservar_audio: false, audio_borrado_at: null };
  it("a los 21 dias, solo si la clase ya esta escrita y no se pidio guardar", () => {
    expect(borradoDeAudio(g)?.toISOString()).toBe("2026-11-22T12:00:00.000Z");
    expect(borradoDeAudio({ ...g, conservar_audio: true })).toBeNull();
    expect(borradoDeAudio({ ...g, status: "error" })).toBeNull();
    expect(borradoDeAudio({ ...g, audio_borrado_at: "2026-11-22T12:00:00Z" })).toBeNull();
  });
});

describe("transcripciones de antes", () => {
  it("se leen como tramos", () => {
    expect(tramosDeTexto("[00:00] Hola\n\n[1:02:03] Profe: chao")).toEqual([
      { inicio_s: 0, hablante: null, texto: "Hola" },
      { inicio_s: 3723, hablante: "Profe", texto: "chao" },
    ]);
    expect(tramosDeTexto("")).toEqual([]);
  });
});

describe("tareas entregadas", () => {
  it("dejan de aparecer como pendientes", () => {
    const ahora = new Date("2026-11-01T12:00:00Z");
    const t = { course_id: 1, name: "x", canvas_url: "", canvas_due_at: "2026-11-02T12:00:00Z" };
    const r = proximasEntregas([{ ...t, canvas_id: 1, entregada: true }, { ...t, canvas_id: 2, entregada: false }, { ...t, canvas_id: 3 }], new Set([1]), ahora, 7);
    expect(r.map((x) => x.canvas_id)).toEqual([2, 3]);
  });
});

describe("texto de Canvas para Claude", () => {
  it("conserva parrafos y listas, sin etiquetas", () => {
    expect(textoDeHtml("<p>Hola&nbsp;<b>a</b> todos</p><ul><li>uno</li><li>dos &lt; tres</li></ul><script>x()</script>")).toBe(
      "Hola a todos\n\n- uno\n- dos < tres",
    );
  });
});
