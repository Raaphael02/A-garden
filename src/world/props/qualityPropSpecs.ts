/**
 * Spezifikationen der hochwertigen Ersatz-Props (Paket D).
 *
 * Reine Daten/Layout-Builder ohne Three.js-Objekte, damit Maße,
 * Bodenkontakt und Collider-Verträglichkeit testbar sind, ohne die
 * Szene zu rendern. Alle Angaben in Metern, lokaler Ursprung wie im
 * jeweiligen Alt-Modell (meist Bodenmitte, y=0 = Standfläche), damit
 * Standorte, Kollisionen und Interaktionen unverändert bleiben.
 */

export interface QualityPropSpec {
  /** Größter horizontaler Abstand eines Bauteils von der Achse. */
  footprintRadius: number;
  /** Gesamthöhe ab lokalem Ursprung. */
  height: number;
  /** Tiefster lokaler Punkt (<= 0 = Bodenkontakt / leicht eingesunken). */
  groundY: number;
  /** Radius des vorhandenen Colliders, falls einer existiert. */
  colliderRadius?: number;
  colliderHeight?: number;
}

export const QUALITY_PROP_SPECS = {
  // Collider: firstMeadowPropLayout r=0.52, h=0.62 (inkl. Bepflanzung).
  wheelbarrow: {
    footprintRadius: 0.52,
    height: 0.62,
    groundY: 0,
    colliderRadius: 0.52,
    colliderHeight: 0.62,
  },
  terracottaPot: { footprintRadius: 0.17, height: 0.34, groundY: 0 },
  // Pfosten-Collider je r=0.10, h=1.12 bei x=±0.55 (worldCollision).
  lavenderDryingRack: {
    footprintRadius: 0.65,
    height: 1.12,
    groundY: 0,
    colliderRadius: 0.1,
    colliderHeight: 1.12,
  },
  // Collider r=0.20/h=0.56 bzw. r=0.16/h=0.42 (worldCollision).
  amphoraLarge: {
    footprintRadius: 0.19,
    height: 0.56,
    groundY: 0,
    colliderRadius: 0.2,
    colliderHeight: 0.56,
  },
  amphoraSmall: {
    footprintRadius: 0.15,
    height: 0.42,
    groundY: 0,
    colliderRadius: 0.16,
    colliderHeight: 0.42,
  },
  // Ursprung = Korbmitte (wie alt), Haken bei +0.44.
  hangingPlanter: { footprintRadius: 0.24, height: 0.56, groundY: -0.12 },
  // Collider r=0.20, h=0.96 (worldCollision).
  owlTotem: {
    footprintRadius: 0.19,
    height: 0.96,
    groundY: 0,
    colliderRadius: 0.2,
    colliderHeight: 0.96,
  },
  cattailCluster: { footprintRadius: 0.3, height: 1.02, groundY: -0.04 },
  mushroom: { footprintRadius: 0.11, height: 0.185, groundY: 0 },
  // Ursprung = alter Laternen-Gruppenursprung; Kette erreicht den Sturz.
  pergolaLantern: { footprintRadius: 0.14, height: 0.39, groundY: -0.17 },
  // Pfosten-Collider r=0.17/h=2.35 bei Radius 1.85 (OuterWorldScenery).
  pavilion: {
    footprintRadius: 2.62,
    height: 3.84,
    groundY: 0,
    colliderRadius: 0.17,
    colliderHeight: 2.35,
  },
  // Ursprung = Stammmitte; Platzierung liegt 0.16 über dem Terrain,
  // Radius 0.20 => 0.04 eingesunken statt schwebend.
  fallenLog: { footprintRadius: 0.8, height: 0.44, groundY: -0.2 },
} as const satisfies Record<string, QualityPropSpec>;

/** Lathe-Profil als [Radius, Höhe]-Paare, Höhe aufsteigend ab 0. */
export type LatheProfile = ReadonlyArray<readonly [number, number]>;

/** Amphore: Fuß, Bauch, Schulter, Hals, ausgestellter Rand. */
export const AMPHORA_PROFILE: LatheProfile = [
  [0.001, 0],
  [0.075, 0],
  [0.085, 0.02],
  [0.07, 0.045],
  [0.115, 0.1],
  [0.155, 0.2],
  [0.165, 0.3],
  [0.145, 0.4],
  [0.1, 0.47],
  [0.072, 0.5],
  [0.068, 0.525],
  [0.09, 0.545],
  [0.092, 0.56],
  [0.07, 0.56],
];

