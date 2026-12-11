/**
 * Paket D – Globaler Objekt-Audit: reine Geometrie-/Platzierungs-Specs
 * für die Ersatzmodelle der schwächsten Alt-Objekte.
 *
 * Alle Maße sind lokal zum Gruppenursprung des jeweiligen Alt-Modells,
 * Fußabdrücke und Sitzflächenhöhen bleiben identisch, damit
 * Interaktionen, Sitzpunkte und Kollisionen unverändert bleiben.
 * Die Specs sind bewusst datenrein (kein three.js), damit die
 * Konstruktion (schwebende Teile, Sitzhöhe, Fundamenttiefe) per
 * Unit-Test geprüft werden kann statt nur visuell.
 */

export type LatheProfile = ReadonlyArray<readonly [number, number]>;

export interface BoxPart {
  /** Mittelpunkt lokal */
  pos: readonly [number, number, number];
  /** Kantenlängen */
  size: readonly [number, number, number];
  /** Rotation um X (Rückenlehnen-Neigung), sonst 0 */
  rotX?: number;
  role: 'leg' | 'seat-slat' | 'back-post' | 'back-slat' | 'armrest' | 'stretcher' | 'footing';
}

// ---------------------------------------------------------------------------
// Bank (Ersatz für die Massivplatten-Bänke der erweiterten Gebiete,
// die Tee-Bänke der ersten Wiese und die Talblick-Plattenbank).
// Alt-Fehler: Sitz und Rückenlehne waren je eine massive Platte, die
// Rückenlehne der Expanded-Bänke hing ohne Pfosten 3 cm über den
// Armlehnen in der Luft.
// ---------------------------------------------------------------------------

export interface SlattedBenchSpec {
  length: number;
  depth: number;
  /** Oberkante der Sitzlatten (== SEAT_SURFACE_Y des Alt-Modells) */
  seatTopY: number;
  withBackrest: boolean;
  parts: BoxPart[];
  /** Lokale Fußpunkte der vier Beine (für Terrain-Fundamente) */
  legFootprints: ReadonlyArray<readonly [number, number]>;
}

export function buildSlattedBenchSpec(options: {
  length: number;
  depth: number;
  seatTopY: number;
  withBackrest: boolean;
}): SlattedBenchSpec {
  const { length, depth, seatTopY, withBackrest } = options;
  const parts: BoxPart[] = [];
  const legX = length / 2 - 0.14;
  const legZ = depth / 2 - 0.07;
  const slatThick = 0.04;
  const seatY = seatTopY - slatThick / 2;

  // Vier Beine, leicht nach außen gespreizt wirkend über Fußleisten
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.push({
        pos: [sx * legX, seatTopY / 2 - 0.02, sz * legZ],
        size: [0.07, seatTopY - 0.04, 0.07],
        role: 'leg',
      });
    }
    // Fußleiste je Seite (verteilt die Last, verdeckt den Übergang
    // zum Terrain-Fundament)
    parts.push({
      pos: [sx * legX, 0.025, 0],
      size: [0.1, 0.05, depth - 0.02],
      role: 'stretcher',
    });
    // Seitenzarge unter den Sitzlatten
    parts.push({
      pos: [sx * legX, seatTopY - slatThick - 0.035, 0],
      size: [0.06, 0.07, depth - 0.04],
      role: 'stretcher',
    });
  }
  // Längsstrebe zwischen den Beinpaaren
  parts.push({
    pos: [0, 0.14, -legZ],
    size: [legX * 2, 0.05, 0.045],
    role: 'stretcher',
  });

  // Sitzlatten mit Fugen statt Massivplatte
  const slatCount = 4;
  const slatDepth = (depth - 0.04 - (slatCount - 1) * 0.018) / slatCount;
  for (let i = 0; i < slatCount; i++) {
    const z = -depth / 2 + 0.02 + slatDepth / 2 + i * (slatDepth + 0.018);
    parts.push({
      pos: [0, seatY, z],
      size: [length - 0.06, slatThick, slatDepth],
      role: 'seat-slat',
    });
  }

  if (withBackrest) {
    const backTilt = -0.14;
    const postTopY = seatTopY + 0.48;
    // Rückenpfosten: laufen vom hinteren Bein (Boden) bis über die
    // oberste Rückenlatte – die Lehne hängt damit an der Konstruktion
    // statt frei zu schweben.
    for (const sx of [-1, 1]) {
      parts.push({
        pos: [sx * legX, postTopY / 2, -legZ - 0.035],
        size: [0.065, postTopY, 0.065],
        rotX: backTilt * 0.55,
        role: 'back-post',
      });
      // Armlehne auf vorderem Bein + Rückenpfosten abgestützt
      parts.push({
        pos: [sx * legX, seatTopY + 0.19, 0.01],
        size: [0.075, 0.04, depth + 0.06],
        role: 'armrest',
      });
      parts.push({
        pos: [sx * legX, seatTopY + 0.085, legZ],
        size: [0.055, 0.17, 0.055],
        role: 'leg',
      });
    }
    // Zwei Rückenlatten, an den Pfosten befestigt
    for (const [dy, h] of [
      [0.24, 0.11],
      [0.4, 0.13],
    ] as const) {
      parts.push({
        pos: [0, seatTopY + dy, -legZ - 0.055 - dy * 0.08],
        size: [length - 0.1, h, 0.035],
        rotX: backTilt,
        role: 'back-slat',
      });
    }
  }

  return {
    length,
    depth,
    seatTopY,
    withBackrest,
    parts,
    legFootprints: [
      [-legX, -legZ],
      [-legX, legZ],
      [legX, -legZ],
      [legX, legZ],
    ],
  };
}

