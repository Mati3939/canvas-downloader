"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { duracionTotal, inicioDeParte, type ParteAudio, ubicar } from "./reproduccion";
import { BUCKET } from "./subidas";

/** Cuanto duran los enlaces privados al audio: una clase larga con pausas. */
const SEGUNDOS_ENLACE = 6 * 3600;

export const VELOCIDADES = [1, 1.25, 1.5, 2] as const;

/**
 * Reproduce las partes de una clase como si fueran un solo audio y deja los
 * controles en la pantalla bloqueada del telefono (Media Session).
 */
export function useReproductor(partes: ParteAudio[], titulo: string) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const enlaces = useRef<string[] | null>(null);
  const parte = useRef(-1);
  const [tiempo, setTiempo] = useState(0);
  const [sonando, setSonando] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [velocidad, setVelocidad] = useState<number>(1);
  const [usado, setUsado] = useState(false);
  const total = duracionTotal(partes);

  const pedirEnlaces = useCallback(async () => {
    if (enlaces.current) return enlaces.current;
    const { data, error: e } = await createClient()
      .storage.from(BUCKET)
      .createSignedUrls(partes.map((p) => p.ruta), SEGUNDOS_ENLACE);
    const urls = (data ?? []).map((d) => d.signedUrl).filter((u): u is string => Boolean(u));
    if (e || urls.length !== partes.length) throw new Error("sin audio");
    enlaces.current = urls;
    return urls;
  }, [partes]);

  // Se piden al abrir la clase: iOS solo deja sonar el audio justo despues de
  // un toque, sin esperas entremedio. Si falla, se vuelve a pedir al tocar.
  useEffect(() => {
    if (partes.length > 0) pedirEnlaces().catch(() => {});
  }, [partes, pedirEnlaces]);

  const irA = useCallback(
    async (t: number, tocar = true) => {
      const a = audio.current;
      if (!a || partes.length === 0) return;
      setUsado(true);
      setError(null);
      const destino = ubicar(partes, t);
      setTiempo(t);
      try {
        if (!enlaces.current) setCargando(true);
        const urls = await pedirEnlaces();
        if (parte.current !== destino.parte) {
          parte.current = destino.parte;
          a.src = urls[destino.parte];
        }
        // iOS guarda esta posicion y la aplica cuando el audio esta listo.
        a.currentTime = destino.segundo;
        if (tocar) await a.play();
      } catch (e) {
        // Cambiar de lugar mientras carga aborta el play anterior: no es un error.
        if (e instanceof DOMException && e.name === "AbortError") return;
        // iOS pide otro toque si los enlaces tardaron: ya quedo todo listo.
        if (e instanceof DOMException && e.name === "NotAllowedError") return;
        // Un enlace vencido (la clase quedo abierta horas) se pide de nuevo.
        enlaces.current = null;
        parte.current = -1;
        setError("No se pudo abrir el audio. Revisa tu conexión e intenta otra vez.");
      } finally {
        setCargando(false);
      }
    },
    [partes, pedirEnlaces],
  );

  const alternar = useCallback(() => {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) a.pause();
    else if (parte.current === -1 || a.ended) void irA(tiempo >= total - 1 ? 0 : tiempo);
    else void a.play().catch(() => setError("No se pudo abrir el audio."));
  }, [irA, tiempo, total]);

  const cambiarVelocidad = useCallback(() => {
    setVelocidad((v) => VELOCIDADES[(VELOCIDADES.indexOf(v as (typeof VELOCIDADES)[number]) + 1) % VELOCIDADES.length]);
  }, []);

  useEffect(() => {
    // defaultPlaybackRate se mantiene al pasar a la parte siguiente.
    if (audio.current) {
      audio.current.defaultPlaybackRate = velocidad;
      audio.current.playbackRate = velocidad;
    }
  }, [velocidad]);

  const eventos = {
    onTimeUpdate: () => {
      const a = audio.current;
      if (a && parte.current >= 0 && !a.seeking) setTiempo(inicioDeParte(partes, parte.current) + a.currentTime);
    },
    onPlay: () => setSonando(true),
    onPause: () => setSonando(false),
    onEnded: () => {
      if (parte.current < partes.length - 1) void irA(inicioDeParte(partes, parte.current + 1) + 0.01);
      else setSonando(false);
    },
  };

  // Controles de la pantalla bloqueada y de los audifonos.
  const actual = useRef({ irA, tiempo });
  useEffect(() => {
    actual.current = { irA, tiempo };
  });
  useEffect(() => {
    if (!usado || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    ms.metadata = new MediaMetadata({
      title: titulo,
      artist: "Better Canvas",
      artwork: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    });
    const poner = (accion: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(accion, fn);
      } catch {
        // El navegador no conoce esa accion.
      }
    };
    const saltar = (d: number) => () => void actual.current.irA(Math.max(0, actual.current.tiempo + d));
    poner("play", () => void audio.current?.play());
    poner("pause", () => audio.current?.pause());
    poner("seekbackward", saltar(-15));
    poner("seekforward", saltar(15));
    return () => {
      for (const a of ["play", "pause", "seekbackward", "seekforward"] as const) poner(a, null);
      ms.metadata = null;
    };
  }, [usado, titulo]);

  const estado = { tiempo, total, sonando, cargando, error, velocidad, usado, irA, alternar, cambiarVelocidad };
  return [audio, eventos, estado] as const;
}
