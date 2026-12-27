import { describe, expect, it, vi } from 'vitest';
import {
  AREA_MILESTONES,
  INITIAL_MILESTONES,
  completeMilestone,
  completedMilestoneCount,
  createLoadingFlow,
  currentMilestone,
  failLoadingFlow,
  isLoadingComplete,
  loadingPercent,
  resetMilestones,
  retryLoadingFlow,
  setPhaseDetail,
  useLoadingStore,
  type LoadingFlow,
} from './loadingStore';

function completeAll(flow: LoadingFlow): LoadingFlow {
  return flow.milestones.reduce<LoadingFlow>(
    (current, milestone) =>
      completeMilestone(current, milestone.id) ?? current,
    flow,
  );
}

describe('createLoadingFlow', () => {
  it('legt den Erststart mit echten Phasen in Reihenfolge an', () => {
    const flow = createLoadingFlow('initial', null, 123);
    expect(flow.kind).toBe('initial');
    expect(flow.targetLabel).toBeNull();
    expect(flow.error).toBeNull();
    expect(flow.startedAt).toBe(123);
    expect(flow.milestones.map((milestone) => milestone.id)).toEqual(
      INITIAL_MILESTONES.map((milestone) => milestone.id),
    );
    expect(
      flow.milestones.every((milestone) => milestone.status === 'pending'),
    ).toBe(true);
    expect(loadingPercent(flow)).toBe(0);
    expect(currentMilestone(flow)?.id).toBe('shell');
    expect(isLoadingComplete(flow)).toBe(false);
  });

  it('legt Weltwechsel und Teleport mit Zielbeschriftung an', () => {
    for (const kind of ['area', 'teleport'] as const) {
      const flow = createLoadingFlow(kind, 'Flüsterbach');
      expect(flow.targetLabel).toBe('Flüsterbach');
      expect(flow.milestones.map((milestone) => milestone.id)).toEqual(
        AREA_MILESTONES.map((milestone) => milestone.id),
      );
    }
  });
});

describe('loadingPercent (echte Meilensteine, keine Fake-Prozente)', () => {
  it('steigt beim Erststart nur in Meilenstein-Schritten bis 100', () => {
    let flow = createLoadingFlow('initial', null);
    const seen = [loadingPercent(flow)];
    for (const milestone of INITIAL_MILESTONES) {
      flow = completeMilestone(flow, milestone.id) ?? flow;
      seen.push(loadingPercent(flow));
    }
    // 9 Meilensteine: 0, 1/9, 2/9, ... 9/9 – keine Zwischenwerte.
    expect(seen).toEqual([0, 11, 22, 33, 44, 56, 67, 78, 89, 100]);
    expect(isLoadingComplete(flow)).toBe(true);
    expect(currentMilestone(flow)).toBeNull();
  });

  it('steigt beim Weltwechsel nur in Meilenstein-Schritten', () => {
    let flow = createLoadingFlow('area', 'Sternengarten');
    const seen = [loadingPercent(flow)];
    for (const milestone of AREA_MILESTONES) {
      flow = completeMilestone(flow, milestone.id) ?? flow;
      seen.push(loadingPercent(flow));
    }
    expect(seen).toEqual([0, 14, 29, 43, 57, 71, 86, 100]);
  });

  it('zählt abgeschlossene Meilensteine unabhängig von der Reihenfolge', () => {
    let flow = createLoadingFlow('initial', null);
    // Spielstand kann vor dem Canvas-Chunk fertig sein und umgekehrt.
    flow = completeMilestone(flow, 'save') ?? flow;
    flow = completeMilestone(flow, 'canvas-chunk') ?? flow;
    expect(completedMilestoneCount(flow)).toBe(2);
    expect(loadingPercent(flow)).toBe(22);
    // Aktuelle Phase ist der erste offene Meilenstein.
    expect(currentMilestone(flow)?.id).toBe('shell');
  });

  it('ist monoton: Prozent sinkt nie und ändert sich nur bei Abschluss', () => {
    let flow = createLoadingFlow('initial', null);
    let previous = loadingPercent(flow);
    for (const id of ['canvas-chunk', 'shell', 'save', 'world-module']) {
      flow = completeMilestone(flow, id) ?? flow;
      const percent = loadingPercent(flow);
      expect(percent).toBeGreaterThan(previous);
      previous = percent;
    }
    // Fehler und Retry verändern den Fortschritt nicht.
    const failed = failLoadingFlow(flow, 'Chunk fehlt') ?? flow;
    expect(loadingPercent(failed)).toBe(previous);
    const retried = retryLoadingFlow(failed) ?? failed;
    expect(loadingPercent(retried)).toBe(previous);
  });

  it('ignoriert doppelte und unbekannte Meilensteine (idempotent)', () => {
    const flow = createLoadingFlow('area', 'Gewächshaus');
    const once = completeMilestone(flow, 'veil');
    expect(once).not.toBe(flow);
    expect(completeMilestone(once, 'veil')).toBe(once);
    expect(completeMilestone(once, 'gibt-es-nicht')).toBe(once);
    expect(loadingPercent(once)).toBe(14);
    expect(completeMilestone(null, 'veil')).toBeNull();
  });

  it('behandelt leere Flows und null als abgeschlossen (100 %)', () => {
    expect(loadingPercent(null)).toBe(100);
    expect(
      loadingPercent({
        kind: 'initial',
        targetLabel: null,
        milestones: [],
        phaseDetail: null,
        error: null,
        startedAt: 0,
      }),
    ).toBe(100);
    expect(isLoadingComplete(null)).toBe(false);
  });
});

