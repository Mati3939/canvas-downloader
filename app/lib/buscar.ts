import { cronometro } from "./clases";

export type Resultado = {
  tipo: "clase" | "anuncio" | "tarea" | "archivo" | "guia";
  id: string;
  course_id: number | null;
  titulo: string;
  extracto: string;
  fecha: string | null;
  inicio_s: number | null;
  enlace: string | null;
};

export const NOMBRE_TIPO: Record<Resultado["tipo"], string> = {
  clase: "En clase",
  guia: "Guía",
  anuncio: "Anuncio",
  tarea: "Tarea",
  archivo: "Archivo",
};

export function destino(r: Resultado): string {
  switch (r.tipo) {
    case "clase":
      return `/grabaciones/${r.id}?t=${Math.floor(Number(r.inicio_s ?? 0))}`;
    case "guia":
      return `/guias/${r.id}`;
    case "anuncio":
      return `/anuncio/${r.id}`;
    case "tarea":
      return `/tarea/${r.id}`;
    case "archivo":
      return r.enlace ?? "/";
  }
}

export function detalleDe(r: Resultado): string {
  return r.tipo === "clase" && r.inicio_s !== null ? `minuto ${cronometro(Number(r.inicio_s))}` : "";
}

const plano = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Parte un texto en trozos para destacar lo que se busco. Igual que la base:
 * sin tildes y por el comienzo de cada palabra.
 */
export function destacar(texto: string, busqueda: string): { texto: string; marca: boolean }[] {
  const raices = plano(busqueda)
    .split(/[^a-z0-9ñ]+/)
    .filter((w) => w.length > 2)
    .map((w) => w.slice(0, Math.max(4, w.length - 2)));
  if (raices.length === 0) return [{ texto, marca: false }];
  return (texto.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]+/gu) ?? []).reduce<{ texto: string; marca: boolean }[]>((s, p) => {
    const marca = raices.some((r) => plano(p).startsWith(r));
    const ultimo = s[s.length - 1];
    if (ultimo && ultimo.marca === marca) ultimo.texto += p;
    else s.push({ texto: p, marca });
    return s;
  }, []);
}
