/**
 * Gemeinsame Baum-Layouts der Szenerie (Paket E, Kollisions-Audit).
 *
 * Vorher standen diese Positionen nur in den Render-Komponenten
 * (ExpandedAreasScenery / NewWorldRegionsScenery), während
 * worldCollision.ts eine handgepflegte Teilmenge duplizierte:
 * - Erinnerungswald: alle 28 Bäume ohne Collider (Durchlaufen).
 * - Sonnenlichtung: nur die 7 inneren Birken, Außenring (6) fehlte,
 *   Radien 0,40–0,46 m bei sichtbarem Stammfuß ~0,26 m (unsichtbare
 *   Hindernisse).
 * - Flüsterbach: nur die 6 inneren Talbäume, Außenring (5) fehlte.
 *
 * Jetzt ist dies die einzige Quelle: Rendering und Kollision lesen
 * dieselben Specs, Collider-Radien leiten sich aus Stammradius ×
 * Wurzelanlauf der Geometrie ab (organicGeometries: generic
 * trunkRadius 0,24, birch 0,165, rootFlare 0,55 ⇒ Fußradius
 * trunkRadius × 1,55).
 */

export interface SceneryTreeSpec {
  x: number;
  z: number;
  scale: number;
  rotY: number;
  canopyColor: string;
  /** Collider-Radius am Stammfuß (sichtbare Geometrie, s. o.). */
  colliderRadius: number;
  /** Collider-Höhe für Kamera-Obstruktion. */
  colliderHeight: number;
}

const GENERIC_FOOT_RADIUS = 0.24 * 1.55; // 0,372
const BIRCH_FOOT_RADIUS = 0.165 * 1.55; // 0,256

function seededRand(seedStart: number) {
  let seed = seedStart;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/**
 * Erinnerungswald: 12 innere + 16 äußere Bäume, deterministisch
 * (identische Folge wie zuvor in MemoryForestScenery, Seed 4021 –
 * Positionen/Rotationen/Skalen unverändert).
 */
export const MEMORY_FOREST_TREES: readonly SceneryTreeSpec[] = (() => {
  const rand = seededRand(4021);
  const items: SceneryTreeSpec[] = [];
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2 + (rand() - 0.5) * 0.22;
    const radius = i < 12 ? 12.6 + rand() * 5.2 : 24.5 + rand() * 8.5;
    const scale = 0.94 + rand() * 0.56;
    const rotY = rand() * Math.PI * 2;
    const hueShift = rand();
    items.push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      scale,
      rotY,
      canopyColor: hueShift > 0.5 ? '#5e8f54' : '#6c9c5e',
      colliderRadius: GENERIC_FOOT_RADIUS * scale,
      colliderHeight: 3.6 * scale,
    });
  }
  return items;
})();

/** Sonnenlichtung: Birken (schlanke Birken-Geometrie, s. Renderer). */
export const SUNLIT_GLADE_BIRCHES: readonly SceneryTreeSpec[] = (
  [
    [-8.6, -5.4, 1.05, '#8bb863'],
    [-12.4, 3.8, 1.12, '#99c46c'],
    [-5.4, 11.8, 0.96, '#84b25d'],
    [6.2, 10.6, 1.14, '#92be67'],
    [5.8, -12.4, 1.04, '#8db965'],
    [-15.8, -11.2, 1.18, '#7ea85a'],
    [18.2, 7.4, 1.1, '#9ac56e'],
    // Outer forest boundary birches
    [-23.5, -14.2, 1.28, '#7aa456'],
    [-25.2, 12.6, 1.24, '#85b15e'],
    [2.8, -26.5, 1.32, '#88b461'],
    [25.6, -15.4, 1.28, '#95c16a'],
    [24.4, 16.8, 1.26, '#7da758'],
    [-4.6, 26.8, 1.3, '#89b562'],
  ] as Array<[number, number, number, string]>
).map(([x, z, scale, canopyColor]) => ({
  x,
  z,
  scale,
  canopyColor,
  rotY: ((x * 0.7 + z * 0.5) % (Math.PI * 2)) + Math.PI,
  colliderRadius: BIRCH_FOOT_RADIUS * scale,
  colliderHeight: 4.0 * scale,
}));

/** Flüsterbach: Talbäume (innen + äußere Rahmung). */
export const WHISPERING_BROOK_TREES: readonly SceneryTreeSpec[] = (
  [
    [-9.5, -7.8, 1.04, '#4e7c4a'],
    [-12.6, 7.2, 1.08, '#5a8a53'],
    [9.4, 7.6, 1.02, '#53824d'],
    [-4.8, -13.5, 1.12, '#4c7848'],
    [5.4, 14.2, 1.06, '#5e8f56'],
    [-16.2, -1.4, 1.14, '#54844f'],
    // Outer framing conifers & willows
    [-24.2, -15.6, 1.26, '#466f44'],
    [-26.5, 10.4, 1.22, '#4e7c4b'],
    [1.8, -26.4, 1.3, '#497345'],
    [24.8, 12.2, 1.24, '#53824d'],
    [-7.2, 26.2, 1.26, '#4b7647'],
  ] as Array<[number, number, number, string]>
).map(([x, z, scale, canopyColor], idx) => ({
  x,
  z,
  scale,
  canopyColor,
  rotY: idx * 0.95,
  colliderRadius: GENERIC_FOOT_RADIUS * scale,
  colliderHeight: 3.6 * scale,
}));
