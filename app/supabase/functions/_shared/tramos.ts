// De las palabras con tiempo que entrega el transcriptor a los tramos que se
// leen, se buscan y se tocan para escuchar. Todo son funciones puras.

export type Palabra = { texto: string; inicio: number; fin: number; voz: string | null };
/** `inicio` en segundos desde el comienzo de la parte (o de la clase). */
export type Tramo = { inicio: number; hablante: string | null; texto: string };

export function normalizar(t: string): string {
  return t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "");
}

// ------------------------------------------------------------------ quien habla

/** Con menos que esto la voz principal no se nota: mejor no poner nombres. */
const PROPORCION_PROFE = 0.6;

/**
 * El transcriptor solo dice "voz 0" y "voz 1". En una clase, quien habla la
 * mayor parte del tiempo es el profe; las otras voces son estudiantes. Con
 * una sola voz, o si ninguna domina, no se etiqueta.
 */
export function nombresDeVoces(palabras: Palabra[]): Map<string, string> {
  const cuenta = new Map<string, number>();
  for (const p of palabras) if (p.voz !== null) cuenta.set(p.voz, (cuenta.get(p.voz) ?? 0) + 1);
  const total = [...cuenta.values()].reduce((a, b) => a + b, 0);
  const orden = [...cuenta.entries()].sort((a, b) => b[1] - a[1]);
  if (orden.length < 2 || orden[0][1] / total < PROPORCION_PROFE) return new Map();
  return new Map(orden.map(([voz], i) => [voz, i === 0 ? "Profe" : "Estudiante"]));
}

// ------------------------------------------------------------------ tramos

/** Largo comodo de un tramo: despues de esto se corta en la proxima frase. */
const SEGUNDOS_IDEAL = 30;
const SEGUNDOS_MAXIMO = 60;
/** Una pausa asi de larga siempre separa. */
const PAUSA = 4;

export function segmentosDePalabras(palabras: Palabra[]): Tramo[] {
  const nombres = nombresDeVoces(palabras);
  const nombre = (p: Palabra) => (p.voz === null ? null : nombres.get(p.voz) ?? null);
  const tramos: Tramo[] = [];
  let actual: Palabra[] = [];
  const cerrar = () => {
    if (actual.length === 0) return;
    tramos.push({
      inicio: Math.round(actual[0].inicio * 10) / 10,
      hablante: nombre(actual[0]),
      texto: actual.map((p) => p.texto).join(" ").replace(/\s+([.,;:!?…])/g, "$1"),
    });
    actual = [];
  };
  for (const p of palabras) {
    const previa = actual[actual.length - 1];
    if (previa) {
      const dura = previa.fin - actual[0].inicio;
      const finDeFrase = /[.!?…]["')]?$/.test(previa.texto);
      if (
        nombre(p) !== nombre(previa) || p.inicio - previa.fin >= PAUSA || dura >= SEGUNDOS_MAXIMO ||
        (dura >= SEGUNDOS_IDEAL && finDeFrase)
      ) cerrar();
    }
    actual.push(p);
  }
  cerrar();
  return tramos;
}

/** Tramos de un texto corrido con marcas [mm:ss] y "Profe:" (el modelo de
 * respaldo), o sin marcas. */
export function segmentosDeTexto(texto: string): Tramo[] {
  const tramos: Tramo[] = [];
  let inicio = 0;
  for (const trozo of texto.split(/\n{2,}|\n(?=\[?\d)|\n(?=(?:Profe|Estudiante):)/)) {
    let t = trozo.trim();
    const marca = t.match(/^\[(?:(\d{1,2}):)?(\d{1,3}):(\d{2})\]\s*/);
    if (marca) {
      inicio = Number(marca[1] ?? 0) * 3600 + Number(marca[2]) * 60 + Number(marca[3]);
      t = t.slice(marca[0].length);
    }
    const quien = t.match(/^(Profe|Estudiante):\s*/i);
    if (quien) t = t.slice(quien[0].length);
    if (!t) continue;
    tramos.push({
      inicio,
      hablante: quien ? (quien[1].toLowerCase() === "profe" ? "Profe" : "Estudiante") : null,
      texto: t.replace(/\s*\n\s*/g, " "),
    });
  }
  return tramos;
}

// ------------------------------------------------------------------ vocabulario

/** Un cambio mas largo que esto no es un termino mal oido, es otra frase. */
const MAX_CAMBIO = 5;

/**
 * Pone en las palabras con tiempo los terminos de la version que uso el
 * vocabulario del ramo. Compara las dos transcripciones palabra a palabra
 * (subsecuencia comun mas larga) y solo toma reemplazos cortos entre
 * palabras iguales; lo que sobra o falta en una de las dos se ignora.
 */
export function alinear(palabras: Palabra[], corregido: string): Palabra[] {
  const otras = corregido.split(/\s+/).filter(Boolean);
  const a = palabras.map((p) => normalizar(p.texto));
  const b = otras.map(normalizar);
  const n = a.length;
  const m = b.length;
  // Dos versiones muy distintas no se pueden comparar con confianza.
  if (n === 0 || m === 0 || m < n * 0.6 || m > n * 1.6 || n * m > 16_000_000) return palabras;

  const ancho = m + 1;
  const lcs = new Uint16Array((n + 1) * ancho);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * ancho + j] = a[i] === b[j]
        ? lcs[(i + 1) * ancho + j + 1] + 1
        : Math.max(lcs[(i + 1) * ancho + j], lcs[i * ancho + j + 1]);
    }
  }
  if (lcs[0] < n * 0.5) return palabras;

  const salida: Palabra[] = [];
  let i = 0;
  let j = 0;
  while (i < n) {
    if (j < m && a[i] === b[j]) {
      // Misma palabra: se prefiere como la escribio el vocabulario (mayusculas).
      salida.push({ ...palabras[i], texto: otras[j] });
      i++;
      j++;
      continue;
    }
    const i0 = i;
    const j0 = j;
    while (i < n && !(j < m && a[i] === b[j])) {
      if (j < m && lcs[i * ancho + j + 1] >= lcs[(i + 1) * ancho + j]) j++;
      else i++;
    }
    const viejas = palabras.slice(i0, i);
    const nuevas = otras.slice(j0, j);
    const esReemplazo = viejas.length > 0 && nuevas.length > 0 && viejas.length <= MAX_CAMBIO &&
      nuevas.length <= MAX_CAMBIO && viejas.every((p) => p.voz === viejas[0].voz);
    if (esReemplazo) {
      salida.push({
        ...viejas[0],
        fin: viejas[viejas.length - 1].fin,
        texto: nuevas.join(" "),
      });
    } else salida.push(...viejas);
  }
  return salida;
}

