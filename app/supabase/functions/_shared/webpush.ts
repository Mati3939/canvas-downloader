// Web Push sin librerias: cifrado aes128gcm (RFC 8291) y autorizacion VAPID
// (RFC 8292) con WebCrypto, que ya trae el runtime de las edge functions.

export type Suscripcion = { endpoint: string; p256dh: string; auth: string };
export type ClavesVapid = { publica: string; privada: JsonWebKey };

const ENC = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;

export function aBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function deBase64Url(texto: string): Bytes {
  const b64 = texto.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function unir(...partes: Uint8Array[]): Bytes {
  const total = partes.reduce((n, p) => n + p.length, 0);
  const salida = new Uint8Array(total);
  let i = 0;
  for (const p of partes) {
    salida.set(p, i);
    i += p.length;
  }
  return salida;
}

async function hkdf(sal: Bytes, ikm: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const clave = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: sal, info },
    clave,
    bytes * 8,
  );
  return new Uint8Array(bits);
}

/** Par de claves P-256 a partir de la clave privada cruda y la publica sin
 * comprimir (65 bytes). Solo para pruebas con vectores conocidos. */
export async function importarParEcdh(privada: Bytes, publica: Bytes): Promise<CryptoKeyPair> {
  const jwk: JsonWebKey = {
    kty: "EC",
    crv: "P-256",
    d: aBase64Url(privada),
    x: aBase64Url(publica.slice(1, 33)),
    y: aBase64Url(publica.slice(33, 65)),
    ext: true,
  };
  const privateKey = await crypto.subtle.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
  ]);
  const publicKey = await crypto.subtle.importKey(
    "raw",
    publica,
    { name: "ECDH", namedCurve: "P-256" },
    true,
    [],
  );
  return { privateKey, publicKey };
}

/** Cifra el mensaje para una suscripcion (un solo registro, RFC 8291). */
export async function cifrar(
  mensaje: Bytes,
  sub: Pick<Suscripcion, "p256dh" | "auth">,
  prueba?: { par: CryptoKeyPair; sal: Bytes },
): Promise<Bytes> {
  const uaPublica = deBase64Url(sub.p256dh);
  const secretoAuth = deBase64Url(sub.auth);
  const par = prueba?.par ??
    (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]));
  const asPublica = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const claveUa = await crypto.subtle.importKey(
    "raw",
    uaPublica,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const secretoEcdh = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: claveUa }, par.privateKey, 256),
  );

  const infoClave = unir(ENC.encode("WebPush: info\0"), uaPublica, asPublica);
  const ikm = await hkdf(secretoAuth, secretoEcdh, infoClave, 32);
  const sal = prueba?.sal ?? crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sal, ikm, ENC.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(sal, ikm, ENC.encode("Content-Encoding: nonce\0"), 12);

  const claveAes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cifrado = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, claveAes, unir(mensaje, new Uint8Array([2]))),
  );

  const tamanoRegistro = new Uint8Array([0, 0, 16, 0]); // 4096
  return unir(sal, tamanoRegistro, new Uint8Array([asPublica.length]), asPublica, cifrado);
}

export async function generarClavesVapid(): Promise<ClavesVapid> {
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const publica = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const privada = await crypto.subtle.exportKey("jwk", par.privateKey);
  return { publica: aBase64Url(publica), privada };
}

/** Encabezado Authorization VAPID para el servicio de push de `endpoint`. */
export async function autorizacionVapid(
  endpoint: string,
  claves: ClavesVapid,
  contacto: string,
  ahora = new Date(),
): Promise<string> {
  const cabecera = aBase64Url(ENC.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const datos = aBase64Url(
    ENC.encode(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(ahora.getTime() / 1000) + 12 * 3600,
        sub: contacto,
      }),
    ),
  );
  const clave = await crypto.subtle.importKey(
    "jwk",
    claves.privada,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const firma = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, clave, ENC.encode(`${cabecera}.${datos}`)),
  );
  return `vapid t=${cabecera}.${datos}.${aBase64Url(firma)}, k=${claves.publica}`;
}

export type ResultadoEnvio = "ok" | "vencida" | "error";

/** Envia un aviso. "vencida" significa que la suscripcion ya no existe y
 * hay que borrarla. */
export async function enviar(
  sub: Suscripcion,
  carga: unknown,
  claves: ClavesVapid,
  contacto: string,
): Promise<ResultadoEnvio> {
  const cuerpo = await cifrar(ENC.encode(JSON.stringify(carga)), sub);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: await autorizacionVapid(sub.endpoint, claves, contacto),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "3600",
      Urgency: "high",
    },
    body: cuerpo,
  });
  await res.body?.cancel();
  if (res.status === 404 || res.status === 410) return "vencida";
  return res.ok ? "ok" : "error";
}
