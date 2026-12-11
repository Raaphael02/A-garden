import type { AreaId } from '../storage/saveSchema';
import type {
  EffectiveTimeOfDay,
  EffectiveWeatherMode,
} from './atmosphereCatalog';

/**
 * Parameter des dezenten Farbgradings (ShaderPass nach dem OutputPass,
 * siehe PostProcessingEffects). Alle Werte sind bewusst klein gehalten:
 * Das Grading soll die vorhandene Atmosphäre nur leicht formen, keinen
 * eigenen Look darüberlegen.
 *
 * - `vignetteStrength`: Abdunkelung an den Bildrändern, 0 = aus.
 * - `saturation`: 1 = unverändert.
 * - `warmth`: -1 (kühl) bis +1 (warm); der Shader skaliert das auf
 *   wenige Prozent Kanalverstärkung herunter.
 * - `contrast`: 1 = unverändert.
 * - `contrastPivot`: Drehpunkt der Kontrastkurve im Display-Raum.
 *   Nachts unter 0,5, damit der Kontrast die Schatten nicht
 *   zerdrückt und Materialdetails im Dunkeln lesbar bleiben
 *   (Paket B: Nacht stimmungsvoll statt grauer Matsch).
 *
 * Paket B hat außerdem die Entsättigung durch Wetter und Nacht
 * zurückgenommen: Sie lag zusätzlich auf dem hellgrauen Fog und
 * hat den Schleier verstärkt, statt nur die Stimmung zu kühlen.
 */
export interface ColorGradeParams {
  vignetteStrength: number;
  saturation: number;
  warmth: number;
  contrast: number;
  contrastPivot: number;
}

const TIME_OF_DAY_BASE: Record<EffectiveTimeOfDay, ColorGradeParams> = {
  // Frisches Morgenlicht: leicht warm, offene Ränder.
  morning: {
    vignetteStrength: 0.16,
    saturation: 1.05,
    warmth: 0.35,
    contrast: 1.02,
    contrastPivot: 0.48,
  },
  // Tag bleibt fast neutral – Referenz, an der sich alles misst.
  day: {
    vignetteStrength: 0.12,
    saturation: 1.05,
    warmth: 0.08,
    contrast: 1.02,
    contrastPivot: 0.5,
  },
  // Abendlicht darf am wärmsten und sattesten sein, aber nicht kippen.
  golden: {
    vignetteStrength: 0.2,
    // Sättigung/Kontrast bewusst unter den früheren 1,06/1,02:
    // Das Grading läuft nach dem Tonemapping, höhere Werte drücken
    // helle Flächen (weiße Wände/Federn im Abendlicht) ins Clipping.
    saturation: 1.05,
    warmth: 0.65,
    contrast: 1.02,
    contrastPivot: 0.48,
  },
  // Nacht: kühl, aber fast unentsättigt (vorher 0,94 – zusammen
  // mit dem hellen Fog wurde daraus grauer Matsch), mehr Kontrast
  // bei tiefem Pivot, stärkere Vignette für den Fokus auf
  // Laternen/Glühwürmchen in der Bildmitte.
  night: {
    vignetteStrength: 0.26,
    saturation: 0.98,
    warmth: -0.3,
    contrast: 1.04,
    contrastPivot: 0.34,
  },
};

/**
 * Wetter wirkt als Delta auf die Tageszeit-Basis: Bewölkung und Regen
 * kühlen und entsättigen zunehmend, Nebel nimmt zusätzlich Kontrast.
 */
const WEATHER_DELTA: Record<EffectiveWeatherMode, ColorGradeParams> = {
  clear: { vignetteStrength: 0, saturation: 0, warmth: 0, contrast: 0, contrastPivot: 0 },
  cloudy: {
    vignetteStrength: 0.02,
    saturation: -0.03,
    warmth: -0.12,
    contrast: -0.01,
    contrastPivot: 0,
  },
  foggy: {
    vignetteStrength: 0.05,
    saturation: -0.05,
    warmth: -0.18,
    contrast: -0.015,
    contrastPivot: 0,
  },
  snow: {
    vignetteStrength: 0.04,
    saturation: -0.04,
    warmth: -0.22,
    contrast: -0.02,
    contrastPivot: 0,
  },
  'light-rain': {
    vignetteStrength: 0.03,
    saturation: -0.04,
    warmth: -0.15,
    contrast: -0.01,
    contrastPivot: 0,
  },
  rain: {
    vignetteStrength: 0.04,
    saturation: -0.06,
    warmth: -0.22,
    contrast: 0,
    contrastPivot: 0,
  },
  'heavy-rain': {
    vignetteStrength: 0.06,
    saturation: -0.08,
    warmth: -0.28,
    contrast: 0.01,
    contrastPivot: 0,
  },
  thunderstorm: {
    vignetteStrength: 0.09,
    saturation: -0.09,
    warmth: -0.35,
    contrast: 0.03,
    contrastPivot: 0,
  },
};

