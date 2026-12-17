import { describe, expect, it } from "vitest";
import { cronometro, momentoClase } from "./clases";
import type { EventoResumen } from "./horario";
import { avisoSincronizacion, diasHasta, type ConfigSync } from "./sincronizacion";

function evento(
  id: string,
  inicio: string,
  fin: string,
  kind: "clase" | "evaluacion" = "clase",
): EventoResumen {
  return {
    google_id: id,
    title: id,
    location: null,
    start_at: inicio,
    end_at: fin,
    all_day: false,
    kind,
    html_link: null,
  };
}

// 10:00 en Chile (UTC-3) del lunes 16 de noviembre de 2026.
const ahora = new Date("2026-11-16T13:00:00Z");

describe("momentoClase", () => {
  it("prefiere la clase en curso", () => {
    const m = momentoClase(
      [
        evento("calculo", "2026-11-16T12:30:00Z", "2026-11-16T14:00:00Z"),
        evento("fisica", "2026-11-16T14:10:00Z", "2026-11-16T15:30:00Z"),
      ],
      ahora,
    );
    expect(m).toEqual({ tipo: "ahora", clase: expect.objectContaining({ google_id: "calculo" }) });
  });

  it("ofrece la que empieza en los proximos minutos", () => {
    const m = momentoClase(
      [evento("fisica", "2026-11-16T13:08:00Z", "2026-11-16T14:30:00Z")],
      ahora,
    );
    expect(m).toMatchObject({ tipo: "pronto", minutos: 8 });
  });

  it("muestra la siguiente de hoy e ignora evaluaciones y otros dias", () => {
    const m = momentoClase(
      [
        evento("certamen", "2026-11-16T13:30:00Z", "2026-11-16T15:00:00Z", "evaluacion"),
        evento("manana", "2026-11-17T12:00:00Z", "2026-11-17T13:00:00Z"),
        evento("tarde", "2026-11-16T18:00:00Z", "2026-11-16T19:30:00Z"),
      ],
      ahora,
    );
    expect(m).toMatchObject({ tipo: "mas-tarde", clase: { google_id: "tarde" } });
  });

  it("nada si no quedan clases hoy", () => {
    expect(momentoClase([], ahora)).toEqual({ tipo: "nada" });
  });
});

describe("cronometro", () => {
  it("formatea minutos y horas", () => {
    expect(cronometro(65)).toBe("01:05");
    expect(cronometro(3725)).toBe("1:02:05");
  });
});

const base: ConfigSync = {
  canvas_url: "https://udd.instructure.com",
  canvas_configurado: true,
  canvas_token_expira: null,
  calendario_configurado: true,
  horario_marca: "[Horario",
  canvas_estado: "ok",
  calendario_estado: "ok",
  ultimo_error: null,
};

describe("avisoSincronizacion", () => {
  it("sin configuracion pide conectar", () => {
    expect(avisoSincronizacion(null, ahora)?.titulo).toBe("Conecta Canvas y tu horario");
  });

  it("avisa una semana antes de que venza el token", () => {
    expect(diasHasta("2026-11-20", ahora)).toBe(4);
    expect(
      avisoSincronizacion({ ...base, canvas_token_expira: "2026-11-20" }, ahora)?.titulo,
    ).toBe("Tu token de Canvas vence en 4 días");
    expect(
      avisoSincronizacion({ ...base, canvas_token_expira: "2026-12-30" }, ahora),
    ).toBeNull();
  });

  it("el token rechazado manda sobre todo lo demas", () => {
    expect(
      avisoSincronizacion(
        { ...base, canvas_estado: "token_invalido", canvas_token_expira: "2026-11-17" },
        ahora,
      )?.titulo,
    ).toBe("Tu token de Canvas ya no funciona");
  });
});
