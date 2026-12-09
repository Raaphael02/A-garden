import type { AreaId } from '../storage/saveSchema';
import { getAreaHeight, getExpandedAreaWalkSurfaceHeight } from './terrainMath';

export type AreaPortalStyle =
  | 'wood-arch'
  | 'pergola-gate'
  | 'glass-arch'
  | 'star-arch'
  | 'tree-steps'
  | 'moss-secret';

export interface AreaPortalDefinition {
  id: string;
  fromArea: AreaId;
  toArea: AreaId;
  position: [number, number];
  rotationY: number;
  style: AreaPortalStyle;
  label: string;
  secretOnlyWhenReady?: boolean;
}

export const AREA_PORTALS: AreaPortalDefinition[] = [
  // First Meadow expanded trailheads
  {
    id: 'meadow-to-forest',
    fromArea: 'first-meadow',
    toArea: 'memory-forest',
    position: [0.4, -22.2],
    rotationY: 0,
    style: 'wood-arch',
    label: 'Zum Erinnerungswald',
  },
  {
    id: 'meadow-to-evening',
    fromArea: 'first-meadow',
    toArea: 'evening-field',
    position: [21.6, 4.6],
    rotationY: -Math.PI / 2,
    style: 'pergola-gate',
    label: 'Zum Abendfeld',
  },
  {
    id: 'meadow-to-glade',
    fromArea: 'first-meadow',
    toArea: 'sunlit-glade',
    position: [20.8, -10.5],
    rotationY: -Math.PI * 0.34,
    style: 'wood-arch',
    label: 'Zur Sonnenlichtung',
  },
  {
    id: 'meadow-to-greenhouse',
    fromArea: 'first-meadow',
    toArea: 'greenhouse',
    position: [-14.2, 14.8],
    rotationY: (Math.PI * 3) / 4,
    style: 'glass-arch',
    label: 'Zum Gewächshaus',
  },
  {
    id: 'meadow-to-treehouse',
    fromArea: 'first-meadow',
    toArea: 'treehouse',
    position: [-21.4, -0.4],
    rotationY: Math.PI / 2,
    style: 'tree-steps',
    label: 'Zum Baumhaus',
  },

  // Memory Forest connections
  {
    id: 'forest-to-meadow',
    fromArea: 'memory-forest',
    toArea: 'first-meadow',
    position: [0.4, 22.4],
    rotationY: Math.PI,
    style: 'wood-arch',
    label: 'Zur ersten Wiese',
  },
  {
    id: 'forest-to-star',
    fromArea: 'memory-forest',
    toArea: 'star-garden',
    position: [-1.2, -22.2],
    rotationY: 0,
    style: 'star-arch',
    label: 'Zum Sternengarten',
  },
  {
    id: 'forest-to-treehouse',
    fromArea: 'memory-forest',
    toArea: 'treehouse',
    position: [-19.4, 8.6],
    rotationY: (Math.PI * 2) / 3,
    style: 'tree-steps',
    label: 'Zum Baumhaus',
  },
  {
    id: 'forest-to-brook',
    fromArea: 'memory-forest',
    toArea: 'whispering-brook',
    position: [19.8, -8.2],
    rotationY: -Math.PI * 0.62,
    style: 'wood-arch',
    label: 'Zum Flüsterbach',
  },
  {
    id: 'forest-to-secret',
    fromArea: 'memory-forest',
    toArea: 'secret-grove',
    position: [15.4, -15.6],
    rotationY: -Math.PI * 0.72,
    style: 'moss-secret',
    label: 'Verborgener Waldpfad',
    secretOnlyWhenReady: true,
  },

  // Evening Field connections
  {
    id: 'evening-to-meadow',
    fromArea: 'evening-field',
    toArea: 'first-meadow',
    position: [-21.8, 3.2],
    rotationY: Math.PI / 2,
    style: 'pergola-gate',
    label: 'Zur ersten Wiese',
  },
  {
    id: 'evening-to-glade',
    fromArea: 'evening-field',
    toArea: 'sunlit-glade',
    position: [-11.5, -18.8],
    rotationY: Math.PI * 0.16,
    style: 'wood-arch',
    label: 'Zur Sonnenlichtung',
  },
  {
    id: 'evening-to-star',
    fromArea: 'evening-field',
    toArea: 'star-garden',
    position: [13.2, -16.8],
    rotationY: -Math.PI / 4,
    style: 'star-arch',
    label: 'Zum Sternengarten',
  },

  // Sunlit Glade connections
  {
    id: 'glade-to-meadow',
    fromArea: 'sunlit-glade',
    toArea: 'first-meadow',
    position: [-21.6, 8.2],
    rotationY: Math.PI * 0.64,
    style: 'wood-arch',
    label: 'Zur ersten Wiese',
  },
  {
    id: 'glade-to-evening',
    fromArea: 'sunlit-glade',
    toArea: 'evening-field',
    position: [9.8, 20.4],
    rotationY: -Math.PI * 0.86,
    style: 'pergola-gate',
    label: 'Zum Abendfeld',
  },
  {
    id: 'glade-to-brook',
    fromArea: 'sunlit-glade',
    toArea: 'whispering-brook',
    position: [-6.4, -21.8],
    rotationY: 0.12,
    style: 'wood-arch',
    label: 'Zum Flüsterbach',
  },

  // Whispering Brook connections
  {
    id: 'brook-to-forest',
    fromArea: 'whispering-brook',
    toArea: 'memory-forest',
    position: [-21.5, 6.2],
    rotationY: Math.PI * 0.42,
    style: 'wood-arch',
    label: 'Zum Erinnerungswald',
  },
  {
    id: 'brook-to-glade',
    fromArea: 'whispering-brook',
    toArea: 'sunlit-glade',
    position: [6.8, 21.4],
    rotationY: -Math.PI * 0.9,
    style: 'wood-arch',
    label: 'Zur Sonnenlichtung',
  },
  {
    id: 'brook-to-secret',
    fromArea: 'whispering-brook',
    toArea: 'secret-grove',
    position: [10.4, -17.2],
    rotationY: -Math.PI * 0.18,
    style: 'moss-secret',
    label: 'Geheime Grotte hinterm Bach',
    secretOnlyWhenReady: true,
  },

  // Star Garden connections (aligned smoothly between cardinal stone pillars)
  {
    id: 'star-to-forest',
    fromArea: 'star-garden',
    toArea: 'memory-forest',
    position: [-12.6, 12.6],
    rotationY: (Math.PI * 3) / 4,
    style: 'wood-arch',
    label: 'Zum Erinnerungswald',
  },
  {
    id: 'star-to-evening',
    fromArea: 'star-garden',
    toArea: 'evening-field',
    position: [12.6, 12.6],
    rotationY: -(Math.PI * 3) / 4,
    style: 'pergola-gate',
    label: 'Zum Abendfeld',
  },

  // Greenhouse connection (aligned with southern conservatory doorway)
  {
    id: 'greenhouse-to-meadow',
    fromArea: 'greenhouse',
    toArea: 'first-meadow',
    position: [0.0, 6.4],
    rotationY: Math.PI,
    style: 'glass-arch',
    label: 'Zur ersten Wiese',
  },

  // Treehouse connections
  {
    id: 'treehouse-to-meadow',
    fromArea: 'treehouse',
    toArea: 'first-meadow',
    position: [0.4, 20.6],
    rotationY: Math.PI,
    style: 'tree-steps',
    label: 'Zur ersten Wiese',
  },
  {
    id: 'treehouse-to-forest',
    fromArea: 'treehouse',
    toArea: 'memory-forest',
    position: [15.4, -14.8],
    rotationY: -Math.PI / 4,
    style: 'wood-arch',
    label: 'Zum Erinnerungswald',
  },

  // Secret Grove connections
  {
    id: 'secret-to-forest',
    fromArea: 'secret-grove',
    toArea: 'memory-forest',
    position: [-18.4, 5.2],
    rotationY: Math.PI * 0.42,
    style: 'moss-secret',
    label: 'Zum Erinnerungswald',
  },
  {
    id: 'secret-to-brook',
    fromArea: 'secret-grove',
    toArea: 'whispering-brook',
    position: [-5.6, 18.4],
    rotationY: Math.PI * 0.88,
    style: 'moss-secret',
    label: 'Zum Flüsterbach',
  },
];

