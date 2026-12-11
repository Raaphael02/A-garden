import type { CircleCollider } from '../worldCollision';

export type MeadowTreeKind = 'oak' | 'birch' | 'blossom';

export interface MeadowTreePlacement {
  id: string;
  x: number;
  z: number;
  scale: number;
  rotY: number;
  kind: MeadowTreeKind;
  trunkRadius: number;
  blockRadius: number;
  inPlayableZone: boolean;
}

export interface MeadowBushPlacement {
  id: string;
  x: number;
  z: number;
  scale: number;
  rotY: number;
  variant: 'flowering' | 'berry' | 'sage';
  colliderRadius: number;
  blockRadius: number;
}

export interface MeadowLanternPlacement {
  id: string;
  x: number;
  z: number;
  rotY: number;
  colliderRadius: number;
  blockRadius: number;
}

export interface MeadowBirdhousePlacement {
  id: string;
  x: number;
  z: number;
  rotY: number;
  tint: string;
  colliderRadius: number;
  blockRadius: number;
}

export interface MeadowMushroomCluster {
  id: string;
  x: number;
  z: number;
  rotY: number;
  scale: number;
  capColor: string;
}

export interface MeadowFenceSegment {
  id: string;
  x: number;
  z: number;
  rotY: number;
}

export interface MeadowRockCluster {
  id: string;
  x: number;
  z: number;
  scale: number;
  rotY: number;
  colliderRadius: number;
  blockRadius: number;
}

export const FIRST_MEADOW_PICNIC_SPOT = {
  x: 3.65,
  z: 2.25,
} as const;

export const MEADOW_HERO_TREE_POS = {
  x: -3.65,
  z: -5.25,
} as const;

export const FIRST_MEADOW_TEA_NOOK = {
  x: 7.45,
  z: -6.85,
  rotY: -0.35,
} as const;

/** Second wheelbarrow/crate on the east meadow (WorldAmbientThemedProps).
 * It previously had no collider and could be walked through. */
export const FIRST_MEADOW_EAST_WHEELBARROW = {
  x: 7.2,
  z: 2.8,
  rotY: -0.55,
} as const;

export const FIRST_MEADOW_GLADE_BRIDGE = {
  x: 14.0,
  z: -10.8,
  rotY: 0.62,
} as const;

