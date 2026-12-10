# Visuelle Fehlerjagd (Paket E)

Methode: Code-Analyse + Nachrechnung der Geometrie gegen
`getAreaHeight` / `getFirstMeadowHeight` und die Wasserhöhen
(Bach/Pool −0,18, Teich −0,16). **Keine visuelle Prüfung im Browser** —
alle Angaben sind gerechnete Werte; die Sichtprüfung bleibt offen.

Konvention, die mehreren Fehlern zugrunde lag: three.js `rotationY`
bildet lokales +x auf Welt `(cos, −sin)` und lokales +z auf `(sin, cos)`
ab. Mehrere Stellen rechneten gespiegelt (`(cos, +sin)`).

## Von Raphael gemeldet

### 1. Brücke Wiese 1 (first-meadow) steckt im Boden

- **Ort:** Glade-Brücke bei (14,0 | −10,8), `rotY = 0,62`,
  `getFirstMeadowGladeBridgeDeckY` in `src/world/terrainMath.ts`.
- **Ursache:** Die Endpunkt-Weltpositionen für die Uferhöhen waren in z
  gespiegelt. Dadurch wurde die Höhe der falschen Hangseite verwendet:
  Ostende Deck 0,538 vs. Gelände 0,903 (**−0,365 m unter Gelände**),
  Westende 0,459 vs. 0,158 (+0,30 m schwebend).
- **Korrektur:** z-Vorzeichen der Endpunkte korrigiert. Jetzt beide Enden
  +0,015 m über Gelände, Deckmitte 0,886 (Gelände 0,576), Deck über die
  ganze Spannweite über Gelände. Begehbarkeit (Charakter-Lokaltransform,
  Geländer-OBBs) war bereits korrekt und bleibt unverändert.
- Zusätzlich entfernt: flache „Farn-Senken“-Scheibe unter der Brücke
  (`deckY(0) − 0,52`, r = 1,75) lag in der Mitte unter dem Gelände und
  schnitt an den Rändern durch den Hang.

### 2. Flüsterbach: zufälliger Stein vor dem Wasserrad

- **Ort:** Ufer-Kiesel-Scatter in `NewWorldRegionsScenery`
  (Seed 7249), Wasserrad bei (−5,8 | −2,85), Schleusenpfosten
  (−5,8 | −1,13).
- **Ursache:** Die alte Brücken-Freihaltung schob Kiesel nach
  x ∈ [−5,5, −4,1] / [4,1, 5,5] — also eine Häufung großer Steine direkt
  vor dem Wasserrad und um den Schleusenpfosten; ein Stein (Skala 1,53)
  saß exakt auf dem Pfosten (−5,78 | −1,05), weitere am Südufer
  (−5,28 | −4,04), (−4,81 | −4,08), (−6,02 | −4,25) usw.
- **Korrektur:** Platzierung nach `src/world/areas/brookPebbleLayout.ts`
  extrahiert (testbar) mit Freihaltezonen: Wasserrad-Struktur
  (r < 2,35 um Radmitte), rotierter Brücken-Footprint, Trittsteine,
  Ruderboot. Mindestabstand zum Rad jetzt 2,47 m. Die Kiesel-Sequenz
  ändert sich dadurch (deterministisch, gleicher Seed).

### 3. Brückenposition am Flüsterbach falsch

- **Ort:** `WHISPERING_BROOK_BRIDGE_CENTER = (0 | −0,45)`, Achse entlang
  +x, `terrainMath.ts` + alle Verbraucher.
- **Ursache:** Die Bachmitte bei x = 0 liegt bei z = −0,81, die
  Fließrichtung hat dort die Steigung dz/dx ≈ 0,44. Die Brücke lag
  also versetzt und ihre Längsachse lief annähernd **parallel zum
  Bach** statt quer: beide Deckenden blieben im eingegrabenen Kanal
  (Kanalabstand 1,55 bzw. 0,93), Ostende Deck −0,363 **unter der
  Wasseroberfläche** (−0,18), Westende −0,130 knapp darüber.
