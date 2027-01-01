/**
 * Pantalla completa para cuando una consulta a Supabase falla: muestra un
 * error en vez de dejar un estado vacio que se confundiria con "no hay
 * nada". `mensaje` deja personalizar el texto segun la pagina.
 */
export function MensajeError({
  mensaje = "No se pudo cargar la información. Intenta de nuevo más tarde.",
}: {
  mensaje?: string;
}) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 bg-fondo px-6 text-center">
      <p className="text-sm text-red-500">{mensaje}</p>
    </main>
  );
}
