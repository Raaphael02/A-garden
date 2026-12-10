import type { AreaId } from '../storage/saveSchema';
import {
  GARDEN_HOUSE_CENTER,
  GARDEN_HOUSE_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_HALF_D,
  GARDEN_HOUSE_HALF_W,
  GARDEN_HOUSE_WALL_HEIGHT,
} from './gardenHouseLayout';
import { MEADOW_HERO_TREE_POS } from './props/firstMeadowPropLayout';
import { EXPANDED_AREA_BIRDHOUSES } from './areas/expandedAreaPropLayout';
import {
  SUNLIT_GLADE_OVERLOOK_CENTER,
  SUNLIT_GLADE_OVERLOOK_HEIGHT,
  TREEHOUSE_DECK_HEIGHT,
  WHISPERING_BROOK_BRIDGE_HALF_W,
  WHISPERING_BROOK_BRIDGE_ROT_Y,
  getWhisperingBrookBridgeDeckY,
  getWhisperingBrookBridgeWorldPoint,
} from './terrainMath';
import { GREENHOUSE_RADIUS } from './weatherShelter';

/**
 * Spinnweben-Platzierungen (Paket D).
 *
 * Regeln (Raphaels Vorgaben):
 * - Nur an geeigneten, wenig genutzten Stellen: Gebäudeecken,
 *   Balken-/Pfostenwinkel, Astgabeln, unter Deck/Brücke.
 * - Jede Webe ist an mindestens drei benannten, realen
 *   Befestigungspunkten verankert; die Rahmenfäden laufen im
 *   gerenderten Netz bis zu genau diesen Ankern
 *   (`buildSpiderwebSegments`).
 * - Nie frei in der Luft, nie mitten auf Wegen, nie zufällig über
 *   offenen Flächen: Es gibt keine Zufallsstreuung mehr (früher 6
 *   frei schwebende Netze pro Area). Höchstens 2 Netze pro Area,
 *   in der Regel 1.
 * - Größe/Dichte ans Standort angepasst (klein am Vogelhaus,
 *   größer in der Pergola-Ecke), Tautropfen nur, wo sie natürlich
 *   sind (Außen-/Feuchtstandorte; nicht unter Deck, nicht am
 *   trockenen Aussichtspunkt, nicht im Sternengarten).
 *
 * Koordinaten stammen aus den Layout-Konstanten der Strukturen
 * (Importe oben) bzw. – wo die Szenerie Maße nur lokal kennt – aus
 * den dortigen Geometrie-Angaben; die Quelle steht jeweils im
 * `structure`-Feld. Ändert ein anderes Paket eine Struktur, müssen
 * die Anker hier mitwandern – die Tests sichern Anzahl, Anker und
 * Wegabstand, können aber keine verschobene Wand erkennen.
 */

export interface SpiderwebPoint {
  x: number;
  /** Höhe relativ zur Basis (siehe `base`) bzw. absolut bei `absolute`. */
  y: number;
  z: number;
}

export interface SpiderwebAnchor extends SpiderwebPoint {
  /** Was dort real ist, z. B. „Westwand Gartenhaus". */
  label: string;
}

export type SpiderwebBase =
  | {
      kind: 'terrain';
      /** Referenzpunkt, dessen Geländehöhe die Basis ist. */
      refX: number;
      refZ: number;
      /** Offset wie in der Szenerie (z. B. Hausboden −0,04). */
      refOffset: number;
    }
  | { kind: 'absolute' };

export interface SpiderwebPlacement {
  id: string;
  areaId: AreaId;
  /** Struktur + Code-Quelle der Anker-Koordinaten. */
  structure: string;
  base: SpiderwebBase;
  center: SpiderwebPoint;
  radius: number;
  /** Netz-Ebenennormale (wird normalisiert), y = Neigung. */
  normal: { x: number; y: number; z: number };
  spokes: number;
  rings: number;
  /** Tautropfen nur an natürlich feuchten Standorten. */
  dew: boolean;
  dewCount: number;
  anchors: SpiderwebAnchor[];
}

/** Lokaler Punkt einer um rotY gedrehten Struktur → Weltkoordinaten. */
function localPoint(
  originX: number,
  originZ: number,
  rotY: number,
  lx: number,
  y: number,
  lz: number,
): SpiderwebPoint {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return {
    x: originX + lx * cos + lz * sin,
    y,
    z: originZ - lx * sin + lz * cos,
  };
}

function anchor(
  label: string,
  point: SpiderwebPoint,
): SpiderwebAnchor {
  return { label, ...point };
}

