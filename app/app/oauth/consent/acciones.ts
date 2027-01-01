"use server";

import { redirect } from "next/navigation";
import { vueltaPermitida } from "@/lib/conexiones";
import { createClient } from "@/lib/supabase/server";

/** Permite o rechaza la conexion. Vuelve a revisar a donde apunta: el
 * formulario podria venir de otra parte que no sea la pagina. */
export async function decidir(datos: FormData) {
  const id = String(datos.get("authorization_id") ?? "");
  const permitir = datos.get("decision") === "permitir";
  const { auth } = await createClient();
  const { data, error } = await auth.oauth.getAuthorizationDetails(id);
  if (error || !data) redirect("/oauth/consent?error=1");
  if ("authorization_id" in data) {
    if (permitir && !vueltaPermitida(data.redirect_uri)) redirect("/oauth/consent?error=1");
    const r = permitir
      ? await auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
      : await auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
    if (r.error || !r.data) redirect("/oauth/consent?error=1");
    redirect(r.data.redirect_url);
  }
  redirect(data.redirect_url);
}
