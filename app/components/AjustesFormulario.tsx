"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { IconoCheck, IconoRefrescar } from "@/components/Iconos";
import { tiempoRelativo } from "@/lib/fechas";
import { diasHasta, type ConfigSync } from "@/lib/sincronizacion";
import { createClient } from "@/lib/supabase/client";
import type { CorridaTrabajador } from "@/lib/tipos";

type CursoAjuste = { canvas_id: number; name: string; visible: boolean };

/** Grupo de ajustes estilo iOS: titulo chico arriba, tarjeta y nota abajo. */
function Grupo({ titulo, nota, children }: { titulo: string; nota?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className="px-4 text-[13px] tracking-wide text-texto-2 uppercase">{titulo}</h2>
      <div className="divide-y divide-borde/80 overflow-hidden rounded-[20px] bg-superficie shadow-tarjeta">{children}</div>
      {nota ? <p className="px-4 text-[13px] leading-snug text-texto-2">{nota}</p> : null}
    </section>
  );
}

function Campo({
  etiqueta,
  children,
}: {
  etiqueta: string;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-12 flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
      <span className="shrink-0 text-[15px] text-texto sm:w-36">{etiqueta}</span>
      {children}
    </label>
  );
}

const entrada =
  "w-full min-w-0 flex-1 bg-transparent text-[16px] text-texto placeholder:text-texto-3 focus:outline-none";