const birdhouse = (id: string) => {
  const spec = EXPANDED_AREA_BIRDHOUSES.find((b) => b.id === id);
  if (!spec) throw new Error(`Unbekanntes Vogelhaus: ${id}`);
  return spec;
};

/**
 * Kleines Netz in der Rückseite eines Vogelhauses: zwischen Pfosten
 * und Körper-Unterseite (ExpandedAreasDecorations: Pfosten r≈0,05
 * bis y≈1,30, Körper 0,26×0,24×0,24 bei y=1,38, Basis Gelände−0,02).
 * Rückseite = lokale −z-Seite, weg vom Einflugloch (+z).
 */
function birdhouseWeb(
  id: string,
  areaId: AreaId,
  birdhouseId: string,
): SpiderwebPlacement {
  const bh = birdhouse(birdhouseId);
  const at = (lx: number, y: number, lz: number) =>
    localPoint(bh.x, bh.z, bh.rotY, lx, y, lz);
  return {
    id,
    areaId,
    structure: `Vogelhaus ${birdhouseId} (expandedAreaPropLayout + ExpandedAreasDecorations)`,
    base: { kind: 'terrain', refX: bh.x, refZ: bh.z, refOffset: -0.02 },
    center: at(0.1, 1.14, -0.13),
    radius: 0.13,
    normal: { x: Math.sin(bh.rotY), y: 0.15, z: -Math.cos(bh.rotY) },
    spokes: 8,
    rings: 4,
    dew: true,
    dewCount: 8,
    anchors: [
      anchor('Vogelhaus-Pfosten', at(0, 1.22, -0.05)),
      anchor('Körper-Unterseite hinten', at(0.1, 1.26, -0.12)),
      anchor('Pfosten tiefer', at(0, 0.98, -0.05)),
    ],
  };
}

const houseWallTopY = GARDEN_HOUSE_FLOOR_LOCAL_Y + GARDEN_HOUSE_WALL_HEIGHT;
const houseWestX = GARDEN_HOUSE_CENTER.x - GARDEN_HOUSE_HALF_W;
const houseNorthZ = GARDEN_HOUSE_CENTER.z - GARDEN_HOUSE_HALF_D;

// Baumhaus: Pfosten/Kniebrace bei Winkel −0,9 (ExpandedAreasScenery,
// TreehouseScenery: Pfosten r=3,35, Brace zur Deck-Unterseite r=3,85).
const treehousePilingAngle = -0.9;
const treehousePiling = {
  x: Math.cos(treehousePilingAngle) * 3.35,
  z: Math.sin(treehousePilingAngle) * 3.35,
};
const treehouseBraceTop = {
  x: Math.cos(treehousePilingAngle) * 3.85,
  z: Math.sin(treehousePilingAngle) * 3.85,
};

// Gewächshaus: Säule 0 bei Winkel π/8 auf GREENHOUSE_RADIUS,
// Kranzring y=3,65 (ExpandedAreasScenery, GreenhouseScenery).
const greenhousePillarAngle = Math.PI / 8;
const greenhousePillar = {
  x: Math.cos(greenhousePillarAngle) * GREENHOUSE_RADIUS,
  z: Math.sin(greenhousePillarAngle) * GREENHOUSE_RADIUS,
};

// Flüsterbach: Brücken-Tretbock bei lokal x=−1,15, Pfähle
// z=±(HALF_W−0,16), Querkappe unter dem Deck
// (NewWorldRegionsScenery, WhisperingBrookScenery).
const brookPierLocalX = -1.15;
const brookDeckY = getWhisperingBrookBridgeDeckY(brookPierLocalX);
const brookAt = (lx: number, y: number, lz: number): SpiderwebPoint => {
  const world = getWhisperingBrookBridgeWorldPoint(lx, lz);
  return { x: world.x, y, z: world.z };
};

