import { afterEach, describe, expect, it } from 'vitest';
import type { AreaId, DecorationRecord } from '../storage/saveSchema';
import { useGameStore } from '../state/useGameStore';
import { AREA_PORTALS, getArrivalPoseFromPortal } from './areaConnections';
import {
  EXPANDED_AREA_BENCHES,
  getExpandedBenchReturnPosition,
} from './areas/expandedAreaPropLayout';
import { GARDEN_HOUSE_CENTER } from './gardenHouseLayout';
import {
  GREENHOUSE_ENTRANCE_HALF_ANGLE,
  GREENHOUSE_ENTRANCE_PHI,
  GREENHOUSE_GLASS_RADIUS,
  GREENHOUSE_VENT_POS,
} from './placementGeometry';
import { FIRST_MEADOW_TREES } from './props/firstMeadowPropLayout';
import {
  INTERACTIVE_GATHER_SPOTS,
  INTERACTIVE_INSPECTABLES,
  INTERACTIVE_LIGHTS,
  INTERACTIVE_MECHANISMS,
  INTERACTIVE_OPENABLES,
  INTERACTIVE_SEATS,
} from './props/worldInteractionCatalog';
import { TELEPORT_WAYPOINTS, resolveSafeTeleportPose } from './teleportCatalog';
import {
  GREENHOUSE_ENTRANCE_OBBS,
  GREENHOUSE_WALL_OBBS,
  GREENHOUSE_WALL_SEGMENT_COUNT,
  getAreaStaticCircleColliders,
  getAreaStaticObbColliders,
  resolveCharacterWorldCollision,
} from './worldCollision';

/**
 * Globaler Kollisions-Audit (Paket C): feste Hindernisse blockieren,
 * Begehbares bleibt offen, Spawn-/Ankunfts-/Aufsteh-Positionen liegen
 * in keinem Collider, Interaktionen bleiben erreichbar.
 */

const AREAS: AreaId[] = [
  'first-meadow',
  'memory-forest',
  'evening-field',
  'star-garden',
  'greenhouse',
  'treehouse',
  'secret-grove',
  'sunlit-glade',
  'whispering-brook',
];

interface ResolveOpts {
  doorOpen?: boolean;
  actorY?: number;
  prev?: { x: number; z: number };
  decorations?: DecorationRecord[];
}

function resolve(area: AreaId, x: number, z: number, opts: ResolveOpts = {}) {
  const out = { x: 0, z: 0 };
  resolveCharacterWorldCollision(
    area,
    x,
    z,
    opts.decorations ?? [],
    out,
    opts.doorOpen ?? false,
    'ground',
    opts.actorY,
    opts.prev,
  );
  return out;
}

function displacement(area: AreaId, x: number, z: number, opts: ResolveOpts = {}) {
  const out = resolve(area, x, z, opts);
  return Math.hypot(out.x - x, out.z - z);
}

/** Kleinschrittiges Laufen wie im Spiel (0,06 m je Schritt). */
function walk(
  area: AreaId,
  from: { x: number; z: number },
  to: { x: number; z: number },
  opts: ResolveOpts = {},
) {
  let pos = { ...from };
  for (let i = 0; i < 600; i++) {
    const dx = to.x - pos.x;
    const dz = to.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.03) break;
    const stride = Math.min(0.06, dist);
    const next = resolve(
      area,
      pos.x + (dx / dist) * stride,
      pos.z + (dz / dist) * stride,
      { ...opts, prev: pos },
    );
    if (Math.hypot(next.x - pos.x, next.z - pos.z) < 1e-6) break;
    pos = next;
  }
  return pos;
}

afterEach(() => {
  useGameStore.setState({ openedWorldObjects: {} });
});

