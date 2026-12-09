import type { AreaId } from '../storage/saveSchema';
import { isInsideGardenHouse } from './gardenHouseLayout';

/**
 * Schutzräume gegen Regen/Bodennebel: Gewächshaus (Glasradius um den
 * Ursprung, von `GreenhouseScenery` mitbenutzt) und Gartenhaus auf der
 * ersten Wiese. Partikel, deren Position geschützt ist, werden nicht
 * gerendert – Regen fällt damit nicht mehr durch Dach/Glas, bleibt
 * aber von innen durch Fenster/Glas draußen sichtbar.
 */
export const GREENHOUSE_RADIUS = 8.25;

export function isShelteredFromRain(
  areaId: AreaId,
  x: number,
  z: number,
): boolean {
  if (areaId === 'greenhouse') {
    return Math.hypot(x, z) <= GREENHOUSE_RADIUS;
  }
  if (areaId === 'first-meadow') {
    // Kleine Marge für den Dachüberstand.
    return isInsideGardenHouse(x, z, 0.1);
  }
  return false;
}

/**
 * Wrapt eine Koordinate in das Feld `[center-half, center+half]`,
 * damit Partikelfelder der Spielfigur folgen statt am Ursprung zu
 * kleben (Randorte hatten sonst keinen lokalen Regen).
 */
export function wrapFieldCoordinate(
  value: number,
  center: number,
  half: number,
): number {
  if (!Number.isFinite(value) || half <= 0) return center;
  const span = half * 2;
  let offset = (value - center) % span;
  if (offset > half) offset -= span;
  if (offset < -half) offset += span;
  return center + offset;
}
