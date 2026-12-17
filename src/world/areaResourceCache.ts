/**
 * LRU-Cache für gebietsspezifische GPU-Ressourcen (Terrain-Geometrie
 * + -Material je Welt).
 *
 * Vorher wurde das Terrain bei jedem Weltwechsel synchron neu
 * erzeugt (37k–50k Vertices mit Höhen-/Farb-Loop im Render) und das
 * alte disposed – auch beim Wiedereintritt in ein längst besuchtes
 * Gebiet. Das Dispose gab zusätzlich das Shader-Programm des
 * Terrain-Materials frei (eigener customProgramCacheKey je Welt),
 * sodass der nächste Eintritt es neu kompilieren musste.
 *
 * Dieser Cache hält die Ressourcen je Gebiet vor: Wiedereintritt =
 * Cache-Hit ohne Neugenerierung, ohne Re-Upload, ohne Rekompilierung.
 * Freigegeben wird kontrolliert nur bei Eviction (Kapazität) oder
 * explizitem clear(); das aktuell aktive Gebiet kann per `pin`
 * vor Eviction geschützt werden. Geteilte Cache-Ressourcen anderer
 * Systeme (z. B. prozedurale Textursets) fasst der Dispose-Callback
 * des Besitzers nicht an – Material.dispose() gibt in three.js nur
 * das Programm frei, nicht die Texturen.
 */
export interface AreaResourceCacheStats {
  entries: number;
  capacity: number;
  hits: number;
  misses: number;
  evictions: number;
}

export class AreaResourceCache<T> {
  private readonly entries = new Map<string, T>();
  private pinnedKey: string | null = null;
  private hitCount = 0;
  private missCount = 0;
  private evictionCount = 0;

  constructor(
    private readonly capacity: number,
    private readonly disposeEntry: (entry: T, key: string) => void,
  ) {}

  /** Schützt einen Eintrag (das aktive Gebiet) vor Eviction. */
  pin(key: string | null): void {
    this.pinnedKey = key;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  keys(): string[] {
    return [...this.entries.keys()];
  }

  /**
   * Liefert den gecachten Eintrag oder erzeugt ihn einmalig über
   * `create`. Ein Hit macht den Eintrag zum jüngsten (LRU).
   */
  getOrCreate(key: string, create: () => T): T {
    const existing = this.entries.get(key);
    if (existing !== undefined) {
      this.hitCount += 1;
      // LRU: ans Ende der Map-Reihenfolge verschieben.
      this.entries.delete(key);
      this.entries.set(key, existing);
      return existing;
    }
    this.missCount += 1;
    const created = create();
    this.entries.set(key, created);
    this.evictOverflow(key);
    return created;
  }

  /**
   * Legt einen extern (z. B. chunkweise im Idle) fertig gebauten
   * Eintrag ab. Existiert schon einer, gewinnt der vorhandene und
   * der neue wird disposed, damit nichts doppelt GPU-Speicher hält.
   */
  set(key: string, entry: T): T {
    const existing = this.entries.get(key);
    if (existing !== undefined) {
      if (existing !== entry) this.disposeEntry(entry, key);
      return existing;
    }
    this.entries.set(key, entry);
    this.evictOverflow(key);
    return entry;
  }

  private evictOverflow(protectedKey: string): void {
    while (this.entries.size > this.capacity) {
      let evicted = false;
      for (const key of this.entries.keys()) {
        if (key === protectedKey || key === this.pinnedKey) continue;
        const entry = this.entries.get(key) as T;
        this.entries.delete(key);
        this.evictionCount += 1;
        this.disposeEntry(entry, key);
        evicted = true;
        break;
      }
      // Alle Einträge geschützt (Kapazität < Pin + neu): lieber
      // vorübergehend über Kapazität bleiben als das aktive
      // Gebiet oder den gerade erzeugten Eintrag zu disposen.
      if (!evicted) return;
    }
  }

  /** Gibt alle Einträge frei (Tests / harter Reset). */
  clear(): void {
    for (const [key, entry] of this.entries) {
      this.disposeEntry(entry, key);
    }
    this.entries.clear();
    this.pinnedKey = null;
  }

  stats(): AreaResourceCacheStats {
    return {
      entries: this.entries.size,
      capacity: this.capacity,
      hits: this.hitCount,
      misses: this.missCount,
      evictions: this.evictionCount,
    };
  }
}
