"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Grupo, Interruptor } from "@/components/GrupoAjustes";
import { deBase64Url, entornoActual, nombreDispositivo, registroSw, soporteAvisos, type Soporte } from "@/lib/avisos";
import { createClient } from "@/lib/supabase/client";

export type PreferenciasAvisos = { clases: boolean; anuncios: boolean; entregas: boolean };

const TIPOS: { clave: keyof PreferenciasAvisos; titulo: string; detalle: string }[] = [
  { clave: "clases", titulo: "Clase que empieza", detalle: "Con un botón para grabarla." },
  { clave: "anuncios", titulo: "Anuncios nuevos", detalle: "Cuando un profe publica en Canvas." },
  { clave: "entregas", titulo: "Entregas y pruebas", detalle: "Cuando falta menos de un día." },
];

const nada = () => () => {};

function Fila({ children }: { children: ReactNode }) {
  return <div className="flex items-center justify-between gap-3 px-4 py-3">{children}</div>;
}

/**
 * Grupo "Avisos" de Ajustes: activa los avisos push en este dispositivo y
 * elige cuales llegan.
 */
export function AjustesAvisos({ preferencias }: { preferencias: PreferenciasAvisos | null }) {
  const soporte = useSyncExternalStore<Soporte | "cargando">(
    nada,
    () => soporteAvisos(entornoActual()),
    () => "cargando",
  );
  const [activo, setActivo] = useState<boolean | null>(null);
  const [permiso, setPermiso] = useState<NotificationPermission | null>(null);
  const [prefs, setPrefs] = useState<PreferenciasAvisos>(
    preferencias ?? { clases: true, anuncios: true, entregas: true },
  );
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    if (soporte !== "ok") return;
    let vigente = true;
    (async () => {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (!vigente) return;
      setPermiso(Notification.permission);
      setActivo(Boolean(sub) && Notification.permission === "granted");
    })();
    return () => {
      vigente = false;
    };
  }, [soporte]);

  async function activar() {
    setOcupado(true);
    setMensaje(null);
    try {
      // Primero el permiso, mientras el toque todavia cuenta (Safari lo exige).
      const p = await Notification.requestPermission();
      setPermiso(p);
      if (p !== "granted") return;
      const sb = createClient();
      const { data: sesion } = await sb.auth.getSession();
      const userId = sesion.session?.user.id;
      if (!userId) throw new Error("Inicia sesión de nuevo.");
      const { data, error } = await sb.functions.invoke("avisos", { body: { accion: "clave" } });
      if (error || !data?.publica) throw new Error("No se pudo preparar el servidor de avisos.");
      const reg = await registroSw();
      const anterior = await reg.pushManager.getSubscription();
      if (anterior) await anterior.unsubscribe();
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: deBase64Url(data.publica),
      });
      const json = sub.toJSON();
      const { error: errorGuardar } = await sb.from("push_suscripciones").upsert({
        endpoint: sub.endpoint,
        user_id: userId,
        p256dh: json.keys?.p256dh ?? "",
        auth: json.keys?.auth ?? "",
        dispositivo: nombreDispositivo(navigator.userAgent),
      });
      if (errorGuardar) throw new Error(errorGuardar.message);
      setActivo(true);
      setMensaje({ ok: true, texto: "Listo. Te va a llegar un aviso de prueba." });
      await sb.functions.invoke("avisos", { body: { accion: "probar" } });
    } catch (e) {
      setMensaje({ ok: false, texto: e instanceof Error ? e.message : "No se pudieron activar los avisos." });
    } finally {
      setOcupado(false);
    }
  }

  async function desactivar() {
    setOcupado(true);
    setMensaje(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await createClient().from("push_suscripciones").delete().eq("endpoint", sub.endpoint);
        await sub.unsubscribe();
      }
      setActivo(false);
      setMensaje({ ok: true, texto: "Avisos desactivados en este dispositivo." });
    } finally {
      setOcupado(false);
    }
  }

  async function probar() {
    setOcupado(true);
    setMensaje(null);
    const { data, error } = await createClient().functions.invoke("avisos", { body: { accion: "probar" } });
    setOcupado(false);
    setMensaje(
      error || !data?.ok
        ? { ok: false, texto: "No llegó el aviso de prueba. Desactívalos y vuelve a activarlos." }
        : { ok: true, texto: "Aviso de prueba enviado." },
    );
  }

  async function cambiar(clave: keyof PreferenciasAvisos, valor: boolean) {
    const nuevas = { ...prefs, [clave]: valor };
    setPrefs(nuevas);
    const sb = createClient();
    const { data: sesion } = await sb.auth.getSession();
    const userId = sesion.session?.user.id;
    const { error } = userId
      ? await sb
          .from("avisos_preferencias")
          .upsert({ user_id: userId, ...nuevas, updated_at: new Date().toISOString() })
      : { error: true };
    if (error) setPrefs(prefs);
  }

  const notaBase =
    soporte === "instalar" ? (
      <>
        En iPhone los avisos funcionan con la app en la pantalla de inicio. En Safari toca Compartir y luego “Agregar a
        inicio”, abre Better Canvas desde ese ícono y vuelve aquí.
      </>
    ) : soporte === "no" ? (
      "Este navegador no permite avisos. Prueba con la app instalada en el celular."
    ) : permiso === "denied" ? (
      "Bloqueaste los avisos para Better Canvas. Vuelve a permitirlos en los ajustes del navegador o del teléfono."
    ) : activo ? (
      "Los avisos llegan aunque la app esté cerrada. De 23:00 a 8:00 solo se avisan las clases."
    ) : (
      "Te avisa cuando empieza una clase para grabarla, cuando llega un anuncio y cuando se acerca una entrega o prueba."
    );
  const nota = mensaje ? <span className={mensaje.ok ? "text-exito" : "text-rojo"}>{mensaje.texto}</span> : notaBase;

  return (
    <Grupo titulo="Avisos" nota={nota}>
      {soporte === "cargando" || (soporte === "ok" && activo === null) ? (
        <div className="px-4 py-3.5">
          <div className="brillo h-5 w-40 rounded-md" />
        </div>
      ) : soporte !== "ok" || permiso === "denied" ? (
        <Fila>
          <span className="text-[15px] text-texto-2">
            {soporte === "instalar" ? "Instala la app para activarlos" : "No disponibles aquí"}
          </span>
        </Fila>
      ) : activo ? (
        <>
          {TIPOS.map((t) => (
            <Fila key={t.clave}>
              <span className="flex min-w-0 flex-col">
                <span className="text-[15px] text-texto">{t.titulo}</span>
                <span className="text-[13px] text-texto-2">{t.detalle}</span>
              </span>
              <Interruptor etiqueta={t.titulo} activo={prefs[t.clave]} alCambiar={(v) => cambiar(t.clave, v)} />
            </Fila>
          ))}
          <button
            type="button"
            onClick={probar}
            disabled={ocupado}
            className="presionable w-full px-4 py-3.5 text-left text-[16px] text-acento disabled:opacity-50"
          >
            Enviar aviso de prueba
          </button>
          <button
            type="button"
            onClick={desactivar}
            disabled={ocupado}
            className="presionable w-full px-4 py-3.5 text-left text-[16px] text-rojo disabled:opacity-50"
          >
            Desactivar en este dispositivo
          </button>
        </>
      ) : (
        <div className="p-3">
          <button
            type="button"
            onClick={activar}
            disabled={ocupado}
            className="presionable flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-acento text-[16px] font-semibold text-white disabled:opacity-50"
          >
            {ocupado ? "Activando…" : "Activar avisos en este dispositivo"}
          </button>
        </div>
      )}
    </Grupo>
  );
}