- **Korrektur:** Zentrum auf die Bachmitte (0 | −0,81), neue Konstante
  `WHISPERING_BROOK_BRIDGE_ROT_Y = atan2(1, 0,44) ≈ 1,156` (Achse
  senkrecht zur Fließrichtung). Helfer
  `getWhisperingBrookBridgeWorldPoint` / `…BridgeLocal` in
  `terrainMath.ts`; alle Verbraucher umgestellt: Deckhöhe, Walk-Surface,
  Geländer-OBBs + `onBridgeSpan` (`worldCollision.ts`),
  Placement-Validierung, Brückengruppe + Lichterketten
  (Rendering), Papierboot-Pfahl-Obstacles (`paperBoatState.ts`).
  Ergebnis: Widerlager bei (−1,27 | 2,07) und (1,27 | −3,69),
  Kanalabstand 3,15, Gelände −0,006 / +0,005 (trocken), Deckenden
  +0,04 m darüber, Deckmitte 0,599 (0,78 m über Wasser).

### 4. Einfach ein Stock im Wasser des Flüsterbachs

- **Ort:** Vertäutes Ruderboot `seat-wb-boat` bei (5,4 | 1,35),
  `worldInteractionCatalog.ts` + `WorldThemedDecorAndInteractions.tsx`.
- **Ursache:** Die Bootsgruppe wurde auf Kanalsohlenhöhe platziert
  (`getAreaHeight` = −0,46). Der Rumpf (Oberkante −0,28) lag komplett
  unter Wasser (−0,18); sichtbar blieben nur der senkrechte Stegpfosten
  und das **senkrecht stehende Ruder** (1,55 m Zylinder ohne
  Liege-Rotation) — der „Stock“. Auch die Sitzhöhe lag unter Wasser.
- **Korrektur:** `absoluteY: −0,18` (Wasseroberfläche) im Katalog,
  Ruder flach längs im Rumpf, Vertäupfosten bis in die Kanalsohle
  verlängert. Sitzhöhe jetzt −0,10. Hinweis: Bei dynamischem Pegel
  (−0,07…+0,09) bleibt der Rumpf über Wasser; das Boot folgt dem Pegel
  nicht aktiv (nur Schaukel-Animation).

### 5. Zufällige Kiste ohne Kollision auf Wiese 1

- **Ort:** Zweite Schubkarre/Kiste bei (7,2 | 2,8) in
  `WorldAmbientThemedProps.tsx` (Box 0,58 × 0,28 × 0,85).
- **Ursache:** Kein Eintrag in `FIRST_MEADOW_STATIC_COLLIDERS`
  (die Cottage-Schubkarre bei (−12,35 | −6,1) hatte einen).
- **Korrektur:** Position als `FIRST_MEADOW_EAST_WHEELBARROW` in
  `firstMeadowPropLayout.ts` zentralisiert (Rendering + Collider aus
  derselben Konstante), Collider r = 0,52 ergänzt. Prop bleibt erhalten.

## Systematisch zusätzlich gefunden und korrigiert