/** Palabras de nombres de archivos y modulos que no son materia. */
const COMUNES = new Set(
  ("clase clases semana unidad modulo guia guias tarea tareas control controles solemne solemnes prueba pruebas " +
    "examen pauta pautas ejercicio ejercicios ayudantia ayudantias presentacion presentaciones material apunte apuntes " +
    "resumen introduccion bienvenida bienvenidos programa syllabus calendario rubrica entrega entregas parte final " +
    "version copia nuevo nueva para como sobre entre desde hasta ramo curso taller laboratorio anexo anexos lectura " +
    "lecturas video videos grabacion archivo archivos documento enunciado solucion soluciones formato datos bibliografia " +
    "primera segunda tercera primer segundo tercer sesion teoria practica trabajo grupo grupos individual instrucciones")
    .split(" "),
);

/** Google recomienda unos 100 terminos; con mas, empeora. */
const MAX_TERMINOS = 100;

/**
 * Terminos del ramo para ayudar al transcriptor, sacados de los nombres de
 * modulos, archivos y tareas: "Clase_05-Gradiente y Hessiano.pdf" aporta
 * "Gradiente" y "Hessiano". Primero los que mas se repiten.
 */
export function vocabularioDelRamo(nombreRamo: string, titulos: string[]): string[] {
  const cuenta = new Map<string, { forma: string; n: number }>();
  for (const t of [nombreRamo, nombreRamo, ...titulos]) {
    const limpio = t.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[_\-–—]+/g, " ")
      // "HojaDeEjercicios" -> "Hoja De Ejercicios"
      .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2");
    for (const palabra of limpio.split(/[^\p{L}]+/u)) {
      const clave = normalizar(palabra);
      const sigla = /^\p{Lu}{2,6}$/u.test(palabra) && limpio !== limpio.toUpperCase();
      if ((clave.length < 5 && !sigla) || COMUNES.has(clave)) continue;
      const v = cuenta.get(clave);
      if (v) v.n++;
      else cuenta.set(clave, { forma: palabra, n: 1 });
    }
  }
  return [...cuenta.values()].sort((x, y) => y.n - x.n).slice(0, MAX_TERMINOS).map((v) => v.forma);
}

// ------------------------------------------------------------------ union

export function mmss(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.floor(total % 60);
  const dos = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${dos(m)}:${dos(s)}` : `${dos(m)}:${dos(s)}`;
}

/** Junta las partes en orden, con los tiempos contados desde el inicio de la clase. */
export function unirPartes(
  partes: { idx: number; duration_s: number; segments: Tramo[] | null; transcript?: string | null }[],
): Tramo[] {
  let desfase = 0;
  const salida: Tramo[] = [];
  for (const p of [...partes].sort((x, y) => x.idx - y.idx)) {
    // Las partes de antes de la migracion 0006 solo tienen el texto.
    for (const t of p.segments ?? segmentosDeTexto(p.transcript ?? "")) {
      salida.push({ ...t, inicio: Math.round((t.inicio + desfase) * 10) / 10 });
    }
    desfase += Number(p.duration_s);
  }
  return salida;
}

/** La transcripcion para leer o copiar: "[mm:ss] Profe: ...". */
export function textoDeTramos(tramos: Tramo[]): string {
  return tramos.map((t) => `[${mmss(t.inicio)}] ${t.hablante ? `${t.hablante}: ` : ""}${t.texto}`).join(
    "\n\n",
  );
}
