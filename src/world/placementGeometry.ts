import {
  GARDEN_HOUSE_DOOR_HALF_WIDTH,
  GARDEN_HOUSE_DOOR_HEIGHT,
  GARDEN_HOUSE_DOOR_LOCAL_X,
  GARDEN_HOUSE_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_HALF_D,
  GARDEN_HOUSE_INTERIOR_HALF_D,
  GARDEN_HOUSE_WALL_THICKNESS,
} from './gardenHouseLayout';
import { getAreaHeight, TREEHOUSE_DECK_HEIGHT } from './terrainMath';
import { GREENHOUSE_RADIUS } from './weatherShelter';

/**
 * Gemeinsame Geometrie-/Platzierungskonstanten für Props, deren sichtbare
 * Konstruktion, Interaktionspunkt und Kollision an mehreren Stellen
 * (Katalog, Szenerie, Tests) übereinstimmen müssen. Reine Logik, kein
 * Rendering — damit Endlagen ohne Browser prüfbar sind.
 */

// ---------------------------------------------------------------------------
// 1. Baumhaus-Seilwinde / Korb
// ---------------------------------------------------------------------------

/** Mechanismus-Position auf dem Deck (worldInteractionCatalog). */
export const PULLEY_HOIST_POS = { x: 2.85, z: 2.45 } as const;
/** Korb hängt am Ausleger 0,52 m östlich des Mastfußes. */
export const PULLEY_BASKET_OFFSET_X = 0.52;
/** Rollenmitte über Deck, Rollenradius (sichtbare Konstruktion). */
export const PULLEY_WHEEL_LOCAL_Y = 1.28;
export const PULLEY_WHEEL_RADIUS = 0.11;
/** Korbkörper: Zentrum = Gruppenursprung, halbe Höhe bis zur Unterkante. */
export const PULLEY_BASKET_HALF_HEIGHT = 0.12;
/** Zentraler Aufhängering über dem Korbrand (relativ zum Korbzentrum). */
export const PULLEY_BASKET_RING_LOCAL_Y = 0.34;
/** Eingeholte Lage: Korbzentrum über Deck. */
export const PULLEY_BASKET_RAISED_LOCAL_Y = 0.45;

export function getPulleyBasketWorldXZ(): { x: number; z: number } {
  return {
    x: PULLEY_HOIST_POS.x + PULLEY_BASKET_OFFSET_X,
    z: PULLEY_HOIST_POS.z,
  };
}

/**
 * Abgesenkte Endlage (relativ zur Deckhöhe): Die Korbunterkante steht
 * exakt auf dem Gelände unter dem Ausleger — nicht auf Deckhöhe und
 * nicht schwebend. Früher war der Endwert -0,85 fest verdrahtet, was
 * den Korb 1,28 m über dem Boden hängen ließ.
 */
export function getPulleyBasketLoweredLocalY(): number {
  const { x, z } = getPulleyBasketWorldXZ();
  const groundY = getAreaHeight('treehouse', x, z);
  return groundY - TREEHOUSE_DECK_HEIGHT + PULLEY_BASKET_HALF_HEIGHT;
}

/** Welt-Y der Korbunterkante in der abgesenkten Endlage. */
export function getPulleyBasketLoweredBottomWorldY(): number {
  return (
    TREEHOUSE_DECK_HEIGHT +
    getPulleyBasketLoweredLocalY() -
    PULLEY_BASKET_HALF_HEIGHT
  );
}

/**
 * Sichtbare Seillänge zwischen Rollenunterseite und Aufhängering für
 * eine beliebige Korblage (lokal zur Deckhöhe). Das Seil wird daraus
 * jeden Frame skaliert, statt mit fester Länge von der Rolle abzureißen.
 */
export function getPulleyRopeLength(basketLocalY: number): number {
  const wheelBottomY = PULLEY_WHEEL_LOCAL_Y - PULLEY_WHEEL_RADIUS;
  const ringY = basketLocalY + PULLEY_BASKET_RING_LOCAL_Y;
  return Math.max(0.05, wheelBottomY - ringY);
}

// ---------------------------------------------------------------------------
// 1b. Sitzpose der Figur & Kissen-Platzierungen
// ---------------------------------------------------------------------------

/**
 * Sitzpose (GardenCharacter3D): Der Körper-Pivot senkt sich beim Sitzen
 * um 0,24 m unter den Sitzpunkt (Root-Y), die Hüftgelenke liegen lokal
 * bei y = 0,44. Die Hüfte sitzt also 0,20 m über dem Sitzpunkt. Damit
 * Gesäß/Oberschenkel (Kapselradius 0,056 + Rock/Polsterung) auf der
 * Sitzfläche aufliegen statt darüber zu schweben, gehört die Hüfte nur
 * ~0,095 m über die Fläche — der Sitzpunkt liegt damit 0,105 m UNTER
 * der Sitzfläche. Früher wurde der Sitzpunkt auf/über die Fläche
 * gesetzt, was die Figur sichtbar in der Luft sitzen ließ.
 */
export const SIT_BODY_PIVOT_Y = -0.24;
export const SIT_HIP_LOCAL_Y = 0.44;
export const SIT_HIP_ABOVE_SURFACE = 0.095;

/** Root-Y (Sitzpunkt) für eine Sitzfläche der Höhe `surfaceY`. */
export function getSitRootYForSurface(surfaceY: number): number {
  return (
    surfaceY + SIT_HIP_ABOVE_SURFACE - (SIT_HIP_LOCAL_Y + SIT_BODY_PIVOT_Y)
  );
}

/**
 * Rock in der Sitzpose: Er muss vorn über die Oberschenkel fallen
 * (Saum vorn tiefer) und hinten auf der Sitzfläche ruhen, statt mit
 * negativer X-Rotation den hinteren Saum durch die Fläche zu drücken
 * und den vorderen hochzuheben. Maße des Außenrocks: Mitte y = 0,57
 * (relativ Körper-Pivot), Höhe 0,35, Saumradius 0,245.
 */
export const SKIRT_SIT_ROT_X = 0.26;
export const SKIRT_SIT_FORWARD_Z = 0.04;
export const SKIRT_SIT_FLARE = 1.07;
export const SKIRT_CENTER_LOCAL_Y = 0.57;
export const SKIRT_HEIGHT = 0.35;
export const SKIRT_HEM_RADIUS = 0.245;

/**
 * Y des Rocksaums relativ zum Sitzpunkt (Root) in der Sitzpose.
 * `front` = vorderer Saum (+Z, über den Oberschenkeln).
 */
