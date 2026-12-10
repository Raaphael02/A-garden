import {
  GARDEN_HOUSE_DOOR_LEAF,
  GARDEN_HOUSE_DOOR_OPEN_ANGLE,
  GARDEN_HOUSE_DOOR_OPENING,
} from './placementGeometry';

/**
 * Reine Geometrie für Gartenhaustür und Erdgeschoss-Schrank/Regal.
 *
 * Hintergrund (Regression nach PR #8): Das Türblatt wurde über
 * `PlankDoor` -> `InstancedBoxes` gerendert, dessen Material von der
 * Türfarbe abhing. Die Farbe wechselte beim Öffnen, dadurch baute R3F
 * das InstancedMesh neu auf, der Layout-Effekt (deps: [items]) lief
 * aber nicht erneut — alle fünf Planken-Instanzen standen mit
 * Identitätsmatrix als 1x1x1-Kiste am Pivot unten in der Türöffnung,
 * das Blatt fehlte. Deshalb besteht das Blatt jetzt aus normalen
 * Meshes aus dieser testbaren Teileliste, ohne zustandsabhängige
 * Material-/Geometrie-Identität.
 *
 * Koordinaten des Blatts: Ursprung am Scharnier unten, +X zur
 * Schlossseite, +Y nach oben, +Z nach außen (Süden). Der Pivot liegt
 * `GARDEN_HOUSE_DOOR_PIVOT_Z_OFFSET` vor der Blattmitte zur Raumseite,
 * damit die innere Scharnierkante beim Aufschwingen nicht in die
 * Zarge läuft (rechnerisch in den Tests nachgewiesen).
 */

export const GARDEN_HOUSE_DOOR_PIVOT_Z_OFFSET = 0.035;
export const GARDEN_HOUSE_DOOR_LEAF_THICKNESS = 0.05;

export interface DoorLeafPart {
  name: string;
  position: [number, number, number];
  size: [number, number, number];
  /** 'outer' = Außenseite (+Z), 'inner' = Raumseite (-Z), 'core' = Blattkern. */
  side: 'outer' | 'inner' | 'core';
}

const W = GARDEN_HOUSE_DOOR_LEAF.width; // 0.96
const H = GARDEN_HOUSE_DOOR_LEAF.height; // 1.68
const T = GARDEN_HOUSE_DOOR_LEAF_THICKNESS;

export const GARDEN_HOUSE_DOOR_GLASS = {
  centerX: W / 2,
  centerY: 1.37,
  width: W - 0.26,
  height: 0.3,
  depth: 0.012,
} as const;

export const GARDEN_HOUSE_DOOR_HANDLE = {
  x: W - 0.16,
  y: 0.88,
  /** Abstand der Griff-Rosette von der Blattmitte, je Seite. */
  z: 0.075,
} as const;

export const GARDEN_HOUSE_DOOR_HINGE_YS = [0.18, 0.98] as const;

