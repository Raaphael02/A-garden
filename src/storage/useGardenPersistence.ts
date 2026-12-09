import { useEffect, useRef } from 'react';
import { useGameStore } from '../state/useGameStore';
import { loadGardenSave, saveGardenSave } from './indexedDbStorage';
import {
  loadPersonalContentVault,
  mergeLegacyPersonalNotes,
  savePersonalContentVault,
} from './personalContentStorage';

const AUTOSAVE_DEBOUNCE_MS = 450;

/**
 * Hydrates both gameplay save state and the isolated personal content vault
 * from IndexedDB on startup, runs idempotent legacy migration, and handles
 * independent debounced autosave + page-hide flush.
 */
export function useGardenPersistence(): void {
  const hydrateGardenSave = useGameStore((state) => state.hydrateGardenSave);
  const hydratePersonalContent = useGameStore(
    (state) => state.hydratePersonalContent,
  );
  const storageReady = useGameStore((state) => state.storageReady);
  const personalContentReady = useGameStore(
    (state) => state.personalContentReady,
  );
  const saveRevision = useGameStore((state) => state.saveRevision);
  const personalContentRevision = useGameStore(
    (state) => state.personalContentRevision,
  );
  const markGardenSaved = useGameStore((state) => state.markGardenSaved);

  const lastSavedRevisionRef = useRef(0);
  const lastSavedPersonalRevisionRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadGardenSave(), loadPersonalContentVault()]).then(
      ([loadedSave, loadedPersonal]) => {
        if (cancelled) return;

        const migration = mergeLegacyPersonalNotes(
          loadedPersonal,
          loadedSave.personalNotes,
        );

        hydratePersonalContent(migration.vault);
        hydrateGardenSave(loadedSave);
        void useGameStore.getState().refreshPreResetBackupStatus();

        void saveGardenSave(loadedSave);
        if (migration.changed) {
          void savePersonalContentVault(migration.vault);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [hydrateGardenSave, hydratePersonalContent]);

  useEffect(() => {
    if (!storageReady || saveRevision === lastSavedRevisionRef.current) {
      return;
    }

    const timer = window.setTimeout(() => {
      const targetRevision = saveRevision;
      // Read the payload only when the debounce fires. Subscribing to the
      // complete save object would re-render this controller on every
      // gameplay change, even though only the revision matters here.
      void saveGardenSave(useGameStore.getState().gardenSave).then(() => {
        lastSavedRevisionRef.current = targetRevision;
        markGardenSaved();
      });
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [storageReady, saveRevision, markGardenSaved]);

  useEffect(() => {
    if (
      !personalContentReady ||
      personalContentRevision === lastSavedPersonalRevisionRef.current
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      const targetRevision = personalContentRevision;
      void savePersonalContentVault(
        useGameStore.getState().personalContent,
      ).then(() => {
        lastSavedPersonalRevisionRef.current = targetRevision;
      });
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [personalContentReady, personalContentRevision]);

  useEffect(() => {
    const flushNow = () => {
      // Capture current boat drift before the page-hide write.
      useGameStore.getState().syncPaperBoatPositionsToSave();
      const state = useGameStore.getState();
      if (state.storageReady) {
        void saveGardenSave(state.gardenSave);
      }
      if (state.personalContentReady) {
        void savePersonalContentVault(state.personalContent);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushNow);
    };
  }, []);
}
