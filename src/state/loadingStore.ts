import { create } from 'zustand';

/**
 * Ladezustand für Erststart, Weltwechsel und Teleport.
 *
 * Ehrlichkeitsregel: Der Prozentwert ist ausschließlich der Anteil
 * tatsächlich abgeschlossener Meilensteine (abgeschlossen / gesamt).
 * Es gibt keine zeitbasierte Interpolation und keine erfundenen
 * Zwischenwerte: Solange ein Schritt läuft (z. B. Chunk-Download oder
 * Shader-Warmup im ersten Frame), bleibt der Balken stehen und die
 * Phasenbeschriftung sagt, was gerade passiert. Nicht messbare Phasen
 * (Szenenaufbau, erste Frames) sind als eigene Meilensteine benannt
 * statt mit Scheinprozenten gefüllt zu werden.
 *
 * Dieser Store ist bewusst vom Spielstand (useGameStore) getrennt:
 * Er wird nicht persistiert und verändert keine Save-/Mechanikdaten.
 */

export type LoadingFlowKind = 'initial' | 'area' | 'teleport';

export interface LoadingMilestone {
  id: string;
  label: string;
  status: 'pending' | 'done';
}

export interface LoadingFlow {
  kind: LoadingFlowKind;
  /** Zielgebiet (Weltwechsel/Teleport), beim Erststart null. */
  targetLabel: string | null;
  milestones: LoadingMilestone[];
  /**
   * Detail der laufenden Phase (z. B. „Textur leaf-litter (3/7)"),
   * nur echte Zwischenschritte der Prepare-Phase, keine Prozent-
   * Interpolation. Null = kein Detail.
   */
  phaseDetail: string | null;
  /** Verständliche Fehlermeldung, solange ein Ladefehler anliegt. */
  error: string | null;
  startedAt: number;
}

interface MilestoneDefinition {
  id: string;
  label: string;
}

/**
 * Erststart-Meilensteine in der Reihenfolge, in der sie typischerweise
 * abschließen. Jeder Eintrag entspricht einem echten, beobachtbaren
 * Zustand:
 * - shell: Ladebildschirm ist gemountet und gepaintet (rAF).
 * - save: IndexedDB-Hydration abgeschlossen (storageReady +
 *   personalContentReady aus dem Spielstand).
 * - canvas-chunk: GardenCanvas-Chunk (Three/R3F/Szene) geladen.
 * - world-module: Kulissenmodul der Startwelt bereit (bei der Ersten
 *   Wiese Teil des Canvas-Chunks, sonst ExpandedAreasScenery-Chunk).
 * - prepare: Texturen/Terrain der Startwelt sind gesliced erzeugt
 *   (areaPrepare.ts), bevor die Szene mountet — sonst bezahlte der
 *   Mount-Commit die Generierung synchron (Erststart-Hänger).
 * - scene-mounted: WebGL-Canvas existiert im DOM.
 * - batch: StaticBatch-Backen der Szene ist fertig (Registry-Gate).
 * - compile: Shader-Warmup (compileAsync) ist fertig.
 * - first-frames: Mehrere Animationsframes sind nach dem Aufbau
 *   durchgelaufen, die Szene ist also darstellbar (blockierende
 *   Shader-Kompilierung würde die Frames sichtbar verzögern).
 */
export const INITIAL_MILESTONES: readonly MilestoneDefinition[] = [
  { id: 'shell', label: 'Gartenpforte öffnet sich' },
  { id: 'save', label: 'Spielstand wird gelesen' },
  { id: 'canvas-chunk', label: 'Gartenwelt wird geladen' },
  { id: 'world-module', label: 'Weltmodul wird vorbereitet' },
  { id: 'prepare', label: 'Texturen und Boden werden vorbereitet' },
  { id: 'scene-mounted', label: 'Szene wird aufgebaut' },
  { id: 'batch', label: 'Kulisse wird verfeinert' },
  { id: 'compile', label: 'Licht und Schatten werden vorbereitet' },
  { id: 'first-frames', label: 'Erstes Bild wird gezeichnet' },
];

