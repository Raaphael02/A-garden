import { describe, expect, it } from 'vitest';
import {
  buildDprLadder,
  createAdaptiveDprState,
  currentAdaptiveDpr,
  stepAdaptiveDpr,
  type AdaptiveDprState,
} from './adaptiveQuality';

/** Simuliert `seconds` Spielzeit mit konstanter Framezeit. */
function runFrames(
  state: AdaptiveDprState,
  frameMs: number,
  seconds: number,
  cpuMs?: number,
): number {
  const frames = Math.round((seconds * 1000) / frameMs);
  let dpr = currentAdaptiveDpr(state);
  for (let i = 0; i < frames; i++) {
    dpr = stepAdaptiveDpr(state, frameMs, cpuMs);
  }
  return dpr;
}

describe('buildDprLadder', () => {
  it('builds the mobile ladder from the DPR cap 2', () => {
    expect(buildDprLadder(2)).toEqual([2, 1.76, 1.52, 1.3]);
  });

  it('floors the ladder at 1.0 (never below CSS resolution)', () => {
    expect(buildDprLadder(1.35)).toEqual([1.35, 1.188, 1.026, 1]);
  });

  it('keeps native resolution single-step at DPR 1', () => {
    expect(buildDprLadder(1)).toEqual([1]);
  });

  it('keeps a single step at or below the floor', () => {
    expect(buildDprLadder(0.75)).toEqual([0.75]);
    expect(buildDprLadder(0.5)).toEqual([0.5]);
    expect(buildDprLadder(Number.NaN)).toEqual([1]);
  });
});

describe('stepAdaptiveDpr', () => {
  it('starts at full resolution and ignores the warmup phase', () => {
    const state = createAdaptiveDprState(1.35);
    // Selbst durchgehend langsame Frames senken in der Anlaufphase nicht ab.
    expect(runFrames(state, 33, 1.4)).toBe(1.35);
    expect(state.index).toBe(0);
  });

  it('steps down after sustained slow frames, then cools down', () => {
    const state = createAdaptiveDprState(1.35);
    runFrames(state, 16.7, 2); // Anlauf + stabil
    // ~30 fps: nach der Mindestdauer genau eine Stufe runter …
    expect(runFrames(state, 33, 2)).toBe(1.188);
    expect(state.index).toBe(1);
    // … und in der Abkühlzeit keine zweite Stufe, obwohl es langsam bleibt.
    expect(runFrames(state, 33, 1)).toBe(1.188);
    expect(state.index).toBe(1);
    // Bleibt es danach weiter langsam, folgt die nächste Stufe.
    expect(runFrames(state, 33, 2.5)).toBe(1.026);
    expect(state.index).toBe(2);
  });

  it('does not step down for a single frame spike', () => {
    const state = createAdaptiveDprState(1.35);
    runFrames(state, 16.7, 3);
    stepAdaptiveDpr(state, 250); // Tab-Wechsel / GC-Spitze
    expect(runFrames(state, 16.7, 3)).toBe(1.35);
    expect(state.index).toBe(0);
  });

  it('holds position inside the hysteresis band', () => {
    const state = createAdaptiveDprState(1.35);
    state.index = 1;
    // 18 ms liegt zwischen Stabil- und Langsam-Schwelle: kein Pendeln.
    expect(runFrames(state, 18, 20)).toBe(1.188);
    expect(state.index).toBe(1);
  });

  it('steps back up after a long stable phase at 60 fps', () => {
    const state = createAdaptiveDprState(1.35);
    state.index = 2;
    // Vsync-gebundene 16,7 ms müssen für das Anheben genügen.
    expect(runFrames(state, 16.7, 7)).toBe(1.188);
    expect(state.index).toBe(1);
  });

  it('never steps below the ladder floor', () => {
    const state = createAdaptiveDprState(1);
    expect(runFrames(state, 40, 60)).toBe(1);
    expect(state.index).toBe(state.ladder.length - 1);
  });

  it('backs off after a failed up-probe instead of oscillating', () => {
    const state = createAdaptiveDprState(1.35);
    state.index = 1;
    // Stabile Phase -> Probe nach oben …
    expect(runFrames(state, 16.7, 7)).toBe(1.35);
    // … die sofort wieder zu langsam ist -> zurück auf die Stufe.
    expect(runFrames(state, 33, 2)).toBe(1.188);
    // Trotz erneut stabiler Frames keine sofortige neue Probe (Backoff).
    expect(runFrames(state, 16.7, 12)).toBe(1.188);
    expect(state.index).toBe(1);
    // Erst nach Ablauf des Backoffs plus Stabilphase wird wieder probiert.
    expect(runFrames(state, 16.7, 30)).toBe(1.35);
    expect(state.index).toBe(0);
  });

  it('ignores invalid frame times', () => {
    const state = createAdaptiveDprState(1.35);
    expect(stepAdaptiveDpr(state, 0)).toBe(1.35);
    expect(stepAdaptiveDpr(state, -5)).toBe(1.35);
    expect(stepAdaptiveDpr(state, Number.NaN)).toBe(1.35);
    expect(stepAdaptiveDpr(state, Number.POSITIVE_INFINITY)).toBe(1.35);
    expect(state.elapsedSec).toBe(0);
  });
});

