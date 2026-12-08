import type {IndexedFace} from '../types/face';

const DB_NAME = 'focalmatch_offline_cache';
const DB_VERSION = 3;
const STORE_NAME = 'face_embeddings_by_hash';

export const RECOGNITION_MODEL_VERSION = 'ssd-mobilenetv1+landmark68+resnet34@1.7.15';

export interface CachedPhotoEmbeddings {
  key: string;
  modelVersion: string;
  contentHash: string;
  width: number;
  height: number;
  faces: IndexedFace[];
  cachedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of Array.from(db.objectStoreNames)) {
        db.deleteObjectStore(name);
      }
      db.createObjectStore(STORE_NAME, {keyPath: 'key'});
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export function buildHashCacheKey(contentHash: string): string {
  return `${RECOGNITION_MODEL_VERSION}::${contentHash}`;
}

export async function getCachedEmbeddingsByHash(
  contentHash: string
): Promise<CachedPhotoEmbeddings | null> {
  try {
    const db = await openDatabase();
    const key = buildHashCacheKey(contentHash);
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const entry = req.result as CachedPhotoEmbeddings | undefined;
        if (entry && entry.modelVersion === RECOGNITION_MODEL_VERSION) {
          resolve(entry);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return null;
  }
}

export async function setCachedEmbeddingsByHash(
  contentHash: string,
  data: {width: number; height: number; faces: IndexedFace[]}
): Promise<void> {
  try {
    const db = await openDatabase();
    const entry: CachedPhotoEmbeddings = {
      key: buildHashCacheKey(contentHash),
      modelVersion: RECOGNITION_MODEL_VERSION,
      contentHash,
      width: data.width,
      height: data.height,
      faces: data.faces,
      cachedAt: Date.now(),
    };
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore private-mode or quota errors
  }
}

export async function clearDescriptorCache(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // No-op if cache cannot be opened
  }
}