/**
 * Fundamenttiefe unter einem Bein: Das Alt-Modell stand waagerecht auf
 * der Mittelhöhe; am Hang schwebte ein Bein bis 14 cm über dem Boden,
 * das andere sank ein. Das Fundament (Steinpad) reicht vom Beinfuß
 * (lokal y=0) bis `sink` unter die lokale Geländehöhe am Bein.
 * Rückgabe: Unterkante lokal (negativ = unter Gruppenursprung) und
 * Höhe des Pads; 0 Höhe, wenn das Bein schon im Boden steht.
 */
export function footingForGroundRelY(
  groundRelY: number,
  sink = 0.07,
): { bottomY: number; height: number } {
  const bottomY = Math.min(0, groundRelY - sink);
  const topY = 0.03; // Pad ragt 3 cm in den Beinfuß hinein (keine Fuge)
  return { bottomY, height: Math.max(0, topY - bottomY) };
}

/** Weltposition eines lokalen Punkts bei Y-Rotation (three.js-Konvention). */
export function localToWorldXZ(
  originX: number,
  originZ: number,
  rotY: number,
  localX: number,
  localZ: number,
): { x: number; z: number } {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return {
    x: originX + localX * cos + localZ * sin,
    z: originZ - localX * sin + localZ * cos,
  };
}

// ---------------------------------------------------------------------------
// Lathe-Profile (Ersatz für Kugel-/Zylinder-Platzhalter: Teekanne,
// Tasse, Gießkanne, Laternen-Glas, Orchideen-Schale, Tischfuß)
// ---------------------------------------------------------------------------

/** Teekanne: Fußring, bauchiger Körper, Schulter, Deckelansatz. Höhe 0,17. */
export const TEAPOT_PROFILE: LatheProfile = [
  [0.001, 0],
  [0.052, 0],
  [0.058, 0.012],
  [0.082, 0.045],
  [0.088, 0.085],
  [0.076, 0.122],
  [0.052, 0.142],
  [0.048, 0.152],
  [0.056, 0.158],
  [0.04, 0.17],
  [0.001, 0.174],
];

/** Porzellantasse mit Fuß und ausladendem Rand. Höhe 0,065. */
export const TEACUP_PROFILE: LatheProfile = [
  [0.001, 0],
  [0.026, 0],
  [0.028, 0.008],
  [0.02, 0.014],
  [0.034, 0.03],
  [0.043, 0.055],
  [0.045, 0.065],
];

/** Untertasse. Höhe 0,014, Radius 0,068 (wie Alt-Modell). */
export const SAUCER_PROFILE: LatheProfile = [
  [0.001, 0.004],
  [0.03, 0.002],
  [0.052, 0.006],
  [0.068, 0.014],
];

