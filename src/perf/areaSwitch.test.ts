import { beforeEach, describe, expect, it } from 'vitest';
import {
  areaLabel,
  areaNumber,
  batchWorkFinished,
  batchWorkStarted,
  beginAreaSwitchRecord,
  buildingKindsForArea,
  currentAreaSwitchRecord,
  finishAreaSwitchRecord,
  hasVisitedThisSession,
  markAreaSwitchApplied,
  markAreaVisitedThisSession,
  neighborAreas,
  noteSceneCommitted,
  noteSwitchFrame,
  pendingBatchWorkCount,
  registerCompilePromise,
  resetAreaSwitchRegistryForTests,
  runSlicedSteps,
  shouldRunIdleSlice,
  textureKindsForArea,
  whenBatchWorkIdle,
  whenCompileReady,
  BATCH_GATE_MIN_FRAMES,
  computeSwitchSegments,
  idleDeferReason,
  lastSwitchPhaseDetail,
  noteSwitchPhase,
  pendingStaggerMountCount,
  staggerMountFinished,
  staggerMountStarted,
} from './areaSwitch';
import { perfStats } from './perfMode';

describe('Gebiets-Nummern (Katalogreihenfolge)', () => {
  it('1 first-meadow, 2 memory-forest, 3 evening-field, Rest Katalog', () => {
    expect(areaNumber('first-meadow')).toBe(1);
    expect(areaNumber('memory-forest')).toBe(2);
    expect(areaNumber('evening-field')).toBe(3);
    expect(areaNumber('treehouse')).toBe(4);
    expect(areaNumber('star-garden')).toBe(5);
    expect(areaNumber('greenhouse')).toBe(6);
    expect(areaNumber('secret-grove')).toBe(7);
    expect(areaNumber('sunlit-glade')).toBe(8);
    expect(areaNumber('whispering-brook')).toBe(9);
    expect(areaLabel('memory-forest')).toBe('2 · memory-forest');
  });
});

describe('neighborAreas (areaConnections)', () => {
  it('liefert Portal-Nachbarn ohne Duplikate, nur freigeschaltete', () => {
    const all = [
      'first-meadow',
      'memory-forest',
      'evening-field',
      'sunlit-glade',
      'greenhouse',
      'treehouse',
      'star-garden',
      'whispering-brook',
      'secret-grove',
    ] as const;
    expect(neighborAreas('first-meadow', [...all])).toEqual([
      'memory-forest',
      'evening-field',
      'sunlit-glade',
      'greenhouse',
      'treehouse',
    ]);
    // Verschlossene Nachbarn werden nicht vorgeladen.
    expect(
      neighborAreas('first-meadow', ['first-meadow', 'memory-forest']),
    ).toEqual(['memory-forest']);
    // Geheimes Ziel nur, wenn freigeschaltet.
    expect(neighborAreas('memory-forest', [...all])).toContain(
      'secret-grove',
    );
    expect(
      neighborAreas('memory-forest', ['memory-forest', 'first-meadow']),
    ).toEqual(['first-meadow']);
    // Kein Nachbar freigeschaltet: leer statt Fehler.
    expect(neighborAreas('star-garden', ['star-garden'])).toEqual([]);
  });
});

describe('Textur-Kinds je Gebiet (Prepare-Plan)', () => {
  it('Boden-Kind steht zuerst, keine Duplikate', () => {
    expect(textureKindsForArea('memory-forest')[0]).toBe('leaf-litter');
    expect(textureKindsForArea('evening-field')[0]).toBe('dry-grass');
    expect(textureKindsForArea('first-meadow')[0]).toBe('meadow');
    for (const areaId of [
      'first-meadow',
      'memory-forest',
      'evening-field',
      'treehouse',
      'star-garden',
      'greenhouse',
      'secret-grove',
      'sunlit-glade',
      'whispering-brook',
    ] as const) {
      const kinds = textureKindsForArea(areaId);
      expect(new Set(kinds).size).toBe(kinds.length);
      expect(buildingKindsForArea(areaId).length).toBeGreaterThan(0);
    }
  });
});

