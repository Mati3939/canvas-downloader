// API gratuita de Gemini (Interactions API): transcribir el audio de las
// clases y sacar lo importante de una transcripcion.
//
// Los modelos de Google cambian seguido (gemini-2.5-flash se retiro el 1 de
// diciembre de 2026), asi que cada pedido lleva una lista: si el primero ya
// no existe o se quedo sin cuota, sigue con el siguiente.
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { alinear, type Palabra, segmentosDePalabras, segmentosDeTexto, type Tramo } from "./tramos.ts";

const URL_INTERACCIONES = "https://generativelanguage.googleapis.com/v1beta/interactions";

/** Modelos hechos solo para transcribir: dan el tiempo de cada palabra y
 * distinguen voces. El segundo es el nombre anterior del primero. */
export const MODELOS_TRANSCRIPCION = ["gemini-transcribe-1", "gemini-3.5-transcribe"];
/** Modelo general que tambien entiende audio, si los de arriba fallan. */
export const MODELO_AUDIO_RESPALDO = "gemini-3.5-flash-lite";
/** Para leer una transcripcion completa: el mejor gratuito y uno con mas cuota. */
export const MODELOS_ANALISIS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];

/** Gemini acepta 20 MB por pedido; en base64 el audio crece un tercio. */
export const MAX_BYTES_EN_LINEA = 14 * 1024 * 1024;

export class ErrorGemini extends Error {
  constructor(
    mensaje: string,
    readonly reintentable: boolean,
    /** Con otro modelo podria resultar: no existe, sin cuota o pedido no soportado. */
    readonly probarOtro = false,
  ) {
    super(mensaje);
  }
}

/** Nombre del formato como lo espera Gemini. El iPhone graba "audio/mp4", que
 * es lo mismo que m4a pero con un nombre que Gemini no lista. */
export function mimeParaGemini(mime: string): string {
  const base = mime.split(";")[0].trim().toLowerCase();
  return !base || base === "audio/mp4" || base === "audio/x-m4a" ? "audio/m4a" : base;
}

// ------------------------------------------------------------------ respuesta

type Anotacion = {
  type?: string;
  text?: string;
  speaker?: string | number;
  start_offset?: string | number;
  end_offset?: string | number;
};
type Interaccion = {
  status?: string;
  output_text?: string;
  steps?: { type?: string; content?: { type?: string; text?: string; annotations?: Anotacion[] }[] }[];
};

/** "12.340s" o 12.34 -> 12.34 */
export function segundos(v: string | number | undefined): number | null {
  if (v === undefined || v === null) return null;
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

export function leerInteraccion(json: Interaccion): { texto: string; palabras: Palabra[] } {
  const contenido = (json.steps ?? [])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content ?? [])
    .filter((c) => c.text !== undefined);
  const texto = (contenido.map((c) => c.text ?? "").join("") || json.output_text || "").trim();
  const palabras: Palabra[] = [];
  for (const a of contenido.flatMap((c) => c.annotations ?? [])) {
    const inicio = segundos(a.start_offset);
    if (a.type !== "word_info" || !a.text?.trim() || inicio === null) continue;
    palabras.push({
      texto: a.text.trim(),
      inicio,
      fin: segundos(a.end_offset) ?? inicio,
      voz: a.speaker === undefined || a.speaker === "" ? null : String(a.speaker),
    });
  }
  if (json.status && json.status !== "completed") {
    throw new ErrorGemini(`Gemini no termino la respuesta (${json.status})`, true, true);
  }
  if (!texto && palabras.length === 0) throw new ErrorGemini("Gemini no devolvio texto", true);
  return { texto, palabras };
}

async function pedir(clave: string, cuerpo: Record<string, unknown>, limiteMs = 100_000) {
  const resp = await fetch(URL_INTERACCIONES, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": clave },
    // store: false para que Google no deje guardada la conversacion.
    body: JSON.stringify({ store: false, ...cuerpo }),
    signal: AbortSignal.timeout(limiteMs),
  });
  if (!resp.ok) {
    const detalle = (await resp.text()).slice(0, 300);
    const cuota = resp.status === 429;
    throw new ErrorGemini(
      `Gemini ${resp.status}: ${detalle}`,
      cuota || resp.status >= 500,
      cuota || [400, 404].includes(resp.status),
    );
  }
  return leerInteraccion(await resp.json());
}

