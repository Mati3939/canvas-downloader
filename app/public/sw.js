// Service worker de Better Canvas: solo muestra los avisos push y abre la
// pantalla que corresponde al tocarlos. No guarda nada en cache.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let aviso = {};
  try {
    aviso = event.data ? event.data.json() : {};
  } catch {
    aviso = { titulo: "Better Canvas", cuerpo: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(aviso.titulo || "Better Canvas", {
      body: aviso.cuerpo || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: aviso.tag || undefined,
      data: { url: aviso.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const destino = new URL(event.notification.data?.url || "/", self.location.origin).href;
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