function Interruptor({ activo, alCambiar, etiqueta }: { activo: boolean; alCambiar: (v: boolean) => void; etiqueta: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      onClick={() => alCambiar(!activo)}
      className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 ${
        activo ? "bg-exito" : "bg-superficie-2"
      }`}
    >
      <span
        className={`absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgb(0_0_0/0.15)] transition-transform duration-200 ${
          activo ? "translate-x-5" : ""
        }`}
      />
    </button>
  );
}

function BotonPrincipal({ children, ocupado, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { ocupado?: boolean }) {
  return (
    <button
      {...props}
      disabled={ocupado || props.disabled}
      className="presionable flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-acento text-[16px] font-semibold text-white disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export function AjustesFormulario({
  config,
  faltaMigracion,
  cursos,
  corrida,
}: {
  config: ConfigSync | null;
  faltaMigracion: boolean;
  cursos: CursoAjuste[];
  corrida: CorridaTrabajador | null;
}) {
  const router = useRouter();
  const [canvasUrl, setCanvasUrl] = useState(config?.canvas_url ?? "");
  const [token, setToken] = useState("");
  const [vence, setVence] = useState(config?.canvas_token_expira ?? "");
  const [ics, setIcs] = useState("");
  const [marca, setMarca] = useState(config?.horario_marca ?? "[Horario");
  const [guardando, setGuardando] = useState<"canvas" | "horario" | null>(null);
  const [mensaje, setMensaje] = useState<{ donde: string; ok: boolean; texto: string } | null>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [visibles, setVisibles] = useState(() => new Map(cursos.map((c) => [c.canvas_id, c.visible])));
  const ahora = new Date();

  async function guardar(donde: "canvas" | "horario") {
    setGuardando(donde);
    setMensaje(null);
    const sb = createClient();
    const params =
      donde === "canvas"
        ? {
            p_canvas_url: canvasUrl.trim(),
            p_canvas_token: token.trim() || null,
            p_canvas_token_expira: token.trim() ? vence || null : null,
          }
        : { p_calendario_ics_url: ics.trim() || null, p_horario_marca: marca.trim() || null };
    const { error } = await sb.rpc("guardar_config_sync", params);
    setGuardando(null);
    if (error) {
      setMensaje({ donde, ok: false, texto: error.message.replace(/^.*?: /, "") });
      return;
    }
    setToken("");
    setIcs("");
    setMensaje({ donde, ok: true, texto: "Guardado. Sincronizando…" });
    await sincronizar();
  }

  async function sincronizar() {
    setSincronizando(true);
    const sb = createClient();
    const { data, error } = await sb.functions.invoke("sincronizar", { body: {} });
    setSincronizando(false);
    if (error || !data?.ok) {
      setMensaje({
        donde: "sync",
        ok: false,
        texto: data?.error ?? "La sincronización tuvo problemas. Revisa el detalle abajo.",
      });
    } else {
      setMensaje({ donde: "sync", ok: true, texto: "Todo al día." });
    }
    router.refresh();
  }

  async function cambiarVisible(cid: number, v: boolean) {
    setVisibles((m) => new Map(m).set(cid, v));
    const { error } = await createClient().from("courses").update({ visible: v }).eq("canvas_id", cid);
    if (error) setVisibles((m) => new Map(m).set(cid, !v));
    else router.refresh();
  }

  async function salir() {
    await createClient().auth.signOut();
    router.replace("/login");
  }

  const nota = (donde: string) =>
    mensaje && mensaje.donde === donde ? (
      <span className={mensaje.ok ? "text-exito" : "text-rojo"}>{mensaje.texto}</span>
    ) : null;

  const venceEn = config?.canvas_token_expira ? diasHasta(config.canvas_token_expira, ahora) : null;

  if (faltaMigracion) {
    return (
      <p className="rounded-[20px] bg-aviso-suave p-4 text-[15px] text-aviso">
        Falta aplicar las migraciones nuevas de Supabase (0003 y 0004) para guardar ajustes.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-7">
      <Grupo
        titulo="Canvas"
        nota={
          nota("canvas") ?? (
            <>
              En Canvas: Cuenta, Configuración, “Nuevo token de acceso”. Ponle fecha de vencimiento y pégalo aquí. El
              token queda guardado en el servidor y la app no puede volver a leerlo.
            </>
          )
        }
      >
        <Campo etiqueta="Dirección">
          <input
            className={entrada}
            type="url"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            placeholder="https://tu-u.instructure.com"
            value={canvasUrl}
            onChange={(e) => setCanvasUrl(e.target.value)}
          />
        </Campo>
        <Campo etiqueta="Token">
          <input
            className={entrada}
            type="password"
            autoComplete="off"
            placeholder={config?.canvas_configurado ? "Guardado (pega uno nuevo para cambiarlo)" : "Pega tu token"}
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        </Campo>
        <Campo etiqueta="Vence el">
          <input className={entrada} type="date" value={vence} onChange={(e) => setVence(e.target.value)} />
        </Campo>
        {config?.canvas_configurado && venceEn !== null ? (
          <p className={`px-4 py-3 text-[14px] ${venceEn <= 7 ? "text-aviso" : "text-texto-2"}`}>
            {venceEn < 0 ? "El token guardado ya venció." : `El token guardado vence en ${venceEn} ${venceEn === 1 ? "día" : "días"}.`}
          </p>
        ) : null}
        <div className="p-3">
          <BotonPrincipal
            type="button"
            ocupado={guardando === "canvas"}
            disabled={!canvasUrl.trim() || (!config?.canvas_configurado && !token.trim())}
            onClick={() => guardar("canvas")}
          >
            {guardando === "canvas" ? "Guardando…" : "Guardar Canvas"}
          </BotonPrincipal>
        </div>
      </Grupo>

      <Grupo
        titulo="Horario"
        nota={
          nota("horario") ?? (
            <>
              En Google Calendar desde el computador: Configuración, elige el calendario de tu horario, “Integrar el
              calendario” y copia la “Dirección secreta en formato iCal”. Las clases son los eventos con “{marca}” en
              la descripción; las pruebas y entregas se reconocen por su nombre.
            </>
          )
        }
      >
        <Campo etiqueta="Dirección iCal">
          <input
            className={entrada}
            type="password"
            autoComplete="off"
            placeholder={config?.calendario_configurado ? "Guardada (pega otra para cambiarla)" : "https://calendar.google.com/…/basic.ics"}
            value={ics}
            onChange={(e) => setIcs(e.target.value)}
          />
        </Campo>
        <Campo etiqueta="Marca de clase">
          <input className={entrada} value={marca} onChange={(e) => setMarca(e.target.value)} />
        </Campo>
        <div className="p-3">
          <BotonPrincipal
            type="button"
            ocupado={guardando === "horario"}
            disabled={!ics.trim() && marca.trim() === (config?.horario_marca ?? "[Horario")}
            onClick={() => guardar("horario")}
          >
            {guardando === "horario" ? "Guardando…" : "Guardar horario"}
          </BotonPrincipal>
        </div>
      </Grupo>

      <Grupo titulo="Sincronización" nota={nota("sync") ?? "Se actualiza sola cada hora, aunque el PC esté apagado."}>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="flex flex-col">
            <span className="text-[15px] text-texto">
              {corrida?.finished_at ? `Última vez ${tiempoRelativo(corrida.finished_at, ahora)}` : "Todavía no sincroniza"}
            </span>
            {corrida && corrida.ok === false ? (
              <span className="text-[13px] text-aviso">{config?.ultimo_error ?? "Algún ramo no se pudo leer."}</span>
            ) : corrida?.ok ? (
              <span className="flex items-center gap-1 text-[13px] text-exito">
                <IconoCheck className="h-3.5 w-3.5" /> Sin errores
              </span>
            ) : null}
          </span>
          <button
            type="button"
            onClick={sincronizar}
            disabled={sincronizando || (!config?.canvas_configurado && !config?.calendario_configurado)}
            className="presionable flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-acento-suave px-3.5 text-[14px] font-semibold text-acento disabled:opacity-50"
          >
            <IconoRefrescar className={`h-4 w-4 ${sincronizando ? "animate-spin" : ""}`} />
            {sincronizando ? "Sincronizando" : "Sincronizar"}
          </button>
        </div>
      </Grupo>

      {cursos.length > 0 ? (
        <Grupo titulo="Ramos en el inicio" nota="Esconde los ramos de Canvas que no quieres ver.">
          {cursos.map((c) => (
            <div key={c.canvas_id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="min-w-0 truncate text-[15px] text-texto">{c.name}</span>
              <Interruptor
                etiqueta={`Mostrar ${c.name}`}
                activo={visibles.get(c.canvas_id) ?? true}
                alCambiar={(v) => cambiarVisible(c.canvas_id, v)}
              />
            </div>
          ))}
        </Grupo>
      ) : null}

      <Grupo titulo="Cuenta">
        <button type="button" onClick={salir} className="presionable w-full px-4 py-3.5 text-left text-[16px] text-rojo">
          Cerrar sesión
        </button>
      </Grupo>
    </div>
  );
}
