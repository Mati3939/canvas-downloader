import katex from "katex";
import { Marked } from "marked";
import sanitizeHtml from "sanitize-html";

// Las guias las escribe Claude en Markdown con formulas en LaTeX. Las
// formulas se convierten a MathML, que el iPhone y los navegadores actuales
// dibujan solos: no hay que bajar fuentes ni otra libreria al telefono.

const marked = new Marked({ gfm: true, breaks: false });

function formula(tex: string, bloque: boolean): string {
  const mathml = katex.renderToString(tex, {
    displayMode: bloque,
    output: "mathml",
    throwOnError: false,
    // \href y parecidos no: la guia no puede traer enlaces escondidos.
    trust: false,
    maxExpand: 200,
    maxSize: 20,
  });
  return bloque ? `<div class="formula">${mathml}</div>` : mathml;
}

/** Codigo (no se toca), $$...$$, \[...\], \(...\) y $...$. Para que "$5 y $6"
 * no sea una formula, el $ no puede tener espacios por dentro ni un numero
 * justo despues. */
const TROZOS =
  /(```[\s\S]*?(?:```|$)|`[^`\n]+`)|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$\w])\$(?![\s$])((?:\\.|[^$\\\n])*?[^\s\\])\$(?![\d$])/g;

export function guiaAHtml(md: string): string {
  const formulas: string[] = [];
  const conMarcas = md.replace(TROZOS, (todo, codigo, d1, d2, l1, l2) => {
    if (codigo) return todo;
    const bloque = d1 !== undefined || d2 !== undefined;
    formulas.push(formula((d1 ?? d2 ?? l1 ?? l2).trim(), bloque));
    const marca = `\uE000${formulas.length - 1}\uE001`;
    return bloque ? `\n\n${marca}\n\n` : marca;
  });
  const html = sanitizeHtml(marked.parse(conMarcas, { async: false }), {
    allowedTags: [
      "p", "br", "hr", "strong", "b", "em", "i", "u", "s", "del", "sub", "sup", "h1", "h2", "h3", "h4", "h5", "h6",
      "ul", "ol", "li", "blockquote", "pre", "code", "a", "table", "thead", "tbody", "tr", "th", "td", "details", "summary",
    ],
    // Sin imagenes: una imagen externa avisaria a otro sitio cada vez que se
    // abre la guia.
    allowedAttributes: { a: ["href", "target", "rel"], ol: ["start"] },
    allowedSchemes: ["https", "http", "mailto"],
    transformTags: {
      a: (_t, at) => ({
        tagName: "a",
        attribs: at.href?.startsWith("/") && !at.href.startsWith("//")
          ? { href: at.href }
          : { ...(at.href ? { href: at.href } : {}), target: "_blank", rel: "noopener noreferrer" },
      }),
    },
  });
  return html
    // Una formula sola en su linea no va dentro de un parrafo.
    .replace(/<p>\uE000(\d+)\uE001<\/p>/g, (_, i) => formulas[Number(i)])
    // Dentro de una etiqueta (un enlace con $x$) no: romperia sus comillas.
    .replace(/<[^>]*>|\uE000(\d+)\uE001/g, (todo, i) =>
      i === undefined ? todo.replace(/[\uE000\uE001]/g, "") : (formulas[Number(i)] ?? ""));
}
