import {
  buildingKindsForArea,
  textureKindsForArea,
} from '../perf/areaSwitch';
import type { AreaId } from '../storage/saveSchema';
import {
  getBuildingTextureSet,
  hasBuildingTextureSet,
  type BuildingSurfaceKind,
} from './buildingMaterials';
import {
  getProceduralTextureSet,
  hasProceduralTextureSet,
  type ProceduralSurfaceKind,
} from './proceduralTextures';
import {
  createTerrainBuildJob,
  hasTerrainResources,
  TERRAIN_PRELOAD_VERTICES_PER_SLICE,
  type TerrainBuildJob,
} from './areas/terrainResources';

/**
 * Prepare-Phase eines Weltwechsels (Perf-Pass 4, Paket A): Fehlende
 * Texturen und Terrain des Zielgebiets werden HINTER dem Veil in
 * Slices erzeugt, bevor `currentArea` wechselt — statt synchron im
 * Mount-Commit der neuen Welt (Erstbesuch-Freeze 13–15 s, Messung
 * 27.12.2026; Inventar docs/performance.md §13).
 *
 * Slicing-Granularität, ehrlich benannt:
 * - Ein Textur-Kind = ein Slice (Generierung ist monolithisch,
 *   0,5–5 s je nach Größe/Gerät). Zwischen den Kinds wird ein Paint
 *   abgewartet, damit Veil-Fortschritt/-Detail sichtbar aktualisiert
 *   statt einzufrieren. Feineres Slicing innerhalb eines Kinds wäre
 *   ein chunkweises Generierungs-API aus Paket C (Schnittstelle:
 *   diese Datei ruft nur die has-/get-Funktionen je Kind auf).
 * - Terrain läuft in Vertex-Scheiben (TERRAIN_PRELOAD_VERTICES_PER_SLICE)
 *   mit Paint dazwischen.
 * - Bereits gecachte Kinds/Terrain kosten nur die Prüfung
 *   (Wiederbesuch: Prepare ≈ 0 ms).
 *
 * Reihenfolge Texturen → Terrain, weil der Terrain-Finish sein
 * Boden-Texturset braucht (sonst generierte er es synchron).
 */

export interface AreaPrepareResult {
  /** Generierte prozedurale Kinds (ohne Building-Kinds). */
  textureKindsGenerated: string[];
  /** Generierte Building-Kinds. */
  buildingKindsGenerated: string[];
  textureMs: number;
  terrainMs: number;
  /** true, wenn Terrain gebaut wurde (false = Cache-Hit). */
  terrainBuilt: boolean;
  cancelled: boolean;
}

export interface AreaPrepareDeps {
  hasTextureKind: (kind: ProceduralSurfaceKind) => boolean;
  generateTextureKind: (kind: ProceduralSurfaceKind) => void;
  hasBuildingKind: (kind: BuildingSurfaceKind) => boolean;
  generateBuildingKind: (kind: BuildingSurfaceKind) => void;
  hasTerrain: (areaId: AreaId) => boolean;
  createTerrainJob: (areaId: AreaId) => TerrainBuildJob | null;
  /** Paint abwarten (Veil-Fortschritt sichtbar machen). */
  yieldPaint: () => Promise<void>;
  now: () => number;
}

const defaultDeps: AreaPrepareDeps = {
  hasTextureKind: hasProceduralTextureSet,
  generateTextureKind: (kind) => {
    getProceduralTextureSet(kind, 1, 1);
  },
  hasBuildingKind: hasBuildingTextureSet,
  generateBuildingKind: (kind) => {
    getBuildingTextureSet(kind, 1, 1);
  },
  hasTerrain: hasTerrainResources,
  createTerrainJob: createTerrainBuildJob,
  yieldPaint: () =>
    new Promise((resolve) => {
      if (typeof requestAnimationFrame === 'undefined') {
        setTimeout(resolve, 0);
        return;
      }
      // Doppel-rAF = sicher gepaintet; Timeout-Fallback, damit ein
      // versteckter Tab (rAF steht) den Wechsel nicht blockiert.
      let settled = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      requestAnimationFrame(() => requestAnimationFrame(settle));
      setTimeout(settle, 120);
    }),
  now: () => performance.now(),
};

