import type { AreaId } from '../../storage/saveSchema';
import type { CircleCollider } from '../worldCollision';

export interface ExpandedBenchSpec {
  id: string;
  areaId: AreaId;
  label: string;
  x: number;
  z: number;
  rotY: number;
  hasTeaTable?: boolean;
  woodColor: string;
  /**
   * Aufsteh-Position lokal zur Bank (x = seitlich, z = vor der Bank).
   * Standard (0 | 0,9); Abweichungen, wo vorne ein fremder Collider
   * liegt (Sammelspot, Harmoniekristall, Bachufer) – sonst stünde
   * man nach dem Aufstehen in einem Hindernis.
   */
  returnLocal?: { x: number; z: number };
}

export interface ExpandedBirdhouseSpec {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  rotY: number;
  tint: string;
}

export interface ExpandedLanternSpec {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
}

export interface ExpandedClusterPropSpec {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  scale: number;
  rotY: number;
  tint: string;
}

export const EXPANDED_AREA_BENCHES: ExpandedBenchSpec[] = [
  {
    id: 'bench-memory-forest',
    areaId: 'memory-forest',
    label: 'die Waldlichtungs-Bank',
    x: -4.8,
    z: 5.2,
    rotY: 0.68,
    hasTeaTable: true,
    returnLocal: { x: 0.55, z: 0.85 },
    woodColor: '#7d5a3f',
  },
  {
    id: 'bench-evening-field',
    areaId: 'evening-field',
    label: 'die Abendfeld-Bank',
    x: 5.4,
    z: -3.2,
    rotY: -0.78,
    hasTeaTable: true,
    woodColor: '#8d6447',
  },
  {
    id: 'bench-secret-grove',
    areaId: 'secret-grove',
    label: 'die Quellen-Bank',
    x: 5.6,
    z: 4.1,
    rotY: -2.2,
    hasTeaTable: false,
    returnLocal: { x: 0.55, z: 0.85 },
    woodColor: '#7b6352',
  },
  {
    id: 'bench-whispering-brook',
    areaId: 'whispering-brook',
    label: 'die Bachufer-Bank',
    x: -6.2,
    z: -4.6,
    rotY: 0.32,
    hasTeaTable: true,
    // Vorne ist das Bachufer (Kanal-Collider), aufstehen hinter der Bank.
    returnLocal: { x: 0, z: -0.85 },
    woodColor: '#886142',
  },
  {
    id: 'bench-sunlit-glade-meadow',
    areaId: 'sunlit-glade',
    label: 'die Birkenhain-Bank',
    x: 9.8,
    z: -6.4,
    rotY: -0.64,
    hasTeaTable: true,
    woodColor: '#a67b54',
  },
];

export const EXPANDED_AREA_BIRDHOUSES: ExpandedBirdhouseSpec[] = [
  { id: 'bh-forest-1', areaId: 'memory-forest', x: 5.4, z: -6.2, rotY: -0.6, tint: '#cbbca0' },
  { id: 'bh-forest-2', areaId: 'memory-forest', x: -8.8, z: -2.4, rotY: 1.1, tint: '#bfd1ba' },
  { id: 'bh-evening-1', areaId: 'evening-field', x: -5.8, z: -5.4, rotY: 0.7, tint: '#dfd0bc' },
  { id: 'bh-evening-2', areaId: 'evening-field', x: 8.6, z: 6.2, rotY: -1.3, tint: '#d5c1d8' },
  { id: 'bh-treehouse-1', areaId: 'treehouse', x: 5.8, z: 4.8, rotY: -0.9, tint: '#d8c29d' },
  { id: 'bh-grove-1', areaId: 'secret-grove', x: -5.8, z: 4.8, rotY: 0.85, tint: '#edd0db' },
  { id: 'bh-glade-1', areaId: 'sunlit-glade', x: -6.2, z: -4.8, rotY: 0.65, tint: '#f0dfba' },
  { id: 'bh-glade-2', areaId: 'sunlit-glade', x: 9.4, z: 5.6, rotY: -1.1, tint: '#cde0c6' },
  { id: 'bh-brook-1', areaId: 'whispering-brook', x: 4.4, z: -4.8, rotY: -0.5, tint: '#c8d9cf' },
  { id: 'bh-brook-2', areaId: 'whispering-brook', x: -7.8, z: 4.4, rotY: 1.0, tint: '#e4cfb4' },
];