export const FIRST_MEADOW_TREES: MeadowTreePlacement[] = [
  // Three characterful accent trees framing the walkable clearing
  {
    id: 'meadow-tree-north-blossom',
    x: 0.45,
    z: -10.35,
    scale: 0.92,
    rotY: 1.15,
    kind: 'blossom',
    trunkRadius: 0.32,
    blockRadius: 1.05,
    inPlayableZone: true,
  },
  {
    id: 'meadow-tree-southeast-oak',
    x: 9.65,
    z: 4.85,
    scale: 1.04,
    rotY: 2.55,
    kind: 'oak',
    trunkRadius: 0.34,
    blockRadius: 1.1,
    inPlayableZone: true,
  },
  {
    id: 'meadow-tree-southwest-birch',
    x: -9.85,
    z: 4.45,
    scale: 0.96,
    rotY: 0.42,
    kind: 'birch',
    trunkRadius: 0.28,
    blockRadius: 0.98,
    inPlayableZone: true,
  },
  // Outer grove trees framing the clearing naturally against the rolling hills
  {
    id: 'grove-nw-1',
    x: -15.2,
    z: -10.4,
    scale: 1.12,
    rotY: 0.7,
    kind: 'oak',
    trunkRadius: 0.38,
    blockRadius: 1.2,
    inPlayableZone: false,
  },
  {
    id: 'grove-nw-2',
    x: -10.4,
    z: -12.6,
    scale: 1.12,
    rotY: 1.9,
    kind: 'birch',
    trunkRadius: 0.34,
    blockRadius: 1.1,
    inPlayableZone: false,
  },
  {
    id: 'grove-n-1',
    x: -5.4,
    z: -14.8,
    scale: 1.32,
    rotY: 2.8,
    kind: 'oak',
    trunkRadius: 0.42,
    blockRadius: 1.2,
    inPlayableZone: false,
  },
  {
    id: 'grove-n-2',
    x: 5.8,
    z: -14.2,
    scale: 1.18,
    rotY: 0.9,
    kind: 'blossom',
    trunkRadius: 0.36,
    blockRadius: 1.1,
    inPlayableZone: false,
  },
  {
    id: 'grove-ne-1',
    x: 11.4,
    z: -10.8,
    scale: 1.26,
    rotY: 4.1,
    kind: 'oak',
    trunkRadius: 0.4,
    blockRadius: 1.2,
    inPlayableZone: false,
  },
  {
    id: 'grove-e-1',
    x: 14.8,
    z: -5.2,
    scale: 1.16,
    rotY: 1.4,
    kind: 'birch',
    trunkRadius: 0.34,
    blockRadius: 1.1,
    inPlayableZone: false,
  },
  {
    id: 'grove-e-2',
    x: 14.9,
    z: 2.4,
    scale: 1.3,
    rotY: 3.5,
    kind: 'oak',
    trunkRadius: 0.42,
    blockRadius: 1.2,
    inPlayableZone: false,
  },
  {
    id: 'grove-se-1',
    x: 12.6,
    z: 9.8,
    scale: 1.14,
    rotY: 5.1,
    kind: 'blossom',
    trunkRadius: 0.35,
    blockRadius: 1.1,
    inPlayableZone: false,
  },
  {
    id: 'grove-s-1',
    x: 6.4,
    z: 14.4,
    scale: 1.22,
    rotY: 2.1,
    kind: 'birch',
    trunkRadius: 0.34,
    blockRadius: 1.1,
    inPlayableZone: false,
  },
  {
    id: 'grove-s-2',
    x: -5.6,
    z: 14.6,
    scale: 1.28,
    rotY: 4.6,
    kind: 'oak',
    trunkRadius: 0.4,
    blockRadius: 1.2,
    inPlayableZone: false,
  },
  {
    id: 'grove-sw-1',
    x: -12.8,
    z: 10.2,
    scale: 1.18,
    rotY: 1.2,
    kind: 'blossom',
    trunkRadius: 0.35,
    blockRadius: 1.1,
    inPlayableZone: false,
  },
  {
    id: 'grove-w-1',
    x: -14.8,
    z: 1.6,
    scale: 1.26,
    rotY: 3.9,
    kind: 'oak',
    trunkRadius: 0.4,
    blockRadius: 1.2,
    inPlayableZone: false,
  },
  {
    id: 'grove-w-2',
    x: -15.4,
    z: -4.4,
    scale: 1.15,
    rotY: 0.3,
    kind: 'birch',
    trunkRadius: 0.34,
    blockRadius: 1.1,
    inPlayableZone: true,
  },
  // Outer woodland horizon ring framing the expanded 25.5m meadow clearing
  { id: 'outer-n-1', x: -8.5, z: -26.8, scale: 1.38, rotY: 0.8, kind: 'oak', trunkRadius: 0.44, blockRadius: 1.3, inPlayableZone: false },
  { id: 'outer-n-2', x: 9.2, z: -26.4, scale: 1.32, rotY: 2.3, kind: 'birch', trunkRadius: 0.38, blockRadius: 1.2, inPlayableZone: false },
  { id: 'outer-ne-1', x: 21.8, z: -18.5, scale: 1.4, rotY: 4.1, kind: 'blossom', trunkRadius: 0.42, blockRadius: 1.25, inPlayableZone: false },
  { id: 'outer-e-1', x: 27.4, z: -6.2, scale: 1.34, rotY: 1.1, kind: 'oak', trunkRadius: 0.42, blockRadius: 1.25, inPlayableZone: false },
  { id: 'outer-e-2', x: 26.8, z: 9.8, scale: 1.28, rotY: 3.4, kind: 'birch', trunkRadius: 0.38, blockRadius: 1.2, inPlayableZone: false },
  { id: 'outer-se-1', x: 18.6, z: 21.4, scale: 1.35, rotY: 5.0, kind: 'oak', trunkRadius: 0.42, blockRadius: 1.25, inPlayableZone: false },
  { id: 'outer-s-1', x: 5.2, z: 26.5, scale: 1.3, rotY: 1.8, kind: 'blossom', trunkRadius: 0.38, blockRadius: 1.2, inPlayableZone: false },
  { id: 'outer-s-2', x: -9.8, z: 25.8, scale: 1.36, rotY: 4.3, kind: 'oak', trunkRadius: 0.42, blockRadius: 1.25, inPlayableZone: false },
  { id: 'outer-sw-1', x: -22.2, z: 17.6, scale: 1.3, rotY: 2.7, kind: 'birch', trunkRadius: 0.38, blockRadius: 1.2, inPlayableZone: false },
  { id: 'outer-w-1', x: -26.8, z: 3.2, scale: 1.38, rotY: 0.4, kind: 'oak', trunkRadius: 0.44, blockRadius: 1.3, inPlayableZone: false },
  { id: 'outer-w-2', x: -25.4, z: -12.6, scale: 1.32, rotY: 3.7, kind: 'blossom', trunkRadius: 0.38, blockRadius: 1.2, inPlayableZone: false },
  { id: 'outer-nw-1', x: -18.2, z: -21.8, scale: 1.35, rotY: 5.4, kind: 'oak', trunkRadius: 0.42, blockRadius: 1.25, inPlayableZone: false },
];

