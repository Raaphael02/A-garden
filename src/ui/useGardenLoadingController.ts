import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
} from 'react';
import { useGameStore } from '../state/useGameStore';
import { getGardenArea } from '../world/areasCatalog';
import { getGraphicsCapabilities } from '../core/graphics';
import {
  beginAreaSwitchRecord,
  currentAreaSwitchRecord,
  finishAreaSwitchRecord,
  markAreaSwitchApplied,
  noteGateTimeout,
  noteSwitchPhase,
  whenBatchWorkIdle,
  whenCompileReady,
} from '../perf/areaSwitch';
import { prepareAreaResources } from '../world/areaPrepare';
import {
  isLoadingComplete,
  loadExpandedAreasModule,
  useLoadingStore,
} from '../state/loadingStore';

/**
 * Orchestriert die echten Lade-Meilensteine (siehe loadingStore):
 *
 * Erststart: Ladebildschirm-Paint -> Spielstand-Hydration ->
 * Canvas-Chunk (GardenCanvas wird erst hier dynamisch geladen, damit
 * der Ladebildschirm vor der schweren Szeneninitialisierung steht) ->
 * Weltmodul der Startwelt -> Canvas im DOM -> erste Frames laufen.
 *
 * Weltwechsel (switchArea/unlockArea): areaSlice zeigt zuerst die
 * Übergangsansicht, lädt das Weltmodul und wechselt erst dann; dieser
 * Controller gibt die Ansicht frei, sobald Frames der neuen Welt
 * laufen. Teleport: gleiche Freigabe-Logik über den bestehenden
 * teleportTransition-Zustand (fading-out startet den Flow, fading-in
 * markiert den vollzogenen Wechsel) statt der früheren festen
 * 340-ms-Zeitsteuerung.
 *
 * Fehler (Chunk-Download) landen als verständlicher Fehlerzustand mit
 * Retry im Lade-Flow, statt eine leere Kulisse oder weiße Seite zu
 * hinterlassen.
 */

/**
 * Frames, die nach dem Aufbau laufen müssen, bevor enthüllt wird.
 * Low-End wartet länger: Stagger-Layer mounten Frame 2/4, der
 * Zweit-Compile läuft Frame 6 (GardenCanvas AreaSwitchWarmup) —
 * bei 3 Frames wurde enthüllt, bevor Layer+Compile durch waren,
 * und ihre Arbeit landete als sichtbarer Hänger im Gameplay. Bei
 * 15 fps kostet das ~0,27 s mehr Schleier, bei 60 fps ~0,07 s.
 * High-End unverändert 3. Die rAF-Zählung ist nicht frame-synchron
 * zum Canvas, die 7 sind deshalb eine Näherung mit Puffer.
 */
const REQUIRED_FRAMES = 3;
const REQUIRED_FRAMES_LOW_END = 7;

function requiredFrames(): number {
  try {
    return getGraphicsCapabilities().deviceTier === 'low'
      ? REQUIRED_FRAMES_LOW_END
      : REQUIRED_FRAMES;
  } catch {
    return REQUIRED_FRAMES;
  }
}
/** Ausblenddauer der Übergangsansicht (CSS duration-500 + Puffer). */
const VEIL_FADE_MS = 560;

/**
 * Gate-Budgets (Perf-Pass 5, Paket B): Die Enthüllung wartet auf
 * Bereitschaft, aber nie wieder unbegrenzt — Compile kostete
 * 13–24 s je Wechsel, weil das Gate auf alle Programme wartete.
 * Jetzt gatet nur die reveal-kritische Tranche mit eigenem Budget
 * (GardenCanvas), hier stehen die Rückfall-Budgets: Batch-Backen
 * darf nach der Enthüllung in kleinen Slices weiterlaufen (Bild
 * ist jederzeit korrekt, Originale sichtbar bis zum Merge), ein
 * verlorenes Signal darf den Veil nie blockieren. Timeout wird
 * ehrlich markiert (gateTimedOut + Gate-Name im Phasen-Detail)
 * statt Bereitschaft zu erfinden.
 */
