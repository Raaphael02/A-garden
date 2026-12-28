import {
  buildingKindsForArea,
  textureKindsForArea,
} from '../perf/areaSwitch';
import { perfStats } from '../perf/perfMode';
import type { AreaId } from '../storage/saveSchema';
import {
  getBuildingTextureSet,
  hasBuildingTextureSet,
  type BuildingSurfaceKind,
} from './buildingMaterials';
import {
  loadPrebakedTextureKinds,
  type PrebakedKindsLoadOutcome,
} from './prebakedTextures';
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
 * Prepare-Phase eines Weltwechsels (Perf-Pass 4, Paket A;
 * Prebake-Laden Perf-Pass 5, Paket A): Fehlende Texturen und
 * Terrain des Zielgebiets werden HINTER dem Veil bereitgestellt,
 * bevor `currentArea` wechselt — statt synchron im Mount-Commit
 * der neuen Welt (Erstbesuch-Freeze 13–15 s, Messung 27.12.2026;
 * Inventar docs/performance.md §13).
 *
 * Texturen: Zuerst lädt der Prebake-Loader die fehlenden Sets der
 * Ziel-Area parallel (fetch + createImageBitmap, Cache API;
 * Reihenfolge der areaSwitch-Listen = Priorität, Boden-Kind
 * zuerst). Nur was das Manifest nicht hergibt (Dev ohne Prebake,
 * Offline, Fehler), wird wie bisher gesliced generiert — ein
 * Kind = ein Slice mit Paint dazwischen, damit Veil-Fortschritt
 * sichtbar aktualisiert statt einzufrieren.
 *
 * Reveal-Kritik, ehrlich benannt: Alle Kinds der areaSwitch-
 * Listen werden vom Mount synchron angefordert; ein Reveal vor
 * ihrem Laden hieße entweder Pop-in (Platzhalter) oder synchrone
 * Generierung im Mount-Commit. Deshalb wartet Prepare auf alle
 * Listen-Kinds — der Gewinn ist paralleles Laden statt serieller
 * Generierung, nicht Weglassen. Detail-Sets außerhalb der Listen
 * (Kreaturen, Leaf-Spray) entstehen weiter lazy im Mount; sie
 * sind klein bzw. Canvas-Zeichnung und nicht Teil dieses Pakets.
 *
 * Overlap: Während die Texturen laden, laufen die Terrain-
 * Vertex-Scheiben (bis auf die letzte). Der Terrain-Finish
 * braucht das Boden-Texturset, deshalb kommt die letzte Scheibe
 * erst nach Laden/Generieren. Bereits gecachte Kinds/Terrain
 * kosten nur die Prüfung (Wiederbesuch: Prepare ≈ 0 ms).
 */

export interface AreaPrepareResult {
  /** Generierte prozedurale Kinds (ohne Building-Kinds). */
  textureKindsGenerated: string[];
  /** Generierte Building-Kinds. */
  buildingKindsGenerated: string[];
  /** Aus Prebake-Dateien geladene prozedurale Kinds. */
  textureKindsLoaded: string[];
  /** Aus Prebake-Dateien geladene Building-Kinds. */
  buildingKindsLoaded: string[];
  /** Geladene Sets komplett aus der Cache API (kein Download). */
  textureCacheHitSets: number;
  /** Wandzeit des Prebake-Ladens (Teil von textureMs). */
  textureLoadMs: number;
  /**
   * Texturphase: Ladewandzeit + Generierungs-Fallback. Läuft das
   * Laden parallel zu Terrain-Scheiben, ist die Überlappung in
   * textureMs und terrainMs doppelt attribuiert (Arbeitszeit,
   * nicht Wandzeit der Phase; Wandzeit steht im Switch-Record).
   */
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
  /**
   * Fehlende Kinds aus dem Prebake laden (installiert in die
   * Caches). Wirft nie; nicht geladene Kinds generiert Prepare.
   */
  loadPrebakedKinds: (
    proceduralKinds: readonly ProceduralSurfaceKind[],
    buildingKinds: readonly BuildingSurfaceKind[],
    options: {
      isCancelled: () => boolean;
      onProgress: (done: number, total: number) => void;
    },
  ) => Promise<PrebakedKindsLoadOutcome>;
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
  loadPrebakedKinds: (proceduralKinds, buildingKinds, options) =>
    loadPrebakedTextureKinds(proceduralKinds, buildingKinds, options),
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
 * Fehlende Ressourcen des Gebiets bereitstellen. Wirft nicht:
 * Ein Lade-/Generierungsfehler lässt den Mount wie bisher
 * synchron erzeugen (und dort ggf. in die Error Boundary
 * laufen), statt den Wechsel hier zu blockieren — der Fehler
 * wird im Detail benannt.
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
    textureKindsLoaded: [],
    buildingKindsLoaded: [],
    textureCacheHitSets: 0,
    textureLoadMs: 0,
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

  const textureStart = deps.now();
  let loadWallMs = 0;
  let terrainMs = 0;
  let terrainJob: TerrainBuildJob | null = null;
  let terrainDone = false;

  const finishCancelled = (): AreaPrepareResult => {
    terrainJob?.cancel();
    result.cancelled = true;
    result.textureMs = loadWallMs;
    result.terrainMs = terrainMs;
    return result;
  };

