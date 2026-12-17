import { describe, expect, it } from "vitest";
import { anfitrion, estadoConexion, type ConfigSync } from "./sincronizacion";

const base: ConfigSync = {
  canvas_url: "https://udd.instructure.com",
  canvas_configurado: true,
  canvas_token_expira: "2027-03-16",
  calendario_configurado: true,
  horario_marca: "[Horario",
  canvas_estado: null,
  calendario_estado: null,
  ultimo_error: null,
};
const ahora = new Date("2026-12-17T12:00:00-03:00");

describe("estadoConexion", () => {
  it("espera la primera sincronizacion", () => {
    expect(estadoConexion("canvas", base, ahora)).toEqual({ texto: "Por sincronizar", tono: "espera" });
    expect(estadoConexion("calendario", base, ahora).tono).toBe("espera");
  });

  it("muestra conectado cuando la ultima corrida salio bien", () => {
    const c = { ...base, canvas_estado: "ok", calendario_estado: "ok" };
    expect(estadoConexion("canvas", c, ahora).texto).toBe("Conectado");
    expect(estadoConexion("calendario", c, ahora).texto).toBe("Conectado");
  });

  it("avisa token rechazado o vencido", () => {
    expect(estadoConexion("canvas", { ...base, canvas_estado: "token_invalido" }, ahora).texto).toBe(
      "Token rechazado",
    );
    expect(
      estadoConexion("canvas", { ...base, canvas_estado: "ok", canvas_token_expira: "2026-12-01" }, ahora).texto,
    ).toBe("Token vencido");
  });

  it("avisa direccion de calendario rechazada", () => {
    const c = { ...base, calendario_estado: "direccion_invalida" };
    expect(estadoConexion("calendario", c, ahora)).toEqual({ texto: "Dirección rechazada", tono: "alerta" });
  });
});

describe("anfitrion", () => {
  it("saca el dominio", () => {
    expect(anfitrion("https://udd.instructure.com/")).toBe("udd.instructure.com");
    expect(anfitrion(null)).toBe("");
  });
});
