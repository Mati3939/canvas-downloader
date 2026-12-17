import { Encabezado } from "@/components/Encabezado";

/** Un bloque del esqueleto de carga, con brillo. */
export function Hueso({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`brillo rounded-xl ${className}`} />;
}

/** Tarjeta de esqueleto con la forma de una fila de lista. */
export function TarjetaHueso() {
  return (
    <div className="flex items-center gap-3 rounded-[20px] bg-superficie p-4 shadow-tarjeta">
      <Hueso className="h-10 w-10 shrink-0 rounded-full" />
      <div className="flex flex-1 flex-col gap-2">
        <Hueso className="h-3.5 w-2/3" />
        <Hueso className="h-3 w-1/3" />
      </div>
    </div>
  );
}

/** Pantalla de carga: la forma de la pagina mientras llegan los datos. */
export function Esqueleto({
  ancho = "max-w-[1800px]",
  conTarjetaGrande = false,
}: {
  ancho?: string;
  conTarjetaGrande?: boolean;
}) {
  return (
    <>
      <Encabezado />
      <main
        aria-busy
        aria-label="Cargando"
        className={`mx-auto flex w-full ${ancho} flex-1 flex-col gap-4 px-4 py-6 lg:px-8 lg:py-8`}
      >
        <Hueso className="h-8 w-40 rounded-lg" />
        {conTarjetaGrande ? <Hueso className="h-56 w-full rounded-[28px]" /> : null}
        <Hueso className="h-4 w-1/2" />
        {[0, 1, 2, 3].map((i) => (
          <TarjetaHueso key={i} />
        ))}
      </main>
    </>
  );
}