export const FIRST_MEADOW_LANTERNS: MeadowLanternPlacement[] = [
  {
    id: 'lantern-path-south',
    x: 0.88,
    z: 4.65,
    rotY: -0.45,
    colliderRadius: 0.22,
    blockRadius: 0.62,
  },
  {
    id: 'lantern-pond-west',
    x: 1.35,
    z: -2.55,
    rotY: 0.85,
    colliderRadius: 0.22,
    blockRadius: 0.62,
  },
  {
    id: 'lantern-house-porch',
    x: -9.35,
    z: -3.28,
    rotY: 0.15,
    colliderRadius: 0.22,
    blockRadius: 0.62,
  },
  {
    id: 'lantern-north-trail',
    x: -1.45,
    z: -14.6,
    rotY: 0.55,
    colliderRadius: 0.22,
    blockRadius: 0.62,
  },
  {
    id: 'lantern-glade-bridge',
    x: 12.15,
    z: -9.85,
    rotY: -0.75,
    colliderRadius: 0.22,
    blockRadius: 0.62,
  },
  {
    id: 'lantern-tea-nook',
    x: 8.42,
    z: -6.15,
    rotY: -0.42,
    colliderRadius: 0.22,
    blockRadius: 0.62,
  },
];

export const FIRST_MEADOW_BIRDHOUSES: MeadowBirdhousePlacement[] = [
  {
    id: 'birdhouse-tree-meadow',
    x: -6.92,
    z: -2.42,
    rotY: 0.72,
    tint: '#d9c59f',
    colliderRadius: 0.2,
    blockRadius: 0.58,
  },
  {
    id: 'birdhouse-pond-east',
    x: 9.28,
    z: -0.42,
    rotY: -1.12,
    tint: '#c9d7bf',
    colliderRadius: 0.2,
    blockRadius: 0.58,
  },
  {
    id: 'birdhouse-north-grove',
    x: 2.35,
    z: -15.85,
    rotY: -0.58,
    tint: '#e4c7cf',
    colliderRadius: 0.2,
    blockRadius: 0.58,
  },
  {
    id: 'birdhouse-south-birch',
    x: -11.45,
    z: 8.65,
    rotY: 0.92,
    tint: '#d8cfb8',
    colliderRadius: 0.2,
    blockRadius: 0.58,
  },
];

