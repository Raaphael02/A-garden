import type { AreaId, DecorationRecord } from '../storage/saveSchema';
import {
  GARDEN_HOUSE_CENTER,
  getGardenHouseWalkSurfaceHeight,
} from './gardenHouseLayout';
import { getAreaHeight, getExpandedAreaWalkSurfaceHeight } from './terrainMath';
import { resolveCharacterWorldCollision } from './worldCollision';

export interface TeleportWaypoint {
  id: string;
  areaId: AreaId;
  name: string;
  subtitle: string;
  kind: 'area-hub' | 'landmark' | 'viewpoint';
  position: [number, number];
  yaw: number;
  showWaystone?: boolean;
}

export interface WorldMapNode {
  areaId: AreaId;
  xPct: number;
  yPct: number;
}

export const WORLD_MAP_NODES: ReadonlyArray<WorldMapNode> = [
  { areaId: 'star-garden', xPct: 50, yPct: 14 },
  { areaId: 'whispering-brook', xPct: 68, yPct: 28 },
  { areaId: 'secret-grove', xPct: 86, yPct: 24 },
  { areaId: 'memory-forest', xPct: 36, yPct: 35 },
  { areaId: 'treehouse', xPct: 14, yPct: 48 },
  { areaId: 'first-meadow', xPct: 42, yPct: 66 },
  { areaId: 'sunlit-glade', xPct: 68, yPct: 54 },
  { areaId: 'evening-field', xPct: 83, yPct: 75 },
  { areaId: 'greenhouse', xPct: 18, yPct: 84 },
];

export const WORLD_MAP_EDGES: ReadonlyArray<[AreaId, AreaId]> = [
  ['first-meadow', 'memory-forest'],
  ['first-meadow', 'sunlit-glade'],
  ['first-meadow', 'evening-field'],
  ['first-meadow', 'treehouse'],
  ['first-meadow', 'greenhouse'],
  ['memory-forest', 'star-garden'],
  ['memory-forest', 'treehouse'],
  ['memory-forest', 'whispering-brook'],
  ['memory-forest', 'secret-grove'],
  ['sunlit-glade', 'evening-field'],
  ['sunlit-glade', 'whispering-brook'],
  ['whispering-brook', 'secret-grove'],
  ['evening-field', 'star-garden'],
];

