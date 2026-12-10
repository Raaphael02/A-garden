/**
 * Teleskop-Blick als reine Logik (Okular-Ansicht im Modal).
 *
 * Das Teleskop ist kein statisches Bild mehr: Die Blickrichtung
 * (Azimut/Höhe) lässt sich innerhalb mechanischer Schwenkgrenzen
 * bewegen, die Vergrößerung verengt das Sichtfeld, und Himmelsobjekte
 * werden aus ihren echten Azimut/Höhe-Koordinaten ins kreisförmige
 * Okular projiziert. Sichtbarkeit folgt Sternenintensität (Tageszeit)
 * und Bewölkung – tagsüber gibt es keine Sterne zu sehen.
 */

export interface TelescopeViewState {
  /** Blick-Azimut in Grad, 0 = Nord, 90 = Ost, 180 = Süd, 270 = West. */
  azimuthDeg: number;
  /** Blickhöhe über dem Horizont in Grad. */
  altitudeDeg: number;
  /** Vergrößerung 1..3 (Sichtfeld schrumpft entsprechend). */
  zoom: number;
}

export const TELESCOPE_ALTITUDE_MIN = 12;
export const TELESCOPE_ALTITUDE_MAX = 84;
export const TELESCOPE_ZOOM_MIN = 1;
export const TELESCOPE_ZOOM_MAX = 3;
/** Halbes Sichtfeld (Grad) bei Zoom 1 – enges Okular statt Panoramablick. */
export const TELESCOPE_HALF_FOV_DEG = 17;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** Azimut auf [0, 360) normalisieren. */
export function normalizeAzimuthDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 360) + 360) % 360;
}

/** Kürzeste vorzeichenbehaftete Azimut-Differenz a-b in (-180, 180]. */
export function azimuthDeltaDeg(a: number, b: number): number {
  const d = normalizeAzimuthDeg(a - b);
  return d > 180 ? d - 360 : d;
}

/** Schwenkgrenzen + Zoomgrenzen erzwingen (mechanische Anschläge). */
export function clampTelescopeView(view: TelescopeViewState): TelescopeViewState {
  return {
    azimuthDeg: normalizeAzimuthDeg(view.azimuthDeg),
    altitudeDeg: clamp(view.altitudeDeg, TELESCOPE_ALTITUDE_MIN, TELESCOPE_ALTITUDE_MAX),
    zoom: clamp(view.zoom, TELESCOPE_ZOOM_MIN, TELESCOPE_ZOOM_MAX),
  };
}

/**
 * Ziehen im Okular schwenkt die Röhre: Inhalt folgt dem Finger
 * (wie beim Verschieben einer Karte), Skalierung über das Sichtfeld,
 * damit sich Zoom 3 feiner anfühlt als Zoom 1.
 */
export function panTelescopeView(
  view: TelescopeViewState,
  dxPx: number,
  dyPx: number,
  viewportPx: number,
): TelescopeViewState {
  const size = Math.max(80, viewportPx || 320);
  const degPerPx = (TELESCOPE_HALF_FOV_DEG * 2) / view.zoom / size;
  return clampTelescopeView({
    azimuthDeg: view.azimuthDeg - dxPx * degPerPx,
    altitudeDeg: view.altitudeDeg + dyPx * degPerPx,
    zoom: view.zoom,
  });
}

export function zoomTelescopeView(
  view: TelescopeViewState,
  factor: number,
): TelescopeViewState {
  return clampTelescopeView({ ...view, zoom: view.zoom * (Number.isFinite(factor) ? factor : 1) });
}

export interface EyepiecePoint {
  /** -1..1 relativ zur Okularmitte (x rechts, y unten wie SVG). */
  x: number;
  y: number;
  /** Innerhalb des kreisförmigen Sichtfelds? */
  inside: boolean;
  /** Winkelabstand zur Blickachse in Grad. */
  angularDistanceDeg: number;
}

/**
 * Gnomonische Näherung fürs enge Okularfeld: Azimut-Differenz wird mit
 * cos(Höhe) gestaucht (nahe Zenit laufen Azimute zusammen).
 */
export function projectToEyepiece(
  view: TelescopeViewState,
  azimuthDeg: number,
  altitudeDeg: number,
): EyepiecePoint {
  const halfFov = TELESCOPE_HALF_FOV_DEG / view.zoom;
  const dAz =
    azimuthDeltaDeg(azimuthDeg, view.azimuthDeg) *
    Math.cos((view.altitudeDeg * Math.PI) / 180);
  const dAlt = altitudeDeg - view.altitudeDeg;
  const x = dAz / halfFov;
  const y = -dAlt / halfFov;
  const angularDistanceDeg = Math.hypot(dAz, dAlt);
  return {
    x,
    y,
    inside: Math.hypot(x, y) <= 1,
    angularDistanceDeg,
  };
}

