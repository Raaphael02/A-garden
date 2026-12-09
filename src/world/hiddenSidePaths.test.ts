import { describe, expect, it } from 'vitest';
import {
  distanceToHiddenSidePath,
  getHiddenSidePathDestination,
  getHiddenSidePathFeaturePosition,
  getHiddenSidePathProps,
  HIDDEN_SIDE_PATHS,
  type HiddenSidePathPoint,
  type HiddenSidePathSpec,
} from './hiddenSidePaths';
import { checkPlantPlacement } from './placementValidation';
import { INTERACTIVE_INSPECTABLES } from './props/worldInteractionCatalog';
import { getAreaHeight } from './terrainMath';
import {
  CHARACTER_COLLIDER_RADIUS,
  resolveCharacterWorldCollision,
} from './worldCollision';

/**
 * Läuft die Wegpunkt-Polylinie in kleinen Schritten ab (wie die Figur
 * im Spiel: Zielposition -> Kollisionsauflösung) und gibt die größte
 * Abweichung zwischen gewünschter und aufgelöster Position zurück.
 * Eine unsichtbare Wand auf dem Pfad würde hier als große Abweichung
 * bzw. als Nicht-Erreichen des Ziels auffallen.
 */
function walkPolyline(
  spec: HiddenSidePathSpec,
  points: HiddenSidePathPoint[],
): { maxDeviation: number; end: HiddenSidePathPoint; maxHeightStep: number } {
  let pos = { ...points[0] };
  let maxDeviation = 0;
  let maxHeightStep = 0;
  let prevHeight = getAreaHeight(spec.areaId, pos.x, pos.z);
  for (let s = 1; s < points.length; s++) {
    const target = points[s];
    for (let step = 0; step < 400; step++) {
      const dx = target.x - pos.x;
      const dz = target.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.02) break;
      const stride = Math.min(0.09, dist);
      const wantX = pos.x + (dx / dist) * stride;
      const wantZ = pos.z + (dz / dist) * stride;
      const out = { x: 0, z: 0 };
      resolveCharacterWorldCollision(spec.areaId, wantX, wantZ, [], out);
      maxDeviation = Math.max(
        maxDeviation,
        Math.hypot(out.x - wantX, out.z - wantZ),
      );
      const height = getAreaHeight(spec.areaId, out.x, out.z);
      maxHeightStep = Math.max(maxHeightStep, Math.abs(height - prevHeight));
      prevHeight = height;
      pos = out;
    }
    expect(
      Math.hypot(pos.x - target.x, pos.z - target.z),
      `${spec.id}: Wegpunkt ${s} erreichbar`,
    ).toBeLessThan(0.1);
  }
  return { maxDeviation, end: pos, maxHeightStep };
}

describe('hidden side paths', () => {
  it('defines one side path each for memory-forest, evening-field and secret-grove', () => {
    expect(HIDDEN_SIDE_PATHS.map((p) => p.areaId).sort()).toEqual([
      'evening-field',
      'memory-forest',
      'secret-grove',
    ]);
  });

  for (const spec of HIDDEN_SIDE_PATHS) {
    describe(spec.id, () => {
      it('is walkable from the entrance to the destination without invisible walls', () => {
        const { maxDeviation, end } = walkPolyline(spec, spec.waypoints);
        expect(maxDeviation).toBeLessThan(0.05);
        const dest = getHiddenSidePathDestination(spec);
        expect(Math.hypot(end.x - dest.x, end.z - dest.z)).toBeLessThan(0.1);
      });

      it('is walkable back from the destination to the entrance (no trap)', () => {
        const reversed = [...spec.waypoints].reverse();
        const { maxDeviation, end } = walkPolyline(spec, reversed);
        expect(maxDeviation).toBeLessThan(0.05);
        const start = spec.waypoints[0];
        expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeLessThan(0.1);
      });

      it('has no terrain cliff or hole along the path', () => {
        // 9-cm-Schritte: Höhendifferenz pro Schritt bleibt klein, die
        // Figur folgt getAreaHeight also ohne Stufe/Absturz.
        const { maxHeightStep } = walkPolyline(spec, spec.waypoints);
        expect(maxHeightStep).toBeLessThan(0.12);
      });

      it('keeps the full path corridor free of solid props', () => {
        for (const prop of getHiddenSidePathProps(spec)) {
          if (prop.colliderRadius <= 0 || prop.kind === 'feature') continue;
          const dist = distanceToHiddenSidePath(spec, prop.x, prop.z);
          expect(
            dist,
            `${prop.id} (${prop.kind}) ragt in den Pfadkorridor`,
          ).toBeGreaterThanOrEqual(
            spec.halfWidth + prop.colliderRadius + CHARACTER_COLLIDER_RADIUS - 0.02,
          );
        }
      });

      it('leaves the destination clearing centre free to stand in', () => {
        const dest = getHiddenSidePathDestination(spec);
        const out = { x: 0, z: 0 };
        resolveCharacterWorldCollision(spec.areaId, dest.x, dest.z, [], out);
        expect(Math.hypot(out.x - dest.x, out.z - dest.z)).toBeLessThan(0.05);
      });

      it('stays inside the walkable area radius', () => {
        for (const p of spec.waypoints) {
          expect(Math.hypot(p.x, p.z)).toBeLessThan(24);
        }
      });
    });
  }

  it('keeps planting off the side-path corridors and clearings', () => {
    for (const spec of HIDDEN_SIDE_PATHS) {
      const mid = spec.waypoints[1];
      expect(
        checkPlantPlacement(mid.x, mid.z, [], [], spec.areaId).valid,
        `${spec.id}: Pfadkorridor`,
      ).toBe(false);
      const dest = getHiddenSidePathDestination(spec);
      expect(
        checkPlantPlacement(dest.x, dest.z, [], [], spec.areaId).valid,
        `${spec.id}: Ziel-Lichtung`,
      ).toBe(false);
    }
  });

  it('anchors the fern-niche inspectable secret at the path feature', () => {
    const spec = HIDDEN_SIDE_PATHS.find((p) => p.id === 'sidepath-mf-fern-niche')!;
    const feature = getHiddenSidePathFeaturePosition(spec);
    const inspectable = INTERACTIVE_INSPECTABLES.find(
      (i) => i.id === 'inspect-mf-fern-niche',
    );
    expect(inspectable).toBeDefined();
    expect(inspectable!.areaId).toBe('memory-forest');
    expect(inspectable!.isSecret).toBe(true);
    expect(inspectable!.x).toBeCloseTo(feature.x, 6);
    expect(inspectable!.z).toBeCloseTo(feature.z, 6);
    // Von der Lichtungsmitte aus in Interaktionsreichweite (Standard 1.9).
    const dest = getHiddenSidePathDestination(spec);
    expect(Math.hypot(feature.x - dest.x, feature.z - dest.z)).toBeLessThan(
      inspectable!.radius ?? 1.9,
    );
  });
});