describe('runSlicedSteps (Slicing)', () => {
  it('verteilt Schritte über Slices statt alles synchron zu erledigen', async () => {
    let clock = 0;
    const scheduled: Array<() => void> = [];
    const order: number[] = [];
    const steps = [0, 1, 2, 3, 4].map((index) => () => {
      order.push(index);
      clock += 10; // jeder Schritt kostet 10 ms
      return true;
    });
    const run = runSlicedSteps(steps, {
      budgetMs: 25,
      now: () => clock,
      schedule: (fn) => scheduled.push(fn),
    });
    // Nichts läuft synchron beim Start.
    expect(order).toEqual([]);
    // Slice 1: Schritte bis Budget erreicht (3 × 10 ms >= 25 ms).
    scheduled.shift()?.();
    expect(order).toEqual([0, 1, 2]);
    // Slice 2: Rest.
    scheduled.shift()?.();
    expect(order).toEqual([0, 1, 2, 3, 4]);
    await expect(run.done).resolves.toBe(true);
    expect(run.completedSteps).toBe(5);
  });

  it('ein Schritt darf das Budget überschreiten, danach endet der Slice', async () => {
    let clock = 0;
    const scheduled: Array<() => void> = [];
    const order: string[] = [];
    const run = runSlicedSteps(
      [
        () => {
          order.push('lang');
          clock += 2000;
          return true;
        },
        () => {
          order.push('danach');
          return true;
        },
      ],
      {
        budgetMs: 12,
        now: () => clock,
        schedule: (fn) => scheduled.push(fn),
      },
    );
    scheduled.shift()?.();
    expect(order).toEqual(['lang']);
    scheduled.shift()?.();
    expect(order).toEqual(['lang', 'danach']);
    await expect(run.done).resolves.toBe(true);
  });

  it('mehrteilige Schritte (done=false) laufen im nächsten Slice weiter', async () => {
    const scheduled: Array<() => void> = [];
    let calls = 0;
    const run = runSlicedSteps(
      [
        () => {
          calls += 1;
          return calls >= 3;
        },
      ],
      { budgetMs: 0, schedule: (fn) => scheduled.push(fn) },
    );
    scheduled.shift()?.();
    expect(calls).toBe(1);
    scheduled.shift()?.();
    scheduled.shift()?.();
    await expect(run.done).resolves.toBe(true);
  });

  it('Abbruch stoppt weitere Schritte und löst mit false', async () => {
    const scheduled: Array<() => void> = [];
    const order: number[] = [];
    const run = runSlicedSteps(
      [0, 1, 2].map((index) => () => {
        order.push(index);
        return true;
      }),
      { budgetMs: 0, schedule: (fn) => scheduled.push(fn) },
    );
    scheduled.shift()?.();
    expect(order).toEqual([0]);
    run.cancel();
    scheduled.shift()?.();
    expect(order).toEqual([0]);
    await expect(run.done).resolves.toBe(false);
  });

  it('leere Schrittliste ist sofort fertig', async () => {
    const run = runSlicedSteps([], { budgetMs: 10 });
    await expect(run.done).resolves.toBe(true);
  });
});