export function getSkirtSitHemRootY(front: boolean): number {
  const z = front ? SKIRT_HEM_RADIUS : -SKIRT_HEM_RADIUS;
  const hemLocalY =
    -(SKIRT_HEIGHT / 2) * Math.cos(SKIRT_SIT_ROT_X) -
    z * Math.sin(SKIRT_SIT_ROT_X);
  return SIT_BODY_PIVOT_Y + SKIRT_CENTER_LOCAL_Y + hemLocalY;
}

/**
 * Mondpool-Steinstufen als gemeinsame Spezifikation für Renderer und
 * Sitzpunkt. Gesessen wird auf der mittleren Stufe (x = 0); deren
 * Oberkante ist centerY + height / 2 = 0,30 m. Der frühere Sitzwert
 * 0,32 m lag 2 cm über dieser Stufe und ließ die Figur schweben.
 */
export const STONE_STEPS = [
  { x: -0.44, centerY: 0.13, width: 0.42, height: 0.26, depth: 0.46 },
  { x: 0, centerY: 0.15, width: 0.42, height: 0.3, depth: 0.46 },
  { x: 0.44, centerY: 0.17, width: 0.42, height: 0.34, depth: 0.46 },
] as const;
export const STONE_STEPS_SEAT_SURFACE_Y =
  STONE_STEPS[1].centerY + STONE_STEPS[1].height / 2;

/**
 * Fliegenpilz-Hut als Ellipsoid. Die weißen Hutpunkte werden aus der
 * Hutoberfläche abgeleitet; feste Y-Werte lagen früher teilweise
 * vollständig unter der gewölbten Oberfläche und waren unsichtbar.
 */
export const TOADSTOOL_CAP = {
  centerY: 0.38,
  radius: 0.42,
  scaleX: 1.1,
  scaleY: 0.55,
  scaleZ: 1.1,
  spotRadius: 0.055,
  spotScaleY: 0.35,
} as const;
export const TOADSTOOL_SPOT_XZ = [
  [0.16, 0.1],
  [-0.2, -0.06],
  [0.02, -0.18],
  [-0.08, 0.22],
] as const;

export function getToadstoolCapSurfaceY(x: number, z: number): number {
  const normalized =
    (x / (TOADSTOOL_CAP.radius * TOADSTOOL_CAP.scaleX)) ** 2 +
    (z / (TOADSTOOL_CAP.radius * TOADSTOOL_CAP.scaleZ)) ** 2;
  return (
    TOADSTOOL_CAP.centerY +
    TOADSTOOL_CAP.radius *
      TOADSTOOL_CAP.scaleY *
      Math.sqrt(Math.max(0, 1 - normalized))
  );
}

export function getToadstoolSpotPlacements(): Array<{
  position: [number, number, number];
  surfaceY: number;
}> {
  const spotHalfHeight =
    TOADSTOOL_CAP.spotRadius * TOADSTOOL_CAP.spotScaleY;
  return TOADSTOOL_SPOT_XZ.map(([x, z]) => {
    const surfaceY = getToadstoolCapSurfaceY(x, z);
    return {
      // Unterer Teil eingebettet, oberer Teil sichtbar: kein Schweben
      // und kein vollständig im Hut vergrabener Punkt.
      position: [x, surfaceY - spotHalfHeight * 0.35, z],
      surfaceY,
    };
  });
}

/**
 * Mond-Orchidee unter Glasglocke. Maße und Blütenlagen sind Daten,
 * damit Renderer und Tests dieselbe Hüllgeometrie verwenden. Der
 * Fußabdruck bleibt der bisherige Sockelradius 0,30 m; alle Blüten
 * bleiben innerhalb der sich verjüngenden Glasglocke.
 */
export const ORCHID_CLOCHE = {
  baseRadiusBottom: 0.3,
  baseRadiusTop: 0.26,
  baseHeight: 0.68,
  trayY: 0.7,
  soilY: 0.73,
  glassBottomY: 0.67,
  glassShoulderY: 1.02,
  glassTopY: 1.13,
  glassRadiusBottom: 0.22,
  glassRadiusTop: 0.185,
} as const;

export function getOrchidGlassRadiusAtY(y: number): number {
  if (y <= ORCHID_CLOCHE.glassShoulderY) {
    const t =
      (y - ORCHID_CLOCHE.glassBottomY) /
      (ORCHID_CLOCHE.glassShoulderY - ORCHID_CLOCHE.glassBottomY);
    return (
      ORCHID_CLOCHE.glassRadiusBottom +
      (ORCHID_CLOCHE.glassRadiusTop - ORCHID_CLOCHE.glassRadiusBottom) *
        Math.min(1, Math.max(0, t))
    );
  }
  const t =
    (y - ORCHID_CLOCHE.glassShoulderY) /
    (ORCHID_CLOCHE.glassTopY - ORCHID_CLOCHE.glassShoulderY);
  return ORCHID_CLOCHE.glassRadiusTop * Math.sqrt(Math.max(0, 1 - t * t));
}

export const ORCHID_STEM_POINTS = [
  [0, 0.745, 0],
  [0.015, 0.845, 0.008],
  [0.045, 0.935, 0.014],
  [0.085, 1.005, 0.01],
  [0.105, 1.045, 0.004],
] as const;

export const ORCHID_BLOOMS = [
  { position: [0.035, 0.905, 0.035], radius: 0.052, rotationY: 0.35 },
  { position: [0.075, 0.97, -0.018], radius: 0.047, rotationY: -0.55 },
  { position: [0.108, 1.025, 0.025], radius: 0.04, rotationY: 0.8 },
  { position: [-0.025, 0.955, -0.045], radius: 0.038, rotationY: -1.15 },
] as const;

export const ORCHID_LEAVES = [
  { position: [-0.075, 0.775, 0.035], rotation: [0.15, 0.55, -0.72], length: 0.17 },
  { position: [0.07, 0.77, -0.04], rotation: [-0.1, -0.7, 0.68], length: 0.15 },
  { position: [-0.035, 0.765, -0.075], rotation: [0.62, 0.15, -0.35], length: 0.13 },
] as const;

export const ORCHID_AERIAL_ROOTS = [
  [
    [-0.035, 0.75, 0.055],
    [-0.1, 0.79, 0.09],
    [-0.13, 0.86, 0.075],
  ],
  [
    [0.04, 0.75, -0.045],
    [0.105, 0.8, -0.075],
    [0.125, 0.875, -0.045],
  ],
] as const;

