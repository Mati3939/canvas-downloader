"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { IconoCheck, IconoCopiar } from "@/components/Iconos";
import { avisarTranscripcion } from "@/lib/grabacion/subidas";
import { createClient } from "@/lib/supabase/client";

/** Copia la transcripcion completa (para pegarla en Gemini, Claude, etc.). */
export function BotonCopiar({ texto }: { texto: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(texto);
        setCopiado(true);
        setTimeout(() => setCopiado(false), 1800);
      }}
      className="presionable flex h-9 items-center gap-1.5 rounded-full bg-acento-suave px-3.5 text-[14px] font-semibold text-acento"
    >
      {copiado ? <IconoCheck className="h-4 w-4" /> : <IconoCopiar className="h-4 w-4" />}
      {copiado ? "Copiada" : "Copiar"}
    </button>
  );
}

/**
 * Para una grabacion que quedo en "Grabando" (se cerro la app sin
 * detenerla): la da por terminada con lo que alcanzo a subir y pide la
 * transcripcion.
 */
export function BotonTerminar({ id }: { id: string }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={ocupado}
        onClick={async () => {
          setOcupado(true);
          setError(null);
          const sb = createClient();
          const { error: e } = await sb
            .from("recordings")
            .update({ status: "subida", ended_at: new Date().toISOString() })
            .eq("id", id);
          if (e) {
            setError("No se pudo terminar. Revisa tu conexión e intenta otra vez.");
          } else {
            avisarTranscripcion(sb);
            router.refresh();
          }
          setOcupado(false);
        }}
        className="presionable flex h-12 items-center justify-center rounded-2xl bg-acento text-[16px] font-semibold text-white disabled:opacity-60"
      >
        {ocupado ? "Terminando…" : "Terminar y transcribir"}
      </button>
      {error ? <p className="text-[13px] text-rojo">{error}</p> : null}
    </div>
  );
}

/** Vuelve a pedir la transcripcion de las partes que fallaron. */
export function BotonReintentar() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        avisarTranscripcion(createClient());
        setTimeout(() => router.refresh(), 1500);
      }}
      className="presionable text-[15px] font-medium text-acento"
    >
      Reintentar ahora
    </button>
  );
}