/**
 * Weltwechsel-/Teleport-Meilensteine:
 * - veil: Übergangsansicht ist gepaintet, bevor die Welt wechselt
 *   (die vorherige Welt bleibt bis dahin sichtbar bzw. verdeckt).
 * - world-module: Kulissenmodul des Zielgebiets ist geladen, damit
 *   die Suspense-Grenze in GardenCanvas nie eine leere Kulisse zeigt.
 * - prepare: Fehlende Texturen/Terrain des Zielgebiets sind
 *   gesliced erzeugt, bevor die Welt wechselt (areaPrepare.ts) —
 *   der Mount bezahlt dann keine synchrone Generierung mehr.
 * - scene-applied: currentArea ist auf das Zielgebiet gewechselt,
 *   der Szenenaufbau läuft/ist committet.
 * - batch: StaticBatch-Backen fertig (oder Cache-Hit).
 * - compile: Shader-Warmup (compileAsync) fertig.
 * - frames: Frames der neuen Welt laufen, erst dann wird die
 *   Ansicht freigegeben.
 */
export const AREA_MILESTONES: readonly MilestoneDefinition[] = [
  { id: 'veil', label: 'Übergang wird vorbereitet' },
  { id: 'world-module', label: 'Weltmodul wird vorbereitet' },
  { id: 'prepare', label: 'Texturen und Boden werden vorbereitet' },
  { id: 'scene-applied', label: 'Neue Welt wird aufgebaut' },
  { id: 'batch', label: 'Kulisse wird verfeinert' },
  { id: 'compile', label: 'Licht und Schatten werden vorbereitet' },
  { id: 'frames', label: 'Erstes Bild der neuen Welt' },
];

export function createLoadingFlow(
  kind: LoadingFlowKind,
  targetLabel: string | null,
  now: number = Date.now(),
): LoadingFlow {
  const definitions =
    kind === 'initial' ? INITIAL_MILESTONES : AREA_MILESTONES;
  return {
    kind,
    targetLabel,
    milestones: definitions.map((definition) => ({
      ...definition,
      status: 'pending' as const,
    })),
    phaseDetail: null,
    error: null,
    startedAt: now,
  };
}

/**
 * Markiert einen Meilenstein als abgeschlossen. Idempotent: Unbekannte
 * oder bereits abgeschlossene IDs geben dieselbe Flow-Referenz zurück,
 * damit Abonnenten nicht unnötig rendern und der Prozentwert nie durch
 * Doppelereignisse springt.
 */
export function completeMilestone(
  flow: LoadingFlow | null,
  milestoneId: string,
): LoadingFlow | null {
  if (!flow) return flow;
  const target = flow.milestones.find(
    (milestone) => milestone.id === milestoneId,
  );
  if (!target || target.status === 'done') return flow;
  return {
    ...flow,
    // Phasen-Detail gehört zur laufenden Phase; mit ihrem Abschluss
    // ist es erledigt statt als Altlast stehen zu bleiben.
    phaseDetail: null,
    milestones: flow.milestones.map((milestone) =>
      milestone.id === milestoneId
        ? { ...milestone, status: 'done' as const }
        : milestone,
    ),
  };
}

/** Detail der laufenden Phase setzen (echte Zwischenschritte). */
export function setPhaseDetail(
  flow: LoadingFlow | null,
  detail: string | null,
): LoadingFlow | null {
  if (!flow || flow.phaseDetail === detail) return flow;
  return { ...flow, phaseDetail: detail };
}

/** Setzt benannte Meilensteine zurück (z. B. Canvas-Remount nach Fehler). */
export function resetMilestones(
  flow: LoadingFlow | null,
  milestoneIds: readonly string[],
): LoadingFlow | null {
  if (!flow) return flow;
  const ids = new Set(milestoneIds);
  if (
    !flow.milestones.some(
      (milestone) => ids.has(milestone.id) && milestone.status === 'done',
    )
  ) {
    return flow;
  }
  return {
    ...flow,
    error: null,
    milestones: flow.milestones.map((milestone) =>
      ids.has(milestone.id)
        ? { ...milestone, status: 'pending' as const }
        : milestone,
    ),
  };
}

export function failLoadingFlow(
  flow: LoadingFlow | null,
  message: string,
): LoadingFlow | null {
  if (!flow || flow.error === message) return flow;
  return { ...flow, error: message };
}

/** Fehler zurücknehmen; abgeschlossene Meilensteine bleiben bestehen. */
export function retryLoadingFlow(
  flow: LoadingFlow | null,
): LoadingFlow | null {
  if (!flow || flow.error === null) return flow;
  return { ...flow, error: null };
}

