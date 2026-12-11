import type { DecorationRecord } from '../storage/saveSchema';

/**
 * Lichtbudget für platzierbare Deko (Paket E: Performance/Beleuchtung).
 *
 * Vorher erzeugte JEDE platzierte Gartenlaterne und jeder Fairy-Bogen
 * ein eigenes PointLight. PointLights kosten in three.js nicht pro
 * Lichtquelle lokal, sondern pro Fragment aller beleuchteten
 * Materialien (Forward-Rendering): Zehn Laternen verteuern die ganze
 * Szene, und jede Änderung der Lichtanzahl kompiliert alle
 * Shader-Programme neu (sichtbarer Hitch, besonders auf Android).
 *
 * Deshalb bekommen nur die nächsten `MAX_DECORATION_POINT_LIGHTS`
 * lichtragenden Deko-Stücke ein echtes PointLight; alle weiteren
 * leuchten weiterhin über Emissive + Halo-Sprite (nachts praktisch
 * gleicher Eindruck, nur ohne Lichtwurf auf den Boden). Die Auswahl
 * wird beim Betreten der Area bzw. bei Deko-Änderungen aus der
 * Spielerposition berechnet und bleibt dann stabil – kein
 * Umschalten pro Frame, also keine Shader-Rekompilierung beim Laufen.
 */
export const MAX_DECORATION_POINT_LIGHTS = 4;

/** Deko-Typen, deren Modell ein PointLight enthält. */
export const LIGHT_BEARING_DECORATION_IDS: ReadonlySet<string> = new Set([
  'garden-lantern',
  'fairy-arch-trellis',
]);

export function isLightBearingDecoration(itemId: string): boolean {
  return LIGHT_BEARING_DECORATION_IDS.has(itemId);
}

/**
 * IDs der Deko-Stücke, die ein echtes PointLight bekommen: die
 * nächsten `cap` lichtragenden Stücke zum Ursprung (Spielerposition
 * beim Betreten). Gleichstände werden über die ID stabil sortiert,
 * damit die Auswahl deterministisch ist.
 */
export function selectDecorationLightIds(
  decorations: readonly DecorationRecord[],
  origin: { x: number; z: number },
  cap: number = MAX_DECORATION_POINT_LIGHTS,
): ReadonlySet<string> {
  if (cap <= 0) return new Set();
  const candidates = decorations
    .filter((deco) => isLightBearingDecoration(deco.itemId))
    .map((deco) => ({
      id: deco.id,
      distSq:
        (deco.position[0] - origin.x) ** 2 + (deco.position[2] - origin.z) ** 2,
    }))
    .sort((a, b) => a.distSq - b.distSq || a.id.localeCompare(b.id));
  return new Set(candidates.slice(0, cap).map((c) => c.id));
}
