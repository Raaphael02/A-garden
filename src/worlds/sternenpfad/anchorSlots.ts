import * as THREE from 'three';
import type {
  AnchorSlot,
  MemoryCategory,
  MemorySeedDefinition,
  MilestoneDefinition,
  MilestoneThreshold,
  Vec3Tuple,
} from './types';

export interface CategorySignature {
  readonly label: string;
  readonly petalHex: string;
  readonly coreHex: string;
  readonly uiAccentHex: string;
}

export const CATEGORY_SIGNATURES: Record<MemoryCategory, CategorySignature> = {
  alltag: {
    label: 'Alltag',
    petalHex: '#ffd88a',
    coreHex: '#ffe699',
    uiAccentHex: '#f6c453',
  },
  insider: {
    label: 'Insider',
    petalHex: '#eb8cff',
    coreHex: '#f5b0ff',
    uiAccentHex: '#e879f9',
  },
  meilenstein: {
    label: 'Meilenstein',
    petalHex: '#7ef3ff',
    coreHex: '#a8f9ff',
    uiAccentHex: '#5ce1e6',
  },
};

export interface BranchCurveSpec {
  readonly id: string;
  readonly points: readonly Vec3Tuple[];
  readonly radiusStart: number;
  readonly radiusEnd: number;
}

/** Zentrale Baum-Position im Szenenkoordinatensystem. */
export const MEMORY_TREE_ORIGIN: Vec3Tuple = [0, 0, -5.8];

/** Ruhebank („Wenn du mich vermisst“-Spot) vor dem Baum am Pfad. */
export const MISSING_YOU_BENCH_POS: Vec3Tuple = [1.45, 0.04, -0.45];

/**
 * Feste Ast-Splines relativ zur Weltposition des Erinnerungsbaums.
 * Aus ihnen werden sowohl die TubeGeometry-Äste als auch die exakten
 * Anchor-Positionen und Lichtpuls-Bahnen abgeleitet.
 */
export const TREE_BRANCH_CURVES: readonly BranchCurveSpec[] = [
  {
    id: 'branch-west-low',
    points: [
      [0, 2.35, -5.8],
      [-0.85, 3.0, -5.55],
      [-1.95, 3.48, -5.15],
      [-2.85, 3.85, -4.85],
    ],
    radiusStart: 0.2,
    radiusEnd: 0.055,
  },
  {
    id: 'branch-east-low',
    points: [
      [0, 2.45, -5.8],
      [0.92, 3.1, -5.5],
      [2.05, 3.55, -5.08],
      [2.92, 3.92, -4.78],
    ],
    radiusStart: 0.19,
    radiusEnd: 0.055,
  },
  {
    id: 'branch-front-left',
    points: [
      [-0.08, 2.95, -5.75],
      [-0.78, 3.72, -5.02],
      [-1.55, 4.35, -4.32],
      [-2.18, 4.86, -3.92],
    ],
    radiusStart: 0.16,
    radiusEnd: 0.048,
  },
  {
    id: 'branch-front-right',
    points: [
      [0.1, 3.05, -5.75],
      [0.86, 3.82, -5.0],
      [1.62, 4.46, -4.35],
      [2.24, 4.92, -3.96],
    ],
    radiusStart: 0.16,
    radiusEnd: 0.048,
  },
  {
    id: 'branch-crown-left',
    points: [
      [-0.05, 3.45, -5.85],
      [-0.65, 4.45, -5.95],
      [-1.32, 5.32, -5.85],
      [-1.85, 5.95, -5.55],
    ],
    radiusStart: 0.15,
    radiusEnd: 0.045,
  },
  {
    id: 'branch-crown-right',
    points: [
      [0.06, 3.5, -5.85],
      [0.68, 4.5, -5.98],
      [1.38, 5.36, -5.88],
      [1.9, 6.02, -5.58],
    ],
    radiusStart: 0.15,
    radiusEnd: 0.045,
  },
  {
    id: 'branch-crown-apex',
    points: [
      [0, 3.65, -5.82],
      [-0.12, 4.85, -5.75],
      [0.14, 5.85, -5.55],
      [0.02, 6.62, -5.28],
    ],
    radiusStart: 0.16,
    radiusEnd: 0.045,
  },
  {
    id: 'branch-back-canopy',
    points: [
      [0, 3.2, -5.92],
      [-0.35, 4.15, -6.55],
      [0.28, 5.05, -6.88],
      [0.05, 5.75, -6.95],
    ],
    radiusStart: 0.14,
    radiusEnd: 0.045,
  },
];

