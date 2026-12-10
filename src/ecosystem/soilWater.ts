import type { AreaId } from '../storage/saveSchema';
import { clamp, clamp01, gaussian } from './ecosystemMath';

/**
 * Wasserhaushalt / Boden (reine Logik).
 *
 * Ein Bodenzustand pro Zelle/Pflanze: Sättigung 0..1 plus Oberflächen-
 * wasser (mm). Regen versickert bodenabhängig (Infiltration), Überschuss
 * läuft ab (Runoff), über der Feldkapazität drainiert Wasser ins
 * Grundwasser, Verdunstung und Pflanzenaufnahme trocknen. Alle Flüsse
 * werden bilanziert zurückgegeben, damit Verbraucher (Wachstum, Pfützen,
 * Wasserstand) dieselben Zahlen nutzen können.
 */

export type SoilType = 'sand' | 'loam' | 'clay' | 'peat' | 'mossy';

export interface SoilProperties {
  /** Sättigung, ab der Drainage einsetzt, 0..1. */
  fieldCapacity: number;
  /** Sättigung, unter der Pflanzen kaum noch Wasser aufnehmen, 0..1. */
  wiltingPoint: number;
  /** Maximale Versickerung in mm/min. */
  infiltrationMmPerMin: number;
  /** Drainage-Rate oberhalb der Feldkapazität, Anteil/min. */
  drainageRatePerMin: number;
  /** Verdunstungs-Multiplikator (loam = 1, bisheriges Verhalten). */
  evaporationFactor: number;
  /** Wasserspeicher der Bodensäule in mm bei Sättigung 1. */
  storageMm: number;
}

export const SOIL_PROPERTIES: Record<SoilType, SoilProperties> = {
  sand: {
    fieldCapacity: 0.45,
    wiltingPoint: 0.12,
    infiltrationMmPerMin: 2.4,
    drainageRatePerMin: 0.08,
    evaporationFactor: 1.25,
    storageMm: 60,
  },
  loam: {
    fieldCapacity: 0.68,
    wiltingPoint: 0.2,
    infiltrationMmPerMin: 1.2,
    drainageRatePerMin: 0.035,
    evaporationFactor: 1,
    storageMm: 90,
  },
  clay: {
    fieldCapacity: 0.8,
    wiltingPoint: 0.32,
    infiltrationMmPerMin: 0.45,
    drainageRatePerMin: 0.012,
    evaporationFactor: 0.8,
    storageMm: 110,
  },
  peat: {
    fieldCapacity: 0.88,
    wiltingPoint: 0.25,
    infiltrationMmPerMin: 0.9,
    drainageRatePerMin: 0.02,
    evaporationFactor: 0.7,
    storageMm: 130,
  },
  mossy: {
    fieldCapacity: 0.78,
    wiltingPoint: 0.22,
    infiltrationMmPerMin: 1.0,
    drainageRatePerMin: 0.025,
    evaporationFactor: 0.75,
    storageMm: 100,
  },
};

/** Bodentyp je Gartenfläche (erste Wiese = loam = bisheriges Verhalten). */
export const AREA_SOIL_TYPE: Record<AreaId, SoilType> = {
  'first-meadow': 'loam',
  'memory-forest': 'mossy',
  'evening-field': 'loam',
  'star-garden': 'clay',
  greenhouse: 'peat',
  treehouse: 'loam',
  'secret-grove': 'mossy',
  'sunlit-glade': 'sand',
  'whispering-brook': 'clay',
};

export function soilTypeForArea(areaId: AreaId): SoilType {
  return AREA_SOIL_TYPE[areaId] ?? 'loam';
}

export interface SoilState {
  soilType: SoilType;
  /** Sättigung 0..1. */
  moisture: number;
  /** Stehendes Oberflächenwasser in mm (>= 0). */
  surfaceWaterMm: number;
}

export interface SoilStepInput {
  dtSec: number;
  /** Niederschlag in mm/min (Regen/Gießwasser), Standard 0. */
  precipitationMmPerMin?: number;
  /** Lufttemperatur in °C, Standard 18. */
  temperatureC?: number;
  /** Licht 0..1, Standard 0.6. */
  light?: number;
  /** Windstärke ~0..1.6, Standard 0.2. */
  windStrength?: number;
  /** Pflanzenaufnahme in mm/min, Standard 0. */
  plantUptakeMmPerMin?: number;
}

export interface SoilFluxes {
  infiltratedMm: number;
  runoffMm: number;
  drainageMm: number;
  evaporationMm: number;
  uptakeMm: number;
}

export interface SoilStepResult {
  state: SoilState;
  fluxes: SoilFluxes;
  /** Pflanzenverfügbares Wasser 0..1 (zwischen Welke- und Feldkapazität). */
  availableWater: number;
}

export function availableWaterFactor(state: SoilState): number {
  const props = SOIL_PROPERTIES[state.soilType];
  const span = Math.max(0.05, props.fieldCapacity - props.wiltingPoint);
  return clamp01((clamp01(state.moisture) - props.wiltingPoint) / span);
}