// Paket D (Objekt-Audit): lan-evening-2, lan-star-1 und lan-grove-1/2
// standen 0,28–0,45 m neben bzw. in Mechanismus-Modellen
// (Lavendelbeet, Runensäulen-Sockel r=0,5, Harmoniekristalle) und
// wurden um 0,8–0,9 m auf freie, flache Positionen versetzt
// (Abstand zu allen Katalog-/Deko-Objekten jetzt ≥ 1,15 m).
export const EXPANDED_AREA_LANTERNS: ExpandedLanternSpec[] = [
  { id: 'lan-forest-1', areaId: 'memory-forest', x: -3.2, z: 4.5 },
  { id: 'lan-forest-2', areaId: 'memory-forest', x: 4.1, z: 3.4 },
  { id: 'lan-forest-3', areaId: 'memory-forest', x: 0.8, z: -9.6 },
  { id: 'lan-evening-1', areaId: 'evening-field', x: -4.2, z: 4.8 },
  { id: 'lan-evening-2', areaId: 'evening-field', x: 7.6, z: -2.6 },
  { id: 'lan-evening-3', areaId: 'evening-field', x: -9.8, z: -10.2 },
  { id: 'lan-star-1', areaId: 'star-garden', x: 4.4, z: 4.8 },
  { id: 'lan-star-2', areaId: 'star-garden', x: -5.2, z: 5.2 },
  { id: 'lan-grove-1', areaId: 'secret-grove', x: 3.8, z: 2.8 },
  { id: 'lan-grove-2', areaId: 'secret-grove', x: -5.4, z: -1.0 },
  { id: 'lan-glade-1', areaId: 'sunlit-glade', x: 8.4, z: -5.8 },
  { id: 'lan-glade-2', areaId: 'sunlit-glade', x: -5.2, z: 5.4 },
  { id: 'lan-glade-3', areaId: 'sunlit-glade', x: 11.4, z: -8.2 },
  { id: 'lan-brook-1', areaId: 'whispering-brook', x: -4.6, z: -3.8 },
  { id: 'lan-brook-2', areaId: 'whispering-brook', x: 4.8, z: 3.6 },
  { id: 'lan-brook-3', areaId: 'whispering-brook', x: 10.6, z: -11.2 },
];

