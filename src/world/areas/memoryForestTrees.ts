import type * as THREE from 'three';
import {
  createCrownLeafSprayShellGeometry,
  createSculptedTreeCrownGeometry,
  createSculptedTreeTrunkGeometry,
  resolveCrownLobeLayout,
  vegetationPlacementVariation,
} from '../organicGeometries';
import { MEMORY_FOREST_TREES } from '../sceneryTreeLayout';
import { sectorIndexFor } from '../sectorBuckets';
import { getAreaHeight } from '../terrainMath';

/**
 * Erinnerungswald-Bäume: Platzierung, Instanz-Gruppen und Low-LOD
 * (Perf-Pass 4, Paket C).
 *
 * Ausgangslage (Messung 27.12.2026, 14T Pro Brave, buildId 7120d04,
 * memory-forest nach Laufzeit-Demotion auf low): 430 Draw Calls
 * gesamt (Main ~295 + Schatten ~135), 783.719 Dreiecke, CPU-Ø
 * 29,0 ms bei 31,7 FPS — Welt 2 „sehr laggy", Welt 3 kaum. Die
 * 28 Waldbäume waren der größte Einzelposten dieser Welt und
 * zugleich die einzige große Vegetation ohne jede Tier-LOD:
 * Jeder Baum bestand aus 3 Einzel-Meshes (Stamm/Krone/Blattspray)
 * in Nahdetail (Stamm detail 2 ≈ 3,5–4,3k, Krone detail 2/
 * leafCount 72 ≈ 3,2k Dreiecke), zusammen ≈ 195k Dreiecke und
 * 84 Draw Calls im Haupt-Pass (Stämme innen teilweise per
 * StaticBatch gemergt, Kronen/Sprays wegen Wind-Shader mit
 * lokalen Koordinaten nicht mergebar). Der Horizontwald
 * (OuterWorldScenery) hatte dagegen längst Low-Fern-LOD und
 * Instancing.
 *
 * Lösung, bildgleich im High-Tier:
 * - Instancing statt Merging: Die Wind-Shader rechnen mit
 *   lokalen Positionen (Höhengewichtung position.y, Phase aus
 *   position) — gebackene Weltkoordinaten eines Merges würden
 *   die Bewegung ändern, Instanzmatrizen erhalten sie exakt.
 *   Gruppen = Ring (innen ≤ 22 m / außen > 22 m) × Quadrant
 *   (sectorBuckets, Frustum-Culling im Haupt- und Schatten-Pass)
 *   × Formvariante (4 Kronen-/Spray-Geometrien). 16 Gruppen ×
 *   3 Teile = 48 InstancedMeshes statt 84 Einzel-Meshes; gezeichnet
 *   wird nur, was im Frustum liegt (vorher ~54 sichtbare Baum-Calls
 *   im Proxy, nachher ~25). Kronen-/Spray-Farbe wandert von der
 *   Materialfarbe in die Instanzfarbe (Material Weiß, wie im
 *   Horizontwald) — diffuse = Vertexfarbe × Instanzfarbe ist
 *   derselbe Wert wie vorher Materialfarbe × Vertexfarbe.
 * - Low-LOD nur im Low-Tier, innen/außen getrennt: innen
 *   (13–18 m, Spielfeldrand) Stamm/Krone detail 1, leafCount 36,
 *   Spray 28 Karten; außen (25–33 m, Nebel, bisher schon
 *   ZoneStreaming) Stamm detail −1 (Fern-Silhouette wie
 *   Horizontwald), Krone detail 0/leafCount 12, Spray 16 Karten.
 *   Proxy: 195k → ≈ 63k Dreiecke (memoryForestTreeTriangleProxy).
 * - Außen-Gruppen bleiben in ZoneStreamingSections (jetzt 9 statt
 *   16 useFrame-Abonnements), Zentrum = Gruppen-Schwerpunkt.
 * - Schatten: Spray-Shells unterdrückt das Low-Schattenbudget
 *   schon (customDepthMaterial); Außen-Instanzen fallen im Low
 *   zusätzlich unter die Fern-Instanz-Regel (nächste Instanz
 *   > 24 m vom Ursprung, wie Horizontwald) — ihr Schatten läge
 *   bei Spielfigur in der Lichtung ohnehin außerhalb der
 *   ±12-m-Schattenkarte. Innen-Bäume werfen weiter Schatten.
 *
 * Positionen/Rotationen/Skalen/Collider sind unverändert
 * (sceneryTreeLayout bleibt die einzige Quelle).
 */

