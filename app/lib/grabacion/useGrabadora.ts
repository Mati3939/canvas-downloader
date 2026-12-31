"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Cada parte dura 10 minutos: se transcribe sola y, si algo falla, se
 * pierde o reintenta solo ese tramo. */
export const SEGUNDOS_POR_PARTE = 600;
/** 32 kbps alcanza de sobra para una voz y ocupa la mitad que 64: el plan
 * gratis de Supabase guarda 1 GB, unas 70 horas de clases. */
const BITS_POR_SEGUNDO = 32_000;
/** Cuantas barras de nivel guarda la onda que se dibuja. */
export const BARRAS_ONDA = 36;
const ONDA_VACIA = Array<number>(BARRAS_ONDA).fill(0);

export type EstadoGrabadora =
  | "inactiva"
  | "pidiendo"
  | "grabando"
  | "interrumpida"
  | "deteniendo"
  | "terminada"
  | "error";

export type ParteGrabada = { idx: number; blob: Blob; mime: string; durationS: number };

/** El formato que mejor graba este navegador: AAC en iPhone (Safari),
 * Opus en Chrome/Android. */
export function formatoPreferido(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const opciones = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
  return opciones.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

export function grabacionDisponible(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

type Opciones = {
  /** Se llama con cada parte terminada (cada 10 min y al detener). */
  alTerminarParte: (p: ParteGrabada) => Promise<void> | void;
};

type WakeLock = { release: () => Promise<void> };

/**
 * Graba del microfono en partes independientes de `SEGUNDOS_POR_PARTE`.
 * En vez de cortar un solo archivo (los trozos de MediaRecorder no se
 * pueden reproducir por separado), cada parte es una grabacion completa:
 * se arranca la siguiente antes de detener la anterior para no perder
 * audio en el cambio.
 */
export function useGrabadora({ alTerminarParte }: Opciones) {
  const [estado, setEstado] = useState<EstadoGrabadora>("inactiva");
  const [segundos, setSegundos] = useState(0);
  const [onda, setOnda] = useState<number[]>(ONDA_VACIA);
  const [error, setError] = useState<string | null>(null);

  const stream = useRef<MediaStream | null>(null);
  const actual = useRef<{ rec: MediaRecorder; idx: number; inicio: number } | null>(null);
  const siguienteIdx = useRef(0);
  const acumulado = useRef(0);
  const inicioTramo = useRef(0);
  const temporizador = useRef<ReturnType<typeof setInterval> | null>(null);
  const audio = useRef<{ ctx: AudioContext; raf: number } | null>(null);
  const wake = useRef<WakeLock | null>(null);
  const alTerminar = useRef(alTerminarParte);
  const pendientes = useRef<Promise<unknown>[]>([]);
  /** Partes cuyo MediaRecorder todavia no termina de cerrarse. */
  const cerrando = useRef(new Set<Promise<void>>());
  const estadoRef = useRef<EstadoGrabadora>("inactiva");

  useEffect(() => {
    alTerminar.current = alTerminarParte;
  }, [alTerminarParte]);

  const cambiar = useCallback((e: EstadoGrabadora) => {
    estadoRef.current = e;
    setEstado(e);
  }, []);

  const pedirPantallaEncendida = useCallback(async () => {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLock> } }).wakeLock;
      wake.current = (await wl?.request("screen")) ?? null;
    } catch {
      wake.current = null;
    }
  }, []);

  const empezarParte = useCallback((s: MediaStream, mime: string) => {
    const rec = new MediaRecorder(s, mime ? { mimeType: mime, audioBitsPerSecond: BITS_POR_SEGUNDO } : undefined);
    const trozos: Blob[] = [];
    const idx = siguienteIdx.current++;
    const inicio = performance.now();
    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) trozos.push(ev.data);
    };
    let listo: () => void = () => {};
    const cerrada = new Promise<void>((r) => (listo = r));
    cerrando.current.add(cerrada);
    rec.onstop = () => {
      const tipo = rec.mimeType || mime || "audio/mp4";
      const blob = new Blob(trozos, { type: tipo });
      const durationS = (performance.now() - inicio) / 1000;
      if (blob.size > 0) {
        pendientes.current.push(Promise.resolve(alTerminar.current({ idx, blob, mime: tipo, durationS })));
      }
      cerrando.current.delete(cerrada);
      listo();
    };
    // Pedir datos cada segundo deja el audio en memoria a medida que llega.
    rec.start(1000);
    actual.current = { rec, idx, inicio };
  }, []);

  const medirNivel = useCallback((s: MediaStream) => {
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const analizador = ctx.createAnalyser();
      analizador.fftSize = 512;
      ctx.createMediaStreamSource(s).connect(analizador);
      const datos = new Uint8Array(analizador.fftSize);
      let ultimo = 0;
      const ciclo = (t: number) => {
        if (t - ultimo > 66) {
          ultimo = t;
          analizador.getByteTimeDomainData(datos);
          let suma = 0;
          for (const v of datos) suma += ((v - 128) / 128) ** 2;
          const nivel = Math.min(1, Math.sqrt(suma / datos.length) * 4);
          setOnda((h) => [...h.slice(1), nivel]);
        }
        if (audio.current) audio.current.raf = requestAnimationFrame(ciclo);
      };
      audio.current = { ctx, raf: requestAnimationFrame(ciclo) };
    } catch {
      // Sin medidor de nivel la grabacion funciona igual.
    }
  }, []);

  const soltarRecursos = useCallback(() => {
    if (temporizador.current) clearInterval(temporizador.current);
    temporizador.current = null;
    if (audio.current) {
      cancelAnimationFrame(audio.current.raf);
      audio.current.ctx.close().catch(() => {});
      audio.current = null;
    }
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    wake.current?.release().catch(() => {});
    wake.current = null;
  }, []);

  const abrirMicrofono = useCallback(async () => {
    const s = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
    });
    stream.current = s;
    const mime = formatoPreferido();
    empezarParte(s, mime);
    medirNivel(s);
    await pedirPantallaEncendida();
    inicioTramo.current = performance.now();

    // iOS corta el microfono si llega una llamada o se bloquea el telefono:
    // se cierra la parte actual y se ofrece seguir.
    s.getAudioTracks()[0]?.addEventListener("ended", () => {
      if (estadoRef.current !== "grabando") return;
      acumulado.current += (performance.now() - inicioTramo.current) / 1000;
      if (actual.current?.rec.state !== "inactive") actual.current?.rec.stop();
      actual.current = null;
      soltarRecursos();
      cambiar("interrumpida");
    });

    temporizador.current = setInterval(() => {
      const ahora = performance.now();
      setSegundos(acumulado.current + (ahora - inicioTramo.current) / 1000);
      const a = actual.current;
      if (a && stream.current && (ahora - a.inicio) / 1000 >= SEGUNDOS_POR_PARTE) {
        // La nueva arranca antes de cerrar la anterior: sin huecos.
        empezarParte(stream.current, mime);
        a.rec.stop();
      }
    }, 250);
    cambiar("grabando");
  }, [cambiar, empezarParte, medirNivel, pedirPantallaEncendida, soltarRecursos]);

  const iniciar = useCallback(async () => {
    setError(null);
    cambiar("pidiendo");
    try {
      await abrirMicrofono();
    } catch (e) {
      soltarRecursos();
      const negado = e instanceof DOMException && e.name === "NotAllowedError";
      setError(
        negado
          ? "No hay permiso para usar el micrófono. Actívalo en Ajustes > Safari > Micrófono (o en el candado del navegador)."
          : "No se pudo empezar a grabar en este navegador.",
      );
      cambiar(estadoRef.current === "interrumpida" ? "interrumpida" : "error");
    }
  }, [abrirMicrofono, cambiar, soltarRecursos]);

  const detener = useCallback(async () => {
    if (estadoRef.current === "grabando") {
      acumulado.current += (performance.now() - inicioTramo.current) / 1000;
    }
    cambiar("deteniendo");
    const a = actual.current;
    actual.current = null;
    if (a && a.rec.state !== "inactive") a.rec.stop();
    // Espera tambien a una parte anterior que se este cerrando justo ahora
    // (si se detuvo en el cambio de parte).
    await Promise.all([...cerrando.current]);
    soltarRecursos();
    await Promise.allSettled(pendientes.current);
    setSegundos(acumulado.current);
    cambiar("terminada");
  }, [cambiar, soltarRecursos]);

  // Volver a pedir la pantalla encendida al regresar a la app.
  useEffect(() => {
    const alVolver = () => {
      if (document.visibilityState === "visible" && estadoRef.current === "grabando") {
        pedirPantallaEncendida();
      }
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => document.removeEventListener("visibilitychange", alVolver);
  }, [pedirPantallaEncendida]);

  // Avisar antes de cerrar la pestana a mitad de una grabacion.
  useEffect(() => {
    const antesDeSalir = (ev: BeforeUnloadEvent) => {
      if (estadoRef.current === "grabando") ev.preventDefault();
    };
    window.addEventListener("beforeunload", antesDeSalir);
    return () => window.removeEventListener("beforeunload", antesDeSalir);
  }, []);

  useEffect(() => () => soltarRecursos(), [soltarRecursos]);

  return { estado, segundos, onda, error, iniciar, reanudar: iniciar, detener };
}
