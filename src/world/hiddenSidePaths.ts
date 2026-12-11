import type { AreaId } from '../storage/saveSchema';
import { AREA_PORTALS, getArrivalPoseFromPortal } from './areaConnections';

/**
 * Versteckte Nebenwege: gemeinsame Spec als einzige Quelle für
 * Pfad-Rendering (HiddenSidePathsLayer), Kollisionen (worldCollision)
 * und den Inspectable-Anker (worldInteractionCatalog) – analog zur
 * Steinweg-Spec des Flüsterbachs in terrainMath.
 *
 * Jeder Pfad ist eine Wegpunkt-Polylinie vom Rand der Hauptlichtung zu
 * einem kleinen Zielort (Felsnische, Aussicht, Blütenlichtung). Der
 * letzte Wegpunkt ist das Zentrum des Zielorts. Flanken- und
 * Ring-Props werden deterministisch aus der Polylinie abgeleitet, damit
 * sichtbare Props und ihre Collider nie auseinanderlaufen. Der
 * Pfadkorridor selbst (halfWidth) bleibt colliderfrei; alle soliden
 * Props stehen mindestens `halfWidth + 0.55` von der Mittellinie weg,
 * sodass Hin- und Rückweg immer offen sind.
 */

export interface HiddenSidePathPoint {
  x: number;
  z: number;
}

export type HiddenSidePathDestinationKind =
  | 'rock-niche'
  | 'overlook'
  | 'blossom-clearing';

export interface HiddenSidePathSpec {
  id: string;
  areaId: AreaId;
  /** Anzeigename des Zielorts (für Doku/Tests). */
  name: string;
  /** Wegpunkte vom Pfadeinstieg bis zum Zielort-Zentrum. */
  waypoints: HiddenSidePathPoint[];
  /** Halbe Breite des begehbaren, sichtbar ausgelegten Pfadkorridors. */
  halfWidth: number;
  destination: {
    kind: HiddenSidePathDestinationKind;
    /** Radius der offenen Ziel-Lichtung. */
    radius: number;
  };
  palette: {
    path: string;
    stone: string;
    foliage: string;
    accent: string;
  };
}

export const HIDDEN_SIDE_PATHS: HiddenSidePathSpec[] = [
  {
    // Erinnerungswald, Nordosten: hinter dem hohlen Eichenstamm zweigt
    // ein Farnpfad zu einer moosigen Felsnische ab (Inspectable-Geheimnis).
    id: 'sidepath-mf-fern-niche',
    areaId: 'memory-forest',
    name: 'Farn-Felsnische',
    waypoints: [
      { x: 7.6, z: -7.6 },
      { x: 10.4, z: -9.8 },
      { x: 13.2, z: -11.2 },
      { x: 16.0, z: -12.2 },
    ],
    halfWidth: 0.62,
    destination: { kind: 'rock-niche', radius: 2.1 },
    palette: {
      path: '#8a7a5c',
      stone: '#7f897d',
      foliage: '#4f7f49',
      accent: '#8ce3ff',
    },
  },
  {
    // Abendfeld, Südwesten: Lavendelpfad zu einem stillen Aussichtspunkt
    // mit stehendem Stein, abseits der Pergola und des Wunschglas-Hügels.
    id: 'sidepath-ef-lavender-overlook',
    areaId: 'evening-field',
    name: 'Lavendel-Aussicht',
    waypoints: [
      { x: -5.9, z: 6.1 },
      { x: -9.2, z: 8.2 },
      { x: -12.0, z: 10.6 },
      { x: -14.8, z: 12.4 },
    ],
    halfWidth: 0.62,
    destination: { kind: 'overlook', radius: 2.1 },
    palette: {
      path: '#9a8668',
      stone: '#8f8786',
      foliage: '#7a945e',
      accent: '#bfa6e6',
    },
  },
  {
    // Geheime Lichtung, Südwesten: Blütenpfad zu einer kleinen
    // Kirschblüten-Lichtung mit einem jungen Kirschbaum am Rand.
    id: 'sidepath-sg-blossom-clearing',
    areaId: 'secret-grove',
    name: 'Kirschblüten-Lichtung',
    waypoints: [
      { x: -2.6, z: 7.4 },
      { x: -5.2, z: 10.2 },
      { x: -8.0, z: 12.6 },
      { x: -11.2, z: 14.6 },
    ],
    halfWidth: 0.62,
    destination: { kind: 'blossom-clearing', radius: 2.1 },
    palette: {
      path: '#8f7f63',
      stone: '#7d8d86',
      foliage: '#5c8c5b',
      accent: '#f3b9cb',
    },
  },
];