describe('shouldRunIdleSlice (Deadline-/Last-Guard, Pass 5 B)', () => {
  const base = {
    deadline: { didTimeout: false, timeRemaining: () => 30 },
    frameEmaMs: 16,
    flowActive: false,
    hidden: false,
    characterMoving: false,
  };

  it('echtes Idle mit gesunden Frames darf laufen', () => {
    expect(shouldRunIdleSlice(base)).toBe(true);
    expect(shouldRunIdleSlice({ ...base, deadline: null })).toBe(true);
  });

  it('Messgerät-Realität: 26,5 FPS (37,7 ms EMA) blockiert nicht mehr alles', () => {
    // Alte Schwelle EMA > 26 ms: Gate öffnete auf dem 14T Pro nie.
    const device = { ...base, frameEmaMs: 37.7 };
    expect(shouldRunIdleSlice({ ...device, stepKind: 'module' })).toBe(true);
    expect(shouldRunIdleSlice({ ...device, stepKind: 'shader' })).toBe(true);
    expect(shouldRunIdleSlice({ ...device, stepKind: 'terrain' })).toBe(true);
    // Textur nur mit Standzeit.
    expect(
      shouldRunIdleSlice({
        ...device,
        stepKind: 'texture',
        characterStillMs: 2000,
      }),
    ).toBe(true);
    expect(
      idleDeferReason({ ...device, stepKind: 'texture', characterStillMs: 0 }),
    ).toBe('still-too-short');
  });

  it('Timeout-erzwungener Slice blockiert CPU-Schritte, nicht Async-Submits', () => {
    const timeout = {
      ...base,
      deadline: { didTimeout: true, timeRemaining: () => 50 },
    };
    expect(shouldRunIdleSlice({ ...timeout, stepKind: 'terrain' })).toBe(false);
    expect(shouldRunIdleSlice({ ...timeout, stepKind: 'shader' })).toBe(true);
    expect(
      shouldRunIdleSlice({
        ...base,
        deadline: { didTimeout: false, timeRemaining: () => 2 },
        stepKind: 'terrain',
      }),
    ).toBe(false);
  });

  it('Veil, versteckter Tab, Hintergrund-Compile und Überlast schieben auf', () => {
    expect(idleDeferReason({ ...base, flowActive: true })).toBe('flow');
    expect(idleDeferReason({ ...base, hidden: true })).toBe('hidden');
    expect(
      idleDeferReason({ ...base, backgroundCompileActive: true }),
    ).toBe('background-compile');
    expect(
      idleDeferReason({ ...base, frameEmaMs: 80, stepKind: 'module' }),
    ).toBe('frame-ema');
    // Bewegung blockiert nur die monolithische Textur-Generierung.
    expect(
      idleDeferReason({
        ...base,
        characterMoving: true,
        stepKind: 'texture',
        characterStillMs: 5000,
      }),
    ).toBe('moving');
    expect(
      shouldRunIdleSlice({ ...base, characterMoving: true, stepKind: 'terrain' }),
    ).toBe(true);
  });
});

describe('Wechsel-Registry (Erstbesuch/Phasen/Gates)', () => {
  beforeEach(() => {
    resetAreaSwitchRegistryForTests();
    perfStats.lastAreaSwitch = null;
    perfStats.areaSwitchHistory.length = 0;
  });

  it('Erstbesuch der Sitzung vs. Wiederbesuch', () => {
    expect(markAreaVisitedThisSession('memory-forest')).toBe(true);
    expect(markAreaVisitedThisSession('memory-forest')).toBe(false);
    expect(hasVisitedThisSession('memory-forest')).toBe(true);
    expect(hasVisitedThisSession('evening-field')).toBe(false);
  });

  it('Record sammelt Phasen und landet in Historie/Overlay-Stats', () => {
    const record = beginAreaSwitchRecord('memory-forest', 'switch', true, 1000);
    expect(record.areaNumber).toBe(2);
    expect(record.firstVisitSession).toBe(true);
    expect(record.firstVisitEver).toBe(true);
    record.textureMs = 4200;
    record.terrainMs = 90;
    markAreaSwitchApplied(6000);
    expect(hasVisitedThisSession('memory-forest')).toBe(true);
    const finished = finishAreaSwitchRecord(7500);
    expect(finished?.totalMs).toBe(6500);
    expect(finished?.revealMs).toBe(1500);
    expect(perfStats.lastAreaSwitch).toBe(record);
    expect(perfStats.areaSwitchHistory).toEqual([record]);
    expect(currentAreaSwitchRecord()).toBeNull();
    // Zweiter Besuch ist Wiederbesuch.
    const second = beginAreaSwitchRecord('memory-forest', 'switch', false, 9000);
    expect(second.firstVisitSession).toBe(false);
  });

  it('Batch-Gate öffnet erst nach Commit + Karenz + leerer Warteschlange', async () => {
    beginAreaSwitchRecord('evening-field', 'switch', null, 0);
    batchWorkStarted();
    let opened = false;
    void whenBatchWorkIdle().then(() => {
      opened = true;
    });
    // Ohne Commit kein Öffnen, auch wenn Arbeit fertig wird.
    batchWorkFinished(120);
    await Promise.resolve();
    expect(opened).toBe(false);
    noteSceneCommitted();
    for (let i = 0; i < BATCH_GATE_MIN_FRAMES - 1; i++) noteSwitchFrame();
    await Promise.resolve();
    expect(opened).toBe(false);
    noteSwitchFrame();
    await Promise.resolve();
    expect(opened).toBe(true);
    expect(pendingBatchWorkCount()).toBe(0);
    // Batch-Zeit landet im Record.
    expect(currentAreaSwitchRecord()?.batchMs).toBe(120);
  });

  it('Compile-Gate wartet auf Commit und Warmup-Ende', async () => {
    beginAreaSwitchRecord('evening-field', 'switch', null, 0);
    let resolveCompile: () => void = () => undefined;
    registerCompilePromise(
      new Promise<void>((resolve) => {
        resolveCompile = resolve;
      }),
    );
    let opened = false;
    void whenCompileReady().then(() => {
      opened = true;
    });
    resolveCompile();
    await Promise.resolve();
    await Promise.resolve();
    // Warmup fertig, aber Szene noch nicht committet: kein Öffnen.
    expect(opened).toBe(false);
    noteSceneCommitted();
    await Promise.resolve();
    expect(opened).toBe(true);
  });
});

