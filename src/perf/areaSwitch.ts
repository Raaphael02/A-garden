import type { AreaId } from '../storage/saveSchema';
import { GARDEN_AREAS_LIST } from '../world/areasCatalog';
import { AREA_PORTALS } from '../world/areaConnections';
import type {
  BuildingSurfaceKind,
} from '../world/buildingMaterials';
import type { ProceduralSurfaceKind } from '../world/proceduralTextures';
import { perfStats, type AreaSwitchRecord } from './perfMode';

/**
 * Weltwechsel-Planung + Sitzungs-Registry (Perf-Pass 4, Paket A).
 *
 * Ausgangslage (Messung 27.12.2026, 14T Pro Brave, buildId 7120d04):
 * Erstbesuch einer neuen Welt 13–15 s (Hitch-Max 14,0 s,
 * Phase area-switch), Wiederbesuch 2,79 s. Ursachen-Inventar in
 * docs/performance.md §13. Kurz: Der Mobile-Idle-Preload lief
 * praktisch nie (requestIdleCallback-Timeout + Deadline-Guard =
 * endloser Aufschub im Gameplay), also bezahlte der erste Wechsel
 * Textur-Generierung, Terrain-Bau, Mount, StaticBatch-Backen und
 * Shader-Compile synchron in einem Commit hinter dem Veil.
 *
 * Dieses Modul enthält die reine Planungslogik (Nachbarn,
 * Textur-Kinds je Gebiet, Slice-Scheduler, Idle-Gate) und die
 * sitzungsweite Registry (Besuchsstand, Phasen-Zeiten, Batch-/
 * Compile-Gates für die Enthüllung). Es importiert bewusst weder
 * den Spielstand noch den Lade-Store, damit areaSlice,
 * GardenCanvas, Loading-Controller und Perf-Overlay es ohne
 * Zyklen nutzen können.
 *
 * Schnittstellen zu den anderen Paketen (minimal, dokumentiert in
 * docs/performance.md §13):
 * - Paket B (Tier): Nur `getGraphicsCapabilities().deviceTier`
 *   wird gelesen (Cache-Keys, Preload-Neustart). Keine eigene
 *   Tier-Logik hier.
 * - Paket C (Texturen): Nur `hasProceduralTextureSet` /
 *   `hasBuildingTextureSet` (additive Prädikate) plus die
 *   bestehenden Generatoren. Ein Kind = ein Slice; feineres
 *   Slicing innerhalb eines Kinds wäre ein C-API
 *   (chunkweise Generierung), der Scheduler hier nimmt es ohne
 *   Änderung auf (Schritte sind Funktionen).
 */

// ---------------------------------------------------------------------------
// Gebiets-Nummern (Katalogreihenfolge: 1 first-meadow, 2 memory-forest,
// 3 evening-field, danach areasCatalog-Reihenfolge)
// ---------------------------------------------------------------------------

const AREA_NUMBER = new Map<AreaId, number>(
  GARDEN_AREAS_LIST.map((area, index) => [area.id, index + 1]),
);

/** 1-basierte Nummer in Katalogreihenfolge, 0 = unbekannt. */
export function areaNumber(areaId: AreaId): number {
  return AREA_NUMBER.get(areaId) ?? 0;
}

/** „2 · memory-forest" für Overlay/Logs. */
export function areaLabel(areaId: AreaId): string {
  const number = areaNumber(areaId);
  return number > 0 ? `${number} · ${areaId}` : areaId;
}

// ---------------------------------------------------------------------------
// Nachbarn (areaConnections) für den Idle-Preload
// ---------------------------------------------------------------------------

/**
 * Direkt per Portal erreichbare Nachbargebiete in Portalreihenfolge,
 * ohne Duplikate und ohne das Gebiet selbst. Nur freigeschaltete
 * Gebiete werden vorgeladen: Ein verschlossenes Gebiet kann nicht
 * betreten werden, sein Preload wäre reine Heiz-/Speicherlast.
 * Geheime Portale (secretOnlyWhenReady) zählen nur, wenn das Ziel
 * freigeschaltet ist — dieselbe Bedingung wie beim Betreten.
 */
export function neighborAreas(
  areaId: AreaId,
  unlockedAreas: readonly AreaId[],
): AreaId[] {
  const unlocked = new Set(unlockedAreas);
  const seen = new Set<AreaId>([areaId]);
  const neighbors: AreaId[] = [];
  for (const portal of AREA_PORTALS) {
    if (portal.fromArea !== areaId) continue;
    if (seen.has(portal.toArea)) continue;
    if (!unlocked.has(portal.toArea)) continue;
    seen.add(portal.toArea);
    neighbors.push(portal.toArea);
  }
  return neighbors;
}

