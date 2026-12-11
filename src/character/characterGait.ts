/**
 * Reine Gang-/Posen-Logik der Spielfigur (kein Rendering, testbar).
 *
 * Vorzeichen-Konvention (Three.js, Figur blickt nach +Z):
 * - Hüft-Rotation X positiv  => Bein schwingt nach hinten (-Z).
 * - Knie-Rotation X positiv  => Unterschenkel flektiert (Ferse nach hinten).
 * - Fuß-Rotation X positiv   => Zehen senken sich (Plantarflexion).
 * - Linkes Bein: Kontakt (Fuß vorn) bei Phase 3π/2, rechtes bei π/2 –
 *   deckungsgleich mit FOOTFALL_PHASES der Schrittgeräusche.
 *
 * Hintergrund Fußrutschen: Die Spielfigur ist ~1,29 m groß, läuft aber
 * 1,65 / 3,45 / 5,4 m/s. Physikalisch rutschfreier Gang bräuchte bei
 * 0,465 m Beinlänge Kadenzwerte von 200–390 Schritten/min (Beine als
 * Propeller). Die Parameter unten sind der bewusste Kompromiss:
 * deutlich größere Schrittlänge + höhere Kadenz als früher (Fußtempo
 * im Standbein von ~24–34 % auf ~58–68 % des Bodentempos), ohne dass
 * der gemütliche Gang frantic wirkt. Restliches Gleiten wird durch
 * flache Standfußphase (Fußgelenk), Beckenabsenkung und die
 * linearisierte Standbeinphase weiter kaschiert.
 */

// --- Skelett-Maße (m). Hüfte/Knie/Fußgelenk sind die Gelenkpunkte. ---
export const HIP_Y = 0.5;
export const THIGH_LEN = 0.24;
export const SHIN_LEN = 0.225; // Knie -> Fußgelenk
export const ANKLE_Y = 0.035; // Fußgelenk über Sohlenunterkante
export const WAIST_Y = 0.66;
export const HEAD_GROUP_Y = 0.35; // relativ zum Oberkörper-Pivot (WAIST_Y)
export const HEAD_SCALE = 0.94;
/** Kollisionsradius der Figur (worldCollision.CHARACTER_COLLIDER_RADIUS). */
export const CHARACTER_COLLIDER_RADIUS = 0.28;
/**
 * Die Sitzplatzierung (placementGeometry) rechnet mit Hüfte lokal 0,44
 * und Pivot-Absenkung -0,24. Mit Hüfte 0,50 senkt sich der Pivot beim
 * Sitzen um diesen Betrag zusätzlich, damit die Hüfte exakt auf der
 * geplanten Höhe über der Sitzfläche bleibt.
 */
export const SIT_PIVOT_COMPENSATION = HIP_Y - 0.44;

const LEG_LEN = THIGH_LEN + SHIN_LEN; // 0,465 Hüfte -> Fußgelenk
const TAU = Math.PI * 2;

