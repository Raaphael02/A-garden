/**
 * Schatten-/Main-Aufteilung der Draw Calls fürs Overlay
 * (Perf-Pass 5, Paket B).
 *
 * Die Roh-Schätzung (perfMode.estimateShadowDrawCalls) ist die
 * Differenz zweier Frames mit/ohne Schatten-Update. Die beiden
 * Frames können aus verschiedenen Gebieten/Kamerapositionen
 * stammen (Wechsel, Batch-Merge-Fortschritt) — im Export stand
 * „277 Calls, Schatten ~450, Main ~0": Die Differenz war größer
 * als die aktuelle Gesamtzahl. Eine Schätzung, die nicht zur
 * Gesamtzahl passt, ist keine Zahl, sondern unbekannt: Sie wird
 * hier verworfen statt geklemmt vorgetäuscht. Summe aus Schatten
 * + Main ist damit immer exakt die Gesamtzahl oder die
 * Aufteilung fehlt ehrlich.
 */
export interface DrawCallSplit {
  shadow: number;
  main: number;
}

export function sanitizeDrawCallSplit(
  totalDrawCalls: number,
  shadowEstimate: number,
): DrawCallSplit | null {
  if (!Number.isFinite(totalDrawCalls) || totalDrawCalls <= 0) return null;
  if (!Number.isFinite(shadowEstimate) || shadowEstimate < 0) return null;
  // Schatten kann nie alle Calls sein (Himmel/Terrain zeichnen
  // immer im Main-Pass) und nie mehr als die Gesamtzahl.
  if (shadowEstimate >= totalDrawCalls) return null;
  return {
    shadow: Math.round(shadowEstimate),
    main: Math.round(totalDrawCalls - shadowEstimate),
  };
}
