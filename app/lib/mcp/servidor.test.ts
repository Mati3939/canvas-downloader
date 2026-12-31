import { zipSync, strToU8 } from "fflate";
import { createMcpHandler } from "mcp-handler";
import { describe, expect, it, vi } from "vitest";
import { clienteDemo } from "@/lib/demo/cliente";
import { leerArchivo, MaterialIlegible } from "./material";
import { INSTRUCCIONES, registrarHerramientas } from "./servidor";

const CLASE = "00000000-0000-4000-8000-0000000000a1";
const clientePara = vi.fn(() => clienteDemo());

const handler = createMcpHandler((s) => registrarHerramientas(s, { clientePara, origen: "https://app.test" }), {
  serverInfo: { name: "better-canvas", version: "1.0.0" },
  instructions: INSTRUCCIONES,
});

async function pedir(method: string, params: Record<string, unknown> = {}, conToken = true) {
  const req = new Request("https://app.test/api/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (conToken) req.auth = { token: "tok", clientId: "c", scopes: [], extra: { userId: "u" } };
  const texto = await (await handler(req)).text();
  // La respuesta puede venir como JSON o como un evento.
  return JSON.parse(texto.match(/^data: (.*)$/m)?.[1] ?? texto).result;
}
const usar = async (name: string, args: Record<string, unknown> = {}, conToken = true) => {
  const r = await pedir("tools/call", { name, arguments: args }, conToken);
  return { texto: r.content[0].text as string, error: Boolean(r.isError) };
};

describe("servidor MCP", () => {
  it("ofrece las herramientas y marca cuales solo leen", async () => {
    const { tools } = await pedir("tools/list");
    const lee = tools.filter((t: { annotations: { readOnlyHint: boolean } }) => t.annotations.readOnlyHint);
    expect(tools).toHaveLength(10);
    expect(tools.length - lee.length).toBe(2);
    expect(tools.every((t: { annotations: { destructiveHint?: boolean } }) => !t.annotations.destructiveHint)).toBe(true);
  });

  it("usa el token de cada pedido, y sin token no entrega nada", async () => {
    await usar("mis_ramos");
    expect(clientePara).toHaveBeenLastCalledWith("tok");
    clientePara.mockClear();
    expect(await usar("mis_ramos", {}, false)).toEqual({ texto: "Falta iniciar sesión.", error: true });
    expect(clientePara).not.toHaveBeenCalled();
  });

  it("lista ramos con sus ids", async () => {
    expect((await usar("mis_ramos")).texto).toContain("Cálculo Multivariable (ramo_id 101): 1 clases transcritas, 1 guías");
  });

  it("junta lo que viene, incluido lo que solo se dijo en clase", async () => {
    const { texto } = await usar("que_viene", { dias: 14 });
    expect(texto).toContain("Certamen Probabilidades");
    expect(texto).toMatch(/Informe de laboratorio 4.*\[YA ENTREGADA\]/);
    expect(texto).toMatch(/Control hasta derivada direccional.*minuto 04:46/);
  });

  it("un ramo trae su perfil y los ids del material", async () => {
    const { texto } = await usar("ver_ramo", { ramo_id: 101 });
    expect(texto).toContain("Pregunta ejercicios muy parecidos");
    expect(texto).toContain("Gradiente y curvas de nivel.pdf (archivo_id 302)");
    expect(texto).not.toMatch(/<\w+>/);
  });

  it("lee una clase con minutos y desde donde se pida", async () => {
    const todo = (await usar("leer_clase", { clase_id: CLASE })).texto;
    expect(todo).toContain("## Momentos");
    expect(todo).toContain("[02:38] Profe: Ojo con esto");
    const resto = (await usar("leer_clase", { clase_id: CLASE, desde_minuto: 5 })).texto;
    expect(resto).toContain("[05:22]");
    expect(resto).not.toContain("[02:38]");
    expect(resto).not.toContain("## Momentos");
  });

  it("busca y guarda guias", async () => {
    expect((await usar("buscar", { texto: "gradiente" })).texto).toContain("minuto 00:00");
    const g = await usar("guardar_guia", { titulo: "T", contenido_md: "# x", ramo_id: 101 });
    expect(g.texto).toMatch(/https:\/\/app\.test\/guias\/[0-9a-f-]{36}/);
  });

  it("los errores se cuentan en palabras", async () => {
    expect(await usar("ver_ramo", { ramo_id: 999 })).toEqual({
      texto: "No hay un ramo con ramo_id 999. Usa mis_ramos para ver los ids.",
      error: true,
    });
  });
});

describe("leer material", () => {
  const xml = (t: string) => strToU8(t);
  it("PowerPoint: diapositivas en orden, con notas", async () => {
    const pptx = zipSync({
      "ppt/slides/slide10.xml": xml("<a:p><a:r><a:t>Diez</a:t></a:r></a:p>"),
      "ppt/slides/slide2.xml": xml("<a:p><a:r><a:t>Dos &amp; </a:t></a:r><a:r><a:t xml:space='preserve'>medio</a:t></a:r></a:p><a:p><a:t>otra</a:t></a:p>"),
      "ppt/notesSlides/notesSlide2.xml": xml("<a:p><a:t>ojo</a:t></a:p>"),
      "ppt/media/image1.png": new Uint8Array(10),
    });
    expect(await leerArchivo("x.PPTX", pptx)).toEqual({ paginas: ["Dos & medio\notra\n[Notas] ojo", "Diez"], unidad: "diapositiva" });
  });
  it("Word", async () => {
    const docx = zipSync({ "word/document.xml": xml("<w:p><w:r><w:t>Hola</w:t></w:r></w:p><w:p><w:t>chao</w:t></w:p>") });
    expect((await leerArchivo("x.docx", docx)).paginas).toEqual(["Hola\nchao"]);
  });
  it("PDF", async () => {
    // PDF minimo de una pagina con el texto "Gradiente".
    const flujo = "BT /F1 24 Tf 50 100 Td (Gradiente) Tj ET";
    const objetos = [
      "<</Type/Catalog/Pages 2 0 R>>",
      "<</Type/Pages/Kids[3 0 R]/Count 1>>",
      "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
      `<</Length ${flujo.length}>>stream\n${flujo}\nendstream`,
      "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ];
    const pdf = `%PDF-1.4\n${objetos.map((o, i) => `${i + 1} 0 obj${o}endobj\n`).join("")}trailer<</Root 1 0 R/Size 6>>`;
    expect(await leerArchivo("sin-extension", strToU8(pdf))).toEqual({ paginas: ["Gradiente"], unidad: "página" });
  });
  it("lo que no se puede leer se explica", async () => {
    await expect(leerArchivo("video.mp4", new Uint8Array(8))).rejects.toThrow(MaterialIlegible);
  });
});