export function buildGardenHouseDoorLeafParts(): DoorLeafPart[] {
  const parts: DoorLeafPart[] = [];
  // Fünf senkrechte Planken im unteren Blattbereich (bis y = 1.10).
  const plankCount = 5;
  const plankW = W / plankCount;
  for (let i = 0; i < plankCount; i++) {
    parts.push({
      name: `plank-${i}`,
      position: [plankW * (i + 0.5), 0.55, 0],
      size: [plankW - 0.012, 1.1, T],
      side: 'core',
    });
  }
  // Rahmenfriese links/rechts über die volle Höhe, geringfügig stolzer
  // als die Planken (keine koplanaren Flächen -> kein Z-Fighting).
  for (const [name, x] of [
    ['stile-hinge', 0.065],
    ['stile-lock', W - 0.065],
  ] as const) {
    parts.push({
      name,
      position: [x, H / 2, 0],
      size: [0.13, H, T + 0.012],
      side: 'core',
    });
  }
  // Mittel- und Kopfriegel; dazwischen liegt die echte Glasöffnung
  // (y 1.22..1.52), kein Glas vor massiven Planken.
  parts.push({
    name: 'rail-mid',
    position: [W / 2, 1.16, 0],
    size: [W, 0.12, T + 0.012],
    side: 'core',
  });
  parts.push({
    name: 'rail-top',
    position: [W / 2, H - 0.08, 0],
    size: [W, 0.16, T + 0.012],
    side: 'core',
  });
  // Sprossenkreuz in der Glasöffnung.
  parts.push({
    name: 'muntin-vertical',
    position: [GARDEN_HOUSE_DOOR_GLASS.centerX, GARDEN_HOUSE_DOOR_GLASS.centerY, 0],
    size: [0.03, GARDEN_HOUSE_DOOR_GLASS.height, 0.04],
    side: 'core',
  });
  parts.push({
    name: 'muntin-horizontal',
    position: [GARDEN_HOUSE_DOOR_GLASS.centerX, GARDEN_HOUSE_DOOR_GLASS.centerY, 0],
    size: [GARDEN_HOUSE_DOOR_GLASS.width, 0.03, 0.04],
    side: 'core',
  });
  // Querleisten außen und innen (Raumseite fertig, keine blanke
  // Kiste). Scharnierseitig eingerückt, damit die innere Leistenkante
  // beim Aufschwingen nicht die Zarge streift.
  for (const y of [0.18, 0.62, 0.98]) {
    parts.push({
      name: `batten-outer-${y}`,
      position: [W / 2 + 0.04, y, T / 2 + 0.02],
      size: [W - 0.12, 0.11, 0.035],
      side: 'outer',
    });
  }
  for (const y of [0.18, 0.98]) {
    parts.push({
      name: `batten-inner-${y}`,
      position: [W / 2 + 0.04, y, -(T / 2 + 0.02)],
      size: [W - 0.12, 0.11, 0.035],
      side: 'inner',
    });
  }
  // Bandbeschläge außen vom Scharnier her, auf den Querleisten.
  for (const y of GARDEN_HOUSE_DOOR_HINGE_YS) {
    parts.push({
      name: `strap-hinge-${y}`,
      position: [0.26, y, T / 2 + 0.045],
      size: [0.52, 0.07, 0.016],
      side: 'outer',
    });
  }
  // Trittkante unten außen.
  parts.push({
    name: 'kick-plate',
    position: [W / 2, 0.06, T / 2 + 0.012],
    size: [W - 0.06, 0.12, 0.02],
    side: 'outer',
  });
  return parts;
}

/**
 * Weltnahe Prüfung: rotiert einen Blattpunkt (lokal, Blattmitte z=0)
 * um die Scharnierachse. Pivot bei (pivotX, wallCenterZ - Offset),
 * Blattmitte geschlossen bei wallCenterZ.
 */
export function rotateDoorLeafPoint(
  localX: number,
  localZ: number,
  angle: number,
): { x: number; z: number } {
  const pivotX = GARDEN_HOUSE_DOOR_LEAF.pivotX;
  const pivotZ =
    GARDEN_HOUSE_DOOR_OPENING.wallCenterZ - GARDEN_HOUSE_DOOR_PIVOT_Z_OFFSET;
  const relX = localX;
  const relZ = localZ + GARDEN_HOUSE_DOOR_PIVOT_Z_OFFSET;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: pivotX + relX * cos + relZ * sin,
    z: pivotZ - relX * sin + relZ * cos,
  };
}

export { GARDEN_HOUSE_DOOR_OPEN_ANGLE };

/* ------------------------------------------------------------------ */
/* Hohler Korpus für Apothekerschrank und Bücherregal                  */
/* ------------------------------------------------------------------ */

/**
 * Früher waren Schrank und Regal ein massiver Box-Körper; Regalböden,
 * Gläser und Bücher steckten im Inneren des Körpers und waren nach dem
 * Öffnen unsichtbar bzw. die Front wirkte wie eine Wand. Der Korpus
 * besteht jetzt aus Seiten-, Boden-, Decken- und Rückwandpaneelen,
 * der Innenraum ist echt hohl.
 */
export interface CarcassPart {
  name: string;
  position: [number, number, number];
  size: [number, number, number];
}

export function buildHollowCarcass(options: {
  width: number;
  height: number;
  depth: number;
  /** Korpusmitte y (Unterkante = centerY - height/2). */
  centerY: number;
  thickness?: number;
  backThickness?: number;
}): CarcassPart[] {
  const t = options.thickness ?? 0.035;
  const backT = options.backThickness ?? 0.025;
  const { width: w, height: h, depth: d, centerY } = options;
  const innerW = w - t * 2;
  const innerH = h - t * 2;
  return [
    {
      name: 'side-left',
      position: [-(w / 2 - t / 2), centerY, 0],
      size: [t, h, d],
    },
    {
      name: 'side-right',
      position: [w / 2 - t / 2, centerY, 0],
      size: [t, h, d],
    },
    {
      name: 'bottom',
      position: [0, centerY - h / 2 + t / 2, 0],
      size: [innerW, t, d],
    },
    {
      name: 'top',
      position: [0, centerY + h / 2 - t / 2, 0],
      size: [innerW, t, d],
    },
    {
      name: 'back',
      position: [0, centerY, -(d / 2 - backT / 2)],
      size: [innerW, innerH, backT],
    },
  ];
}

