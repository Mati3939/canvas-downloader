// Transcripcion de audio con la API gratuita de Gemini.
//
// Cada parte de una grabacion dura como mucho ~10 minutos y se transcribe
// en su propio pedido. Asi la respuesta nunca es tan larga como para que el
// modelo corte o resuma (lo que pasaba al pedirle una hora completa de una
// vez), y si una parte falla se reintenta solo esa.
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

export const MODELO_POR_DEFECTO = "gemini-2.5-flash";
/** Gemini acepta hasta 20 MB por pedido con el audio incluido. */
export const MAX_BYTES_EN_LINEA = 19 * 1024 * 1024;

export class ErrorGemini extends Error {
  constructor(mensaje: string, readonly reintentable: boolean) {
    super(mensaje);
  }
}

export function instrucciones(parte: number, totalMinutos: number): string {
  return [
    `Transcribe palabra por palabra este audio de una clase universitaria en español de Chile.`,
    `Es la parte ${parte + 1} de una grabación más larga y dura unos ${
      Math.max(1, Math.round(totalMinutos))
    } minutos.`,
    ``,
    `Reglas:`,
    `- Transcribe todo, de principio a fin. No resumas, no te saltes partes y no te detengas antes de que termine el audio.`,
    `- Escribe en párrafos. Empieza cada párrafo con una marca de tiempo [mm:ss] contada desde el inicio de esta parte, más o menos una por minuto.`,
    `- Si cambia quien habla y se nota, indícalo con "Profe:" o "Estudiante:" al inicio del párrafo.`,
    `- Si algo no se entiende escribe [inaudible]. Si hay un silencio largo escribe [silencio].`,
    `- No agregues títulos, comentarios ni nada que no se haya dicho.`,
  ].join("\n");
}

/** "audio/mp4;codecs=mp4a.40.2" -> "audio/mp4" */
export function mimeParaGemini(mime: string): string {
  return mime.split(";")[0].trim().toLowerCase() || "audio/mp4";
}

export function cuerpoPedido(
  audio: Uint8Array,
  mime: string,
  parte: number,
  minutos: number,
  modelo: string,
) {
  const config: Record<string, unknown> = { temperature: 0, maxOutputTokens: 32768 };
  // En la familia 2.5 Flash el "razonamiento" no aporta a una transcripcion y
  // gasta cuota: se apaga.
  if (modelo.startsWith("gemini-2.5-flash")) config.thinkingConfig = { thinkingBudget: 0 };
  return {
    contents: [
      {
        role: "user",
        parts: [
          { inline_data: { mime_type: mimeParaGemini(mime), data: encodeBase64(audio) } },
          { text: instrucciones(parte, minutos) },
        ],
      },
    ],
    generationConfig: config,
  };
}

type RespuestaGemini = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};

/** Texto y motivo de termino. Lanza si la respuesta vino cortada o vacia. */
export function leerRespuesta(json: RespuestaGemini): { texto: string; finishReason: string } {
  if (json.promptFeedback?.blockReason) {
    throw new ErrorGemini(`Gemini bloqueo el audio (${json.promptFeedback.blockReason})`, false);
  }
  const c = json.candidates?.[0];
  const texto = (c?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
  const finishReason = c?.finishReason ?? "DESCONOCIDO";
  if (finishReason === "MAX_TOKENS") {
    throw new ErrorGemini("la transcripcion salio cortada (MAX_TOKENS)", true);
  }
  if (!texto) throw new ErrorGemini(`Gemini no devolvio texto (${finishReason})`, true);
  return { texto, finishReason };
}

export async function transcribir(
  audio: Uint8Array,
  mime: string,
  parte: number,
  minutos: number,
  clave: string,
  modelo: string = MODELO_POR_DEFECTO,
): Promise<{ texto: string; finishReason: string }> {
  if (audio.byteLength > MAX_BYTES_EN_LINEA) {
    throw new ErrorGemini("la parte pesa mas de 19 MB", false);
  }
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": clave },
      body: JSON.stringify(cuerpoPedido(audio, mime, parte, minutos, modelo)),
      signal: AbortSignal.timeout(110_000),
    },
  );
  if (!resp.ok) {
    const detalle = (await resp.text()).slice(0, 300);
    // 429 = cuota del plan gratis; 5xx = Google con problemas: se reintenta.
    throw new ErrorGemini(`Gemini ${resp.status}: ${detalle}`, resp.status === 429 || resp.status >= 500);
  }
  return leerRespuesta(await resp.json());
}

// ------------------------------------------------------------------ union

function mmss(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.floor(total % 60);
  const dos = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${dos(m)}:${dos(s)}` : `${dos(m)}:${dos(s)}`;
}

/** Pasa las marcas [mm:ss] de una parte a tiempo de la grabacion completa. */
export function ajustarMarcas(texto: string, desfaseSegundos: number): string {
  return texto.replace(/\[(?:(\d{1,2}):)?(\d{1,3}):(\d{2})\]/g, (_m, h, m, s) => {
    const seg = Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s);
    return `[${mmss(seg + desfaseSegundos)}]`;
  });
}

/** Junta las partes en orden en una sola transcripcion. */
export function unirPartes(partes: { idx: number; duration_s: number; transcript: string | null }[]): string {
  const ordenadas = [...partes].sort((a, b) => a.idx - b.idx);
  let desfase = 0;
  const bloques: string[] = [];
  for (const p of ordenadas) {
    bloques.push(ajustarMarcas((p.transcript ?? "").trim(), Math.round(desfase)));
    desfase += Number(p.duration_s);
  }
  return bloques.filter(Boolean).join("\n\n");
}
