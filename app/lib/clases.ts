import { claveDia, type EventoResumen } from "./horario";

/** Minutos antes del inicio en que una clase ya se ofrece para grabar. */
export const MINUTOS_ANTES = 10;

export type MomentoClase =
  | { tipo: "ahora"; clase: EventoResumen }
  | { tipo: "pronto"; clase: EventoResumen; minutos: number }
  | { tipo: "mas-tarde"; clase: EventoResumen }
  | { tipo: "nada" };

/**
 * La clase que importa en este momento: la que esta en curso (o por
 * empezar en los proximos minutos) y si no, la siguiente de hoy. Solo
 * cuenta clases del horario (no evaluaciones ni eventos de dia completo).
 */
export function momentoClase(
  eventos: EventoResumen[],
  ahora: Date,
): MomentoClase {
  const hoy = claveDia(ahora);
  const clases = eventos
    .filter((e) => e.kind === "clase" && !e.all_day)
    .sort(
      (a, b) =>
        new Date(a.start_at).getTime() - new Date(b.start_at).getTime(),
    );
  const t = ahora.getTime();

  const enCurso = clases.find(
    (c) =>
      new Date(c.start_at).getTime() <= t && t < new Date(c.end_at).getTime(),
  );
  if (enCurso) return { tipo: "ahora", clase: enCurso };

  const proxima = clases.find(
    (c) =>
      new Date(c.start_at).getTime() > t && claveDia(c.start_at) === hoy,
  );
  if (!proxima) return { tipo: "nada" };
  const minutos = Math.ceil((new Date(proxima.start_at).getTime() - t) / 60000);
  return minutos <= MINUTOS_ANTES
    ? { tipo: "pronto", clase: proxima, minutos }
    : { tipo: "mas-tarde", clase: proxima };
}

/** "1:05:09" o "05:09" para un cronometro. */
export function cronometro(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const dos = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${dos(m)}:${dos(s % 60)}` : `${dos(m)}:${dos(s % 60)}`;
}
