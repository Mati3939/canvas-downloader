"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Vuelve a pedir los datos de la pagina cada `segundos` mientras `activo`
 * (por ejemplo, mientras una clase se esta transcribiendo). */
export function RefrescoAutomatico({
  activo,
  segundos = 10,
}: {
  activo: boolean;
  segundos?: number;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!activo) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, segundos * 1000);
    return () => clearInterval(id);
  }, [activo, segundos, router]);
  return null;
}
