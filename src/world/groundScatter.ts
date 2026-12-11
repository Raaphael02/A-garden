import { mulberry32 } from '../core/random';

/**
 * Aperiodisches Boden-Scatter (Paket D: Wiese und Boden).
 *
 * Ursachen der bisherigen sichtbaren Wiederholung im Scatter:
 * - Farb-/Variantenwahl per Index-Zyklus (`items.length % palette.length`,
 *   `idx % 2`): Nachbarn durchlaufen die Palette in fester Reihenfolge.
 * - Taschen-/Clusterwahl per Versuchszähler (`attempts % pockets.length`):
 *   alle Taschen bekommen exakt gleich viele Instanzen, reihum.
 * - Gleichmäßige Zufallsverteilung ohne Dichtefeld: keine dichten
 *   Horste und keine kahlen Stellen, dadurch liest sich die Wiese als
 *   gleichförmiger Teppich, auf dem das Textur-Kachelmuster trägt.
 * - Felsring in den Außenwelten als fast regelmäßiges 16-Eck
 *   (`ang = i / 16 * 2π ± 0,15`).
 *
 * Dieses Modul ersetzt das durch:
 * - ein rotiertes, domänen-verzerrtes FBM-Dichtefeld (Horste + Lichtungen),
 * - Varianten-/Farbwahl per Positions-Hash statt Index,
 * - Skalierung, die mit der lokalen Dichte korreliert (kräftigere
 *   Büschel in Horsten, kümmerliche am Rand kahler Stellen),
 * - nicht-uniforme Skalierung/Neigung je Instanz (Silhouetten brechen),
 * - Sortierung nach Positions-Hash, damit die Qualitäts-Kürzung
 *   (`mesh.count = n * vegetationDensityScale`) auf low/medium eine
 *   räumlich gleichmäßig ausgedünnte Teilmenge zeichnet statt der
 *   zuerst generierten (taschen-zyklischen) Instanzen.
 *
 * Rein und deterministisch (Seed), ohne Three.js – testbar.
 */

