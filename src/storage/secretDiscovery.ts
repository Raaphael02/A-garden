/**
 * Geheimnis-Entdeckungen (Easter Eggs + Inspectable-Secrets) leben im
 * Spielstand (`GardenSaveData.discoveredEasterEggIds` /
 * `discoveredSecretFeatureIds`) und damit auch im Backup. Früher lagen
 * Easter Eggs in einem eigenen localStorage-Key und Inspectables nur
 * im flüchtigen Store – beides wird hier rückwärtskompatibel
 * zusammengeführt.
 */

/** Alter, eigenständiger Easter-Egg-Key (wird bei Migration übernommen). */
export const LEGACY_EASTER_EGG_STORAGE_KEY =
  'a-garden-for-you:easter-eggs-v1';

/** Deduplizierte Vereinigung zweier ID-Listen (Reihenfolge stabil). */
export function mergeDiscoveredIds(
  existing: readonly string[] | undefined,
  incoming: readonly string[] | undefined,
): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const id of [...(existing ?? []), ...(incoming ?? [])]) {
    if (typeof id !== 'string' || id.length === 0 || seen.has(id)) continue;
    seen.add(id);
    merged.push(id);
  }
  return merged;
}

/** Liest die alten Easter-Egg-IDs aus dem Legacy-Key (defensiv). */
export function loadLegacyEasterEggIds(
  storage: Pick<Storage, 'getItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined,
): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(LEGACY_EASTER_EGG_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? mergeDiscoveredIds(
          parsed.filter((v): v is string => typeof v === 'string'),
          [],
        )
      : [];
  } catch {
    return [];
  }
}

/** Entfernt den Legacy-Key nach erfolgreicher Übernahme in den Spielstand. */
export function clearLegacyEasterEggIds(
  storage: Pick<Storage, 'removeItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined,
): void {
  if (!storage) return;
  try {
    storage.removeItem(LEGACY_EASTER_EGG_STORAGE_KEY);
  } catch {
    // Ignorieren: Migration ist idempotent, der Key wird erneut gemerged.
  }
}
