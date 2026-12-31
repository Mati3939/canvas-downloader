import type { Metadata } from "next";
import { GrabarSinConexion } from "@/components/GrabarSinConexion";

export const metadata: Metadata = { title: "Sin conexión - Better Canvas", robots: { index: false } };

// El service worker guarda esta pagina en el telefono: tiene que ser igual
// para todos, sin datos de nadie.
export const dynamic = "force-static";

export default function PaginaSinConexion() {
  return <GrabarSinConexion />;
}