/** Positions-Hash in [0, 1): ganzzahlig, stabil, ohne Sinus-Streifen. */
export function groundHash2(x: number, z: number, seed: number): number {
  let h = seed >>> 0;
  h = Math.imul(h ^ Math.imul(Math.round(x * 1024) | 0, 0x27d4eb2d), 0x165667b1);
  h = Math.imul(h ^ Math.imul(Math.round(z * 1024) | 0, 0x9fb21c65), 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function latticeHash(ix: number, iz: number, seed: number): number {
  let h = (seed ^ Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iz | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** Glattes Value-Noise in [0, 1], Eingabe in Gittereinheiten. */
export function groundValueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = latticeHash(ix, iz, seed);
  const b = latticeHash(ix + 1, iz, seed);
  const c = latticeHash(ix, iz + 1, seed);
  const d = latticeHash(ix + 1, iz + 1, seed);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

/**
 * FBM mit irrationalem Frequenzfaktor (2,07) und Rotation je Oktave,
 * damit sich kein achsenparalleles Gitter und keine Periode ausbildet.
 * Ergebnis grob in [0, 1] (Mittel ~0,5).
 */
export function groundFbm(
  x: number,
  z: number,
  seed: number,
  octaves = 3,
): number {
  let px = x;
  let pz = z;
  let amp = 0.5;
  let sum = 0;
  let norm = 0;
  // Rotation um ~37° je Oktave (cos/sin als Konstanten).
  const cos = 0.7986;
  const sin = 0.6018;
  for (let k = 0; k < octaves; k++) {
    sum += amp * groundValueNoise(px, pz, seed + k * 1013);
    norm += amp;
    const rx = (px * cos - pz * sin) * 2.07;
    const rz = (px * sin + pz * cos) * 2.07;
    px = rx;
    pz = rz;
    amp *= 0.5;
  }
  return sum / norm;
}

/**
 * Dichtefeld für Scatter: domänen-verzerrtes FBM. `scaleMeters` ist
 * die ungefähre Horst-Größe; bewusst inkommensurabel zu den
 * Textur-Kachelgrößen (4–7 m), damit Horste nicht auf dem
 * Kachelraster sitzen. Rückgabe 0..1, kontrastgespreizt.
 */
export function groundDensityAt(
  x: number,
  z: number,
  seed: number,
  scaleMeters: number,
): number {
  const inv = 1 / Math.max(0.5, scaleMeters);
  // Domain-Warp: Abtastposition um bis zu ~1,6 m verziehen.
  const warpX = (groundFbm(x * inv * 0.53 + 31.7, z * inv * 0.53 - 17.3, seed ^ 0x51ab, 2) - 0.5) * 3.2;
  const warpZ = (groundFbm(x * inv * 0.53 - 11.1, z * inv * 0.53 + 23.9, seed ^ 0x9c41, 2) - 0.5) * 3.2;
  const n = groundFbm((x + warpX) * inv, (z + warpZ) * inv, seed, 3);
  // Kontrast spreizen: echte Horste und echte kahle Stellen statt
  // schmaler Verteilung um 0,5.
  const spread = (n - 0.5) * 1.9 + 0.5;
  return Math.min(1, Math.max(0, spread));
}

export interface GroundScatterPoint {
  x: number;
  z: number;
  /** Lokale Dichte 0..1 am Punkt (für Skalierung/Farbkorrelation). */
  density: number;
  scale: number;
  /** Nicht-uniforme Z-Skalierung relativ zu `scale` (0,78..1,28). */
  squash: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  /** Geometrie-Variante per Positions-Hash, nicht per Index. */
  variant: number;
  /** Palettenindex per Positions-Hash, nicht per Index. */
  colorIndex: number;
}

export interface GroundScatterOptions {
  seed: number;
  count: number;
  centerX?: number;
  centerZ?: number;
  minRadius?: number;
  maxRadius: number;
  /** Horst-Größe des Dichtefelds in Metern. */
  densityScaleMeters?: number;
  /** Mindest-Annahmewahrscheinlichkeit auch in kahlen Stellen. */
  densityFloor?: number;
  /** >1 verstärkt Horste gegenüber kahlen Stellen. */
  densityPower?: number;
  variantCount?: number;
  paletteSize?: number;
  scaleMin?: number;
  scaleMax?: number;
  /** Mindestabstand in Metern (0 = aus; für Steine/Erdflecken). */
  minDistance?: number;
  /** Zusätzliche Sperrzonen (Wege, Teich, Props). */
  accept?: (x: number, z: number) => boolean;
  /** Harte Obergrenze der Versuche (Default: count * 14). */
  maxAttempts?: number;
}

/**
 * Rejection-Sampling gegen das Dichtefeld. Kandidaten sind
 * flächengleichmäßig in der Scheibe verteilt (r ∝ √u – das frühere
 * `r = min + rand() * span` in den Außenwelten überdichtete die Mitte
 * um den Faktor ~1/r). Das Ergebnis ist nach Positions-Hash sortiert:
 * jedes Präfix ist eine räumlich gleichmäßig ausgedünnte Teilmenge,
 * was die Qualitätsstufen-Kürzung per `mesh.count` fair macht.
 */
export function scatterGroundPoints(
  options: GroundScatterOptions,
): GroundScatterPoint[] {
  const {
    seed,
    count,
    centerX = 0,
    centerZ = 0,
    minRadius = 0,
    maxRadius,
    densityScaleMeters = 6.3,
    densityFloor = 0.16,
    densityPower = 1.6,
    variantCount = 1,
    paletteSize = 1,
    scaleMin = 0.7,
    scaleMax = 1.4,
    minDistance = 0,
    accept,
    maxAttempts = count * 14,
  } = options;
  const rand = mulberry32(seed >>> 0);
  const points: GroundScatterPoint[] = [];
  const minR2 = minRadius * minRadius;
  const spanR2 = maxRadius * maxRadius - minR2;

  // Spatial Hash für den optionalen Mindestabstand.
  const cell = Math.max(minDistance, 0.001);
  const occupied = new Map<string, Array<[number, number]>>();
  const tooClose = (x: number, z: number): boolean => {
    if (minDistance <= 0) return false;
    const cx = Math.floor(x / cell);
    const cz = Math.floor(z / cell);
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const bucket = occupied.get(`${gx},${gz}`);
        if (!bucket) continue;
        for (const [ox, oz] of bucket) {
          const dx = ox - x;
          const dz = oz - z;
          if (dx * dx + dz * dz < minDistance * minDistance) return true;
        }
      }
    }
    return false;
  };

  let attempts = 0;
  while (points.length < count && attempts < maxAttempts) {
    attempts++;
    const angle = rand() * Math.PI * 2;
    const radius = Math.sqrt(minR2 + rand() * spanR2);
    const x = centerX + Math.cos(angle) * radius;
    const z = centerZ + Math.sin(angle) * radius;
    if (accept && !accept(x, z)) continue;
    const density = groundDensityAt(x, z, seed, densityScaleMeters);
    const acceptProb =
      densityFloor + (1 - densityFloor) * Math.pow(density, densityPower);
    if (rand() > acceptProb) continue;
    if (tooClose(x, z)) continue;
    if (minDistance > 0) {
      const key = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
      const bucket = occupied.get(key);
      if (bucket) bucket.push([x, z]);
      else occupied.set(key, [[x, z]]);
    }
    // Kräftigere Büschel in Horsten, kümmerliche am Rand.
    const scaleT = Math.min(
      1,
      Math.max(0, density * 0.62 + rand() * 0.55 - 0.08),
    );
    points.push({
      x,
      z,
      density,
      scale: scaleMin + (scaleMax - scaleMin) * Math.pow(scaleT, 1.25),
      squash: 0.78 + groundHash2(x, z, seed ^ 0x3d7f) * 0.5,
      rotY: rand() * Math.PI * 2,
      tiltX: (groundHash2(x, z, seed ^ 0x71c3) - 0.5) * 0.14,
      tiltZ: (groundHash2(x, z, seed ^ 0x2a9e) - 0.5) * 0.14,
      variant:
        variantCount > 1
          ? Math.min(
              variantCount - 1,
              Math.floor(groundHash2(x, z, seed ^ 0x5b1d) * variantCount),
            )
          : 0,
      colorIndex:
        paletteSize > 1
          ? Math.min(
              paletteSize - 1,
              Math.floor(groundHash2(x, z, seed ^ 0x84f7) * paletteSize),
            )
          : 0,
    });
  }

  // Hash-Sortierung: Qualitäts-Kürzung dünnt gleichmäßig aus.
  points.sort(
    (a, b) =>
      groundHash2(a.x, a.z, seed ^ 0x9e37) -
      groundHash2(b.x, b.z, seed ^ 0x9e37),
  );
  return points;
}

/**
 * Instanz-Budget der Wiesen-Bodendetails je Qualitätsstufe.
 * Die Gesamtzahl bleibt unter dem bisherigen Stand (Gras 2000 +
 * Wildblumen 420×2 + Farne/Moos/Blätter), die neuen Ebenen
 * (Kiesel, Erdflecken, Klee-Rosetten) werden aus der Reduktion von
 * Gras/Wildblumen finanziert. Draw Calls: +2 (Kiesel, Klee);
 * Erdflecken teilen sich das Moos-InstancedMesh.
 */
export const MEADOW_GROUND_SCATTER_BUDGET = {
  grass: 1850,
  wildflowers: 380,
  pebbles: 150,
  earthPatches: 95,
  cloverRosettes: 170,
} as const;

/** Gezeichnete Instanzen einer Ebene bei gegebener Dichte-Skalierung. */
export function groundScatterDrawCount(
  total: number,
  vegetationDensityScale: number,
): number {
  if (total <= 0) return 0;
  return Math.max(
    1,
    Math.min(total, Math.floor(total * vegetationDensityScale)),
  );
}
