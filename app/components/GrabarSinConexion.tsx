"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { Grabadora } from "@/components/Grabadora";
import { momentoClase } from "@/lib/clases";
import { hora } from "@/lib/horario";
import { leerGuardado, textoGuardado } from "@/lib/sinConexion";

const nada = () => () => {};
const alCambiarRed = (fn: () => void) => {
  window.addEventListener("online", fn);
  window.addEventListener("offline", fn);
  return () => {
    window.removeEventListener("online", fn);
    window.removeEventListener("offline", fn);
  };
};

/** La grabadora sin internet: reconoce la clase con el horario que quedo en
 * el telefono y sube todo cuando vuelve la senal. */
export function GrabarSinConexion() {
  const listo = useSyncExternalStore(nada, () => true, () => false);
  const texto = useSyncExternalStore(nada, textoGuardado, () => null);
  const conRed = useSyncExternalStore(alCambiarRed, () => navigator.onLine, () => false);
  const guardado = useMemo(() => leerGuardado(texto), [texto]);
  const [ahora] = useState(() => new Date());

  if (!listo) return <main className="min-h-dvh bg-fondo" />;
  if (!guardado) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-3 px-6 text-center">
        <h1 className="text-[28px] font-bold tracking-tight text-texto">Sin conexión</h1>
        <p className="text-[17px] text-texto-2">Abre Better Canvas una vez con internet y podrás grabar clases aunque no haya señal.</p>
        {/* Carga completa a proposito: next/link pediria solo un pedazo de la pagina. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="presionable mt-2 flex h-14 items-center justify-center rounded-2xl bg-acento text-[17px] font-semibold text-white">
          Intentar otra vez
        </a>
      </main>
    );
  }

  const m = momentoClase(guardado.clases, ahora);
  const clase = m.tipo === "ahora" || m.tipo === "pronto" ? guardado.clases.find((c) => c.google_id === m.clase.google_id) : undefined;
  return (
    // La grabadora ocupa la pantalla completa: aqui, lo que deja libre el aviso.
    <div className="flex min-h-dvh flex-col [&>main]:min-h-0 [&>main]:flex-1 [&>main]:pt-0">
      <p role="status" className="bg-aviso-suave px-4 pt-[calc(0.6rem+env(safe-area-inset-top))] pb-2.5 text-center text-[14px] font-medium text-aviso">
        {conRed ? (
          <>
            Ya volvió internet.{" "}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="underline">
              Ir al inicio
            </a>
          </>
        ) : (
          "Sin conexión. Lo que grabes queda en el teléfono y se sube solo cuando vuelva."
        )}
      </p>
      <Grabadora
        userId={guardado.userId}
        titulo={clase?.title || "Clase sin horario"}
        subtitulo={
          clase
            ? [clase.ramo !== clase.title ? clase.ramo : null, clase.location, `${hora(clase.start_at)}–${hora(clase.end_at)}`]
                .filter(Boolean)
                .join(" · ")
            : "Se guardará en tus clases grabadas"
        }
        color={clase?.color ?? undefined}
        courseId={clase?.course_id ?? null}
        calendarGoogleId={clase?.google_id ?? null}
      />
    </div>
  );
}
