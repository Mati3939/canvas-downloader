// Que avisos mandar a un usuario en este momento. Funcion pura: recibe lo
// que hay en la base y devuelve los avisos; la funcion `avisos` se encarga
// de no repetirlos (tabla avisos_enviados) y de enviarlos.

export type Preferencias = { clases: boolean; anuncios: boolean; entregas: boolean };

export type EventoCal = {
  google_id: string;
  title: string;
  start_at: string;
  all_day: boolean;
  kind: "clase" | "evaluacion";
};
export type AnuncioNuevo = {
  canvas_id: number;
  course_id: number;
  title: string;
  inicial: boolean;
  first_seen_at: string;
};
export type Entrega = { canvas_id: number; course_id: number; name: string; canvas_due_at: string };

/** Una fecha que se dijo en clase (tabla class_moments), sin hora. */
export type FechaDicha = {
  recording_id: string;
  n: number;
  course_id: number | null;
  titulo: string;
  fecha: string;
  inicio_s: number;
};
export type GuiaNueva = { id: string; title: string; created_at: string };

export type Aviso = { clave: string; titulo: string; cuerpo: string; url: string };

const MIN = 60_000;
const HORA = 60 * MIN;
/** Una clase se avisa desde 5 minutos antes hasta 10 despues de empezar. */
export const CLASE_ANTES = 5 * MIN;
export const CLASE_DESPUES = 10 * MIN;
/** Anuncios vistos por primera vez hace menos de esto (cubre la noche, que
 * se salta). */
export const ANUNCIO_VENTANA = 12 * HORA;
/** Una guia que Claude acaba de guardar. */
export const GUIA_VENTANA = 12 * HORA;
/** De noche no se avisan anuncios, entregas ni pruebas: esperan a las 8. */
export const NOCHE_DESDE = 23;
export const NOCHE_HASTA = 8;
/** Entregas y pruebas: un aviso cuando faltan menos de 24 horas. */
export const CERCA = 24 * HORA;

