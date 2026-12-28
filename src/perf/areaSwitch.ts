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

export type PreloadStepKind = 'module' | 'terrain' | 'shader' | 'texture';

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
  /**
   * Art des nächsten Schritts (Perf-Pass 5, Paket B). Die alte
   * Einheits-Schwelle (EMA > 26 ms = nie) machte den Preload auf
   * dem Messgerät strukturell wirkungslos: 26,5 FPS sind 37,7 ms
   * Framezeit, das Gate öffnete nie (Slices 0/0 im Export).
   * Jetzt gilt je Schrittart, was sie wirklich kostet:
   * - module/shader: asynchroner Submit, Sync-Anteil klein —
   *   auch bei Bewegung und langsamen Frames erlaubt.
   * - terrain: vertex-gesliceter CPU-Schritt mit festem Budget.
   * - texture: monolithische Generierung (0,5–5 s) — nur bei
   *   stehender Figur und nicht überlasteten Frames, sonst wäre
   *   der Preload selbst der Hänger, den er verhindern soll.
   */
  stepKind?: PreloadStepKind;
  /** Wie lange die Figur schon steht (ms), für Textur-Schritte. */
  characterStillMs?: number;
  /**
   * Hintergrund-Compile der aktuellen Welt läuft (nach Enthüllung):
   * Er hat Vorrang vor dem Nachbar-Preload (aktuelle Welt zuerst).
   */
  backgroundCompileActive?: boolean;
}

/** EMA-Schwellen je Schrittart (ms Framezeit). */
export const IDLE_EMA_LIMIT_MS: Record<PreloadStepKind, number> = {
  module: 60,
  shader: 60,
  terrain: 50,
  texture: 45,
};

/** Mindest-Standzeit der Figur, bevor ein Textur-Kind generiert wird. */
export const PRELOAD_TEXTURE_STILL_MS = 1500;

export type IdleDeferReason =
  | 'flow'
  | 'hidden'
  | 'background-compile'
  | 'moving'
  | 'still-too-short'
  | 'frame-ema'
  | 'deadline';

/** Warum ein Idle-Slice aufgeschoben wird (null = darf laufen). */
export function idleDeferReason(input: IdleGateInput): IdleDeferReason | null {
  const kind = input.stepKind ?? 'terrain';
  if (input.flowActive) return 'flow';
  if (input.hidden) return 'hidden';
  if (input.backgroundCompileActive) return 'background-compile';
  if (kind === 'texture') {
    if (input.characterMoving) return 'moving';
    if ((input.characterStillMs ?? 0) < PRELOAD_TEXTURE_STILL_MS) {
      return 'still-too-short';
    }
  }
  if (input.deadline && (kind === 'texture' || kind === 'terrain')) {
    // Ein per Timeout erzwungener Idle-Callback ist kein Leerlauf;
    // für asynchrone Submits (module/shader) ist er dagegen egal.
    if (input.deadline.didTimeout) return 'deadline';
    if (input.deadline.timeRemaining() < 4) return 'deadline';
  }
  if (input.frameEmaMs > IDLE_EMA_LIMIT_MS[kind]) return 'frame-ema';
  return null;
}

/** Ob ein Idle-Slice jetzt laufen darf (siehe idleDeferReason). */
export function shouldRunIdleSlice(input: IdleGateInput): boolean {
  return idleDeferReason(input) === null;
}

// ---------------------------------------------------------------------------
// Sitzungs-Registry: Besuchsstand, Wechsel-Phasen, Gates
// ---------------------------------------------------------------------------

/**
 * Phasen-Detail eines Wechsels (Perf-Pass 5, Paket B): Zeitstempel
 * aller Wechsel-Meilensteine plus Compile-/Batch-Aufschlüsselung.
 * Liegt bewusst hier statt in perfMode.ts (Paket A besitzt die
 * Record-Form); das Overlay liest Record + Detail zusammen.
 * Hintergrund: Im Star-Garden-Export (63,1 s gesamt) summierten
 * sich die alten Phasen auf ~50,8 s — 12,3 s waren nirgends
 * zugeordnet (Batch-Wandzeit statt CPU-Summe, Frames-Gate,
 * Stagger-Mounts während Compile-Stalls). Mit Zeitstempeln
 * partitionieren die Segmente die Gesamtzeit lückenlos, der Rest
 * wird explizit ausgewiesen statt versteckt.
 */
