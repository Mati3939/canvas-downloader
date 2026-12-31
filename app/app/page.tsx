import Link from "next/link";
import { AvisoSincronizacion } from "@/components/AvisoSincronizacion";
import { Encabezado } from "@/components/Encabezado";
import { EstadoTrabajador } from "@/components/EstadoTrabajador";
import { MensajeError } from "@/components/MensajeError";
import { FilaEvento } from "@/components/FilaEvento";
import { FilaDicha, type FechaDicha } from "@/components/FilaDicha";
import { FilaTarea } from "@/components/FilaTarea";
import { Novedad } from "@/components/Novedad";
import { PrepararSinConexion } from "@/components/PrepararSinConexion";
import { TarjetaClaseAhora } from "@/components/TarjetaClaseAhora";
import { TarjetaRamo } from "@/components/TarjetaRamo";
import { momentoClase } from "@/lib/clases";
import { colorRamo } from "@/lib/colores";
import { MS_POR_DIA } from "@/lib/fechas";
import {
  armarNovedades,
  COLUMNAS_ANUNCIO_PARA_NOVEDADES,
  COLUMNAS_TAREA_PARA_NOVEDADES,
  type AnuncioParaNovedades,
  type TareaParaNovedades,
} from "@/lib/novedades";
import {
  claveDia,
  COLUMNAS_EVENTO,
  nombreDia,
  ramoDeEvento,
  sumarDias,
  type EventoResumen,
} from "@/lib/horario";
import {
  avisoSincronizacion,
  COLUMNAS_CONFIG_SYNC,
  type ConfigSync,
} from "@/lib/sincronizacion";
import { createClient } from "@/lib/supabase/server";
import {
  COLUMNAS_TAREA_RESUMEN,
  proximasEntregas,
  type TareaResumen,
} from "@/lib/tareas";
import type { Archivo, CorridaTrabajador, Curso } from "@/lib/tipos";

const DIAS_LO_NUEVO = 14;
const DIAS_ENTREGAS = 14;
const MENSAJE_ERROR =
  "No se pudo cargar la información de tus ramos. Intenta de nuevo más tarde.";

