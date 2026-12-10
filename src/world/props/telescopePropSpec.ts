/**
 * Modell-Spezifikation der Teleskop-Props (Paket C).
 *
 * Alle vier optischen Instrumente im Spiel teilen sich eine hochwertige
 * Bauart (segmentierter Messing-Tubus, Taukappe, Glasobjektiv,
 * Sucherfernrohr, Fokussierer mit Okular, Montierung, Dreibein mit
 * Spreizern und Ablage) und unterscheiden sich nur ueber diese Maße:
 *
 * - `observatory`: Messing-Sternwarten-Teleskop im Sternengarten
 *   (inspect-sg-telescope, oeffnet das Okular-Modal, Kollisionsradius
 *   0.52 m). Aequatoriale Montierung mit Gegengewicht, Steinsockelring.
 * - `attic`: Dachboden-Teleskop im Gartenhaus (Kollisions-OBB halbe
 *   Kantenlaenge 0.22 m), kompakter, ebenfalls aequatorial.
 * - `spyglass`: Messing-Ausguckrohr am Baumhaus-Gelaender
 *   (inspect-th-spyglass, Kollisionsradius 0.30 m), Alt-Az-Gabel.
 * - `panorama`: Talblick-Panoramaspiegel auf der Aussichtsplattform
 *   (inspect-slg-binoculars, Kollisionsradius 0.28 m), Zwillingstubus
 *   auf Alt-Az-Gabel.
 *
 * Lokales Koordinatensystem des Props: Boden bei y = 0, Blickrichtung
 * (Objektiv) zeigt nach +Z und wird um `elevationDeg` ueber den
 * Horizont geneigt; das Okular liegt am -Z-Ende auf erreichbarer
 * Hoehe. Die Standflaeche (`footprintRadius`) bleibt an jedem Standort
 * innerhalb des bestehenden Kollisionsradius, damit Interaktion und
 * Wegfindung unveraendert bleiben.
 */

export type TelescopeVariant = 'observatory' | 'attic' | 'spyglass' | 'panorama';

export type TelescopeMountKind = 'equatorial' | 'fork';

export interface TelescopeSpec {
  variant: TelescopeVariant;
  mount: TelescopeMountKind;
  /** Zwillingstubus (Panorama-Fernglas) statt Einzeltubus. */
  twinTube: boolean;
  /** Sucherfernrohr parallel zum Haupttubus. */
  finderScope: boolean;
  /** Flacher Steinsockelring unter dem Dreibein. */
  stonePlinth: boolean;
  /** Hoehe der Tubus-Drehachse ueber dem Boden. */
  mountHeight: number;
  /** Gesamte Tubuslaenge ohne Okular. */
  tubeLength: number;
  /** Tubusradius am Objektivende (vorne, +Z). */
  tubeRadiusFront: number;
  /** Tubusradius am Okularende (hinten, -Z). */
  tubeRadiusRear: number;
  /** Neigung der optischen Achse ueber dem Horizont in Grad. */
  elevationDeg: number;
  /** Radius der Standflaeche (aeusserster Fusspunkt). */
  footprintRadius: number;
  /** Bestehender Kollisionsradius am Standort (darf nicht wachsen). */
  colliderRadius: number;
}

export const TELESCOPE_SPECS: Record<TelescopeVariant, TelescopeSpec> = {
  observatory: {
    variant: 'observatory',
    mount: 'equatorial',
    twinTube: false,
    finderScope: true,
    stonePlinth: true,
    mountHeight: 0.94,
    tubeLength: 0.88,
    tubeRadiusFront: 0.082,
    tubeRadiusRear: 0.06,
    elevationDeg: 34,
    footprintRadius: 0.46,
    colliderRadius: 0.52,
  },
  attic: {
    variant: 'attic',
    mount: 'equatorial',
    twinTube: false,
    finderScope: true,
    stonePlinth: false,
    mountHeight: 0.68,
    tubeLength: 0.64,
    tubeRadiusFront: 0.06,
    tubeRadiusRear: 0.045,
    elevationDeg: 27,
    footprintRadius: 0.27,
    // Attic-OBB: halbe Kantenlaenge 0.22 m, Diagonale ~0.31 m; die
    // Fuesse bleiben wie beim Altmodell innerhalb dieser Diagonale.
    colliderRadius: 0.31,
  },
  spyglass: {
    variant: 'spyglass',
    mount: 'fork',
    twinTube: false,
    finderScope: true,
    stonePlinth: false,
    mountHeight: 0.94,
    tubeLength: 0.52,
    tubeRadiusFront: 0.046,
    tubeRadiusRear: 0.034,
    elevationDeg: 11,
    footprintRadius: 0.25,
    colliderRadius: 0.3,
  },
  panorama: {
    variant: 'panorama',
    mount: 'fork',
    twinTube: true,
    finderScope: false,
    stonePlinth: false,
    mountHeight: 0.98,
    tubeLength: 0.36,
    tubeRadiusFront: 0.054,
    tubeRadiusRear: 0.044,
    elevationDeg: 6,
    footprintRadius: 0.23,
    colliderRadius: 0.28,
  },
};

/** Ein Tubussegment entlang der lokalen Z-Achse (Objektiv bei +Z). */
export interface TubeSegment {
  /** Mittelpunkt auf der Z-Achse, relativ zur Drehachse. */
  z: number;
  length: number;
  radiusFront: number;
  radiusRear: number;
}

