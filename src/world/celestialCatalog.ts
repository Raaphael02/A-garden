import type { AreaId } from '../storage/saveSchema';

export interface CelestialConstellation {
  id: string;
  name: string;
  latinName: string;
  seasonHint: string;
  brightestStar: string;
  story: string;
  /** Approximate sky direction hint shown in the observatory view */
  azimuthLabel: string;
  /** Echte Himmelskoordinate fürs Teleskop-Okular (0=Nord, 90=Ost). */
  azimuthDeg: number;
  altitudeDeg: number;
}

export const GARDEN_CONSTELLATIONS: CelestialConstellation[] = [
  {
    id: 'silberfarn',
    name: 'Der Silberfarn',
    latinName: 'Filix Argentea',
    seasonHint: 'Hoch über der Lichtung',
    brightestStar: 'Viridis (Blauweißer Riese)',
    story:
      'Sieben feine Lichtpunkte biegen sich wie ein junges Farnblatt nach Westen und weisen Nachtfaltern den Weg zurück zu den Blüten.',
    azimuthLabel: 'Nordwest · 58° Höhe',
    azimuthDeg: 315,
    altitudeDeg: 58,
  },
  {
    id: 'gartenlaterne',
    name: 'Die Himmelslaterne',
    latinName: 'Lucerna Horti',
    seasonHint: 'Nahe der Milchstraße',
    brightestStar: 'Ignis (Bernstein-Stern)',
    story:
      'Ein warm goldener Stern bildet die Flamme in einem Viereck aus blassblauen Ecksternen – alte Gärtner sagten, sie bewache späte Keimlinge.',
    azimuthLabel: 'Nordost · 44° Höhe',
    azimuthDeg: 45,
    altitudeDeg: 44,
  },
  {
    id: 'mondboot',
    name: 'Das Mondboot',
    latinName: 'Navis Lunae',
    seasonHint: 'Entlang des Silberbands',
    brightestStar: 'Prora (Weißer Hauptstern)',
    story:
      'Eine geschwungene Kette aus fünf Sternen gleicht einem hölzernen Ruderboot, das lautlos durch das Sternenband der Milchstraße treibt.',
    azimuthLabel: 'Südost · 36° Höhe',
    azimuthDeg: 135,
    altitudeDeg: 36,
  },
  {
    id: 'taukrone',
    name: 'Die Taukrone',
    latinName: 'Corona Roris',
    seasonHint: 'Im Zenitbogen',
    brightestStar: 'Gemma Roris',
    story:
      'Ein zarter Halbkreis über der Sternenterrasse, der nur in klaren Nächten vollständig funkelt und Morgentau ankündigt.',
    azimuthLabel: 'Zenit · 76° Höhe',
    azimuthDeg: 20,
    altitudeDeg: 76,
  },
  {
    id: 'bachschwan',
    name: 'Der Bachschwan',
    latinName: 'Cygnus Rivi',
    seasonHint: 'Spiegelt sich im Teich',
    brightestStar: 'Alba Plumae',
    story:
      'Ausgebreitete Sternenschwingen spannen sich mitten durch den Staubgraben der Milchstraße, genau über dem Wasser.',
    azimuthLabel: 'Nord · 62° Höhe',
    azimuthDeg: 0,
    altitudeDeg: 62,
  },
];

export interface CelestialSkySnapshot {
  moonPhase: number;
  moonPhaseName: string;
  moonIlluminationPct: number;
  auroraStrength: number;
  auroraActive: boolean;
  meteorShowerActive: boolean;
  siderealDegrees: number;
}

const MOON_PHASE_NAMES: Array<{ max: number; label: string }> = [
  { max: 0.06, label: 'Neumond' },
  { max: 0.22, label: 'Zunehmende Sichel' },
  { max: 0.31, label: 'Erstes Viertel' },
  { max: 0.46, label: 'Zunehmender Dreiviertelmond' },
  { max: 0.56, label: 'Vollmond' },
  { max: 0.72, label: 'Abnehmender Dreiviertelmond' },
  { max: 0.81, label: 'Letztes Viertel' },
  { max: 0.95, label: 'Abnehmende Sichel' },
  { max: 1.01, label: 'Neumond' },
];

/** Polarlicht-Affinität je Welt (auch fürs Teleskop/kosmische Ereignisse). */
export function getAreaBaseAuroraAffinity(areaId: AreaId): number {
  switch (areaId) {
    case 'star-garden':
      return 0.92;
    case 'secret-grove':
      return 0.65;
    case 'whispering-brook':
      return 0.42;
    case 'memory-forest':
      return 0.34;
    case 'evening-field':
      return 0.24;
    case 'sunlit-glade':
      return 0.18;
    default:
      return 0.14;
  }
}

export function getCelestialSkySnapshot(
  elapsedSec: number,
  areaId: AreaId,
  starIntensity: number,
  moonPhaseOffset = 0,
): CelestialSkySnapshot {
  // Natural slow phase progression starting at a sculptural waxing gibbous (~0.39)
  const rawPhase = (0.39 + elapsedSec * 0.0022 + moonPhaseOffset) % 1;
  const moonPhase = rawPhase < 0 ? rawPhase + 1 : rawPhase;
  const illumination = 0.5 * (1 - Math.cos(moonPhase * Math.PI * 2));
  const phaseEntry =
    MOON_PHASE_NAMES.find((entry) => moonPhase <= entry.max) ?? MOON_PHASE_NAMES[0];

  // Subtle aurora wave breathing slowly over ~90s
  const auroraWave = 0.55 + 0.45 * Math.sin(elapsedSec * 0.068 + 0.8);
  const auroraStrength =
    getAreaBaseAuroraAffinity(areaId) *
    auroraWave *
    Math.max(0, Math.min(1, (starIntensity - 0.25) / 0.65));

  // Periodic meteor shower window every 95 seconds (15s active shower burst)
  const showerPhase = ((elapsedSec + 18) % 95) / 95;
  const meteorShowerActive = starIntensity > 0.35 && showerPhase < 0.16;

  return {
    moonPhase,
    moonPhaseName: phaseEntry.label,
    moonIlluminationPct: Math.round(illumination * 100),
    auroraStrength,
    auroraActive: auroraStrength > 0.26,
    meteorShowerActive,
    siderealDegrees: Math.round(((elapsedSec * 0.28) % 360) * 10) / 10,
  };
}
