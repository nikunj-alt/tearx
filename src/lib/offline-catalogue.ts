import type { Product } from "@/lib/types";

/**
 * The public catalogue in IndexedDB — structured data belongs here, not
 * in Cache Storage. Only products anyone can see on the shop, with the
 * moment they were saved. No account, order, session or admin data is
 * ever written to this database.
 *
 * Online it is write-only: the network catalogue always wins, so a
 * price is never stale while there is a connection. It is read back
 * only when the device is offline.
 */

const DATABASE = "tearx-public";
const SCHEMA = 1;
const STORE = "catalogue";
const KEY = "public-catalogue";

export interface SavedCatalogue {
  schema: number;
  savedAt: number;
  products: Product[];
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, SCHEMA);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function savePublicCatalogue(products: Product[]): Promise<void> {
  if (!products.length || typeof indexedDB === "undefined") return;
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const record: SavedCatalogue = { schema: SCHEMA, savedAt: Date.now(), products };
      tx.objectStore(STORE).put(record, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* offline is a bonus; the shop never breaks for it */
  }
}

export async function readPublicCatalogue(): Promise<SavedCatalogue | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const db = await open();
    const record = await new Promise<SavedCatalogue | undefined>((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).get(KEY);
      request.onsuccess = () => resolve(request.result as SavedCatalogue | undefined);
      request.onerror = () => reject(request.error);
    });
    db.close();
    if (!record || record.schema !== SCHEMA || !Array.isArray(record.products)) return null;
    return record;
  } catch {
    return null;
  }
}