// ---------------------------------------------------------------------------
// Textur-Kinds je Gebiet (Prepare-/Preload-Plan)
// ---------------------------------------------------------------------------

/**
 * Kinds, die praktisch jeder Gebiets-Mount anfordert (globale Layer
 * + Kulissen-Grundausstattung). Bereits gecachte Kinds werden in der
 * Prepare-Phase übersprungen, die Liste darf also großzügig sein;
 * ein fehlendes Kind entsteht dagegen synchron im Mount-Commit —
 * genau der Freeze, den die Prepare-Phase verhindern soll. Die
 * Listen sind aus den `surface=`-/`getProceduralTextureSet`-Stellen
 * der Kulissen-Dateien abgeleitet (Stand 27.12.2026); das Overlay
 * zeigt generierte Kinds je Wechsel, damit Lücken sichtbar werden.
 */
const COMMON_TEXTURE_KINDS: readonly ProceduralSurfaceKind[] = [
  'wood',
  'bark',
  'stone',
  'moss',
  'foliage',
  'earth',
  'gravel',
  'metal',
  'plaster',
  'fabric',
  'water-normal',
];

const AREA_TEXTURE_KINDS: Record<AreaId, readonly ProceduralSurfaceKind[]> = {
  // Boden-Kind zuerst (Terrain-Finish braucht es), dann Kulisse/Haus.
  'first-meadow': [
    'meadow',
    ...COMMON_TEXTURE_KINDS,
    'granite',
    'sandstone',
    'slate',
    'limestone',
    'shingle',
    'glass',
    'fur',
    'birch-bark',
  ],
  'memory-forest': [
    'leaf-litter',
    ...COMMON_TEXTURE_KINDS,
    'birch-bark',
    'limestone',
    'sandstone',
    'granite',
  ],
  'evening-field': [
    'dry-grass',
    ...COMMON_TEXTURE_KINDS,
    'sandstone',
    'limestone',
    'granite',
    'sand',
  ],
  treehouse: [
    'earth',
    ...COMMON_TEXTURE_KINDS,
    'birch-bark',
    'sandstone',
    'shingle',
  ],
  'star-garden': [
    'slate',
    ...COMMON_TEXTURE_KINDS,
    'granite',
    'limestone',
    'sand',
    'glass',
  ],
  greenhouse: [
    'wet-earth',
    ...COMMON_TEXTURE_KINDS,
    'glass',
    'sand',
    'limestone',
    'sandstone',
  ],
  'secret-grove': [
    'moss',
    ...COMMON_TEXTURE_KINDS,
    'limestone',
    'sand',
    'wet-earth',
  ],
  'sunlit-glade': [
    'meadow',
    ...COMMON_TEXTURE_KINDS,
    'birch-bark',
    'sandstone',
    'dry-grass',
  ],
  'whispering-brook': [
    'brook-bank',
    ...COMMON_TEXTURE_KINDS,
    'sand',
    'wet-earth',
    'slate',
    'granite',
  ],
};

const AREA_BUILDING_KINDS: Record<AreaId, readonly BuildingSurfaceKind[]> = {
  // Haus außen + innen mounten mit der Ersten Wiese (Interior-Gate
  // nur im Low-Tier); alle Haus-Oberflächen deshalb hier.
  'first-meadow': [
    'timber',
    'timber-vertical',
    'siding',
    'board-batten',
    'roof-tile',
    'shingle-wood',
    'brick',
    'stone-flags',
    'floorboards',
    'wallpaper',
    'limewash',
    'carpet',
    'rug-pattern',
    'boucle',
    'twill',
    'velvet',
    'quilt',
    'linen',
    'curtain-sheer',
    'leather',
    'book-cloth',
    'paper',
    'ceramic',
    'terracotta',
    'rope',
  ],
  'memory-forest': ['timber', 'stone-flags', 'terracotta', 'ceramic', 'rope'],
  'evening-field': ['timber', 'linen', 'terracotta', 'ceramic', 'stone-flags'],
  treehouse: [
    'timber',
    'timber-vertical',
    'floorboards',
    'board-batten',
    'shingle-wood',
    'linen',
    'carpet',
    'rug-pattern',
    'rope',
    'terracotta',
  ],
  'star-garden': ['stone-flags', 'ceramic', 'terracotta'],
  greenhouse: ['condensation', 'ceramic', 'terracotta', 'stone-flags', 'timber'],
  'secret-grove': ['stone-flags', 'ceramic', 'rope', 'terracotta'],
  'sunlit-glade': ['timber', 'shingle-wood', 'stone-flags', 'terracotta'],
  'whispering-brook': ['timber', 'stone-flags', 'shingle-wood', 'terracotta'],
};