export interface SwitchPhaseDetail {
  areaId: string;
  kind: AreaSwitchRecord['kind'];
  /** performance.now()-Zeitstempel, 0 = Meilenstein nicht erreicht. */
  beginAtMs: number;
  veilDoneAtMs: number;
  moduleDoneAtMs: number;
  prepareDoneAtMs: number;
  appliedAtMs: number;
  commitAtMs: number;
  staggerDoneAtMs: number;
  batchIdleAtMs: number;
  compileGateAtMs: number;
  revealAtMs: number;
  /** Erster Batch-Start / letztes Batch-Ende dieses Wechsels. */
  batchFirstStartAtMs: number;
  batchLastFinishAtMs: number;
  /** Synchrone Plan-Traverse aller Batches summiert (staticBatch.ts). */
  batchPlanMs: number;
  /** Compile: Sammeln der Varianten (Traverse+Signaturen), summiert. */
  compileCollectMs: number;
  /** Compile: synchroner Anteil der compileAsync-Aufrufe, summiert. */
  compileSyncMs: number;
  /** Compile: Wartezeit auf Programm-Fertigstellung (Gate-Tranche). */
  compileWaitMs: number;
  /** Neue Programmvarianten dieses Wechsels (Gate + Hintergrund). */
  compileVariantsNew: number;
  compileVariantsCritical: number;
  compileVariantsDeferred: number;
  compileProgramsBefore: number;
  compileProgramsAfter: number;
  /** true, wenn das Compile-Gate per Budget statt Fertigstellung öffnete. */
  compileGateBudgetExceeded: boolean;
  /** Gates, die per Sicherheits-Timeout öffneten ('batch'/'compile'). */
  gateTimeouts: string[];
}

export type SwitchPhaseName =
  | 'veilDone'
  | 'moduleDone'
  | 'prepareDone'
  | 'applied'
  | 'commit'
  | 'staggerDone'
  | 'batchIdle'
  | 'compileGate'
  | 'reveal';

const PHASE_FIELD: Record<SwitchPhaseName, keyof SwitchPhaseDetail> = {
  veilDone: 'veilDoneAtMs',
  moduleDone: 'moduleDoneAtMs',
  prepareDone: 'prepareDoneAtMs',
  applied: 'appliedAtMs',
  commit: 'commitAtMs',
  staggerDone: 'staggerDoneAtMs',
  batchIdle: 'batchIdleAtMs',
  compileGate: 'compileGateAtMs',
  reveal: 'revealAtMs',
};

let currentDetail: SwitchPhaseDetail | null = null;
let lastDetail: SwitchPhaseDetail | null = null;
const detailHistory: SwitchPhaseDetail[] = [];

function newPhaseDetail(
  areaId: AreaId,
  kind: AreaSwitchRecord['kind'],
  nowMs: number,
): SwitchPhaseDetail {
  return {
    areaId,
    kind,
    beginAtMs: nowMs,
    veilDoneAtMs: 0,
    moduleDoneAtMs: 0,
    prepareDoneAtMs: 0,
    appliedAtMs: 0,
    commitAtMs: 0,
    staggerDoneAtMs: 0,
    batchIdleAtMs: 0,
    compileGateAtMs: 0,
    revealAtMs: 0,
    batchFirstStartAtMs: 0,
    batchLastFinishAtMs: 0,
    batchPlanMs: 0,
    compileCollectMs: 0,
    compileSyncMs: 0,
    compileWaitMs: 0,
    compileVariantsNew: 0,
    compileVariantsCritical: 0,
    compileVariantsDeferred: 0,
    compileProgramsBefore: -1,
    compileProgramsAfter: -1,
    compileGateBudgetExceeded: false,
    gateTimeouts: [],
  };
}

