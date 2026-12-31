import { describe, expect, it } from "vitest";
import { destacar, destino, type Resultado } from "./buscar";

const base: Resultado = { tipo: "clase", id: "x", course_id: 1, titulo: "T", extracto: "", fecha: null, inicio_s: 754.6, enlace: null };

describe("buscar", () => {
  it("una clase abre en el minuto", () => {
    expect(destino(base)).toBe("/grabaciones/x?t=754");
    expect(destino({ ...base, tipo: "archivo", enlace: "https://canvas/f" })).toBe("https://canvas/f");
    expect(destino({ ...base, tipo: "guia" })).toBe("/guias/x");
  });
  it("destaca sin importar tildes ni terminaciones y no pierde texto", () => {
    const t = "La integración por partes; las derivadas.";
    const r = destacar(t, "integracion derivada");
    expect(r.filter((x) => x.marca).map((x) => x.texto)).toEqual(["integración", "derivadas"]);
    expect(r.map((x) => x.texto).join("")).toBe(t);
  });
  it("sin nada que destacar devuelve el texto igual", () => {
    expect(destacar("hola", "a")).toEqual([{ texto: "hola", marca: false }]);
    expect(destacar("", "hola")).toEqual([]);
  });
});