/**
 * Welt-Delta (Paket E): Jede Welt bekommt eine kleine, eigene
 * Grading-Signatur zusätzlich zu Tageszeit/Wetter – der Wald kühler
 * und vignettierter, das Abendfeld wärmer, das Gewächshaus feucht-
 * gesättigt, der Sternengarten kühl mit Fokus-Vignette. Erste Wiese
 * bleibt die neutrale Referenz. Alle Deltas sind klein genug, dass
 * die Klemmen unten Weißflächen weiterhin schützen.
 */
const AREA_DELTA: Record<AreaId, ColorGradeParams> = {
  'first-meadow': { vignetteStrength: 0, saturation: 0, warmth: 0, contrast: 0, contrastPivot: 0 },
  'memory-forest': { vignetteStrength: 0.05, saturation: 0.01, warmth: -0.12, contrast: 0.01, contrastPivot: 0 },
  'evening-field': { vignetteStrength: 0.01, saturation: 0.02, warmth: 0.18, contrast: 0, contrastPivot: 0 },
  treehouse: { vignetteStrength: 0.03, saturation: 0.02, warmth: 0.08, contrast: 0, contrastPivot: 0 },
  'star-garden': { vignetteStrength: 0.06, saturation: 0.01, warmth: -0.2, contrast: 0.01, contrastPivot: 0 },
  greenhouse: { vignetteStrength: 0.04, saturation: 0.03, warmth: 0.06, contrast: -0.01, contrastPivot: 0 },
  'secret-grove': { vignetteStrength: 0.04, saturation: 0.02, warmth: -0.08, contrast: 0, contrastPivot: 0 },
  'sunlit-glade': { vignetteStrength: -0.02, saturation: 0.02, warmth: 0.1, contrast: 0, contrastPivot: 0 },
  'whispering-brook': { vignetteStrength: 0.04, saturation: 0.01, warmth: -0.14, contrast: 0.01, contrastPivot: 0 },
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Reine Parameterfunktion: effektive Tageszeit + effektives Wetter
 * (also nach Auflösung von `'auto'` und Foto-Overrides, siehe
 * `getEffectiveAtmosphereModes`) → Grading-Parameter. Das Ergebnis ist
 * immer in den dezenten Grenzen geklemmt, egal welche Kombination
 * hereinkommt.
 */
export function getColorGradeParams(
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
  areaId?: AreaId,
): ColorGradeParams {
  return getColorGradeParamsInto(
    timeOfDay,
    weather,
    {
      vignetteStrength: 0,
      saturation: 1,
      warmth: 0,
      contrast: 1,
      contrastPivot: 0.5,
    },
    areaId,
  );
}

/** Wie {@link getColorGradeParams}, schreibt aber in `out` (Frame-Pfad). */
export function getColorGradeParamsInto(
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
  out: ColorGradeParams,
  areaId?: AreaId,
): ColorGradeParams {
  const base = TIME_OF_DAY_BASE[timeOfDay];
  const delta = WEATHER_DELTA[weather];
  const area = areaId ? AREA_DELTA[areaId] : undefined;
  out.vignetteStrength = clamp(
    base.vignetteStrength + delta.vignetteStrength + (area?.vignetteStrength ?? 0),
    0,
    0.35,
  );
  out.saturation = clamp(
    base.saturation + delta.saturation + (area?.saturation ?? 0),
    0.8,
    1.06,
  );
  out.warmth = clamp(base.warmth + delta.warmth + (area?.warmth ?? 0), -1, 1);
  out.contrast = clamp(
    base.contrast + delta.contrast + (area?.contrast ?? 0),
    0.95,
    1.05,
  );
  out.contrastPivot = clamp(
    base.contrastPivot + delta.contrastPivot + (area?.contrastPivot ?? 0),
    0.3,
    0.55,
  );
  return out;
}

/**
 * Lineare Interpolation zwischen zwei Parametersätzen (`t` wird auf
 * [0, 1] geklemmt). PostProcessingEffects nutzt das mit einem
 * exponentiellen Dämpfungsfaktor, damit Tageszeit-/Wetterwechsel im
 * Auto-Zyklus weich überblenden statt zu springen.
 */
export function lerpColorGradeParams(
  from: ColorGradeParams,
  to: ColorGradeParams,
  t: number,
): ColorGradeParams {
  return lerpColorGradeParamsInto(from, to, t, {
    vignetteStrength: 0,
    saturation: 1,
    warmth: 0,
    contrast: 1,
    contrastPivot: 0.5,
  });
}

/**
 * Wie {@link lerpColorGradeParams}, schreibt aber in `out` statt zu
 * allokieren (Frame-Pfad in PostProcessingEffects). `out` darf mit
 * `from` identisch sein.
 */
export function lerpColorGradeParamsInto(
  from: ColorGradeParams,
  to: ColorGradeParams,
  t: number,
  out: ColorGradeParams,
): ColorGradeParams {
  const k = clamp(t, 0, 1);
  out.vignetteStrength =
    from.vignetteStrength + (to.vignetteStrength - from.vignetteStrength) * k;
  out.saturation = from.saturation + (to.saturation - from.saturation) * k;
  out.warmth = from.warmth + (to.warmth - from.warmth) * k;
  out.contrast = from.contrast + (to.contrast - from.contrast) * k;
  out.contrastPivot =
    from.contrastPivot + (to.contrastPivot - from.contrastPivot) * k;
  return out;
}