export function getHiddenSidePathsForArea(
  areaId: AreaId,
): HiddenSidePathSpec[] {
  return HIDDEN_SIDE_PATHS.filter((p) => p.areaId === areaId);
}

function segmentDirection(
  a: HiddenSidePathPoint,
  b: HiddenSidePathPoint,
): HiddenSidePathPoint {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  return { x: dx / len, z: dz / len };
}

/** Zielort-Zentrum = letzter Wegpunkt. */
export function getHiddenSidePathDestination(
  spec: HiddenSidePathSpec,
): HiddenSidePathPoint {
  return spec.waypoints[spec.waypoints.length - 1];
}

/**
 * Anker des Ziel-Features (Felsnische / stehender Stein / Kirschbaum):
 * am fernen Rand der Lichtung, gegenüber dem Pfadeinstieg, damit die
 * Lichtungsmitte frei bleibt und das Feature vom Zentrum aus in
 * Interaktionsreichweite liegt.
 */
export function getHiddenSidePathFeaturePosition(
  spec: HiddenSidePathSpec,
): HiddenSidePathPoint {
  const dest = getHiddenSidePathDestination(spec);
  const prev = spec.waypoints[spec.waypoints.length - 2];
  const dir = segmentDirection(prev, dest);
  const offset = spec.destination.radius - 0.35;
  return { x: dest.x + dir.x * offset, z: dest.z + dir.z * offset };
}

export type HiddenSidePathPropKind = 'rock' | 'shrub' | 'fern' | 'feature';

export interface HiddenSidePathProp {
  id: string;
  kind: HiddenSidePathPropKind;
  x: number;
  z: number;
  rotY: number;
  scale: number;
  /**
   * Collider-Radius für solide Props; 0 = weiches Prop (Farn) ohne
   * Kollision. Rendering und worldCollision lesen denselben Wert.
   */
  colliderRadius: number;
  colliderHeight: number;
}

/**
 * Leitet alle sichtbaren Props eines Nebenwegs aus der Spec ab:
 * Einstiegs-Felsenpaar, flankierende Büsche/Farne/Felsen entlang der
 * Polylinie, ein Prop-Ring um die Ziel-Lichtung mit Öffnung zum Pfad
 * hin sowie das Ziel-Feature. Kein solides Prop ragt in den
 * Pfadkorridor (halfWidth + Akteursradius) hinein.
 */