const hora = new Intl.DateTimeFormat("es-CL", {
  timeZone: "America/Santiago",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const diaHora = new Intl.DateTimeFormat("es-CL", {
  timeZone: "America/Santiago",
  weekday: "long",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const dia = new Intl.DateTimeFormat("es-CL", {
  timeZone: "America/Santiago",
  weekday: "long",
  day: "numeric",
});
const fechaCorta = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" });
const horaNumero = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Santiago",
  hour: "numeric",
  hourCycle: "h23",
});

export function esDeNoche(ahora: Date): boolean {
  const h = Number(horaNumero.format(ahora));
  return h >= NOCHE_DESDE || h < NOCHE_HASTA;
}

/** "hoy a las 23:59", "mañana a las 10:00" o "el viernes a las 10:00". */
export function cuando(fecha: Date, ahora: Date, todoElDia = false): string {
  const d = fechaCorta.format(fecha);
  const hoy = fechaCorta.format(ahora);
  const manana = fechaCorta.format(new Date(ahora.getTime() + 24 * HORA));
  const h = todoElDia ? "" : ` a las ${hora.format(fecha)}`;
  if (d === hoy) return `hoy${h}`;
  if (d === manana) return `mañana${h}`;
  return todoElDia ? `el ${dia.format(fecha)}` : `el ${diaHora.format(fecha).replace(/,? /, " a las ")}`;
}

/** "[Horario] Cálculo" -> "Cálculo": el titulo de la clase sin marcas. */
function limpiarTitulo(t: string): string {
  return t.replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim() || t;
}

export function elegirAvisos(
  datos: {
    preferencias: Preferencias;
    eventos: EventoCal[];
    anuncios: AnuncioNuevo[];
    entregas: Entrega[];
    fechasDichas?: FechaDicha[];
    guias?: GuiaNueva[];
    ramos: Map<number, string>;
  },
  ahora: Date,
): Aviso[] {
  const t = ahora.getTime();
  const avisos: Aviso[] = [];
  const { preferencias: p, ramos } = datos;
  const noche = esDeNoche(ahora);

  if (p.clases) {
    for (const e of datos.eventos) {
      if (e.kind !== "clase" || e.all_day) continue;
      const inicio = new Date(e.start_at).getTime();
      if (inicio - t > CLASE_ANTES || t - inicio > CLASE_DESPUES) continue;
      avisos.push({
        clave: `clase:${e.google_id}`,
        titulo: `${inicio > t ? "Va a empezar" : "Empezó"} ${limpiarTitulo(e.title)}`,
        cuerpo: "Toca para grabar la clase.",
        url: `/grabar?evento=${encodeURIComponent(e.google_id)}`,
      });
    }
  }

  if (p.anuncios && !noche) {
    for (const a of datos.anuncios) {
      if (a.inicial || !ramos.has(a.course_id)) continue;
      if (t - new Date(a.first_seen_at).getTime() > ANUNCIO_VENTANA) continue;
      avisos.push({
        clave: `anuncio:${a.canvas_id}`,
        titulo: `Anuncio nuevo en ${ramos.get(a.course_id)}`,
        cuerpo: a.title || "Sin título",
        url: `/anuncio/${a.canvas_id}`,
      });
    }
  }

  if (p.entregas && !noche) {
    for (const x of datos.entregas) {
      if (!ramos.has(x.course_id)) continue;
      const vence = new Date(x.canvas_due_at);
      const falta = vence.getTime() - t;
      if (falta <= 0 || falta > CERCA) continue;
      avisos.push({
        clave: `entrega:${x.canvas_id}:${x.canvas_due_at}`,
        titulo: `Entrega ${cuando(vence, ahora)}`,
        cuerpo: `${x.name} · ${ramos.get(x.course_id)}`,
        url: `/tarea/${x.canvas_id}`,
      });
    }
    for (const e of datos.eventos) {
      if (e.kind !== "evaluacion") continue;
      const inicio = new Date(e.start_at);
      const falta = inicio.getTime() - t;
      if (falta <= 0 || falta > CERCA) continue;
      avisos.push({
        clave: `prueba:${e.google_id}:${e.start_at}`,
        titulo: `Evaluación ${cuando(inicio, ahora, e.all_day)}`,
        cuerpo: limpiarTitulo(e.title),
        url: "/horario",
      });
    }
    const manana = fechaCorta.format(new Date(t + 24 * HORA));
    for (const f of datos.fechasDichas ?? []) {
      if (f.fecha !== manana) continue;
      if (f.course_id !== null && !ramos.has(f.course_id)) continue;
      avisos.push({
        clave: `dicho:${f.recording_id}:${f.n}`,
        titulo: `Mañana: ${f.titulo}`,
        cuerpo: `Se dijo en clase${
          f.course_id !== null ? ` de ${ramos.get(f.course_id)}` : ""
        }. Toca para escucharlo.`,
        url: `/grabaciones/${f.recording_id}?t=${Math.floor(f.inicio_s)}`,
      });
    }
  }

  if (!noche) {
    for (const g of datos.guias ?? []) {
      if (t - new Date(g.created_at).getTime() > GUIA_VENTANA) continue;
      avisos.push({
        clave: `guia:${g.id}`,
        titulo: "Tu guía está lista",
        cuerpo: g.title,
        url: `/guias/${g.id}`,
      });
    }
  }

  return avisos;
}

/**
 * El mensaje que viaja al dispositivo. Es un Web Push declarativo: desde
 * iOS 18.4 el propio sistema lo muestra y abre la pagina, sin depender de
 * que el service worker siga instalado (iOS lo borra si la app no se usa por
 * un tiempo). Los navegadores que no lo conocen lo leen en public/sw.js.
 */
export function mensajePush(a: Aviso, base: string) {
  return {
    web_push: 8030,
    notification: {
      title: a.titulo,
      body: a.cuerpo,
      navigate: new URL(a.url, base).href,
      lang: "es",
      tag: a.clave,
    },
  };
}