export type MemoryForestTreeRing = 'inner' | 'outer';

/** Ab diesem Radius gilt ein Baum als Außenring (wie bisher Streaming). */
export const MEMORY_FOREST_OUTER_RING_RADIUS_M = 22;

export interface MemoryForestTreePlacement {
  index: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  tiltX: number;
  tiltZ: number;
  canopyColor: string;
  /** Formvariante 0..3 (Krone/Spray), Stamm = variant % 3. */
  variant: number;
  ring: MemoryForestTreeRing;
  sector: number;
}

export function memoryForestTreePlacements(): MemoryForestTreePlacement[] {
  return MEMORY_FOREST_TREES.map((tree, index) => {
    const variation = vegetationPlacementVariation(index * 3.7 + 11, 4);
    return {
      index,
      x: tree.x,
      y: getAreaHeight('memory-forest', tree.x, tree.z) - 0.12,
      z: tree.z,
      rotY: tree.rotY,
      scaleX: tree.scale * variation.scaleX,
      scaleY: tree.scale * variation.scaleY,
      scaleZ: tree.scale * variation.scaleZ,
      tiltX: variation.tiltX,
      tiltZ: variation.tiltZ,
      canopyColor: tree.canopyColor,
      variant: variation.variant,
      ring:
        Math.hypot(tree.x, tree.z) > MEMORY_FOREST_OUTER_RING_RADIUS_M
          ? 'outer'
          : 'inner',
      sector: sectorIndexFor(tree.x, tree.z),
    };
  });
}

export interface MemoryForestTreeGroup {
  key: string;
  ring: MemoryForestTreeRing;
  sector: number;
  variant: number;
  trees: MemoryForestTreePlacement[];
  /** Schwerpunkt (ZoneStreaming-Zentrum der Außen-Gruppen). */
  centerX: number;
  centerZ: number;
}

/**
 * Gruppen Ring × Quadrant × Variante. Jeder Baum steht in genau
 * einer Gruppe; Reihenfolge deterministisch (Ring, Sektor,
 * Variante), damit React-Keys/Refs stabil bleiben.
 */
export function groupMemoryForestTrees(
  placements: readonly MemoryForestTreePlacement[],
): MemoryForestTreeGroup[] {
  const byKey = new Map<string, MemoryForestTreeGroup>();
  for (const tree of placements) {
    const key = `${tree.ring}-s${tree.sector}-v${tree.variant}`;
    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        ring: tree.ring,
        sector: tree.sector,
        variant: tree.variant,
        trees: [],
        centerX: 0,
        centerZ: 0,
      };
      byKey.set(key, group);
    }
    group.trees.push(tree);
  }
  const groups = [...byKey.values()].sort(
    (a, b) =>
      a.ring.localeCompare(b.ring) ||
      a.sector - b.sector ||
      a.variant - b.variant,
  );
  for (const group of groups) {
    group.centerX =
      group.trees.reduce((sum, tree) => sum + tree.x, 0) / group.trees.length;
    group.centerZ =
      group.trees.reduce((sum, tree) => sum + tree.z, 0) / group.trees.length;
  }
  return groups;
}

export interface MemoryForestTreeLod {
  trunkDetail: number;
  crownDetail: number;
  crownLeafCount: number;
  /** Blattspray-Karten je Variante (Parität wie bisher 46/44). */
  sprayCards: (variant: number) => number;
}

/**
 * Geometrie-Detail je Ring und Tier. High ist exakt der bisherige
 * Stand (Stamm/Krone detail 2, leafCount 72, Spray 46/44) — keine
 * Qualitätsabsenkung auf starken Geräten. Low senkt innen eine
 * Stufe und außen auf Fern-LOD (Begründung im Dateikopf).
 */