/**
 * Sitzflächenhöhen (lokal über dem jeweiligen Gruppenursprung) der
 * übrigen Sitzgelegenheiten, aus der gerenderten Geometrie abgelesen.
 * Sitzpunkte werden daraus mit getSitRootYForSurface abgeleitet statt
 * frei geschätzt — sonst schwebt die Figur über Bänken/Stufen oder
 * sinkt in Pilzhut/Boot ein.
 */
export const SEAT_SURFACE_Y = {
  /** Moosiger Baumstamm: Stammoberkante + Moospolster */
  mossLog: 0.46,
  /** Mondpool-Steinstufen: Oberkante der mittleren Stufe */
  stoneSteps: STONE_STEPS_SEAT_SURFACE_Y,
  /** Eisen-/Birkenbank: Sitzlatten-Oberkante */
  slatBench: 0.4425,
  /** Pilzsitz: Hutkuppel unter dem Gesäß */
  toadstool: 0.58,
  /** Ruderboot: Oberkante der mittleren Ducht (ROWBOAT_THWARTS[1]) */
  rowboat: 0.16,
  /** Gartenbank erste Wiese: Sitzlatten */
  gardenBench: 0.47,
  /** Bänke in den erweiterten Gebieten: Sitzlatten */
  expandedBench: 0.4575,
  /** Tee-Gartenbank: Sitzlatten */
  teaBench: 0.4125,
  /** Talblick-Bank (Sonnenlichtung): Sitzlatten über Plattform */
  overlookBench: 0.34,
} as const;

export interface CushionPlacement {
  size: [number, number, number];
  position: [number, number, number];
  rotation: [number, number, number];
  color: string;
}

/**
 * Alle Sitz-/Liegekissen als Daten, damit Lage gegen die jeweilige
 * Sitzfläche prüfbar ist: vollständig innerhalb der Fläche, Unterkante
 * mit wenigen mm Stoff-Kompression auf der Fläche (kein Schweben, keine
 * Durchdringung von Armlehnen/Bettkanten/Kopfteil).
 *
 * Bett (GardenHouseInterior, lokal): Matratze x -0,51..0,55,
 * z -0,33..0,33, Oberkante y = 0,405; Kopfteil-Vorderfläche x = -0,49;
 * umgeklappte Deckenkante ab x = 0,005. Die Kissen lehnen leicht zum
 * Kopfteil (Rotation Z negativ hebt die -X-Kante), ohne es zu berühren.
 */
export const BED_PILLOWS: ReadonlyArray<CushionPlacement> = [
  {
    size: [0.3, 0.12, 0.28],
    position: [-0.32, 0.472, -0.145],
    rotation: [0, 0.06, -0.08],
    color: '#f0e7d6',
  },
  {
    size: [0.3, 0.12, 0.28],
    position: [-0.32, 0.472, 0.145],
    rotation: [0, -0.06, -0.08],
    color: '#d8c3a5',
  },
];
export const BED_MATTRESS_TOP_Y = 0.405;

/**
 * Lesesessel (lokal): Sitzbasis-Oberkante y = 0,32, Rückenlehne-
 * Vorderfläche x = -0,17, Armlehnen-Innenflächen z = ±0,20.
 */
export const ARMCHAIR_CUSHION: CushionPlacement = {
  size: [0.42, 0.13, 0.36],
  position: [0.04, 0.377, 0],
  rotation: [0, 0, 0],
  color: '#a07c62',
};
export const ARMCHAIR_CUSHION_TOP_Y =
  ARMCHAIR_CUSHION.position[1] + ARMCHAIR_CUSHION.size[1] / 2;

/**
 * Baumhaus-Deck-Kissen: liegen direkt auf den Deckplanken (lokal y = 0),
 * nicht 2 cm darüber. Sitzpunkt aus der Kissenoberkante abgeleitet.
 */
export const DECK_CUSHIONS: ReadonlyArray<
  CushionPlacement & { seatYaw: number }
> = [
  {
    size: [0.62, 0.17, 0.62],
    position: [-0.45, 0.079, 0.72],
    rotation: [0, 0.3, 0],
    color: '#d6827c',
    seatYaw: 0.7,
  },
  {
    size: [0.62, 0.17, 0.62],
    position: [-0.65, 0.079, -0.25],
    rotation: [0, -0.4, 0],
    color: '#7ba388',
    seatYaw: 0,
  },
  {
    size: [0.62, 0.17, 0.62],
    position: [0.25, 0.079, 1.15],
    rotation: [0, 0.8, 0],
    color: '#e2b96f',
    seatYaw: 1.2,
  },
];
export const DECK_CUSHION_TOP_Y = 0.079 + 0.17 / 2;

/**
 * Dachboden-Kissennest: runde Basis (r = 0,42) auf dem Boden,
 * Oberkante y = 0,14;
 * beide Kissen liegen vollständig auf der Basis und überlappen einander
 * nicht. Gesessen wird in der Mitte auf der Basis (Fläche ~0,16).
 */
export const ATTIC_CUSHIONS: ReadonlyArray<CushionPlacement> = [
  {
    size: [0.28, 0.1, 0.26],
    position: [0.16, 0.185, -0.09],
    rotation: [0, 0.2, 0],
    color: '#c99387',
  },
  {
    size: [0.26, 0.09, 0.24],
    position: [-0.16, 0.18, 0.09],
    rotation: [0, -0.25, 0],
    color: '#9fb39b',
  },
];
export const ATTIC_NEST_SEAT_SURFACE_Y = 0.16;

/**
 * Picknickdecke (lokal): 1,68 × 1,36 m, Oberkante y = 0,0275.
 */
export const PICNIC_CUSHIONS: ReadonlyArray<CushionPlacement> = [
  {
    size: [0.38, 0.09, 0.34],
    position: [-0.48, 0.0665, -0.34],
    rotation: [0, 0.3, 0],
    color: '#f5e6dc',
  },
  {
    size: [0.36, 0.09, 0.34],
    position: [-0.36, 0.0665, 0.32],
    rotation: [0, -0.25, 0],
    color: '#dfebd9',
  },
];

/**
 * Mondsteinbank (lokal): Sitzplatte 1,48 × 0,48 m, Oberkante y = 0,46.
 * Das Kissen bleibt mit Randabstand auf der Platte statt bündig an der
 * Vorderkante zu enden.
 */
export const STAR_BENCH_CUSHION: CushionPlacement = {
  size: [1.16, 0.09, 0.38],
  position: [0, 0.499, 0],
  rotation: [0, 0, 0],
  color: '#587094',
};
export const STAR_BENCH_CUSHION_TOP_Y =
  STAR_BENCH_CUSHION.position[1] + STAR_BENCH_CUSHION.size[1] / 2;

