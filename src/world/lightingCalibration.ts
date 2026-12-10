/**
 * Zentrale Licht-Kalibrierung (Paket D: Beleuchtung / weiße Oberflächen).
 *
 * Ziel: Helle Federn, Steine, Spinnweben und weiße Gebäudeflächen
 * bleiben im Sonnenlicht erkennbar strukturiert, statt grell
 * aufzuleuchten oder ihre Textur in ausgebranntem Weiß zu verlieren.
 * Gleichzeitig darf Bloom nur echte Leuchtquellen (Laternen, Kristalle,
 * Sonnenscheibe, Sterne) zum Glühen bringen – keine sonnenbeschienenen
 * Weißflächen und keine Wolken.
 *
 * Rechenbasis (three.js, physische Licht-Einheiten, ACES-Filmic):
 * Die diffuse Ausgangs-Radianz einer Fläche ist näherungsweise
 * `Albedo / π × (Sonne·NdotL + Hemisphäre + Rim·NdotL + Env-IBL)`.
 * Für eine horizontale, fast weiße Fläche (Albedo 0,9) am Tag ergibt
 * das mit den Presets aus `atmosphereCatalog`:
 *
 *   Sonne  1,62 × 0,87 (NdotL, Sonnenstand Tag)  ≈ 1,41
 *   Hemi   0,84 × ~0,9 (Himmelsfarbe)            ≈ 0,76
 *   Rim    0,30 × 0,40 (Gegenlicht, flach)       ≈ 0,12
 *   Env    0,46 × ~0,7 (RoomEnvironment-Mittel)  ≈ 0,32
 *   Summe Irradianz ≈ 2,61 → Radianz ≈ 0,9/π × 2,61 ≈ 0,75
 *
 * Mit Exposure 0,95 liegt das am ACES-Eingang bei ≈ 0,71 – deutlich
 * unter dem Schulterbereich, Texturzeichnung bleibt erhalten.
 * Vorher (Sonne 1,78 / Hemi 0,92 / Rim 0,42 / Env 0,58, Exposure
 * 1,05) lag dieselbe Fläche bei ≈ 0,90 am ACES-Eingang und – wichtiger
 * – ihre lineare HDR-Radianz (≈ 0,86, mit Nutzer-Helligkeit bis
 * ×1,28 also > 1,0) über der alten Bloom-Schwelle 0,98: Weißflächen
 * konnten glühen. Die neue Schwelle 1,15 liegt über jeder plausiblen
 * diffusen Weiß-Radianz (auch bei maximaler Nutzer-Helligkeit ×1,22
 * ≈ 0,92) und unter den Emissive-Werten der Laternen (1,65–1,75 ×
 * Glow-Faktor; ab Abendlicht ≥ ~1,5) und Kristalle (1,05–1,25,
 * bewusst nur knapp darüber bzw. darunter = dezentes Glimmen).
 *
 * Bewusst NICHT verändert: Android-Performance-Pfade (adaptive DPR,
 * Composer-Skalierung, Samples) und die Nacht-/Mondwerte, die für die
 * Lesbarkeit bereits ausgewogen waren.
 */

/** ACES-Exposure des Renderers (GardenCanvas). Vorher 1,05. */
export const TONE_MAPPING_EXPOSURE = 0.95;

/** Sinnvoller Exposure-Korridor; Tests halten den Wert darin. */
export const EXPOSURE_BOUNDS = { min: 0.85, max: 1.0 } as const;

export interface BloomCalibration {
  strength: number;
  radius: number;
  /** Lineare HDR-Schwelle vor dem Tonemapping (UnrealBloomPass). */
  threshold: number;
}

/**
 * Normale Areas: Schwelle 1,15 (vorher 0,98), Stärke 0,26 (vorher
 * 0,32), Radius 0,45 (vorher 0,52). Nur Emissive-Quellen oberhalb
 * diffuser Weiß-Radianz blühen; der kleinere Radius verhindert, dass
 * Laternen-Glow als Hof über benachbarte helle Flächen läuft.
 */
export const BLOOM_DEFAULT: BloomCalibration = {
  strength: 0.26,
  radius: 0.45,
  threshold: 1.15,
};