describe('Fehlerpfad', () => {
  it('behält Fortschritt und Meilensteine bei einem Ladefehler', () => {
    let flow = createLoadingFlow('initial', null);
    flow = completeMilestone(flow, 'shell') ?? flow;
    flow = completeMilestone(flow, 'save') ?? flow;
    const failed = failLoadingFlow(
      flow,
      'Die Gartenwelt konnte nicht geladen werden.',
    );
    expect(failed?.error).toContain('nicht geladen');
    expect(loadingPercent(failed)).toBe(22);
    expect(completedMilestoneCount(failed)).toBe(2);
    expect(isLoadingComplete(failed)).toBe(false);
  });

  it('gilt trotz aller Meilensteine mit Fehler nicht als fertig', () => {
    const flow = completeAll(createLoadingFlow('area', 'Baumhaus'));
    const failed = failLoadingFlow(flow, 'Kulisse fehlt');
    expect(loadingPercent(failed)).toBe(100);
    expect(isLoadingComplete(failed)).toBe(false);
    const retried = retryLoadingFlow(failed);
    expect(retried?.error).toBeNull();
    expect(isLoadingComplete(retried)).toBe(true);
  });

  it('erlaubt nach Retry den Abschluss der offenen Phase', () => {
    let flow = createLoadingFlow('area', 'Erinnerungswald');
    flow = completeMilestone(flow, 'veil') ?? flow;
    flow = failLoadingFlow(flow, 'Chunk-Fehler') ?? flow;
    flow = retryLoadingFlow(flow) ?? flow;
    flow = completeAll(flow);
    expect(loadingPercent(flow)).toBe(100);
    expect(isLoadingComplete(flow)).toBe(true);
  });

  it('resetMilestones öffnet nur die benannten Phasen wieder', () => {
    const flow = completeAll(createLoadingFlow('initial', null));
    const reset = resetMilestones(flow, [
      'scene-mounted',
      'batch',
      'compile',
      'first-frames',
    ]);
    expect(completedMilestoneCount(reset)).toBe(5);
    expect(loadingPercent(reset)).toBe(56);
    expect(currentMilestone(reset)?.id).toBe('scene-mounted');
    // Nichts zu resetten -> gleiche Referenz.
    expect(resetMilestones(reset, ['scene-mounted'])).toBe(reset);
    expect(resetMilestones(null, ['shell'])).toBeNull();
  });
});