export function textureKindsForArea(
  areaId: AreaId,
): readonly ProceduralSurfaceKind[] {
  const kinds = AREA_TEXTURE_KINDS[areaId] ?? COMMON_TEXTURE_KINDS;
  // Boden-Kind kann auch in der Common-Liste stehen (earth/moss).
  return [...new Set(kinds)];
}

export function buildingKindsForArea(
  areaId: AreaId,
): readonly BuildingSurfaceKind[] {
  return AREA_BUILDING_KINDS[areaId] ?? [];
}

// ---------------------------------------------------------------------------
// Slice-Scheduler (reine Logik, injizierbare Uhr/Planung für Tests)
// ---------------------------------------------------------------------------

/**
 * Ein Arbeitsschritt: führt einen begrenzten Teil aus und gibt
 * zurück, ob die Aufgabe fertig ist. Schritte dürfen selbst länger
 * als das Slice-Budget dauern (z. B. ein Textur-Kind) — der
 * Scheduler startet dann nur keinen weiteren Schritt im selben
 * Slice. So bleibt die Granularität ehrlich statt Schein-Slicing.
 */
export type SliceStep = () => boolean;

export interface SliceSchedulerOptions {
  /** Zeitbudget je Slice in ms (mindestens ein Schritt läuft immer). */
  budgetMs: number;
  now?: () => number;
  /** Plant den nächsten Slice (z. B. rAF/Idle); Default setTimeout 0. */
  schedule?: (run: () => void) => void;
  onProgress?: (doneSteps: number, totalSteps: number) => void;
}

export interface SliceRun {
  /** Bricht ab: keine weiteren Schritte, Promise löst mit false. */
  cancel: () => void;
  /** true = alle Schritte fertig, false = abgebrochen. */
  done: Promise<boolean>;
  readonly completedSteps: number;
}

/**
 * Führt Schritte in Slices aus und gibt zwischen den Slices die
 * Kontrolle ab (Paint/Frame möglich), statt alles in einem
 * synchronen Block zu erledigen.
 */
export function runSlicedSteps(
  steps: readonly SliceStep[],
  options: SliceSchedulerOptions,
): SliceRun {
  const now = options.now ?? (() => performance.now());
  const schedule =
    options.schedule ?? ((run) => void setTimeout(run, 0));
  let index = 0;
  let cancelled = false;
  let resolveDone: (completed: boolean) => void = () => undefined;
  const done = new Promise<boolean>((resolve) => {
    resolveDone = resolve;
  });

  const runSlice = () => {
    if (cancelled) {
      resolveDone(false);
      return;
    }
    const sliceStart = now();
    while (index < steps.length) {
      const stepDone = steps[index]();
      if (stepDone) index += 1;
      options.onProgress?.(index, steps.length);
      if (cancelled) {
        resolveDone(false);
        return;
      }
      if (index >= steps.length) break;
      // Budget prüfen, bevor der nächste Schritt startet; ein
      // einzelner Schritt darf das Budget überschreiten.
      if (now() - sliceStart >= options.budgetMs) break;
    }
    if (index >= steps.length) {
      resolveDone(true);
      return;
    }
    schedule(runSlice);
  };

  if (steps.length === 0) {
    resolveDone(true);
  } else {
    schedule(runSlice);
  }

  return {
    cancel: () => {
      cancelled = true;
    },
    done,
    get completedSteps() {
      return index;
    },
  };
}

// ---------------------------------------------------------------------------
// Idle-Gate für den Nachbar-Preload (reine Logik)
// ---------------------------------------------------------------------------

export interface IdleGateInput {
  /** requestIdleCallback-Deadline, falls vorhanden. */
  deadline?: { didTimeout: boolean; timeRemaining: () => number } | null;
  /** Framezeit-EMA der letzten Frames in ms (0 = unbekannt). */
  frameEmaMs: number;
  /** Lade-Flow (Veil) aktiv: Preload pausiert, der Wechsel hat Vorrang. */
  flowActive: boolean;
  /** Tab versteckt: keine Arbeit, die niemand sieht. */
  hidden: boolean;
  /** Figur bewegt sich: kein Generierungs-Slice ins Gameplay. */
  characterMoving: boolean;
}