/**
 * Segmentierter Tubus: hinteres Fokussier-Segment, konisches
 * Hauptsegment und vorderes Objektiv-Segment. Die Segmente schliessen
 * lueckenlos aneinander und decken exakt `tubeLength` ab; der Radius
 * waechst monoton zum Objektiv hin (klassischer Refraktor).
 */
export function telescopeTubeSegments(spec: TelescopeSpec): TubeSegment[] {
  const half = spec.tubeLength / 2;
  const rearLen = spec.tubeLength * 0.22;
  const frontLen = spec.tubeLength * 0.2;
  const midLen = spec.tubeLength - rearLen - frontLen;
  const rRear = spec.tubeRadiusRear;
  const rFront = spec.tubeRadiusFront;
  const rMidRear = rRear + (rFront - rRear) * 0.35;
  const rMidFront = rRear + (rFront - rRear) * 0.85;
  return [
    { z: -half + rearLen / 2, length: rearLen, radiusFront: rMidRear, radiusRear: rRear },
    {
      z: -half + rearLen + midLen / 2,
      length: midLen,
      radiusFront: rMidFront,
      radiusRear: rMidRear,
    },
    { z: half - frontLen / 2, length: frontLen, radiusFront: rFront, radiusRear: rMidFront },
  ];
}

/** Z-Positionen der beiden Tubus-Klemmringe (relativ zur Drehachse). */
export function telescopeTubeRingPositions(spec: TelescopeSpec): [number, number] {
  return [-spec.tubeLength * 0.24, spec.tubeLength * 0.22];
}

/** Radius des Tubus an einer Z-Position (lineare Interpolation). */
export function telescopeTubeRadiusAt(spec: TelescopeSpec, z: number): number {
  const t = (z + spec.tubeLength / 2) / spec.tubeLength;
  const clamped = Math.min(1, Math.max(0, t));
  return spec.tubeRadiusRear + (spec.tubeRadiusFront - spec.tubeRadiusRear) * clamped;
}

export interface TripodLeg {
  /** Fusspunkt auf dem Boden (y = 0). */
  foot: [number, number, number];
  /** Oberer Anschlagpunkt am Stativkopf. */
  top: [number, number, number];
  /** Ansatzpunkt des Spreizers an diesem Bein. */
  spreaderAnchor: [number, number, number];
}

/**
 * Drei Beine im 120-Grad-Raster. Ein Bein zeigt nach -Z (unter das
 * Okular), damit die beiden vorderen Beine die Blickrichtung +Z nicht
 * versperren — so steht auch ein echtes Teleskop zum Beobachter.
 */
export function telescopeTripodLegs(spec: TelescopeSpec): TripodLeg[] {
  const hubY = spec.mountHeight - 0.16;
  const hubRadius = Math.min(0.09, spec.footprintRadius * 0.32);
  const spreaderY = spec.mountHeight * 0.34;
  return [0, 1, 2].map((i) => {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / 3;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const foot: [number, number, number] = [
      dirX * spec.footprintRadius,
      0,
      dirZ * spec.footprintRadius,
    ];
    const top: [number, number, number] = [dirX * hubRadius, hubY, dirZ * hubRadius];
    const t = spreaderY / hubY;
    const spreaderAnchor: [number, number, number] = [
      foot[0] + (top[0] - foot[0]) * t,
      spreaderY,
      foot[2] + (top[2] - foot[2]) * t,
    ];
    return { foot, top, spreaderAnchor };
  });
}

/**
 * Hoehe des Okulars ueber dem Boden: hinteres Tubusende plus
 * Okularauszug, entlang der geneigten Achse. Muss fuer eine
 * Spielfigur erreichbar bleiben (grobe Augenhoehe am Boden stehend).
 */
export function telescopeEyepieceHeight(spec: TelescopeSpec): number {
  const elevation = (spec.elevationDeg * Math.PI) / 180;
  const eyepieceOffset = spec.tubeLength / 2 + 0.09;
  return spec.mountHeight - Math.sin(elevation) * eyepieceOffset;
}

/** Hoechster Punkt des Modells (Oberkante Taukappe). */
export function telescopeTopHeight(spec: TelescopeSpec): number {
  const elevation = (spec.elevationDeg * Math.PI) / 180;
  const objectiveOffset = spec.tubeLength / 2 + 0.07;
  return (
    spec.mountHeight +
    Math.sin(elevation) * objectiveOffset +
    Math.cos(elevation) * (spec.tubeRadiusFront + 0.02)
  );
}

/**
 * Teileliste des Modells — die Komponente baut genau diese Baugruppen,
 * der Test haelt fest, dass keine davon an einer Variante fehlt.
 */
export function telescopePartList(spec: TelescopeSpec): string[] {
  const parts = [
    'tripod-legs',
    'tripod-hub',
    'spreader-arms',
    'accessory-tray',
    'azimuth-base',
    'degree-ring',
    'tube-segments',
    'dew-shield',
    'objective-lens',
    'tube-rings',
    'focuser',
    'focus-knobs',
    'eyepiece',
    'star-ornaments',
    'screws',
  ];
  if (spec.mount === 'equatorial') {
    parts.push('polar-housing', 'declination-axis', 'counterweight');
  } else {
    parts.push('fork-arms', 'pivot-discs');
  }
  if (spec.finderScope) parts.push('finder-scope');
  if (spec.twinTube) parts.push('twin-bridge');
  if (spec.stonePlinth) parts.push('stone-plinth');
  return parts;
}
