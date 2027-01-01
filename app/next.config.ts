import type { NextConfig } from "next";

// La vista de ejemplo (/demo, datos inventados) existe en las vistas previas
// de Vercel y en el computador, nunca en produccion.
const enProduccion = process.env.VERCEL_ENV === "production";

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_MODO_DEMO: enProduccion ? "0" : "1" },
  // El service worker de los avisos siempre se pide de nuevo, para que los
  // cambios lleguen sin esperar al cache.
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          // Nadie puede poner la app dentro de otra pagina: la de aprobar
          // conexiones no se puede tapar con botones falsos.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
