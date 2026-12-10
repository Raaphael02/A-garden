import type { RandomSource } from '../core/random';
import type { AreaId } from '../storage/saveSchema';
import { clamp, clamp01 } from './ecosystemMath';

/**
 * Tierwanderung / Populationsdynamik (reine Logik).
 *
 * Jede Art hat pro Fläche eine Population; Lebensraum-Qualität aus
 * Nahrung, Wasser, Schutz und Störung bestimmt Tragfähigkeit,
 * Wachstum (logistisch), Sterblichkeit bei Mangel und Wanderungs-
 * druck. Wanderung läuft nur über benachbarte Flächen (Portal-Graph)
 * von überfüllten/schlechten zu besseren Lebensräumen und erhält die
 * Gesamtzahl; Geburten/Tode passieren getrennt im Populations-Schritt.
 */

export interface SpeciesPopulationProfile {
  id: string;
  /** Bevorzugte Flächen (Qualitäts-Bonus). */
  preferredAreas: readonly AreaId[];
  /** Tragfähigkeit bei Qualität 1. */
  carryingCapacity: number;
  /** Intrinsische Wachstumsrate pro Schritt bei Idealbedingungen. */
  growthRate: number;
  /** Basis-Sterblichkeit pro Schritt. */
  mortalityRate: number;
  /** Wanderungsbereitschaft 0..1. */
  mobility: number;
}

export interface HabitatState {
  areaId: AreaId;
  /** Nahrung 0..1. */
  food: number;
  /** Wasser 0..1. */
  water: number;
  /** Schutz/Deckung 0..1. */
  shelter: number;
  /** Störung 0..1 (Wetter, Trubel). */
  disturbance: number;
}

export interface PopulationState {
  speciesId: string;
  areaId: AreaId;
  /** Individuen (darf gebrochen sein = Erwartungswert). */
  count: number;
}

/** Ungerichteter Nachbarschafts-Graph der Flächen (Portal-Verbindungen). */
export const AREA_ADJACENCY: Record<AreaId, readonly AreaId[]> = {
  'first-meadow': ['memory-forest', 'evening-field', 'sunlit-glade', 'greenhouse', 'treehouse'],
  'memory-forest': ['first-meadow', 'star-garden', 'treehouse', 'whispering-brook', 'secret-grove'],
  'evening-field': ['first-meadow', 'sunlit-glade'],
  'star-garden': ['memory-forest', 'secret-grove'],
  greenhouse: ['first-meadow'],
  treehouse: ['first-meadow', 'memory-forest'],
  'secret-grove': ['memory-forest', 'star-garden', 'whispering-brook'],
  'sunlit-glade': ['first-meadow', 'evening-field', 'whispering-brook'],
  'whispering-brook': ['memory-forest', 'secret-grove', 'sunlit-glade'],
};

export function habitatQuality(
  habitat: HabitatState,
  profile: SpeciesPopulationProfile,
): number {
  const base =
    clamp01(habitat.food) * 0.38 +
    clamp01(habitat.water) * 0.27 +
    clamp01(habitat.shelter) * 0.25 +
    (1 - clamp01(habitat.disturbance)) * 0.1;
  const preferenceBonus = profile.preferredAreas.includes(habitat.areaId)
    ? 0.12
    : 0;
  return clamp01(base + preferenceBonus);
}

export function effectiveCarryingCapacity(
  habitat: HabitatState,
  profile: SpeciesPopulationProfile,
): number {
  return Math.max(0, profile.carryingCapacity * habitatQuality(habitat, profile));
}

export interface PopulationStepResult {
  population: PopulationState;
  births: number;
  deaths: number;
  quality: number;
  carryingCapacity: number;
}

/**
 * Ein Populations-Schritt (z. B. ein Spieltag): logistisches Wachstum
 * Richtung Tragfähigkeit, erhöhte Sterblichkeit bei Überfüllung oder
 * schlechter Qualität. Kleine Zufallsvariation über seedbaren RNG.
 */
