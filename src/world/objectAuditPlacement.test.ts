import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  EXPANDED_AREA_BENCHES,
  EXPANDED_AREA_BIRDHOUSES,
  EXPANDED_AREA_LANTERNS,
  EXPANDED_AREA_SHRUBS,
} from './areas/expandedAreaPropLayout';
import {
  FIRST_MEADOW_BUSHES,
  FIRST_MEADOW_LANTERNS,
  FIRST_MEADOW_TREES,
} from './props/firstMeadowPropLayout';
import {
  INTERACTIVE_GATHER_SPOTS,
  INTERACTIVE_INSPECTABLES,
  INTERACTIVE_LIGHTS,
  INTERACTIVE_MECHANISMS,
  INTERACTIVE_OPENABLES,
  INTERACTIVE_PICKUPS,
  INTERACTIVE_SEATS,
} from './props/worldInteractionCatalog';
import {
  MEMORY_FOREST_TREES,
  SUNLIT_GLADE_BIRCHES,
  WHISPERING_BROOK_TREES,
} from './sceneryTreeLayout';
import { DECORATION_LIST } from '../editor/decorationCatalog';
import { getAreaHeight } from './terrainMath';
import {
  buildSlattedBenchSpec,
  footingForGroundRelY,
  localToWorldXZ,
} from './props/objectAuditSpecs';
import { SEAT_SURFACE_Y } from './placementGeometry';

/**
 * Paket D – Globaler Objekt-Audit (Platzierung): Sichert die im Audit
 * gefundenen und behobenen Fehler gegen Regression:
 * - Laternen standen in Mechanismus-Modellen (d = 0,28–0,45 m)
 * - Bankbeine schwebten am Hang (bis 14 cm)
 * - Katalog-IDs / Deko-Modelle ohne Renderer (unsichtbare Objekte)
 */

interface Placed {
  id: string;
  areaId: string;
  x: number;
  z: number;
  kind: string;
}

const catalogObjects: Placed[] = [
  ...INTERACTIVE_LIGHTS.map((o) => ({ id: o.id, areaId: o.areaId, x: o.x, z: o.z, kind: 'light' })),
  ...INTERACTIVE_OPENABLES.map((o) => ({ id: o.id, areaId: o.areaId, x: o.x, z: o.z, kind: 'openable' })),
  ...INTERACTIVE_MECHANISMS.map((o) => ({ id: o.id, areaId: o.areaId, x: o.x, z: o.z, kind: 'mechanism' })),
  ...INTERACTIVE_SEATS.map((o) => ({ id: o.id, areaId: o.areaId, x: o.seatX, z: o.seatZ, kind: 'seat' })),
  ...INTERACTIVE_GATHER_SPOTS.map((o) => ({ id: o.id, areaId: o.areaId, x: o.x, z: o.z, kind: 'gather' })),
  ...INTERACTIVE_PICKUPS.map((o) => ({ id: o.id, areaId: o.areaId, x: o.defaultX, z: o.defaultZ, kind: 'pickup' })),
  ...INTERACTIVE_INSPECTABLES.map((o) => ({ id: o.id, areaId: o.areaId, x: o.x, z: o.z, kind: 'inspectable' })),
];

const expandedProps: Placed[] = [
  ...EXPANDED_AREA_BENCHES.map((o) => ({ id: o.id, areaId: o.areaId, x: o.x, z: o.z, kind: 'bench' })),
  ...EXPANDED_AREA_LANTERNS.map((o) => ({ id: o.id, areaId: o.areaId, x: o.x, z: o.z, kind: 'lantern' })),
  ...EXPANDED_AREA_BIRDHOUSES.map((o) => ({ id: o.id, areaId: o.areaId, x: o.x, z: o.z, kind: 'birdhouse' })),
  ...EXPANDED_AREA_SHRUBS.map((o) => ({ id: o.id, areaId: o.areaId, x: o.x, z: o.z, kind: 'shrub' })),
];

const dist = (a: Placed, b: Placed) => Math.hypot(a.x - b.x, a.z - b.z);

