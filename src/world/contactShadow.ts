/**
 * Reine Logik des Kontaktschatten-Systems (Paket D).
 *
 * Echte Schatten gibt es nur vom Directional-Light (eine 1024–2048er
 * Map über ±15–16 m, auf „Sparsam"/Software-GL gar keine). Kleine
 * Figuren, Tiere, Pflanzen und Deko wirken dadurch leicht
 * „schwebend", weil der schmale Bodenkontakt in der Shadow-Map
 * untergeht. Ein weicher, radial auslaufender Blob direkt unter dem
 * Objekt verankert es am Boden; er ersetzt den echten Schatten nicht,
 * sondern ergänzt ihn dort, wo die Map zu grob ist – und trägt die
 * Bodenhaftung allein, wenn Schatten deaktiviert sind (deshalb ist
 * die Opazität in der Low-Stufe höher, siehe graphics.ts).
 */

/**
 * Alpha-Profil der Blob-Textur: dunkler Kern (bis ~35 % Radius fast
 * voll), danach glatt (smoothstep) auf 0 am Rand. Kein harter
 * Kreisrand wie beim früheren Figuren-Schatten, kein gleichmäßig
 * grauer Fleck. `distance01` ist der normierte Abstand zur Mitte.
 */
export function contactShadowAlpha(distance01: number): number {
  if (!Number.isFinite(distance01) || distance01 >= 1) return 0;
  const d = Math.max(0, distance01);
  const t = Math.min(1, Math.max(0, (d - 0.32) / 0.68));
  const smooth = t * t * (3 - 2 * t);
  return Math.pow(1 - smooth, 1.35);
}

/**
 * Blob-Radius aus der Grundfläche eines Objekts: etwas größer als
 * die Standfläche (Schatten läuft seitlich aus), aber begrenzt,
 * damit große Deko keinen riesigen dunklen Teppich bekommt.
 */
export function contactShadowRadiusForFootprint(footprintRadius: number): number {
  const r = Number.isFinite(footprintRadius) ? footprintRadius : 0.4;
  return Math.min(1.05, Math.max(0.16, r * 1.18));
}

/**
 * Blob-Radius einer Pflanze aus dem Wachstumsfortschritt (0–1):
 * Keimlinge bekommen nur einen kleinen Kontaktfleck, ausgewachsene
 * Pflanzen einen, der Blattwerk-Umriss andeutet, ohne zu dominieren.
 */
export function contactShadowRadiusForPlant(growthProgress: number): number {
  const p = Number.isFinite(growthProgress)
    ? Math.min(1, Math.max(0, growthProgress))
    : 0;
  return 0.14 + p * 0.24;
}

/**
 * Skalierung/Opazität eines Blobs unter einem springenden Objekt:
 * höher = kleiner und blasser (Licht streut), am Boden voll.
 * Ersetzt die frühere Ad-hoc-Formel der Spielfigur.
 */
export function airborneContactShadow(airHeight: number): {
  scale: number;
  opacityFactor: number;
} {
  const h = Number.isFinite(airHeight) ? Math.max(0, airHeight) : 0;
  const scale = Math.min(1, Math.max(0.5, 1 - h * 0.3));
  return { scale, opacityFactor: scale * scale };
}
