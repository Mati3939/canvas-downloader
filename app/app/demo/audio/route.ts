import { HAY_DEMO } from "@/lib/demo/modo";

const HZ = 4000;
const SEGUNDOS = 420;

/** Un audio de mentira para la clase de ejemplo: una nota suave cada dos
 * segundos (WAV de 8 bits). No hay ninguna voz grabada. */
function wav(): Uint8Array<ArrayBuffer> {
  const n = HZ * SEGUNDOS;
  const b = new Uint8Array(44 + n);
  const v = new DataView(b.buffer);
  const txt = (o: number, s: string) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  txt(0, "RIFF");
  v.setUint32(4, 36 + n, true);
  txt(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, HZ, true);
  v.setUint32(28, HZ, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  txt(36, "data");
  v.setUint32(40, n, true);
  const notas = [262, 330, 392, 330];
  for (let i = 0; i < n; i++) {
    const t = i / HZ;
    const enNota = t % 2;
    b[44 + i] = 128 + Math.round(18 * Math.exp(-3 * enNota) * Math.sin(2 * Math.PI * notas[Math.floor(t / 2) % 4] * t));
  }
  return b;
}

export function GET(req: Request) {
  if (!HAY_DEMO) return new Response("No encontrada", { status: 404 });
  const todo = wav();
  const comunes = { "Content-Type": "audio/wav", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" };
  // Safari solo reproduce audio si el servidor entrega trozos.
  const rango = req.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
  if (!rango) return new Response(todo, { headers: comunes });
  const desde = Math.min(Number(rango[1]), todo.length - 1);
  const hasta = rango[2] ? Math.min(Number(rango[2]), todo.length - 1) : todo.length - 1;
  return new Response(todo.slice(desde, hasta + 1), {
    status: 206,
    headers: { ...comunes, "Content-Range": `bytes ${desde}-${hasta}/${todo.length}` },
  });
}