/**
 * Platzierbare Gartenbank (DecorationItem3D, lokal): Sitzlatten-
 * Oberkante y = 0,4125, Latten z -0,17..0,17, Rückenlehne ab z = -0,20.
 */
export const DECO_BENCH_CUSHION: CushionPlacement = {
  size: [0.42, 0.05, 0.3],
  position: [0.22, 0.4335, 0],
  rotation: [0, 0, 0],
  color: '#e8dfd0',
};

/** Halbe Ausdehnung eines nur um Y gedrehten Kissens in X/Z. */
export function cushionHalfExtentsXZ(c: CushionPlacement): {
  halfX: number;
  halfZ: number;
} {
  const cos = Math.abs(Math.cos(c.rotation[1]));
  const sin = Math.abs(Math.sin(c.rotation[1]));
  return {
    halfX: (c.size[0] / 2) * cos + (c.size[2] / 2) * sin,
    halfZ: (c.size[0] / 2) * sin + (c.size[2] / 2) * cos,
  };
}

// ---------------------------------------------------------------------------
// 2. Baumhaus-Lesehängematte
// ---------------------------------------------------------------------------

/**
 * Die Hängematte wird genau einmal gerendert: als Szenerie im
 * Baumhaus (Achse entlang Z, Pfosten bei z = 0,75 ± 0,85 — dort sitzen
 * auch die Kollisionen). Der Sitz-Katalogeintrag liefert nur noch
 * Interaktion/Sitzpunkt, keine zweite, quer dazu stehende Matte.
 */
export const HAMMOCK_POS = { x: -1.75, z: 0.75 } as const;
export const HAMMOCK_POST_OFFSET_Z = 0.85;
export const HAMMOCK_ANCHOR_LOCAL_Y = 1.06;
export const HAMMOCK_SPREADER_LOCAL_Y = 0.66;
export const HAMMOCK_SPREADER_OFFSET_Z = 0.52;
export const HAMMOCK_HALF_WIDTH = 0.31;
/** Durchhang der Liegefläche in der Mitte unter den Spreizstäben. */
export const HAMMOCK_SAG = 0.3;
/** Seitlicher Anstieg der Stoffkanten in der Mitte (Muldenform). */
export const HAMMOCK_EDGE_LIFT = 0.1;

/**
 * Zusätzlicher Durchhang, wenn die Figur in der Matte sitzt: Das Gewicht
 * vertieft die Mulde in der Mitte und drückt die vordere Stoffkante
 * (+X, unter den Oberschenkeln) flach, statt dass die Figur über einer
 * unveränderten Stofffläche schwebt.
 */
export const HAMMOCK_OCCUPIED_EXTRA_SAG = 0.08;
/** Anteil der seitlichen Kantenanhebung, der unter den Beinen nachgibt. */
export const HAMMOCK_OCCUPIED_EDGE_FLATTEN = 0.085;

/**
 * Höhe der Stofffläche (lokal über Deck) für einen Punkt der Matte.
 * Längs Kettenlinien-artiger Durchhang zwischen den Spreizstäben,
 * quer muldenförmig angehobene Kanten; an den Spreizstäben endet der
 * Stoff exakt auf Stabhöhe. `occupancy` (0..1) blendet die Verformung
 * unter dem Gewicht der sitzenden Figur ein: Die Senke folgt dem
 * Gesäß (leicht zur Vorderkante +X versetzt, wo die Figur sitzt) und
 * die Vorderkante gibt unter den Oberschenkeln nach.
 */
export function getHammockFabricLocalY(
  x: number,
  z: number,
  occupancy = 0,
): number {
  const tz = Math.min(1, Math.abs(z) / HAMMOCK_SPREADER_OFFSET_Z);
  const tx = Math.min(1, Math.abs(x) / HAMMOCK_HALF_WIDTH);
  const lengthSag = HAMMOCK_SAG * (1 - tz * tz);
  const edgeLift = HAMMOCK_EDGE_LIFT * tx * tx * (1 - tz * tz);
  let y = HAMMOCK_SPREADER_LOCAL_Y - lengthSag + edgeLift;
  if (occupancy > 0) {
    const along = 1 - tz * tz;
    const seatDepression =
      0.55 + 0.45 * Math.exp(-Math.pow((x - 0.06) / 0.22, 2));
    y -= occupancy * HAMMOCK_OCCUPIED_EXTRA_SAG * along * seatDepression;
    if (x > 0) {
      y -= occupancy * HAMMOCK_OCCUPIED_EDGE_FLATTEN * tx * tx * along;
    }
  }
  return y;
}

/** Stoffhöhe in der Mattenmitte (unbesetzt). */
export const HAMMOCK_FABRIC_CENTER_LOCAL_Y = getHammockFabricLocalY(0, 0);

/**
 * Sitzposition in der Matte: Die Figur sitzt seitlich (Blick +X, Beine
 * über die Vorderkante zur Deckmitte), das Gesäß leicht zur Vorderkante
 * versetzt, damit die Knie an der Stoffkante liegen und die
 * Unterschenkel frei vor der Matte hängen statt den Stoff zu
 * durchdringen. Der Sitzpunkt (Root-Y) folgt aus der BESSETZTEN
 * Stoffhöhe unter dem Gesäß (getSitRootYForSurface) — früher lag er
 * über der unbesetzten Stoffmitte, die Hüfte damit ~0,22 m über dem
 * Stoff: die Figur schwebte in der Luft.
 */
export const HAMMOCK_SEAT_X_OFFSET = 0.12;
export const HAMMOCK_SEAT_POS = {
  x: HAMMOCK_POS.x + HAMMOCK_SEAT_X_OFFSET,
  z: HAMMOCK_POS.z,
} as const;
/** Besetzte Stoffhöhe unter dem Gesäß (lokal über Deck). */
export const HAMMOCK_OCCUPIED_SEAT_FABRIC_Y = getHammockFabricLocalY(
  HAMMOCK_SEAT_X_OFFSET,
  0,
  1,
);
export const HAMMOCK_SEAT_Y_OFFSET = getSitRootYForSurface(
  HAMMOCK_OCCUPIED_SEAT_FABRIC_Y,
);
export const HAMMOCK_SEAT_YAW = Math.PI / 2;

