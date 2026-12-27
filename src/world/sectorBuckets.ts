/**
 * Quadranten-Split für instanzierte Ring-/Flächen-Verteilungen
 * (Perf-Pass 3, Paket A).
 *
 * Problem: Ein InstancedMesh, dessen Instanzen einen Ring um den
 * Weltursprung bilden (Horizontwald 27–85 m, Perimeter-Bäume),
 * hat eine Bounding-Sphere mit Radius ~Ringradius um den Ursprung.
 * Frustum-Culling greift damit nie — weder im Haupt-Pass (Bäume
 * hinter der Kamera werden gezeichnet) noch im Schatten-Pass
 * (alle 84 Horizontbäume landen in der ±15-m-Schattenkarte um die
 * Spielfigur, obwohl keiner darin steht; gemessen 27.12.2026:
 * Low 903.523 Dreiecke bei 269 Calls, High 2,19 Mio.).
 *
 * Lösung: Instanzen zusätzlich nach Welt-Quadrant (Vorzeichen von
 * x/z) in getrennte InstancedMeshes teilen. Jede Quadrant-Sphere
 * ist deutlich kleiner, Culling verwirft die abgewandte Hälfte im
 * Haupt-Pass und drei Viertel im Schatten-Pass. Preis: bis zu 4×
 * Draw-Calls für die geteilte Ebene (z. B. 9 → 36 bei den
 * Horizontbäumen) — gegen hunderttausende gesparte Dreiecke.
 * Bildidentisch: gleiche Instanzen, Matrizen und Farben.
 */

export const SECTOR_COUNT = 4;

/** Quadrant 0..3 aus den Vorzeichen von x und z. */
export function sectorIndexFor(x: number, z: number): number {
  return (x >= 0 ? 1 : 0) | (z >= 0 ? 2 : 0);
}

/**
 * Teilt Platzierungen in {@link SECTOR_COUNT} Quadranten-Listen.
 * Reihenfolge innerhalb eines Quadranten bleibt erhalten.
 */
export function splitBySector<T extends { x: number; z: number }>(
  items: ReadonlyArray<T>,
): T[][] {
  const sectors: T[][] = Array.from({ length: SECTOR_COUNT }, () => []);
  for (const item of items) {
    sectors[sectorIndexFor(item.x, item.z)].push(item);
  }
  return sectors;
}
