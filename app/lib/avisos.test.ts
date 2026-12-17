import { describe, expect, it } from "vitest";
import { deBase64Url, nombreDispositivo, soporteAvisos } from "./avisos";

const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15";

describe("soporteAvisos", () => {
  it("pide instalar la app en iPhone", () => {
    expect(soporteAvisos({ tieneSw: true, tienePush: false, agente: iphone, instalada: false })).toBe("instalar");
  });
  it("funciona con la app instalada", () => {
    expect(soporteAvisos({ tieneSw: true, tienePush: true, agente: iphone, instalada: true })).toBe("ok");
  });
  it("no funciona sin push", () => {
    expect(soporteAvisos({ tieneSw: true, tienePush: false, agente: "Windows", instalada: false })).toBe("no");
  });
});

describe("utilidades", () => {
  it("decodifica base64url", () => {
    expect([...deBase64Url("AQID_w")]).toEqual([1, 2, 3, 255]);
  });
  it("nombra el dispositivo", () => {
    expect(nombreDispositivo(iphone)).toBe("iPhone");
  });
});
