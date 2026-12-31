import { describe, expect, it } from "vitest";
import { guiaAHtml } from "./markdown";

describe("guias en Markdown", () => {
  it("formulas en la linea y aparte, como MathML", () => {
    const h = guiaAHtml("El gradiente $\\nabla f$ es\n\n$$\\frac{a}{b}$$\n\nfin");
    expect(h).toMatch(/<p>El gradiente .*<math/);
    expect(h).toMatch(/<div class="formula">.*display="block"/);
    expect(h).not.toMatch(/<p><div/);
    expect(h).not.toContain("$");
  });
  it("acepta \\( \\) y \\[ \\]", () => {
    expect(guiaAHtml("a \\(x^2\\) b").match(/<math/g)).toHaveLength(1);
    expect(guiaAHtml("\\[x^2\\]")).toContain('class="formula"');
  });
  it("el dinero y el codigo no son formulas", () => {
    expect(guiaAHtml("Cuesta $5.000 y no $6.000")).toBe("<p>Cuesta $5.000 y no $6.000</p>\n");
    expect(guiaAHtml("usa `$x$` y\n\n```sh\necho $HOME $PATH\n```")).not.toContain("<math");
  });
  it("guiones bajos y asteriscos dentro de una formula no se rompen", () => {
    expect(guiaAHtml("$a_1 * b_1 * c_1$")).not.toContain("<em>");
  });
  it("una formula mala no bota la guia", () => {
    expect(guiaAHtml("$\\frac{a$ sigue")).toContain("sigue");
  });
  it("no deja pasar codigo ni imagenes que avisen a otro sitio", () => {
    const h = guiaAHtml(
      '<script>alert(1)</script><img src="https://malo/x.png" onerror="alert(1)">\n\n![x](https://malo/y.png)\n\n[a](javascript:alert(1)) <a href="https://ok" onclick="x()">b</a>\n\n$\\href{javascript:alert(1)}{x}$',
    );
    expect(h).not.toMatch(/<script|<img|onerror|onclick|href="javascript/i);
    expect(h).toContain('href="https://ok"');
  });
  it("tablas y enlaces a la propia app", () => {
    expect(guiaAHtml("|a|b|\n|-|-|\n|1|2|")).toContain("<table>");
    expect(guiaAHtml("[clase](/grabaciones/1?t=20)")).toContain('<a href="/grabaciones/1?t=20">clase</a>');
  });
  it("una formula dentro de la direccion de un enlace no rompe la etiqueta", () => {
    const h = guiaAHtml('<a href="https://ok/$x$">b</a>');
    expect(h).toBe('<p><a href="https://ok/0" target="_blank" rel="noopener noreferrer">b</a></p>\n');
  });
});