const CURVE_MAP = new Map<string, THREE.CatmullRomCurve3>(
  TREE_BRANCH_CURVES.map((spec) => [
    spec.id,
    new THREE.CatmullRomCurve3(
      spec.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    ),
  ]),
);

export function getBranchCurve(branchId: string): THREE.CatmullRomCurve3 {
  const curve = CURVE_MAP.get(branchId);
  if (!curve) {
    throw new Error(`Unbekannter Ast im Erinnerungsbaum: ${branchId}`);
  }
  return curve;
}

interface RawSlotSeed {
  id: string;
  branchId: string;
  branchT: number;
  radialAngle: number;
  radialOffset: number;
  category: MemoryCategory;
  scale: number;
}

const RAW_SLOT_SEEDS: readonly RawSlotSeed[] = [
  // Niedrige Äste (direkt im ersten Blickfeld)
  { id: 'slot-01', branchId: 'branch-front-left', branchT: 0.56, radialAngle: 0.4, radialOffset: 0.18, category: 'alltag', scale: 1.08 },
  { id: 'slot-02', branchId: 'branch-front-right', branchT: 0.64, radialAngle: -0.35, radialOffset: 0.18, category: 'insider', scale: 1.12 },
  { id: 'slot-03', branchId: 'branch-crown-apex', branchT: 0.72, radialAngle: 0.1, radialOffset: 0.2, category: 'meilenstein', scale: 1.24 },
  { id: 'slot-04', branchId: 'branch-west-low', branchT: 0.68, radialAngle: 0.5, radialOffset: 0.18, category: 'alltag', scale: 1.0 },
  { id: 'slot-05', branchId: 'branch-east-low', branchT: 0.72, radialAngle: -0.45, radialOffset: 0.18, category: 'insider', scale: 1.04 },
  { id: 'slot-06', branchId: 'branch-front-left', branchT: 0.94, radialAngle: 0.2, radialOffset: 0.16, category: 'alltag', scale: 1.1 },
  { id: 'slot-07', branchId: 'branch-front-right', branchT: 0.95, radialAngle: -0.2, radialOffset: 0.16, category: 'meilenstein', scale: 1.22 },
  { id: 'slot-08', branchId: 'branch-west-low', branchT: 0.96, radialAngle: 0.75, radialOffset: 0.16, category: 'insider', scale: 1.05 },
  { id: 'slot-09', branchId: 'branch-east-low', branchT: 0.96, radialAngle: -0.7, radialOffset: 0.16, category: 'alltag', scale: 1.02 },
  { id: 'slot-10', branchId: 'branch-crown-left', branchT: 0.58, radialAngle: 0.3, radialOffset: 0.17, category: 'insider', scale: 1.06 },
  { id: 'slot-11', branchId: 'branch-crown-right', branchT: 0.6, radialAngle: -0.3, radialOffset: 0.17, category: 'alltag', scale: 1.08 },
  { id: 'slot-12', branchId: 'branch-crown-left', branchT: 0.94, radialAngle: 0.15, radialOffset: 0.15, category: 'meilenstein', scale: 1.2 },
  { id: 'slot-13', branchId: 'branch-crown-right', branchT: 0.95, radialAngle: -0.15, radialOffset: 0.15, category: 'insider', scale: 1.1 },
  { id: 'slot-14', branchId: 'branch-crown-apex', branchT: 0.45, radialAngle: 0.8, radialOffset: 0.18, category: 'alltag', scale: 1.0 },
  { id: 'slot-15', branchId: 'branch-crown-apex', branchT: 0.98, radialAngle: 0.0, radialOffset: 0.16, category: 'meilenstein', scale: 1.32 },
  { id: 'slot-16', branchId: 'branch-back-canopy', branchT: 0.54, radialAngle: 0.55, radialOffset: 0.16, category: 'alltag', scale: 1.02 },
  { id: 'slot-17', branchId: 'branch-back-canopy', branchT: 0.88, radialAngle: -0.45, radialOffset: 0.16, category: 'insider', scale: 1.08 },
  { id: 'slot-18', branchId: 'branch-west-low', branchT: 0.42, radialAngle: -0.2, radialOffset: 0.19, category: 'meilenstein', scale: 1.16 },
];

