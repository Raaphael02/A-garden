import type { AreaId } from '../storage/saveSchema';

/**
 * Licht-Identität je Welt (Paket E: Weltidentität).
 *
 * Vorher teilten sich acht der neun Areas exakt denselben Himmel,
 * dieselben Lichtintensitäten und dieselben Nebeldistanzen – nur der
 * Sternengarten hatte eine eigene Atmosphäre. Ein dunkler
 * Erinnerungswald, ein offenes Abendfeld und das geschlossene
 * Gewächshaus waren lichtseitig dieselbe Umgebung in anderer Deko.
 *
 * Dieses Profil legt pro Welt eine dezente, aber erkennbare
 * Lichtsignatur über die Tageszeit-/Wetter-Presets aus
 * `atmosphereCatalog`: Farb-Tints (Horizont/Hemisphären-Boden/Rim/
 * Sonne), Intensitäts-Skalen, Nebeldichte und einen Mindest-Glow für
 * Laternen in beschatteten Welten. Die erste Wiese bleibt die neutrale
 * Referenz (alle Skalen 1, keine Tints), der Sternengarten behält
 * seine bestehende Sonderbehandlung in `resolveAtmosphereFrame` und
 * ist hier ebenfalls neutral, damit sich dort nichts doppelt addiert.
 *
 * Alle Skalen bleiben ≤ ~1,06 und die Tints sind Lerps mit kleinem
 * Gewicht: Das Weißflächen-/Bloom-Budget aus `lightingCalibration`
 * (Sonne ≤ 1,7, Hemi ≤ 0,9, Env ≤ 0,5 im Preset) wird durch die
 * Skalen nicht gesprengt – beschattete Welten werden dunkler, offene
 * Welten nur minimal heller im Fülllicht, nie in der Sonne.
 */
export interface AreaLightIdentity {
  /** Beschreibung für Audit/Doku. */
  identity: string;
  sunScale: number;
  hemiScale: number;
  rimScale: number;
  envScale: number;
  /** Tint-Farben (Hex) mit Lerp-Gewicht 0..1; Gewicht 0 = kein Tint. */
  horizonTint: string;
  horizonTintWeight: number;
  hemiGroundTint: string;
  hemiGroundTintWeight: number;
  rimTint: string;
  rimTintWeight: number;
  sunTint: string;
  sunTintWeight: number;
  /** Nebeldistanz-Skalen (< 1 = dichter/geschlossener, > 1 = offener). */
  fogNearScale: number;
  fogFarScale: number;
  /**
   * Mindest-Laternen-Glow: In beschatteten Welten (Wald, Bachtal,
   * Gewächshaus) leuchten Laternen auch tagsüber dezent, statt erst
   * bei Nacht anzugehen. 0 = kein Boden (offene Wiesen).
   */
  lanternGlowFloor: number;
  /** Mindest-Glühwürmchen-Faktor in feuchten, schattigen Welten. */
  fireflyFloor: number;
}

const NEUTRAL: Omit<AreaLightIdentity, 'identity'> = {
  sunScale: 1,
  hemiScale: 1,
  rimScale: 1,
  envScale: 1,
  horizonTint: '#ffffff',
  horizonTintWeight: 0,
  hemiGroundTint: '#ffffff',
  hemiGroundTintWeight: 0,
  rimTint: '#ffffff',
  rimTintWeight: 0,
  sunTint: '#ffffff',
  sunTintWeight: 0,
  fogNearScale: 1,
  fogFarScale: 1,
  lanternGlowFloor: 0,
  fireflyFloor: 0,
};