/** Gießkannen-Körper: Fuß, Bauch, Schulter, Einfüllöffnung. Höhe 0,24. */
export const WATERING_CAN_PROFILE: LatheProfile = [
  [0.001, 0],
  [0.1, 0],
  [0.118, 0.02],
  [0.125, 0.09],
  [0.112, 0.17],
  [0.082, 0.215],
  [0.058, 0.232],
  [0.06, 0.24],
];

/** Laternen-Glas (Messinglaterne): leicht gebaucht. Höhe 0,19. */
export const BRASS_LANTERN_GLASS_PROFILE: LatheProfile = [
  [0.052, 0],
  [0.066, 0.03],
  [0.07, 0.095],
  [0.064, 0.16],
  [0.05, 0.19],
];

/** Orchideen-Schale (Sammelstelle Gewächshaus). Höhe 0,13, Radius 0,3. */
export const ORCHID_BOWL_PROFILE: LatheProfile = [
  [0.001, 0],
  [0.14, 0],
  [0.16, 0.02],
  [0.24, 0.06],
  [0.29, 0.105],
  [0.3, 0.13],
  [0.285, 0.132],
  [0.26, 0.1],
];

/** Gedrechselter Tischfuß (Tee-Tisch erste Wiese). Höhe 0,66. */
export const TABLE_PEDESTAL_PROFILE: LatheProfile = [
  [0.001, 0],
  [0.2, 0],
  [0.21, 0.025],
  [0.1, 0.06],
  [0.07, 0.16],
  [0.095, 0.3],
  [0.065, 0.44],
  [0.09, 0.56],
  [0.13, 0.63],
  [0.13, 0.66],
  [0.001, 0.66],
];

// ---------------------------------------------------------------------------
// Geflochtener Korb (Picknickkorb Pickup + Picknickplatz).
// Alt-Modell: eine Box + Torus-Griff. Neu: verjüngter Korpus aus
// horizontalen Weidenbändern und vertikalen Staken, geteilter Deckel.
// ---------------------------------------------------------------------------

export interface WickerBasketSpec {
  width: number;
  depth: number;
  height: number;
  /** Horizontale Bänder: [yMitte, Halbbreite, Halbtiefe] */
  bands: ReadonlyArray<readonly [number, number, number]>;
  /** Staken-Positionen auf dem Umfang (x, z) */
  stakes: ReadonlyArray<readonly [number, number]>;
}

export function buildWickerBasketSpec(
  width: number,
  depth: number,
  height: number,
): WickerBasketSpec {
  const bandCount = 5;
  const bands: Array<readonly [number, number, number]> = [];
  for (let i = 0; i < bandCount; i++) {
    const t = i / (bandCount - 1);
    // Korpus verjüngt sich zum Boden (82 % der oberen Weite)
    const flare = 0.82 + 0.18 * t;
    bands.push([
      0.02 + t * (height - 0.04),
      (width / 2) * flare,
      (depth / 2) * flare,
    ]);
  }
  const stakes: Array<readonly [number, number]> = [];
  const perLong = 7;
  const perShort = 5;
  for (let i = 0; i < perLong; i++) {
    const x = -width / 2 + (i / (perLong - 1)) * width;
    stakes.push([x, depth / 2], [x, -depth / 2]);
  }
  for (let i = 1; i < perShort - 1; i++) {
    const z = -depth / 2 + (i / (perShort - 1)) * depth;
    stakes.push([width / 2, z], [-width / 2, z]);
  }
  return { width, depth, height, bands, stakes };
}

// ---------------------------------------------------------------------------
// Sammelstellen: Alt-Modell war für alle 7 Arten derselbe braune
// Topf mit drei grünen Kugeln (Art nur an der Blütenfarbe erkennbar,
// „Kleefleck“/„Kamillenfeld“ standen im Topf). Neu: art-eigene
// Beet-Layouts im gleichen Fußabdruck (r ≤ 0,45).
// ---------------------------------------------------------------------------

export type GatherKind =
  | 'clover'
  | 'forest-herb'
  | 'lavender'
  | 'glow-berries'
  | 'chamomile'
  | 'brook-mint'
  | 'orchid-bowl';