/**
 * Ob ein Idle-Slice jetzt laufen darf. Regeln (Auftrag Pass 4 A):
 * keine erzwungenen Slices ins Gameplay — ein per Timeout
 * erzwungener Idle-Callback ist kein Leerlauf, bei hoher
 * Frame-Last, aktivem Veil, verstecktem Tab oder laufender Figur
 * wird aufgeschoben statt blockiert.
 */
export function shouldRunIdleSlice(input: IdleGateInput): boolean {
  if (input.flowActive || input.hidden || input.characterMoving) {
    return false;
  }
  if (input.deadline) {
    if (input.deadline.didTimeout) return false;
    if (input.deadline.timeRemaining() < 4) return false;
  }
  // Anhaltend langsame Frames (> ~38 fps EMA): Gerät ist schon am
  // Limit, Preload würde Hänger addieren statt sie zu verhindern.
  if (input.frameEmaMs > 26) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Sitzungs-Registry: Besuchsstand, Wechsel-Phasen, Gates
// ---------------------------------------------------------------------------

const visitedThisSession = new Set<AreaId>();

/**
 * Markiert ein Gebiet als in dieser Sitzung betreten; gibt true
 * zurück, wenn es der Erstbesuch der Sitzung war (Caches kalt).
 */
export function markAreaVisitedThisSession(areaId: AreaId): boolean {
  if (visitedThisSession.has(areaId)) return false;
  visitedThisSession.add(areaId);
  return true;
}

export function hasVisitedThisSession(areaId: AreaId): boolean {
  return visitedThisSession.has(areaId);
}

let currentRecord: AreaSwitchRecord | null = null;
let recordStartedAtMs = 0;
let recordAppliedAtMs = 0;

/** Beginnt die Phasen-Messung eines Wechsels (Veil steht/kommt). */
export function beginAreaSwitchRecord(
  areaId: AreaId,
  kind: AreaSwitchRecord['kind'],
  firstVisitEver: boolean | null,
  nowMs: number = performance.now(),
): AreaSwitchRecord {
  const record: AreaSwitchRecord = {
    areaId,
    areaNumber: areaNumber(areaId),
    kind,
    firstVisitSession: !visitedThisSession.has(areaId),
    firstVisitEver,
    veilMs: -1,
    moduleMs: -1,
    textureMs: -1,
    terrainMs: -1,
    mountMs: -1,
    batchMs: 0,
    compileMs: -1,
    revealMs: -1,
    totalMs: -1,
    textureKindsGenerated: [],
    batchCacheHits: 0,
    batchCacheMisses: 0,
    gateTimedOut: false,
    atSec: nowMs / 1000,
  };
  currentRecord = record;
  recordStartedAtMs = nowMs;
  recordAppliedAtMs = 0;
  // Neuer Wechsel: Batch-/Compile-Gates gehören zu diesem Wechsel.
  resetSwitchGates();
  return record;
}

export function currentAreaSwitchRecord(): AreaSwitchRecord | null {
  return currentRecord;
}

/** Store-Wechsel angewendet (Mount beginnt) — Anker für mount/reveal. */
export function markAreaSwitchApplied(nowMs: number = performance.now()): void {
  recordAppliedAtMs = nowMs;
  if (currentRecord) {
    markAreaVisitedThisSession(currentRecord.areaId as AreaId);
  }
}

export function areaSwitchAppliedAtMs(): number {
  return recordAppliedAtMs;
}

/** Enthüllung (Frames-Gate offen): Record abschließen + Historie. */
export function finishAreaSwitchRecord(
  nowMs: number = performance.now(),
): AreaSwitchRecord | null {
  const record = currentRecord;
  if (!record) return null;
  record.totalMs = Math.max(0, nowMs - recordStartedAtMs);
  if (recordAppliedAtMs > 0) {
    record.revealMs = Math.max(0, nowMs - recordAppliedAtMs);
  }
  perfStats.lastAreaSwitch = record;
  perfStats.areaSwitchHistory.push(record);
  currentRecord = null;
  return record;
}

/** Wechsel abgebrochen/fehlgeschlagen: Record verwerfen. */
export function discardAreaSwitchRecord(): void {
  currentRecord = null;
  recordAppliedAtMs = 0;
}

// --- Batch-/Compile-Gates ---------------------------------------------------
// Die Enthüllung wartet auf echte Bereitschaft statt nur auf eine
// Frame-Zahl: StaticBatch-Backen fertig UND Shader-Warmup fertig.
// Beide Signale kommen aus dem Canvas (Commit + Slices bzw.
// compileAsync); der Loading-Controller awaitet sie mit
// Sicherheits-Timeout, damit der Veil nie hängen bleibt.

let sceneCommitted = false;
let framesSinceCommit = 0;
let pendingBatchWork = 0;
let batchWaiters: Array<() => void> = [];
let compilePromise: Promise<void> | null = null;
let compileDone = false;
let compileWaiters: Array<() => void> = [];

/**
 * Frames nach dem Commit, bevor „Batch idle" gelten darf:
 * StaggeredMount-Layer mounten nach 2 bzw. 4 Frames und registrieren
 * ihre Batches erst dann — ohne diese Karenz würde das Gate öffnen,
 * bevor die Sekundär-Layer überhaupt angefangen haben.
 */
export const BATCH_GATE_MIN_FRAMES = 5;

function resetSwitchGates(): void {
  sceneCommitted = false;
  framesSinceCommit = 0;
  compilePromise = null;
  compileDone = false;
  // pendingBatchWork bleibt: Laufende Batches der alten Welt zählen
  // weiter, bis sie fertig/abgebrochen sind (ehrliches Gate).
}

function checkCompileGate(): void {
  // Erst nach dem Commit kann der Warmup überhaupt registriert
  // sein; vorher zu lösen wäre eine erfundene Bereitschaft.
  if (sceneCommitted && compileDone) {
    const waiters = compileWaiters;
    compileWaiters = [];
    for (const resolve of waiters) resolve();
  }
}

function checkBatchGate(): void {
  if (
    sceneCommitted &&
    framesSinceCommit >= BATCH_GATE_MIN_FRAMES &&
    pendingBatchWork <= 0
  ) {
    const waiters = batchWaiters;
    batchWaiters = [];
    for (const resolve of waiters) resolve();
  }
}

/** Canvas hat die neue Szene committet (AreaSwitchWarmup-Effekt). */
export function noteSceneCommitted(): void {
  sceneCommitted = true;
  framesSinceCommit = 0;
  checkBatchGate();
  checkCompileGate();
}

/** Ein gerenderter Frame nach dem Commit (Warmup-useFrame). */
export function noteSwitchFrame(): void {
  if (!sceneCommitted) return;
  framesSinceCommit += 1;
  checkBatchGate();
}

/** StaticBatch-Backen gestartet (StaticBatch-Komponente). */
export function batchWorkStarted(): void {
  pendingBatchWork += 1;
}

/** StaticBatch-Backen fertig oder abgebrochen. */
export function batchWorkFinished(bakeMs: number): void {
  pendingBatchWork = Math.max(0, pendingBatchWork - 1);
  if (currentRecord && Number.isFinite(bakeMs) && bakeMs > 0) {
    currentRecord.batchMs += bakeMs;
  }
  checkBatchGate();
}

export function pendingBatchWorkCount(): number {
  return pendingBatchWork;
}

/** Löst, wenn Commit + Karenz-Frames + keine offenen Batches. */
export function whenBatchWorkIdle(): Promise<void> {
  return new Promise((resolve) => {
    batchWaiters.push(resolve);
    checkBatchGate();
  });
}

/** compileAsync-Warmup des aktuellen Wechsels registrieren. */
export function registerCompilePromise(promise: Promise<void>): void {
  compilePromise = promise;
  compileDone = false;
  void promise.then(() => {
    // Nur der zuletzt registrierte Warmup zählt (Zweit-Compile nach
    // den Stagger-Layern ersetzt den ersten).
    if (compilePromise === promise) {
      compileDone = true;
      checkCompileGate();
    }
  });
}

/**
 * Löst, wenn die Szene committet ist und der zuletzt registrierte
 * Warmup fertig ist. Der Warmup registriert auch ohne compileAsync
 * ein sofort lösendes Promise — dann gibt es nichts zu warten und
 * der erste Frame kompiliert wie bisher; das Gate erfindet keine
 * Bereitschaft.
 */
export function whenCompileReady(): Promise<void> {
  return new Promise((resolve) => {
    compileWaiters.push(resolve);
    checkCompileGate();
  });
}

/** Nur für Tests: Registry auf Sitzungsanfang zurücksetzen. */
export function resetAreaSwitchRegistryForTests(): void {
  visitedThisSession.clear();
  currentRecord = null;
  recordStartedAtMs = 0;
  recordAppliedAtMs = 0;
  sceneCommitted = false;
  framesSinceCommit = 0;
  pendingBatchWork = 0;
  batchWaiters = [];
  compilePromise = null;
  compileDone = false;
  compileWaiters = [];
}