/**
 * Kopfkissen am -Z-Ende der Matte: Es liegt tangential auf der
 * ansteigenden Stofffläche. Die Stoffsteigung dy/dz ist dort negativ
 * (Fläche steigt zu -Z), die Kissen-Rotation X muss positiv sein,
 * damit die Oberflächennormale zur Mattenmitte zeigt — mit negativem
 * Vorzeichen grub sich das Kissen in den Stoff. Position folgt der
 * Stoffkurve inkl. Besetzt-Verformung.
 */
export const HAMMOCK_PILLOW_SIZE: [number, number, number] = [0.34, 0.09, 0.22];
export const HAMMOCK_PILLOW_Z = -0.34;
export function getHammockPillowPlacement(occupancy = 0): CushionPlacement {
  const slope =
    (getHammockFabricLocalY(0, HAMMOCK_PILLOW_Z + 0.02, occupancy) -
      getHammockFabricLocalY(0, HAMMOCK_PILLOW_Z - 0.02, occupancy)) /
    0.04;
  const rotX = Math.atan(-slope);
  // Entlang der Flächennormale um halbe Kissendicke (minus 6 mm
  // Stoff-Kompression) über die Stofffläche gelegt.
  const normalOffset = HAMMOCK_PILLOW_SIZE[1] / 2 - 0.006;
  const fabricY = getHammockFabricLocalY(0, HAMMOCK_PILLOW_Z, occupancy);
  return {
    size: HAMMOCK_PILLOW_SIZE,
    position: [
      0,
      fabricY + normalOffset * Math.cos(rotX),
      HAMMOCK_PILLOW_Z + normalOffset * Math.sin(rotX),
    ],
    rotation: [rotX, 0, 0],
    color: '#c27d6d',
  };
}

// ---------------------------------------------------------------------------
// 4. Sterngarten: Näpfe unter der Mondsteinbank
// ---------------------------------------------------------------------------

export const STAR_GARDEN_BENCH_POS = { x: -3.3, z: -2.5 } as const;
export const STAR_GARDEN_BENCH_ROT_Y = Math.atan2(3.3, 2.5);
/** Sitzfläche der Bank (lokal): Länge × Tiefe, Unterkante der Platte. */
export const STAR_GARDEN_BENCH_SEAT = {
  halfLength: 0.74,
  halfDepth: 0.24,
  undersideY: 0.38,
  legOffsetX: 0.55,
} as const;
/** Napf inkl. Steinplatte: Außenradius und Gesamthöhe. */
export const PET_BOWL_BASE_RADIUS = 0.27;
export const PET_BOWL_HEIGHT = 0.11;

/**
 * Banklokale Napfpositionen: nebeneinander zwischen den Bankbeinen,
 * unter der Sitzplatte, minimal zur Vorderseite versetzt, damit Tiere
 * herankommen. Die Steinplatten stoßen an die Beine an (wie um die
 * Beine herum verlegt), überlappen einander aber nicht.
 */
export const STAR_GARDEN_BOWL_LOCAL = {
  food: { x: -0.28, z: 0.04 },
  water: { x: 0.28, z: 0.04 },
} as const;

export function benchLocalToWorld(
  benchPos: { x: number; z: number },
  rotY: number,
  local: { x: number; z: number },
): { x: number; z: number } {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return {
    x: benchPos.x + local.x * cos + local.z * sin,
    z: benchPos.z - local.x * sin + local.z * cos,
  };
}

export function getStarGardenBowlPositions(): {
  food: [number, number];
  water: [number, number];
} {
  const food = benchLocalToWorld(
    STAR_GARDEN_BENCH_POS,
    STAR_GARDEN_BENCH_ROT_Y,
    STAR_GARDEN_BOWL_LOCAL.food,
  );
  const water = benchLocalToWorld(
    STAR_GARDEN_BENCH_POS,
    STAR_GARDEN_BENCH_ROT_Y,
    STAR_GARDEN_BOWL_LOCAL.water,
  );
  return { food: [food.x, food.z], water: [water.x, water.z] };
}

/**
 * Sternengarten-Truhe westlich des Mondbeckens, Schlossseite (+Z lokal)
 * zum Becken gedreht. Bis zu diesem Fix existierte im Code keine Truhe
 * im Sternengarten (nur Baumhaus- und Dachbodentruhe); sie wird als
 * katalogisiertes Openable (`open-sg-chest`, kind 'chest') gerendert,
 * dessen Gruppenursprung auf der Geländehöhe liegt
 * (resolvePropWorldY ohne absoluteY). Die Maße unten spiegeln das
 * gemeinsame Truhenmodell (Korpus 0,76 × 0,42 × 0,46 m, Mitte y = 0,22),
 * damit Unterkante und Collider ohne Browser prüfbar sind.
 */
export const STAR_GARDEN_CHEST_POS = { x: -4.35, z: -1.55 } as const;
export const STAR_GARDEN_CHEST_ROT_Y = Math.atan2(
  -STAR_GARDEN_CHEST_POS.x,
  -STAR_GARDEN_CHEST_POS.z,
);
export const STAR_GARDEN_CHEST = {
  halfWidth: 0.38,
  /** inkl. Eisenbänder (0,485 m tief) */
  halfDepth: 0.2425,
  /**
   * Korpusunterkante über dem Gruppenursprung (= Geländehöhe). Die
   * Truhe steht auf einem zweistufigen Steinsockel: Das Gelände ist
   * hier exakt flach (y = 0 an Position und allen Ecken), aber die
   * Eisenbänder reichten 5 mm unter die Korpusunterkante und Gras/
   * Moos-Streuung plus Boden-Nebelring schnitten in den Korpus, sodass
   * sie teilweise im Boden steckte. Der Sockel hebt den Korpus
   * eindeutig über Bewuchs und Nebel und ist 2 cm ins Gelände
   * eingelassen, damit er nirgends schwebt.
   */
  bodyBottomLocalY: 0.09,
  /** Sockel: Unterkante (eingelassen) und Oberkante (= Korpusunterkante) */
  plinthBottomLocalY: -0.02,
  plinthTopLocalY: 0.09,
  plinthHalfWidth: 0.44,
  plinthHalfDepth: 0.3,
  /** Oberkante des geschlossenen Deckels über dem Ursprung */
  height: 0.61,
  /** deckt Sockel-Grundfläche inkl. Ecken ab (Halbdiagonale ≈ 0,53 m) */
  colliderRadius: 0.53,
} as const;

// ---------------------------------------------------------------------------
// 6. Gewächshaus-Lüftungsklappe in der Glaswand
// ---------------------------------------------------------------------------