/**
 * Sternengarten: dauerhaft Nachtstimmung, Sonne ist dort auf 0,74
 * gedämpft (atmosphereCatalog), diffuse Weiß-Radianz bleibt weit
 * unter 0,6. Schwelle 1,05 (vorher 0,90) lässt Stern-/Kristall-Glow
 * zu, ohne Mondspiegel-Wasser (Emissive 0,24) oder helle Steine
 * glühen zu lassen.
 */
export const BLOOM_STAR_GARDEN: BloomCalibration = {
  strength: 0.36,
  radius: 0.55,
  threshold: 1.05,
};

/** Korridore, in denen Bloom-Werte bleiben müssen (Tests). */
export const BLOOM_BOUNDS = {
  strength: { min: 0.1, max: 0.45 },
  radius: { min: 0.3, max: 0.65 },
  // Untergrenze: über diffuser Weiß-Radianz inkl. Nutzer-Helligkeit.
  threshold: { min: 1.0, max: 1.35 },
} as const;

/**
 * Obergrenzen der Preset-Lichtintensitäten je Tageszeit (klare
 * Witterung, ohne Blitz). Wetter skaliert nur nach unten; der
 * Sternengarten-Blend und der Blitz sind gesondert begrenzt
 * (siehe atmosphereCatalog). Die Grenzen sichern das oben
 * vorgerechnete Weißflächen-Budget gegen spätere „nur etwas heller"-
 * Änderungen an einzelnen Presets.
 */
export const LIGHT_INTENSITY_BOUNDS = {
  sun: { min: 0.3, max: 1.7 },
  hemi: { min: 0.4, max: 0.9 },
  rim: { min: 0.15, max: 0.45 },
  env: { min: 0.15, max: 0.5 },
} as const;

/**
 * Nutzer-Helligkeit („outdoorBrightness", 0,2–2,0) wird komprimiert
 * auf Lichtskalen abgebildet: Bei 1,0 exakt neutral, bei 2,0 nur
 * ×1,22 statt vorher ×1,28 (Env ×1,16 statt ×1,20), damit auch die
 * maximale Einstellung Weißflächen nicht über die Bloom-Schwelle
 * oder in die ACES-Schulter drückt. Die Einstellung bleibt wirksam,
 * nur die Extreme sind gezähmt.
 */
export function outdoorBrightnessLightScale(rawBrightness: number): number {
  const raw = Number.isFinite(rawBrightness) ? rawBrightness : 1;
  return Math.min(1.22, Math.max(0.82, 0.78 + raw * 0.22));
}

export function outdoorBrightnessEnvScale(rawBrightness: number): number {
  const raw = Number.isFinite(rawBrightness) ? rawBrightness : 1;
  return Math.min(1.16, Math.max(0.86, 0.84 + raw * 0.16));
}

/**
 * Näherung der diffusen HDR-Radianz einer fast weißen horizontalen
 * Fläche (Albedo 0,9) für Tests/Doku – keine Render-Simulation.
 * `envMeanRadiance` ist der angenommene Mittelwert der
 * RoomEnvironment-IBL; `hemiSkyLuminance` die Luminanz der
 * Himmelsfarbe. Bewusst konservativ (eher zu hell) angesetzt.
 */
export function estimateWhiteDiffuseRadiance(input: {
  sunIntensity: number;
  sunNdotL: number;
  hemiIntensity: number;
  hemiSkyLuminance?: number;
  rimIntensity: number;
  rimNdotL?: number;
  envIntensity: number;
  envMeanRadiance?: number;
  albedo?: number;
  lightScale?: number;
}): number {
  const irradiance =
    input.sunIntensity * input.sunNdotL +
    input.hemiIntensity * (input.hemiSkyLuminance ?? 0.9) +
    input.rimIntensity * (input.rimNdotL ?? 0.4) +
    input.envIntensity * (input.envMeanRadiance ?? 0.7);
  return ((input.albedo ?? 0.9) / Math.PI) * irradiance * (input.lightScale ?? 1);
}