/** Apothekerschrank Erdgeschoss (Außenmaße wie bisher). */
export const APOTHECARY_CABINET = {
  width: 0.62,
  height: 1.12,
  depth: 0.24,
  centerY: 0.56,
  thickness: 0.035,
  /** Scharnierachse der Türen, vor der Korpusfront (z = depth/2). */
  doorPivotX: 0.29,
  doorPivotZ: 0.14,
  doorPanelWidth: 0.285,
  doorPanelHeight: 0.98,
  doorPanelThickness: 0.025,
  doorOpenAngle: 1.42,
  /** Regalböden: Oberkanten, auf denen die Gläser stehen. */
  shelfTopYs: [0.395, 0.735],
  shelfThickness: 0.03,
  jarHeight: 0.12,
  jarRadius: 0.042,
  jarZ: 0.01,
} as const;

/** Glaspositionen: [x, Standfläche y, Farbe] — stehen auf Boden/Böden. */
export const APOTHECARY_JARS: ReadonlyArray<readonly [number, number, string]> = [
  [-0.12, APOTHECARY_CABINET.thickness, '#d98a8a'],
  [0.12, APOTHECARY_CABINET.thickness, '#92c7b8'],
  [-0.17, APOTHECARY_CABINET.shelfTopYs[0], '#b58de0'],
  [0, APOTHECARY_CABINET.shelfTopYs[0], '#8bc48a'],
  [0.17, APOTHECARY_CABINET.shelfTopYs[0], '#f2cf72'],
  [-0.1, APOTHECARY_CABINET.shelfTopYs[1], '#a8c8e8'],
  [0.1, APOTHECARY_CABINET.shelfTopYs[1], '#e8b8d0'],
];

/**
 * Südfenster-Vorhang: Abstand zur Innenverkleidung und zum
 * nach außen schwingenden Fensterflügel. Der Vorhang hängt an einer
 * Stange raumseitig; der Flügel schwingt ausschließlich nach außen
 * (+Z), sein kleinster z-Wert bleibt an der Wandebene.
 */
export const SOUTH_WINDOW_CURTAIN = {
  /** z der Vorhangmitte relativ zur Wandmitte (negativ = raumseitig). */
  zOffsetFromWallCenter: -0.16,
  /** Halbe Tiefe der Falten (größter Faltenradius, unten, z-skaliert). */
  foldHalfDepth: 0.028,
  /** Innenfläche der Wandverkleidung relativ zur Wandmitte. */
  liningFaceOffset: -0.085,
  rodY: 2.04,
  rodLength: 1.56,
} as const;

/* ------------------------------------------------------------------ */
/* Fensterflügel: Schwenkrichtung (alle nach außen)                    */
/* ------------------------------------------------------------------ */

/**
 * Vorzeichen der rotation.y beim Öffnen je Fenster. Ableitung:
 * - Süd: linker Flügel erstreckt sich +X vom Scharnier, außen ist
 *   +Z; rotY negativ dreht die Schlossseite nach +Z. Rechts umgekehrt.
 * - Ost/West: Flügel erstreckt sich +Z vom Scharnier (Punkt
 *   (0,0,L) -> x = L·sin(rotY)). Außen ist Ost +X (rotY positiv),
 *   West −X (rotY negativ). Früher waren Ost/West vertauscht: beide
 *   Flügel schwangen nach innen durch Verkleidung/Möbel.
 */
export const GARDEN_HOUSE_WINDOW_SWING_SIGNS = {
  southLeft: -1,
  southRight: 1,
  east: 1,
  west: -1,
} as const;

/** Schlossseiten-Versatz eines Ost-/West-Flügels bei Öffnungswinkel. */
export function sideWindowSashTipX(
  side: 'east' | 'west',
  sashLength: number,
  openAngle: number,
): number {
  return sashLength * Math.sin(GARDEN_HOUSE_WINDOW_SWING_SIGNS[side] * openAngle);
}