export const FIRST_MEADOW_BUSHES: MeadowBushPlacement[] = [
  {
    id: 'bush-house-west',
    x: -11.95,
    z: -4.15,
    scale: 1.05,
    rotY: 0.4,
    variant: 'flowering',
    colliderRadius: 0.52,
    blockRadius: 0.85,
  },
  {
    id: 'bush-house-north',
    x: -5.95,
    z: -8.65,
    scale: 0.96,
    rotY: 1.7,
    variant: 'berry',
    colliderRadius: 0.48,
    blockRadius: 0.8,
  },
  {
    id: 'bush-tree-back',
    x: -4.75,
    z: -7.15,
    scale: 0.92,
    rotY: 2.3,
    variant: 'sage',
    colliderRadius: 0.46,
    blockRadius: 0.78,
  },
  {
    id: 'bush-pond-north',
    x: 4.55,
    z: -6.05,
    scale: 1.08,
    rotY: 0.9,
    variant: 'flowering',
    colliderRadius: 0.52,
    blockRadius: 0.86,
  },
  {
    id: 'bush-pond-ne',
    x: 8.55,
    z: -4.35,
    scale: 0.95,
    rotY: 3.1,
    variant: 'sage',
    colliderRadius: 0.48,
    blockRadius: 0.8,
  },
  {
    id: 'bush-pond-east',
    x: 9.25,
    z: -2.45,
    scale: 1.02,
    rotY: 4.2,
    variant: 'berry',
    colliderRadius: 0.5,
    blockRadius: 0.82,
  },
  {
    id: 'bush-east-edge',
    x: 8.65,
    z: 2.35,
    scale: 0.98,
    rotY: 1.3,
    variant: 'flowering',
    colliderRadius: 0.48,
    blockRadius: 0.82,
  },
  {
    id: 'bush-se-edge',
    x: 5.75,
    z: 8.65,
    scale: 1.06,
    rotY: 2.7,
    variant: 'flowering',
    colliderRadius: 0.52,
    blockRadius: 0.85,
  },
  {
    id: 'bush-sw-edge',
    x: -5.95,
    z: 8.75,
    scale: 1.0,
    rotY: 0.6,
    variant: 'berry',
    colliderRadius: 0.5,
    blockRadius: 0.82,
  },
  {
    id: 'bush-west-edge',
    x: -8.85,
    z: 1.35,
    scale: 0.94,
    rotY: 3.8,
    variant: 'sage',
    colliderRadius: 0.46,
    blockRadius: 0.78,
  },
  {
    id: 'bush-north-edge',
    x: -2.15,
    z: -9.55,
    scale: 1.02,
    rotY: 5.0,
    variant: 'flowering',
    colliderRadius: 0.5,
    blockRadius: 0.82,
  },
  // Naturally grouped outer clearing & trail clusters
  {
    id: 'bush-outer-north-1',
    x: -3.85,
    z: -16.4,
    scale: 1.15,
    rotY: 1.1,
    variant: 'berry',
    colliderRadius: 0.54,
    blockRadius: 0.9,
  },
  {
    id: 'bush-outer-north-2',
    x: 4.45,
    z: -16.8,
    scale: 1.08,
    rotY: 3.4,
    variant: 'flowering',
    colliderRadius: 0.52,
    blockRadius: 0.86,
  },
  {
    id: 'bush-outer-glade-1',
    x: 12.4,
    z: -12.8,
    scale: 1.05,
    rotY: 2.2,
    variant: 'sage',
    colliderRadius: 0.5,
    blockRadius: 0.84,
  },
  {
    id: 'bush-outer-glade-2',
    x: 16.4,
    z: -9.2,
    scale: 1.12,
    rotY: 4.5,
    variant: 'flowering',
    colliderRadius: 0.52,
    blockRadius: 0.88,
  },
  {
    id: 'bush-outer-east-1',
    x: 16.8,
    z: 1.6,
    scale: 1.14,
    rotY: 0.8,
    variant: 'berry',
    colliderRadius: 0.54,
    blockRadius: 0.9,
  },
  {
    id: 'bush-outer-south-1',
    x: 4.2,
    z: 17.4,
    scale: 1.08,
    rotY: 2.9,
    variant: 'flowering',
    colliderRadius: 0.52,
    blockRadius: 0.86,
  },
  {
    id: 'bush-outer-south-2',
    x: -6.8,
    z: 16.9,
    scale: 1.05,
    rotY: 5.1,
    variant: 'sage',
    colliderRadius: 0.5,
    blockRadius: 0.84,
  },
  {
    id: 'bush-outer-west-1',
    x: -16.5,
    z: -1.8,
    scale: 1.12,
    rotY: 1.8,
    variant: 'berry',
    colliderRadius: 0.54,
    blockRadius: 0.88,
  },
  {
    id: 'bush-cottage-nw',
    x: -12.6,
    z: -9.2,
    scale: 1.06,
    rotY: 3.9,
    variant: 'flowering',
    colliderRadius: 0.5,
    blockRadius: 0.85,
  },
];

