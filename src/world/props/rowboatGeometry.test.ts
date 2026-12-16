import { describe, expect, it } from 'vitest';
import {
  createRowboatHullGeometry,
  createRowboatStrakeGeometry,
  createRowboatTransomGeometry,
  ROWBOAT_BEAM,
  ROWBOAT_LENGTH,
  ROWBOAT_OAR_LENGTH,
  ROWBOAT_BOW_CLEAT,
  ROWBOAT_MOORING_POST,
  ROWBOAT_RIB_Z,
  ROWBOAT_SEAT_YAW,
  ROWBOAT_THWARTS,
  getRowboatMooringRopePoints,
  transformRowboatLocalToGroup,
  rowboatGunwalePoints,
  rowboatHalfBeamAt,
  rowboatHullPoint,
  rowboatKeelYAt,
  rowboatSheerYAt,
  rowboatStationAtZ,
} from './rowboatGeometry';

describe('Ruderboot-Rumpf (Punkt 10)', () => {
  it('echte Bootsform: breites Heck, breiteste Mitte, spitzer Bug', () => {
    const stern = rowboatHalfBeamAt(0);
    const mid = rowboatHalfBeamAt(0.45);
    const bow = rowboatHalfBeamAt(1);
    expect(mid).toBeCloseTo(ROWBOAT_BEAM / 2, 2);
    expect(stern).toBeGreaterThan(0.28);
    expect(stern).toBeLessThan(mid);
    expect(bow).toBeLessThan(0.05);
    // Bug verjüngt sich monoton.
    let prev = mid;
    for (let t = 0.5; t <= 1.001; t += 0.1) {
      const hb = rowboatHalfBeamAt(Math.min(1, t));
      expect(hb).toBeLessThanOrEqual(prev + 1e-9);
      prev = hb;
    }
  });

  it('Sheer steigt zu Bug/Heck, Kiel steigt zum Steven', () => {
    expect(rowboatSheerYAt(1)).toBeGreaterThan(rowboatSheerYAt(0.42));
    expect(rowboatSheerYAt(0)).toBeGreaterThan(rowboatSheerYAt(0.42));
    expect(rowboatKeelYAt(1)).toBeGreaterThan(0.1);
    expect(rowboatKeelYAt(0.4)).toBeLessThan(-0.1);
    // Rumpf taucht unter die Wasserlinie (y=0), Dollbord bleibt darüber.
    const mid = rowboatHullPoint(0.45, 0);
    const rail = rowboatHullPoint(0.45, 1);
    expect(mid.y).toBeLessThan(0);
    expect(rail.y).toBeGreaterThan(0.15);
  });

  it('Rumpf-Geometrie: endliche Punkte, echte Bootsmaße', () => {
    const geo = createRowboatHullGeometry();
    geo.computeBoundingBox();
    const box = geo.boundingBox!;
    expect(box.max.z - box.min.z).toBeCloseTo(ROWBOAT_LENGTH, 1);
    expect(box.max.x - box.min.x).toBeCloseTo(ROWBOAT_BEAM, 1);
    expect(box.max.y - box.min.y).toBeGreaterThan(0.35);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getX(i))).toBe(true);
      expect(Number.isFinite(pos.getY(i))).toBe(true);
      expect(Number.isFinite(pos.getZ(i))).toBe(true);
    }
    geo.dispose();
  });

  it('Plankenbänder und Heckspiegel sind gültige Geometrien', () => {
    for (const side of [-1, 1] as const) {
      const strake = createRowboatStrakeGeometry(side, 0.55, 0.78);
      expect(strake.getAttribute('position').count).toBeGreaterThan(10);
      strake.dispose();
    }
    const transom = createRowboatTransomGeometry();
    transom.computeBoundingBox();
    // Spiegel sitzt am Heck (z = -L/2) und ist schmaler als die Mitte.
    expect(transom.boundingBox!.min.z).toBeCloseTo(-ROWBOAT_LENGTH / 2, 2);
    expect(transom.boundingBox!.max.x - transom.boundingBox!.min.x).toBeLessThan(
      ROWBOAT_BEAM,
    );
    transom.dispose();
  });

  it('Duchten passen in den Rumpf, Spanten und Ruder sind plausibel', () => {
    for (const thwart of ROWBOAT_THWARTS) {
      const halfBeam = rowboatHalfBeamAt(rowboatStationAtZ(thwart.z));
      expect(thwart.width / 2).toBeLessThanOrEqual(halfBeam + 0.02);
      expect(thwart.topY).toBeLessThan(rowboatSheerYAt(rowboatStationAtZ(thwart.z)) + 0.05);
    }
    for (const z of ROWBOAT_RIB_Z) {
      expect(Math.abs(z)).toBeLessThan(ROWBOAT_LENGTH / 2);
    }
    expect(ROWBOAT_OAR_LENGTH).toBeGreaterThan(ROWBOAT_BEAM);
    const rail = rowboatGunwalePoints(1);
    expect(rail[0].z).toBeCloseTo(-ROWBOAT_LENGTH / 2, 2);
    expect(rail[rail.length - 1].z).toBeCloseTo(ROWBOAT_LENGTH / 2, 2);
  });
});

