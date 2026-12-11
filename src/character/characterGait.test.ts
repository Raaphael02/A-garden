import { describe, expect, it } from 'vitest';
import {
  ANKLE_Y,
  HIP_Y,
  SIT_PIVOT_COMPENSATION,
  ankleOffsetFromHip,
  createLegPose,
  createPelvisPose,
  createSitLegPose,
  crouchLegPose,
  easeBlend,
  gaitParamsForSpeed,
  sampleLegPose,
  samplePelvisPose,
  shapedStride,
  sitLegPose,
} from './characterGait';

const WALK = 1.65;
const JOG = 3.45;
const RUN = 5.4;

describe('gaitParamsForSpeed', () => {
  it('reduziert das Fußrutschen gegenüber der alten Kadenz deutlich', () => {
    // Alt: Kadenz 3,2+1,45v, Amplitude 0,58*min(1,22; v/3,45),
    // Beinlänge 0,405 -> Fußtempo-Anteil nur 24-34 %.
    for (const v of [WALK, JOG, RUN]) {
      expect(gaitParamsForSpeed(v).footSpeedRatio).toBeGreaterThan(0.55);
      expect(gaitParamsForSpeed(v).footSpeedRatio).toBeLessThan(0.85);
    }
  });

  it('Amplitude und Kadenz wachsen monoton und sind gedeckelt', () => {
    const speeds = [0.5, WALK, JOG, RUN, 9];
    for (let i = 1; i < speeds.length; i++) {
      const a = gaitParamsForSpeed(speeds[i - 1]);
      const b = gaitParamsForSpeed(speeds[i]);
      expect(b.amplitude).toBeGreaterThanOrEqual(a.amplitude);
      expect(b.cadence).toBeGreaterThanOrEqual(a.cadence);
    }
    expect(gaitParamsForSpeed(20).amplitude).toBeLessThanOrEqual(0.85);
    expect(gaitParamsForSpeed(20).cadence).toBeLessThanOrEqual(14.5);
  });

  it('Schrittlänge bleibt plausibel zur Beinlänge', () => {
    expect(gaitParamsForSpeed(WALK).stepLength).toBeGreaterThan(0.35);
    expect(gaitParamsForSpeed(RUN).stepLength).toBeLessThan(0.75);
  });
});

describe('shapedStride', () => {
  it('Extrema bleiben an den Fußaufsatz-Phasen π/2 und 3π/2', () => {
    expect(shapedStride(Math.PI / 2)).toBeCloseTo(1, 6);
    expect(shapedStride(Math.PI * 1.5)).toBeCloseTo(-1, 6);
    expect(shapedStride(0)).toBeCloseTo(0, 6);
  });

  it('Standphase ist gleichmäßiger als reiner Sinus', () => {
    // Ableitung an den Rändern der Standphase (links: 3π/2..π/2)
    // relativ zur Mitte: Sinus fällt auf 0, geformt bleibt > 0,3.
    const deriv = (p: number) =>
      (shapedStride(p + 0.001) - shapedStride(p - 0.001)) / 0.002;
    // Geschwindigkeitsverhältnis Viertel-/Mitten-Standphase näher
    // an 1 als beim Sinus (cos π/4 = 0,707): gleichmäßigeres Tempo.
    expect(deriv(Math.PI / 4) / deriv(0)).toBeGreaterThan(0.82);
    expect(deriv(0)).toBeLessThan(0.9);
  });
});

describe('sampleLegPose', () => {
  it('Beine exakt gegenphasig, Knie nie negativ (kein Überstrecken)', () => {
    const params = gaitParamsForSpeed(JOG);
    const left = createLegPose();
    const right = createLegPose();
    for (let i = 0; i < 64; i++) {
      const phase = (i / 64) * Math.PI * 2;
      sampleLegPose(phase, 1, params, left);
      sampleLegPose(phase, -1, params, right);
      expect(left.hip).toBeCloseTo(-right.hip, 5);
      expect(left.knee).toBeGreaterThanOrEqual(0);
      expect(right.knee).toBeGreaterThanOrEqual(0);
      expect(left.knee).toBeLessThanOrEqual(1.18);
    }
  });

  it('Kontaktphasen: linker Fuß vorn bei 3π/2, rechter bei π/2', () => {
    const params = gaitParamsForSpeed(WALK);
    const left = sampleLegPose(Math.PI * 1.5, 1, params, createLegPose());
    const right = sampleLegPose(Math.PI / 2, -1, params, createLegPose());
    expect(left.hip).toBeLessThan(-params.amplitude * 0.95);
    expect(right.hip).toBeLessThan(-params.amplitude * 0.95);
  });

  it('Sohle bleibt in der Standphase annähernd flach', () => {
    const params = gaitParamsForSpeed(JOG);
    // Mitte der linken Standphase: Phase 0.
    const mid = sampleLegPose(0, 1, params, createLegPose());
    const footPitch = mid.hip + mid.knee + mid.ankle;
    expect(Math.abs(footPitch)).toBeLessThan(0.06);
  });

  it('Knie flektiert in der Schwungphase stärker als im Stand', () => {
    const params = gaitParamsForSpeed(JOG);
    const swing = sampleLegPose(Math.PI, 1, params, createLegPose());
    const stance = sampleLegPose(0, 1, params, createLegPose());
    expect(swing.knee).toBeGreaterThan(stance.knee + 0.4);
    // Standknie ist nicht starr durchgestreckt (Belastungsantwort).
    const loading = sampleLegPose(
      Math.PI * 1.5 + 0.55,
      1,
      params,
      createLegPose(),
    );
    expect(loading.knee).toBeGreaterThan(0.05);
  });
});