export interface GatherLayout {
  kind: GatherKind;
  /** Pflanzpositionen im Beet (x, z, Skalierung, Rotation) */
  plants: ReadonlyArray<readonly [number, number, number, number]>;
  /** Frucht-/Blütenpositionen, nur sichtbar wenn erntereif */
  yieldPoints: ReadonlyArray<readonly [number, number, number]>;
  /** Beet-Radius (Fußabdruck wie Alt-Topf r=0,38 plus Rand) */
  bedRadius: number;
}

function ringPositions(
  count: number,
  radius: number,
  phase: number,
): Array<readonly [number, number]> {
  return Array.from({ length: count }, (_, i) => {
    const a = phase + (i / count) * Math.PI * 2;
    return [Math.cos(a) * radius, Math.sin(a) * radius] as const;
  });
}

export function buildGatherLayout(kind: GatherKind): GatherLayout {
  const bedRadius = 0.44;
  switch (kind) {
    case 'lavender': {
      const plants = [
        [0, 0, 1.15, 0.4],
        ...ringPositions(5, 0.24, 0.3).map(
          ([x, z], i) => [x, z, 0.9 + (i % 3) * 0.12, i * 1.26] as const,
        ),
      ] as const;
      return { kind, plants, yieldPoints: [], bedRadius };
    }
    case 'chamomile': {
      const plants = [
        [0, 0, 1.05, 0.2],
        ...ringPositions(6, 0.26, 0.1).map(
          ([x, z], i) => [x, z, 0.85 + (i % 2) * 0.2, i * 1.05] as const,
        ),
      ] as const;
      return { kind, plants, yieldPoints: [], bedRadius };
    }
    case 'clover': {
      const plants = ringPositions(9, 0.27, 0.15).map(
        ([x, z], i) => [x, z, 0.8 + (i % 3) * 0.15, i * 0.7] as const,
      );
      const yieldPoints = ringPositions(5, 0.18, 0.6).map(
        ([x, z]) => [x, 0.16, z] as const,
      );
      return {
        kind,
        plants: [[0, 0, 1, 0], ...plants],
        yieldPoints,
        bedRadius,
      };
    }
    case 'forest-herb': {
      const plants = [
        [0, 0, 1.1, 0.3],
        ...ringPositions(4, 0.25, 0.8).map(
          ([x, z], i) => [x, z, 0.8 + (i % 2) * 0.18, i * 1.57] as const,
        ),
      ] as const;
      const yieldPoints = ringPositions(4, 0.16, 0.2).map(
        ([x, z]) => [x, 0.3, z] as const,
      );
      return { kind, plants, yieldPoints, bedRadius };
    }
    case 'brook-mint': {
      const plants = ringPositions(8, 0.24, 0.4).map(
        ([x, z], i) => [x, z, 0.85 + (i % 3) * 0.14, i * 0.79] as const,
      );
      return {
        kind,
        plants: [[0, 0, 1.05, 0.1], ...plants],
        yieldPoints: ringPositions(6, 0.15, 0).map(
          ([x, z]) => [x, 0.34, z] as const,
        ),
        bedRadius,
      };
    }
    case 'glow-berries': {
      const plants = [
        [0, 0, 1.05, 0.5],
        ...ringPositions(3, 0.26, 1.1).map(
          ([x, z], i) => [x, z, 0.75 + i * 0.1, i * 2.1] as const,
        ),
      ] as const;
      const yieldPoints = [
        ...ringPositions(7, 0.3, 0.3).map(
          ([x, z], i) => [x, 0.32 + (i % 3) * 0.09, z] as const,
        ),
        [0, 0.52, 0] as const,
      ];
      return { kind, plants, yieldPoints, bedRadius };
    }
    case 'orchid-bowl': {
      const plants = ringPositions(3, 0.13, 0.5).map(
        ([x, z], i) => [x, z, 0.9 + i * 0.12, i * 2.1] as const,
      );
      const yieldPoints = plants.map(
        ([x, z]) => [x * 1.4, 0.52, z * 1.4] as const,
      );
      return { kind, plants, yieldPoints, bedRadius: 0.32 };
    }
  }
}