/**
 * Laternen-/Lichterketten-Budget (Paket D).
 *
 * Problem vorher: Emissive und Point-Light-Intensität wuchsen linear
 * mit dem Glow-Faktor (Nacht 1,35, Sternengarten 1,42) und bei den
 * Lichterketten zusätzlich mit der rohen Nutzer-Helligkeit (bis
 * ×2,0). Ergebnis: Fairy-Bulbs bis Emissive ≈ 6,7 (Bloom-Hof statt
 * Lichtpunkt) und Laternen-Point-Lights bis ≈ 2,4 bei Decay 1,8 –
 * am Boden darunter ein ausgebrannter, künstlicher Lichtfleck.
 *
 * Die Helfer unten deckeln beides auf Werte, die über der Bloom-
 * Schwelle (1,15) warm glühen, aber weder ausbrennen noch einen
 * harten Fleck werfen. Decay 2 (physisch) statt 1,8 lässt das Licht
 * mit der Entfernung glaubwürdig abfallen; die Reichweite bleibt
 * begrenzt, damit sich viele Laternen nicht zu einer Fläche
 * aufsummieren.
 */
export const LANTERN_EMISSIVE_CAP = 2.0;
export const LANTERN_POINT_LIGHT_CAP = 1.15;
export const LANTERN_POINT_LIGHT_DISTANCE = 4.6;
export const LANTERN_POINT_LIGHT_DECAY = 2;

/** Emissive einer Laterne: Basis + Glow-Anteil, gedeckelt. */
export function lanternEmissiveIntensity(
  glowFactor: number,
  flicker = 1,
): number {
  const glow = Number.isFinite(glowFactor) ? Math.max(0, glowFactor) : 0;
  const f = Number.isFinite(flicker) ? flicker : 1;
  return Math.min(LANTERN_EMISSIVE_CAP, (0.72 + glow * 0.95) * f);
}

/** Emissive für Szenen-Laternen mit eigener Basis (z. B. 1,65). */
export function scaledLanternEmissive(
  base: number,
  glowFactor: number,
): number {
  const glow = Number.isFinite(glowFactor) ? Math.max(0, glowFactor) : 0;
  return Math.min(LANTERN_EMISSIVE_CAP, Math.max(0, base) * glow);
}

/** Point-Light-Intensität einer Laterne, gedeckelt (s. o.). */
export function lanternPointLightIntensity(
  glowFactor: number,
  flicker = 1,
): number {
  const glow = Number.isFinite(glowFactor) ? Math.max(0, glowFactor) : 0;
  const f = Number.isFinite(flicker) ? flicker : 1;
  return Math.min(LANTERN_POINT_LIGHT_CAP, (0.22 + glow * 0.68) * f);
}

/**
 * Emissive eines Lichterketten-Bulbs. Die Nutzer-Helligkeit geht
 * komprimiert ein (wie beim Umgebungslicht), nicht roh ×2,0.
 */
export function fairyBulbEmissiveIntensity(input: {
  glowFactor: number;
  rawBrightness: number;
  twinkle?: number;
  enabled: boolean;
}): number {
  if (!input.enabled) return 0.02;
  const glow = Number.isFinite(input.glowFactor)
    ? Math.max(0, input.glowFactor)
    : 0;
  const twinkle = Number.isFinite(input.twinkle ?? 1) ? (input.twinkle ?? 1) : 1;
  const value =
    (0.42 + glow * 1.05) *
    outdoorBrightnessLightScale(input.rawBrightness) *
    twinkle;
  return Math.min(1.9, value);
}

/**
 * Halo-Sprite-Opazität einer Laterne: tagsüber fast unsichtbar,
 * nachts ein weicher Hof – statt konstant 0,45 auch im Sonnenschein.
 */
export function lanternHaloOpacity(glowFactor: number): number {
  const glow = Number.isFinite(glowFactor) ? Math.max(0, glowFactor) : 0;
  return Math.min(0.34, 0.05 + glow * 0.2);
}

/**
 * Schattenkamera-Anker auf das Texel-Raster snappen. Die Kamera
 * folgt der Spielfigur (engerer Frustum = schärfere Schatten);
 * ohne Snapping würden Schattenkanten beim Laufen sichtbar
 * „schwimmen", weil sich das Texel-Raster kontinuierlich verschiebt.
 * Gerundet wird auf ganze Texel-Schritte der Welt-X/Z-Achsen –
 * eine gute Näherung an exaktes Light-Space-Snapping ohne
 * Matrix-Allokationen pro Frame.
 */
export function snapShadowAnchor(
  value: number,
  extent: number,
  shadowMapSize: number,
): number {
  if (!Number.isFinite(value)) return 0;
  const texel = (2 * Math.max(1, extent)) / Math.max(1, shadowMapSize);
  return Math.round(value / texel) * texel;
}