export const TELEPORT_WAYPOINTS: ReadonlyArray<TeleportWaypoint> = [
  // Erste Wiese
  {
    id: 'wp-meadow-center',
    areaId: 'first-meadow',
    name: 'Wiesenmitte',
    subtitle: 'Offene Blütenlichtung am Wegkreuz',
    kind: 'area-hub',
    // Wie der Spawn: (0,25|3,4) lag im Laternen-Collider.
    position: [0.25, 4.15],
    yaw: Math.PI,
    showWaystone: true,
  },
  {
    id: 'wp-meadow-pond',
    areaId: 'first-meadow',
    name: 'Seerosenteich',
    subtitle: 'Ruhiges Ufer mit Koi, Fröschen & Seerosen',
    kind: 'landmark',
    position: [1.9, -4.35],
    yaw: 0.82,
    showWaystone: true,
  },
  {
    id: 'wp-meadow-cottage',
    areaId: 'first-meadow',
    name: 'Gartenhaus-Veranda',
    subtitle: 'Vor der gemütlichen Hüttentür',
    kind: 'landmark',
    position: [-10.45, -2.55],
    yaw: -0.25,
    showWaystone: true,
  },
  {
    id: 'wp-meadow-sunhill',
    areaId: 'first-meadow',
    name: 'Sonnenhügel-Aussicht',
    subtitle: 'Weitblick über die äußere Wiese Richtung Sonnenlichtung',
    kind: 'viewpoint',
    position: [14.9, -13.1],
    yaw: 2.35,
    showWaystone: true,
  },
  {
    id: 'wp-meadow-picnic',
    areaId: 'first-meadow',
    name: 'Picknickplatz',
    subtitle: 'Sonnige Decke neben dem Picknickkorb',
    kind: 'viewpoint',
    position: [2.45, 2.25],
    yaw: Math.PI * 0.5,
  },

  // Erinnerungswald
  {
    id: 'wp-forest-clearing',
    areaId: 'memory-forest',
    name: 'Mooslichtung',
    subtitle: 'Sanftes Blätterdach im Waldinneren',
    kind: 'area-hub',
    position: [0.25, 3.4],
    yaw: Math.PI,
    showWaystone: true,
  },
  {
    id: 'wp-forest-stones',
    areaId: 'memory-forest',
    name: 'Alte Moossteine',
    subtitle: 'Stiller Platz zwischen alten Stämmen',
    kind: 'landmark',
    position: [-3.6, -2.8],
    yaw: 0.8,
    showWaystone: true,
  },
  {
    id: 'wp-forest-north',
    areaId: 'memory-forest',
    name: 'Nordwest-Ausblick',
    subtitle: 'Erhöhte Waldkuppe mit Blick auf das tiefe Farnmeer',
    kind: 'viewpoint',
    position: [-13.2, -13.6],
    yaw: 2.4,
    showWaystone: true,
  },

  // Abendfeld
  {
    id: 'wp-evening-hill',
    areaId: 'evening-field',
    name: 'Lavendelhügel',
    subtitle: 'Duftende Blütenreihen im Abendlicht',
    kind: 'area-hub',
    position: [0.25, 3.4],
    yaw: Math.PI,
    showWaystone: true,
  },
  {
    id: 'wp-evening-pergola',
    areaId: 'evening-field',
    name: 'Abend-Pergola',
    subtitle: 'Holzbogen mit warmem Ausblick',
    kind: 'landmark',
    position: [2.4, -3.2],
    yaw: -0.7,
    showWaystone: true,
  },
  {
    id: 'wp-evening-ridge',
    areaId: 'evening-field',
    name: 'Abendgrat-Kuppe',
    subtitle: 'Hohe Lavendelkuppe im goldenen Sonnenuntergang',
    kind: 'viewpoint',
    position: [13.8, -11.6],
    yaw: 2.2,
    showWaystone: true,
  },

  // Sonnenlichtung (NEU)
  {
    id: 'wp-glade-center',
    areaId: 'sunlit-glade',
    name: 'Birkenlichtung',
    subtitle: 'Warme Wildblumenwiese zwischen hellen Birken',
    kind: 'area-hub',
    position: [-1.4, 4.2],
    yaw: Math.PI,
    showWaystone: true,
  },
  {
    id: 'wp-glade-overlook',
    areaId: 'sunlit-glade',
    name: 'Talblick-Terrasse',
    subtitle: 'Erhöhtes Holzpodest über dem gesamten Wiesental',
    kind: 'viewpoint',
    position: [13.9, -9.2],
    yaw: 2.25,
    showWaystone: true,
  },

  // Flüsterbach (NEU)
  {
    id: 'wp-brook-bridge',
    areaId: 'whispering-brook',
    name: 'Moosbrücke am Bach',
    subtitle: 'Gewölbte Holzbrücke über dem klaren Waldbach',
    kind: 'area-hub',
    position: [-0.2, -0.45],
    yaw: -Math.PI * 0.45,
    showWaystone: true,
  },
  {
    id: 'wp-brook-waterfall',
    areaId: 'whispering-brook',
    name: 'Wasserfall-Grotte',
    subtitle: 'Schattiger Felsbogen am plätschernden Becken',
    kind: 'landmark',
    position: [10.4, -11.2],
    yaw: -0.75,
    showWaystone: true,
  },

  // Baumhaus
  {
    id: 'wp-treehouse-deck',
    areaId: 'treehouse',
    name: 'Baumhaus-Terrasse',
    subtitle: 'Warme Holzplattform unter dem Eichendach',
    kind: 'area-hub',
    position: [0.0, 2.0],
    yaw: Math.PI,
    showWaystone: true,
  },
  {
    id: 'wp-treehouse-view',
    areaId: 'treehouse',
    name: 'Laternen-Ausblick',
    subtitle: 'Ruhiger Platz am östlichen Geländer',
    kind: 'viewpoint',
    position: [2.2, -1.6],
    yaw: -0.8,
    showWaystone: true,
  },

  // Sternengarten
  {
    id: 'wp-star-basin',
    areaId: 'star-garden',
    name: 'Mondspiegel-Becken',
    subtitle: 'Steinterrasse am stillen Wasser',
    kind: 'area-hub',
    position: [0.0, 3.6],
    yaw: Math.PI,
    showWaystone: true,
  },
  {
    id: 'wp-star-terrace',
    areaId: 'star-garden',
    name: 'Sternen-Aussicht',
    subtitle: 'Ruhiger Blick auf das Spiegelbecken',
    kind: 'viewpoint',
    position: [-3.6, -3.0],
    yaw: 0.75,
    showWaystone: true,
  },

  // Gewächshaus
  {
    id: 'wp-greenhouse-entry',
    areaId: 'greenhouse',
    name: 'Glaskuppel-Eingang',
    subtitle: 'Warmer Wintergarten unter Schmiedeeisen',
    kind: 'area-hub',
    position: [0.0, 3.2],
    yaw: Math.PI,
    showWaystone: true,
  },
  {
    id: 'wp-greenhouse-bench',
    areaId: 'greenhouse',
    name: 'Sonnenbeet (Ost)',
    subtitle: 'Geschützte Beete nahe der Glaswand',
    kind: 'landmark',
    position: [3.1, -1.1],
    yaw: -1.1,
    showWaystone: true,
  },

  // Geheime Lichtung
  {
    id: 'wp-secret-spring',
    areaId: 'secret-grove',
    name: 'Mondstein-Quelle',
    subtitle: 'Klare Waldquelle mit Blütenblättern',
    kind: 'area-hub',
    position: [-1.2, 2.6],
    yaw: 2.5,
    showWaystone: true,
  },
  {
    id: 'wp-secret-blossom',
    areaId: 'secret-grove',
    name: 'Kirschblüten-Hang',
    subtitle: 'Verborgenes Plätzchen auf der östlichen Blütenanhöhe',
    kind: 'viewpoint',
    position: [11.8, 4.4],
    yaw: 2.1,
    showWaystone: true,
  },
];

