import { createSeededRandom, type RandomSource } from '../core/random';
import { clamp, clamp01, distanceXZ, gaussian } from './ecosystemMath';

/**
 * Selbstorganisierende Natur + prozedurale Verteilung (reine Logik).
 *
 * - Eignungsbewertung einer Zelle für eine Art aus Licht, Bodenfeuchte,
 *   Nährstoffen und Temperatur (Gauß-Falloff um die Art-Optima).
 * - Ausbreitung: Samenregen von Elternpflanzen (Dispersionskern) mal
 *   Eignung minus Konkurrenz, gierige Auswahl mit Mindestabstand.
 * - Cluster-Verteilung (Thomas-Prozess): Elternzentren + gaußförmig
 *   gestreute Nachkommen mit Mindestabstand über ein Gitter – wirkt
 *   gewachsen statt gerastert und wiederholt sich nicht zwischen Seeds.
 */

export interface HabitatCell {
  x: number;
  z: number;
  /** Licht 0..1. */
  light: number;
  /** Bodenfeuchte 0..1. */
  soilMoisture: number;
  /** Nährstoffe 0..1. */
  nutrients: number;
  temperatureC: number;
}

export interface SpeciesHabitatPreference {
  idealLight: number;
  idealMoisture: number;
  idealNutrients: number;
  idealTemperatureC: number;
  /** Toleranzbreiten (Standardwerte, wenn ausgelassen). */
  lightTolerance?: number;
  moistureTolerance?: number;
  nutrientTolerance?: number;
  temperatureToleranceC?: number;
}

/** Eignung 0..1 einer Zelle für eine Art (gewichtetes Produkt). */
export function habitatSuitability(
  cell: HabitatCell,
  preference: SpeciesHabitatPreference,
): number {
  const light = gaussian(cell.light, preference.idealLight, preference.lightTolerance ?? 0.32);
  const moisture = gaussian(
    cell.soilMoisture,
    preference.idealMoisture,
    preference.moistureTolerance ?? 0.3,
  );
  const nutrients = gaussian(
    cell.nutrients,
    preference.idealNutrients,
    preference.nutrientTolerance ?? 0.38,
  );
  const temperature = gaussian(
    cell.temperatureC,
    preference.idealTemperatureC,
    preference.temperatureToleranceC ?? 9,
  );
  // Licht und Wasser sind die harten Faktoren, der Rest moduliert.
  return clamp01(
    Math.pow(light, 0.9) *
      Math.pow(moisture, 0.9) *
      (0.55 + 0.45 * nutrients) *
      (0.6 + 0.4 * temperature),
  );
}

export interface SpreadParent {
  x: number;
  z: number;
  /** Samenproduktion 0..1 (z. B. aus Blütestadium). */
  seedOutput: number;
}

export interface SpreadPlacement {
  x: number;
  z: number;
  /** Gesamt-Score 0..1 der gewählten Zelle. */
  score: number;
  suitability: number;
  /** Samenregen-Dichte 0..1 an dieser Zelle. */
  seedRain: number;
}

export interface SpreadOptions {
  maxNew: number;
  minSpacing?: number;
  /** Reichweite des Dispersionskerns in Metern. */
  dispersalRange?: number;
  /** Mindest-Score, damit überhaupt gekeimt wird. */
  minScore?: number;
  rng: RandomSource;
}

/**
 * Plant die nächste Ausbreitungs-Generation: bewertet alle Kandidaten-
 * zellen, würfelt leicht (seedbar) und wählt gierig die besten mit
 * Mindestabstand zu Eltern und untereinander. Deterministisch für
 * gleiche Eingaben + gleichen RNG-Seed.
 */