export function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Smootherstep für Posen-Blends: weicher Anlauf UND weiches Auslaufen. */
export function easeBlend(t: number): number {
  const c = clamp01(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

export interface GaitParams {
  /** Hüft-Schwingamplitude (rad). */
  amplitude: number;
  /** Phasengeschwindigkeit (rad/s), ein Zyklus = zwei Schritte. */
  cadence: number;
  /** 0..1 Intensität für Sekundärbewegungen. */
  intensity: number;
  /** Beckenabsenkung an den Schritt-Extrema (m, >= 0). */
  pelvisDip: number;
  /** Schrittlänge Fuß-zu-Fuß (m). */
  stepLength: number;
  /**
   * Mittleres Fußtempo relativ zum Becken während der Standphase,
   * geteilt durch das Bodentempo. 1 = rutschfrei, 0 = Fuß steht
   * relativ zum Körper still (maximales Gleiten).
   */
  footSpeedRatio: number;
}

export function gaitParamsForSpeed(speed: number): GaitParams {
  const v = Math.max(0, speed);
  const amplitude = Math.min(0.85, 0.3 + v * 0.105);
  const cadence = Math.min(14.5, 5.4 + v * 1.75);
  const stepLength = 2 * LEG_LEN * Math.sin(amplitude);
  // Standphase dauert einen halben Zyklus (π/cadence Sekunden), der Fuß
  // legt relativ zum Becken eine Schrittlänge zurück.
  const footSpeed = (stepLength * cadence) / Math.PI;
  return {
    amplitude,
    cadence,
    intensity: clamp01(v / 3.45),
    pelvisDip: LEG_LEN * (1 - Math.cos(amplitude)) * 0.85,
    stepLength,
    footSpeedRatio: v > 0.01 ? footSpeed / v : 0,
  };
}

/**
 * Geformte Schwingkurve: Standphase (Fuß wandert von vorn nach hinten,
 * Phase 3π/2 -> π/2 über 0) annähernd linear statt sinusförmig, damit
 * das Fußtempo während des Bodenkontakts gleichmäßiger ist; die
 * Schwungphase (Rückführung) läuft dafür schneller. Extrema bleiben
 * bei ±1 an π/2 und 3π/2 (Fußaufsatz-Zeitpunkte unverändert).
 */
export function shapedStride(phase: number): number {
  // asin-Form: exakt gegenphasig für beide Beine (f(θ+π) = -f(θ)),
  // flacheres Geschwindigkeitsprofil in der Standphase als Sinus,
  // weiches Aufsetzen an den Extrema (Ableitung -> 0).
  return Math.asin(0.82 * Math.sin(phase)) / Math.asin(0.82);
}

export interface LegPose {
  hip: number;
  knee: number;
  ankle: number;
}

export function createLegPose(): LegPose {
  return { hip: 0, knee: 0, ankle: 0 };
}

/** Weiches Fenster (Raised Cosine) um `center`, Breite `width` (rad). */
function phaseBump(phase: number, center: number, width: number): number {
  let d = (phase - center) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  const half = width / 2;
  if (Math.abs(d) >= half) return 0;
  return 0.5 + 0.5 * Math.cos((d / half) * Math.PI);
}

/**
 * Beinpose für eine Seite. `mirror` = +1 linkes Bein (Kontakt 3π/2),
 * -1 rechtes Bein (Kontakt π/2, exakt gegenphasig).
 */
export function sampleLegPose(
  phase: number,
  mirror: 1 | -1,
  params: GaitParams,
  out: LegPose,
): LegPose {
  // Auf die linke Seite normieren: für rechts Phase um π verschieben
  // und das Ergebnis spiegeln, damit Stand-/Schwunglogik identisch ist.
  const p = mirror === 1 ? phase : phase + Math.PI;
  const k = params.intensity;
  const hip = params.amplitude * shapedStride(p);

  // Schwungphase linkes Bein: π/2 (hinten) -> 3π/2 (vorn), Maximum π.
  const swingWeight = Math.pow(Math.max(0, -Math.cos(p)), 1.5);
  const swingFlex = swingWeight * (0.32 + 0.72 * k);
  // Belastungsantwort kurz nach Kontakt (3π/2) + leichte Flexion
  // vor dem Abstoßen (π/2): Knie ist im Stand nie starr durchgestreckt.
  const loadingFlex = phaseBump(p, Math.PI * 1.5 + 0.55, 1.15) * 0.17 * k;
  const pushOffFlex = phaseBump(p, Math.PI / 2 - 0.35, 0.9) * 0.13 * k;
  const knee = Math.min(1.18, swingFlex + loadingFlex + pushOffFlex);

  // Fußgelenk: Sohle in der Standphase flach auf dem Boden halten
  // (Fußpitch = -(Hüfte+Knie)), in der Schwungphase Zehen anheben,
  // damit sie nicht über den Boden schleifen; Fersenaufsatz mit
  // leichter Dorsalflexion kurz nach Kontakt.
  const stanceWeight = smoothstep(-0.3, 0.45, Math.cos(p));
  const ankleFlat = -(hip + knee);
  const ankleSwing = -0.3 * swingWeight + 0.06;
  const heelStrike = phaseBump(p, Math.PI * 1.5 + 0.28, 0.75) * 0.16 * k;
  const ankle =
    ankleSwing + (ankleFlat - ankleSwing) * stanceWeight - heelStrike;

  // p ist bereits die seitenlokale Phase (rechts um π verschoben),
  // daher kein zusätzliches Spiegeln der Winkel.
  out.hip = hip;
  out.knee = knee;
  out.ankle = ankle;
  return out;
}

export interface PelvisPose {
  /** Absenkung (m, >= 0), Maximum an den Schritt-Extrema. */
  dip: number;
  /** Seitliche Verlagerung zur Standbeinseite (m). */
  swayX: number;
  /** Roll zur Standbeinseite (rad). */
  roll: number;
  /** Becken-Gierung mit den Beinen (rad). */
  yaw: number;
  /** Schulter-Gegenrotation (rad). */
  shoulderYaw: number;
}

export function createPelvisPose(): PelvisPose {
  return { dip: 0, swayX: 0, roll: 0, yaw: 0, shoulderYaw: 0 };
}

export function samplePelvisPose(
  phase: number,
  params: GaitParams,
  out: PelvisPose,
): PelvisPose {
  const s = Math.sin(phase);
  const k = params.intensity;
  // COM am höchsten beim Vorbeischwingen (Phase 0/π, Standbein
  // senkrecht), am tiefsten im Doppelstand (Extrema). Früher hob ein
  // |cos|-Bounce den ganzen Körper inkl. Füße über den Boden.
  out.dip = params.pelvisDip * s * s;
  out.swayX = s * 0.017 * k;
  out.roll = s * 0.048 * k;
  out.yaw = -s * 0.085 * k;
  out.shoulderYaw = s * 0.065 * k;
  return out;
}

/**
 * Hocke/Landung: Becken senkt sich um `dip`, Füße bleiben flach unter
 * der Hüfte auf dem Boden (Zwei-Gelenk-IK in der Sagittalebene).
 * Ersetzt das frühere Absenken des ganzen Körper-Pivots, das die
 * Füße um denselben Betrag in den Boden drückte.
 */
export function crouchLegPose(dip: number, out: LegPose): LegPose {
  const clampedDip = Math.min(0.09, Math.max(0, dip));
  const vertical = HIP_Y - clampedDip - ANKLE_Y; // Hüfte -> Fußgelenk
  const d = Math.min(LEG_LEN - 0.001, Math.max(0.18, vertical));
  const cosInterior =
    (THIGH_LEN * THIGH_LEN + SHIN_LEN * SHIN_LEN - d * d) /
    (2 * THIGH_LEN * SHIN_LEN);
  const kneeFlex =
    Math.PI - Math.acos(Math.min(1, Math.max(-1, cosInterior)));
  const cosHip =
    (THIGH_LEN * THIGH_LEN + d * d - SHIN_LEN * SHIN_LEN) /
    (2 * THIGH_LEN * d);
  const hipForward = Math.acos(Math.min(1, Math.max(-1, cosHip)));
  out.hip = -hipForward;
  out.knee = kneeFlex;
  out.ankle = -(out.hip + out.knee);
  return out;
}

export interface SitLegPose extends LegPose {
  /** 0 = Füße erreichen den Boden, 1 = Beine baumeln frei. */
  dangling: number;
}

export function createSitLegPose(): SitLegPose {
  return { hip: 0, knee: 0, ankle: 0, dangling: 0 };
}

/**
 * Sitz-Beinpose abhängig von der Sitzhöhe über dem Boden.
 * Früher war die Pose starr (Knie ~81°): Auf niedrigen Sitzen
 * (Picknickkissen ~0,11 m, Deck-Kissen ~0,16 m) sanken die Füße
 * unter den Boden, auf Bänken baumelten sie starr. Jetzt strecken
 * sich die Beine auf niedrigen Sitzen nach vorn, bis die Sohlen
 * den Boden erreichen; auf hohen Sitzen baumeln sie (dangling > 0,
 * für sanftes Schwingen nutzbar).
 *
 * `seatAboveGround`: Sitzfläche über dem Boden (m).
 * Hüfte sitzt 0,095 m über der Fläche (placementGeometry).
 */
export function sitLegPose(seatAboveGround: number, out: SitLegPose): SitLegPose {
  const hipFlex = Math.PI * 0.46; // Oberschenkel annähernd waagerecht
  const hipAboveGround = Math.max(0.05, seatAboveGround) + 0.095;
  const thighDrop = THIGH_LEN * Math.cos(hipFlex);
  // Sohle liegt bei flachem Fuß ANKLE_Y unter dem Fußgelenk,
  // unabhängig vom Unterschenkelwinkel.
  const shinDropNeeded = hipAboveGround - thighDrop - ANKLE_Y;
  const shinToSole = SHIN_LEN;
  out.hip = -hipFlex;
  if (shinDropNeeded >= shinToSole) {
    // Hoher Sitz: Unterschenkel hängt fast senkrecht, Zehen leicht
    // gestreckt. dangling skaliert mit dem Abstand zum Boden.
    const shinPitch = 0.07;
    out.knee = hipFlex - shinPitch;
    out.ankle = shinPitch * 0.6;
    out.dangling = clamp01((shinDropNeeded - shinToSole) / 0.22);
  } else {
    const shinAngle = Math.acos(
      Math.min(1, Math.max(-1, shinDropNeeded / shinToSole)),
    );
    out.knee = hipFlex - shinAngle;
    out.ankle = shinAngle; // Sohle flach auf dem Boden
    out.dangling = 0;
  }
  return out;
}

/** Vorwärtskinematik (Sagittalebene): Fußgelenk relativ zur Hüfte. */
export function ankleOffsetFromHip(pose: LegPose): { y: number; z: number } {
  const kneeY = -THIGH_LEN * Math.cos(pose.hip);
  const kneeZ = -THIGH_LEN * Math.sin(pose.hip);
  const shinPitch = pose.hip + pose.knee;
  return {
    y: kneeY - SHIN_LEN * Math.cos(shinPitch),
    z: kneeZ - SHIN_LEN * Math.sin(shinPitch),
  };
}