describe('Gewächshaus-Wand (45 Segment-OBBs)', () => {
  it('hat 45 Segmente am Glasradius, Eingang ausgespart', () => {
    expect(GREENHOUSE_WALL_OBBS).toHaveLength(GREENHOUSE_WALL_SEGMENT_COUNT);
    expect(GREENHOUSE_WALL_SEGMENT_COUNT).toBe(45);
    for (const obb of GREENHOUSE_WALL_OBBS) {
      const r = Math.hypot(obb.x, obb.z);
      expect(r).toBeGreaterThan(GREENHOUSE_GLASS_RADIUS - 0.05);
      expect(r).toBeLessThan(GREENHOUSE_GLASS_RADIUS);
      let delta = Math.atan2(obb.z, obb.x) - GREENHOUSE_ENTRANCE_PHI;
      delta = Math.atan2(Math.sin(delta), Math.cos(delta));
      expect(Math.abs(delta)).toBeGreaterThan(GREENHOUSE_ENTRANCE_HALF_ANGLE);
    }
    expect(GREENHOUSE_ENTRANCE_OBBS).toHaveLength(4); // 2 Pfosten + 2 Flügel
  });

  it('blockiert von innen in jede Richtung außer dem Südeingang', () => {
    for (let deg = 0; deg < 360; deg += 7.5) {
      const a = (deg * Math.PI) / 180;
      const end = walk(
        'greenhouse',
        { x: 0, z: 0 },
        { x: Math.cos(a) * 14, z: Math.sin(a) * 14 },
      );
      const r = Math.hypot(end.x, end.z);
      if (deg >= 82.5 && deg <= 97.5) {
        expect(r, `Eingang ${deg}°`).toBeGreaterThan(10);
      } else {
        expect(r, `Wand ${deg}°`).toBeLessThan(8.0);
        expect(r, `Wand ${deg}°`).toBeGreaterThan(4.5);
      }
    }
  });

  it('blockiert von außen, Eingang ist von außen begehbar', () => {
    const north = walk(
      'greenhouse',
      { x: 0, z: -14 },
      { x: 0, z: 0 },
    );
    expect(Math.hypot(north.x, north.z)).toBeGreaterThan(7.5);
    const ventDir = Math.hypot(GREENHOUSE_VENT_POS.x, GREENHOUSE_VENT_POS.z);
    const vent = walk(
      'greenhouse',
      {
        x: (GREENHOUSE_VENT_POS.x / ventDir) * 14,
        z: (GREENHOUSE_VENT_POS.z / ventDir) * 14,
      },
      { x: 0, z: 0 },
    );
    expect(Math.hypot(vent.x, vent.z)).toBeGreaterThan(7.5);
    const entrance = walk(
      'greenhouse',
      { x: 0, z: 14 },
      { x: 0, z: 3.2 },
    );
    expect(Math.hypot(entrance.x, entrance.z - 3.2)).toBeLessThan(0.2);
  });

  it('Pfosten und offene Türflügel blockieren, Klappe ohne Beule', () => {
    expect(displacement('greenhouse', -1.38, 8.25)).toBeGreaterThan(0.2);
    expect(displacement('greenhouse', 1.38, 8.25)).toBeGreaterThan(0.2);
    // Flügelmitten (offen stehend, innen)
    expect(displacement('greenhouse', -1.16, 7.68)).toBeGreaterThan(0.15);
    expect(displacement('greenhouse', 1.16, 7.68)).toBeGreaterThan(0.15);
    // 0,55 m innen vor der Klappe: frei (kein Zusatz-Kreis in der Wand)
    const vl = Math.hypot(GREENHOUSE_VENT_POS.x, GREENHOUSE_VENT_POS.z);
    const ix = (GREENHOUSE_VENT_POS.x / vl) * (vl - 0.55);
    const iz = (GREENHOUSE_VENT_POS.z / vl) * (vl - 0.55);
    expect(displacement('greenhouse', ix, iz)).toBeLessThan(0.02);
    // Kräutertisch-Enden blockieren, Front ist erreichbar
    expect(displacement('greenhouse', 0.75, -5.8)).toBeGreaterThan(0.2);
    expect(displacement('greenhouse', 0, -5.05)).toBeLessThan(0.05);
  });
});