export const SPIDERWEB_PLACEMENTS: SpiderwebPlacement[] = [
  {
    id: 'web-first-meadow-house-nw-corner',
    areaId: 'first-meadow',
    structure:
      'Nordwest-Ecke Gartenhaus außen unter der Traufe (gardenHouseLayout + GardenHouseScene)',
    base: {
      kind: 'terrain',
      refX: GARDEN_HOUSE_CENTER.x,
      refZ: GARDEN_HOUSE_CENTER.z,
      refOffset: -0.04,
    },
    center: {
      x: houseWestX - 0.13,
      y: houseWallTopY - 0.42,
      z: houseNorthZ - 0.13,
    },
    radius: 0.21,
    normal: { x: -0.71, y: 0.1, z: -0.71 },
    spokes: 9,
    rings: 5,
    dew: true,
    dewCount: 12,
    anchors: [
      anchor('Westwand Gartenhaus', {
        x: houseWestX,
        y: houseWallTopY - 0.18,
        z: houseNorthZ + 0.34,
      }),
      anchor('Nordwand Gartenhaus', {
        x: houseWestX + 0.34,
        y: houseWallTopY - 0.18,
        z: houseNorthZ,
      }),
      anchor('Hausecke tiefer', {
        x: houseWestX,
        y: houseWallTopY - 0.72,
        z: houseNorthZ,
      }),
    ],
  },
  {
    id: 'web-first-meadow-hero-tree-fork',
    areaId: 'first-meadow',
    structure:
      'Astgabel Wiesenbaum: Stamm ↔ West-Ast (firstMeadowPropLayout + MeadowTree Astpunkte)',
    base: {
      kind: 'terrain',
      refX: MEADOW_HERO_TREE_POS.x,
      refZ: MEADOW_HERO_TREE_POS.z,
      refOffset: -0.08,
    },
    center: {
      x: MEADOW_HERO_TREE_POS.x - 0.32,
      y: 2.68,
      z: MEADOW_HERO_TREE_POS.z + 0.14,
    },
    radius: 0.19,
    normal: { x: -0.35, y: 0.2, z: 0.92 },
    spokes: 8,
    rings: 4,
    dew: true,
    dewCount: 10,
    anchors: [
      anchor('Baumstamm', {
        x: MEADOW_HERO_TREE_POS.x - 0.02,
        y: 2.62,
        z: MEADOW_HERO_TREE_POS.z + 0.06,
      }),
      anchor('West-Ast', {
        x: MEADOW_HERO_TREE_POS.x - 0.48,
        y: 2.85,
        z: MEADOW_HERO_TREE_POS.z + 0.26,
      }),
      anchor('Stamm tiefer', {
        x: MEADOW_HERO_TREE_POS.x - 0.04,
        y: 2.3,
        z: MEADOW_HERO_TREE_POS.z + 0.08,
      }),
    ],
  },
  birdhouseWeb('web-memory-forest-birdhouse', 'memory-forest', 'bh-forest-2'),
  {
    id: 'web-evening-field-pergola-corner',
    areaId: 'evening-field',
    structure:
      'Pergola: linker Pfosten ↔ Sturz-Unterseite, Rückseite (ExpandedAreasScenery EveningFieldScenery: Pfosten ±1,8/−3,8, Sturz y=2,52)',
    base: { kind: 'terrain', refX: -1.8, refZ: -3.8, refOffset: -0.04 },
    center: { x: -1.5, y: 2.2, z: -3.95 },
    radius: 0.23,
    normal: { x: 0, y: 0.08, z: -1 },
    spokes: 9,
    rings: 5,
    dew: true,
    dewCount: 10,
    anchors: [
      anchor('Pergola-Pfosten innen', { x: -1.7, y: 2.38, z: -3.92 }),
      anchor('Sturz-Unterseite', { x: -1.28, y: 2.43, z: -3.92 }),
      anchor('Pergola-Pfosten tiefer', { x: -1.7, y: 2.0, z: -3.92 }),
    ],
  },
  {
    id: 'web-treehouse-under-deck-piling',
    areaId: 'treehouse',
    structure:
      'Unter dem Baumhaus-Deck: Pfosten ↔ Kniebrace ↔ Ringbalken (ExpandedAreasScenery TreehouseScenery)',
    base: { kind: 'absolute' },
    center: {
      x: (treehousePiling.x + treehouseBraceTop.x) / 2 + 0.11,
      y: TREEHOUSE_DECK_HEIGHT - 0.5,
      z: (treehousePiling.z + treehouseBraceTop.z) / 2 - 0.14,
    },
    radius: 0.24,
    normal: {
      x: Math.cos(treehousePilingAngle),
      y: 0.1,
      z: Math.sin(treehousePilingAngle),
    },
    spokes: 8,
    rings: 4,
    // Unter dem Deck regengeschützt: kein Tau.
    dew: false,
    dewCount: 0,
    anchors: [
      anchor('Deck-Pfosten', {
        x: treehousePiling.x,
        y: TREEHOUSE_DECK_HEIGHT - 0.62,
        z: treehousePiling.z,
      }),
      anchor('Kniebrace', {
        x: (treehousePiling.x + treehouseBraceTop.x) / 2,
        y: TREEHOUSE_DECK_HEIGHT - 0.58,
        z: (treehousePiling.z + treehouseBraceTop.z) / 2,
      }),
      anchor('Ringbalken Deck-Unterseite', {
        x: treehouseBraceTop.x,
        y: TREEHOUSE_DECK_HEIGHT - 0.14,
        z: treehouseBraceTop.z,
      }),
    ],
  },
  {
    id: 'web-star-garden-pillar-plinth',
    areaId: 'star-garden',
    structure:
      'Westliche Sternsäule: Säulenseite ↔ Sockel-Oberseite, Rückseite (ExpandedAreasScenery StarGardenScenery: Säulen r=10,8)',
    base: { kind: 'terrain', refX: -10.8, refZ: 0, refOffset: -0.05 },
    // Säule bei Winkel π, rotY=−π/2; lokale Rückseite zeigt nach −x.
    center: localPoint(-10.8, 0, -Math.PI / 2, 0.42, 0.52, -0.2),
    radius: 0.17,
    normal: { x: -0.85, y: 0.1, z: -0.45 },
    spokes: 8,
    rings: 4,
    dew: false,
    dewCount: 0,
    anchors: [
      anchor(
        'Sternsäule Seite',
        localPoint(-10.8, 0, -Math.PI / 2, 0.28, 0.74, -0.1),
      ),
      anchor(
        'Sockel-Oberseite',
        localPoint(-10.8, 0, -Math.PI / 2, 0.46, 0.32, -0.2),
      ),
      anchor(
        'Sternsäule tiefer',
        localPoint(-10.8, 0, -Math.PI / 2, 0.28, 0.36, -0.17),
      ),
    ],
  },
  {
    id: 'web-greenhouse-pillar-cornice',
    areaId: 'greenhouse',
    structure:
      'Gewächshaus innen oben: Eisensäule ↔ Kranzring ↔ Glaswand (weatherShelter GREENHOUSE_RADIUS + ExpandedAreasScenery GreenhouseScenery)',
    base: { kind: 'absolute' },
    center: {
      x: Math.cos(greenhousePillarAngle) * (GREENHOUSE_RADIUS - 0.34),
      y: 3.3,
      z: Math.sin(greenhousePillarAngle) * (GREENHOUSE_RADIUS - 0.34),
    },
    radius: 0.22,
    normal: {
      x: -Math.cos(greenhousePillarAngle),
      y: 0.18,
      z: -Math.sin(greenhousePillarAngle),
    },
    spokes: 9,
    rings: 5,
    // Gewächshaus-Luftfeuchte: Kondens-Tropfen sind hier natürlich.
    dew: true,
    dewCount: 8,
    anchors: [
      anchor('Eisensäule oben', {
        x: greenhousePillar.x,
        y: 3.52,
        z: greenhousePillar.z,
      }),
      anchor('Kranzring', {
        x: Math.cos(greenhousePillarAngle + 0.05) * GREENHOUSE_RADIUS,
        y: 3.65,
        z: Math.sin(greenhousePillarAngle + 0.05) * GREENHOUSE_RADIUS,
      }),
      anchor('Eisensäule tiefer', {
        x: greenhousePillar.x,
        y: 3.02,
        z: greenhousePillar.z,
      }),
    ],
  },
  {
    id: 'web-secret-grove-shrine-back',
    areaId: 'secret-grove',
    structure:
      'Mondstein-Schrein Rückseite: linker Pfeiler ↔ Sturz-Unterseite (ExpandedAreasScenery SecretGroveScenery: Schrein −3,2/−3,6, rotY 0,48)',
    base: { kind: 'terrain', refX: -3.2, refZ: -3.6, refOffset: 0 },
    center: localPoint(-3.2, -3.6, 0.48, -0.16, 1.47, -0.2),
    radius: 0.19,
    normal: { x: -Math.sin(0.48), y: 0.08, z: -Math.cos(0.48) },
    spokes: 8,
    rings: 4,
    dew: true,
    dewCount: 10,
    anchors: [
      anchor(
        'Schrein-Pfeiler innen',
        localPoint(-3.2, -3.6, 0.48, -0.25, 1.62, -0.17),
      ),
      anchor(
        'Schrein-Sturz Unterseite',
        localPoint(-3.2, -3.6, 0.48, 0.04, 1.71, -0.17),
      ),
      anchor(
        'Schrein-Pfeiler tiefer',
        localPoint(-3.2, -3.6, 0.48, -0.25, 1.28, -0.17),
      ),
    ],
  },
  {
    id: 'web-sunlit-glade-overlook-corner',
    areaId: 'sunlit-glade',
    structure:
      'Talblick-Plattform Nordost-Ecke: Eckpfosten ↔ Deck-Kante (terrainMath SUNLIT_GLADE_OVERLOOK_* + NewWorldRegionsScenery SunlitGladeScenery)',
    base: { kind: 'absolute' },
    center: {
      x: SUNLIT_GLADE_OVERLOOK_CENTER.x + 1.66,
      y: SUNLIT_GLADE_OVERLOOK_HEIGHT + 0.46,
      z: SUNLIT_GLADE_OVERLOOK_CENTER.z - 2.04,
    },
    radius: 0.18,
    normal: { x: 0.45, y: 0.1, z: -0.89 },
    spokes: 8,
    rings: 4,
    // Trockener, sonniger Aussichtspunkt: kein Tau.
    dew: false,
    dewCount: 0,
    anchors: [
      anchor('Eckpfosten Plattform', {
        x: SUNLIT_GLADE_OVERLOOK_CENTER.x + 1.9,
        y: SUNLIT_GLADE_OVERLOOK_HEIGHT + 0.72,
        z: SUNLIT_GLADE_OVERLOOK_CENTER.z - 1.9,
      }),
      anchor('Deck-Kante Nord', {
        x: SUNLIT_GLADE_OVERLOOK_CENTER.x + 1.42,
        y: SUNLIT_GLADE_OVERLOOK_HEIGHT + 0.14,
        z: SUNLIT_GLADE_OVERLOOK_CENTER.z - 2.28,
      }),
      anchor('Eckpfosten tiefer', {
        x: SUNLIT_GLADE_OVERLOOK_CENTER.x + 1.9,
        y: SUNLIT_GLADE_OVERLOOK_HEIGHT + 0.2,
        z: SUNLIT_GLADE_OVERLOOK_CENTER.z - 1.9,
      }),
    ],
  },
  {
    id: 'web-whispering-brook-bridge-trestle',
    areaId: 'whispering-brook',
    structure:
      'Unter der Flüsterbach-Brücke: Tretbock-Pfahl ↔ Querkappe ↔ Diagonalbrace, Außenseite (terrainMath Brücken-Konstanten + NewWorldRegionsScenery WhisperingBrookScenery)',
    base: { kind: 'absolute' },
    center: brookAt(
      brookPierLocalX + 0.14,
      brookDeckY - 0.44,
      -(WHISPERING_BROOK_BRIDGE_HALF_W + 0.02),
    ),
    radius: 0.21,
    normal: {
      x: -Math.sin(WHISPERING_BROOK_BRIDGE_ROT_Y),
      y: 0.08,
      z: -Math.cos(WHISPERING_BROOK_BRIDGE_ROT_Y),
    },
    spokes: 8,
    rings: 5,
    // Über dem Wasser: Tau/Feuchte natürlich.
    dew: true,
    dewCount: 12,
    anchors: [
      anchor(
        'Tretbock-Pfahl',
        brookAt(
          brookPierLocalX,
          brookDeckY - 0.3,
          -(WHISPERING_BROOK_BRIDGE_HALF_W - 0.16),
        ),
      ),
      anchor(
        'Querkappe Unterseite',
        brookAt(brookPierLocalX, brookDeckY - 0.14, -0.55),
      ),
      anchor(
        'Diagonalbrace',
        brookAt(brookPierLocalX, brookDeckY - 0.62, -0.62),
      ),
    ],
  },
];

