"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Interruptor } from "@/components/GrupoAjustes";
import { fechaCorta } from "@/lib/fechas";
import { BUCKET } from "@/lib/grabacion/subidas";
import { createClient } from "@/lib/supabase/client";

/** Al final de una clase: que hacer con el audio, y borrarla entera. */
export function AjustesClase({
  id,
  conservar,
  seBorra,
  audioBorrado,
  rutas,
}: {
  id: string;
  conservar: boolean;
  /** Cuando se borra solo el audio, si no se pide guardarlo. */
  seBorra: string | null;
  audioBorrado: boolean;
  rutas: string[];
}) {
  const router = useRouter();
  const [guardar, setGuardar] = useState(conservar);
  const [borrando, setBorrando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cambiar(v: boolean) {
    setGuardar(v);
    setError(null);
    const { error: e } = await createClient().rpc("conservar_audio", { p_id: id, p_conservar: v });
    if (e) {
      setGuardar(!v);
      setError("No se pudo guardar. Intenta otra vez.");
    } else router.refresh();
  }

  async function eliminar() {
    if (!window.confirm("¿Eliminar esta clase? Se borran el audio, la transcripción y el resumen. No se puede deshacer.")) return;
    setBorrando(true);
    setError(null);
    const sb = createClient();
    // Primero el audio: si falla, la clase sigue ahi para reintentar.
    const audio = rutas.length && !audioBorrado ? await sb.storage.from(BUCKET).remove(rutas) : { error: null };
    const fila = audio.error ? audio : await sb.from("recordings").delete().eq("id", id);
    if (fila.error) {
      setBorrando(false);
      setError("No se pudo eliminar. Intenta otra vez.");
      return;
    }
    router.push("/grabaciones");
    router.refresh();
  }

  return (
    <section className="flex flex-col gap-3 pt-2">
      <div className="divide-y divide-borde/80 overflow-hidden rounded-[20px] bg-superficie shadow-tarjeta">
        {audioBorrado ? (
          <p className="px-4 py-3.5 text-[15px] text-texto-2">El audio ya se borró para dejar espacio. La transcripción se queda.</p>
        ) : seBorra || guardar ? (
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="flex min-w-0 flex-col">
              <span className="text-[16px] text-texto">Guardar siempre el audio</span>
              <span className="text-[13px] text-texto-2">
                {guardar || !seBorra ? "No se borra solo" : `Si no, se borra el ${fechaCorta(seBorra)}. El texto se queda.`}
              </span>
            </div>
            <Interruptor activo={guardar} alCambiar={cambiar} etiqueta="Guardar siempre el audio" />
          </div>
        ) : null}
        <button
          type="button"
          onClick={eliminar}
          disabled={borrando}
          className="presionable w-full px-4 py-3.5 text-left text-[16px] text-rojo disabled:opacity-50"
        >
          {borrando ? "Eliminando…" : "Eliminar clase"}
        </button>
      </div>
      {error ? <p className="px-4 text-[13px] text-rojo">{error}</p> : null}
    </section>
  );
}
