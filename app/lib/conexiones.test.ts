import { describe, expect, it } from "vitest";
import { vueltaPermitida } from "./conexiones";
import { revisarReclamos } from "./mcp/sesion";
import { leerGuardado } from "./sinConexion";

describe("a quien se le entrega acceso", () => {
  it("solo a Claude, comparando la direccion completa", () => {
    expect(vueltaPermitida("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    for (const mala of [
      "https://claude.ai.malo.com/api/mcp/auth_callback",
      "https://malo.com/?x=https://claude.ai/api/mcp/auth_callback",
      "http://claude.ai/api/mcp/auth_callback",
      "https://claude.ai/otra",
      "",
    ]) {
      expect(vueltaPermitida(mala)).toBe(false);
    }
  });
});

describe("tokens del conector", () => {
  const emisor = "https://p.supabase.co/auth/v1";
  const ahora = 1_800_000_000_000;
  const bueno = { sub: "u", iss: emisor, aud: "authenticated", role: "authenticated", client_id: "c", exp: ahora / 1000 + 60 };
  it("acepta el de una app conectada", () => {
    expect(revisarReclamos(bueno, emisor, ahora)).toEqual({ userId: "u", clientId: "c", vence: bueno.exp });
  });
  it("rechaza sesiones normales, vencidos y de otro proyecto", () => {
    for (const cambio of [
      { client_id: undefined },
      { client_id: "" },
      { exp: ahora / 1000 - 1 },
      { iss: "https://otro.supabase.co/auth/v1" },
      { role: "service_role" },
      { role: "anon" },
      { aud: "otra" },
      { sub: undefined },
    ]) {
      expect(revisarReclamos({ ...bueno, ...cambio }, emisor, ahora)).toBeNull();
    }
    expect(revisarReclamos(null, emisor)).toBeNull();
  });
});

describe("lo guardado para grabar sin senal", () => {
  it("si esta danado se ignora", () => {
    expect(leerGuardado('{"userId":"u","clases":[]}')).toEqual({ userId: "u", clases: [] });
    for (const malo of [null, "", "{", "[]", '{"userId":1,"clases":[]}', '{"userId":"u"}']) expect(leerGuardado(malo)).toBeNull();
  });
});