export const EXPANDED_AREA_SHRUBS: ExpandedClusterPropSpec[] = [
  { id: 'sh-forest-1', areaId: 'memory-forest', x: -7.8, z: -4.2, scale: 1.05, rotY: 0.4, tint: '#4f7f49' },
  { id: 'sh-forest-2', areaId: 'memory-forest', x: 8.2, z: 3.6, scale: 1.12, rotY: 1.8, tint: '#5a8a52' },
  { id: 'sh-forest-3', areaId: 'memory-forest', x: -2.4, z: -10.8, scale: 0.98, rotY: 3.1, tint: '#497344' },
  { id: 'sh-evening-1', areaId: 'evening-field', x: -7.4, z: 3.6, scale: 1.06, rotY: 0.8, tint: '#63885a' },
  { id: 'sh-evening-2', areaId: 'evening-field', x: 8.4, z: -6.8, scale: 1.1, rotY: 2.3, tint: '#798e6a' },
  { id: 'sh-evening-3', areaId: 'evening-field', x: 11.2, z: 8.4, scale: 1.15, rotY: 4.1, tint: '#5e8255' },
  { id: 'sh-tree-1', areaId: 'treehouse', x: -6.6, z: 4.8, scale: 1.05, rotY: 1.2, tint: '#57874e' },
  { id: 'sh-tree-2', areaId: 'treehouse', x: 6.4, z: -4.6, scale: 1.1, rotY: 2.9, tint: '#649257' },
  { id: 'sh-grove-1', areaId: 'secret-grove', x: -6.4, z: 6.2, scale: 1.08, rotY: 0.6, tint: '#5c8c5b' },
  { id: 'sh-grove-2', areaId: 'secret-grove', x: 8.6, z: -3.2, scale: 1.02, rotY: 2.1, tint: '#6e9a6a' },
  { id: 'sh-glade-1', areaId: 'sunlit-glade', x: -7.2, z: 6.8, scale: 1.1, rotY: 1.4, tint: '#669956' },
  { id: 'sh-glade-2', areaId: 'sunlit-glade', x: 8.2, z: 8.4, scale: 1.05, rotY: 3.3, tint: '#72a35f' },
  { id: 'sh-glade-3', areaId: 'sunlit-glade', x: 11.2, z: -13.4, scale: 1.12, rotY: 4.7, tint: '#5d8d4f' },
  { id: 'sh-brook-1', areaId: 'whispering-brook', x: -8.6, z: -3.4, scale: 1.08, rotY: 0.9, tint: '#4e7e4b' },
  { id: 'sh-brook-2', areaId: 'whispering-brook', x: 7.4, z: 4.2, scale: 1.04, rotY: 2.5, tint: '#5a8b54' },
  { id: 'sh-brook-3', areaId: 'whispering-brook', x: 9.8, z: -9.8, scale: 1.1, rotY: 3.8, tint: '#4a7646' },
];

// Open-world landscapes rely on natural groves, stone outcrops, and hills rather than level fences
export const EXPANDED_AREA_FENCES: Array<{
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  rotY: number;
}> = [];

/** Welt-Aufsteh-Position einer erweiterten Bank (eine Quelle). */
export function getExpandedBenchReturnPosition(bench: ExpandedBenchSpec): {
  x: number;
  z: number;
} {
  const local = bench.returnLocal ?? { x: 0, z: 0.9 };
  const cos = Math.cos(bench.rotY);
  const sin = Math.sin(bench.rotY);
  return {
    x: bench.x + local.x * cos + local.z * sin,
    z: bench.z - local.x * sin + local.z * cos,
  };
}

export function getExpandedAreaDynamicColliders(areaId: AreaId): CircleCollider[] {
  const list: CircleCollider[] = [];

  for (const bench of EXPANDED_AREA_BENCHES) {
    if (bench.areaId !== areaId) continue;
    // Bank selbst: OBB in worldCollision (EXPANDED_BENCH_OBBS),
    // hier nur der runde Teetisch (Platte r=0,38).
    if (bench.hasTeaTable) {
      const sideX = bench.x + Math.cos(bench.rotY) * 1.12;
      const sideZ = bench.z - Math.sin(bench.rotY) * 1.12;
      list.push({ x: sideX, z: sideZ, radius: 0.4, height: 0.65 });
    }
  }
  for (const bh of EXPANDED_AREA_BIRDHOUSES) {
    if (bh.areaId !== areaId) continue;
    list.push({ x: bh.x, z: bh.z, radius: 0.22, height: 1.55 });
  }
  for (const lan of EXPANDED_AREA_LANTERNS) {
    if (lan.areaId !== areaId) continue;
    list.push({ x: lan.x, z: lan.z, radius: 0.22, height: 1.45 });
  }
  for (const sh of EXPANDED_AREA_SHRUBS) {
    if (sh.areaId !== areaId) continue;
    list.push({ x: sh.x, z: sh.z, radius: 0.52 * sh.scale, height: 0.85 });
  }

  return list;
}