export const AREA_LIGHT_IDENTITIES: Record<AreaId, AreaLightIdentity> = {
  'first-meadow': {
    ...NEUTRAL,
    identity: 'Neutrale Referenz: offenes, klares Wiesenlicht',
  },
  'memory-forest': {
    ...NEUTRAL,
    identity: 'Tiefer Waldschatten: gedämpfte Sonne, grüner Boden-Bounce, dichter Nebel',
    sunScale: 0.82,
    hemiScale: 0.92,
    rimScale: 1.05,
    envScale: 0.9,
    horizonTint: '#9db894',
    horizonTintWeight: 0.18,
    hemiGroundTint: '#4c6440',
    hemiGroundTintWeight: 0.35,
    rimTint: '#b9d8c2',
    rimTintWeight: 0.25,
    fogNearScale: 0.78,
    fogFarScale: 0.72,
    lanternGlowFloor: 0.55,
    fireflyFloor: 0.3,
  },
  'evening-field': {
    ...NEUTRAL,
    identity: 'Offenes Abendfeld: warmes, weites Licht, klarer Fernblick',
    sunScale: 0.94,
    hemiScale: 1.0,
    rimScale: 1.08,
    envScale: 1.0,
    horizonTint: '#f2c99b',
    horizonTintWeight: 0.22,
    hemiGroundTint: '#8a7a4e',
    hemiGroundTintWeight: 0.28,
    rimTint: '#ffd9a8',
    rimTintWeight: 0.3,
    sunTint: '#ffdfae',
    sunTintWeight: 0.18,
    fogNearScale: 1.05,
    fogFarScale: 1.08,
    lanternGlowFloor: 0.3,
  },
  treehouse: {
    ...NEUTRAL,
    identity: 'Kronenlicht: Sonne gefiltert, warmer Blatt-Bounce von unten',
    sunScale: 0.9,
    hemiScale: 1.02,
    rimScale: 1.02,
    envScale: 0.96,
    horizonTint: '#cfe0ae',
    horizonTintWeight: 0.14,
    hemiGroundTint: '#7d8a4a',
    hemiGroundTintWeight: 0.32,
    rimTint: '#e6efbc',
    rimTintWeight: 0.22,
    fogNearScale: 0.9,
    fogFarScale: 0.88,
    lanternGlowFloor: 0.4,
  },
  'star-garden': {
    ...NEUTRAL,
    identity: 'Eigene Nacht-Sonderbehandlung in atmosphereCatalog (hier neutral)',
  },
  greenhouse: {
    ...NEUTRAL,
    identity: 'Glasdiffusion: weiche Sonne, helles Fülllicht, geschlossener Raumnebel',
    sunScale: 0.88,
    hemiScale: 1.06,
    rimScale: 0.9,
    envScale: 1.05,
    horizonTint: '#cfe8d8',
    horizonTintWeight: 0.2,
    hemiGroundTint: '#6d7a52',
    hemiGroundTintWeight: 0.25,
    rimTint: '#d8f2e2',
    rimTintWeight: 0.2,
    fogNearScale: 0.62,
    fogFarScale: 0.55,
    lanternGlowFloor: 0.4,
  },
  'secret-grove': {
    ...NEUTRAL,
    identity: 'Quelllichtung: kühles Türkis im Schatten, feuchter Dunst',
    sunScale: 0.85,
    hemiScale: 0.96,
    rimScale: 1.06,
    envScale: 0.94,
    horizonTint: '#a8d8c8',
    horizonTintWeight: 0.18,
    hemiGroundTint: '#44685a',
    hemiGroundTintWeight: 0.32,
    rimTint: '#bdeeda',
    rimTintWeight: 0.28,
    fogNearScale: 0.82,
    fogFarScale: 0.78,
    lanternGlowFloor: 0.6,
    fireflyFloor: 0.4,
  },
  'sunlit-glade': {
    ...NEUTRAL,
    identity: 'Hellste offene Welt: volles Fülllicht, weitester Fernblick',
    sunScale: 1.0,
    hemiScale: 1.04,
    rimScale: 1.0,
    envScale: 1.02,
    horizonTint: '#e8f0c0',
    horizonTintWeight: 0.14,
    hemiGroundTint: '#93a45e',
    hemiGroundTintWeight: 0.22,
    rimTint: '#f4f6d8',
    rimTintWeight: 0.18,
    fogNearScale: 1.12,
    fogFarScale: 1.15,
  },
  'whispering-brook': {
    ...NEUTRAL,
    identity: 'Bachtal: kühle Schatten, Wasser-Rim, feuchter Talnebel',
    sunScale: 0.86,
    hemiScale: 0.95,
    rimScale: 1.08,
    envScale: 0.94,
    horizonTint: '#a9cfc4',
    horizonTintWeight: 0.16,
    hemiGroundTint: '#4a6a58',
    hemiGroundTintWeight: 0.3,
    rimTint: '#bfe6e8',
    rimTintWeight: 0.3,
    fogNearScale: 0.85,
    fogFarScale: 0.8,
    lanternGlowFloor: 0.5,
    fireflyFloor: 0.35,
  },
};

export function getAreaLightIdentity(
  areaId: AreaId | undefined,
): AreaLightIdentity {
  if (!areaId) return AREA_LIGHT_IDENTITIES['first-meadow'];
  return AREA_LIGHT_IDENTITIES[areaId] ?? AREA_LIGHT_IDENTITIES['first-meadow'];
}