/** Blumentopf: Fußring, konische Wand, Wulstrand, Innenkante. */
export const TERRACOTTA_POT_PROFILE: LatheProfile = [
  [0.001, 0.012],
  [0.085, 0.012],
  [0.095, 0.03],
  [0.088, 0.05],
  [0.12, 0.19],
  [0.132, 0.215],
  [0.152, 0.23],
  [0.155, 0.265],
  [0.14, 0.28],
  [0.122, 0.265],
  [0.118, 0.24],
];

/** Untersetzer zum Topf. */
export const POT_SAUCER_PROFILE: LatheProfile = [
  [0.001, 0],
  [0.11, 0],
  [0.15, 0.012],
  [0.165, 0.035],
  [0.15, 0.04],
  [0.12, 0.022],
];

/** Geflochtener Hängekorb: flacher Boden, bauchige Wand, Randwulst. */
export const HANGING_BASKET_PROFILE: LatheProfile = [
  [0.001, -0.1],
  [0.085, -0.1],
  [0.13, -0.075],
  [0.165, -0.03],
  [0.185, 0.03],
  [0.19, 0.075],
  [0.175, 0.1],
  [0.155, 0.085],
];

/** Pilzstiel mit Fußknolle und Ringzone. */
export const MUSHROOM_STEM_PROFILE: LatheProfile = [
  [0.001, 0],
  [0.042, 0],
  [0.046, 0.018],
  [0.032, 0.05],
  [0.027, 0.1],
  [0.034, 0.118],
  [0.026, 0.132],
  [0.03, 0.145],
];

/** Pilzhut: gewölbte Oberseite, eingerollter Rand, Lamellen-Unterseite. */
export const MUSHROOM_CAP_PROFILE: LatheProfile = [
  [0.028, 0.128],
  [0.06, 0.118],
  [0.098, 0.112],
  [0.11, 0.122],
  [0.105, 0.14],
  [0.08, 0.165],
  [0.045, 0.18],
  [0.001, 0.185],
];

/** Rohrkolben-Kopf: abgerundete Walze statt glattem Zylinder. */
export const CATTAIL_HEAD_PROFILE: LatheProfile = [
  [0.001, 0],
  [0.02, 0.012],
  [0.031, 0.045],
  [0.033, 0.11],
  [0.03, 0.175],
  [0.02, 0.205],
  [0.001, 0.22],
];

/** Laternenkappe: geschwungener Schirm mit Knopf. */
export const LANTERN_CAP_PROFILE: LatheProfile = [
  [0.135, 0],
  [0.128, 0.018],
  [0.095, 0.055],
  [0.055, 0.085],
  [0.028, 0.1],
  [0.03, 0.125],
  [0.001, 0.135],
];

/** Laternenglas: leicht bauchig statt Sechskant-Prisma. */
export const LANTERN_GLASS_PROFILE: LatheProfile = [
  [0.062, -0.085],
  [0.082, -0.06],
  [0.092, -0.01],
  [0.088, 0.04],
  [0.07, 0.075],
  [0.058, 0.085],
];

/** Gedrechselter Pavillon-Pfosten (Höhe 2.22, Fuß auf Deckoberkante). */
export const PAVILION_POST_PROFILE: LatheProfile = [
  [0.105, 0],
  [0.11, 0.05],
  [0.075, 0.1],
  [0.068, 0.35],
  [0.082, 0.62],
  [0.066, 0.95],
  [0.062, 1.45],
  [0.078, 1.78],
  [0.068, 2.02],
  [0.095, 2.12],
  [0.1, 2.22],
];

/** Eulen-Totem-Körper: Ei-Profil für den geschnitzten Vogel. */
export const OWL_BODY_PROFILE: LatheProfile = [
  [0.001, 0],
  [0.09, 0.01],
  [0.135, 0.07],
  [0.15, 0.16],
  [0.135, 0.26],
  [0.095, 0.33],
  [0.001, 0.36],
];

export interface BoxSpec {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  color: string;
}

const WOOD_TONES = ['#8a6544', '#7d5a3c', '#93704c', '#755334'] as const;

