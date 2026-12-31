"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function BotonEliminarGuia({ id }: { id: string }) {
  const router = useRouter();
  const [estado, setEstado] = useState<"" | "borrando" | "error">("");
  return (
    <button
      type="button"
      disabled={estado === "borrando"}
      onClick={async () => {
        if (!window.confirm("¿Eliminar esta guía? No se puede deshacer.")) return;
        setEstado("borrando");
        const { error } = await createClient().from("guides").delete().eq("id", id);
        if (error) return setEstado("error");
        router.push("/guias");
        router.refresh();
      }}
      className="presionable w-full rounded-[20px] bg-superficie px-4 py-3.5 text-left text-[16px] text-rojo shadow-tarjeta disabled:opacity-50"
    >
      {estado === "error" ? "No se pudo eliminar. Tocar para reintentar" : estado ? "Eliminando…" : "Eliminar guía"}
    </button>
  );
}