/**
 * Wie gut Sterne gerade sichtbar sind (0..1): Sternenintensität der
 * Tageszeit, gedämpft durch Bewölkung. Unter ~0.08 ist der Himmel
 * praktisch leer (Tag / dichte Wolken).
 */
export function telescopeStarVisibility(
  starIntensity: number,
  cloudCover01: number,
): number {
  const stars = clamp(starIntensity, 0, 1);
  const clouds = clamp(cloudCover01, 0, 1);
  return clamp(stars * (1 - clouds * 0.92), 0, 1);
}

/** Mondposition (Azimut/Höhe) aus der Himmelsdrehung – wandert langsam. */
export function moonSkyPosition(siderealDegrees: number): {
  azimuthDeg: number;
  altitudeDeg: number;
} {
  const az = normalizeAzimuthDeg(128 + siderealDegrees * 0.55);
  const alt = 38 + Math.sin((siderealDegrees * Math.PI) / 180) * 16;
  return { azimuthDeg: az, altitudeDeg: clamp(alt, 14, 72) };
}

/**
 * Himmelsdrehung: Sternbilder und Hintergrundsterne wandern mit
 * derselben Rate wie der Mond (moonSkyPosition), statt starr zu
 * stehen, während die Kopfzeile eine Himmelsdrehung behauptet.
 */
export const SKY_DRIFT_PER_SIDEREAL_DEG = 0.55;

export function skyAzimuthAt(baseAzimuthDeg: number, siderealDegrees: number): number {
  return normalizeAzimuthDeg(
    baseAzimuthDeg + siderealDegrees * SKY_DRIFT_PER_SIDEREAL_DEG,
  );
}

/**
 * Mond-Sichtbarkeit im Okular (0..1): Der Mond ist auch tagsüber
 * blass sichtbar, verschwindet aber hinter dichter Bewölkung —
 * vorher strahlte er bei Tag und Wolken unverändert hell.
 */
export function telescopeMoonVisibility(
  starIntensity: number,
  cloudCover01: number,
): number {
  const stars = clamp(starIntensity, 0, 1);
  const clouds = clamp(cloudCover01, 0, 1);
  return clamp((0.45 + stars * 0.55) * (1 - clouds * 0.94), 0, 1);
}

/**
 * Beleuchtete Mondfläche als SVG-Pfad (Terminator-Ellipse).
 * phase 0 = Neumond (leer), 0,25 = erstes Viertel (rechte Hälfte),
 * 0,5 = Vollmond (voll), 0,75 = letztes Viertel (linke Hälfte).
 * Vorher wanderte eine Schattenscheibe mit cos(Phase) — bei Voll-
 * und Neumond lag sie gleich weit daneben, der Mond war nie voll.
 */
export function moonIlluminatedPath(
  cx: number,
  cy: number,
  r: number,
  phase: number,
): string {
  const p = ((phase % 1) + 1) % 1;
  const rx = Math.max(0.001, Math.abs(Math.cos(p * Math.PI * 2)) * r);
  const waxing = p < 0.5;
  // Äußerer Halbkreis auf der beleuchteten Seite, Terminator als
  // Ellipsenbogen zurück. Sweep-Flags wählen die Wölbungsrichtung:
  // zunehmende Sichel (p<0,25) wölbt sich nach innen, Dreiviertel
  // (0,25<p<0,5) nach außen — spiegelbildlich beim Abnehmen.
  const outerSweep = waxing ? 1 : 0;
  // Sichel: Terminator wölbt sich zur Lichtseite, Dreiviertel: zur
  // Schattenseite — je Viertelphase wechselnd.
  const terminatorSweep = Math.floor(p * 4) % 2;
  const top = `${cx} ${cy - r}`;
  const bottom = `${cx} ${cy + r}`;
  return [
    `M ${top}`,
    `A ${r} ${r} 0 0 ${outerSweep} ${bottom}`,
    `A ${rx} ${r} 0 0 ${terminatorSweep} ${top}`,
    'Z',
  ].join(' ');
}

const COMPASS = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
export function compassLabel(azimuthDeg: number): string {
  const idx = Math.round(normalizeAzimuthDeg(azimuthDeg) / 45) % 8;
  return COMPASS[idx];
}
