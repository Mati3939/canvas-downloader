import assert from "node:assert/strict";
import {
  ErrorGemini,
  leerInteraccion,
  mimeParaGemini,
  MODELO_AUDIO_RESPALDO,
  pedidoTranscripcion,
  pedirJson,
  segundos,
  transcribir,
} from "./gemini.ts";

type Pedido = { model: string; generation_config?: { transcription_config: Record<string, unknown> } };

/** Reemplaza `fetch` por `responder` mientras corre `fn`. */
async function conGemini(
  responder: (p: Pedido) => { status?: number; json?: unknown },
  fn: () => Promise<void>,
) {
  const original = globalThis.fetch;
  globalThis.fetch = ((_url: string, init: RequestInit) => {
    const r = responder(JSON.parse(String(init.body)));
    return Promise.resolve(new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200 }));
  }) as typeof fetch;
  try {
    await fn();
  } finally {
    globalThis.fetch = original;
  }
}

const salida = (text: string, annotations?: ReturnType<typeof palabra>[]) => ({
  status: "completed",
  steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text, annotations }] }],
});
const palabra = (text: string, i: number, speaker = "spk:0") => ({
  type: "word_info",
  text,
  speaker,
  start_offset: `${i}.100s`,
  end_offset: `${i}.900s`,
});
const AUDIO = new Uint8Array([1, 2, 3]);

Deno.test("el formato del iPhone se manda con el nombre que Gemini lista", () => {
  assert.equal(mimeParaGemini("audio/mp4;codecs=mp4a.40.2"), "audio/m4a");
  assert.equal(mimeParaGemini("audio/webm; codecs=opus"), "audio/webm");
  assert.equal(mimeParaGemini(""), "audio/m4a");
});

Deno.test("segundos en texto o en numero", () => {
  assert.equal(segundos("12.340s"), 12.34);
  assert.equal(segundos(3), 3);
  assert.equal(segundos(undefined), null);
  assert.equal(segundos("x"), null);
});

Deno.test("lee el texto y las palabras con tiempo y voz", () => {
  const r = leerInteraccion(salida("Hola mundo", [palabra("Hola", 0), palabra("mundo", 1)]));
  assert.equal(r.texto, "Hola mundo");
  assert.deepEqual(r.palabras[1], { texto: "mundo", inicio: 1.1, fin: 1.9, voz: "spk:0" });
});

Deno.test("una respuesta vacia o a medias se reintenta", () => {
  for (const malo of [salida(""), { ...salida("a"), status: "incomplete" }]) {
    assert.throws(() => leerInteraccion(malo), (e: unknown) => e instanceof ErrorGemini && e.reintentable);
  }
});

Deno.test("vocabulario y tiempos nunca van en el mismo pedido (Gemini lo rechaza)", () => {
  const cfg = (v: string[] | null) =>
    pedidoTranscripcion("x", "audio/m4a", "m", v).generation_config.transcription_config as Record<
      string,
      unknown
    >;
  assert.ok(cfg(null).mode && !cfg(null).custom_vocabulary);
  assert.ok(cfg(["Hessiano"]).custom_vocabulary && !cfg(["Hessiano"]).mode);
});

Deno.test("junta los tiempos de una pasada con los terminos de la otra", async () => {
  await conGemini(
    (p) => ({
      json: p.generation_config!.transcription_config.custom_vocabulary
        ? salida("La matriz Hessiana es simétrica siempre")
        : salida(
          "",
          ["La", "matriz", "se", "siana", "es", "simétrica", "siempre"].map((w, i) => palabra(w, i)),
        ),
    }),
    async () => {
      const r = await transcribir(AUDIO, "audio/mp4", "k", ["Hessiana"]);
      assert.equal(r.tramos[0].texto, "La matriz Hessiana es simétrica siempre");
      assert.equal(r.origen, "gemini-transcribe-1+vocabulario");
    },
  );
});

Deno.test("si la pasada del vocabulario falla, queda la de los tiempos", async () => {
  await conGemini(
    (p) =>
      p.generation_config!.transcription_config.custom_vocabulary
        ? { status: 400 }
        : { json: salida("", [palabra("Hola", 0)]) },
    async () =>
      assert.equal((await transcribir(AUDIO, "audio/mp4", "k", ["Hessiana"])).tramos[0].texto, "Hola"),
  );
});

Deno.test("si los modelos de transcripcion ya no existen usa el de respaldo", async () => {
  const pedidos: string[] = [];
  await conGemini(
    (p) => {
      pedidos.push(p.model);
      return p.model === MODELO_AUDIO_RESPALDO
        ? { json: salida("[00:05] Profe: Hola a todos.\n\n[01:00] ¿Entra en la prueba?") }
        : { status: 404 };
    },
    async () => {
      const { tramos, origen } = await transcribir(AUDIO, "audio/webm", "k");
      assert.equal(origen, MODELO_AUDIO_RESPALDO);
      assert.deepEqual(tramos, [
        { inicio: 5, hablante: "Profe", texto: "Hola a todos." },
        { inicio: 60, hablante: null, texto: "¿Entra en la prueba?" },
      ]);
    },
  );
  assert.deepEqual(pedidos, ["gemini-transcribe-1", "gemini-3.5-transcribe", MODELO_AUDIO_RESPALDO]);
});

Deno.test("una clave rechazada no se reintenta ni prueba otros modelos", async () => {
  let n = 0;
  await conGemini(() => (n++, { status: 403 }), async () => {
    await assert.rejects(
      transcribir(AUDIO, "audio/webm", "k"),
      (e: unknown) => e instanceof ErrorGemini && !e.reintentable,
    );
  });
  assert.equal(n, 1);
});

Deno.test("sin cuota en el modelo mejor, el resumen lo hace el siguiente", async () => {
  await conGemini(
    (p) => p.model === "gemini-3.8-flash" ? { status: 429 } : { json: salida('{"resumen":"ok"}') },
    async () => assert.deepEqual(await pedirJson("k", "i", "t", {}), { resumen: "ok" }),
  );
});

Deno.test("sin cuota en ninguno, se reintenta mas tarde", async () => {
  await conGemini(() => ({ status: 429 }), async () => {
    await assert.rejects(
      pedirJson("k", "i", "t", {}),
      (e: unknown) => e instanceof ErrorGemini && e.reintentable,
    );
  });
});