/** Glaswand: Radius und Höhenbereich der zylindrischen Verglasung. */
export const GREENHOUSE_GLASS_RADIUS = GREENHOUSE_RADIUS - 0.04;
export const GREENHOUSE_GLASS_BOTTOM_Y = 0.355;
export const GREENHOUSE_GLASS_TOP_Y = 3.605;
/** Horizontale Sprossenringe der Verglasung. */
export const GREENHOUSE_GLAZING_RING_YS = [1.15, 1.98, 2.78] as const;

/**
 * Südeingang des Gewächshauses. Zwei Winkelkonventionen treffen hier
 * aufeinander und wurden früher verwechselt (Lücke lag 90° versetzt
 * im Osten statt im Süden):
 * - Phi: x = r·cos(phi), z = r·sin(phi) — Tür, Weg, Säulen und
 *   Sprossenpfosten rechnen so; Süden (+Z) ist phi = 90°.
 * - Theta (Three.js CylinderGeometry): x = r·sin(theta),
 *   z = r·cos(theta), also phi = 90° − theta; Süden ist theta = 0°.
 * Die Säulen bei phi = 67,5° und 112,5° flankieren die Eingangsbucht,
 * die Tür selbst ist aber nur ~3,2 m breit (Pfosten bei x = ±1,38,
 * Sturzbalken 3,15 m). Früher war die Glas-/Sockel-/Ringlücke die
 * ganze 45°-Bucht (~6,5 m Bogen): Beidseits der Tür fehlte die Wand
 * über die volle Höhe — genau die von Raphael gemeldete fehlende
 * Wand. Die Lücke ist jetzt exakt die Türöffnung; die Bucht daneben
 * ist fest verglast (Sprossenpfosten bei 75°/105° stehen darin), und
 * über dem Sturz schließt ein Kopfband die Wand bis zur Kuppel.
 */
export const GREENHOUSE_ENTRANCE_PHI = Math.PI / 2;
/** Halbe Türöffnungsbreite inkl. Pfosten/Sturz (Türgruppe bei z = r). */
export const GREENHOUSE_ENTRANCE_HALF_WIDTH = 1.6;
export const GREENHOUSE_ENTRANCE_HALF_ANGLE = Math.asin(
  GREENHOUSE_ENTRANCE_HALF_WIDTH / GREENHOUSE_GLASS_RADIUS,
);
/** Oberkante Sturzbalken; darüber verglastes Kopfband bis Kuppelansatz. */
export const GREENHOUSE_ENTRANCE_HEADER_BOTTOM_Y = 2.96;
export const GREENHOUSE_WALL_THETA_START = GREENHOUSE_ENTRANCE_HALF_ANGLE;
export const GREENHOUSE_WALL_THETA_LENGTH =
  Math.PI * 2 - GREENHOUSE_ENTRANCE_HALF_ANGLE * 2;
/**
 * Sprossenringe (Torus-Bogen): Die Bogenlücke liegt nach der
 * X-Drehung des Torus bei phi = −Halbwinkel und wird durch
 * rotY = −90° − Halbwinkel auf phi = 90° (Süden) gedreht
 * (phi' = phi − rotY). Bogenlänge = Wandlänge, damit Ring- und
 * Glaslücke deckungsgleich sind.
 */
export const GREENHOUSE_GLAZING_RING_ARC = GREENHOUSE_WALL_THETA_LENGTH;
export const GREENHOUSE_GLAZING_RING_ROT_Y =
  -Math.PI / 2 - GREENHOUSE_ENTRANCE_HALF_ANGLE;

/** Phi (x = r·cos, z = r·sin) zu einem Zylinder-Theta. */
export function greenhouseThetaToPhi(theta: number): number {
  return Math.PI / 2 - theta;
}

/**
 * Liegt phi in der Eingangslücke (Sprossen/Sockelsteine auslassen)?
 * `clearanceRad` verbreitert die Lücke um die halbe Bauteilbreite,
 * damit z. B. Sockelsteine nicht in die Türöffnung ragen.
 */
export function isGreenhouseEntrancePhi(
  phi: number,
  clearanceRad = 0,
): boolean {
  const twoPi = Math.PI * 2;
  let delta = (phi - GREENHOUSE_ENTRANCE_PHI) % twoPi;
  if (delta > Math.PI) delta -= twoPi;
  if (delta < -Math.PI) delta += twoPi;
  return Math.abs(delta) <= GREENHOUSE_ENTRANCE_HALF_ANGLE + clearanceRad;
}

/**
 * Die Klappe sitzt in einem Verglasungsfeld der Nordwand: mittig
 * zwischen zwei Sprossenpfosten (15°-Raster, Feldmitte bei 277,5°)
 * und zwischen den Ringen 1,15 m und 1,98 m. Früher stand sie als
 * freistehender Kasten mit massiver Rückplatte 1,36 m vor der Wand.
 */
export const GREENHOUSE_VENT_FIELD_ANGLE = (277.5 * Math.PI) / 180;
export const GREENHOUSE_VENT_WIDTH = 1.0;
export const GREENHOUSE_VENT_BOTTOM_Y = 1.19;
export const GREENHOUSE_VENT_TOP_Y = 1.94;
export const GREENHOUSE_VENT_HEIGHT =
  GREENHOUSE_VENT_TOP_Y - GREENHOUSE_VENT_BOTTOM_Y;
export const GREENHOUSE_VENT_CENTER_Y =
  (GREENHOUSE_VENT_BOTTOM_Y + GREENHOUSE_VENT_TOP_Y) / 2;
/** Öffnungswinkel des oben angeschlagenen Flügels (rad, nach außen). */
export const GREENHOUSE_VENT_OPEN_ANGLE = 0.65;

export const GREENHOUSE_VENT_POS = {
  x: Math.cos(GREENHOUSE_VENT_FIELD_ANGLE) * GREENHOUSE_GLASS_RADIUS,
  z: Math.sin(GREENHOUSE_VENT_FIELD_ANGLE) * GREENHOUSE_GLASS_RADIUS,
} as const;

/**
 * rotY, damit die lokale +Z-Achse der Klappe (Öffnungsseite) exakt
 * radial nach außen zeigt.
 */
export const GREENHOUSE_VENT_ROT_Y =
  Math.atan2(GREENHOUSE_VENT_POS.x, GREENHOUSE_VENT_POS.z);

/**
 * Aussparung in der Glaswand für die Klappe, als Zylinder-Theta-
 * Bereich (Three.js: x = r·sinθ, z = r·cosθ) im Höhenband der Klappe.
 */
