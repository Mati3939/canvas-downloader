import { MS_POR_DIA } from "./fechas";

export type ConfigSync = {
  canvas_url: string | null;
  canvas_configurado: boolean;
  canvas_token_expira: string | null;
  calendario_configurado: boolean;
  horario_marca: string;
  canvas_estado: string | null;
  calendario_estado: string | null;
  ultimo_error: string | null;
};

export const COLUMNAS_CONFIG_SYNC =
  "canvas_url, canvas_configurado, canvas_token_expira, calendario_configurado, horario_marca, canvas_estado, calendario_estado, ultimo_error";

/** Dias antes del vencimiento del token en que la app empieza a avisar. */
export const DIAS_AVISO_TOKEN = 7;

export type Aviso = { nivel: "alerta" | "info"; titulo: string; texto: string };

/** Dias completos que faltan para `fecha` ("AAAA-MM-DD", fin del dia en Chile). */
export function diasHasta(fecha: string, ahora: Date): number {
  // Canvas vence el token a la medianoche de esa fecha: se toma 23:59 UTC-3.
  const fin = new Date(`${fecha}T23:59:00-03:00`).getTime();
  return Math.floor((fin - ahora.getTime()) / MS_POR_DIA);
}

/**
 * El aviso mas importante sobre la sincronizacion, o null si todo esta
 * bien. Prioridad: token rechazado > token por vencer > falta configurar.
 */
export function avisoSincronizacion(
  config: ConfigSync | null,
  ahora: Date,
): Aviso | null {
  if (!config || (!config.canvas_configurado && !config.calendario_configurado)) {
    return {
      nivel: "info",
      titulo: "Conecta Canvas y tu horario",
      texto:
        "Agrega tu token de Canvas y tu calendario en Ajustes para que todo se actualice solo, sin el PC.",
    };
  }
  if (config.canvas_estado === "token_invalido") {
    return {
      nivel: "alerta",
      titulo: "Tu token de Canvas ya no funciona",
      texto: "Canvas lo rechazo. Crea uno nuevo y pégalo en Ajustes.",
    };
  }
  if (config.canvas_token_expira) {
    const dias = diasHasta(config.canvas_token_expira, ahora);
    if (dias < 0) {
      return {
        nivel: "alerta",
        titulo: "Tu token de Canvas venció",
        texto: "Crea uno nuevo en Canvas y pégalo en Ajustes.",
      };
    }
    if (dias <= DIAS_AVISO_TOKEN) {
      return {
        nivel: "alerta",
        titulo:
          dias === 0
            ? "Tu token de Canvas vence hoy"
            : `Tu token de Canvas vence en ${dias} ${dias === 1 ? "día" : "días"}`,
        texto: "Cámbialo en Ajustes antes de que venza para no perder novedades.",
      };
    }
  }
  if (config.calendario_estado === "direccion_invalida") {
    return {
      nivel: "alerta",
      titulo: "No se pudo leer tu horario",
      texto: "La dirección del calendario cambió o se restableció. Pégala de nuevo en Ajustes.",
    };
  }
  if (!config.canvas_configurado) {
    return {
      nivel: "info",
      titulo: "Falta conectar Canvas",
      texto: "Agrega tu token de Canvas en Ajustes para ver anuncios y tareas.",
    };
  }
  if (!config.calendario_configurado) {
    return {
      nivel: "info",
      titulo: "Falta tu horario",
      texto: "Agrega tu calendario en Ajustes para saber en qué clase estás.",
    };
  }
  return null;
}

export type EstadoConexion = { texto: string; tono: "ok" | "alerta" | "espera" };

/**
 * Como se ve una conexion ya guardada en Ajustes: "Conectado", un problema
 * concreto, o que todavia no corre la primera sincronizacion.
 */
export function estadoConexion(
  tipo: "canvas" | "calendario",
  config: ConfigSync,
  ahora: Date,
): EstadoConexion {
  if (tipo === "canvas") {
    if (config.canvas_estado === "token_invalido") return { texto: "Token rechazado", tono: "alerta" };
    if (config.canvas_token_expira && diasHasta(config.canvas_token_expira, ahora) < 0) {
      return { texto: "Token vencido", tono: "alerta" };
    }
    if (config.canvas_estado === "error") return { texto: "Con problemas", tono: "alerta" };
    if (config.canvas_estado === "ok") return { texto: "Conectado", tono: "ok" };
    return { texto: "Por sincronizar", tono: "espera" };
  }
  if (config.calendario_estado === "direccion_invalida") return { texto: "Dirección rechazada", tono: "alerta" };
  if (config.calendario_estado === "error") return { texto: "Con problemas", tono: "alerta" };
  if (config.calendario_estado === "ok") return { texto: "Conectado", tono: "ok" };
  return { texto: "Por sincronizar", tono: "espera" };
}

/** "udd.instructure.com" a partir de la direccion guardada. */
export function anfitrion(url: string | null): string {
  if (!url) return "";
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
