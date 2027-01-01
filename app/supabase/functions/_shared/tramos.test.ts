import assert from "node:assert/strict";
import {
  alinear,
  nombresDeVoces,
  type Palabra,
  segmentosDePalabras,
  segmentosDeTexto,
  textoDeTramos,
  unirPartes,
  vocabularioDelRamo,
} from "./tramos.ts";

/** Palabras de medio segundo, una tras otra. "2|hola" es la voz 2. */
function dichas(texto: string, desde = 0): Palabra[] {
  return texto.split(" ").map((w, i) => {
    const [voz, t] = w.includes("|") ? w.split("|") : ["0", w];
    return { texto: t, inicio: desde + i * 0.5, fin: desde + i * 0.5 + 0.4, voz };
  });
}

Deno.test("quien mas habla es el profe; con una voz o voces parejas no se etiqueta", () => {
  assert.deepEqual([...nombresDeVoces(dichas("a b c d e 1|f 2|g"))], [["0", "Profe"], ["1", "Estudiante"], [
    "2",
    "Estudiante",
  ]]);
  assert.equal(nombresDeVoces(dichas("a b c")).size, 0);
  assert.equal(nombresDeVoces(dichas("a b 1|c 1|d")).size, 0);
});

Deno.test("corta al cambiar de voz, en pausas largas y al terminar una frase larga", () => {
  const t = segmentosDePalabras([
    ...dichas("Hoy vemos matrices y sus propiedades. 1|¿Entra 1|todo?"),
    ...dichas("Sí, entra todo.", 20),
  ]);
  assert.deepEqual(t.map((x) => [x.hablante, x.texto, x.inicio]), [
    ["Profe", "Hoy vemos matrices y sus propiedades.", 0],
    ["Estudiante", "¿Entra todo?", 3],
    ["Profe", "Sí, entra todo.", 20],
  ]);
  const largo = segmentosDePalabras(dichas(Array(100).fill("uno dos tres.").join(" ")));
  assert.ok(largo.length >= 4);
  assert.ok(largo.every((x) => x.texto.endsWith(".")));
});

Deno.test("sin puntuacion igual corta cada minuto", () => {
  assert.equal(segmentosDePalabras(dichas(Array(300).fill("bla").join(" "))).length, 3);
});

Deno.test("alinear corrige terminos y no toca lo demas", () => {
  const p = dichas("la matriz se siana es simétrica y define la curvatura");
  const r = alinear(p, "la matriz hessiana es simétrica y define la curvatura");
  assert.equal(r.map((x) => x.texto).join(" "), "la matriz hessiana es simétrica y define la curvatura");
  assert.equal(r[2].inicio, p[2].inicio);
  assert.equal(r[2].fin, p[3].fin);
});

Deno.test("alinear no inventa ni borra frases", () => {
  const p = dichas("primero veamos el gradiente y después la optimización con restricciones");
  const orig = p.map((x) => x.texto).join(" ");
  // A la otra version le sobra o le falta un pedazo: manda la que tiene tiempos.
  assert.equal(
    alinear(p, "primero veamos bueno ya el gradiente y después la optimización con restricciones").map((x) =>
      x.texto
    )
      .join(" "),
    orig,
  );
  assert.equal(
    alinear(p, "primero veamos el gradiente la optimización con restricciones").map((x) => x.texto).join(" "),
    orig,
  );
  // Un resumen u otro audio no se parece: se ignora entero.
  assert.equal(alinear(p, "se habló de cálculo").length, p.length);
  assert.equal(alinear(p, "a b c d e f g h i j").map((x) => x.texto).join(" "), orig);
});

Deno.test("alinear no mezcla lo que dijeron dos personas", () => {
  const p = dichas("uno dos tres cuatro 1|sinco seis siete ocho");
  assert.equal(alinear(p, "uno dos tres quatro cinco seis siete ocho")[4].texto, "sinco");
});

Deno.test("alinear una parte de 10 minutos es rapido", () => {
  const texto = Array.from({ length: 1800 }, (_, i) => `palabra${i % 700}`).join(" ");
  const t0 = performance.now();
  alinear(dichas(texto), texto);
  assert.ok(performance.now() - t0 < 1000);
});

Deno.test("vocabulario: materia si, relleno no", () => {
  const v = vocabularioDelRamo("Cálculo Multivariable", [
    "Clase_05-Gradiente y Hessiano.pdf",
    "Guía 3 Hessiano (pauta).docx",
    "Semana 4",
    "MultiplicadoresDeLagrange.pptx",
    "Uso de SQL en la práctica",
    "INTRODUCCION AL CURSO",
  ]);
  assert.deepEqual(v.slice(0, 2), ["Cálculo", "Multivariable"]);
  for (const t of ["Hessiano", "Gradiente", "Lagrange", "SQL"]) assert.ok(v.includes(t), t);
  for (const t of ["Clase", "Guía", "Semana", "pauta", "pdf", "INTRODUCCION", "AL"]) {
    assert.ok(!v.includes(t), t);
  }
});

Deno.test("texto con marcas a tramos", () => {
  assert.deepEqual(segmentosDeTexto("[00:00] Profe: Hola\na todos\n[1:02:03] Estudiante: ¿Qué?\n\nsigue"), [
    { inicio: 0, hablante: "Profe", texto: "Hola a todos" },
    { inicio: 3723, hablante: "Estudiante", texto: "¿Qué?" },
    { inicio: 3723, hablante: null, texto: "sigue" },
  ]);
  assert.deepEqual(segmentosDeTexto("  "), []);
});

Deno.test("une las partes en orden, tambien las de antes que solo tienen texto", () => {
  const t = unirPartes([
    { idx: 1, duration_s: 600, segments: [{ inicio: 10, hablante: "Profe", texto: "segunda" }] },
    { idx: 0, duration_s: 600.4, segments: null, transcript: "[00:00] primera" },
  ]);
  assert.equal(textoDeTramos(t), "[00:00] primera\n\n[10:10] Profe: segunda");
});