/** Meilenstein-Zeitstempel des laufenden Wechsels setzen (erster gewinnt). */
export function noteSwitchPhase(
  phase: SwitchPhaseName,
  nowMs: number = performance.now(),
): void {
  if (!currentDetail) return;
  const field = PHASE_FIELD[phase] as
    | 'veilDoneAtMs'
    | 'moduleDoneAtMs'
    | 'prepareDoneAtMs'
    | 'appliedAtMs'
    | 'commitAtMs'
    | 'staggerDoneAtMs'
    | 'batchIdleAtMs'
    | 'compileGateAtMs'
    | 'revealAtMs';
  if (currentDetail[field] === 0) currentDetail[field] = nowMs;
}

export function currentSwitchPhaseDetail(): SwitchPhaseDetail | null {
  return currentDetail;
}

export function lastSwitchPhaseDetail(): SwitchPhaseDetail | null {
  return lastDetail;
}

export function switchPhaseDetailHistory(): readonly SwitchPhaseDetail[] {
  return detailHistory;
}

/** Compile-Aufschlüsselung des laufenden Wechsels ergänzen. */
export function noteCompileDetail(
  patch: Partial<
    Pick<
      SwitchPhaseDetail,
      | 'compileCollectMs'
      | 'compileSyncMs'
      | 'compileWaitMs'
      | 'compileVariantsNew'
      | 'compileVariantsCritical'
      | 'compileVariantsDeferred'
      | 'compileProgramsBefore'
      | 'compileProgramsAfter'
      | 'compileGateBudgetExceeded'
    >
  >,
  mode: 'add' | 'set' = 'add',
): void {
  if (!currentDetail) return;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const field = key as keyof SwitchPhaseDetail;
    if (typeof value === 'number' && mode === 'add' && field !== 'compileProgramsBefore' && field !== 'compileProgramsAfter') {
      (currentDetail[field] as number) += value;
    } else {
      (currentDetail[field] as typeof value) = value;
    }
  }
}

/** Synchrone Batch-Plan-Zeit (Traverse/Signaturen) zum Wechsel addieren. */
export function noteBatchPlanMs(ms: number): void {
  if (currentDetail && Number.isFinite(ms) && ms > 0) {
    currentDetail.batchPlanMs += ms;
  }
}

/** Gate-Timeout ehrlich vermerken (statt Bereitschaft zu erfinden). */
export function noteGateTimeout(gate: string): void {
  if (currentDetail && !currentDetail.gateTimeouts.includes(gate)) {
    currentDetail.gateTimeouts.push(gate);
  }
}

export interface SwitchSegments {
  veilMs: number;
  moduleMs: number;
  prepareMs: number;
  /** Prepare-Ende bis Szenen-Commit (Apply + Render + Commit). */
  applyToCommitMs: number;
  commitToRevealMs: number;
  /** Gesamt minus bekannte Segmente; ~0 bei vollständigen Stempeln. */
  restMs: number;
}

/**
 * Sequentielle Segmente aus den Zeitstempeln: Sie partitionieren
 * [Beginn, Enthüllung] lückenlos, solange alle Stempel gesetzt
 * sind; fehlende Stempel (z. B. Teleport ohne Veil/Modul-Phase)
 * machen ihr Segment -1 und der Rest enthält es explizit.
 * Parallele Arbeit (Batch/Compile hinter dem Veil) ist bewusst
 * kein Segment, sondern steht als eigene Felder im Detail.
 */
export function computeSwitchSegments(
  detail: SwitchPhaseDetail,
  totalMs: number,
): SwitchSegments {
  const seg = (from: number, to: number, fromValid = true): number =>
    fromValid && to > 0 && to >= from ? to - from : -1;
  const veilMs = seg(detail.beginAtMs, detail.veilDoneAtMs);
  const moduleMs = seg(
    detail.veilDoneAtMs,
    detail.moduleDoneAtMs,
    detail.veilDoneAtMs > 0,
  );
  const prepareMs = seg(
    detail.moduleDoneAtMs > 0 ? detail.moduleDoneAtMs : detail.beginAtMs,
    detail.prepareDoneAtMs,
  );
  const applyToCommitMs = seg(
    detail.prepareDoneAtMs,
    detail.commitAtMs,
    detail.prepareDoneAtMs > 0,
  );
  const commitToRevealMs = seg(
    detail.commitAtMs,
    detail.revealAtMs,
    detail.commitAtMs > 0,
  );
  const known = [veilMs, moduleMs, prepareMs, applyToCommitMs, commitToRevealMs]
    .filter((value) => value >= 0)
    .reduce((sum, value) => sum + value, 0);
  return {
    veilMs,
    moduleMs,
    prepareMs,
    applyToCommitMs,
    commitToRevealMs,
    restMs: Math.max(0, totalMs - known),
  };
}