export function stepPopulation(
  population: PopulationState,
  habitat: HabitatState,
  profile: SpeciesPopulationProfile,
  rng: RandomSource,
): PopulationStepResult {
  const quality = habitatQuality(habitat, profile);
  const capacity = effectiveCarryingCapacity(habitat, profile);
  const count = Math.max(0, population.count);
  if (count === 0) {
    return {
      population: { ...population, count: 0 },
      births: 0,
      deaths: 0,
      quality,
      carryingCapacity: capacity,
    };
  }
  const crowding = capacity > 0 ? count / capacity : 2;
  const logistic = profile.growthRate * quality * Math.max(0, 1 - crowding);
  const jitter = 0.85 + rng() * 0.3;
  const births = count * logistic * jitter;
  const mortality =
    profile.mortalityRate *
    (1 + Math.max(0, crowding - 1) * 1.6 + (1 - quality) * 0.9);
  const deaths = Math.min(count + births, count * clamp(mortality, 0, 0.9));
  return {
    population: { ...population, count: Math.max(0, count + births - deaths) },
    births,
    deaths,
    quality,
    carryingCapacity: capacity,
  };
}

export interface MigrationMove {
  speciesId: string;
  fromAreaId: AreaId;
  toAreaId: AreaId;
  count: number;
}

export interface MigrationResult {
  populations: PopulationState[];
  moves: MigrationMove[];
}

/**
 * Wanderung einer Art zwischen Flächen: Aus jeder Fläche wandert ein
 * Anteil ab, wenn sie überfüllt ist oder ein Nachbar deutlich bessere
 * Qualität bietet. Ziel ist der beste Nachbar; die Gesamtzahl bleibt
 * erhalten. Flächen ohne Populationseintrag werden bei Zuzug angelegt.
 */
export function planMigration(
  populations: readonly PopulationState[],
  habitats: readonly HabitatState[],
  profile: SpeciesPopulationProfile,
  rng: RandomSource,
): MigrationResult {
  const habitatByArea = new Map(habitats.map((h) => [h.areaId, h]));
  const next = new Map<string, PopulationState>();
  for (const population of populations) {
    if (population.speciesId !== profile.id) continue;
    next.set(population.areaId, { ...population, count: Math.max(0, population.count) });
  }
  const moves: MigrationMove[] = [];

  // Entscheidungen auf dem Ausgangszustand, damit Reihenfolge egal ist.
  const departures: MigrationMove[] = [];
  for (const population of next.values()) {
    if (population.count < 1) continue;
    const habitat = habitatByArea.get(population.areaId);
    if (!habitat) continue;
    const quality = habitatQuality(habitat, profile);
    const capacity = effectiveCarryingCapacity(habitat, profile);
    const crowding = capacity > 0 ? population.count / capacity : 2;

    let bestNeighbor: { areaId: AreaId; quality: number } | null = null;
    for (const neighborId of AREA_ADJACENCY[population.areaId]) {
      const neighborHabitat = habitatByArea.get(neighborId);
      if (!neighborHabitat) continue;
      const neighborQuality = habitatQuality(neighborHabitat, profile);
      if (!bestNeighbor || neighborQuality > bestNeighbor.quality) {
        bestNeighbor = { areaId: neighborId, quality: neighborQuality };
      }
    }
    if (!bestNeighbor) continue;

    const qualityGap = bestNeighbor.quality - quality;
    const pressure = clamp01(
      Math.max(0, crowding - 0.85) * 0.9 + Math.max(0, qualityGap - 0.12) * 1.4,
    );
    if (pressure <= 0) continue;
    const fraction = clamp(pressure * profile.mobility * (0.7 + rng() * 0.6), 0, 0.6);
    const count = Math.min(population.count, population.count * fraction);
    if (count < 0.25) continue;
    departures.push({
      speciesId: profile.id,
      fromAreaId: population.areaId,
      toAreaId: bestNeighbor.areaId,
      count,
    });
  }

  for (const move of departures) {
    const from = next.get(move.fromAreaId);
    if (!from) continue;
    const actual = Math.min(move.count, from.count);
    if (actual <= 0) continue;
    from.count -= actual;
    const to = next.get(move.toAreaId) ?? {
      speciesId: profile.id,
      areaId: move.toAreaId,
      count: 0,
    };
    to.count += actual;
    next.set(move.toAreaId, to);
    moves.push({ ...move, count: actual });
  }

  // Fremde Arten unverändert durchreichen.
  const others = populations
    .filter((population) => population.speciesId !== profile.id)
    .map((population) => ({ ...population }));
  return { populations: [...others, ...next.values()], moves };
}