/**
 * Schubkarren-Mulde aus Latten: Bodenplanken, drei Reihen Seiten- und
 * Endlatten mit Fugen, nach oben ausgestellt. Mulde oben 0.58 x 0.85
 * wie das alte Box-Modell, Boden schmaler (0.44 x 0.68).
 */
export function buildWheelbarrowSlats(): BoxSpec[] {
  const slats: BoxSpec[] = [];
  // Boden: 4 Planken längs (Z), Fugen dazwischen.
  for (let i = 0; i < 4; i++) {
    slats.push({
      position: [-0.165 + i * 0.11, 0.3, 0],
      rotation: [0, 0, 0],
      scale: [0.098, 0.028, 0.68],
      color: WOOD_TONES[i % WOOD_TONES.length],
    });
  }
  const rows = 3;
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    const y = 0.345 + r * 0.058;
    const halfW = 0.225 + t * 0.06;
    const halfL = 0.345 + t * 0.075;
    const tilt = 0.42;
    for (const side of [-1, 1]) {
      // Seitenlatten (Längsseiten), oben nach außen geneigt.
      slats.push({
        position: [side * halfW, y, 0],
        rotation: [0, 0, -side * tilt],
        scale: [0.026, 0.052, halfL * 2],
        color: WOOD_TONES[(r + (side > 0 ? 1 : 0)) % WOOD_TONES.length],
      });
      // Endlatten (Stirnseiten).
      slats.push({
        position: [0, y, side * halfL],
        rotation: [side * tilt, 0, 0],
        scale: [halfW * 2, 0.052, 0.026],
        color: WOOD_TONES[(r + 2 + (side > 0 ? 1 : 0)) % WOOD_TONES.length],
      });
    }
  }
  // Eckleisten verbinden die Lattenreihen sichtbar.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      slats.push({
        position: [sx * 0.262, 0.405, sz * 0.392],
        rotation: [sz * 0.3, 0, -sx * 0.3],
        scale: [0.04, 0.2, 0.04],
        color: '#6b4c30',
      });
    }
  }
  return slats;
}

export interface PavilionRoofRing {
  /** Radius der Schindelmitten in dieser Reihe. */
  radius: number;
  y: number;
  count: number;
  width: number;
  length: number;
}

/** Pavillon-Dach: Traufe r=2.62 bei y=2.42, First y=3.62 (alt: Kegel
 *  r=2.55, Basis 2.325, Spitze 3.575 — Silhouette bleibt). */
export const PAVILION_ROOF = {
  eaveRadius: 2.62,
  eaveY: 2.42,
  apexY: 3.62,
  get slopeAngle() {
    return Math.atan2(this.apexY - this.eaveY, this.eaveRadius);
  },
} as const;

export function buildPavilionShingleRings(): PavilionRoofRing[] {
  const rings: PavilionRoofRing[] = [];
  const rows = 6;
  for (let r = 0; r < rows; r++) {
    const t = r / rows;
    const radius = PAVILION_ROOF.eaveRadius * (1 - t * 0.88);
    const y =
      PAVILION_ROOF.eaveY +
      (PAVILION_ROOF.apexY - PAVILION_ROOF.eaveY) * (t * 0.88) +
      0.015;
    const count = Math.max(8, Math.round((2 * Math.PI * radius) / 0.34));
    rings.push({
      radius,
      y,
      count,
      width: ((2 * Math.PI * radius) / count) * 1.08,
      length: 0.34,
    });
  }
  return rings;
}

/** Deckplanken des Pavillons: Reihen quer, Länge ans Achteck angepasst,
 *  Oberkante y=0.28 wie die alte Plattform. */
export function buildPavilionDeckPlanks(): BoxSpec[] {
  const planks: BoxSpec[] = [];
  const deckRadius = 2.42;
  for (let i = 0; i < 15; i++) {
    const z = -2.1 + i * 0.3;
    const halfChord = Math.sqrt(Math.max(0.1, deckRadius ** 2 - z ** 2));
    // Achteck-Kappung: flache Seiten bei |x| <= 2.42*cos(22.5°).
    const halfLen = Math.min(halfChord, 2.24);
    planks.push({
      position: [0, 0.26, z],
      rotation: [0, 0, 0],
      scale: [halfLen * 2, 0.04, 0.27],
      color: WOOD_TONES[i % WOOD_TONES.length],
    });
  }
  return planks;
}

export interface CattailInstance {
  x: number;
  y: number;
  z: number;
  azimuth: number;
  lean: number;
  scale: number;
}

