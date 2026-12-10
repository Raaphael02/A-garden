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
 * Höhe der Stofffläche (lokal über Deck) für einen Punkt der Matte.
 * Längs Kettenlinien-artiger Durchhang zwischen den Spreizstäben,
 * quer muldenförmig angehobene Kanten; an den Spreizstäben endet der
 * Stoff exakt auf Stabhöhe.
 */
export function getHammockFabricLocalY(x: number, z: number): number {
  const tz = Math.min(1, Math.abs(z) / HAMMOCK_SPREADER_OFFSET_Z);
  const tx = Math.min(1, Math.abs(x) / HAMMOCK_HALF_WIDTH);
  const lengthSag = HAMMOCK_SAG * (1 - tz * tz);
  const edgeLift = HAMMOCK_EDGE_LIFT * tx * tx * (1 - tz * tz);
  return HAMMOCK_SPREADER_LOCAL_Y - lengthSag + edgeLift;
}

/** Stoffhöhe in der Mattenmitte. */
export const HAMMOCK_FABRIC_CENTER_LOCAL_Y = getHammockFabricLocalY(0, 0);

/**
 * Sitzpunkt: Die Sitzpose senkt die Hüfte um ~0,20 m unter den
 * Sitzpunkt (GardenCharacter3D: Hüfte 0,44, Sitz-Offset -0,24), also
 * liegt der Sitzpunkt knapp über der durchhängenden Stoffmitte.
 * Blickrichtung +X (seitlich in der Matte, Beine über die Kante zur
 * Deckmitte) statt längs der Mattenachse.
 */
export const HAMMOCK_SEAT_Y_OFFSET = HAMMOCK_FABRIC_CENTER_LOCAL_Y + 0.02;
export const HAMMOCK_SEAT_YAW = Math.PI / 2;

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
  /** Korpusunterkante über dem Gruppenursprung (= Geländehöhe) */
  bodyBottomLocalY: 0.01,
  /** Oberkante des geschlossenen Deckels über dem Ursprung */
  height: 0.53,
  /** deckt die Grundfläche inkl. Ecken ab (Halbdiagonale ≈ 0,45 m) */
  colliderRadius: 0.45,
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
 * Die Eingangslücke ist 45° breit und wird von den Säulen bei
 * phi = 67,5° und 112,5° flankiert. Als Zylinderwand (315°) beginnt
 * sie deshalb bei theta = +22,5° — nicht bei 112,5°, was die Lücke
 * auf phi = 0° (Osten, +X) legte, während Tür/Weg im Süden stehen.
 */
export const GREENHOUSE_ENTRANCE_PHI = Math.PI / 2;
export const GREENHOUSE_ENTRANCE_HALF_ANGLE = Math.PI / 8;
export const GREENHOUSE_WALL_THETA_START = Math.PI / 8;
export const GREENHOUSE_WALL_THETA_LENGTH = (7 * Math.PI) / 4;
/**
 * rotY der Sprossenring-Gruppe (Torus-Bogen 315°): Die Bogenlücke
 * liegt nach der X-Drehung des Torus bei phi = −22,5° und wird durch
 * rotY = −112,5° auf phi = 90° (Süden) gedreht (phi' = phi − rotY).
 */
export const GREENHOUSE_GLAZING_RING_ROT_Y = (-112.5 * Math.PI) / 180;

/** Phi (x = r·cos, z = r·sin) zu einem Zylinder-Theta. */
export function greenhouseThetaToPhi(theta: number): number {
  return Math.PI / 2 - theta;
}

/** Liegt phi in der Eingangslücke (Sprossen/Sockelsteine auslassen)? */
export function isGreenhouseEntrancePhi(phi: number): boolean {
  const deg = ((phi * 180) / Math.PI) % 360;
  const normalized = deg < 0 ? deg + 360 : deg;
  return Math.abs(normalized - 90) <= 22.5;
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
