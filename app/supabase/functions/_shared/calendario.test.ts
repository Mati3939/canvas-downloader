import assert from "node:assert/strict";
import { clasificar, leerEventos } from "./calendario.ts";

const TZ = `BEGIN:VTIMEZONE
TZID:America/Santiago
X-LIC-LOCATION:America/Santiago
BEGIN:STANDARD
TZOFFSETFROM:-0300
TZOFFSETTO:-0400
TZNAME:-04
DTSTART:19700405T000000
RRULE:FREQ=YEARLY;BYMONTH=4;BYDAY=1SU
END:STANDARD
BEGIN:DAYLIGHT
TZOFFSETFROM:-0400
TZOFFSETTO:-0300
TZNAME:-03
DTSTART:19700906T000000
RRULE:FREQ=YEARLY;BYMONTH=9;BYDAY=1SU
END:DAYLIGHT
END:VTIMEZONE`;

function ics(...eventos: string[]) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Google Inc//Google Calendar 70.9054//EN",
    TZ,
    ...eventos,
    "END:VCALENDAR",
  ].join("\r\n");
}

const CLASE_SEMANAL = `BEGIN:VEVENT
DTSTART;TZID=America/Santiago:20261102T083000
DTEND;TZID=America/Santiago:20261102T100000
RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20261231T235959Z
EXDATE;TZID=America/Santiago:20261109T083000
UID:abc123@google.com
SUMMARY:Cálculo Multivariable
LOCATION:Sala 204
DESCRIPTION:[Horario] catedra
END:VEVENT`;

const CLASE_MOVIDA = `BEGIN:VEVENT
DTSTART;TZID=America/Santiago:20261117T150000
DTEND;TZID=America/Santiago:20261117T163000
RECURRENCE-ID;TZID=America/Santiago:20261116T083000
UID:abc123@google.com
SUMMARY:Cálculo Multivariable (recuperativa)
DESCRIPTION:[Horario] catedra
END:VEVENT`;

const CERTAMEN = `BEGIN:VEVENT
DTSTART;VALUE=DATE:20261120
DTEND;VALUE=DATE:20261121
UID:cert1@google.com
SUMMARY:Certamen 2 Física
END:VEVENT`;

const CUMPLE = `BEGIN:VEVENT
DTSTART;VALUE=DATE:20261105
DTEND;VALUE=DATE:20261106
UID:cumple@google.com
SUMMARY:Cumple de la Anto
END:VEVENT`;

const desde = new Date("2026-11-01T00:00:00Z");
const hasta = new Date("2026-11-24T00:00:00Z");

Deno.test("expande la clase semanal con sus ids de repeticion de Google", () => {
  const filas = leerEventos(ics(CLASE_SEMANAL), desde, hasta);
  const ids = filas.map((f) => f.google_id);
  // 2, (9 borrado), 16, 23 de noviembre. 08:30 en Chile (UTC-3) = 11:30Z.
  assert.deepEqual(ids, [
    "abc123_20261102T113000Z",
    "abc123_20261116T113000Z",
    "abc123_20261123T113000Z",
  ]);
  assert.equal(filas[0].start_at, "2026-11-02T11:30:00.000Z");
  assert.equal(filas[0].end_at, "2026-11-02T13:00:00.000Z");
  assert.equal(filas[0].kind, "clase");
  assert.equal(filas[0].location, "Sala 204");
});

Deno.test("aplica las excepciones movidas", () => {
  const filas = leerEventos(ics(CLASE_SEMANAL, CLASE_MOVIDA), desde, hasta);
  const movida = filas.find((f) => f.google_id === "abc123_20261116T113000Z");
  assert.ok(movida);
  assert.equal(movida.title, "Cálculo Multivariable (recuperativa)");
  assert.equal(movida.start_at, "2026-11-17T18:00:00.000Z");
});

Deno.test("evaluaciones de dia completo a las 04:00Z y nada mas", () => {
  const filas = leerEventos(ics(CERTAMEN, CUMPLE), desde, hasta);
  assert.equal(filas.length, 1);
  assert.deepEqual(filas[0], {
    google_id: "cert1",
    title: "Certamen 2 Física",
    location: null,
    description: null,
    start_at: "2026-11-20T04:00:00Z",
    end_at: "2026-11-21T04:00:00Z",
    all_day: true,
    kind: "evaluacion",
    html_link: null,
  });
});

Deno.test("clasificar respeta palabras completas", () => {
  assert.equal(clasificar("Control 3 de química", "", "[Horario"), "evaluacion");
  assert.equal(clasificar("Examen final", "", "[Horario"), "evaluacion");
  assert.equal(clasificar("Controlar la tarea", "", "[Horario"), null);
  assert.equal(clasificar("Álgebra", "algo [Horario]", "[Horario"), "clase");
});