export function getHiddenSidePathProps(
  spec: HiddenSidePathSpec,
): HiddenSidePathProp[] {
  const props: HiddenSidePathProp[] = [];
  const pts = spec.waypoints;
  let seq = 0;
  // Solide Props dürfen weder Portal noch Ankunfts-Spawn blockieren
  // (Felsnischen-Ring lag auf der Geheimlichtung-Ankunft im
  // Erinnerungswald: Spawn 0,55 m im Fels-Collider).
  const keepClear: Array<{ x: number; z: number }> = [];
  for (const portal of AREA_PORTALS) {
    if (portal.fromArea === spec.areaId) {
      keepClear.push({ x: portal.position[0], z: portal.position[1] });
    }
    if (portal.toArea === spec.areaId) {
      const arrival = getArrivalPoseFromPortal(spec.areaId, portal.fromArea);
      if (arrival) keepClear.push({ x: arrival.x, z: arrival.z });
    }
  }
  const push = (
    kind: HiddenSidePathPropKind,
    x: number,
    z: number,
    scale: number,
    colliderRadius: number,
    colliderHeight: number,
  ) => {
    if (
      colliderRadius > 0 &&
      keepClear.some(
        (c) => Math.hypot(c.x - x, c.z - z) < colliderRadius + 0.85,
      )
    ) {
      return;
    }
    seq += 1;
    props.push({
      id: `${spec.id}-prop-${seq}`,
      kind,
      x,
      z,
      rotY: seq * 1.37,
      scale,
      colliderRadius,
      colliderHeight,
    });
  };

  // Einstiegs-Felsenpaar: markiert den Abzweig, lässt die Mitte offen.
  const entryDir = segmentDirection(pts[0], pts[1]);
  const entryPerp = { x: -entryDir.z, z: entryDir.x };
  for (const side of [-1, 1]) {
    const off = spec.halfWidth + 0.85;
    push(
      'rock',
      pts[0].x + entryPerp.x * off * side,
      pts[0].z + entryPerp.z * off * side,
      1.1,
      0.48,
      1.05,
    );
  }

  // Flanken-Props entlang der Segmente, abwechselnd links/rechts.
  const flankKinds: HiddenSidePathPropKind[] = ['shrub', 'fern', 'rock', 'fern'];
  let flankIndex = 0;
  for (let s = 0; s < pts.length - 1; s++) {
    const a = pts[s];
    const b = pts[s + 1];
    const dir = segmentDirection(a, b);
    const perp = { x: -dir.z, z: dir.x };
    for (const t of [0.35, 0.75]) {
      // Letztes Segment: die Ziel-Lichtung übernimmt die Einfassung.
      if (s === pts.length - 2 && t > 0.5) continue;
      const kind = flankKinds[flankIndex % flankKinds.length];
      const side = flankIndex % 2 === 0 ? 1 : -1;
      flankIndex += 1;
      const off = spec.halfWidth + 0.95;
      const cx = a.x + (b.x - a.x) * t + perp.x * off * side;
      const cz = a.z + (b.z - a.z) * t + perp.z * off * side;
      if (kind === 'rock') push(kind, cx, cz, 0.95, 0.44, 0.8);
      else if (kind === 'shrub') push(kind, cx, cz, 1.05, 0.5, 0.85);
      else push(kind, cx, cz, 1.25, 0, 0);
    }
  }

  // Ring um die Ziel-Lichtung mit Öffnung in Richtung Pfadeinstieg.
  const dest = getHiddenSidePathDestination(spec);
  const prev = pts[pts.length - 2];
  const openingAngle = Math.atan2(prev.z - dest.z, prev.x - dest.x);
  const ringKinds: HiddenSidePathPropKind[] = ['shrub', 'rock', 'fern'];
  const ringCount = 10;
  for (let i = 0; i < ringCount; i++) {
    const ang = (i / ringCount) * Math.PI * 2;
    let diff = Math.abs(ang - openingAngle) % (Math.PI * 2);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff < 0.62) continue; // Öffnung für Hin- und Rückweg
    const r = spec.destination.radius + 0.55;
    const kind = ringKinds[i % ringKinds.length];
    const cx = dest.x + Math.cos(ang) * r;
    const cz = dest.z + Math.sin(ang) * r;
    if (kind === 'rock') push(kind, cx, cz, 1.0, 0.45, 0.85);
    else if (kind === 'shrub') push(kind, cx, cz, 1.1, 0.52, 0.9);
    else push(kind, cx, cz, 1.35, 0, 0);
  }

  // Ziel-Feature am fernen Lichtungsrand. Bei der Felsnische rendert
  // das Inspectable-System Fels + Kristall selbst (inkl. Collider über
  // colliderRadius des Inspectables), daher hier kein eigenes Prop.
  if (spec.destination.kind !== 'rock-niche') {
    const feature = getHiddenSidePathFeaturePosition(spec);
    if (spec.destination.kind === 'overlook') {
      push('feature', feature.x, feature.z, 1.0, 0.42, 1.5);
    } else {
      push('feature', feature.x, feature.z, 0.85, 0.4, 3.4);
    }
  }

  return props;
}

/** Solide Collider aller Nebenwege eines Gebiets (für worldCollision). */
export function getHiddenSidePathColliders(areaId: AreaId): Array<{
  x: number;
  z: number;
  radius: number;
  height: number;
}> {
  const colliders: Array<{
    x: number;
    z: number;
    radius: number;
    height: number;
  }> = [];
  for (const spec of getHiddenSidePathsForArea(areaId)) {
    for (const prop of getHiddenSidePathProps(spec)) {
      if (prop.colliderRadius > 0) {
        colliders.push({
          x: prop.x,
          z: prop.z,
          radius: prop.colliderRadius,
          height: prop.colliderHeight,
        });
      }
    }
  }
  return colliders;
}

/** Abstand eines Punkts zur Pfad-Polylinie (inkl. Ziel-Lichtung). */
export function distanceToHiddenSidePath(
  spec: HiddenSidePathSpec,
  x: number,
  z: number,
): number {
  let best = Infinity;
  const pts = spec.waypoints;
  for (let s = 0; s < pts.length - 1; s++) {
    const a = pts[s];
    const b = pts[s + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz || 1;
    const t = Math.max(
      0,
      Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq),
    );
    const dx = x - (a.x + abx * t);
    const dz = z - (a.z + abz * t);
    best = Math.min(best, Math.hypot(dx, dz));
  }
  return best;
}
