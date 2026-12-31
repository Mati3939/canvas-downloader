import { Buscador } from "@/components/Buscador";
import { Encabezado } from "@/components/Encabezado";
import { colorRamo } from "@/lib/colores";
import { createClient } from "@/lib/supabase/server";
import type { Curso } from "@/lib/tipos";

export default async function PaginaBuscar({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("courses").select("canvas_id, name, position");
  const ramos = Object.fromEntries(
    ((data ?? []) as Pick<Curso, "canvas_id" | "name" | "position">[]).map((c) => [
      c.canvas_id,
      { nombre: c.name, color: colorRamo(c) },
    ]),
  );
  return (
    <>
      <Encabezado />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6 lg:py-10">
        <h1 className="flex h-10 items-center text-[34px] leading-none font-bold tracking-tight text-texto">Buscar</h1>
        <Buscador inicial={typeof q === "string" ? q.slice(0, 200) : ""} ramos={ramos} />
      </main>
    </>
  );
}
