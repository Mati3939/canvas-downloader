// Avisos push en el navegador: si se pueden usar, y suscribir o borrar la
// suscripcion de este dispositivo.

export type Soporte = "ok" | "instalar" | "no";

/** "instalar": iPhone o iPad con Safari, donde los avisos solo funcionan con
 * la app agregada a la pantalla de inicio. */
export function soporteAvisos(entorno: {
  tieneSw: boolean;
  tienePush: boolean;
  agente: string;
  instalada: boolean;
}): Soporte {
  const esIos = /iPhone|iPad|iPod/.test(entorno.agente);
  if (esIos && !entorno.instalada) return "instalar";
  if (!entorno.tieneSw || !entorno.tienePush) return "no";
  return "ok";
}

export function entornoActual() {
  return {
    tieneSw: "serviceWorker" in navigator,
    tienePush: "PushManager" in window && "Notification" in window,
    agente: navigator.userAgent,
    instalada:
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
  };
}

export function deBase64Url(texto: string): Uint8Array<ArrayBuffer> {
  const b64 = texto.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Nombre corto del dispositivo para la lista de suscripciones. */
export function nombreDispositivo(agente: string): string {
  if (/iPhone/.test(agente)) return "iPhone";
  if (/iPad/.test(agente)) return "iPad";
  if (/Android/.test(agente)) return "Android";
  if (/Windows/.test(agente)) return "Windows";
  if (/Mac OS X/.test(agente)) return "Mac";
  return "Navegador";
}

export async function registroSw(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  return navigator.serviceWorker.ready.then(() => reg);
}