describe('useLoadingStore', () => {
  it('startet mit dem Erststart-Flow bei 0 %', () => {
    const { flow, canRetry } = useLoadingStore.getState();
    expect(flow?.kind).toBe('initial');
    expect(loadingPercent(flow)).toBe(0);
    expect(canRetry).toBe(false);
  });

  it('führt begin/complete/fail/retry/clear korrekt aus', () => {
    const store = useLoadingStore.getState();
    store.beginFlow('teleport', 'Sonnenlichtung · Pergola');
    expect(useLoadingStore.getState().flow?.targetLabel).toBe(
      'Sonnenlichtung · Pergola',
    );

    store.complete('veil');
    store.complete('veil');
    expect(loadingPercent(useLoadingStore.getState().flow)).toBe(14);

    const retry = vi.fn();
    store.fail('Die Kulisse konnte nicht geladen werden.', retry);
    expect(useLoadingStore.getState().canRetry).toBe(true);
    expect(useLoadingStore.getState().flow?.error).toContain('Kulisse');
    expect(loadingPercent(useLoadingStore.getState().flow)).toBe(14);

    store.retry();
    expect(retry).toHaveBeenCalledTimes(1);
    expect(useLoadingStore.getState().canRetry).toBe(false);
    expect(useLoadingStore.getState().flow?.error).toBeNull();

    // Zweiter Retry ohne registrierten Handler ruft nichts auf.
    store.retry();
    expect(retry).toHaveBeenCalledTimes(1);

    store.clearFlow();
    expect(useLoadingStore.getState().flow).toBeNull();
    expect(useLoadingStore.getState().canRetry).toBe(false);
  });

  it('beginFlow verwirft einen alten Retry-Handler', () => {
    const store = useLoadingStore.getState();
    const retry = vi.fn();
    store.beginFlow('area', 'Flüsterbach');
    store.fail('Fehler', retry);
    store.beginFlow('area', 'Sternengarten');
    expect(useLoadingStore.getState().canRetry).toBe(false);
    store.retry();
    expect(retry).not.toHaveBeenCalled();
    store.clearFlow();
  });
});

describe('Prepare/Batch/Compile-Meilensteine (Perf-Pass 4 A)', () => {
  it('Weltwechsel: Prepare vor Scene-Applied, Batch/Compile vor Frames', () => {
    expect(AREA_MILESTONES.map((m) => m.id)).toEqual([
      'veil',
      'world-module',
      'prepare',
      'scene-applied',
      'batch',
      'compile',
      'frames',
    ]);
  });

  it('Erststart: Prepare vor Scene-Mounted, Batch/Compile vor Frames', () => {
    expect(INITIAL_MILESTONES.map((m) => m.id)).toEqual([
      'shell',
      'save',
      'canvas-chunk',
      'world-module',
      'prepare',
      'scene-mounted',
      'batch',
      'compile',
      'first-frames',
    ]);
  });

  it('Phasen-Detail ist echter Zwischenschritt und wird bei Abschluss gelöscht', () => {
    let flow = createLoadingFlow('area', 'Erinnerungswald');
    flow = setPhaseDetail(flow, 'Textur leaf-litter (3/7)') ?? flow;
    expect(flow.phaseDetail).toBe('Textur leaf-litter (3/7)');
    // Gleiches Detail: gleiche Referenz (kein Re-Render).
    expect(setPhaseDetail(flow, 'Textur leaf-litter (3/7)')).toBe(flow);
    // Prozent bleibt Meilenstein-Anteil, Detail erfindet nichts.
    expect(loadingPercent(flow)).toBe(0);
    flow = completeMilestone(flow, 'prepare') ?? flow;
    expect(flow.phaseDetail).toBeNull();
    expect(setPhaseDetail(null, 'x')).toBeNull();
  });
});
