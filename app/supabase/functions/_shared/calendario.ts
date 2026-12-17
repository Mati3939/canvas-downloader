// Lee la "direccion secreta en formato iCal" de Google Calendar y arma las
// filas de `calendar_events`: los bloques de clases (eventos cuya
// descripcion lleva la marca de horario) y las evaluaciones (certamenes,
// pruebas, controles, examenes, entregas). Es el reemplazo en la nube de
// worker/calendario.py, que leia el calendario con OAuth desde el PC.
//
// La direccion iCal no vence ni necesita iniciar sesion, por eso sirve para
// correr sin el PC. Las repeticiones se expanden aqui mismo.
import ICAL from "npm:ical.js@2.2.1";

export const MARCA_HORARIO_POR_DEFECTO = "[Horario";
export const DIAS_ATRAS = 7;
export const DIAS_ADELANTE = 42;
const LARGO_MAX_DESCRIPCION = 2000;
const MAX_REPETICIONES = 500;

const PATRON_EVALUACION = new RegExp(
  String.raw`(^|[^\p{L}\p{N}])(certamen(es)?|pruebas?|control(es)?|ex[aá]men(es)?|evaluaci[oó]n(es)?` +
    String.raw`|interrogaci[oó]n(es)?|solemnes?|quiz|entregas?)(?=$|[^\p{L}\p{N}])`,
  "iu",
);

export type FilaEvento = {
  google_id: string;
  title: string;
  location: string | null;
  description: string | null;
  start_at: string;
  end_at: string;
  all_day: boolean;
  kind: "clase" | "evaluacion";
  html_link: string | null;
};

export function ventana(ahora: Date = new Date()): [Date, Date] {
  const dia = 24 * 3600 * 1000;
  return [
    new Date(ahora.getTime() - DIAS_ATRAS * dia),
    new Date(ahora.getTime() + DIAS_ADELANTE * dia),
  ];
}

export function clasificar(
  titulo: string,
  descripcion: string,
  marca: string,
): "clase" | "evaluacion" | null {
  if (marca && descripcion.includes(marca)) return "clase";
  if (PATRON_EVALUACION.test(titulo)) return "evaluacion";
  return null;
}

/** "20261103T130000Z": el sufijo que usa la API de Google en los ids de
 * cada repeticion de un evento (`<id>_<sufijo>`). Asi los ids coinciden con
 * los que publicaba el trabajador del PC y la poda no los duplica. */
function sufijoRepeticion(t: ICAL.Time): string {
  if (t.isDate) {
    return t.toString().replaceAll("-", "");
  }
  return t
    .convertToZone(ICAL.Timezone.utcTimezone)
    .toString()
    .replaceAll("-", "")
    .replaceAll(":", "");
}

function idBase(uid: string): string {
  return uid.replace(/@google\.com$/, "");
}

/** Evento de dia completo: se guarda a las 04:00 UTC (medianoche o 01:00 en
 * Chile), asi la fecha local es siempre la del evento. Igual que el PC. */
function isoDiaCompleto(t: ICAL.Time): string {
  return `${t.toString().slice(0, 10)}T04:00:00Z`;
}

function iso(t: ICAL.Time): string {
  return t.toJSDate().toISOString();
}

function fila(
  id: string,
  e: ICAL.Event,
  inicio: ICAL.Time,
  fin: ICAL.Time,
  tipo: "clase" | "evaluacion",
): FilaEvento {
  const diaCompleto = inicio.isDate;
  const descripcion = (e.description ?? "").slice(0, LARGO_MAX_DESCRIPCION);
  return {
    google_id: id,
    title: e.summary ?? "",
    location: e.location || null,
    description: descripcion || null,
    start_at: diaCompleto ? isoDiaCompleto(inicio) : iso(inicio),
    end_at: diaCompleto ? isoDiaCompleto(fin) : iso(fin),
    all_day: diaCompleto,
    kind: tipo,
    html_link: null,
  };
}

/**
 * Filas de clases y evaluaciones del calendario `ics` cuyo inicio cae en
 * [desde, hasta), con las repeticiones expandidas (incluidas sus
 * excepciones y fechas borradas).
 */
export function leerEventos(
  ics: string,
  desde: Date,
  hasta: Date,
  marca: string = MARCA_HORARIO_POR_DEFECTO,
): FilaEvento[] {
  const vcal = new ICAL.Component(ICAL.parse(ics));
  for (const tz of vcal.getAllSubcomponents("vtimezone")) {
    ICAL.TimezoneService.register(tz);
  }

  const vevents = vcal.getAllSubcomponents("vevent");
  const maestros = new Map<string, ICAL.Event>();
  const excepciones: ICAL.Event[] = [];
  for (const comp of vevents) {
    const e = new ICAL.Event(comp);
    if (e.isRecurrenceException()) excepciones.push(e);
    else maestros.set(e.uid, e);
  }
  for (const ex of excepciones) {
    maestros.get(ex.uid)?.relateException(ex);
  }

  const filas: FilaEvento[] = [];
  const dentro = (t: ICAL.Time) => {
    const ms = t.isDate ? new Date(isoDiaCompleto(t)).getTime() : t.toJSDate().getTime();
    return ms >= desde.getTime() && ms < hasta.getTime();
  };
  const cancelado = (e: ICAL.Event) =>
    (e.component.getFirstPropertyValue("status") ?? "")
      .toString()
      .toUpperCase() === "CANCELLED";

  for (const e of maestros.values()) {
    if (!e.isRecurring()) {
      if (cancelado(e)) continue;
      const tipo = clasificar(e.summary ?? "", e.description ?? "", marca);
      if (tipo && dentro(e.startDate)) {
        filas.push(fila(idBase(e.uid), e, e.startDate, e.endDate, tipo));
      }
      continue;
    }

    const it = e.iterator();
    let n = 0;
    for (let t = it.next(); t && n < MAX_REPETICIONES; t = it.next(), n++) {
      const ms = t.isDate ? new Date(isoDiaCompleto(t)).getTime() : t.toJSDate().getTime();
      if (ms >= hasta.getTime()) break;
      const det = e.getOccurrenceDetails(t);
      if (!dentro(det.startDate)) continue;
      const item = det.item;
      if (cancelado(item)) continue;
      const tipo = clasificar(
        item.summary ?? "",
        item.description ?? "",
        marca,
      );
      if (!tipo) continue;
      const id = `${idBase(e.uid)}_${sufijoRepeticion(det.recurrenceId)}`;
      filas.push(fila(id, item, det.startDate, det.endDate, tipo));
    }
  }

  // Excepciones movidas a la ventana desde una fecha original fuera de ella
  // no las ve el iterador del maestro: se agregan si faltan.
  const vistos = new Set(filas.map((f) => f.google_id));
  for (const ex of excepciones) {
    if (cancelado(ex) || !maestros.has(ex.uid)) continue;
    const id = `${idBase(ex.uid)}_${sufijoRepeticion(ex.recurrenceId)}`;
    if (vistos.has(id) || !dentro(ex.startDate)) continue;
    const tipo = clasificar(ex.summary ?? "", ex.description ?? "", marca);
    if (tipo) filas.push(fila(id, ex, ex.startDate, ex.endDate, tipo));
  }

  return filas.sort((a, b) => a.start_at.localeCompare(b.start_at));
}
