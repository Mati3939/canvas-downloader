/**
 * Modo de ejemplo: la app completa con datos inventados y sin cuenta, para
 * mostrarla en una vista previa. Se decide al compilar (next.config.ts) y en
 * produccion siempre queda apagado: el codigo de abajo ni siquiera viaja.
 */
export const HAY_DEMO = process.env.NEXT_PUBLIC_MODO_DEMO === "1";
export const COOKIE_DEMO = "bc_demo";
