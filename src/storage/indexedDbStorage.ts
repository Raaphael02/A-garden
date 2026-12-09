import {
  createDefaultGardenSaveData,
  normalizeGardenSaveData,
  type GardenSaveData,
} from './saveSchema';

export const GARDEN_DB_NAME = 'a_garden_for_you_db';
export const GARDEN_DB_VERSION = 2;
export const GARDEN_SAVES_STORE = 'saves';
export const PERSONAL_CONTENT_STORE = 'personal_content';

const PRIMARY_SAVE_KEY = 'primary';
const PRE_RESET_BACKUP_KEY = 'pre_reset_backup';
const FALLBACK_STORAGE_KEY = 'agfy_garden_fallback_v1';
const FALLBACK_PRE_RESET_KEY = 'agfy_pre_reset_backup_v1';

export function openGardenDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }

    const request = window.indexedDB.open(GARDEN_DB_NAME, GARDEN_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(GARDEN_SAVES_STORE)) {
        db.createObjectStore(GARDEN_SAVES_STORE);
      }
      if (!db.objectStoreNames.contains(PERSONAL_CONTENT_STORE)) {
        db.createObjectStore(PERSONAL_CONTENT_STORE);
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(request.error ?? new Error('Failed to open IndexedDB'));
    };
  });
}

function loadFallbackFromLocalStorage(key: string): GardenSaveData | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return normalizeGardenSaveData(JSON.parse(raw));
  } catch {
    return null;
  }
}

function saveFallbackToLocalStorage(key: string, data: GardenSaveData): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function loadGardenSave(): Promise<GardenSaveData> {
  try {
    const db = await openGardenDatabase();
    return await new Promise<GardenSaveData>((resolve) => {
      const tx = db.transaction(GARDEN_SAVES_STORE, 'readonly');
      const store = tx.objectStore(GARDEN_SAVES_STORE);
      const req = store.get(PRIMARY_SAVE_KEY);

      req.onsuccess = () => {
        db.close();
        if (req.result) {
          resolve(normalizeGardenSaveData(req.result));
        } else {
          resolve(
            loadFallbackFromLocalStorage(FALLBACK_STORAGE_KEY) ??
              createDefaultGardenSaveData(),
          );
        }
      };

      req.onerror = () => {
        db.close();
        resolve(
          loadFallbackFromLocalStorage(FALLBACK_STORAGE_KEY) ??
            createDefaultGardenSaveData(),
        );
      };
    });
  } catch {
    return (
      loadFallbackFromLocalStorage(FALLBACK_STORAGE_KEY) ??
      createDefaultGardenSaveData()
    );
  }
}

export async function saveGardenSave(data: GardenSaveData): Promise<void> {
  const payload: GardenSaveData = {
    ...data,
    updatedAt: Date.now(),
  };

  saveFallbackToLocalStorage(FALLBACK_STORAGE_KEY, payload);

  try {
    const db = await openGardenDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(GARDEN_SAVES_STORE, 'readwrite');
      const store = tx.objectStore(GARDEN_SAVES_STORE);
      const req = store.put(payload, PRIMARY_SAVE_KEY);

      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Failed to write IndexedDB'));
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    });
  } catch {
    // Fallback already written to LocalStorage
  }
}

export async function savePreResetBackup(data: GardenSaveData): Promise<void> {
  const snapshot: GardenSaveData = {
    ...data,
    updatedAt: Date.now(),
  };

  saveFallbackToLocalStorage(FALLBACK_PRE_RESET_KEY, snapshot);

  try {
    const db = await openGardenDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(GARDEN_SAVES_STORE, 'readwrite');
      const store = tx.objectStore(GARDEN_SAVES_STORE);
      const req = store.put(snapshot, PRE_RESET_BACKUP_KEY);

      req.onsuccess = () => resolve();
      req.onerror = () =>
        reject(req.error ?? new Error('Failed to write pre-reset backup'));
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    });
  } catch {
    // Fallback already persisted in LocalStorage
  }
}

export async function loadPreResetBackup(): Promise<GardenSaveData | null> {
  try {
    const db = await openGardenDatabase();
    return await new Promise<GardenSaveData | null>((resolve) => {
      const tx = db.transaction(GARDEN_SAVES_STORE, 'readonly');
      const store = tx.objectStore(GARDEN_SAVES_STORE);
      const req = store.get(PRE_RESET_BACKUP_KEY);

      req.onsuccess = () => {
        db.close();
        if (req.result) {
          resolve(normalizeGardenSaveData(req.result));
        } else {
          resolve(loadFallbackFromLocalStorage(FALLBACK_PRE_RESET_KEY));
        }
      };

      req.onerror = () => {
        db.close();
        resolve(loadFallbackFromLocalStorage(FALLBACK_PRE_RESET_KEY));
      };
    });
  } catch {
    return loadFallbackFromLocalStorage(FALLBACK_PRE_RESET_KEY);
  }
}