export function getGreenhouseVentGlassGap(): {
  thetaStart: number;
  thetaLength: number;
} {
  // Auf [0, 2π) normieren: 90° − 277,5° = −187,5° ist dieselbe
  // Richtung wie 172,5°, lag aber außerhalb des Wandbereichs
  // [thetaStart, thetaStart + 315°]. Die Glasband-Segmente links und
  // rechts der Aussparung bekamen dadurch negative bzw. > 360° lange
  // Theta-Längen und überdeckten Eingang und Klappe mit Glas.
  const rawCenterTheta = Math.PI / 2 - GREENHOUSE_VENT_FIELD_ANGLE;
  const centerTheta =
    ((rawCenterTheta % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const halfAngle =
    GREENHOUSE_VENT_WIDTH / 2 / GREENHOUSE_GLASS_RADIUS + 0.004;
  return {
    thetaStart: centerTheta - halfAngle,
    thetaLength: halfAngle * 2,
  };
}

/**
 * Ausstellarm der Lüftungsklappe (lokal zur Klappengruppe): vom
 * festen Rahmen unten innen zum Flügel. Endpunkte für jeden
 * Flügelwinkel (rotation.x, 0 = geschlossen, negativ = offen),
 * damit der Arm in jeder Lage beide Punkte verbindet statt frei
 * zu schweben oder durch den Flügel zu laufen.
 */
export function getGreenhouseVentOpenerArm(lidAngleRad: number): {
  from: [number, number, number];
  to: [number, number, number];
  length: number;
} {
  const from: [number, number, number] = [
    GREENHOUSE_VENT_WIDTH / 2 - 0.1,
    GREENHOUSE_VENT_BOTTOM_Y + 0.02,
    -0.14,
  ];
  // Scharnierachse des Flügels + Anlenkpunkt am Flügel (lokal).
  const hingeY = GREENHOUSE_VENT_TOP_Y - 0.06;
  const localY = -(GREENHOUSE_VENT_HEIGHT - 0.28);
  const localZ = -0.04;
  const cos = Math.cos(lidAngleRad);
  const sin = Math.sin(lidAngleRad);
  const to: [number, number, number] = [
    GREENHOUSE_VENT_WIDTH / 2 - 0.1,
    hingeY + localY * cos - localZ * sin,
    0.01 + localY * sin + localZ * cos,
  ];
  return {
    from,
    to,
    length: Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]),
  };
}

export interface GreenhouseGlassSegment {
  kind: 'wall' | 'entrance-header';
  centerY: number;
  height: number;
  thetaStart: number;
  thetaLength: number;
}

/**
 * Alle Glaswand-Segmente der zylindrischen Verglasung — die eine
 * Quelle fürs Rendering (GreenhouseScenery) und die Abdeckungs-
 * Tests: 360° geschlossen, außer der Türöffnung (unter dem
 * Kopfband) und der Klappen-Aussparung im Klappen-Höhenband.
 * Theta-Konvention wie CylinderGeometry (phi = 90° − theta).
 */
export function getGreenhouseGlassWallSegments(): GreenhouseGlassSegment[] {
  const wallStart = GREENHOUSE_WALL_THETA_START;
  const wallLength = GREENHOUSE_WALL_THETA_LENGTH;
  const gap = getGreenhouseVentGlassGap();
  const band = (
    bottomY: number,
    topY: number,
    thetaStart: number,
    thetaLength: number,
    kind: GreenhouseGlassSegment['kind'] = 'wall',
  ): GreenhouseGlassSegment => ({
    kind,
    centerY: (bottomY + topY) / 2,
    height: topY - bottomY,
    thetaStart,
    thetaLength,
  });
  return [
    // Unterhalb und oberhalb der Klappe: volle Wandlänge.
    band(GREENHOUSE_GLASS_BOTTOM_Y, GREENHOUSE_VENT_BOTTOM_Y, wallStart, wallLength),
    band(GREENHOUSE_VENT_TOP_Y, GREENHOUSE_GLASS_TOP_Y, wallStart, wallLength),
    // Klappenband: zwei Segmente links/rechts der Aussparung.
    band(
      GREENHOUSE_VENT_BOTTOM_Y,
      GREENHOUSE_VENT_TOP_Y,
      wallStart,
      gap.thetaStart - wallStart,
    ),
    band(
      GREENHOUSE_VENT_BOTTOM_Y,
      GREENHOUSE_VENT_TOP_Y,
      gap.thetaStart + gap.thetaLength,
      wallStart + wallLength - (gap.thetaStart + gap.thetaLength),
    ),
    // Kopfband über der Tür: schließt die Eingangslücke oberhalb
    // des Sturzbalkens (theta um 0 = Süden, leicht überlappend an
    // die Wandsegmente angeschlossen, damit keine Fuge bleibt).
    band(
      GREENHOUSE_ENTRANCE_HEADER_BOTTOM_Y,
      GREENHOUSE_GLASS_TOP_Y,
      -GREENHOUSE_ENTRANCE_HALF_ANGLE - 0.01,
      GREENHOUSE_ENTRANCE_HALF_ANGLE * 2 + 0.02,
      'entrance-header',
    ),
  ];
}

// ---------------------------------------------------------------------------
// 10. Sonnenlichtung: Künstler-Staffelei
// ---------------------------------------------------------------------------

export const EASEL_POS = { x: -5.4, z: 3.8 } as const;
export const EASEL_ROT_Y = 0.55;
/**
 * Dreibein-Konstruktion (lokal, Fußpunkte auf y=0): Die Vorderbeine
 * lehnen zurück, das Stützbein steht deutlich dahinter. Früher landete
 * der Fuß des Stützbeins durch falsches Rotationsvorzeichen fast auf
 * Höhe der Vorderfüße — die Staffelei hatte keine Standfläche.
 */
export const EASEL_FRONT_FEET = [
  { x: -0.34, z: 0.1 },
  { x: 0.34, z: 0.1 },
] as const;
export const EASEL_FRONT_TOPS = [
  { x: -0.26, y: 1.34, z: -0.08 },
  { x: 0.26, y: 1.34, z: -0.08 },
] as const;
export const EASEL_REAR_FOOT = { x: 0, z: -0.5 } as const;
export const EASEL_REAR_TOP = { x: 0, y: 1.24, z: -0.1 } as const;
/** Neigung der Bildebene = Neigung der Vorderbeine. */
export const EASEL_CANVAS_TILT = Math.atan2(
  EASEL_FRONT_FEET[0].z - EASEL_FRONT_TOPS[0].z,
  EASEL_FRONT_TOPS[0].y,
);
export const EASEL_CANVAS = {
  width: 0.64,
  height: 0.5,
  centerY: 0.88,
  /** Abstand der Bildvorderseite vor der Vorderbein-Ebene. */
  frontOffset: 0.035,
} as const;

