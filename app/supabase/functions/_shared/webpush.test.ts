import assert from "node:assert/strict";

import {
  aBase64Url,
  autorizacionVapid,
  cifrar,
  deBase64Url,
  generarClavesVapid,
  importarParEcdh,
} from "./webpush.ts";

// Vector de prueba del Apendice A de RFC 8291.
const RFC = {
  mensaje: "When I grow up, I want to be a watermelon",
  asPublica: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  asPrivada: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  uaPublica: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  uaPrivada: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
  sal: "DGv6ra1nlYgDCS1FRnbzlw",
  cuerpo:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

/** Descifrado del lado del navegador, para comprobar el cifrado completo. */
type Bytes = Uint8Array<ArrayBuffer>;
async function descifrar(cuerpo: Bytes, uaPrivada: Bytes, uaPublica: Bytes, auth: Bytes) {
  const sal = cuerpo.slice(0, 16);
  const largoId = cuerpo[20];
  const asPublica = cuerpo.slice(21, 21 + largoId);
  const cifrado = cuerpo.slice(21 + largoId);
  const par = await importarParEcdh(uaPrivada, uaPublica);
  const claveAs = await crypto.subtle.importKey(
    "raw",
    asPublica,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const ecdh = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: claveAs }, par.privateKey, 256),
  );
  const enc = new TextEncoder();
  const hk = async (s: Bytes, k: Bytes, info: Bytes, n: number) => {
    const c = await crypto.subtle.importKey("raw", k, "HKDF", false, ["deriveBits"]);
    return new Uint8Array(
      await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: s, info }, c, n * 8),
    );
  };
  const info = new Uint8Array([...enc.encode("WebPush: info\0"), ...uaPublica, ...asPublica]);
  const ikm = await hk(auth, ecdh, info, 32);
  const cek = await hk(sal, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hk(sal, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const clave = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const plano = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, clave, cifrado));
  assert.equal(plano[plano.length - 1], 2);
  return new TextDecoder().decode(plano.slice(0, -1));
}

Deno.test("cifrar reproduce el vector de RFC 8291", async () => {
  const par = await importarParEcdh(deBase64Url(RFC.asPrivada), deBase64Url(RFC.asPublica));
  const cuerpo = await cifrar(
    new TextEncoder().encode(RFC.mensaje),
    { p256dh: RFC.uaPublica, auth: RFC.auth },
    { par, sal: deBase64Url(RFC.sal) },
  );
  assert.equal(aBase64Url(cuerpo), RFC.cuerpo);
});

Deno.test("cifrar con claves al azar se puede descifrar", async () => {
  const cuerpo = await cifrar(new TextEncoder().encode("hola"), { p256dh: RFC.uaPublica, auth: RFC.auth });
  const texto = await descifrar(
    cuerpo,
    deBase64Url(RFC.uaPrivada),
    deBase64Url(RFC.uaPublica),
    deBase64Url(RFC.auth),
  );
  assert.equal(texto, "hola");
});

Deno.test("autorizacionVapid firma un JWT verificable", async () => {
  const claves = await generarClavesVapid();
  const enc = await autorizacionVapid(
    "https://fcm.googleapis.com/fcm/send/abc",
    claves,
    "mailto:avisos@example.com",
  );
  const [, t, k] = enc.match(/^vapid t=([^,]+), k=(.+)$/)!;
  assert.equal(k, claves.publica);
  const [cab, datos, firma] = t.split(".");
  const carga = JSON.parse(new TextDecoder().decode(deBase64Url(datos)));
  assert.equal(carga.aud, "https://fcm.googleapis.com");
  const pub = await crypto.subtle.importKey(
    "raw",
    deBase64Url(claves.publica),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  assert.ok(
    await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      pub,
      deBase64Url(firma),
      new TextEncoder().encode(`${cab}.${datos}`),
    ),
  );
});
