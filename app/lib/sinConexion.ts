import type { EventoResumen } from "./horario";

/** Lo minimo para grabar sin senal: de quien es la grabacion y las clases de
 * los proximos dias. Queda solo en el telefono y se borra al cerrar sesion. */
export type ClaseGuardada = EventoResumen & { course_id: number | null; ramo: string | null; color: string | null };
export type Guardado = { userId: string; clases: ClaseGuardada[] };

const CLAVE = "bc-sin-conexion";

export function guardarParaSinConexion(g: Guardado) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(g));
  } catch {
    // Modo privado o sin espacio: solo se pierde el modo sin conexion.
  }
}

export function leerGuardado(texto: string | null): Guardado | null {
  try {
    const g = JSON.parse(texto ?? "null");
    return g && typeof g.userId === "string" && Array.isArray(g.clases) ? g : null;
  } catch {
    return null;
  }
}

export function textoGuardado(): string | null {
  try {
    return localStorage.getItem(CLAVE);
  } catch {
    return null;
  }
}

export function olvidarSinConexion() {
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    // Nada que borrar.
  }
}