export function getPortalsForArea(areaId: AreaId): AreaPortalDefinition[] {
  return AREA_PORTALS.filter((p) => p.fromArea === areaId);
}

/**
 * Returns the arrival spawn pose when entering `areaId` from `fromAreaId`.
 * Places Vanessa slightly inward from the matching return gate facing into the clearing.
 */
export function getArrivalPoseFromPortal(
  areaId: AreaId,
  fromAreaId?: AreaId | null,
): { x: number; y: number; z: number; yaw: number } | null {
  if (!fromAreaId) return null;
  const matchingGate = AREA_PORTALS.find(
    (p) => p.fromArea === areaId && p.toArea === fromAreaId,
  );
  if (!matchingGate) return null;

  const [gx, gz] = matchingGate.position;
  const dist = Math.hypot(gx, gz) || 1;
  // Step 2.55m inward toward the center of the clearing (safely inside walk-through portal trigger)
  const inwardStep = areaId === 'greenhouse' ? 1.85 : 2.55;
  const spawnX = gx - (gx / dist) * inwardStep;
  const spawnZ = gz - (gz / dist) * inwardStep;
  const yaw = Math.atan2(-gx, -gz);
  const terrainY = getAreaHeight(areaId, spawnX, spawnZ);

  return {
    x: spawnX,
    y: getExpandedAreaWalkSurfaceHeight(areaId, spawnX, spawnZ, terrainY),
    z: spawnZ,
    yaw,
  };
}
