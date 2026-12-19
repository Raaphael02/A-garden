import {
  ANCHOR_SLOT_BY_ID,
  MEMORIES_CATALOG,
  MEMORY_BY_ID,
} from './anchorSlots';
import type {
  MemoryCategory,
  SternenpfadSaveData,
  UnlockedMemoryRecord,
} from './types';

const DB_NAME = 'agfy_sternenpfad_db';
const DB_VERSION = 1;
const STORE_NAME = 'state';
const RECORD_KEY = 'primary';
const LOCAL_STORAGE_KEY = 'agfy_sternenpfad_v1';

const VALID_CATEGORIES = new Set<MemoryCategory>([
  'alltag',
  'insider',
  'meilenstein',
]);

export function createInitialSaveData(now = Date.now()): SternenpfadSaveData {
  const starter = MEMORIES_CATALOG.filter((item) => item.defaultUnlocked).map(
    (item, idx): UnlockedMemoryRecord => ({
      id: item.id,
      slotId: item.slotId,
      category: item.category,
      unlockedAt: now - (3 - idx) * 86_400_000,
    }),
  );
  return {
    version: 1,
    memories: starter,
    audioMuted: false,
    lastVisitedAt: now,
  };
}

export function sanitizeSaveData(raw: unknown): SternenpfadSaveData {
  const fallback = createInitialSaveData();
  if (!raw || typeof raw !== 'object') {
    return fallback;
  }
  const obj = raw as Record<string, unknown>;
  const rawMemories = Array.isArray(obj.memories) ? obj.memories : null;
  if (!rawMemories || rawMemories.length === 0) {
    return {
      ...fallback,
      audioMuted: Boolean(obj.audioMuted),
    };
  }

  const seenSlots = new Set<string>();
  const seenIds = new Set<string>();
  const cleanMemories: UnlockedMemoryRecord[] = [];

  for (const item of rawMemories) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    const slotId = typeof entry.slotId === 'string' ? entry.slotId.trim() : '';
    if (!id || !slotId) continue;
    if (!ANCHOR_SLOT_BY_ID.has(slotId)) continue;
    if (seenSlots.has(slotId) || seenIds.has(id)) continue;

    const catalogMatch = MEMORY_BY_ID.get(id);
    const rawCat = entry.category;
    const category: MemoryCategory =
      typeof rawCat === 'string' && VALID_CATEGORIES.has(rawCat as MemoryCategory)
        ? (rawCat as MemoryCategory)
        : (catalogMatch?.category ?? 'alltag');

    const unlockedAt =
      typeof entry.unlockedAt === 'number' && Number.isFinite(entry.unlockedAt)
        ? entry.unlockedAt
        : Date.now();

    const textSeed =
      typeof entry.textSeed === 'string' && entry.textSeed.trim().length > 0
        ? entry.textSeed.trim().slice(0, 320)
        : undefined;

    seenSlots.add(slotId);
    seenIds.add(id);
    cleanMemories.push({
      id,
      slotId,
      category,
      unlockedAt,
      ...(textSeed ? { textSeed } : {}),
    });
  }

  if (cleanMemories.length === 0) {
    return fallback;
  }

  cleanMemories.sort((a, b) => a.unlockedAt - b.unlockedAt);

  return {
    version: 1,
    memories: cleanMemories,
    audioMuted: Boolean(obj.audioMuted),
    lastVisitedAt:
      typeof obj.lastVisitedAt === 'number' &&
      Number.isFinite(obj.lastVisitedAt)
        ? obj.lastVisitedAt
        : Date.now(),
  };
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLocalStorageMirror(): SternenpfadSaveData | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    return sanitizeSaveData(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeLocalStorageMirror(data: SternenpfadSaveData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Speicherlimit oder privater Modus: IndexedDB bleibt primär.
  }
}

export async function loadSternenpfadSave(): Promise<SternenpfadSaveData> {
  const localMirror = readLocalStorageMirror();
  const db = await openDatabase();
  if (!db) {
    const initial = localMirror ?? createInitialSaveData();
    writeLocalStorageMirror(initial);
    return initial;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(RECORD_KEY);
      req.onsuccess = () => {
        db.close();
        if (req.result) {
          const clean = sanitizeSaveData(req.result);
          writeLocalStorageMirror(clean);
          resolve(clean);
          return;
        }
        const seed = localMirror ?? createInitialSaveData();
        writeLocalStorageMirror(seed);
        void saveSternenpfadSave(seed);
        resolve(seed);
      };
      req.onerror = () => {
        db.close();
        resolve(localMirror ?? createInitialSaveData());
      };
    } catch {
      db.close();
      resolve(localMirror ?? createInitialSaveData());
    }
  });
}

export async function saveSternenpfadSave(
  data: SternenpfadSaveData,
): Promise<void> {
  const clean = sanitizeSaveData(data);
  writeLocalStorageMirror(clean);

  const db = await openDatabase();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(clean, RECORD_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