export const FIRST_MEADOW_MUSHROOMS: MeadowMushroomCluster[] = [
  { id: 'mush-tree-1', x: -4.08, z: -4.75, rotY: 0.4, scale: 1.05, capColor: '#d97b62' },
  { id: 'mush-tree-2', x: -3.08, z: -5.68, rotY: 2.2, scale: 0.92, capColor: '#e4b777' },
  { id: 'mush-house-corner', x: -11.95, z: -5.25, rotY: 1.3, scale: 0.98, capColor: '#d97b62' },
  { id: 'mush-sw-tree', x: -9.25, z: 4.15, rotY: 3.4, scale: 1.0, capColor: '#d89b6e' },
  { id: 'mush-se-tree', x: 9.15, z: 4.42, rotY: 0.9, scale: 1.08, capColor: '#e4b777' },
  { id: 'mush-north-tree', x: 0.85, z: -9.78, rotY: 4.7, scale: 0.9, capColor: '#d97b62' },
  { id: 'mush-pond-n', x: 3.35, z: -5.32, rotY: 1.8, scale: 0.88, capColor: '#cfa578' },
  { id: 'mush-pond-e', x: 7.95, z: -4.75, rotY: 5.2, scale: 0.94, capColor: '#d89b6e' },
  { id: 'mush-grove-nw', x: -14.3, z: -9.9, rotY: 1.1, scale: 1.15, capColor: '#d97b62' },
  { id: 'mush-grove-n1', x: -4.8, z: -14.2, rotY: 2.9, scale: 1.12, capColor: '#e4b777' },
  { id: 'mush-grove-ne', x: 10.9, z: -10.2, rotY: 0.5, scale: 1.05, capColor: '#cfa578' },
  { id: 'mush-bridge-w', x: 12.6, z: -11.4, rotY: 4.1, scale: 1.1, capColor: '#d89b6e' },
  { id: 'mush-bridge-e', x: 15.6, z: -10.2, rotY: 2.5, scale: 1.05, capColor: '#d97b62' },
  { id: 'mush-grove-e2', x: 14.2, z: 2.9, rotY: 1.7, scale: 1.15, capColor: '#e4b777' },
  { id: 'mush-grove-s2', x: -5.1, z: 13.9, rotY: 3.6, scale: 1.1, capColor: '#d97b62' },
  { id: 'mush-grove-w1', x: -14.1, z: 2.1, rotY: 5.5, scale: 1.08, capColor: '#cfa578' },
];

export const FIRST_MEADOW_ROCK_CLUSTERS: MeadowRockCluster[] = [
  { id: 'rock-north-grove', x: -4.4, z: -12.9, scale: 1.05, rotY: 0.6, colliderRadius: 0.78, blockRadius: 1.05 },
  { id: 'rock-glade-hollow-w', x: 12.1, z: -11.9, scale: 1.12, rotY: 1.8, colliderRadius: 0.82, blockRadius: 1.1 },
  { id: 'rock-glade-hollow-e', x: 15.9, z: -12.1, scale: 1.0, rotY: 3.1, colliderRadius: 0.76, blockRadius: 1.0 },
  { id: 'rock-east-meadow', x: 13.8, z: 5.4, scale: 1.15, rotY: 2.4, colliderRadius: 0.84, blockRadius: 1.15 },
  { id: 'rock-south-meadow', x: -8.6, z: 13.4, scale: 1.08, rotY: 4.3, colliderRadius: 0.8, blockRadius: 1.08 },
  { id: 'rock-west-cottage', x: -14.2, z: -6.9, scale: 1.02, rotY: 0.9, colliderRadius: 0.74, blockRadius: 1.0 },
  { id: 'rock-sw-birch', x: -11.4, z: 6.1, scale: 0.96, rotY: 2.1, colliderRadius: 0.72, blockRadius: 0.95 },
];

// Logical cottage yard fence accents framing only the garden cottage plot
export const FIRST_MEADOW_FENCES: MeadowFenceSegment[] = [
  { id: 'fence-cottage-w', x: -13.1, z: -3.2, rotY: 0.08 },
  { id: 'fence-cottage-nw', x: -13.3, z: -5.4, rotY: 1.54 },
];

function teaNookLocalToWorld(localX: number, localZ: number) {
  const cos = Math.cos(FIRST_MEADOW_TEA_NOOK.rotY);
  const sin = Math.sin(FIRST_MEADOW_TEA_NOOK.rotY);
  return {
    x: FIRST_MEADOW_TEA_NOOK.x + localX * cos + localZ * sin,
    z: FIRST_MEADOW_TEA_NOOK.z - localX * sin + localZ * cos,
  };
}