const BATCH_GATE_TIMEOUT_MS = 4_000;
const COMPILE_GATE_TIMEOUT_MS = 6_000;

function withGateTimeout(
  promise: Promise<void>,
  timeoutMs: number,
): Promise<boolean> {
  return Promise.race([
    promise.then(() => false),
    new Promise<boolean>((resolve) => {
      window.setTimeout(() => resolve(true), timeoutMs);
    }),
  ]);
}

function afterPaint(callback: () => void): () => void {
  let cancelled = false;
  const first = requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (!cancelled) callback();
    });
  });
  return () => {
    cancelled = true;
    cancelAnimationFrame(first);
  };
}

export interface GardenLoadingController {
  /** Geladene GardenCanvas-Komponente, null solange der Chunk lädt. */
  GardenCanvasComponent: ComponentType | null;
  /** Für die Error Boundary: Lade-Flow für den Remount vorbereiten. */
  prepareSceneRemount: () => void;
}

export function useGardenLoadingController(): GardenLoadingController {
  const [GardenCanvasComponent, setGardenCanvasComponent] =
    useState<ComponentType | null>(null);
  const [canvasAttempt, setCanvasAttempt] = useState(0);

  const initialRevealedRef = useRef(false);
  const worldModuleRequestedRef = useRef(false);
  const teleportModuleFailedRef = useRef(false);
  const framesCountingForRef = useRef<number | null>(null);
  const clearTimerRef = useRef<number | null>(null);
  const clearTimerForRef = useRef<number | null>(null);
  const canvasObserverRef = useRef<MutationObserver | null>(null);
  // Selbstreferenz für den Retry-Handler (siehe ensureInitialWorldModule).
  const ensureInitialWorldModuleRef = useRef<() => void>(() => undefined);
  const ensureInitialPrepareRef = useRef<() => void>(() => undefined);

  const complete = useCallback((milestoneId: string) => {
    useLoadingStore.getState().complete(milestoneId);
  }, []);

  const gatesWatchedForRef = useRef<number | null>(null);
  const pendingCanvasComponentRef = useRef<ComponentType | null>(null);
  const initialPrepareStartedRef = useRef(false);

  /**
   * Batch-/Compile-Meilensteine aus den Registry-Gates abschließen
   * (areaSwitch.ts): Enthüllt wird erst, wenn StaticBatch-Backen
   * und Shader-Warmup der neuen Szene fertig sind — vorher lief
   * ihre Arbeit als sichtbarer Hänger im Gameplay weiter. Einmal
   * pro Flow; Sicherheits-Timeout siehe GATE_TIMEOUT_MS.
   */
  const watchGates = useCallback(() => {
    const flow = useLoadingStore.getState().flow;
    if (!flow || flow.error) return;
    if (gatesWatchedForRef.current === flow.startedAt) return;
    const appliedId =
      flow.kind === 'initial' ? 'scene-mounted' : 'scene-applied';
    const applied = flow.milestones.find(
      (milestone) => milestone.id === appliedId,
    );
    if (applied?.status !== 'done') return;
    gatesWatchedForRef.current = flow.startedAt;
    const startedAt = flow.startedAt;
    const finishGate = (milestoneId: string, timedOut: boolean) => {
      const current = useLoadingStore.getState().flow;
      if (!current || current.startedAt !== startedAt) return;
      if (timedOut) {
        const record = currentAreaSwitchRecord();
        if (record) record.gateTimedOut = true;
        noteGateTimeout(milestoneId);
      }
      complete(milestoneId);
    };
    void withGateTimeout(whenBatchWorkIdle(), BATCH_GATE_TIMEOUT_MS).then(
      (timedOut) => finishGate('batch', timedOut),
    );
    void withGateTimeout(whenCompileReady(), COMPILE_GATE_TIMEOUT_MS).then(
      (timedOut) => finishGate('compile', timedOut),
    );
  }, [complete]);

  /**
   * Weltmodul der Startwelt: Bei der Ersten Wiese ist die Kulisse Teil
   * des Canvas-Chunks; bei einer gespeicherten erweiterten Startwelt
   * muss deren Chunk geladen sein, bevor enthüllt wird (sonst zeigte
   * die Suspense-Grenze eine kulissenlose Szene). Entscheidung erst
   * nach der Hydration, weil erst dann die Startwelt feststeht.
   */
  const ensureInitialWorldModule = useCallback(() => {
    const flow = useLoadingStore.getState().flow;
    if (!flow || flow.kind !== 'initial') return;
    if (
      flow.milestones.find((milestone) => milestone.id === 'world-module')
        ?.status === 'done'
    ) {
      return;
    }
    const game = useGameStore.getState();
    if (!game.storageReady) return;
    if (game.currentArea === 'first-meadow') {
      // Kulisse der Ersten Wiese steckt im Canvas-Chunk: erst mit
      // diesem ist das Weltmodul wirklich bereit.
      const canvasChunkDone = flow.milestones.find(
        (milestone) => milestone.id === 'canvas-chunk',
      )?.status;
      if (canvasChunkDone === 'done') {
        complete('world-module');
      }
      return;
    }
    if (worldModuleRequestedRef.current) return;
    worldModuleRequestedRef.current = true;
    loadExpandedAreasModule()
      .then(() => complete('world-module'))
      .catch(() => {
        worldModuleRequestedRef.current = false;
        useLoadingStore
          .getState()
          .fail(
            'Die Kulisse deiner Startwelt konnte nicht geladen werden. Prüfe deine Verbindung und versuche es erneut.',
            () => ensureInitialWorldModuleRef.current(),
          );
      });
  }, [complete]);

  useEffect(() => {
    ensureInitialWorldModuleRef.current = ensureInitialWorldModule;
  }, [ensureInitialWorldModule]);

  /**
   * Freigabe-Gate: Sobald alle Meilensteine bis auf den Frame-Schritt
   * abgeschlossen sind, werden echte Animationsframes gezählt. Läuft
   * die Szene (inkl. Shader-Kompilierung im ersten Frame), kommen die
   * Frames; blockiert der Hauptthread, wartet die Enthüllung ehrlich.
   */
  const checkFramesGate = useCallback(() => {
    const flow = useLoadingStore.getState().flow;
    if (!flow || flow.error) return;
    const framesMilestoneId =
      flow.kind === 'initial' ? 'first-frames' : 'frames';
    const framesMilestone = flow.milestones.find(
      (milestone) => milestone.id === framesMilestoneId,
    );
    if (!framesMilestone || framesMilestone.status === 'done') return;
    const othersDone = flow.milestones.every(
      (milestone) =>
        milestone.id === framesMilestoneId || milestone.status === 'done',
    );
    if (!othersDone) return;
    if (framesCountingForRef.current === flow.startedAt) return;
    framesCountingForRef.current = flow.startedAt;
    let frames = 0;
    const step = () => {
      const currentFlow = useLoadingStore.getState().flow;
      if (!currentFlow || currentFlow.startedAt !== flow.startedAt) {
        framesCountingForRef.current = null;
        return;
      }
      frames += 1;
      if (frames >= requiredFrames()) {
        framesCountingForRef.current = null;
        complete(framesMilestoneId);
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, [complete]);
  /**
   * Prepare-Phase des Erststarts (Perf-Pass 4, Paket A): Texturen/
   * Terrain der Startwelt gesliced erzeugen, BEVOR die Canvas-
   * Komponente gesetzt wird und die Szene mountet. Vorher bezahlte
   * der Mount-Commit die Generierung synchron (Erststart-Hänger,
   * A05s-Baseline 22,7 s Max-Hitch in der Startphase). Die
   * Generierung braucht keinen WebGL-Kontext (Canvas-2D + Geometrie).
   */
  const ensureInitialPrepare = useCallback(() => {
    const flow = useLoadingStore.getState().flow;
    if (!flow || flow.kind !== 'initial') return;
    if (
      flow.milestones.find((milestone) => milestone.id === 'prepare')
        ?.status === 'done'
    ) {
      return;
    }
    const game = useGameStore.getState();
    if (!game.storageReady) return;
    const canvasChunkDone = flow.milestones.find(
      (milestone) => milestone.id === 'canvas-chunk',
    )?.status;
    if (canvasChunkDone !== 'done') return;
    if (initialPrepareStartedRef.current) return;
    initialPrepareStartedRef.current = true;
    const startArea = game.currentArea;
    const visitedEver = game.gardenSave.visitedAreaIds;
    const record = beginAreaSwitchRecord(
      startArea,
      'initial',
      visitedEver ? !visitedEver.includes(startArea) : null,
    );
    const loading = useLoadingStore.getState();
    void prepareAreaResources(startArea, {
      onDetail: (detail) => loading.setPhaseDetail(detail),
    })
      .then((prepared) => {
        record.textureMs = prepared.textureMs;
        record.terrainMs = prepared.terrainMs;
        record.textureKindsGenerated = [
          ...prepared.textureKindsGenerated,
          ...prepared.buildingKindsGenerated,
        ];
        noteSwitchPhase('prepareDone');
        markAreaSwitchApplied();
        complete('prepare');
        const component = pendingCanvasComponentRef.current;
        if (component) {
          setGardenCanvasComponent(() => component);
        }
        checkFramesGate();
      })
      .catch(() => {
        initialPrepareStartedRef.current = false;
        useLoadingStore
          .getState()
          .fail(
            'Die Startwelt konnte nicht vorbereitet werden. Prüfe deine Verbindung und versuche es erneut.',
            () => ensureInitialPrepareRef.current(),
          );
      });
  }, [checkFramesGate, complete]);

  useEffect(() => {
    ensureInitialPrepareRef.current = ensureInitialPrepare;
  }, [ensureInitialPrepare]);


  /** Canvas-Element im DOM beobachten (Szenenaufbau-Meilenstein). */
  const observeSceneMount = useCallback(() => {
    canvasObserverRef.current?.disconnect();
    const check = () => {
      if (document.querySelector('canvas')) {
        canvasObserverRef.current?.disconnect();
        canvasObserverRef.current = null;
        complete('scene-mounted');
        checkFramesGate();
        return true;
      }
      return false;
    };
    if (check()) return;
    const observer = new MutationObserver(() => {
      check();
    });
    canvasObserverRef.current = observer;
    observer.observe(document.body, { childList: true, subtree: true });
  }, [checkFramesGate, complete]);

  // Shell-Meilenstein: Ladebildschirm ist gemountet und gepaintet.
  useEffect(() => afterPaint(() => complete('shell')), [complete]);

  // Canvas-Chunk laden (Retry über canvasAttempt).
  useEffect(() => {
    let cancelled = false;
    import('../world/GardenCanvas')
      .then((module) => {
        if (cancelled) return;
        // Komponente erst nach der Prepare-Phase setzen (siehe
        // ensureInitialPrepare): Der Mount darf keine synchrone
        // Textur-/Terrain-Generierung bezahlen.
        pendingCanvasComponentRef.current = module.GardenCanvas;
        complete('canvas-chunk');
        ensureInitialWorldModule();
        ensureInitialPrepare();
        checkFramesGate();
      })
      .catch(() => {
        if (cancelled) return;
        useLoadingStore
          .getState()
          .fail(
            'Die Gartenwelt konnte nicht geladen werden. Prüfe deine Verbindung und versuche es erneut.',
            () => setCanvasAttempt((attempt) => attempt + 1),
          );
      });
    return () => {
      cancelled = true;
    };
  }, [
    canvasAttempt,
    checkFramesGate,
    complete,
    ensureInitialPrepare,
    ensureInitialWorldModule,
  ]);

  // Szenenaufbau beobachten, sobald die Canvas-Komponente da ist.
  useEffect(() => {
    if (GardenCanvasComponent) {
      observeSceneMount();
    }
    return () => {
      canvasObserverRef.current?.disconnect();
      canvasObserverRef.current = null;
    };
  }, [GardenCanvasComponent, observeSceneMount]);

  // Spielstand-, Teleport- und Gebietsänderungen beobachten.
  useEffect(() => {
    const beginTeleportFlow = (targetLabel: string) => {
      teleportModuleFailedRef.current = false;
      useLoadingStore.getState().beginFlow('teleport', targetLabel);
      afterPaint(() => complete('veil'));
      // Kulissenmodul parallel zur Ausblendphase laden, damit die
      // Suspense-Grenze beim Wechsel keine leere Szene zeigt.
      loadExpandedAreasModule()
        .then(() => {
          const flow = useLoadingStore.getState().flow;
          if (flow?.kind === 'teleport') {
            complete('world-module');
            checkFramesGate();
          }
        })
        .catch(() => {
          teleportModuleFailedRef.current = true;
          const flow = useLoadingStore.getState().flow;
          const applied = flow?.milestones.find(
            (milestone) => milestone.id === 'scene-applied',
          )?.status;
          if (
            flow?.kind === 'teleport' &&
            applied === 'done' &&
            useGameStore.getState().currentArea !== 'first-meadow'
          ) {
            failTeleportModule();
          }
        });
    };

    const failTeleportModule = () => {
      useLoadingStore
        .getState()
        .fail(
          'Die Kulisse des Zielgebiets konnte nicht geladen werden. Prüfe deine Verbindung und versuche es erneut.',
          () => {
            loadExpandedAreasModule()
              .then(() => {
                teleportModuleFailedRef.current = false;
                complete('world-module');
                checkFramesGate();
              })
              .catch(() => failTeleportModule());
          },
        );
    };

    const unsubscribe = useGameStore.subscribe((state, previous) => {
      // Spielstand-Meilenstein (Erststart).
      if (
        state.storageReady &&
        state.personalContentReady &&
        !(previous.storageReady && previous.personalContentReady)
      ) {
        complete('save');
        ensureInitialWorldModule();
        ensureInitialPrepare();
        checkFramesGate();
      }

      // Teleport beginnt: Übergangsansicht als Lade-Flow führen.
      if (
        state.teleportTransition?.phase === 'fading-out' &&
        previous.teleportTransition?.phase !== 'fading-out'
      ) {
        beginTeleportFlow(state.teleportTransition.targetLabel);
      }

      // Teleport-Wechsel ist vollzogen (auch innerhalb desselben
      // Gebiets, wo sich currentArea nicht ändert).
      if (
        state.teleportTransition?.phase === 'fading-in' &&
        previous.teleportTransition?.phase === 'fading-out'
      ) {
        complete('scene-applied');
        if (state.currentArea === 'first-meadow') {
          // Erste Wiese braucht kein erweitertes Kulissenmodul.
          complete('world-module');
        } else if (teleportModuleFailedRef.current) {
          failTeleportModule();
        }
        if (state.currentArea === previous.currentArea) {
          // Teleport innerhalb desselben Gebiets: keine neue Szene,
          // also kein Batch-/Compile-Gate — die Szene läuft bereits.
          complete('batch');
          complete('compile');
        }
        checkFramesGate();
      }

      if (state.currentArea !== previous.currentArea) {
        const flow = useLoadingStore.getState().flow;
        if (flow?.kind === 'initial') {
          // Hydration hat die gespeicherte Startwelt gesetzt.
          ensureInitialWorldModule();
        } else if (flow?.kind === 'area' || flow?.kind === 'teleport') {
          complete('scene-applied');
          if (state.currentArea === 'first-meadow') {
            complete('world-module');
          }
          checkFramesGate();
        } else if (initialRevealedRef.current) {
          // Gebietswechsel außerhalb von switchArea/Teleport (z. B.
          // Backup-Import, neuer Garten): Ansicht nachträglich über
          // die bereits wechselnde Szene legen, bis Modul und Frames
          // bereit sind.
          useLoadingStore
            .getState()
            .beginFlow('area', getGardenArea(state.currentArea).shortName);
          // Wechsel ist schon angewendet: Prepare kann nicht mehr
          // vorlaufen (ehrlich als erledigt zählen, Mount hat ggf.
          // synchron erzeugt), Batch/Compile-Gates greifen normal.
          beginAreaSwitchRecord(state.currentArea, 'switch', null);
          markAreaSwitchApplied();
          complete('prepare');
          complete('scene-applied');
          afterPaint(() => {
            complete('veil');
            checkFramesGate();
          });
          if (state.currentArea === 'first-meadow') {
            complete('world-module');
          } else {
            loadExpandedAreasModule()
              .then(() => {
                complete('world-module');
                checkFramesGate();
              })
              .catch(() => {
                useLoadingStore
                  .getState()
                  .fail(
                    'Die Kulisse des neuen Gebiets konnte nicht geladen werden. Prüfe deine Verbindung und versuche es erneut.',
                    () => {
                      loadExpandedAreasModule()
                        .then(() => {
                          complete('world-module');
                          checkFramesGate();
                        })
                        .catch(() => undefined);
                    },
                  );
              });
          }
        }
      }
    });
    return unsubscribe;
  }, [
    checkFramesGate,
    complete,
    ensureInitialPrepare,
    ensureInitialWorldModule,
  ]);

  // Enthüllung: Bei 100 % blendet die Ansicht aus (CSS) und wird
  // danach abgemeldet. Ein neuer Flow bricht die Abmeldung ab.
  useEffect(() => {
    const unsubscribe = useLoadingStore.subscribe((state, previous) => {
      if (state.flow !== previous.flow) {
        watchGates();
        checkFramesGate();
      }
      if (isLoadingComplete(state.flow)) {
        // Wechsel-Phasen-Record abschließen (Perf-Overlay).
        finishAreaSwitchRecord();
        // Szene läuft nachweislich; auch ein Weltwechsel-Flow, der den
        // Erststart-Flow ersetzt hat, zählt als enthüllt.
        initialRevealedRef.current = true;
        const startedAt = state.flow?.startedAt;
        if (
          clearTimerRef.current !== null &&
          clearTimerForRef.current === startedAt
        ) {
          return;
        }
        if (clearTimerRef.current !== null) {
          window.clearTimeout(clearTimerRef.current);
        }
        clearTimerForRef.current = startedAt ?? null;
        clearTimerRef.current = window.setTimeout(() => {
          clearTimerRef.current = null;
          clearTimerForRef.current = null;
          const currentFlow = useLoadingStore.getState().flow;
          if (
            currentFlow &&
            currentFlow.startedAt === startedAt &&
            isLoadingComplete(currentFlow)
          ) {
            useLoadingStore.getState().clearFlow();
          }
        }, VEIL_FADE_MS);
      }
    });
    return () => {
      unsubscribe();
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
      }
    };
  }, [checkFramesGate, watchGates]);

  const prepareSceneRemount = useCallback(() => {
    const loading = useLoadingStore.getState();
    // Gates/Record für den Remount zurücksetzen, sonst wartet die
    // Enthüllung auf Signale des abgestürzten Mounts.
    const game = useGameStore.getState();
    beginAreaSwitchRecord(game.currentArea, 'initial', null);
    markAreaSwitchApplied();
    if (loading.flow?.kind === 'initial') {
      loading.resetMilestones([
        'scene-mounted',
        'batch',
        'compile',
        'first-frames',
      ]);
    } else {
      // Fehler nach dem Erststart: ehrlicher Remount-Flow, bei dem die
      // bereits erfüllten Schritte sofort als erledigt zählen.
      loading.beginFlow('initial', null);
      loading.complete('shell');
      if (game.storageReady) {
        loading.complete('save');
      }
      if (GardenCanvasComponent) {
        loading.complete('canvas-chunk');
        loading.complete('world-module');
        // Texturen/Terrain sind gecacht (Prepare war schon gelaufen).
        loading.complete('prepare');
      }
    }
    // Canvas wird neu gemountet: Aufbau erneut beobachten. Der
    // Observer findet das neue Canvas, sobald es im DOM ist; das alte
    // ist zu diesem Zeitpunkt bereits entfernt (Boundary-Fallback).
    window.setTimeout(() => observeSceneMount(), 0);
  }, [GardenCanvasComponent, observeSceneMount]);

  return { GardenCanvasComponent, prepareSceneRemount };
}