describe('Kein Tunneln bei großen Frame-Schritten', () => {
  it('Zaun: 0,44-m-Schritt mit Vorposition bleibt auf der Anlaufseite', () => {
    const nx = Math.sin(0.08);
    const nz = Math.cos(0.08);
    const start = { x: -13.1 - nx * 0.38, z: -3.2 - nz * 0.38 };
    const out = resolve(
      'first-meadow',
      start.x + nx * 0.44,
      start.z + nz * 0.44,
      { prev: start },
    );
    const side = (out.x + 13.1) * nx + (out.z + 3.2) * nz;
    expect(side).toBeLessThan(0);
  });

  it('Gewächshauswand: Sprint-Schritt von innen bleibt innen', () => {
    const start = { x: 7.75, z: 0 };
    const out = resolve('greenhouse', start.x + 0.44, 0, { prev: start });
    expect(Math.hypot(out.x, out.z)).toBeLessThan(8.0);
  });
});

describe('Tore dynamisch (Pfosten + Flügel)', () => {
  const gate = INTERACTIVE_OPENABLES.find((o) => o.id === 'open-fm-gate')!;

  it('geschlossen blockiert die Öffnung', () => {
    expect(displacement('first-meadow', gate.x, gate.z)).toBeGreaterThan(0.2);
  });

  it('offen ist die Öffnung frei, Pfosten und Flügel blockieren', () => {
    useGameStore.setState({ openedWorldObjects: { 'open-fm-gate': true } });
    expect(displacement('first-meadow', gate.x, gate.z)).toBeLessThan(0.05);
    for (const lx of [-0.78, 0.78]) {
      const x = gate.x + lx * Math.cos(gate.rotY);
      const z = gate.z - lx * Math.sin(gate.rotY);
      expect(displacement('first-meadow', x, z)).toBeGreaterThan(0.2);
    }
    const openRotY = gate.rotY + Math.PI * 0.48;
    const hingeX = gate.x - 0.7 * Math.cos(gate.rotY);
    const hingeZ = gate.z + 0.7 * Math.sin(gate.rotY);
    const leafX = hingeX + 0.69 * Math.cos(openRotY);
    const leafZ = hingeZ - 0.69 * Math.sin(openRotY);
    expect(displacement('first-meadow', leafX, leafZ)).toBeGreaterThan(0.15);
  });
});

describe('Bänke, Bäume, Möbel', () => {
  it('erweiterte Bänke: keine Luftwand vorne, Aufsteh-Position frei', () => {
    for (const bench of EXPANDED_AREA_BENCHES) {
      // Vorne-links (lokal -0,5|0,62): rechts stehen Teetisch bzw.
      // Nachbar-Props, die legitimerweise blockieren dürfen.
      // Bachbank: vorne ist der Kanal, dort gilt die Rückseite.
      const frontZ = bench.id === 'bench-whispering-brook' ? -0.62 : 0.62;
      const front = {
        x: bench.x - 0.5 * Math.cos(bench.rotY) + Math.sin(bench.rotY) * frontZ,
        z: bench.z + 0.5 * Math.sin(bench.rotY) + Math.cos(bench.rotY) * frontZ,
      };
      expect(
        displacement(bench.areaId, front.x, front.z),
        `${bench.id} front`,
      ).toBeLessThan(0.05);
      const ret = getExpandedBenchReturnPosition(bench);
      expect(
        displacement(bench.areaId, ret.x, ret.z),
        `${bench.id} return`,
      ).toBeLessThan(0.05);
      expect(
        displacement(bench.areaId, bench.x, bench.z),
        `${bench.id} seat blocked`,
      ).toBeGreaterThan(0.2);
    }
  });

  it('alle Bäume der ersten Wiese inkl. Außenring blockieren', () => {
    for (const tree of FIRST_MEADOW_TREES) {
      expect(
        displacement('first-meadow', tree.x, tree.z),
        tree.id,
      ).toBeGreaterThan(0.3);
    }
  });

  it('Sitz-Aufsteh-Positionen aller Katalog-Sitze sind frei', () => {
    for (const seat of INTERACTIVE_SEATS) {
      expect(
        displacement(seat.areaId, seat.returnX, seat.returnZ, {
          actorY: seat.absoluteY,
        }),
        seat.id,
      ).toBeLessThan(0.05);
    }
  });
});

