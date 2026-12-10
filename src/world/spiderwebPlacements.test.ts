import { describe, expect, it } from 'vitest';
import type { AreaId } from '../storage/saveSchema';
import {
  SPIDERWEB_PLACEMENTS,
  buildSpiderwebDewPoints,
  buildSpiderwebSegments,
  getSpiderwebPlacementsForArea,
  resolveSpiderwebPlacement,
} from './spiderwebPlacements';
import {
  getAreaHeight,
  getWhisperingBrookBridgeLocal,
  WHISPERING_BROOK_BRIDGE_HALF_W,
} from './terrainMath';
import {
  distanceToHiddenSidePath,
  getHiddenSidePathsForArea,
} from './hiddenSidePaths';

const ALL_AREAS: AreaId[] = [
  'first-meadow',
  'memory-forest',
  'evening-field',
  'treehouse',
  'star-garden',
  'greenhouse',
  'secret-grove',
  'sunlit-glade',
  'whispering-brook',
];

const resolvedAll = SPIDERWEB_PLACEMENTS.map((p) =>
  resolveSpiderwebPlacement(p, getAreaHeight),
);

describe('spiderweb placements', () => {
  it('is sparse: at most two webs per area, every area covered once', () => {
    for (const areaId of ALL_AREAS) {
      const webs = getSpiderwebPlacementsForArea(areaId);
      expect(webs.length).toBeGreaterThanOrEqual(1);
      expect(webs.length).toBeLessThanOrEqual(2);
    }
    expect(SPIDERWEB_PLACEMENTS.length).toBeLessThanOrEqual(ALL_AREAS.length + 1);
    const ids = SPIDERWEB_PLACEMENTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('anchors every web at three named real structures', () => {
    for (const placement of SPIDERWEB_PLACEMENTS) {
      expect(placement.structure.length).toBeGreaterThan(10);
      expect(placement.anchors.length).toBeGreaterThanOrEqual(3);
      for (const a of placement.anchors) {
        expect(a.label.length).toBeGreaterThan(3);
        // Anker nahe am Netz (Rahmenfaden, kein Fern-Anker ins Leere)
        // und nicht im Netzzentrum.
        const dist = Math.hypot(
          a.x - placement.center.x,
          a.y - placement.center.y,
          a.z - placement.center.z,
        );
        expect(dist).toBeGreaterThan(placement.radius * 0.5);
        expect(dist).toBeLessThan(placement.radius + 0.45);
      }
    }
  });

  it('keeps webs small and site-sized', () => {
    for (const placement of SPIDERWEB_PLACEMENTS) {
      expect(placement.radius).toBeGreaterThanOrEqual(0.1);
      expect(placement.radius).toBeLessThanOrEqual(0.26);
      expect(placement.spokes).toBeGreaterThanOrEqual(7);
      expect(placement.rings).toBeGreaterThanOrEqual(3);
      expect(placement.rings).toBeLessThanOrEqual(5);
    }
  });

  it('runs a frame thread to every exact anchor point', () => {
    for (const resolved of resolvedAll) {
      const segments = buildSpiderwebSegments(resolved);
      for (const a of resolved.anchors) {
        const hit = segments.some(
          ([, end]) =>
            Math.abs(end.x - a.x) < 1e-9 &&
            Math.abs(end.y - a.y) < 1e-9 &&
            Math.abs(end.z - a.z) < 1e-9,
        );
        expect(hit).toBe(true);
      }
      // Radialfäden + Spiralen + Rahmenfäden sind alle vorhanden.
      expect(segments.length).toBeGreaterThan(
        resolved.placement.spokes + resolved.anchors.length,
      );
    }
  });

  it('puts dew only on dew sites and on thread crossings', () => {
    for (const resolved of resolvedAll) {
      const points = buildSpiderwebDewPoints(resolved);
      if (!resolved.placement.dew) {
        expect(points).toEqual([]);
        expect(resolved.placement.dewCount).toBe(0);
      } else {
        expect(points.length).toBe(resolved.placement.dewCount);
        expect(points.length).toBeLessThanOrEqual(14);
        for (const point of points) {
          const dist = Math.hypot(
            point.x - resolved.center.x,
            point.y - resolved.center.y,
            point.z - resolved.center.z,
          );
          expect(dist).toBeLessThanOrEqual(resolved.placement.radius + 1e-9);
        }
      }
    }
    // Unter Deck / trockener Aussichtspunkt / Sternengarten: kein Tau.
    const noDew = SPIDERWEB_PLACEMENTS.filter((p) => !p.dew).map((p) => p.areaId);
    expect(noDew).toContain('treehouse');
    expect(noDew).toContain('sunlit-glade');
    expect(noDew).toContain('star-garden');
  });

  it('keeps web centers off paths', () => {
    for (const resolved of resolvedAll) {
      const { placement, center } = resolved;
      // Versteckte Nebenwege: Zentrum außerhalb des Pfadkorridors.
      for (const spec of getHiddenSidePathsForArea(placement.areaId)) {
        expect(distanceToHiddenSidePath(spec, center.x, center.z)).toBeGreaterThan(
          spec.halfWidth + placement.radius,
        );
      }
      if (placement.areaId === 'first-meadow') {
        // Hauptweg-Korridor wie in placementValidation.isNearPathCorridor.
        const inMainCorridor =
          center.x > -3.65 &&
          center.x < 1.0 &&
          center.z > -2.4 &&
          center.z < 9.3 &&
          Math.abs(center.x - (-1.1 - (center.z - 2.0) * 0.22)) < 0.68;
        expect(inMainCorridor).toBe(false);
      }
      if (placement.areaId === 'whispering-brook') {
        // Unter der Brücke an der Außenseite, nicht über der Lauffläche.
        const local = getWhisperingBrookBridgeLocal(center.x, center.z);
        expect(Math.abs(local.localZ)).toBeGreaterThan(
          WHISPERING_BROOK_BRIDGE_HALF_W,
        );
      }
      if (placement.areaId === 'evening-field') {
        // Pergola-Netz hängt hoch an der Rückseite des Pfostens,
        // nicht im Durchgang (Pfosten bei x=±1,8, Durchgang dazwischen
        // auf Kopfhöhe frei: Netz-Unterkante über 1,9 m).
        expect(center.y - getAreaHeight('evening-field', -1.8, -3.8)).toBeGreaterThan(1.9);
      }
    }
  });

  it('resolves terrain bases against the structure reference point', () => {
    for (const resolved of resolvedAll) {
      expect(Number.isFinite(resolved.center.y)).toBe(true);
      // Netze hängen an Strukturen über dem Boden, nie im Boden.
      const ground = getAreaHeight(
        resolved.placement.areaId,
        resolved.center.x,
        resolved.center.z,
      );
      expect(resolved.center.y).toBeGreaterThan(ground + 0.25);
    }
  });
});