/**
 * Ein Bilanz-Schritt. Reihenfolge: Niederschlag auf die Oberfläche,
 * Versickerung bis zur Sättigung, Runoff des nicht versickerten Rests
 * oberhalb einer kleinen Pfützen-Kapazität, Drainage, Verdunstung,
 * Aufnahme. Kein Fluss erzeugt oder vernichtet Wasser unbemerkt:
 * Niederschlag = Infiltration + Runoff + ΔOberfläche (bis auf die
 * Pfützen-Kapazität, die als Oberfläche stehen bleibt).
 */
export function stepSoilWater(
  state: SoilState,
  input: SoilStepInput,
): SoilStepResult {
  const props = SOIL_PROPERTIES[state.soilType];
  const dtMin = Math.max(0, (Number.isFinite(input.dtSec) ? input.dtSec : 0) / 60);
  const fluxes: SoilFluxes = {
    infiltratedMm: 0,
    runoffMm: 0,
    drainageMm: 0,
    evaporationMm: 0,
    uptakeMm: 0,
  };
  let moisture = clamp01(state.moisture);
  let surface = Math.max(0, state.surfaceWaterMm || 0);
  if (dtMin <= 0) {
    return {
      state: { soilType: state.soilType, moisture, surfaceWaterMm: surface },
      fluxes,
      availableWater: availableWaterFactor({ ...state, moisture }),
    };
  }

  surface += Math.max(0, input.precipitationMmPerMin ?? 0) * dtMin;

  const headroomMm = (1 - moisture) * props.storageMm;
  fluxes.infiltratedMm = Math.min(
    surface,
    props.infiltrationMmPerMin * dtMin,
    headroomMm,
  );
  surface -= fluxes.infiltratedMm;
  moisture = clamp01(moisture + fluxes.infiltratedMm / props.storageMm);

  // Kleine Senken halten bis 1.5 mm als Pfütze, der Rest läuft ab.
  const puddleCapacityMm = 1.5;
  if (surface > puddleCapacityMm) {
    fluxes.runoffMm = surface - puddleCapacityMm;
    surface = puddleCapacityMm;
  }

  if (moisture > props.fieldCapacity) {
    const excess = moisture - props.fieldCapacity;
    const drained = excess * (1 - Math.exp(-props.drainageRatePerMin * dtMin));
    moisture -= drained;
    fluxes.drainageMm = drained * props.storageMm;
  }

  const temperature = input.temperatureC ?? 18;
  const light = clamp01(input.light ?? 0.6);
  const wind = clamp(input.windStrength ?? 0.2, 0, 2);
  // Referenz-Verdunstung ~0.05 mm/min bei 18 °C, mittlerem Licht.
  const evapRateMmPerMin =
    0.05 *
    props.evaporationFactor *
    clamp(0.35 + temperature / 28, 0.1, 1.8) *
    (0.3 + 0.7 * light) *
    (0.75 + 0.45 * wind);
  // Erst die Pfütze, dann der Boden (nur oberhalb des Welkepunkts).
  const surfaceEvap = Math.min(surface, evapRateMmPerMin * dtMin);
  surface -= surfaceEvap;
  const soilEvapCapacityMm =
    Math.max(0, moisture - props.wiltingPoint * 0.5) * props.storageMm;
  const soilEvap = Math.min(
    soilEvapCapacityMm,
    Math.max(0, evapRateMmPerMin * dtMin - surfaceEvap),
  );
  moisture = clamp01(moisture - soilEvap / props.storageMm);
  fluxes.evaporationMm = surfaceEvap + soilEvap;

  const uptakeCapacityMm =
    Math.max(0, moisture - props.wiltingPoint) * props.storageMm;
  fluxes.uptakeMm = Math.min(
    uptakeCapacityMm,
    Math.max(0, input.plantUptakeMmPerMin ?? 0) * dtMin,
  );
  moisture = clamp01(moisture - fluxes.uptakeMm / props.storageMm);

  const nextState: SoilState = {
    soilType: state.soilType,
    moisture,
    surfaceWaterMm: surface,
  };
  return { state: nextState, fluxes, availableWater: availableWaterFactor(nextState) };
}

/**
 * Wachstumsfaktor aus Bodenfeuchte relativ zum art-eigenen Idealbereich:
 * 1 im Ideal, sanft abfallend bei Trockenheit und Staunässe (nie 0,
 * der Garten bestraft nicht hart).
 */
export function soilGrowthFactor(
  moisture: number,
  idealMin: number,
  idealMax: number,
): number {
  const m = clamp01(moisture);
  if (m >= idealMin && m <= idealMax) return 1;
  const center = (idealMin + idealMax) / 2;
  const width = Math.max(0.18, (idealMax - idealMin) / 2 + 0.12);
  return clamp(0.45 + 0.55 * gaussian(m, center, width), 0.45, 1);
}

/** Relative Regen-Aufnahme eines Bodens (loam = 1) für die Wachstums-Engine. */
export function soilRainGainFactor(soilType: SoilType): number {
  const props = SOIL_PROPERTIES[soilType];
  return clamp(props.infiltrationMmPerMin / SOIL_PROPERTIES.loam.infiltrationMmPerMin, 0.4, 1.6);
}

/** Relative Trocknung eines Bodens (loam = 1) für die Wachstums-Engine. */
export function soilDryingFactor(soilType: SoilType): number {
  return SOIL_PROPERTIES[soilType].evaporationFactor;
}
