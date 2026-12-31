import assert from "node:assert/strict";
import { comprobar, fechaRazonable } from "./analisis.ts";
import type { Tramo } from "./tramos.ts";

const CLASE = new Date("2026-11-03T10:00:00-03:00");
const TRAMOS: Tramo[] = [
  { inicio: 0, hablante: "Profe", texto: "Buenos días, hoy vamos a ver el gradiente y qué significa." },
  {
    inicio: 40,
    hablante: "Profe",
    texto: "El gradiente apunta hacia donde la función crece más rápido, ojo con esto que siempre",
  },
  {
    inicio: 70,
    hablante: "Profe",
    texto: "lo pregunto en la solemne. El próximo martes hay control de esta unidad.",
  },
];

Deno.test("cada punto queda en el minuto donde se dijo", () => {
  const r = comprobar(
    {
      resumen: " Se vio el gradiente. ",
      temas: [{ titulo: "Gradiente", cita: "hoy vamos a ver el gradiente" }],
      importante: [{
        titulo: "Hacia dónde apunta",
        cita: "[00:40] ojo con esto que siempre lo pregunto en la solemne",
      }],
      fechas: [{
        titulo: "Control",
        cita: "El próximo martes hay control de esta unidad",
        fecha: "2026-11-10",
      }],
    },
    TRAMOS,
    CLASE,
  );
  assert.equal(r.resumen, "Se vio el gradiente.");
  assert.deepEqual(r.momentos.map((m) => [m.tipo, m.inicio_s, m.fecha]), [
    ["tema", 0, null],
    ["importante", 40, null],
    ["fecha", 70, "2026-11-10"],
  ]);
  assert.equal(r.momentos[1].cita, "ojo con esto que siempre lo pregunto en la solemne");
});

Deno.test("lo que nadie dijo se descarta", () => {
  const r = comprobar(
    {
      importante: [
        { titulo: "Inventado", cita: "el teorema de Stokes entra completo en el examen final" },
        { titulo: "Cita muy corta", cita: "el gradiente" },
        { titulo: "Sin cita" },
        { titulo: "Mezcla", cita: "ojo con esto porque el examen final vale el doble este semestre" },
      ],
    },
    TRAMOS,
    CLASE,
  );
  assert.equal(r.momentos.length, 0);
  assert.equal(r.descartados, 4);
});

Deno.test("acepta diferencias chicas de tildes, puntuacion y alguna palabra", () => {
  const r = comprobar(
    { importante: [{ titulo: "x", cita: "El gradiente apunta a donde la funcion crece mas rapido" }] },
    TRAMOS,
    CLASE,
  );
  assert.equal(r.momentos[0]?.inicio_s, 40);
});

Deno.test("fechas imposibles quedan sin fecha", () => {
  assert.equal(fechaRazonable("2026-11-10", CLASE), "2026-11-10");
  for (const f of ["2025-11-10", "2028-01-01", "martes", "2026-13-40", "", null, undefined]) {
    assert.equal(fechaRazonable(f, CLASE), null);
  }
});