describe('Objekt-Audit: keine Durchdringung von Deko und Interaktions-Objekten', () => {
  it('Expanded-Props stehen mindestens 0,55 m von Katalog-Objekten entfernt', () => {
    const violations: string[] = [];
    for (const prop of expandedProps) {
      for (const obj of catalogObjects) {
        if (prop.areaId !== obj.areaId) continue;
        const d = dist(prop, obj);
        if (d < 0.55) {
          violations.push(`${prop.kind} ${prop.id} vs ${obj.kind} ${obj.id}: ${d.toFixed(2)} m`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('Katalog-Objekte überlappen einander nicht (gleiche Area, d ≥ 0,45 m)', () => {
    const violations: string[] = [];
    for (let i = 0; i < catalogObjects.length; i++) {
      for (let j = i + 1; j < catalogObjects.length; j++) {
        const a = catalogObjects[i];
        const b = catalogObjects[j];
        if (a.areaId !== b.areaId) continue;
        const d = dist(a, b);
        if (d < 0.45) violations.push(`${a.id} vs ${b.id}: ${d.toFixed(2)} m`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('keine doppelten IDs im Interaktions-Katalog', () => {
    const ids = catalogObjects.map((o) => o.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });
});

describe('Objekt-Audit: Bankbeine erreichen das Gelände', () => {
  it('Fundament-Pads schließen jede Schwebe-Lücke der Expanded-Bänke', () => {
    const spec = buildSlattedBenchSpec({
      length: 1.4,
      depth: 0.44,
      seatTopY: SEAT_SURFACE_Y.expandedBench,
      withBackrest: true,
    });
    for (const bench of EXPANDED_AREA_BENCHES) {
      const y = getAreaHeight(bench.areaId, bench.x, bench.z) - 0.02;
      for (const [lx, lz] of spec.legFootprints) {
        const w = localToWorldXZ(bench.x, bench.z, bench.rotY, lx, lz);
        const groundRelY = getAreaHeight(bench.areaId, w.x, w.z) - y;
        const footing = footingForGroundRelY(groundRelY);
        // Pad-Unterkante liegt unter dem Gelände am Bein (kein Schweben),
        // Beinfuß (lokal 0) ist über Pad oder Gelände abgestützt.
        expect(footing.bottomY).toBeLessThanOrEqual(Math.min(0, groundRelY));
      }
    }
  });
});

describe('Objekt-Audit: Bäume überlappen keine Props', () => {
  it('Szenerie-Bäume stehen mindestens 1,0 m von Expanded-Props entfernt', () => {
    const treeSets = [
      { areaId: 'memory-forest', trees: MEMORY_FOREST_TREES },
      { areaId: 'sunlit-glade', trees: SUNLIT_GLADE_BIRCHES },
      { areaId: 'whispering-brook', trees: WHISPERING_BROOK_TREES },
    ] as const;
    const violations: string[] = [];
    for (const { areaId, trees } of treeSets) {
      for (const prop of expandedProps.filter((p) => p.areaId === areaId)) {
        for (const tree of trees) {
          const d = Math.hypot(prop.x - tree.x, prop.z - tree.z);
          if (d < 1.0) violations.push(`${prop.id} vs Baum (${tree.x.toFixed(1)},${tree.z.toFixed(1)}): ${d.toFixed(2)} m`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('Erste Wiese: Bäume/Büsche/Laternen ohne gegenseitige Durchdringung', () => {
    for (let i = 0; i < FIRST_MEADOW_TREES.length; i++) {
      for (let j = i + 1; j < FIRST_MEADOW_TREES.length; j++) {
        const a = FIRST_MEADOW_TREES[i];
        const b = FIRST_MEADOW_TREES[j];
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(2.0);
      }
    }
    for (const lantern of FIRST_MEADOW_LANTERNS) {
      for (const tree of FIRST_MEADOW_TREES) {
        expect(Math.hypot(lantern.x - tree.x, lantern.z - tree.z)).toBeGreaterThanOrEqual(1.0);
      }
    }
    expect(FIRST_MEADOW_BUSHES.length).toBeGreaterThan(0);
  });
});

describe('Objekt-Audit: jedes Katalog-Objekt hat ein Modell', () => {
  it('alle 18 Dekorationen haben einen Renderer-Zweig', () => {
    const src = readFileSync('src/editor/DecorationItem3D.tsx', 'utf8');
    for (const deco of DECORATION_LIST) {
      expect(src, `kein Modell für ${deco.id}`).toContain(`'${deco.id}'`);
      expect(deco.footprintRadius).toBeGreaterThan(0);
    }
    const ids = DECORATION_LIST.map((d) => d.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it('alle Sammelstellen-Arten und Pickup-Arten sind im Renderer abgedeckt', () => {
    const src = readFileSync(
      'src/world/props/WorldThemedDecorAndInteractions.tsx',
      'utf8',
    );
    // Sammelstellen laufen über das art-eigene GatherSpotModel
    expect(src).toContain('GatherSpotModel');
    for (const kind of ['porcelain-cup', 'brass-lantern', 'star-scroll', 'picnic-basket']) {
      expect(src).toContain(`'${kind}'`);
    }
  });
});