describe('Rumpf-UV-Maßstab (Paket D Texturen)', () => {
  it('u- und v-Achse sind weltmaßstäblich (keine gestreckte Maserung)', async () => {
    const { createRowboatHullGeometry, ROWBOAT_LENGTH, ROWBOAT_UV_TILE_METERS } =
      await import('./rowboatGeometry');
    const geo = createRowboatHullGeometry();
    const uv = geo.getAttribute('uv');
    let maxU = 0;
    let maxV = 0;
    for (let i = 0; i < uv.count; i++) {
      maxU = Math.max(maxU, uv.getX(i));
      maxV = Math.max(maxV, uv.getY(i));
    }
    // Längs: Bootslänge / Kachelgröße; quer: Bogenlänge / Kachel.
    expect(maxU).toBeCloseTo(ROWBOAT_LENGTH / ROWBOAT_UV_TILE_METERS, 5);
    expect(maxV).toBeCloseTo(1, 5);
    // Anisotropie der Texeldichte < 10 % (vorher ~60 %).
    const densityU = maxU / ROWBOAT_LENGTH;
    const densityV = maxV / 1.1;
    expect(Math.abs(densityU - densityV) / densityV).toBeLessThan(0.1);
    geo.dispose();
  });
});

describe('Ruderboot-Vertäuung', () => {
  it('Seil endet nach der Boot-Yaw exakt am Stegpfosten', async () => {
    const { INTERACTIVE_SEATS } = await import('./worldInteractionCatalog');
    const boatSeat = INTERACTIVE_SEATS.find((seat) => seat.kind === 'rowboat');
    expect(boatSeat?.seatYaw).toBe(ROWBOAT_SEAT_YAW);

    const points = getRowboatMooringRopePoints();
    expect(points[0]).toEqual(ROWBOAT_BOW_CLEAT);
    const endInGroup = transformRowboatLocalToGroup(points[points.length - 1]);
    expect(endInGroup.x).toBeCloseTo(ROWBOAT_MOORING_POST.x, 10);
    expect(endInGroup.z).toBeCloseTo(ROWBOAT_MOORING_POST.z, 10);
    expect(endInGroup.y).toBe(ROWBOAT_MOORING_POST.attachY);
    expect(ROWBOAT_MOORING_POST.attachY).toBeLessThan(
      ROWBOAT_MOORING_POST.centerY + ROWBOAT_MOORING_POST.height / 2,
    );

    // Durchhang unter der Sehne, aber über der Wasserlinie.
    const start = points[0];
    const end = points[points.length - 1];
    for (const point of points.slice(1, -1)) {
      const t = (point.x - start.x) / (end.x - start.x);
      const chordY = start.y + (end.y - start.y) * t;
      expect(point.y).toBeLessThan(chordY - 0.08);
      expect(point.y).toBeGreaterThan(0.12);
    }
  });
});