export function planNaturalSpread(
  parents: readonly SpreadParent[],
  candidates: readonly HabitatCell[],
  preference: SpeciesHabitatPreference,
  options: SpreadOptions,
): SpreadPlacement[] {
  const minSpacing = Math.max(0, options.minSpacing ?? 0.9);
  const dispersalRange = Math.max(0.5, options.dispersalRange ?? 5);
  const minScore = options.minScore ?? 0.16;
  if (parents.length === 0 || options.maxNew <= 0) return [];

  const scored = candidates.map((cell) => {
    let seedRain = 0;
    let competition = 0;
    for (const parent of parents) {
      const distance = distanceXZ(cell.x, cell.z, parent.x, parent.z);
      seedRain +=
        clamp01(parent.seedOutput) *
        Math.exp(-distance / dispersalRange);
      if (distance < minSpacing * 2) {
        competition += (1 - distance / (minSpacing * 2)) * 0.35;
      }
    }
    seedRain = clamp01(seedRain);
    const suitability = habitatSuitability(cell, preference);
    const jitter = 0.9 + options.rng() * 0.2;
    const score = clamp01(
      suitability * (0.25 + 0.75 * seedRain) * (1 - clamp01(competition)) * jitter,
    );
    return { cell, score, suitability, seedRain };
  });

  scored.sort(
    (a, b) => b.score - a.score || a.cell.x - b.cell.x || a.cell.z - b.cell.z,
  );

  const placements: SpreadPlacement[] = [];
  for (const entry of scored) {
    if (placements.length >= options.maxNew) break;
    if (entry.score < minScore) break;
    const tooClose =
      parents.some(
        (parent) =>
          distanceXZ(entry.cell.x, entry.cell.z, parent.x, parent.z) < minSpacing,
      ) ||
      placements.some(
        (placed) =>
          distanceXZ(entry.cell.x, entry.cell.z, placed.x, placed.z) < minSpacing,
      );
    if (tooClose) continue;
    placements.push({
      x: entry.cell.x,
      z: entry.cell.z,
      score: entry.score,
      suitability: entry.suitability,
      seedRain: entry.seedRain,
    });
  }
  return placements;
}

export interface ClusterDistributionOptions {
  seed: number | string;
  count: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  clusterCount?: number;
  /** Streuung der Nachkommen um ihr Zentrum (Meter). */
  clusterSpread?: number;
  minDistance?: number;
  /** Optionale Eignung 0..1 je Position; niedrige Werte werden verworfen. */
  suitabilityAt?: (x: number, z: number) => number;
}

export interface DistributedPoint {
  x: number;
  z: number;
  clusterIndex: number;
  /** Skalierungs-Vorschlag 0.75..1.3, im Clusterzentrum größer. */
  scale: number;
  rotationY: number;
}

/**
 * Thomas-Clusterprozess mit Mindestabstand (Gitter-Check) und
 * optionaler Eignungs-Verwerfung. Gleicher Seed ⇒ exakt gleiche
 * Verteilung; anderer Seed ⇒ kein erkennbares Wiederholungsmuster.
 * Liefert höchstens `count` Punkte, bei zu engem Raum weniger.
 */
export function generateClusterDistribution(
  options: ClusterDistributionOptions,
): DistributedPoint[] {
  const { bounds } = options;
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxZ - bounds.minZ;
  if (options.count <= 0 || width <= 0 || depth <= 0) return [];
  const rng = createSeededRandom(options.seed);
  const clusterCount = Math.max(
    1,
    Math.trunc(options.clusterCount ?? Math.max(2, Math.round(options.count / 7))),
  );
  const spread = Math.max(0.2, options.clusterSpread ?? 2.2);
  const minDistance = Math.max(0, options.minDistance ?? 0.55);

  const centers = Array.from({ length: clusterCount }, () => ({
    x: bounds.minX + rng.next() * width,
    z: bounds.minZ + rng.next() * depth,
  }));

  // Gaussian via Box-Muller aus dem seedbaren Generator.
  const gaussianSample = (): number => {
    const u = Math.max(1e-9, rng.next());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng.next());
  };

  const cellSize = Math.max(minDistance, 0.1);
  const grid = new Map<string, DistributedPoint[]>();
  const points: DistributedPoint[] = [];
  const maxAttempts = options.count * 60;

  for (let attempt = 0; attempt < maxAttempts && points.length < options.count; attempt++) {
    const clusterIndex = rng.int(0, clusterCount);
    const center = centers[clusterIndex];
    const x = center.x + gaussianSample() * spread;
    const z = center.z + gaussianSample() * spread;
    if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) {
      continue;
    }
    if (options.suitabilityAt && rng.next() > clamp01(options.suitabilityAt(x, z))) {
      continue;
    }
    if (minDistance > 0) {
      const cx = Math.floor(x / cellSize);
      const cz = Math.floor(z / cellSize);
      let tooClose = false;
      for (let dx = -1; dx <= 1 && !tooClose; dx++) {
        for (let dz = -1; dz <= 1 && !tooClose; dz++) {
          for (const other of grid.get(`${cx + dx},${cz + dz}`) ?? []) {
            if (distanceXZ(x, z, other.x, other.z) < minDistance) {
              tooClose = true;
              break;
            }
          }
        }
      }
      if (tooClose) continue;
    }
    const centerDistance = distanceXZ(x, z, center.x, center.z);
    const point: DistributedPoint = {
      x,
      z,
      clusterIndex,
      scale: clamp(1.3 - centerDistance / (spread * 3), 0.75, 1.3),
      rotationY: rng.next() * Math.PI * 2,
    };
    points.push(point);
    const key = `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
    const bucket = grid.get(key);
    if (bucket) bucket.push(point);
    else grid.set(key, [point]);
  }
  return points;
}
