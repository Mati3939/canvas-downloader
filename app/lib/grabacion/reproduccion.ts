/** Una clase son varias partes de ~10 minutos: por fuera se escucha como un
 * solo audio, y estas funciones traducen de un tiempo al otro. */
export type ParteAudio = { ruta: string; duracion: number };

export function duracionTotal(partes: ParteAudio[]): number {
  return partes.reduce((s, p) => s + p.duracion, 0);
}

/** En que parte cae el segundo `t` de la clase, y a que altura de ella. */
export function ubicar(partes: ParteAudio[], t: number): { parte: number; segundo: number } {
  let resto = Math.max(0, t);
  for (let i = 0; i < partes.length; i++) {
    if (resto < partes[i].duracion || i === partes.length - 1) {
      return { parte: i, segundo: Math.min(resto, partes[i].duracion) };
    }
    resto -= partes[i].duracion;
  }
  return { parte: 0, segundo: 0 };
}

export function inicioDeParte(partes: ParteAudio[], parte: number): number {
  return duracionTotal(partes.slice(0, parte));
}

/** El tramo que se esta escuchando: el ultimo que ya empezo (-1 si ninguno). */
export function tramoActual(tramos: { inicio_s: number }[], t: number): number {
  let bajo = 0;
  let alto = tramos.length;
  while (bajo < alto) {
    const medio = (bajo + alto) >> 1;
    // Un pelo de tolerancia: al saltar, el audio cae unos ms antes.
    if (tramos[medio].inicio_s <= t + 0.25) bajo = medio + 1;
    else alto = medio;
  }
  return bajo - 1;
}