function computeSlotFromSeed(seed: RawSlotSeed, index: number): AnchorSlot {
  const curve = getBranchCurve(seed.branchId);
  const point = curve.getPointAt(seed.branchT);
  const tangent = curve.getTangentAt(seed.branchT).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(tangent, up);
  if (side.lengthSq() < 0.0001) {
    side.set(1, 0, 0);
  } else {
    side.normalize();
  }
  const binormal = new THREE.Vector3().crossVectors(side, tangent).normalize();

  // Auswärts-Normale Richtung Kamera/Himmel gewichtet, damit jede Blüte
  // im Hochformat gut lesbar blüht und nicht im Ast verschwindet.
  const outward = new THREE.Vector3()
    .addScaledVector(side, Math.sin(seed.radialAngle) * 0.72)
    .addScaledVector(binormal, Math.cos(seed.radialAngle) * 0.62)
    .add(new THREE.Vector3(0, 0.28, 0.42))
    .normalize();

  const pos = point.clone().addScaledVector(outward, seed.radialOffset);

  return {
    id: seed.id,
    index,
    branchId: seed.branchId,
    branchT: seed.branchT,
    position: [
      Number(pos.x.toFixed(3)),
      Number(pos.y.toFixed(3)),
      Number(pos.z.toFixed(3)),
    ],
    normal: [
      Number(outward.x.toFixed(3)),
      Number(outward.y.toFixed(3)),
      Number(outward.z.toFixed(3)),
    ],
    category: seed.category,
    scale: seed.scale,
  };
}

/**
 * Feste, deterministische Blüten-Ankerpunkte am Erinnerungsbaum.
 * Werden nie zufällig neu gewürfelt, damit jede Erinnerung ihren
 * eigenen vertrauten Platz behält.
 */
export const ANCHOR_SLOTS: readonly AnchorSlot[] = RAW_SLOT_SEEDS.map(
  (seed, index) => computeSlotFromSeed(seed, index),
);

export const ANCHOR_SLOT_BY_ID = new Map<string, AnchorSlot>(
  ANCHOR_SLOTS.map((slot) => [slot.id, slot]),
);

export const MILESTONE_THRESHOLDS: readonly MilestoneThreshold[] = [3, 7, 15];

export const MILESTONE_DEFINITIONS: readonly MilestoneDefinition[] = [
  {
    threshold: 3,
    title: 'Erstes Leuchten in der Krone',
    description:
      'Ab drei Erinnerungen erwachen zarte Lichtranken in der Baumkrone.',
  },
  {
    threshold: 7,
    title: 'Verbunde Fäden der Zeit',
    description:
      'Sieben Blüten weben leise Lichtfäden zwischen älteren und neueren Momenten.',
  },
  {
    threshold: 15,
    title: 'Sternenkrone für Vanessa',
    description:
      'Fünfzehn Erinnerungen entzünden den vollen Sternenring über dem Baum.',
  },
];

