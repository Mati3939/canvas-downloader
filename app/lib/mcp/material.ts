import { unzipSync, strFromU8 } from "fflate";
import { extractText, getDocumentProxy } from "unpdf";

/** Texto de un archivo del ramo, una entrada por pagina o diapositiva. */
export type TextoArchivo = { paginas: string[]; unidad: "página" | "diapositiva" | "parte" };

export class MaterialIlegible extends Error {}

const MAX_BYTES = 25 * 1024 * 1024;
/** Un archivo comprimido que se infla mas que esto no es una presentacion. */
const MAX_INFLADO = 60 * 1024 * 1024;

const entidades: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const sinEntidades = (t: string) =>
  t
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10)))
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, n) => entidades[n]);

/** Texto de un XML de Office: `texto` son las etiquetas con letras (a:t, w:t)
 * y `parrafo` las que cierran una linea. */
function textoXml(xml: string, texto: string, parrafo: string): string {
  const patron = new RegExp(`<${texto}(?:\\s[^>]*)?>([^<]*)</${texto}>|</${parrafo}>`, "g");
  let salida = "";
  for (const m of xml.matchAll(patron)) salida += m[1] !== undefined ? sinEntidades(m[1]) : "\n";
  return salida.replace(/\n{2,}/g, "\n").trim();
}

function abrirZip(bytes: Uint8Array, quiero: RegExp): Map<string, string> {
  let total = 0;
  const archivos = unzipSync(bytes, {
    filter: (f) => {
      if (!quiero.test(f.name)) return false;
      total += f.originalSize;
      if (total > MAX_INFLADO) throw new MaterialIlegible("El archivo es demasiado grande para leerlo.");
      return true;
    },
  });
  return new Map(Object.entries(archivos).map(([n, b]) => [n, strFromU8(b)]));
}

const numero = (n: string) => Number(n.match(/(\d+)\.xml$/)?.[1] ?? 0);

export async function leerArchivo(nombre: string, bytes: Uint8Array): Promise<TextoArchivo> {
  const ext = nombre.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  const esPdf = strFromU8(bytes.subarray(0, 5)) === "%PDF-";

  if (esPdf) {
    const pdf = await getDocumentProxy(bytes);
    const { text } = await extractText(pdf, { mergePages: false });
    if (!text.some((p) => p.trim())) {
      throw new MaterialIlegible("Es un PDF escaneado (solo imágenes): no tiene texto que se pueda leer.");
    }
    return { paginas: text.map((p) => p.trim()), unidad: "página" };
  }
  if (ext === "pptx") {
    const zip = abrirZip(bytes, /^ppt\/(slides|notesSlides)\/[^/]+\.xml$/);
    const paginas = [...zip.keys()]
      .filter((n) => n.startsWith("ppt/slides/"))
      .sort((a, b) => numero(a) - numero(b))
      .map((n) => {
        const notas = zip.get(`ppt/notesSlides/notesSlide${numero(n)}.xml`);
        const textoNotas = notas ? textoXml(notas, "a:t", "a:p").replace(/^\d+$/gm, "").trim() : "";
        return textoXml(zip.get(n)!, "a:t", "a:p") + (textoNotas ? `\n[Notas] ${textoNotas}` : "");
      });
    return { paginas, unidad: "diapositiva" };
  }
  if (ext === "docx") {
    const xml = abrirZip(bytes, /^word\/document\.xml$/).get("word/document.xml");
    if (!xml) throw new MaterialIlegible("No se pudo leer el documento.");
    return { paginas: [textoXml(xml, "w:t", "w:p")], unidad: "parte" };
  }
  if (["txt", "md", "csv", "py", "sql", "json", "r", "js", "java", "c", "cpp", "ipynb", "tex"].includes(ext)) {
    return { paginas: [new TextDecoder().decode(bytes)], unidad: "parte" };
  }
  throw new MaterialIlegible(
    `No sé leer archivos .${ext || "sin extensión"}. Puedo con PDF, PowerPoint (.pptx), Word (.docx) y texto.`,
  );
}

/** Descarga con tope de tamano. */
export async function descargar(url: string): Promise<Uint8Array> {
  if (!url.startsWith("https://")) throw new MaterialIlegible("Canvas entregó una dirección inválida.");
  const resp = await fetch(url, { signal: AbortSignal.timeout(40_000), cache: "no-store" });
  if (!resp.ok) throw new MaterialIlegible(`Canvas no entregó el archivo (${resp.status}).`);
  if (Number(resp.headers.get("content-length") ?? 0) > MAX_BYTES) {
    await resp.body?.cancel();
    throw new MaterialIlegible("El archivo pesa más de 25 MB.");
  }
  const bytes = new Uint8Array(await resp.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES) throw new MaterialIlegible("El archivo pesa más de 25 MB.");
  return bytes;
}
