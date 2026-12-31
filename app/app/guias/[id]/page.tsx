import Link from "next/link";
import { notFound } from "next/navigation";
import { Encabezado } from "@/components/Encabezado";
import { BotonEliminarGuia } from "@/components/BotonEliminarGuia";
import { IconoAtras } from "@/components/Iconos";
import { MensajeError } from "@/components/MensajeError";
import { fechaCorta } from "@/lib/fechas";
import { guiaAHtml } from "@/lib/markdown";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;

export default async function PaginaGuia({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data: guia, error } = await supabase
    .from("guides")
    .select("id, title, content_md, course_id, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("Error de Supabase cargando la guia:", error.message);
    return <MensajeError mensaje="No se pudo cargar esta guía." />;
  }
  if (!guia) notFound();
  const { data: curso } = guia.course_id
    ? await supabase.from("courses").select("name").eq("canvas_id", guia.course_id).maybeSingle()
    : { data: null };

  return (
    <>
      <Encabezado />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-4 lg:py-8">
        <Link href="/guias" className="presionable -ml-1 flex w-max items-center gap-0.5 text-[17px] text-acento">
          <IconoAtras className="h-5 w-5" />
          Guías
        </Link>
        <header className="flex flex-col gap-2">
          <h1 className="text-[28px] leading-tight font-bold tracking-tight text-balance text-texto [overflow-wrap:anywhere]">
            {guia.title}
          </h1>
          <p className="text-[15px] text-texto-2">
            {[curso?.name, `Hecha por Claude el ${fechaCorta(guia.updated_at)}`].filter(Boolean).join(" · ")}
          </p>
        </header>
        <article
          className="guia rounded-[20px] bg-superficie p-5 text-texto shadow-tarjeta sm:p-7"
          dangerouslySetInnerHTML={{ __html: guiaAHtml(guia.content_md) }}
        />
        <BotonEliminarGuia id={guia.id} />
      </main>
    </>
  );
}