// --- Preload-/Batch-Cache-Detail (Sitzung, Overlay) -------------------------

export interface PreloadDetail {
  deferReasons: Partial<Record<IdleDeferReason, number>>;
  lastDeferReason: string;
  stepsDone: number;
  stepsTotal: number;
  currentStep: string;
  /** Letzter ausgeführter Slice, s seit Seitenstart (-1 = keiner). */
  lastSliceAtSec: number;
}

const preloadDetail: PreloadDetail = {
  deferReasons: {},
  lastDeferReason: '',
  stepsDone: 0,
  stepsTotal: 0,
  currentStep: '',
  lastSliceAtSec: -1,
};

export function notePreloadDefer(reason: IdleDeferReason): void {
  preloadDetail.deferReasons[reason] =
    (preloadDetail.deferReasons[reason] ?? 0) + 1;
  preloadDetail.lastDeferReason = reason;
}

export function setPreloadProgress(
  stepsDone: number,
  stepsTotal: number,
  currentStep: string,
): void {
  preloadDetail.stepsDone = stepsDone;
  preloadDetail.stepsTotal = stepsTotal;
  preloadDetail.currentStep = currentStep;
}

export function notePreloadSliceRun(nowMs: number = performance.now()): void {
  preloadDetail.lastSliceAtSec = nowMs / 1000;
  preloadDetail.lastDeferReason = '';
}

export function preloadDetailSnapshot(): PreloadDetail {
  return { ...preloadDetail, deferReasons: { ...preloadDetail.deferReasons } };
}

export type BatchCacheEventKind =
  | 'hit'
  | 'miss-no-entry'
  | 'miss-in-use'
  | 'miss-invalid'
  | 'store-skipped-empty'
  | 'store-key-exists'
  | 'store-path-failed';

const batchCacheEvents: Record<BatchCacheEventKind, number> = {
  hit: 0,
  'miss-no-entry': 0,
  'miss-in-use': 0,
  'miss-invalid': 0,
  'store-skipped-empty': 0,
  'store-key-exists': 0,
  'store-path-failed': 0,
};

/**
 * Batch-Cache-Ereignisse mit Grund (Perf-Pass 5, Paket B): Der
 * Export zeigte 0 Hits/15 Misses ohne Grund — beim Erstbesuch
 * sind Misses korrekt (kein Eintrag), erst miss-in-use/invalid
 * wären echte Fehler. Ohne Gründe war das nicht unterscheidbar.
 */
export function noteBatchCacheEvent(kind: BatchCacheEventKind): void {
  batchCacheEvents[kind] += 1;
}

export function batchCacheEventsSnapshot(): Record<BatchCacheEventKind, number> {
  return { ...batchCacheEvents };
}

/** Hintergrund-Compile der aktuellen Welt (Preload-Priorität). */
let backgroundCompileActive = false;

export function setBackgroundCompileActive(active: boolean): void {
  backgroundCompileActive = active;
}

export function isBackgroundCompileActive(): boolean {
  return backgroundCompileActive;
}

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
  currentDetail = newPhaseDetail(areaId, kind, nowMs);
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
  noteSwitchPhase('applied', nowMs);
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
  if (currentDetail) {
    noteSwitchPhase('reveal', nowMs);
    lastDetail = currentDetail;
    detailHistory.push(currentDetail);
    currentDetail = null;
  }
  currentRecord = null;
  return record;
}