describe('Phasen-Detail + Segmente (Pass 5 B: kein unzugeordneter Rest)', () => {
  beforeEach(() => {
    resetAreaSwitchRegistryForTests();
    perfStats.lastAreaSwitch = null;
    perfStats.areaSwitchHistory.length = 0;
  });

  it('Segmente partitionieren die Gesamtzeit, Rest explizit ~0', () => {
    beginAreaSwitchRecord('star-garden', 'switch', true, 1000);
    noteSwitchPhase('veilDone', 1100);
    noteSwitchPhase('moduleDone', 1200);
    noteSwitchPhase('prepareDone', 5000);
    markAreaSwitchApplied(5100);
    noteSceneCommitted();
    finishAreaSwitchRecord(9000);
    const detail = lastSwitchPhaseDetail();
    expect(detail).not.toBeNull();
    const segments = computeSwitchSegments(detail!, 8000);
    expect(segments.veilMs).toBe(100);
    expect(segments.moduleMs).toBe(100);
    expect(segments.prepareMs).toBe(3800);
    // commitAtMs ist echte Uhr (noteSceneCommitted ohne now) — hier
    // nur prüfen, dass fehlende/unplausible Stempel als Rest landen
    // statt negative Segmente zu erfinden.
    expect(segments.restMs).toBeGreaterThanOrEqual(0);
    expect(detail!.revealAtMs).toBe(9000);
    expect(detail!.appliedAtMs).toBe(5100);
  });

  it('fehlende Stempel (Teleport) landen im Rest, nicht als 0-Segment', () => {
    beginAreaSwitchRecord('evening-field', 'teleport', false, 0);
    noteSwitchPhase('prepareDone', 3000);
    noteSwitchPhase('commit', 4000);
    finishAreaSwitchRecord(5000);
    const segments = computeSwitchSegments(lastSwitchPhaseDetail()!, 5000);
    expect(segments.veilMs).toBe(-1);
    expect(segments.moduleMs).toBe(-1);
    expect(segments.prepareMs).toBe(3000);
    expect(segments.applyToCommitMs).toBe(1000);
    expect(segments.commitToRevealMs).toBe(1000);
    expect(segments.restMs).toBe(0);
  });

  it('Batch-Gate wartet auf ausstehende Stagger-Layer (Race-Fix)', async () => {
    beginAreaSwitchRecord('evening-field', 'switch', null, 0);
    staggerMountStarted();
    noteSceneCommitted();
    for (let i = 0; i < BATCH_GATE_MIN_FRAMES; i++) noteSwitchFrame();
    let opened = false;
    void whenBatchWorkIdle().then(() => {
      opened = true;
    });
    await Promise.resolve();
    // Karenz erfüllt, aber Layer noch nicht gemountet: kein Öffnen.
    expect(opened).toBe(false);
    expect(pendingStaggerMountCount()).toBe(1);
    staggerMountFinished();
    await Promise.resolve();
    expect(opened).toBe(true);
    expect(pendingStaggerMountCount()).toBe(0);
  });
});
