// Service worker de Better Canvas: muestra los avisos push, abre la pantalla
// que corresponde al tocarlos y deja a mano la grabadora para cuando no hay
// senal. No guarda en el telefono ninguna pagina con tus datos.

const CACHE = "sin-conexion-v1";
const PAGINA = "/sin-conexion";
/** Cada cuanto se renueva la copia de la grabadora (cambia con cada version). */
const RENOVAR_MS = 6 * 3600 * 1000;
/** Con senal muy mala, cuanto esperar antes de abrir la copia. */
const PACIENCIA_MS = 8000;

let ultimaCopia = 0;

/** Guarda la grabadora y los archivos que usa. Si algo falla queda la copia
 * anterior completa: se escribe recien cuando todo llego. */
async function copiarPagina() {
  const respuesta = await fetch(PAGINA, { cache: "no-store" });
  if (!respuesta.ok || respuesta.redirected) throw new Error("sin copia");
  const html = await respuesta.clone().text();
  const rutas = [...new Set(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) ?? [])];
  const archivos = await Promise.all(
    rutas.map(async (r) => {
      const a = await fetch(r);
      return a.ok ? [r, a] : null;
    }),
  );
  const cache = await caches.open(CACHE);
  await cache.put(PAGINA, respuesta);
  await Promise.all(archivos.filter(Boolean).map(([r, a]) => cache.put(r, a)));
  const vigentes = new Set(rutas);
  for (const pedido of await cache.keys()) {
    const { pathname, search } = new URL(pedido.url);
    if (pathname !== PAGINA && !vigentes.has(pathname + search)) await cache.delete(pedido);
  }
  ultimaCopia = Date.now();
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(copiarPagina().catch(() => {}));
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

async function navegar(event) {
  const copia = () => caches.match(PAGINA, { cacheName: CACHE });
  const { pathname } = new URL(event.request.url);
  if (pathname === PAGINA) return (await copia()) ?? fetch(event.request);
  // Se va a la direccion de la grabadora en vez de mostrarla en esta: la
  // pagina guardada tiene que coincidir con su direccion.
  const alGrabador = async () => ((await copia()) ? Response.redirect(PAGINA, 302) : null);
  // Solo el inicio y grabar valen la pena con apuro: lo demas espera a la red.
  const apurado = pathname === "/" || pathname === "/grabar";
  const red = fetch(event.request);
  try {
    const demora = new Promise((r) => setTimeout(r, PACIENCIA_MS, null));
    const respuesta = apurado ? await Promise.race([red, demora]) : await red;
    if (respuesta) {
      if (Date.now() - ultimaCopia > RENOVAR_MS) event.waitUntil(copiarPagina().catch(() => {}));
      return respuesta;
    }
    return (await alGrabador()) ?? (await red);
  } catch {
    return (await alGrabador()) ?? Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(navegar(event));
  } else if (url.pathname.startsWith("/_next/static/")) {
    // Llevan un codigo unico en el nombre: si esta la copia, es la misma.
    event.respondWith(caches.match(request, { cacheName: CACHE }).then((r) => r ?? fetch(request)));
  }
});

// Los avisos llegan como Web Push declarativo: en iPhone (18.4 o mas nuevo)
// los muestra el sistema sin pasar por aqui. Esto es para los demas.
self.addEventListener("push", (event) => {
  let n = {};
  try {
    n = event.data?.json()?.notification ?? {};
  } catch {
    n = { body: event.data?.text() };
  }
  event.waitUntil(
    self.registration.showNotification(n.title || "Better Canvas", {
      body: n.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: n.tag || undefined,
      data: { url: n.navigate || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const pedido = new URL(event.notification.data?.url || "/", self.location.origin);
  // Un aviso solo abre paginas de la propia app.
  const destino = pedido.origin === self.location.origin ? pedido.href : self.location.origin;
  event.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const v of ventanas) {
        if (new URL(v.url).origin !== self.location.origin) continue;
        try {
          await v.focus();
          if ("navigate" in v) return await v.navigate(destino);
        } catch {
          // Una ventana que no controla este service worker no se puede mover.
        }
      }
      return self.clients.openWindow(destino);
    })(),
  );
});
