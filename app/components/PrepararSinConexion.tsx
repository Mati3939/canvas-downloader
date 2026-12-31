"use client";

import { useEffect } from "react";
import { registroSw } from "@/lib/avisos";
import { guardarParaSinConexion, type Guardado } from "@/lib/sinConexion";

/** Al abrir el inicio con internet, deja lista la grabadora para la proxima
 * sala sin senal. No muestra nada. */
export function PrepararSinConexion({ guardado }: { guardado: Guardado }) {
  const texto = JSON.stringify(guardado);
  useEffect(() => {
    guardarParaSinConexion(JSON.parse(texto));
    if ("serviceWorker" in navigator) registroSw().catch(() => {});
  }, [texto]);
  return null;
}
