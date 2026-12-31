import { describe, expect, it } from "vitest";
import { duracionTotal, inicioDeParte, tramoActual, ubicar } from "./reproduccion";

const partes = [600.4, 600, 120].map((duracion, i) => ({ ruta: `${i}`, duracion }));

describe("reproduccion por partes", () => {
  it("traduce el segundo de la clase a su parte", () => {
    expect(ubicar(partes, 0)).toEqual({ parte: 0, segundo: 0 });
    expect(ubicar(partes, 600.4)).toEqual({ parte: 1, segundo: 0 });
    expect(ubicar(partes, 1210.4).parte).toBe(2);
    expect(ubicar(partes, 1210.4).segundo).toBeCloseTo(10);
  });
  it("no se pasa de los bordes", () => {
    expect(ubicar(partes, -5)).toEqual({ parte: 0, segundo: 0 });
    expect(ubicar(partes, 99999)).toEqual({ parte: 2, segundo: 120 });
  });
  it("ida y vuelta da el mismo segundo", () => {
    for (const t of [1, 599, 601, 1000, 1300]) {
      const { parte, segundo } = ubicar(partes, t);
      expect(inicioDeParte(partes, parte) + segundo).toBeCloseTo(t);
    }
    expect(duracionTotal(partes)).toBeCloseTo(1320.4);
  });
  it("marca el tramo que se escucha", () => {
    const tramos = [0, 30, 65].map((inicio_s) => ({ inicio_s }));
    expect([-1, 0, 29.9, 30, 64, 9999].map((t) => tramoActual(tramos, t))).toEqual([-1, 0, 1, 1, 1, 2]);
    expect(tramoActual([], 10)).toBe(-1);
  });
});
