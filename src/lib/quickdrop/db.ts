import type { Category, DropItem, Library } from "./types.ts";

const DB_NAME = "quickdrop";
const DB_VERSION = 1;

export type BlobRow = { id: string; blob: Blob };

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Este navegador não oferece IndexedDB."));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("items")) {
          const items = db.createObjectStore("items", { keyPath: "id" });
          items.createIndex("fingerprint", "fingerprint", { unique: false });
        }
        if (!db.objectStoreNames.contains("categories")) {
          db.createObjectStore("categories", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("blobs")) {
          db.createObjectStore("blobs", { keyPath: "id" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        reject(request.error ?? new Error("Não foi possível abrir o armazenamento local."));
      };
      request.onblocked = () => {
        dbPromise = null;
        reject(new Error("O armazenamento local está bloqueado por outra aba."));
      };
    });
  }
  return dbPromise;
}

function run<T>(stores: string | string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => T): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(stores, mode);
        let settled = false;
        let result!: T;
        const fail = (error: unknown) => {
          if (settled) return;
          settled = true;
          reject(error instanceof Error ? error : new Error("Falha no armazenamento local."));
        };
        tx.oncomplete = () => {
          if (settled) return;
          settled = true;
          resolve(result);
        };
        tx.onerror = () => fail(tx.error ?? new Error("Falha no armazenamento local."));
        tx.onabort = () => fail(tx.error ?? new Error("Operação no armazenamento interrompida."));
        try {
          result = work(tx);
        } catch (error) {
          try {
            tx.abort();
          } catch {
            /* already closing */
          }
          fail(error);
        }
      }),
  );
}

export function loadLibrary(): Promise<Library> {
  return run(["items", "categories"], "readonly", (tx) => {
    const itemsRequest = tx.objectStore("items").getAll();
    const categoriesRequest = tx.objectStore("categories").getAll();
    const library: Library = { items: [], categories: [] };
    itemsRequest.onsuccess = () => {
      library.items = itemsRequest.result as DropItem[];
    };
    categoriesRequest.onsuccess = () => {
      library.categories = categoriesRequest.result as Category[];
    };
    return library;
  });
}

export function saveItem(item: DropItem, blob: Blob | null): Promise<void> {
  return run(["items", "blobs"], "readwrite", (tx) => {
    tx.objectStore("items").put(item);
    if (blob && item.image) {
      const row: BlobRow = { id: item.image.blobId, blob };
      tx.objectStore("blobs").put(row);
    }
  });
}

export function deleteStoredItem(item: DropItem): Promise<void> {
  return run(["items", "blobs"], "readwrite", (tx) => {
    tx.objectStore("items").delete(item.id);
    if (item.image) tx.objectStore("blobs").delete(item.image.blobId);
  });
}

export function getBlob(id: string): Promise<Blob | null> {
  return run("blobs", "readonly", (tx) => {
    const request = tx.objectStore("blobs").get(id);
    const box: { blob: Blob | null } = { blob: null };
    request.onsuccess = () => {
      const row = request.result as BlobRow | undefined;
      box.blob = row?.blob ?? null;
    };
    return box;
  }).then((box) => box.blob);
}

export function putCategory(category: Category): Promise<void> {
  return run("categories", "readwrite", (tx) => {
    tx.objectStore("categories").put(category);
  });
}

export function deleteCategory(id: string, items: DropItem[]): Promise<void> {
  return run(["categories", "items"], "readwrite", (tx) => {
    tx.objectStore("categories").delete(id);
    for (const item of items) tx.objectStore("items").put(item);
  });
}

export function writeLibrary(library: Library, blobs: BlobRow[], replace: boolean): Promise<void> {
  return run(["items", "categories", "blobs"], "readwrite", (tx) => {
    if (replace) {
      tx.objectStore("items").clear();
      tx.objectStore("categories").clear();
      tx.objectStore("blobs").clear();
    }
    for (const category of library.categories) tx.objectStore("categories").put(category);
    for (const item of library.items) tx.objectStore("items").put(item);
    for (const row of blobs) tx.objectStore("blobs").put(row);
  });
}
