"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Grupo } from "@/components/GrupoAjustes";
import { IconoCheck, IconoCopiar } from "@/components/Iconos";
import { fechaCorta } from "@/lib/fechas";
import { createClient } from "@/lib/supabase/client";

type Conexion = { client: { id: string; name: string }; granted_at: string };

const nada = () => () => {};

/** Conectar Claude: la direccion para pegar alla y las conexiones activas. */
export function AjustesClaude() {
  const [conexiones, setConexiones] = useState<Conexion[]>([]);
  const [copiada, setCopiada] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const direccion = useSyncExternalStore(nada, () => `${window.location.origin}/api/mcp`, () => "");

  useEffect(() => {
    // Si el servidor de OAuth todavia no esta activado, no hay conexiones.
    createClient()
      .auth.oauth.listGrants()
      .then(({ data }) => setConexiones((data ?? []) as Conexion[]))
      .catch(() => {});
  }, []);

  async function copiar() {
    await navigator.clipboard.writeText(direccion);
    setCopiada(true);
    setTimeout(() => setCopiada(false), 1800);
  }

  async function desconectar(c: Conexion) {
    if (!window.confirm("¿Desconectar Claude? Ya no podrá leer tus ramos. Tus guías se quedan.")) return;
    const { error: e } = await createClient().auth.oauth.revokeGrant({ clientId: c.client.id });
    if (e) setError("No se pudo desconectar. Intenta otra vez.");
    else setConexiones((cs) => cs.filter((x) => x.client.id !== c.client.id));
  }

  return (
    <div id="claude" className="scroll-mt-20">
      <Grupo
        titulo="Claude"
        nota={
          error ?? (
            <>
              En Claude abre{" "}
              <a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener noreferrer" className="text-acento">
                Conectores
              </a>
              , toca Agregar conector personalizado y pega la dirección. Después pídele, por ejemplo, “hazme una guía para el
              próximo control”. Usa tu plan de Claude, sin API key.
            </>
          )
        }
      >
        {conexiones.map((c) => (
          <div key={c.client.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-[16px] text-texto">{c.client.name || "Claude"}</span>
              <span className="text-[13px] text-exito">Conectado desde el {fechaCorta(c.granted_at)}</span>
            </span>
            <button type="button" onClick={() => desconectar(c)} className="presionable text-[15px] text-rojo">
              Desconectar
            </button>
          </div>
        ))}
        <button type="button" onClick={copiar} className="presionable flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
          <span className="flex min-w-0 flex-col">
            <span className="text-[16px] text-texto">Dirección del conector</span>
            <span className="truncate text-[13px] text-texto-2">{direccion || "…"}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-medium text-acento">
            {copiada ? <IconoCheck className="h-4 w-4" /> : <IconoCopiar className="h-4 w-4" />}
            {copiada ? "Copiada" : "Copiar"}
          </span>
        </button>
      </Grupo>
    </div>
  );
}
