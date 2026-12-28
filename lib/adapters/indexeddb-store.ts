/**
 * Browser-local IndexedDB binary media store.
 * Persists uploaded image/video/audio blobs across reloads so blob URLs are never lost.
 * Gracefully degrades if IndexedDB is unavailable (e.g., SSR or restricted sandbox).
 */

const DB_NAME = 'nasven-pururupa-media-v1';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';

function isIndexedDBAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openMediaDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
  });
}

export async function saveMediaBlob(key: string, blob: Blob): Promise<boolean> {
  if (!isIndexedDBAvailable()) return false;
  try {
    const db = await openMediaDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function getMediaBlob(key: string): Promise<Blob | null> {
  if (!isIndexedDBAvailable()) return null;
  try {
    const db = await openMediaDB();
    const result = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteMediaBlob(key: string): Promise<void> {
  if (!isIndexedDBAvailable()) return;
  try {
    const db = await openMediaDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete failed'));
    });
    db.close();
  } catch {
    // Graceful noop
  }
}

export async function clearAllMediaBlobs(): Promise<void> {
  if (!isIndexedDBAvailable()) return;
  try {
    const db = await openMediaDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB clear failed'));
    });
    db.close();
  } catch {
    // Graceful noop
  }
}