export interface AreaPrepareOptions {
  isCancelled?: () => boolean;
  /** Echtes Zwischenschritt-Detail für den Veil (kein Fake-Prozent). */
  onDetail?: (detail: string | null) => void;
  deps?: Partial<AreaPrepareDeps>;
}

/**
 * Fehlende Ressourcen des Gebiets gesliced erzeugen. Wirft nicht:
 * Ein Generierungsfehler lässt den Mount wie bisher synchron
 * erzeugen (und dort ggf. in die Error Boundary laufen), statt den
 * Wechsel hier zu blockieren — der Fehler wird im Detail benannt.
 */
export async function prepareAreaResources(
  areaId: AreaId,
  options: AreaPrepareOptions = {},
): Promise<AreaPrepareResult> {
  const deps: AreaPrepareDeps = { ...defaultDeps, ...options.deps };
  const isCancelled = options.isCancelled ?? (() => false);
  const result: AreaPrepareResult = {
    textureKindsGenerated: [],
    buildingKindsGenerated: [],
    textureMs: 0,
    terrainMs: 0,
    terrainBuilt: false,
    cancelled: false,
  };

  const missingTextures = textureKindsForArea(areaId).filter(
    (kind) => !deps.hasTextureKind(kind),
  );
  const missingBuilding = buildingKindsForArea(areaId).filter(
    (kind) => !deps.hasBuildingKind(kind),
  );
  const totalKinds = missingTextures.length + missingBuilding.length;
  let doneKinds = 0;

  const textureStart = deps.now();
  for (const kind of missingTextures) {
    if (isCancelled()) {
      result.cancelled = true;
      result.textureMs = deps.now() - textureStart;
      return result;
    }
    doneKinds += 1;
    options.onDetail?.(`Textur ${kind} (${doneKinds}/${totalKinds})`);
    // Detail erst painten, dann blockieren: Der Veil zeigt ehrlich,
    // woran er gerade arbeitet, statt auf dem vorigen Schritt zu stehen.
    await deps.yieldPaint();
    if (isCancelled()) {
      result.cancelled = true;
      result.textureMs = deps.now() - textureStart;
      return result;
    }
    try {
      deps.generateTextureKind(kind);
      result.textureKindsGenerated.push(kind);
    } catch {
      options.onDetail?.(`Textur ${kind} wird beim Aufbau erzeugt`);
    }
  }
  for (const kind of missingBuilding) {
    if (isCancelled()) {
      result.cancelled = true;
      result.textureMs = deps.now() - textureStart;
      return result;
    }
    doneKinds += 1;
    options.onDetail?.(`Oberfläche ${kind} (${doneKinds}/${totalKinds})`);
    await deps.yieldPaint();
    if (isCancelled()) {
      result.cancelled = true;
      result.textureMs = deps.now() - textureStart;
      return result;
    }
    try {
      deps.generateBuildingKind(kind);
      result.buildingKindsGenerated.push(kind);
    } catch {
      options.onDetail?.(`Oberfläche ${kind} wird beim Aufbau erzeugt`);
    }
  }
  result.textureMs = deps.now() - textureStart;

  if (!deps.hasTerrain(areaId)) {
    const terrainStart = deps.now();
    const job = deps.createTerrainJob(areaId);
    if (job) {
      options.onDetail?.('Boden wird geformt');
      await deps.yieldPaint();
      let done = false;
      while (!done) {
        if (isCancelled()) {
          job.cancel();
          result.cancelled = true;
          result.terrainMs = deps.now() - terrainStart;
          return result;
        }
        done = job.step(TERRAIN_PRELOAD_VERTICES_PER_SLICE);
        if (!done) {
          options.onDetail?.(
            `Boden wird geformt (${Math.round(
              (job.filledVertices / Math.max(1, job.totalVertices)) * 100,
            )} %)`,
          );
          await deps.yieldPaint();
        }
      }
      result.terrainBuilt = true;
    }
    result.terrainMs = deps.now() - terrainStart;
  }

  options.onDetail?.(null);
  return result;
}
