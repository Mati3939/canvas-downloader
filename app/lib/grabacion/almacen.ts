"use client";

// Cola local de la grabacion, en IndexedDB del telefono. Cada parte se
// guarda aqui ANTES de subirla y se borra recien cuando Supabase la tiene:
// si la sala no tiene buena senal, si se cierra la app o se cae la red, el
// audio no se pierde y se sube despues.

const DB = "better-canvas-grabaciones";
const VERSION = 1;

export type ParteLocal = {
  path: string;
  recordingId: string;
  idx: number;
  blob: Blob;
  mime: string;
  durationS: number;
};

export type GrabacionLocal = {
  id: string;
  title: string;
  courseId: number | null;
  calendarGoogleId: string | null;
  startedAt: string;
  endedAt: string | null;
  /** La fila ya existe en Supabase. */
  creada: boolean;
  /** El usuario detuvo la grabacion: al subir la ultima parte se cierra. */
  detenida: boolean;
};

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("partes")) {
        db.createObjectStore("partes", { keyPath: "path" });
      }
      if (!db.objectStoreNames.contains("grabaciones")) {
        db.createObjectStore("grabaciones", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function operar<T>(
  almacen: "partes" | "grabaciones",
  modo: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await abrir();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(almacen, modo);
      const req = fn(tx.objectStore(almacen));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const guardarParte = (p: ParteLocal) =>
  operar("partes", "readwrite", (s) => s.put(p));
export const borrarParte = (path: string) =>
  operar("partes", "readwrite", (s) => s.delete(path));
export const partesLocales = () =>
  operar<ParteLocal[]>("partes", "readonly", (s) => s.getAll());

export const guardarGrabacion = (g: GrabacionLocal) =>
  operar("grabaciones", "readwrite", (s) => s.put(g));
export const leerGrabacion = (id: string) =>
  operar<GrabacionLocal | undefined>("grabaciones", "readonly", (s) =>
    s.get(id),
  );
export const borrarGrabacion = (id: string) =>
  operar("grabaciones", "readwrite", (s) => s.delete(id));
export const grabacionesLocales = () =>
  operar<GrabacionLocal[]>("grabaciones", "readonly", (s) => s.getAll());