export const MEMORIES_CATALOG: readonly MemorySeedDefinition[] = [
  {
    id: 'mem-01',
    slotId: 'slot-01',
    category: 'alltag',
    title: 'Kaffee am frühen Morgen',
    message:
      'Wie alles noch halb verschlafen war und schon ein einziger Blick von dir gereicht hat, um den Tag warm zu machen.',
    dateHint: 'Alltag',
    defaultUnlocked: true,
  },
  {
    id: 'mem-02',
    slotId: 'slot-02',
    category: 'insider',
    title: 'Unser geheimer Blick im Lachen',
    message:
      'Mitten im Gespräch zwischen vielen Menschen dieses kleine Augenzwinkern, bei dem wir beide sofort dasselbe gedacht haben.',
    dateHint: 'Insider',
    defaultUnlocked: true,
  },
  {
    id: 'mem-03',
    slotId: 'slot-03',
    category: 'meilenstein',
    title: 'Der Moment, ab dem alles klar war',
    message:
      'Kein großes Feuerwerk von außen, sondern dieses ruhige Gefühl im Bauch: Mit dir fühlt sich selbst Unbekanntes nach Zuhause an.',
    dateHint: 'Meilenstein',
    defaultUnlocked: true,
  },
  {
    id: 'mem-04',
    slotId: 'slot-04',
    category: 'alltag',
    title: 'Später Spaziergang ohne Ziel',
    message:
      'Einfach losgelaufen, kalte Hände in der Jackentasche und trotzdem keinen Wunsch gehabt, früher umzudrehen.',
    dateHint: 'Alltag',
  },
  {
    id: 'mem-05',
    slotId: 'slot-05',
    category: 'insider',
    title: 'Der Insider, über den nur wir lachen',
    message:
      'Ein einziges Wort reicht und beide müssen sofort grinsen, egal wie ernst die Situation gerade sein sollte.',
    dateHint: 'Insider',
  },
  {
    id: 'mem-06',
    slotId: 'slot-06',
    category: 'alltag',
    title: 'Musik im Hintergrund & leises Mitsummen',
    message:
      'Diese ruhigen Abende, an denen niemand etwas Besonderes plant und genau das der schönste Teil der Woche wird.',
    dateHint: 'Alltag',
  },
  {
    id: 'mem-07',
    slotId: 'slot-07',
    category: 'meilenstein',
    title: 'Gemeinsam durch das erste kleine Chaos',
    message:
      'Als etwas nicht nach Plan lief und wir gemerkt haben, wie mühelos wir im selben Team bleiben.',
    dateHint: 'Meilenstein',
  },
  {
    id: 'mem-08',
    slotId: 'slot-08',
    category: 'insider',
    title: 'Die unmögliche Snack-Bestellung',
    message:
      'Nie wieder vergessen: was eigentlich bestellt werden sollte und was am Ende auf dem Tisch stand.',
    dateHint: 'Insider',
  },
  {
    id: 'mem-09',
    slotId: 'slot-09',
    category: 'alltag',
    title: 'Kopf auf der Schulter',
    message:
      'Wenn ein langer Tag einfach leise abfällt, sobald du dich anlehnst und die Welt kurz langsamer dreht.',
    dateHint: 'Alltag',
  },
  {
    id: 'mem-10',
    slotId: 'slot-10',
    category: 'insider',
    title: 'Sprachnachricht in Überlänge',
    message:
      'Eigentlich nur kurz Bescheid sagen wollen – und daraus wurde die schönste Geschichte des Tages.',
    dateHint: 'Insider',
  },
  {
    id: 'mem-11',
    slotId: 'slot-11',
    category: 'alltag',
    title: 'Regen am Fenster',
    message:
      'Draußen grau und nass, drinnen warmes Licht – und plötzlich ist genau dieses Wetter perfekt.',
    dateHint: 'Alltag',
  },
  {
    id: 'mem-12',
    slotId: 'slot-12',
    category: 'meilenstein',
    title: 'Unser erster gemeinsamer Sonnenuntergang',
    message:
      'Der Himmel wurde violett und golden zugleich, während wir einfach still nebeneinander standen.',
    dateHint: 'Meilenstein',
  },
  {
    id: 'mem-13',
    slotId: 'slot-13',
    category: 'insider',
    title: 'Der falsche Weg war der bessere',
    message:
      'Einmal falsch abgebogen und genau dort einen Ort gefunden, über den wir noch Monate später gesprochen haben.',
    dateHint: 'Insider',
  },
  {
    id: 'mem-14',
    slotId: 'slot-14',
    category: 'alltag',
    title: 'Kleiner Zettel für zwischendurch',
    message:
      'Manchmal sind es drei ehrliche Worte am Morgen, die man den ganzen Tag mit sich herumträgt.',
    dateHint: 'Alltag',
  },
  {
    id: 'mem-15',
    slotId: 'slot-15',
    category: 'meilenstein',
    title: 'Ein eigenes kleines Universum',
    message:
      'So viele geteilte Momente, dass daraus längst unsere eigene Sprache und unser eigener Sternenhimmel geworden sind.',
    dateHint: 'Meilenstein',
  },
  {
    id: 'mem-16',
    slotId: 'slot-16',
    category: 'alltag',
    title: 'Letzter Blick vor dem Einschlafen',
    message:
      'Dieses kurze „Gute Nacht, schlaf schön“, das selbst müde Abende weich abschließt.',
    dateHint: 'Alltag',
  },
  {
    id: 'mem-17',
    slotId: 'slot-17',
    category: 'insider',
    title: 'Wenn beide gleichzeitig dasselbe sagen',
    message:
      'Sekundenlanges Staunen, dann Lachen – als würden zwei Gedankenpfade im selben Takt laufen.',
    dateHint: 'Insider',
  },
  {
    id: 'mem-18',
    slotId: 'slot-18',
    category: 'meilenstein',
    title: 'Alles, was noch vor uns liegt',
    message:
      'Diese Blüte wartet auf all die Abende, Reisen und leisen Tage, die wir erst noch schreiben werden.',
    dateHint: 'Meilenstein',
  },
];