| # | Ort | Fehler (gerechnet) | Korrektur |
|---|-----|--------------------|-----------|
| 6 | Holzstapel Ostwand Cottage | Zwei Kopien (MeadowPerimeter (−6,32\|−7,45) und WorldAmbient (−6,10\|−7,15), Zentren 0,37 m auseinander → Durchdringung | WorldAmbient-Kopie entfernt, Collider für verbleibendes Regal ergänzt |
| 7 | Wasser-touch-Marker `mech-wb-touch` (−1,8\|−0,43) | Gelände −0,36, Markeroberkante unter Wasser | ans Ufer versetzt (Offset +1,85 statt +1,15, Gelände −0,11) |
| 8 | Fels-Scatter `ExpandedAreasDecorations` (Bach) | Kein Kanal-Ausschluss (anders als Gras/Blumen): Fels bei (−9,4\|−4,84), Kanalabstand 1,71 | Ausschluss Kanal/Trittsteine/Pool wie bei den anderen Scatters |
| 9 | Moos-Scatter `ExpandedAreasDecorations` | Kein Wasser-Ausschluss: Kissen bei (12,2\|−6,35) und (−4,21\|−2,18) auf Kanalsohle −0,46 (unter Wasser), eines im Wasserfallbecken (13,07\|−16,11) | Ausschlüsse Bach/Pool, zusätzlich Secret-Grove-Quelle, Star-Garden-Becken, Treehouse-Deck |
| 10 | Tuft-Scatter `WorldAmbientThemedProps` (Bach) | Ausschluss nur `\|z − streamZ(x)\|` (Westkanal-Formel): Tufts bei (12,48\|−8,33) Kanalabstand 0,63 und (13,55\|−4,64) im Ost-Auslauf | Ausschluss über `getWhisperingBrookChannelMetrics` + Pool |
| 11 | Split-Rail-Zäune Wiese 1 | Keine Kollision, durchlaufbar | OBB-Collider aus `FIRST_MEADOW_FENCES` |
| 12 | Tee-Ecke Wiese 1 | Bänke und Lichterketten-Pfosten ohne Kollision | Kreis-Collider aus Lokal→Welt-Transform |
| 13 | Süd-Torpfosten (±3,4\|24,2), Porch-Töpfe | Ohne Kollision | Kreis-Collider ergänzt |
| 14 | Ambient-Props andere Gebiete | Ruinenbogen-Säulen (Memory Forest), Amphoren + Trockengestell (Evening Field), Eulen-Totem (Treehouse), Kristall-Aufschlüsse (Star Garden), Ruinensäulen (Secret Grove), Trockensteinmauern (Sunlit Glade) ohne Kollision | Collider in `worldCollision.ts` (`AMBIENT_PROP_CIRCLES`, Mauer-OBBs) |
| 15 | Fels-/Pilz-Sub-Offsets `MeadowPerimeterScenery` | Lokal→Welt-Transform gespiegelt (gleiche Fehlerklasse wie Nr. 1, kleine Offsets) | Vorzeichen korrigiert |

Geprüft und für korrekt befunden (keine Änderung): Gartenweg-Ribbons
(Höhen je Vertex aus Gelände, polygonOffset gegen Z-Fighting),
Trittsteine Flüsterbach, Bank/Tisch-Seitenzeichen der Expanded Areas,
Tee-Bank-Sitztransform, OuterWorld-Scatter (Stream-Ausschluss,
r ≥ 25), Katalog-Props aller Gebiete gegen Kanal/Teich (außer Nr. 4/7),
MagicDetailsLayer (Y aus Gelände).

## Tests

Neu: `src/world/visualBugfixes.test.ts` (15 Tests) — Deckenden vs.
Gelände an echten Weltpositionen, Brückenachse senkrecht zur
Fließrichtung, Widerlager trocken, Walk-Surface, Kiesel-Freihaltung,
Boot-/Marker-Höhen, Kollision der Kiste und weiterer Props.
Scatter-Ausschlüsse Nr. 8–10 sind inline in den Komponenten und nicht
direkt unit-testbar; sie folgen demselben Muster wie die bestehenden
Gras-/Blumen-Ausschlüsse und wurden per Seed-Nachrechnung verifiziert.

## Offen / unsicher

- Keine visuelle Prüfung möglich: Brückenoptik nach Drehung,
  Widerlager-Anschluss ans Ufer, Bootlage und Kieselverteilung bitte
  im Spiel ansehen.
- Ob die „Kiste“ (Nr. 5) genau die Schubkarre bei (7,2 | 2,8) war, ist
  nicht sicher; sie war das einzige kistenförmige Prop ohne Kollision
  auf Wiese 1. Alternativ wäre Entfernen statt Collider möglich.
- Der „Stein vor dem Wasserrad“ (Nr. 2) ist als Kiesel-Häufung
  interpretiert; falls ein einzelner großer Fels gemeint war, bitte
  Position nachreichen.
- Ruderboot folgt dem dynamischen Wasserpegel nicht (statisch −0,18).