export function completedMilestoneCount(flow: LoadingFlow | null): number {
  if (!flow) return 0;
  return flow.milestones.filter((milestone) => milestone.status === 'done')
    .length;
}

/**
 * Prozent = abgeschlossene Meilensteine / alle Meilensteine.
 * Ändert sich nur, wenn ein Meilenstein tatsächlich abschließt.
 */
export function loadingPercent(flow: LoadingFlow | null): number {
  if (!flow || flow.milestones.length === 0) return 100;
  return Math.round(
    (completedMilestoneCount(flow) / flow.milestones.length) * 100,
  );
}

/** Erster noch offener Meilenstein = aktuell laufende Phase. */
export function currentMilestone(
  flow: LoadingFlow | null,
): LoadingMilestone | null {
  if (!flow) return null;
  return (
    flow.milestones.find((milestone) => milestone.status === 'pending') ??
    null
  );
}

export function isLoadingComplete(flow: LoadingFlow | null): boolean {
  return (
    flow !== null &&
    flow.error === null &&
    flow.milestones.every((milestone) => milestone.status === 'done')
  );
}

/**
 * Lädt das Kulissenmodul der erweiterten Gebiete (derselbe Chunk, den
 * GardenCanvas per React.lazy/Suspense nutzt). Wird vor einem
 * Weltwechsel awaitet, damit die neue Welt vollständig darstellbar
 * ist, bevor sie sichtbar wird. Das Promise wird gecacht; nach einem
 * Ladefehler wird der Cache geleert, damit ein Retry es erneut
 * versuchen kann (der Browser kann einen fehlgeschlagenen Modul-Fetch
 * trotzdem cachen – dafür bietet die Fehleransicht zusätzlich einen
 * Seiten-Reload an).
 */
let expandedAreasModulePromise: Promise<unknown> | null = null;

export function loadExpandedAreasModule(): Promise<unknown> {
  if (!expandedAreasModulePromise) {
    expandedAreasModulePromise = import(
      '../world/areas/ExpandedAreasScenery'
    ).catch((error: unknown) => {
      expandedAreasModulePromise = null;
      throw error;
    });
  }
  return expandedAreasModulePromise;
}

interface LoadingStoreState {
  flow: LoadingFlow | null;
  /** Ob für den aktuellen Fehler ein Retry-Handler registriert ist. */
  canRetry: boolean;
  beginFlow: (kind: LoadingFlowKind, targetLabel: string | null) => void;
  complete: (milestoneId: string) => void;
  setPhaseDetail: (detail: string | null) => void;
  fail: (message: string, retry?: () => void) => void;
  retry: () => void;
  resetMilestones: (milestoneIds: readonly string[]) => void;
  clearFlow: () => void;
}

/**
 * Retry-Handler lebt außerhalb des State (Funktionen gehören nicht in
 * den serialisierbaren Zustand) und wird bei clearFlow verworfen.
 */
let retryHandler: (() => void) | null = null;

/**
 * Startzustand ist der Erststart-Flow, damit der allererste React-Paint
 * bereits den Ladebildschirm zeigt (kein leerer/weißer Frame zwischen
 * HTML-Splash und App).
 */
export const useLoadingStore = create<LoadingStoreState>()((set, get) => ({
  flow: createLoadingFlow('initial', null),
  canRetry: false,
  beginFlow: (kind, targetLabel) => {
    retryHandler = null;
    set({ flow: createLoadingFlow(kind, targetLabel), canRetry: false });
  },
  complete: (milestoneId) => {
    const flow = completeMilestone(get().flow, milestoneId);
    if (flow !== get().flow) {
      set({ flow });
    }
  },
  setPhaseDetail: (detail) => {
    const flow = setPhaseDetail(get().flow, detail);
    if (flow !== get().flow) {
      set({ flow });
    }
  },
  fail: (message, retry) => {
    retryHandler = retry ?? null;
    set({ flow: failLoadingFlow(get().flow, message), canRetry: !!retry });
  },
  retry: () => {
    const handler = retryHandler;
    retryHandler = null;
    set({ flow: retryLoadingFlow(get().flow), canRetry: false });
    handler?.();
  },
  resetMilestones: (milestoneIds) => {
    retryHandler = null;
    set({
      flow: resetMilestones(get().flow, milestoneIds),
      canRetry: false,
    });
  },
  clearFlow: () => {
    retryHandler = null;
    set({ flow: null, canRetry: false });
  },
}));