function hash01(seed: number): number {
  let h = (seed * 2654435761) >>> 0;
  h ^= h >> 15;
  h = (h * 2246822519) >>> 0;
  h ^= h >> 13;
  return (h >>> 0) / 4294967296;
}

/**
 * Rohrkolben-Bestand für alle Ufer-Cluster: je Cluster 3 Stängel mit
 * Kopf plus 5 lange Blätter. Deterministisch aus dem Cluster-Index.
 */
export function buildCattailInstances(
  clusters: ReadonlyArray<{ x: number; y: number; z: number }>,
): { stems: CattailInstance[]; heads: CattailInstance[]; leaves: CattailInstance[] } {
  const stems: CattailInstance[] = [];
  const heads: CattailInstance[] = [];
  const leaves: CattailInstance[] = [];
  clusters.forEach((cluster, ci) => {
    for (let s = 0; s < 3; s++) {
      const seed = ci * 31 + s * 7 + 3;
      const azimuth = hash01(seed) * Math.PI * 2;
      const lean = 0.04 + hash01(seed + 1) * 0.1;
      const scale = 0.88 + hash01(seed + 2) * 0.24;
      const ox = (s - 1) * 0.14;
      const oz = ((s * 2) % 3 - 1) * 0.08;
      const base = {
        x: cluster.x + ox,
        y: cluster.y,
        z: cluster.z + oz,
        azimuth,
        lean,
        scale,
      };
      stems.push(base);
      // Kopf sitzt am geneigten Stängelende (Stängelhöhe 0.78*scale).
      const headBaseY = 0.56 * scale;
      heads.push({
        ...base,
        x: base.x + Math.sin(azimuth) * Math.sin(lean) * headBaseY,
        y: base.y + Math.cos(lean) * headBaseY,
        z: base.z + Math.cos(azimuth) * Math.sin(lean) * headBaseY,
      });
    }
    for (let l = 0; l < 5; l++) {
      const seed = ci * 47 + l * 11 + 5;
      leaves.push({
        x: cluster.x + (hash01(seed) - 0.5) * 0.3,
        y: cluster.y - 0.02,
        z: cluster.z + (hash01(seed + 1) - 0.5) * 0.24,
        azimuth: (l / 5) * Math.PI * 2 + hash01(seed + 2) * 0.7,
        lean: 0.35 + hash01(seed + 3) * 0.45,
        scale: 0.8 + hash01(seed + 4) * 0.4,
      });
    }
  });
  return { stems, heads, leaves };
}

export interface FallenLogPlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
}

/**
 * Teil-Transformationen der gefallenen Stämme für Instancing:
 * Schnittflächen an beiden Enden (±0.775 lokal), Mooskissen oben,
 * ein Aststumpf je Stamm. Rotation um Y wie die Platzierung.
 */
export function buildFallenLogParts(logs: ReadonlyArray<FallenLogPlacement>) {
  const rotate = (log: FallenLogPlacement, lx: number, ly: number, lz: number) => {
    const cos = Math.cos(log.rotY);
    const sin = Math.sin(log.rotY);
    return {
      x: log.x + (lx * cos + lz * sin) * log.scale,
      y: log.y + ly * log.scale,
      z: log.z + (-lx * sin + lz * cos) * log.scale,
      rotY: log.rotY,
      scale: log.scale,
    };
  };
  return {
    logs: logs.map((log) => ({ ...log })),
    endCaps: logs.flatMap((log) => [
      { ...rotate(log, -0.772, 0, 0.012), side: -1 as const },
      { ...rotate(log, 0.772, 0, -0.012), side: 1 as const },
    ]),
    moss: logs.map((log, i) =>
      rotate(log, -0.22 + (i % 3) * 0.18, 0.15, 0.03),
    ),
    stubs: logs.map((log, i) =>
      rotate(log, 0.28 - (i % 2) * 0.5, 0.12, -0.08),
    ),
  };
}

/** Lavendel-Bündel am Trockengestell: 4 Bündel an der Querstange. */
export function buildDryingBundles(): Array<{ x: number; hangY: number; scale: number }> {
  return [-0.36, -0.12, 0.12, 0.36].map((x, i) => ({
    x,
    hangY: 1.0,
    scale: 0.92 + (i % 2) * 0.14,
  }));
}