export function memoryForestTreeLod(
  ring: MemoryForestTreeRing,
  lowTier: boolean,
): MemoryForestTreeLod {
  if (!lowTier) {
    return {
      trunkDetail: 2,
      crownDetail: 2,
      crownLeafCount: 72,
      sprayCards: (variant) => (variant % 2 === 0 ? 46 : 44),
    };
  }
  if (ring === 'inner') {
    return {
      trunkDetail: 1,
      crownDetail: 1,
      crownLeafCount: 36,
      sprayCards: () => 28,
    };
  }
  return {
    trunkDetail: -1,
    crownDetail: 0,
    crownLeafCount: 12,
    sprayCards: () => 16,
  };
}

/** Stamm-/Spray-Art je Variante (wie bisher: gerade = Eiche). */
export function memoryForestTreeSpecies(
  variant: number,
): 'oak' | 'generic' {
  return variant % 2 === 0 ? 'oak' : 'generic';
}

const TRUNK_SEEDS = [11, 23.4, 37.8] as const;
const CROWN_SEEDS = [3, 9.6, 17.2, 26.9] as const;

export interface MemoryForestTreeGeometries {
  trunkGeos: ReturnType<typeof createSculptedTreeTrunkGeometry>[];
  crownGeos: ReturnType<typeof createSculptedTreeCrownGeometry>[];
  sprayGeos: ReturnType<typeof createCrownLeafSprayShellGeometry>[];
}

/**
 * Geometrie-Satz eines Rings (3 Stämme, 4 Kronen, 4 Sprays, Seeds
 * wie bisher). High teilt sich einen Satz für beide Ringe (gleiche
 * Parameter), Low baut innen/außen getrennt. Dispose gehört dem
 * Aufrufer.
 */
export function createMemoryForestTreeGeometries(
  ring: MemoryForestTreeRing,
  lowTier: boolean,
): MemoryForestTreeGeometries {
  const lod = memoryForestTreeLod(ring, lowTier);
  return {
    trunkGeos: TRUNK_SEEDS.map((seed, idx) =>
      createSculptedTreeTrunkGeometry(seed, {
        species: idx % 2 === 0 ? 'oak' : undefined,
        detail: lod.trunkDetail,
      }),
    ),
    crownGeos: CROWN_SEEDS.map((seed, idx) =>
      createSculptedTreeCrownGeometry(seed, 1.02, lod.crownDetail, {
        species: memoryForestTreeSpecies(idx),
        leafCount: lod.crownLeafCount,
      }),
    ),
    sprayGeos: CROWN_SEEDS.map((seed, idx) =>
      createCrownLeafSprayShellGeometry(
        resolveCrownLobeLayout(seed, memoryForestTreeSpecies(idx), 1.02),
        seed,
        lod.sprayCards(idx),
        idx % 2 === 0 ? 0.58 : 0.56,
      ),
    ),
  };
}

function triangleCount(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute('position');
  return Math.floor((geometry.index ? geometry.index.count : position.count) / 3);
}

export interface MemoryForestTreeTriangleProxy {
  inner: number;
  outer: number;
  total: number;
}

/**
 * Dreieck-Proxy aller 28 Bäume (alle Instanzen, ohne Culling/
 * Schatten-Pass) aus den echten Geometrien — für Tests und den
 * Vorher/Nachher-Vergleich in docs/performance.md, keine
 * Geräte-Messung.
 */
export function memoryForestTreeTriangleProxy(
  lowTier: boolean,
): MemoryForestTreeTriangleProxy {
  const placements = memoryForestTreePlacements();
  const innerGeos = createMemoryForestTreeGeometries('inner', lowTier);
  const outerGeos = lowTier
    ? createMemoryForestTreeGeometries('outer', lowTier)
    : innerGeos;
  let inner = 0;
  let outer = 0;
  for (const tree of placements) {
    const geos = tree.ring === 'inner' ? innerGeos : outerGeos;
    const triangles =
      triangleCount(geos.trunkGeos[tree.variant % geos.trunkGeos.length]) +
      triangleCount(geos.crownGeos[tree.variant]) +
      triangleCount(geos.sprayGeos[tree.variant]);
    if (tree.ring === 'inner') inner += triangles;
    else outer += triangles;
  }
  for (const geos of lowTier ? [innerGeos, outerGeos] : [innerGeos]) {
    geos.trunkGeos.forEach((geo) => geo.dispose());
    geos.crownGeos.forEach((geo) => geo.dispose());
    geos.sprayGeos.forEach((geo) => geo.dispose());
  }
  return { inner, outer, total: inner + outer };
}