export const FIRST_MEADOW_STATIC_COLLIDERS: CircleCollider[] = [
  // Alle Bäume inkl. Außenring (r≈28 m): Der begehbare Radius ist
  // 48 m, die Außenbäume waren erreichbar, aber durchlaufbar.
  ...FIRST_MEADOW_TREES.map((t) => ({
    x: t.x,
    z: t.z,
    radius: t.trunkRadius,
    height: 3.2 * t.scale,
  })),
  ...FIRST_MEADOW_LANTERNS.map((l) => ({
    x: l.x,
    z: l.z,
    radius: l.colliderRadius,
    height: 1.45,
  })),
  ...FIRST_MEADOW_BIRDHOUSES.map((b) => ({
    x: b.x,
    z: b.z,
    radius: b.colliderRadius,
    height: 1.55,
  })),
  ...FIRST_MEADOW_BUSHES.map((b) => ({
    x: b.x,
    z: b.z,
    radius: b.colliderRadius,
    height: 0.85,
  })),
  ...FIRST_MEADOW_ROCK_CLUSTERS.map((r) => ({
    x: r.x,
    z: r.z,
    radius: r.colliderRadius,
    height: 0.72 * r.scale,
  })),
  // Tea nook table & cottage yard wheelbarrow
  {
    x: FIRST_MEADOW_TEA_NOOK.x,
    z: FIRST_MEADOW_TEA_NOOK.z,
    radius: 0.56,
    height: 0.78,
  },
  {
    x: -12.35,
    z: -6.1,
    radius: 0.5,
    height: 0.68,
  },
  // East-meadow wheelbarrow/crate (previously walk-through)
  {
    x: FIRST_MEADOW_EAST_WHEELBARROW.x,
    z: FIRST_MEADOW_EAST_WHEELBARROW.z,
    radius: 0.52,
    height: 0.62,
  },
  // Tea-nook benches and fairy-light posts (MeadowPerimeterScenery)
  ...[
    teaNookLocalToWorld(-0.98, 0.12),
    teaNookLocalToWorld(0.98, -0.12),
  ].map((pos) => ({ x: pos.x, z: pos.z, radius: 0.48, height: 0.46 })),
  ...[
    teaNookLocalToWorld(-1.45, -0.95),
    teaNookLocalToWorld(1.45, 0.95),
  ].map((pos) => ({ x: pos.x, z: pos.z, radius: 0.2, height: 2.1 })),
  // South entrance gateway posts
  { x: -3.4, z: 24.2, radius: 0.3, height: 2.4 },
  { x: 3.4, z: 24.2, radius: 0.3, height: 2.4 },
  // Terracotta porch pots
  { x: -11.55, z: -4.35, radius: 0.22, height: 0.55 },
  { x: -7.55, z: -4.38, radius: 0.22, height: 0.55 },
  // Firewood rack against the east cottage wall
  { x: -6.32, z: -7.45, radius: 0.52, height: 0.62 },
];

export function isPointNearFirstMeadowScenicProp(
  x: number,
  z: number,
  extraRadius = 0,
): boolean {
  for (const tree of FIRST_MEADOW_TREES) {
    if (!tree.inPlayableZone) continue;
    if (Math.hypot(x - tree.x, z - tree.z) < tree.blockRadius + extraRadius) {
      return true;
    }
  }
  for (const lantern of FIRST_MEADOW_LANTERNS) {
    if (Math.hypot(x - lantern.x, z - lantern.z) < lantern.blockRadius + extraRadius) {
      return true;
    }
  }
  for (const house of FIRST_MEADOW_BIRDHOUSES) {
    if (Math.hypot(x - house.x, z - house.z) < house.blockRadius + extraRadius) {
      return true;
    }
  }
  for (const bush of FIRST_MEADOW_BUSHES) {
    if (Math.hypot(x - bush.x, z - bush.z) < bush.blockRadius + extraRadius) {
      return true;
    }
  }
  for (const rock of FIRST_MEADOW_ROCK_CLUSTERS) {
    if (Math.hypot(x - rock.x, z - rock.z) < rock.blockRadius + extraRadius) {
      return true;
    }
  }
  if (
    Math.hypot(x - FIRST_MEADOW_TEA_NOOK.x, z - FIRST_MEADOW_TEA_NOOK.z) <
    1.75 + extraRadius
  ) {
    return true;
  }
  if (
    Math.hypot(x - FIRST_MEADOW_GLADE_BRIDGE.x, z - FIRST_MEADOW_GLADE_BRIDGE.z) <
    2.1 + extraRadius
  ) {
    return true;
  }
  if (
    Math.hypot(x - FIRST_MEADOW_PICNIC_SPOT.x, z - FIRST_MEADOW_PICNIC_SPOT.z) <
    1.15 + extraRadius
  ) {
    return true;
  }
  return false;
}