describe('samplePelvisPose', () => {
  it('Becken senkt sich an den Extrema, hebt nie über Ruhelage', () => {
    const params = gaitParamsForSpeed(JOG);
    const out = createPelvisPose();
    for (let i = 0; i < 64; i++) {
      samplePelvisPose((i / 64) * Math.PI * 2, params, out);
      expect(out.dip).toBeGreaterThanOrEqual(0);
    }
    samplePelvisPose(Math.PI / 2, params, out);
    expect(out.dip).toBeCloseTo(params.pelvisDip, 6);
    samplePelvisPose(0, params, out);
    expect(out.dip).toBeCloseTo(0, 6);
  });

  it('Schultern rotieren gegen das Becken', () => {
    const params = gaitParamsForSpeed(JOG);
    const out = samplePelvisPose(Math.PI / 2, params, createPelvisPose());
    expect(Math.sign(out.yaw)).not.toBe(Math.sign(out.shoulderYaw));
  });
});

describe('crouchLegPose', () => {
  it('Füße bleiben bei jeder Hocktiefe flach unter der Hüfte', () => {
    for (const dip of [0, 0.02, 0.045, 0.07, 0.09]) {
      const pose = crouchLegPose(dip, createLegPose());
      const ankle = ankleOffsetFromHip(pose);
      // Fußgelenk exakt um dip tiefer als in Ruhelage, kein Z-Versatz.
      expect(ankle.y).toBeCloseTo(-(HIP_Y - dip - ANKLE_Y), 2);
      expect(Math.abs(ankle.z)).toBeLessThan(0.01);
      // Sohle flach.
      expect(pose.hip + pose.knee + pose.ankle).toBeCloseTo(0, 6);
      expect(pose.knee).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('sitLegPose', () => {
  it('niedriger Sitz: Sohlen erreichen den Boden statt einzusinken', () => {
    // Picknickkissen ~0,11 m, Deck-Kissen ~0,16 m Sitzhöhe.
    for (const seat of [0.11, 0.16, 0.19]) {
      const pose = sitLegPose(seat, createSitLegPose());
      const hipAboveGround = seat + 0.095;
      const ankle = ankleOffsetFromHip(pose);
      const soleAboveGround = hipAboveGround + ankle.y - ANKLE_Y;
      expect(soleAboveGround).toBeCloseTo(0, 3);
      expect(pose.dangling).toBe(0);
      // Sohle flach auf dem Boden.
      expect(pose.hip + pose.knee + pose.ankle).toBeCloseTo(0, 6);
    }
  });

  it('hoher Sitz: Beine baumeln, Knie stark flektiert', () => {
    const pose = sitLegPose(0.47, createSitLegPose()); // Gartenbank
    expect(pose.dangling).toBeGreaterThan(0.5);
    expect(pose.knee).toBeGreaterThan(1.2);
  });

  it('Knieflexion wächst monoton mit der Sitzhöhe', () => {
    let prev = -1;
    for (const seat of [0.08, 0.14, 0.2, 0.3, 0.47, 0.58]) {
      const pose = sitLegPose(seat, createSitLegPose());
      expect(pose.knee).toBeGreaterThanOrEqual(prev);
      prev = pose.knee;
    }
  });
});

describe('easeBlend / Sitz-Kompensation', () => {
  it('weiche Enden, monoton', () => {
    expect(easeBlend(0)).toBe(0);
    expect(easeBlend(1)).toBe(1);
    expect(easeBlend(0.5)).toBeCloseTo(0.5, 6);
    // Ableitung an den Enden ~0 (kein Posen-Pop).
    expect(easeBlend(0.01)).toBeLessThan(0.001);
    expect(1 - easeBlend(0.99)).toBeLessThan(0.001);
  });

  it('Hüfte bleibt beim Sitzen auf der geplanten Höhe', () => {
    // placementGeometry: Pivot -0,24, Hüfte lokal alt 0,44 -> +0,20
    // über Sitzpunkt. Neu: Pivot -0,24-Kompensation, Hüfte HIP_Y.
    const hipAboveSitPoint = -0.24 - SIT_PIVOT_COMPENSATION + HIP_Y;
    expect(hipAboveSitPoint).toBeCloseTo(0.2, 6);
  });
});