export function getWaypointsForArea(areaId: AreaId): TeleportWaypoint[] {
  return TELEPORT_WAYPOINTS.filter((wp) => wp.areaId === areaId);
}

export function getWaypointById(waypointId: string): TeleportWaypoint | undefined {
  return TELEPORT_WAYPOINTS.find((wp) => wp.id === waypointId);
}

const HOUSE_BASE_GROUND_Y = getAreaHeight(
  'first-meadow',
  GARDEN_HOUSE_CENTER.x,
  GARDEN_HOUSE_CENTER.z,
);

/**
 * Resolves a collision-safe standing position and ground height for any teleport waypoint,
 * probing gentle radial offsets if a player-placed decoration sits on the exact spot.
 */
export function resolveSafeTeleportPose(
  waypoint: TeleportWaypoint,
  decorations: DecorationRecord[],
): { x: number; y: number; z: number; yaw: number } {
  const probeOffsets: Array<[number, number]> = [[0, 0]];
  const rings = [0.65, 1.2];
  for (const r of rings) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      probeOffsets.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  }

  const out = { x: waypoint.position[0], z: waypoint.position[1] };
  let chosenX = waypoint.position[0];
  let chosenZ = waypoint.position[1];
  let bestError = Number.POSITIVE_INFINITY;

  for (const [ox, oz] of probeOffsets) {
    const candX = waypoint.position[0] + ox;
    const candZ = waypoint.position[1] + oz;
    resolveCharacterWorldCollision(
      waypoint.areaId,
      candX,
      candZ,
      decorations,
      out,
      false,
    );
    const displacement = Math.hypot(out.x - candX, out.z - candZ);
    const totalDrift = Math.hypot(
      out.x - waypoint.position[0],
      out.z - waypoint.position[1],
    );
    // Aufgelöste Mitte (kleiner Push) schlägt den 0,65-m-Ring:
    // vorher landete man unnötig 0,65 m neben dem Wegpunkt.
    const score = displacement + totalDrift;
    if (score < bestError) {
      bestError = score;
      chosenX = out.x;
      chosenZ = out.z;
    }
    // Kein Early-Break: Der erste freie Ring-Kandidat überschrieb
    // sonst die bessere aufgelöste Mitte (Drift 0,65 statt ~0,18).
    if (displacement < 0.04 && totalDrift < 0.04) break;
  }

  const terrainY = getAreaHeight(waypoint.areaId, chosenX, chosenZ);
  const y =
    waypoint.areaId === 'first-meadow'
      ? getGardenHouseWalkSurfaceHeight(
          chosenX,
          chosenZ,
          terrainY,
          HOUSE_BASE_GROUND_Y,
        )
      : getExpandedAreaWalkSurfaceHeight(waypoint.areaId, chosenX, chosenZ, terrainY);

  return {
    x: chosenX,
    y,
    z: chosenZ,
    yaw: waypoint.yaw,
  };
}