/** Prueba los modelos en orden; solo pasa al siguiente si tiene sentido. */
async function conRespaldo<T>(modelos: string[], fn: (modelo: string) => Promise<T>): Promise<T> {
  let ultimo: unknown;
  let algunoReintentable = false;
  for (const modelo of modelos) {
    try {
      return await fn(modelo);
    } catch (e) {
      ultimo = e;
      if (!(e instanceof ErrorGemini)) throw e;
      algunoReintentable ||= e.reintentable;
      if (!e.probarOtro) throw e;
    }
  }
  const e = ultimo as ErrorGemini;
  throw new ErrorGemini(e.message, algunoReintentable, true);
}

// ------------------------------------------------------------------ transcribir

export function pedidoTranscripcion(
  audio: string,
  mime: string,
  modelo: string,
  vocabulario: string[] | null,
) {
  return {
    model: modelo,
    input: [{ type: "audio", data: audio, mime_type: mime }],
    generation_config: {
      transcription_config: {
        language_codes: ["es-419"],
        // El vocabulario propio no se puede combinar con tiempos ni voces:
        // por eso son dos pedidos que despues se alinean.
        ...(vocabulario
          ? { custom_vocabulary: vocabulario }
          : { mode: { type: "verbatim", timestamp_granularities: ["word"], diarization_mode: "speaker" } }),
      },
    },
  };
}

const INSTRUCCIONES_RESPALDO = [
  "Transcribe palabra por palabra este audio de una clase universitaria en español de Chile.",
  "No resumas, no te saltes partes y no te detengas antes de que termine el audio.",
  "Escribe en párrafos y empieza cada uno con una marca de tiempo [mm:ss] contada desde el inicio del audio, más o menos una por minuto.",
  'Si cambia quien habla y se nota, empieza el párrafo con "Profe:" o "Estudiante:" después de la marca.',
  "Si algo no se entiende escribe [inaudible]. No agregues títulos ni comentarios.",
].join("\n");

/**
 * Transcribe una parte (hasta ~10 minutos) en tramos con su tiempo y quien
 * habla. Si se entrega vocabulario del ramo, una segunda pasada corrige los
 * terminos tecnicos; si esa pasada falla, queda la primera.
 */
export async function transcribir(
  audio: Uint8Array,
  mimeOriginal: string,
  clave: string,
  vocabulario: string[] = [],
): Promise<{ tramos: Tramo[]; origen: string }> {
  if (audio.byteLength > MAX_BYTES_EN_LINEA) {
    throw new ErrorGemini("la parte pesa mas de 14 MB", false);
  }
  const datos = encodeBase64(audio);
  const mime = mimeParaGemini(mimeOriginal);

  try {
    return await conRespaldo(MODELOS_TRANSCRIPCION, async (modelo) => {
      const [conTiempos, conVocabulario] = await Promise.all([
        pedir(clave, pedidoTranscripcion(datos, mime, modelo, null)),
        vocabulario.length
          ? pedir(clave, pedidoTranscripcion(datos, mime, modelo, vocabulario)).catch(() => null)
          : null,
      ]);
      if (conTiempos.palabras.length === 0) {
        return { tramos: segmentosDeTexto(conTiempos.texto), origen: modelo };
      }
      const palabras = conVocabulario
        ? alinear(conTiempos.palabras, conVocabulario.texto)
        : conTiempos.palabras;
      return {
        tramos: segmentosDePalabras(palabras),
        origen: conVocabulario ? `${modelo}+vocabulario` : modelo,
      };
    });
  } catch (e) {
    // Una clave rechazada o un audio invalido no se arreglan con otro modelo.
    if (!(e instanceof ErrorGemini) || !(e.probarOtro || e.reintentable)) throw e;
    const { texto } = await pedir(clave, {
      model: MODELO_AUDIO_RESPALDO,
      input: [{ type: "audio", data: datos, mime_type: mime }, {
        type: "text",
        text: INSTRUCCIONES_RESPALDO,
      }],
    });
    return { tramos: segmentosDeTexto(texto), origen: MODELO_AUDIO_RESPALDO };
  }
}

// ------------------------------------------------------------------ JSON con esquema

/** Pide una respuesta en JSON que cumple `esquema`. */
export function pedirJson<T>(
  clave: string,
  instrucciones: string,
  texto: string,
  esquema: Record<string, unknown>,
  modelos: string[] = MODELOS_ANALISIS,
): Promise<T> {
  return conRespaldo(modelos, async (modelo) => {
    const r = await pedir(clave, {
      model: modelo,
      system_instruction: instrucciones,
      input: texto,
      response_format: { type: "text", mime_type: "application/json", schema: esquema },
    });
    try {
      return JSON.parse(r.texto) as T;
    } catch {
      throw new ErrorGemini("Gemini devolvio un JSON invalido", true, true);
    }
  });
}
