/**
 * Staffel-Gate für den Weltwechsel: Sekundäre Layer (Kulissen,
 * Ambient-Details, Sammel-Spots …) mounten erst N Frames nach dem
 * Wechsel statt alle im selben Frame wie die Hauptszenerie.
 *
 * Vorher baute ein einziger React-Commit die komplette neue Welt
 * synchron (alle useMemo-Geometrien aller Layer in einem Frame) –
 * der lange Frame war der sichtbare Hänger, auch wenn danach
 * alles flüssig lief. Mit Staffelung bleibt die schwere Arbeit
 * dieselbe, verteilt sich aber über wenige Frames; die
 * Hauptszenerie und alle Interaktions-Layer sind sofort da, die
 * gestaffelten Gruppen erscheinen 2–4 Frames später (während der
 * Teleport-Überblendung bzw. unmittelbar nach Portalwechsel).
 * Keine Detailreduktion: Nach der Staffelung ist die Szene exakt
 * dieselbe wie vorher.
 */
export interface StaggerGate {
  /** true, sobald die Warte-Frames vergangen sind (bleibt dann true). */
  readonly open: boolean;
  /** Einen Frame weiterzählen; gibt den neuen Zustand zurück. */
  tick(): boolean;
}

export function createStaggerGate(delayFrames: number): StaggerGate {
  let remaining = Math.max(0, Math.floor(delayFrames));
  return {
    get open() {
      return remaining <= 0;
    },
    tick() {
      if (remaining > 0) remaining -= 1;
      return remaining <= 0;
    },
  };
}