describe('Spawn, Portal-Ankunft, Teleport', () => {
  it('alle Portal-Ankünfte liegen in keinem Collider', () => {
    for (const portal of AREA_PORTALS) {
      const arrival = getArrivalPoseFromPortal(portal.toArea, portal.fromArea);
      expect(arrival, `${portal.fromArea}->${portal.toArea}`).not.toBeNull();
      expect(
        displacement(portal.toArea, arrival!.x, arrival!.z, {
          actorY: arrival!.y,
        }),
        `${portal.fromArea}->${portal.toArea}`,
      ).toBeLessThan(0.05);
    }
  });

  it('Standard-Spawns sind frei', () => {
    const spawns: Array<[AreaId, number, number, number?]> = [
      ['first-meadow', 0.25, 4.15],
      ['memory-forest', 0.25, 3.4],
      ['evening-field', 0.25, 3.4],
      ['star-garden', 0, 3.6],
      ['greenhouse', 0, 3.2],
      ['treehouse', 0, 2.0, 2.25],
      ['secret-grove', -1.2, 2.6],
      ['sunlit-glade', -1.4, 4.2],
      ['whispering-brook', -4.2, 2.4],
    ];
    for (const [area, x, z, y] of spawns) {
      expect(displacement(area, x, z, { actorY: y }), area).toBeLessThan(0.05);
    }
  });

  it('Teleport landet kollisionsfrei nahe am Wegpunkt', () => {
    for (const wp of TELEPORT_WAYPOINTS) {
      const safe = resolveSafeTeleportPose(wp, []);
      const drift = Math.hypot(
        safe.x - wp.position[0],
        safe.z - wp.position[1],
      );
      expect(drift, wp.id).toBeLessThan(0.4);
      expect(displacement(wp.areaId, safe.x, safe.z), wp.id).toBeLessThan(0.05);
    }
  });
});

describe('Interaktionen erreichbar, keine unsichtbaren Kreise', () => {
  it('jeder Interaktionspunkt hat einen freien Standpunkt ≤1,3 m', () => {
    const points: Array<{
      id: string;
      areaId: AreaId;
      x: number;
      z: number;
      absoluteY?: number;
    }> = [
      ...INTERACTIVE_LIGHTS.filter((l) => !l.insideHouse),
      ...INTERACTIVE_OPENABLES.filter((o) => !o.insideHouse),
      ...INTERACTIVE_MECHANISMS,
      ...INTERACTIVE_INSPECTABLES.filter((i) => !i.insideHouse),
      ...INTERACTIVE_GATHER_SPOTS,
    ];
    for (const p of points) {
      let best = Infinity;
      for (let r = 0; r <= 1.3 && best === Infinity; r += 0.1) {
        const n = r === 0 ? 1 : 16;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          if (
            displacement(p.areaId, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, {
              actorY: p.absoluteY,
            }) < 0.02
          ) {
            best = r;
            break;
          }
        }
      }
      expect(best, p.id).toBeLessThanOrEqual(1.3);
    }
  });

  it('Deck-Lichter blockieren nicht den Boden, Bodenbrett/Shutter frei', () => {
    expect(displacement('treehouse', -2.35, -2.42, { actorY: 0 })).toBeLessThan(0.05);
    expect(
      displacement('treehouse', -2.35, -2.42, { actorY: 2.25 }),
    ).toBeGreaterThan(0.1);
    expect(
      displacement('treehouse', -0.65, -1.45, { actorY: 2.25 }),
    ).toBeLessThan(0.05);
    expect(
      displacement('treehouse', -2.35, -1.75, { actorY: 2.25 }),
    ).toBeLessThan(0.05);
  });
});