describe('Low-End-Leiter und Erholung nach Transienten', () => {
  it('baut die Low-End-Leiter 1,25 → 0,8', () => {
    expect(buildDprLadder(1.25, 0.8)).toEqual([1.25, 1.1, 0.95, 0.813]);
  });

  it('hängt nach einem transienten Einbruch nicht dauerhaft unten', () => {
    const state = createAdaptiveDprState(2);
    const run = (frameMs: number, seconds: number) => {
      let dpr = currentAdaptiveDpr(state);
      const frames = Math.round((seconds * 1000) / frameMs);
      for (let i = 0; i < frames; i += 1) {
        dpr = stepAdaptiveDpr(state, frameMs);
      }
      return dpr;
    };
    run(16.7, 3);
    // Transient: 3 s schwere Frames senken die Stufe.
    const dipped = run(30, 3);
    expect(dipped).toBeLessThan(2);
    // Danach stabil 60 fps: Leiter steigt wieder bis zum Maximum.
    const recovered = run(16.7, 30);
    expect(recovered).toBe(2);
  });
});

describe('Severe-EMA-Beschleunigung und Low-Start (27.12.2026)', () => {
  it('Low-Leiter mit Start 1,0: Startstufe in der Leiter, Deckel bleibt', () => {
    expect(buildDprLadder(1.25, 0.8, 1)).toEqual([1.25, 1.1, 1, 0.95, 0.813]);
    const state = createAdaptiveDprState(1.25, 0.8, 1);
    expect(currentAdaptiveDpr(state)).toBe(1);
    expect(state.index).toBe(2);
  });

  it('bei ~15 fps (66 ms) in wenigen Sekunden am Boden statt ~11 s', () => {
    const state = createAdaptiveDprState(1.25, 0.8, 1);
    // Warmup 1,5 s + Sustain 0,6 s + Doppelstufe -> Boden.
    const dpr = runFrames(state, 66, 3);
    expect(dpr).toBe(0.813);
    expect(state.index).toBe(state.ladder.length - 1);
  });

  it('vom Deckel (ohne Startstufe) ebenfalls schnell am Boden', () => {
    const state = createAdaptiveDprState(1.25, 0.8);
    expect(runFrames(state, 66, 4)).toBe(0.813);
  });

  it('Timer laufen in echter Zeit, nicht in gekappter', () => {
    const state = createAdaptiveDprState(1.35);
    runFrames(state, 200, 1); // 5 Frames à 200 ms = 1 s real
    expect(state.elapsedSec).toBeCloseTo(1, 5);
    // EMA-Eingang bleibt gekappt: EMA nähert sich 50, nicht 200.
    expect(state.emaMs).not.toBeNull();
    expect(state.emaMs as number).toBeLessThanOrEqual(50);
  });

  it('einzelne 250-ms-Spitze senkt trotz echter Timerzeit nicht ab', () => {
    const state = createAdaptiveDprState(1.25, 0.8, 1);
    runFrames(state, 16.7, 3);
    stepAdaptiveDpr(state, 250);
    expect(runFrames(state, 16.7, 3)).toBe(1);
    expect(state.index).toBe(2);
  });

  it('normale Langsamkeit (33 ms) behält Einzelstufe + 2,5-s-Cooldown', () => {
    const state = createAdaptiveDprState(1.35);
    runFrames(state, 16.7, 2);
    expect(runFrames(state, 33, 2)).toBe(1.188); // genau eine Stufe
    expect(state.index).toBe(1);
    // Cooldown unverändert: 1 s später noch keine zweite Stufe.
    expect(runFrames(state, 33, 1)).toBe(1.188);
    expect(state.index).toBe(1);
  });

  it('Low-Start erholt sich bei stabilen Frames bis zum Deckel', () => {
    const state = createAdaptiveDprState(1.25, 0.8, 1);
    expect(runFrames(state, 16.7, 40)).toBe(1.25);
    expect(state.index).toBe(0);
  });
});

describe('CPU-Bindung (Perf-Pass 5, Low)', () => {
  // Low-Leiter [1,25, 1,1, 1,0, 0,95, 0,813], Startindex 2.
  it('senkt einmal unter Start, erholt sich dann und pendelt nicht', () => {
    const state = createAdaptiveDprState(1.25, 0.8, 1.0);
    // Messfall star-garden: Frame 38 ms, CPU 31 ms (Anteil 0,82).
    runFrames(state, 38, 20, 31);
    // Erholungs-Probe zurück auf Startstufe, nie Boden.
    expect(state.index).toBe(2);
    expect(currentAdaptiveDpr(state)).toBe(1.0);
    // Weiter CPU-gebunden langsam: Latch hält die Startstufe.
    runFrames(state, 38, 30, 31);
    expect(state.index).toBe(2);
  });

  it('GPU-gebunden (CPU-Anteil klein) senkt wie bisher bis zum Boden', () => {
    const state = createAdaptiveDprState(1.25, 0.8, 1.0);
    runFrames(state, 38, 30, 10);
    expect(currentAdaptiveDpr(state)).toBe(0.813);
  });

  it('nimmt die Erholungs-Probe bei deutlicher Verschlechterung zurück', () => {
    const state = createAdaptiveDprState(1.25, 0.8, 1.0);
    state.index = 4; // Boden
    runFrames(state, 38, 12, 31);
    expect(state.index).toBe(3); // Probe: eine Stufe rauf
    // Frame-EMA steigt deutlich über Probe-Niveau: Rücknahme.
    runFrames(state, 55, 6, 31);
    expect(state.index).toBe(4);
    expect(state.upBlockedSec).toBeGreaterThan(0);
    // Backoff: keine sofortige neue Probe.
    runFrames(state, 38, 8, 31);
    expect(state.index).toBe(4);
  });

  it('ignoriert ungültige CPU-Werte (altes Verhalten)', () => {
    const state = createAdaptiveDprState(1.25, 0.8, 1.0);
    runFrames(state, 38, 30, Number.NaN);
    expect(currentAdaptiveDpr(state)).toBe(0.813);
  });
});
