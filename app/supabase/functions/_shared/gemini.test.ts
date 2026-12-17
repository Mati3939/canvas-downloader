import assert from "node:assert/strict";
import {
  ajustarMarcas,
  cuerpoPedido,
  ErrorGemini,
  leerRespuesta,
  mimeParaGemini,
  unirPartes,
} from "./gemini.ts";

Deno.test("ajusta las marcas de tiempo al inicio de la parte", () => {
  assert.equal(ajustarMarcas("[00:00] Hola\n[09:30] Chao", 600), "[10:00] Hola\n[19:30] Chao");
  assert.equal(ajustarMarcas("[05:00] fin", 3300), "[1:00:00] fin");
});

Deno.test("une las partes en orden con el desfase de cada una", () => {
  const texto = unirPartes([
    { idx: 1, duration_s: 600, transcript: "[00:10] segunda" },
    { idx: 0, duration_s: 600.4, transcript: "[00:00] primera" },
  ]);
  assert.equal(texto, "[00:00] primera\n\n[10:10] segunda");
});

Deno.test("mime sin codecs", () => {
  assert.equal(mimeParaGemini("audio/mp4;codecs=mp4a.40.2"), "audio/mp4");
  assert.equal(mimeParaGemini("audio/webm; codecs=opus"), "audio/webm");
});

Deno.test("una respuesta cortada se reintenta", () => {
  assert.throws(
    () =>
      leerRespuesta({ candidates: [{ content: { parts: [{ text: "algo" }] }, finishReason: "MAX_TOKENS" }] }),
    (e: unknown) => e instanceof ErrorGemini && e.reintentable,
  );
  assert.deepEqual(
    leerRespuesta({
      candidates: [{ content: { parts: [{ text: " hola " }, { text: "mundo" }] }, finishReason: "STOP" }],
    }),
    { texto: "hola mundo", finishReason: "STOP" },
  );
});

Deno.test("apaga el razonamiento solo en 2.5 Flash", () => {
  const audio = new Uint8Array([1, 2, 3]);
  assert.ok(cuerpoPedido(audio, "audio/mp4", 0, 10, "gemini-2.5-flash").generationConfig.thinkingConfig);
  assert.equal(
    cuerpoPedido(audio, "audio/mp4", 0, 10, "gemini-2.5-pro").generationConfig.thinkingConfig,
    undefined,
  );
});