export const MEMORY_BY_ID = new Map<string, MemorySeedDefinition>(
  MEMORIES_CATALOG.map((m) => [m.id, m]),
);

export const MEMORY_BY_SLOT_ID = new Map<string, MemorySeedDefinition>(
  MEMORIES_CATALOG.map((m) => [m.slotId, m]),
);

/**
 * Erzeugt die komplette Welt-Kurve von der Baumwurzel über den Stamm bis
 * zum angegebenen Blüten-Anchor (für den tap-ausgelösten Ast-Lichtpuls).
 */
export function buildPulseCurveToSlot(slot: AnchorSlot): THREE.CatmullRomCurve3 {
  const branchSpec = TREE_BRANCH_CURVES.find((b) => b.id === slot.branchId);
  const rootStart = new THREE.Vector3(
    MEMORY_TREE_ORIGIN[0],
    0.15,
    MEMORY_TREE_ORIGIN[2] + 0.12,
  );
  const midTrunk = new THREE.Vector3(
    MEMORY_TREE_ORIGIN[0],
    1.55,
    MEMORY_TREE_ORIGIN[2] + 0.04,
  );
  if (!branchSpec) {
    return new THREE.CatmullRomCurve3([
      rootStart,
      midTrunk,
      new THREE.Vector3(...slot.position),
    ]);
  }
  const branchCurve = getBranchCurve(branchSpec.id);
  const p1 = branchCurve.getPointAt(0);
  const p2 = branchCurve.getPointAt(Math.max(0.15, slot.branchT * 0.55));
  const pEnd = new THREE.Vector3(...slot.position);
  return new THREE.CatmullRomCurve3([rootStart, midTrunk, p1, p2, pEnd]);
}

export function getActiveMilestones(
  unlockedCount: number,
): MilestoneThreshold[] {
  return MILESTONE_THRESHOLDS.filter((threshold) => unlockedCount >= threshold);
}
