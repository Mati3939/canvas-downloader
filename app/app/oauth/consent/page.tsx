import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { IconoCheck, IconoDestello } from "@/components/Iconos";
import { vueltaPermitida } from "@/lib/conexiones";
import { createClient } from "@/lib/supabase/server";
import { decidir } from "./acciones";

export const metadata: Metadata = { title: "Conectar Claude - Better Canvas" };

function Marco({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-5 py-10">{children}</main>
  );
}

function Problema({ texto }: { texto: string }) {
  return (
    <Marco>
      <h1 className="text-[28px] leading-tight font-bold tracking-tight text-texto">No se pudo conectar</h1>
      <p className="text-[17px] text-texto-2">{texto}</p>
      <Link href="/ajustes#claude" className="presionable flex h-14 items-center justify-center rounded-2xl bg-acento text-[17px] font-semibold text-white">
        Volver a Ajustes
      </Link>
    </Marco>
  );
}

const PUEDE = [
  "Leer tus ramos, anuncios, tareas y horario",
  "Leer las transcripciones de tus clases",
  "Leer el texto del material de Canvas",
  "Guardar guías de estudio en tu app",
];

/** Donde llega la persona cuando agrega el conector en Claude: ve que va a
 * poder hacer y decide. */
export default async function PaginaConsentimiento({
  searchParams,
}: {
  searchParams: Promise<{ authorization_id?: string; error?: string }>;
}) {
  const { authorization_id: id, error: fallo } = await searchParams;
  if (fallo || !id) return <Problema texto="El pedido venció o no es válido. Agrega el conector de nuevo desde Claude." />;

  const { auth } = await createClient();
  const { data, error } = await auth.oauth.getAuthorizationDetails(id);
  if (error || !data) return <Problema texto="El pedido venció o no es válido. Agrega el conector de nuevo desde Claude." />;
  // Ya habia dado permiso antes: se sigue sin preguntar de nuevo.
  if (!("authorization_id" in data)) redirect(data.redirect_url);
  if (!vueltaPermitida(data.redirect_uri)) {
    return <Problema texto="Una app que no es Claude pidió acceso a tus datos. No se le entregó nada." />;
  }

  return (
    <Marco>
      <span className="flex h-16 w-16 items-center justify-center rounded-[20px] bg-gradient-to-br from-acento to-[#5e5ce6] text-white shadow-tarjeta">
        <IconoDestello className="h-8 w-8" />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="text-[28px] leading-tight font-bold tracking-tight text-texto">¿Conectar Claude con Better Canvas?</h1>
        <p className="text-[15px] text-texto-2">Con la cuenta {data.user.email}</p>
      </div>
      <ul className="divide-y divide-borde/80 overflow-hidden rounded-[20px] bg-superficie shadow-tarjeta">
        {PUEDE.map((p) => (
          <li key={p} className="flex items-center gap-3 px-4 py-3 text-[16px] text-texto">
            <IconoCheck className="h-5 w-5 shrink-0 text-exito" />
            {p}
          </li>
        ))}
      </ul>
      <p className="text-[14px] leading-snug text-texto-2">
        No puede escuchar tus audios, ver tu token de Canvas, borrar nada ni entregar tareas. Puedes desconectarlo cuando
        quieras en Ajustes.
      </p>
      <form action={decidir} className="flex flex-col gap-2.5">
        <input type="hidden" name="authorization_id" value={data.authorization_id} />
        <button name="decision" value="permitir" className="presionable h-14 rounded-2xl bg-acento text-[17px] font-semibold text-white">
          Conectar
        </button>
        <button name="decision" value="rechazar" className="presionable h-14 rounded-2xl text-[17px] font-medium text-acento">
          Ahora no
        </button>
      </form>
    </Marco>
  );
}
