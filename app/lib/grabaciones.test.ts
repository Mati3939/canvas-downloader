import { describe, expect, it } from "vitest";
import { estadoVisible, minutosGrabados, textoDuracion } from "./grabaciones";
import { extension, rutaParte } from "./grabacion/subidas";

describe("estadoVisible", () => {
  it("muestra el avance de la transcripcion", () => {
    expect(
      estadoVisible({ status: "subida" }, [
        { status: "transcrita" },
        { status: "procesando" },
        { status: "pendiente" },
      ]),
    ).toEqual({ texto: "Transcribiendo 1/3", tono: "acento", enProceso: true });
  });

  it("transcrita no sigue refrescando", () => {
    expect(estadoVisible({ status: "transcrita" }, []).enProceso).toBe(false);
  });
});

describe("duracion", () => {
  it("suma las partes", () => {
    expect(minutosGrabados([{ duration_s: 600 }, { duration_s: 330 }])).toBe(16);
    expect(textoDuracion(80)).toBe("1 h 20 min");
    expect(textoDuracion(45)).toBe("45 min");
  });
});

describe("rutas de las partes", () => {
  it("usa la carpeta del usuario y una extension acorde", () => {
    expect(rutaParte("u1", "r1", 3, "audio/mp4;codecs=mp4a.40.2")).toBe("u1/r1/003.m4a");
    expect(extension("audio/webm;codecs=opus")).toBe("webm");
  });
});
