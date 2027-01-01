"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { IconoAtras, IconoCheck, IconoNube } from "@/components/Iconos";
import { cronometro } from "@/lib/clases";
import {
  guardarGrabacion,
  guardarParte,
  leerGrabacion,
  partesLocales,
} from "@/lib/grabacion/almacen";
import { rutaParte, subirPendientes } from "@/lib/grabacion/subidas";
import {
  BARRAS_ONDA,
  grabacionDisponible,
  SEGUNDOS_POR_PARTE,
  useGrabadora,
  type ParteGrabada,
} from "@/lib/grabacion/useGrabadora";
import { createClient } from "@/lib/supabase/client";

type EstadoParte = { idx: number; durationS: number; subida: boolean };

const sinSuscripcion = () => () => {};

/**
 * Pantalla para grabar una clase, al estilo de Notas de Voz: un boton
 * grande, el cronometro y la onda del audio. Cada 10 minutos se cierra una
 * parte, se guarda en el telefono y se sube; la transcripcion empieza en la
 * nube mientras la clase sigue.
 */
export function Grabadora({
  userId,
  titulo,
  subtitulo,
  color,
  courseId,
  calendarGoogleId,
}: {
  userId: string;
  titulo: string;
  subtitulo: string;
  color?: string;
  courseId: number | null;
  calendarGoogleId: string | null;
}) {
  const router = useRouter();
  const sb = useRef(createClient());
  const recId = useRef<string | null>(null);
  const [idGrabacion, setIdGrabacion] = useState<string | null>(null);
  const [partes, setPartes] = useState<EstadoParte[]>([]);
  const [quedanPorSubir, setQuedanPorSubir] = useState(0);
  // En el servidor se asume que si; en el navegador se revisa de verdad.
  const disponible = useSyncExternalStore(sinSuscripcion, grabacionDisponible, () => true);

  const refrescarSubidas = useCallback(async () => {
    await subirPendientes(sb.current, userId).catch(() => 0);
    const id = recId.current;
    if (!id) return;
    const locales = new Set(
      (await partesLocales()).filter((p) => p.recordingId === id).map((p) => p.idx),
    );
    setQuedanPorSubir(locales.size);
    setPartes((ps) => ps.map((p) => ({ ...p, subida: !locales.has(p.idx) })));
  }, [userId]);

  const alTerminarParte = useCallback(
    async (p: ParteGrabada) => {
      const id = recId.current;
      if (!id) return;
      await guardarParte({
        path: rutaParte(userId, id, p.idx, p.mime),
        recordingId: id,
        idx: p.idx,
        blob: p.blob,
        mime: p.mime,
        durationS: p.durationS,
      });
      setPartes((ps) => [...ps.filter((x) => x.idx !== p.idx), { idx: p.idx, durationS: p.durationS, subida: false }].sort((a, b) => a.idx - b.idx));
      void refrescarSubidas();
    },
    [userId, refrescarSubidas],
  );

  const { estado, segundos, onda, error, iniciar, reanudar, detener } = useGrabadora({ alTerminarParte });

  async function empezar() {
    if (!recId.current) {
      const id = crypto.randomUUID();
      recId.current = id;
      setIdGrabacion(id);
      await guardarGrabacion({
        id,
        title: titulo,
        courseId,
        calendarGoogleId,
        startedAt: new Date().toISOString(),
        endedAt: null,
        creada: false,
        detenida: false,
      });
      void refrescarSubidas();
    }
    await iniciar();
  }

  async function terminar() {
    await detener();
    const id = recId.current;
    if (!id) return;
    const meta = await leerGrabacion(id);
    if (meta) {
      await guardarGrabacion({ ...meta, detenida: true, endedAt: new Date().toISOString() });
    }
    await refrescarSubidas();
  }

  const grabando = estado === "grabando";
  const ocupado = estado === "pidiendo" || estado === "deteniendo";
  const terminado = estado === "terminada";
  const parteActual = Math.floor(segundos / SEGUNDOS_POR_PARTE);

  function volver(e: React.MouseEvent) {
    if (grabando && !window.confirm("Estás grabando. Si sales se detiene la grabación. ¿Salir igual?")) {
      e.preventDefault();
    }
  }

  const tinte = color ?? "var(--rojo)";

  return (
    <main className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-fondo pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div
        aria-hidden
        className="absolute -top-40 left-1/2 -z-10 h-[28rem] w-[28rem] -translate-x-1/2 rounded-full blur-3xl transition-opacity duration-700"
        style={{ backgroundColor: tinte, opacity: grabando ? 0.35 : 0.2 }}
      />

      <header className="material-fondo sticky top-0 z-10 flex h-12 items-center px-2">
        <Link href="/" onClick={volver} className="presionable flex items-center gap-0.5 rounded-full px-2 py-1 text-[17px] text-acento">
          <IconoAtras className="h-5 w-5" />
          Inicio
        </Link>
      </header>

      <section className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[28px] leading-tight font-bold tracking-tight text-balance text-texto">{titulo}</h1>
          <p className="text-[15px] text-texto-2">{subtitulo}</p>
        </div>

        <p
          className={`font-light tracking-tight tabular-nums text-texto transition-all ${terminado ? "text-5xl" : "text-[72px] leading-none"}`}
          aria-live="off"
        >
          {cronometro(segundos)}
        </p>

        {/* Onda del audio en vivo */}
        <div aria-hidden className="flex h-16 w-full max-w-sm items-center justify-center gap-[3px]">
          {onda.map((v, i) => (
            <span
              key={i}
              className="w-[4px] rounded-full transition-[height] duration-75"
              style={{
                height: `${Math.max(4, v * 64)}px`,
                backgroundColor: grabando ? "var(--rojo)" : "var(--texto-3)",
                opacity: 0.35 + (i / BARRAS_ONDA) * 0.65,
              }}
            />
          ))}
        </div>

        <p className="min-h-10 max-w-xs text-[15px] leading-snug text-texto-2" role="status">
          {error
            ? error
            : !disponible
              ? "Este navegador no permite grabar. Abre Better Canvas en Safari o Chrome."
              : estado === "inactiva"
                ? "Toca el botón para empezar. Mantén la app abierta con la pantalla encendida."
                : estado === "pidiendo"
                  ? "Pidiendo el micrófono…"
                  : grabando
                    ? `Grabando parte ${parteActual + 1}. Cada 10 minutos se guarda y se sube sola.`
                    : estado === "interrumpida"
                      ? "La grabación se pausó (llamada o pantalla bloqueada). Lo grabado está guardado."
                      : estado === "deteniendo"
                        ? "Guardando la última parte…"
                        : terminado
                          ? quedanPorSubir > 0
                            ? quedanPorSubir === 1
                              ? "Queda 1 parte por subir. Se sube sola cuando haya internet."
                              : `Quedan ${quedanPorSubir} partes por subir. Se suben solas cuando haya internet.`
                            : "Listo. La transcripción se hace en la nube y aparece en Clases."
                          : ""}
        </p>
      </section>

      <section className="flex flex-col items-center gap-6 px-6 pb-8">
        {terminado ? (
          <div className="flex w-full max-w-sm flex-col gap-3">
            {idGrabacion ? (
              <Link
                href={`/grabaciones/${idGrabacion}`}
                className="presionable flex h-14 items-center justify-center rounded-2xl bg-acento text-[17px] font-semibold text-white"
              >
                Ver la clase
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => router.push("/")}
              className="presionable flex h-14 items-center justify-center rounded-2xl bg-superficie text-[17px] font-semibold text-acento shadow-tarjeta"
            >
              Volver al inicio
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!disponible || ocupado}
            onClick={grabando ? terminar : estado === "interrumpida" ? reanudar : empezar}
            aria-label={grabando ? "Detener grabación" : estado === "interrumpida" ? "Seguir grabando" : "Empezar a grabar"}
            className="presionable relative flex h-[88px] w-[88px] items-center justify-center rounded-full border-[5px] border-texto/15 disabled:opacity-40"
          >
            <span
              className={`bg-rojo transition-all duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${
                grabando ? "h-8 w-8 rounded-[9px]" : "h-[66px] w-[66px] rounded-full"
              }`}
            />
          </button>
        )}
        {estado === "interrumpida" ? (
          <button type="button" onClick={terminar} className="presionable text-[15px] font-medium text-acento">
            Terminar aquí
          </button>
        ) : null}

        {partes.length > 0 ? (
          <ul className="material w-full max-w-sm divide-y divide-borde/70 overflow-hidden rounded-2xl text-left shadow-tarjeta">
            {partes.map((p) => (
              <li key={p.idx} className="flex items-center justify-between px-4 py-3 text-[15px]">
                <span className="text-texto">
                  Parte {p.idx + 1}
                  <span className="ml-2 text-texto-2 tabular-nums">{cronometro(p.durationS)}</span>
                </span>
                {p.subida ? (
                  <span className="flex items-center gap-1 text-[13px] font-medium text-exito">
                    <IconoCheck className="h-4 w-4" /> Subida
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-[13px] text-texto-2">
                    <IconoNube className="h-4 w-4" /> En el teléfono
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </main>
  );
}