/** Wechsel abgebrochen/fehlgeschlagen: Record verwerfen. */
export function discardAreaSwitchRecord(): void {
  currentRecord = null;
  currentDetail = null;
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
/**
 * Noch nicht gemountete StaggeredMount-Layer (Perf-Pass 5, Paket B).
 * Vorher ersetzte eine Frame-Karenz (5) dieses Wissen — ein Rennen:
 * Mountete ein Layer erst nach Frame 5 (Compile-Stalls dehnen
 * Frames auf Sekunden, der Fallback-Timer mountet dann zeitbasiert),
 * konnte das Batch-Gate öffnen, bevor der Layer seine Batches
 * registriert hatte; das Backen lief dann im Gameplay weiter.
 * Jetzt zählt die Registry echte ausstehende Layer.
 */
let pendingStaggerMounts = 0;
let pendingBatchWork = 0;
let batchWaiters: Array<() => void> = [];
let compilePromise: Promise<void> | null = null;
let compileDone = false;
let compileWaiters: Array<() => void> = [];

/**
 * Frames nach dem Commit, bevor „Batch idle" gelten darf. Die
 * eigentliche Absicherung ist die Stagger-Registry (ausstehende
 * Layer), diese Karenz fängt nur noch Layout-Effekte des
 * Commit-Frames selbst ab.
 */
export const BATCH_GATE_MIN_FRAMES = 2;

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
    noteSwitchPhase('compileGate');
    const waiters = compileWaiters;
    compileWaiters = [];
    for (const resolve of waiters) resolve();
  }
}

function checkBatchGate(): void {
  if (
    sceneCommitted &&
    framesSinceCommit >= BATCH_GATE_MIN_FRAMES &&
    pendingStaggerMounts <= 0 &&
    pendingBatchWork <= 0
  ) {
    noteSwitchPhase('batchIdle');
    const waiters = batchWaiters;
    batchWaiters = [];
    for (const resolve of waiters) resolve();
  }
}

/** Canvas hat die neue Szene committet (AreaSwitchWarmup-Effekt). */
export function noteSceneCommitted(): void {
  sceneCommitted = true;
  framesSinceCommit = 0;
  noteSwitchPhase('commit');
  if (pendingStaggerMounts <= 0) noteSwitchPhase('staggerDone');
  checkBatchGate();
  checkCompileGate();
}

/** Ein gerenderter Frame nach dem Commit (Warmup-useFrame). */
export function noteSwitchFrame(): void {
  if (!sceneCommitted) return;
  framesSinceCommit += 1;
  checkBatchGate();
}

/** StaggeredMount-Layer wartet noch auf seinen Mount-Frame. */
export function staggerMountStarted(): void {
  pendingStaggerMounts += 1;
}

/**
 * StaggeredMount-Layer ist gemountet (oder unmountet vor dem
 * Mount): Kinder-Layout-Effekte laufen vor dem Eltern-Effekt,
 * ihre Batches sind zu diesem Zeitpunkt bereits registriert.
 */
export function staggerMountFinished(): void {
  pendingStaggerMounts = Math.max(0, pendingStaggerMounts - 1);
  if (pendingStaggerMounts <= 0 && sceneCommitted) {
    noteSwitchPhase('staggerDone');
  }
  checkBatchGate();
}

export function pendingStaggerMountCount(): number {
  return pendingStaggerMounts;
}

/** StaticBatch-Backen gestartet (StaticBatch-Komponente). */
export function batchWorkStarted(): void {
  pendingBatchWork += 1;
  if (currentDetail && currentDetail.batchFirstStartAtMs === 0) {
    currentDetail.batchFirstStartAtMs = performance.now();
  }
}

/** StaticBatch-Backen fertig oder abgebrochen. */
export function batchWorkFinished(bakeMs: number): void {
  pendingBatchWork = Math.max(0, pendingBatchWork - 1);
  if (currentDetail) {
    currentDetail.batchLastFinishAtMs = performance.now();
  }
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
  pendingStaggerMounts = 0;
  pendingBatchWork = 0;
  currentDetail = null;
  lastDetail = null;
  detailHistory.length = 0;
  backgroundCompileActive = false;
  preloadDetail.deferReasons = {};
  preloadDetail.lastDeferReason = '';
  preloadDetail.stepsDone = 0;
  preloadDetail.stepsTotal = 0;
  preloadDetail.currentStep = '';
  preloadDetail.lastSliceAtSec = -1;
  for (const key of Object.keys(batchCacheEvents) as BatchCacheEventKind[]) {
    batchCacheEvents[key] = 0;
  }
  batchWaiters = [];
  compilePromise = null;
  compileDone = false;
  compileWaiters = [];
}