/** Z der Vorderbein-Ebene in einer Höhe (lokal). */
export function getEaselFrontPlaneZ(y: number): number {
  const foot = EASEL_FRONT_FEET[0];
  const top = EASEL_FRONT_TOPS[0];
  return foot.z + ((top.z - foot.z) * y) / top.y;
}

/** Rahmenleisten des Bildes: Breite und Überstand über die Leinwand. */
export const EASEL_FRAME = {
  railWidth: 0.04,
  /** Rahmen-Außenkante über Leinwandkante (Mitte der Leiste bei +0,01) */
  overhang: 0.03,
  depth: 0.04,
} as const;

/**
 * Unterkante des geneigten Rahmens (Welt-Y lokal): Die Rahmenunterkante
 * liegt durch die Neigung tiefer als centerY - height/2. Die
 * Ablageleiste muss mit ihrer Oberkante exakt dort enden — früher lag
 * sie ~1,5 cm zu hoch und der Rahmen steckte in der Leiste.
 */
export function getEaselCanvasFrameBottomY(): number {
  const halfOuter = EASEL_CANVAS.height / 2 + EASEL_FRAME.overhang;
  return EASEL_CANVAS.centerY - halfOuter * Math.cos(EASEL_CANVAS_TILT);
}

/** Oberkante des geneigten Rahmens (lokal), für die Oberklemme. */
export function getEaselCanvasFrameTopY(): number {
  const halfOuter = EASEL_CANVAS.height / 2 + EASEL_FRAME.overhang;
  return EASEL_CANVAS.centerY + halfOuter * Math.cos(EASEL_CANVAS_TILT);
}

/** Z der Rahmenvorderseite an der Oberkante (lokal). */
export function getEaselCanvasFrameTopFrontZ(): number {
  const halfOuter = EASEL_CANVAS.height / 2 + EASEL_FRAME.overhang;
  const centerZ =
    getEaselFrontPlaneZ(EASEL_CANVAS.centerY) + EASEL_CANVAS.frontOffset;
  return (
    centerZ -
    halfOuter * Math.sin(EASEL_CANVAS_TILT) +
    EASEL_FRAME.depth / 2
  );
}

/**
 * Ablageleiste: Oberkante = Rahmenunterkante, Leiste trägt das Bild
 * über seine ganze Breite und wird von zwei Konsolen an den
 * Vorderbeinen abgestützt.
 */
export const EASEL_TRAY = {
  width: 0.72,
  thickness: 0.035,
  depth: 0.12,
  /** Vorderlippe gegen Abrutschen */
  lipHeight: 0.055,
  lipThickness: 0.018,
} as const;

export function getEaselTrayCenterY(): number {
  return getEaselCanvasFrameBottomY() - EASEL_TRAY.thickness / 2;
}

/** Palette auf dem Boden neben der Staffelei (lokale XZ-Position). */
export const EASEL_PALETTE = {
  x: 0.48,
  z: 0.28,
  radius: 0.1,
  thickness: 0.016,
} as const;

// ---------------------------------------------------------------------------
// 14. Gartenhaustür: Blatt, Rahmen, Schwenkbereich
// ---------------------------------------------------------------------------

export const GARDEN_HOUSE_DOOR_OPENING = {
  leftX: GARDEN_HOUSE_DOOR_LOCAL_X - GARDEN_HOUSE_DOOR_HALF_WIDTH,
  rightX: GARDEN_HOUSE_DOOR_LOCAL_X + GARDEN_HOUSE_DOOR_HALF_WIDTH,
  bottomY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
  topY: GARDEN_HOUSE_FLOOR_LOCAL_Y + GARDEN_HOUSE_DOOR_HEIGHT,
  wallCenterZ: GARDEN_HOUSE_HALF_D - GARDEN_HOUSE_WALL_THICKNESS / 2,
  interiorFaceZ: GARDEN_HOUSE_INTERIOR_HALF_D,
} as const;

/**
 * Türblatt: Scharnier an der linken Öffnungskante, Blatt füllt die
 * Öffnung mit gleichmäßigem Spalt; Unterkante knapp über der Schwelle
 * (Schwellenoberkante = Boden + 0,03), statt in ihr zu stecken.
 */
export const GARDEN_HOUSE_DOOR_LEAF = {
  pivotX: GARDEN_HOUSE_DOOR_OPENING.leftX + 0.01,
  pivotY: GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.032,
  width: GARDEN_HOUSE_DOOR_HALF_WIDTH * 2 - 0.02,
  height: GARDEN_HOUSE_DOOR_HEIGHT - 0.04,
} as const;

/**
 * Öffnungswinkel nach innen. 97° ließ das Blatt in Haustierkissen und
 * Garderobenständer schwenken; ~85° öffnet vollständig, ohne Möbel
 * oder die innere Zierleiste zu treffen.
 */
export const GARDEN_HOUSE_DOOR_OPEN_ANGLE = 1.48;

/**
 * Innere Zierleisten (Architrav) um die Öffnung auf der Raumseite.
 * Die linke Leiste endet 2 cm vor der Öffnungskante (die Zarge deckt
 * den Rest), damit das aufschwingende Blatt sie nicht streift.
 */
export const GARDEN_HOUSE_DOOR_INTERIOR_TRIM = {
  width: 0.1,
  depth: 0.03,
  leftCenterX: GARDEN_HOUSE_DOOR_OPENING.leftX - 0.07,
  rightCenterX: GARDEN_HOUSE_DOOR_OPENING.rightX + 0.07,
  headCenterY: GARDEN_HOUSE_DOOR_OPENING.topY + 0.05,
  faceZ: GARDEN_HOUSE_DOOR_OPENING.interiorFaceZ - 0.015,
} as const;

/**
 * Garderobenständer: stand früher bei (-2,14 | 1,74) mitten im
 * Schwenkbereich der Tür. Neuer Platz östlich der Tür an der Südwand,
 * außerhalb des Blattradius und vor der Trennwand.
 */
export const GARDEN_HOUSE_COAT_STAND_LOCAL = { x: -0.52, z: 1.8 } as const;

/** Abstand eines lokalen Punktes zur Scharnierachse der Tür. */
export function getGardenHouseDoorSwingRadius(x: number, z: number): number {
  return Math.hypot(
    x - GARDEN_HOUSE_DOOR_LEAF.pivotX,
    z - GARDEN_HOUSE_DOOR_OPENING.wallCenterZ,
  );
}