  // 1) Prebake-Laden starten (parallel, Boden-Kind zuerst) und
  //    währenddessen Terrain-Scheiben laufen lassen (Overlap).
  let loadPromise: Promise<PrebakedKindsLoadOutcome | null> | null = null;
  if (totalKinds > 0) {
    options.onDetail?.(`Texturen laden (0/${totalKinds})`);
    loadPromise = deps
      .loadPrebakedKinds(missingTextures, missingBuilding, {
        isCancelled,
        onProgress: (done, total) => {
          options.onDetail?.(`Texturen laden (${done}/${total})`);
        },
      })
      .catch(() => {
        // Loader wirft per Vertrag nie; falls doch, generiert
        // Schritt 2 alles wie bisher.
        return null;
      });
  }

  if (!deps.hasTerrain(areaId)) {
    terrainJob = deps.createTerrainJob(areaId);
    if (terrainJob) {
      const terrainStart = deps.now();
      options.onDetail?.('Boden wird geformt');
      await deps.yieldPaint();
      // Alle Scheiben bis auf die letzte: Der Finish (letzte
      // Scheibe) braucht das Boden-Texturset aus Schritt 1/2.
      while (
        terrainJob.filledVertices + TERRAIN_PRELOAD_VERTICES_PER_SLICE <
        terrainJob.totalVertices
      ) {
        if (isCancelled()) {
          terrainMs = deps.now() - terrainStart;
          return finishCancelled();
        }
        terrainJob.step(TERRAIN_PRELOAD_VERTICES_PER_SLICE);
        options.onDetail?.(
          `Boden wird geformt (${Math.round(
            (terrainJob.filledVertices /
              Math.max(1, terrainJob.totalVertices)) *
              100,
          )} %)`,
        );
        await deps.yieldPaint();
      }
      terrainMs = deps.now() - terrainStart;
    }
  }

  const loadOutcome = loadPromise ? await loadPromise : null;
  if (loadPromise) {
    loadWallMs = deps.now() - textureStart;
    if (isCancelled()) return finishCancelled();
  }
  if (loadOutcome) {
    result.textureKindsLoaded = loadOutcome.loadedProcedural;
    result.buildingKindsLoaded = loadOutcome.loadedBuilding;
    result.textureCacheHitSets = loadOutcome.cacheHitSets;
    result.textureLoadMs = loadWallMs;
  }

  // 2) Generierungs-Fallback für alles, was nicht geladen wurde
  //    (und nicht inzwischen anderweitig im Cache landete).
  const loadedProcedural = new Set(result.textureKindsLoaded);
  const loadedBuilding = new Set(result.buildingKindsLoaded);
  const fallbackTextures = missingTextures.filter(
    (kind) => !loadedProcedural.has(kind) && !deps.hasTextureKind(kind),
  );
  const fallbackBuilding = missingBuilding.filter(
    (kind) => !loadedBuilding.has(kind) && !deps.hasBuildingKind(kind),
  );
  const fallbackTotal = fallbackTextures.length + fallbackBuilding.length;
  let doneKinds = 0;
  const fallbackStart = deps.now();

  for (const kind of fallbackTextures) {
    if (isCancelled()) return finishCancelled();
    doneKinds += 1;
    options.onDetail?.(
      `Textur ${kind} erzeugen (${doneKinds}/${fallbackTotal})`,
    );
    // Detail erst painten, dann blockieren: Der Veil zeigt ehrlich,
    // woran er gerade arbeitet, statt auf dem vorigen Schritt zu stehen.
    await deps.yieldPaint();
    if (isCancelled()) return finishCancelled();
    try {
      deps.generateTextureKind(kind);
      result.textureKindsGenerated.push(kind);
      perfStats.texturePrebake.fallbackSetsGenerated += 1;
    } catch {
      options.onDetail?.(`Textur ${kind} wird beim Aufbau erzeugt`);
    }
  }
  for (const kind of fallbackBuilding) {
    if (isCancelled()) return finishCancelled();
    doneKinds += 1;
    options.onDetail?.(
      `Oberfläche ${kind} erzeugen (${doneKinds}/${fallbackTotal})`,
    );
    await deps.yieldPaint();
    if (isCancelled()) return finishCancelled();
    try {
      deps.generateBuildingKind(kind);
      result.buildingKindsGenerated.push(kind);
      perfStats.texturePrebake.fallbackSetsGenerated += 1;
    } catch {
      options.onDetail?.(`Oberfläche ${kind} wird beim Aufbau erzeugt`);
    }
  }
  result.textureMs = loadWallMs + (deps.now() - fallbackStart);

  // 3) Terrain-Finish (Boden-Texturset ist jetzt vorhanden).
  if (terrainJob && !terrainDone) {
    const terrainStart = deps.now();
    options.onDetail?.('Boden wird geformt');
    await deps.yieldPaint();
    while (!terrainDone) {
      if (isCancelled()) {
        terrainMs += deps.now() - terrainStart;
        return finishCancelled();
      }
      terrainDone = terrainJob.step(TERRAIN_PRELOAD_VERTICES_PER_SLICE);
      if (!terrainDone) {
        options.onDetail?.(
          `Boden wird geformt (${Math.round(
            (terrainJob.filledVertices /
              Math.max(1, terrainJob.totalVertices)) *
              100,
          )} %)`,
        );
        await deps.yieldPaint();
      }
    }
    result.terrainBuilt = true;
    terrainMs += deps.now() - terrainStart;
  }
  result.terrainMs = terrainMs;

  options.onDetail?.(null);
  return result;
}
