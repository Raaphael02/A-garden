import { createSeededRandom } from '../../core/random';
import type { GraphicsQualityTier } from '../../core/graphics';

/**
 * Sprühnebel (Gewächshaus-Nebelventil) als reine Logik.
 *
 * Vorher war der Nebel ein einzelnes Halo-Sprite – eine künstliche
 * Wolke ohne Tröpfchenstruktur. Jetzt beschreibt dieses Modul ein
 * feines Tröpfchenfeld: viele sehr kleine, wenige größere Tropfen
 * (stark rechtsschiefe Größenverteilung wie bei echtem Sprühnebel),
 * die aus einer Düsenleiste austreten, kurz aufsteigen/ausbreiten,
 * dann langsam absinken und mit der Luft driften. Die Bewegung selbst
 * rechnet der Vertex-Shader aus diesen Attributen (keine
 * Frame-Allokationen, ein Draw-Call); hier stehen Budget,
 * Verteilung und Alpha-Hüllkurve als testbare Funktionen.
 */

/** Partikelbudget je Qualitätsstufe (Android: medium/low gedeckelt). */
export function sprayMistParticleBudget(tier: GraphicsQualityTier): number {
  switch (tier) {
    case 'high':
      return 900;
    case 'medium':
      return 420;
    default:
      return 180;
  }
}

/** Düsenpositionen (lokal, x) der Messingleiste über dem Ventil. */
export const SPRAY_MIST_NOZZLE_X: readonly number[] = [-0.72, -0.36, 0, 0.36, 0.72];
/** Höhe der Düsenleiste über dem Ventilfuß (lokal). */
export const SPRAY_MIST_NOZZLE_Y = 1.62;

/**
 * Tropfengröße (Welt-Radius in m) aus einer Gleichverteilung u∈[0,1):
 * Potenzverteilung – ~80 % feine Tröpfchen unter 6 mm Radius, nur
 * wenige größere bis ~16 mm. Keine gleich großen Kugeln.
 */
export function sprayMistDropletRadius(u: number): number {
  const t = Math.min(0.999999, Math.max(0, Number.isFinite(u) ? u : 0));
  return 0.0022 + Math.pow(t, 5.2) * 0.014;
}

/**
 * Alpha-Hüllkurve über die Lebensdauer (0..1): weiches Einblenden am
 * Düsenaustritt, Plateau, langes Ausklingen beim Absinken – kein
 * hartes Aufpoppen/Verschwinden einzelner Tropfen.
 */
export function sprayMistAlphaEnvelope(life01: number): number {
  const t = Math.min(1, Math.max(0, Number.isFinite(life01) ? life01 : 0));
  const fadeIn = Math.min(1, t / 0.12);
  const fadeOut = Math.max(0, 1 - Math.max(0, (t - 0.55) / 0.45));
  const alpha = fadeIn * fadeIn * (3 - 2 * fadeIn) * Math.pow(fadeOut, 1.6);
  return alpha < 1e-9 ? 0 : alpha;
}

export interface SprayMistAttributes {
  /** Düsen-Ursprung je Tropfen (x, y, z), lokal zum Ventil. */
  origins: Float32Array;
  /**
   * Je Tropfen: Phase (0..1), Radius (m), Lebensdauer (s),
   * Austrittsgeschwindigkeit (m/s, abwärts gerichtet + Streuung).
   */
  seeds: Float32Array;
  /** Je Tropfen: Streu-Richtung (x, z) als Einheitsvektor-Anteil. */
  spread: Float32Array;
  count: number;
}

/**
 * Deterministische Attribut-Arrays für den Punkte-Shader.
 * Kleine Tropfen leben länger und driften weiter (sie folgen der
 * Luft), größere fallen schneller – genau das trennt Nebel von Rauch.
 */
export function buildSprayMistAttributes(count: number): SprayMistAttributes {
  const n = Math.max(0, Math.floor(count));
  const origins = new Float32Array(n * 3);
  const seeds = new Float32Array(n * 4);
  const spread = new Float32Array(n * 2);
  const rand = createSeededRandom('spray-mist-greenhouse');
  for (let i = 0; i < n; i++) {
    const nozzleX = SPRAY_MIST_NOZZLE_X[i % SPRAY_MIST_NOZZLE_X.length];
    origins[i * 3] = nozzleX + (rand.next() - 0.5) * 0.03;
    origins[i * 3 + 1] = SPRAY_MIST_NOZZLE_Y + (rand.next() - 0.5) * 0.015;
    origins[i * 3 + 2] = (rand.next() - 0.5) * 0.03;

    const radius = sprayMistDropletRadius(rand.next());
    // Feine Tropfen: 3.2–5.5 s Schwebezeit; große: ~1.6 s.
    const fineness = 1 - Math.min(1, (radius - 0.0022) / 0.014);
    const lifetime = 1.6 + fineness * (1.6 + rand.next() * 2.3);
    seeds[i * 4] = rand.next(); // Phase
    seeds[i * 4 + 1] = radius;
    seeds[i * 4 + 2] = lifetime;
    seeds[i * 4 + 3] = 0.22 + rand.next() * 0.3; // Austritt m/s

    const ang = rand.next() * Math.PI * 2;
    const cone = 0.25 + rand.next() * 0.75; // Kegelöffnung
    spread[i * 2] = Math.cos(ang) * cone;
    spread[i * 2 + 1] = Math.sin(ang) * cone;
  }
  return { origins, seeds, spread, count: n };
}
