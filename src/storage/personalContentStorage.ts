import {
  openGardenDatabase,
  PERSONAL_CONTENT_STORE,
} from './indexedDbStorage';
import {
  createDefaultPersonalContentVault,
  normalizePersonalContentVault,
  type PersonalContentVault,
} from './personalContentSchema';
import type { PersonalMemoryNote } from './saveSchema';

const PERSONAL_VAULT_KEY = 'vault';
const PERSONAL_FALLBACK_STORAGE_KEY = 'agfy_personal_content_v1';

function loadPersonalFallback(): PersonalContentVault | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PERSONAL_FALLBACK_STORAGE_KEY);
    if (!raw) return null;
    return normalizePersonalContentVault(JSON.parse(raw));
  } catch {
    return null;
  }
}

function savePersonalFallback(vault: PersonalContentVault): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PERSONAL_FALLBACK_STORAGE_KEY,
      JSON.stringify(vault),
    );
  } catch {
    // Ignore quota errors gracefully
  }
}

export async function loadPersonalContentVault(): Promise<PersonalContentVault> {
  try {
    const db = await openGardenDatabase();
    return await new Promise<PersonalContentVault>((resolve) => {
      const tx = db.transaction(PERSONAL_CONTENT_STORE, 'readonly');
      const store = tx.objectStore(PERSONAL_CONTENT_STORE);
      const req = store.get(PERSONAL_VAULT_KEY);

      req.onsuccess = () => {
        db.close();
        if (req.result) {
          resolve(normalizePersonalContentVault(req.result));
        } else {
          resolve(
            loadPersonalFallback() ?? createDefaultPersonalContentVault(),
          );
        }
      };

      req.onerror = () => {
        db.close();
        resolve(loadPersonalFallback() ?? createDefaultPersonalContentVault());
      };
    });
  } catch {
    return loadPersonalFallback() ?? createDefaultPersonalContentVault();
  }
}

export async function savePersonalContentVault(
  vault: PersonalContentVault,
): Promise<void> {
  const payload: PersonalContentVault = {
    ...vault,
    updatedAt: Date.now(),
  };

  savePersonalFallback(payload);

  try {
    const db = await openGardenDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PERSONAL_CONTENT_STORE, 'readwrite');
      const store = tx.objectStore(PERSONAL_CONTENT_STORE);
      const req = store.put(payload, PERSONAL_VAULT_KEY);

      req.onsuccess = () => resolve();
      req.onerror = () =>
        reject(req.error ?? new Error('Failed to write personal_content store'));
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    });
  } catch {
    // Fallback already persisted in LocalStorage
  }
}

/**
 * Safely migrates any legacy personalNotes embedded in older gardenSave snapshots
 * into the separated personal_content vault without ever duplicating or deleting notes.
 */
export function mergeLegacyPersonalNotes(
  vault: PersonalContentVault,
  legacyNotes: PersonalMemoryNote[] | undefined,
): { vault: PersonalContentVault; changed: boolean } {
  const incoming = Array.isArray(legacyNotes) ? legacyNotes : [];
  const existingIds = new Set(vault.personalNotes.map((n) => n.id));
  const missing = incoming.filter((note) => !existingIds.has(note.id));

  if (missing.length === 0 && vault.migratedLegacyNotes) {
    return { vault, changed: false };
  }

  return {
    changed: true,
    vault: {
      ...vault,
      migratedLegacyNotes: true,
      updatedAt: Date.now(),
      personalNotes: [...vault.personalNotes, ...missing].sort(
        (a, b) => b.createdAt - a.createdAt,
      ),
    },
  };
}