export function getSpiderwebPlacementsForArea(
  areaId: AreaId,
): SpiderwebPlacement[] {
  return SPIDERWEB_PLACEMENTS.filter((p) => p.areaId === areaId);
}

export interface ResolvedSpiderweb {
  placement: SpiderwebPlacement;
  center: SpiderwebPoint;
  anchors: SpiderwebAnchor[];
}

/** Basis-Höhe auflösen (Gelände-Referenz oder absolut). */
export function resolveSpiderwebPlacement(
  placement: SpiderwebPlacement,
  terrainHeight: (areaId: AreaId, x: number, z: number) => number,
): ResolvedSpiderweb {
  const baseY =
    placement.base.kind === 'terrain'
      ? terrainHeight(
          placement.areaId,
          placement.base.refX,
          placement.base.refZ,
        ) + placement.base.refOffset
      : 0;
  return {
    placement,
    center: { ...placement.center, y: placement.center.y + baseY },
    anchors: placement.anchors.map((a) => ({ ...a, y: a.y + baseY })),
  };
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function webBasis(normal: SpiderwebPlacement['normal']): {
  n: Vec3;
  u: Vec3;
  v: Vec3;
} {
  const len = Math.hypot(normal.x, normal.y, normal.z) || 1;
  const n = { x: normal.x / len, y: normal.y / len, z: normal.z / len };
  // u = normalize(cross(up, n)); Normale ist nie annähernd vertikal.
  const uLen = Math.hypot(n.z, n.x) || 1;
  const u = { x: n.z / uLen, y: 0, z: -n.x / uLen };
  const v = {
    x: n.y * u.z - n.z * u.y,
    y: n.z * u.x - n.x * u.z,
    z: n.x * u.y - n.y * u.x,
  };
  return { n, u, v };
}

function ringPoint(
  center: Vec3,
  u: Vec3,
  v: Vec3,
  angle: number,
  radius: number,
  spokes: number,
): Vec3 {
  // Leichter Durchhang der Fangspirale zwischen den Radialfäden.
  const sag = 1 - 0.08 * (0.5 - 0.5 * Math.cos(spokes * angle));
  const r = radius * sag;
  const cu = Math.cos(angle) * r;
  const cv = Math.sin(angle) * r;
  return {
    x: center.x + u.x * cu + v.x * cv,
    y: center.y + u.y * cu + v.y * cv,
    z: center.z + u.z * cu + v.z * cv,
  };
}

/**
 * Alle Liniensegmente eines Netzes in Weltkoordinaten: Radialfäden,
 * Fangspiralen und je Anker ein Rahmenfaden vom Netzrand bis zum
 * exakten Ankerpunkt.
 */
export function buildSpiderwebSegments(
  resolved: ResolvedSpiderweb,
): Array<[Vec3, Vec3]> {
  const { placement, center, anchors } = resolved;
  const { n, u, v } = webBasis(placement.normal);
  const segments: Array<[Vec3, Vec3]> = [];

  for (let s = 0; s < placement.spokes; s++) {
    const angle = (s / placement.spokes) * Math.PI * 2;
    segments.push([
      center,
      ringPoint(center, u, v, angle, placement.radius, placement.spokes),
    ]);
  }
  for (let ring = 1; ring <= placement.rings; ring++) {
    const r = (ring / placement.rings) * placement.radius;
    const steps = placement.spokes * 4;
    for (let i = 0; i < steps; i++) {
      const a1 = (i / steps) * Math.PI * 2;
      const a2 = ((i + 1) / steps) * Math.PI * 2;
      segments.push([
        ringPoint(center, u, v, a1, r, placement.spokes),
        ringPoint(center, u, v, a2, r, placement.spokes),
      ]);
    }
  }
  for (const a of anchors) {
    const dx = a.x - center.x;
    const dy = a.y - center.y;
    const dz = a.z - center.z;
    const alongNormal = dx * n.x + dy * n.y + dz * n.z;
    const px = dx - n.x * alongNormal;
    const py = dy - n.y * alongNormal;
    const pz = dz - n.z * alongNormal;
    const angle = Math.atan2(
      px * v.x + py * v.y + pz * v.z,
      px * u.x + py * u.y + pz * u.z,
    );
    segments.push([
      ringPoint(center, u, v, angle, placement.radius, placement.spokes),
      { x: a.x, y: a.y, z: a.z },
    ]);
  }
  return segments;
}

/**
 * Tautropfen sitzen auf Radialfaden×Spirale-Kreuzungen (nicht frei
 * in der Netzfläche) und nur, wenn der Standort `dew` erlaubt.
 */
export function buildSpiderwebDewPoints(
  resolved: ResolvedSpiderweb,
): Vec3[] {
  const { placement, center } = resolved;
  if (!placement.dew || placement.dewCount <= 0) return [];
  const { u, v } = webBasis(placement.normal);
  const points: Vec3[] = [];
  for (let i = 0; i < placement.dewCount; i++) {
    const spoke = i % placement.spokes;
    const ring = 1 + (Math.floor(i / placement.spokes) % placement.rings);
    const angle = (spoke / placement.spokes) * Math.PI * 2;
    const r = (ring / placement.rings) * placement.radius;
    points.push(ringPoint(center, u, v, angle, r, placement.spokes));
  }
  return points;
}