export default async function Home() {
  const supabase = await createClient();
  const ahora = new Date();
  const desde = new Date(ahora.getTime() - DIAS_LO_NUEVO * MS_POR_DIA);

  const [
    cursosRes,
    anunciosRes,
    tareasRes,
    archivosRes,
    corridaRes,
    entregasRes,
    eventosRes,
    configRes,
    dichasRes,
    claimsRes,
  ] = await Promise.all([
    supabase
      .from("courses")
      .select("*")
      .order("position", { ascending: true, nullsFirst: false })
      .order("name", { ascending: true }),
    supabase
      .from("announcements")
      .select(COLUMNAS_ANUNCIO_PARA_NOVEDADES)
      .eq("inicial", false),
    supabase
      .from("assignments")
      .select(COLUMNAS_TAREA_PARA_NOVEDADES)
      .eq("inicial", false),
    supabase.from("files").select("*").eq("inicial", false),
    supabase
      .from("worker_runs")
      .select("*")
      .not("finished_at", "is", null)
      .order("finished_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("assignments")
      .select(COLUMNAS_TAREA_RESUMEN)
      .gte("canvas_due_at", ahora.toISOString())
      .lte(
        "canvas_due_at",
        new Date(ahora.getTime() + DIAS_ENTREGAS * MS_POR_DIA).toISOString(),
      ),
    supabase
      .from("calendar_events")
      .select(COLUMNAS_EVENTO)
      .gte("start_at", new Date(ahora.getTime() - MS_POR_DIA).toISOString())
      .lte(
        "start_at",
        new Date(ahora.getTime() + DIAS_ENTREGAS * MS_POR_DIA).toISOString(),
      )
      .order("start_at", { ascending: true }),
    supabase
      .from("sync_config")
      .select(COLUMNAS_CONFIG_SYNC)
      .maybeSingle(),
    supabase
      .from("class_moments")
      .select("recording_id, n, course_id, titulo, fecha, inicio_s")
      .eq("tipo", "fecha")
      .gte("fecha", claveDia(ahora))
      .lte("fecha", sumarDias(claveDia(ahora), DIAS_ENTREGAS)),
    supabase.auth.getClaims(),
  ]);

  const error =
    cursosRes.error ??
    anunciosRes.error ??
    tareasRes.error ??
    archivosRes.error ??
    corridaRes.error ??
    entregasRes.error ??
    eventosRes.error;

  if (error) {
    console.error(
      "Error de Supabase cargando la pagina de inicio:",
      error.message,
    );
    return <MensajeError mensaje={MENSAJE_ERROR} />;
  }

  // Los ramos escondidos en Ajustes o que ya no estan activos en Canvas no
  // se muestran (las columnas pueden no existir si falta la migracion 0003).
  const cursos = ((cursosRes.data ?? []) as Curso[]).filter(
    (c) => c.visible !== false && c.activo !== false,
  );
  // Sin la migracion 0003 la tabla no existe: se trata como sin configurar.
  const config = configRes.error ? null : (configRes.data as ConfigSync | null);
  const aviso = avisoSincronizacion(config, ahora);
  const anuncios = (anunciosRes.data ?? []) as AnuncioParaNovedades[];
  const tareas = (tareasRes.data ?? []) as TareaParaNovedades[];
  const archivos = (archivosRes.data ?? []) as Archivo[];
  const corrida = (corridaRes.data ?? null) as CorridaTrabajador | null;

  const novedades = armarNovedades(anuncios, tareas, archivos, desde);
  const nombrePorCurso = new Map(cursos.map((c) => [c.canvas_id, c.name]));
  const colorPorCurso = new Map(cursos.map((c) => [c.canvas_id, colorRamo(c)]));
  const cursosAlumno = new Set(
    cursos.filter((c) => c.role === "student").map((c) => c.canvas_id),
  );
  const entregas = proximasEntregas(
    (entregasRes.data ?? []) as TareaResumen[],
    cursosAlumno,
    ahora,
    DIAS_ENTREGAS,
  );

  const eventos = (eventosRes.data ?? []) as EventoResumen[];
  const hoy = claveDia(ahora);
  const eventosHoy = eventos.filter((e) => claveDia(e.start_at) === hoy);
  const momento = momentoClase(eventos, ahora);
  const cursoMomento =
    momento.tipo === "nada" ? null : ramoDeEvento(momento.clase.title, cursos);
  const evaluaciones = eventos.filter(
    (e) => e.kind === "evaluacion" && new Date(e.end_at) > ahora,
  );
  const colorDeEvento = (titulo: string) => {
    const curso = ramoDeEvento(titulo, cursos);
    return curso ? colorRamo(curso) : undefined;
  };
  // Fechas que se dijeron en clase. Sin la migracion 0006 no hay tabla.
  const dichas = (dichasRes.error ? [] : (dichasRes.data ?? [])) as FechaDicha[];
  const pendientes = [
    ...entregas.map((t) => ({
      clave: `t-${t.canvas_id}`,
      fecha: t.canvas_due_at as string,
      nodo: (
        <FilaTarea
          key={`t-${t.canvas_id}`}
          tarea={t}
          ahora={ahora}
          nombreRamo={nombrePorCurso.get(t.course_id) ?? "Ramo"}
          colorRamo={colorPorCurso.get(t.course_id)}
        />
      ),
    })),
    ...evaluaciones.map((e) => ({
      clave: `e-${e.google_id}`,
      fecha: e.start_at,
      nodo: (
        <FilaEvento
          key={`e-${e.google_id}`}
          evento={e}
          colorRamo={colorDeEvento(e.title)}
          ahora={ahora}
          conDia
        />
      ),
    })),
    ...dichas.map((d) => ({
      clave: `d-${d.recording_id}-${d.n}`,
      // Sin hora: va al final de su dia.
      fecha: `${d.fecha}T23:59:59-03:00`,
      nodo: (
        <FilaDicha
          key={`d-${d.recording_id}-${d.n}`}
          dicha={d}
          nombreRamo={d.course_id ? nombrePorCurso.get(d.course_id) : undefined}
          colorRamo={d.course_id ? colorPorCurso.get(d.course_id) : undefined}
        />
      ),
    })),
  ].sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime());

  const userId = claimsRes.data?.claims.sub;
  const paraSinConexion = userId
    ? {
        userId,
        clases: eventos
          .filter((e) => e.kind === "clase" && !e.all_day)
          .slice(0, 60)
          .map((e) => {
            const c = ramoDeEvento(e.title, cursos);
            return { ...e, course_id: c?.canvas_id ?? null, ramo: c?.name ?? null, color: c ? colorRamo(c) : null };
          }),
      }
    : null;

  return (
    <>
      <Encabezado />
      {paraSinConexion ? <PrepararSinConexion guardado={paraSinConexion} /> : null}
      <main className="mx-auto flex w-full max-w-[1800px] flex-1 flex-col gap-8 px-4 py-6 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-10 lg:px-8 lg:py-10 2xl:grid-cols-[minmax(0,1fr)_400px] 2xl:px-12">
        <div className="contents lg:flex lg:flex-col lg:gap-8 2xl:grid 2xl:grid-cols-2 2xl:items-start 2xl:gap-x-8 2xl:gap-y-8">
          <div className="order-0 flex flex-col gap-3 2xl:col-span-2 2xl:max-w-3xl">
            <TarjetaClaseAhora
              momento={momento}
              color={cursoMomento ? colorRamo(cursoMomento) : undefined}
              nombreRamo={cursoMomento?.name}
              ahora={ahora}
            />
            {aviso ? <AvisoSincronizacion aviso={aviso} /> : null}
          </div>

          <section className="order-1 flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[20px] font-bold tracking-tight text-texto">
                Hoy{" "}
                <span className="font-normal text-texto-2 capitalize">
                  · {nombreDia(hoy)}
                </span>
              </h2>
              <Link
                href="/horario"
                className="text-[15px] text-acento"
              >
                Ver horario
              </Link>
            </div>
            {eventosHoy.length === 0 ? (
              <p className="rounded-2xl bg-superficie/60 px-4 py-3.5 text-sm text-texto-2">
                Hoy no tienes clases ni evaluaciones en tu calendario.
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-2 xl:grid-cols-2">
                {eventosHoy.map((e) => (
                  <FilaEvento
                    key={e.google_id}
                    evento={e}
                    colorRamo={colorDeEvento(e.title)}
                    ahora={ahora}
                  />
                ))}
              </ul>
            )}
          </section>

          <section className="order-2 flex flex-col gap-3">
            <h2 className="text-[20px] font-bold tracking-tight text-texto">
              Próximas entregas y evaluaciones
            </h2>
            {pendientes.length === 0 ? (
              <p className="rounded-2xl bg-superficie/60 px-4 py-3.5 text-sm text-texto-2">
                No hay entregas con fecha ni evaluaciones en los próximos{" "}
                {DIAS_ENTREGAS} días.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {pendientes.map((p) => p.nodo)}
              </ul>
            )}
          </section>

          <section className="order-4 flex flex-col gap-3 2xl:col-span-2">
            <h2 className="text-[20px] font-bold tracking-tight text-texto">Lo nuevo</h2>
            {novedades.length === 0 ? (
              <p className="rounded-2xl bg-superficie/60 px-4 py-3.5 text-sm text-texto-2">
                No hay nada nuevo en los últimos {DIAS_LO_NUEVO} días.
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-2 xl:grid-cols-2 2xl:grid-cols-3">
                {novedades.map((novedad) => (
                  <Novedad
                    key={`${novedad.tipo}-${novedad.id}`}
                    novedad={novedad}
                    nombreRamo={nombrePorCurso.get(novedad.courseId) ?? "Ramo"}
                    colorRamo={colorPorCurso.get(novedad.courseId) ?? "#888"}
                    ahora={ahora}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
        <aside className="order-3 flex flex-col gap-3 lg:sticky lg:top-16">
          <h2 className="text-[20px] font-bold tracking-tight text-texto">Tus ramos</h2>
          {cursos.length === 0 ? (
            <p className="text-sm text-texto-2">
              Todavía no hay ramos sincronizados.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
              {cursos.map((curso) => (
                <TarjetaRamo key={curso.canvas_id} curso={curso} />
              ))}
            </div>
          )}
          <div className="pt-2">
            <EstadoTrabajador corrida={corrida} ahora={ahora} />
          </div>
        </aside>
      </main>
    </>
  );
}
