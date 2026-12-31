export type Grabacion = {
  id: string;
  course_id: number | null;
  calendar_google_id: string | null;
  title: string;
  started_at: string;
  ended_at: string | null;
  status: "grabando" | "subida" | "transcrita" | "error";
  transcript: string | null;
  summary_md: string | null;
  /** Migracion 0006. */
  analisis_estado?: "pendiente" | "procesando" | "listo" | "error" | null;
  conservar_audio?: boolean;
  audio_borrado_at?: string | null;
};

/** Un trozo de la transcripcion, con el segundo en que empieza. */
export type Tramo = { inicio_s: number; hablante: string | null; texto: string };

export type Momento = {
  tipo: "tema" | "importante" | "fecha";
  titulo: string;
  cita: string;
  inicio_s: number;
  fecha: string | null;
};

/** Dias que se guarda el audio de una clase ya transcrita (el mismo plazo de
 * la edge function `transcribir`). La transcripcion se queda siempre. */
export const DIAS_AUDIO = 21;

/** Cuando se borra solo el audio de esta clase, o null si no se borra. */
export function borradoDeAudio(
  g: Pick<Grabacion, "ended_at" | "status" | "conservar_audio" | "audio_borrado_at">,
): Date | null {
  if (g.status !== "transcrita" || !g.ended_at || g.conservar_audio || g.audio_borrado_at) return null;
  return new Date(new Date(g.ended_at).getTime() + DIAS_AUDIO * 86_400_000);
}

/**
 * Tramos de una transcripcion guardada como texto ("[mm:ss] Profe: ..."),
 * para las clases de antes de que existiera la tabla de tramos.
 */
export function tramosDeTexto(texto: string): Tramo[] {
  let inicio = 0;
  return texto
    .split(/\n{2,}|\n(?=\[\d)/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const m = p.match(/^\[(?:(\d+):)?(\d{1,2}):(\d{2})\]\s*/);
      if (m) inicio = Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
      const resto = m ? p.slice(m[0].length) : p;
      const quien = resto.match(/^(Profe|Estudiante):\s*/);
      return {
        inicio_s: inicio,
        hablante: quien ? quien[1] : null,
        texto: quien ? resto.slice(quien[0].length) : resto,
      };
    });
}

export type ParteResumen = {
  idx: number;
  status: "pendiente" | "procesando" | "transcrita" | "error";
  duration_s: number;
  attempts: number;
  last_error: string | null;
};

/** Una clase como la devuelve COLUMNAS_GRABACION_LISTA. */
export type FilaGrabacion = Omit<Grabacion, "transcript" | "summary_md"> & { recording_parts: ParteResumen[] };

export const COLUMNAS_GRABACION_LISTA =
  "id, course_id, calendar_google_id, title, started_at, ended_at, status, recording_parts(idx, status, duration_s, attempts, last_error)";

export type EstadoVisible = {
  texto: string;
  tono: "rojo" | "acento" | "exito" | "aviso" | "neutro";
  enProceso: boolean;
};

/** Como se le muestra al usuario el estado de una grabacion. */
export function estadoVisible(
  g: Pick<Grabacion, "status">,
  partes: Pick<ParteResumen, "status">[],
): EstadoVisible {
  const listas = partes.filter((p) => p.status === "transcrita").length;
  switch (g.status) {
    case "transcrita":
      return { texto: "Transcrita", tono: "exito", enProceso: false };
    case "error":
      return { texto: "Con errores", tono: "aviso", enProceso: false };
    case "grabando":
      return { texto: "Grabando", tono: "rojo", enProceso: true };
    case "subida":
      return {
        texto: partes.length ? `Transcribiendo ${listas}/${partes.length}` : "Subiendo",
        tono: "acento",
        enProceso: true,
      };
  }
}

/** Duracion total sumando las partes, en minutos redondeados. */
export function minutosGrabados(partes: Pick<ParteResumen, "duration_s">[]): number {
  return Math.round(partes.reduce((s, p) => s + Number(p.duration_s), 0) / 60);
}

export function textoDuracion(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