describe('Dekorationen dynamisch', () => {
  const deco = (over: Partial<DecorationRecord>): DecorationRecord => ({
    id: 'audit-deco',
    itemId: 'garden-lantern',
    areaId: 'first-meadow',
    position: [0, 0, 8],
    rotationY: 0,
    scale: 1,
    ...over,
  });

  it('Wand-Deko erzeugt keinen Bodenkreis', () => {
    expect(
      displacement('first-meadow', 0, 8, {
        decorations: [deco({ mountType: 'wall' })],
      }),
    ).toBeLessThan(0.02);
  });

  it('Skalierung wirkt auf den Collider-Radius', () => {
    const small = displacement('first-meadow', 0.65, 8, {
      decorations: [deco({ scale: 1 })],
    });
    const large = displacement('first-meadow', 0.65, 8, {
      decorations: [deco({ scale: 2 })],
    });
    expect(small).toBeLessThan(0.02);
    expect(large).toBeGreaterThan(0.1);
  });
});

describe('Begehbarkeit: Haus, Brücken, Treppe', () => {
  it('Gartenhaus-Tür: geschlossen blockiert, offen begehbar', () => {
    const doorX = GARDEN_HOUSE_CENTER.x - 1.3;
    const doorZ = GARDEN_HOUSE_CENTER.z + 2.0;
    const closed = walk(
      'first-meadow',
      { x: doorX, z: doorZ + 2.5 },
      { x: doorX, z: doorZ - 2.5 },
      { doorOpen: false },
    );
    expect(closed.z).toBeGreaterThan(doorZ);
    const open = walk(
      'first-meadow',
      { x: doorX, z: doorZ + 2.5 },
      { x: doorX, z: doorZ - 1.2 },
      { doorOpen: true },
    );
    expect(open.z).toBeLessThan(doorZ - 0.8);
  });

  it('Baumhaus-Deck: Geländer hält, Treppenöffnung lässt durch', () => {
    const rail = walk(
      'treehouse',
      { x: 0, z: 0 },
      { x: -8, z: 0 },
      { actorY: 2.25 },
    );
    expect(Math.hypot(rail.x, rail.z)).toBeLessThan(4.0);
    const stairs = walk(
      'treehouse',
      { x: 0.15, z: 2.0 },
      { x: 0.15, z: 8.0 },
      { actorY: 2.25 },
    );
    expect(stairs.z).toBeGreaterThan(7.5);
  });
});

describe('Collider-Registry (Struktur)', () => {
  it('alle Areas: endliche, positive Collider ohne exakte Duplikate', () => {
    for (const area of AREAS) {
      const circles = getAreaStaticCircleColliders(area);
      const obbs = getAreaStaticObbColliders(area);
      expect(circles.length + obbs.length, area).toBeGreaterThan(0);
      const seen = new Set<string>();
      for (const c of circles) {
        expect(Number.isFinite(c.x) && Number.isFinite(c.z), area).toBe(true);
        expect(c.radius, area).toBeGreaterThan(0);
        expect(c.radius, area).toBeLessThan(3.5);
        const key = `${c.x.toFixed(3)}|${c.z.toFixed(3)}|${c.radius.toFixed(3)}`;
        expect(seen.has(key), `${area} duplicate ${key}`).toBe(false);
        seen.add(key);
      }
      for (const o of obbs) {
        expect(o.halfWidth, area).toBeGreaterThan(0);
        expect(o.halfDepth, area).toBeGreaterThan(0);
        expect(Number.isFinite(o.rotY), area).toBe(true);
      }
    }
  });
});
