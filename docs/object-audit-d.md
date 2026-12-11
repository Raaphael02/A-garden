# Paket D – Globaler Objekt-Audit & Modell-Ersatz

Stand: Paket D (Objekt-Audit). **Methode: Code-Lektüre aller
Welt-/Szenen-Dateien + datengetriebene Platzierungs-Analyse
(Abstände, Geländehöhen an Bein-/Sockelpunkten, Katalog↔Renderer-
Abdeckung) + Unit-Tests. Kein visueller/akustischer Check im
laufenden Spiel, keine Geräte-/FPS-Messung.** Alle „schwebt/wirkt"-
Aussagen sind aus Geometrie- und Geländewerten abgeleitet.

Nicht angefasst (andere Pakete): Spielfigur (A), Steine (B),
globale Kollisionsarchitektur (C), globale Materialien (E).
Lokale Datenkorrekturen sind unten exakt gelistet.

## Geprüfte Kategorien (alle 9 Areas + Hausinneres)

Bäume/Büsche/Pflanzen/Blumen (MeadowTree, MeadowFoliage,
MeadowPerimeterScenery, sceneryTreeLayout, FlowerPlant3D,
plantCatalog), Gebäude/Wände/Türen/Dächer/Fenster (GardenHouseScene,
GardenHouseInterior, Gewächshaus/Baumhaus in ExpandedAreasScenery,
architectureDetail), Möbel/Betten/Stühle/Kissen/Deko
(GardenHouseInterior, DecorationItem3D + decorationCatalog,
QualityProps), Brücken/Treppen/Boote/Konstruktionen
(Flüsterbach- + Glade-Brücke, Baumhaus-Treppe, RowboatProp,
Wasserrad, Pulley-Hoist), Tiere (GardenPet3D 5 Arten,
MeadowWildlife, AmbientFauna, animalDetail), interaktive Objekte
(worldInteractionCatalog: 83 Objekte – Lichter, Öffner, Mechanismen,
Sitze, Sammelstellen, Pickups, Inspectables),
Ruinen/Monumente (monumentRuins, OuterWorldScenery,
SpecialContentsLayer).

Ergebnis der Abdeckungsprüfung: Alle 18 Dekorationen und alle
Katalog-Kinds haben einen Renderer-Zweig, keine doppelten IDs,
keine unbeabsichtigt unsichtbaren Objekte (alle `visible={false}`
sind Hitboxen oder per Ref geschaltete Nacht-/LOD-Objekte).
Layout-Daten (Bäume, Büsche, Vogelhäuser, Sträucher) sind bis auf
die unten genannten Fälle überlappungsfrei.

## Fehlerliste nach Schwere

### Hoch – behoben

| # | Fehler | Ursache | Fix |
| --- | --- | --- | --- |
| H1 | Rückenlehne aller 5 Expanded-Bänke schwebte ohne Pfosten 3 cm über den Armlehnen; Sitz/Lehne je eine Massivplatte | Alt-Modell in `ExpandedAreasDecorations` | Neue `SlattedBenchModel`-Konstruktion (Beine, Zargen, gefugte Latten, Rückenpfosten Boden→über oberste Latte, abgestützte Armlehnen), Sitzhöhe unverändert |
| H2 | Laternen durchdrangen Mechanismus-Modelle: `lan-star-1` im Runensäulen-Sockel (d=0,28 m, Sockel r=0,5), `lan-grove-1/2` an Harmoniekristallen (0,28/0,45 m), `lan-evening-2` im Lavendelbeet (0,45 m) | Positionen doppelt gepflegt, nie gegeneinander geprüft | 4 Laternen um 0,8–0,9 m auf freie flache Positionen versetzt (Abstand ≥1,15 m, Collider folgt aus Layout), Regressionstest |
| H3 | Bankbeine schwebten am Hang bis 14 cm (Flüsterbach-Bank Δh=0,42 m, Sonnenlichtung Δh=0,39 m über der Standfläche), Gegenseite sank ein | Bank waagerecht auf Mittelhöhe gesetzt | Steinpad-Fundamente je Bein bis unter die lokale Geländehöhe (`footingForGroundRelY`), per Test gegen Terrain geprüft |
| H4 | Alle 7 Sammelstellen dasselbe Modell: brauner Topf + 3 grüne Kugeln + Farbkugel; „Kleefleck"/„Kamillenfeld"/„Bachminze" standen im Topf, Art nur an Blütenfarbe erkennbar | Einheits-Fallback in `InteractiveGatherProp` | Art-eigene Beete (`GatherSpotModel`): Lavendel-/Kamille-Geometrie, Farn, Klee-/Minzblattcluster, Beerenstrauch mit Leuchtbeeren, Orchideen-Schale mit Blattfächer/Stängeln; Erntereife-Anzeige erhalten |
| H5 | Talblick-Bank: Sitzpunkt auf Plattenmitte statt Sitzfläche → Figur schwebte 4,5 cm; Sitz eine Massivplatte | `seatY: overlookY + 0.28` an der Sitzflächen-Konvention vorbei | `SEAT_SURFACE_Y.overlookBench` + `getSitRootYForSurface`, Lattenbank |

### Mittel – behoben (sichtbar schwächste Modelle ersetzt)

| # | Alt-Modell | Ersatz |
| --- | --- | --- |
| M1 | Picknickkorb = Box + Torus (Pickup + Picknickplatz) | Geflochtener Korb: Weidenbänder, Staken, geteilter Deckel, Lederriemen, gebogener Griff (`WickerBasketModel`) |
| M2 | Messinglaterne (Pickup) = leuchtender Zylinder + Kegel | Rahmen-Laterne: Bodenwanne, Eckstreben, gebauchtes Glas, Flamme, Deckel, Tragering |
| M3 | Teekanne = Kugel (Picknick, Tee-Ecke, Expanded-Tee-Tische, Baumhaus) | Lathe-Körper mit Tülle, Henkel, Deckelknauf, Goldrand (`TeapotModel`); Tassen als Lathe mit Untertasse/Henkel |
| M4 | Mondspiegel-Becken + Bachufer-Marker = 0,68-m-Zylinder mit Leuchtkugel, kein Wasser | Steinbecken mit Wasserfläche, Wellenringen (aktiv aufleuchtend), Mondscheibe/Silberrand bzw. Moosrand (`ShoreBasinModel`) |
| M5 | Tee-Bänke erste Wiese = Sitzplatte auf Wangen („curved" stimmte nicht), Tee-Tisch = Zylinderständer | Lattenbänke (Sitzhöhe unverändert), gedrechselter Tischfuß mit Profilkante |
| M6 | Gießkanne/Sprüher = Zylinder + Rohr; Schriftrolle = Zylinder + Band | Lathe-Körper mit Brausekopf bzw. Sprühkopf/Pumpenknopf; Rolle mit Windungen, Endstäben, Knäufen, Wachssiegel |
| M7 | Jungbaum (Deko) = gerader Zylinder trotz „curved"-Kommentar + Zylinderäste; Hortensienköpfe = glatte Kugeln | Gebogener verjüngter Stamm mit Wurzelanlauf + 3 verjüngte Äste; Blütenköpfe als organische Loben mit Einzelblüten |
| M8 | Laternen-Sockel schwebte am Bachufer-Hang über tieferem Gelände | Steinring-Verlängerung bis unter tiefste Geländehöhe am Fuß (alle Expanded-Laternen) |

### Niedrig – dokumentiert, nicht behoben

- Erinnerungswald: zwei Bäume stehen 1,99 m auseinander (Kronen
  berühren sich, Stämme nicht) – wirkt als Baumgruppe, kein Fehler.
- `EXPANDED_AREA_FENCES` ist leer (bewusst: offene Landschaften
  ohne Zäune), Renderer-Zweig bleibt als toter Pfad bestehen.
- Viele Einzel-Materialien ohne `map` in Szenerie-Dateien
  (Paket E), ~135 `transparent`-Stellen mit Sortier-Risiko –
  visuell zu prüfen.
- Sitz-Yaw der Talblick-Bank (-2,2) gegenüber Bank-Rotation (0,35)
  aus dem Code nicht eindeutig als falsch belegbar – im Spiel prüfen.

## Nicht ersetzt (geprüft, Qualität ausreichend oder fremdes Paket)

Haus/Gewächshaus/Baumhaus/Brücken/Wasserrad/Pulley (detaillierte
Konstruktionen aus Vorpaketen), Tiere (5 Haustier-Arten mit
Detail-Meshes, Vögel/Schmetterlinge/Libellen/Eule/Fledermäuse/
Schnecken), Bäume der Szenerie (skulptierte Stämme/Kronen,
Birken-Art), Blumen (Morphologien je Art), Ruinen/Monumente/
Pavillon (Varianten je Welt), QualityProps, Gartenbank erste
Wiese (geschwungene Wangen), Sitz-Bänke des Katalogs (Latten),
Teleskop (Paket C), Steine (Paket B), Spielfigur (Paket A).
Nicht jede Klein-Deko (Surprises/CustomMoments/BotanicalGather)
wurde ersetzt – diese Modelle sind klein, aber mehrteilig und
konsistent; der größte sichtbare Gewinn lag bei den oben
genannten Objekten.

## Lokale Datenkorrekturen (exakt)

- `expandedAreaPropLayout.ts`: `lan-evening-2` (6,8,-2,6)→(7,6,-2,6);
  `lan-star-1` (5,2,5,2)→(4,4,4,8); `lan-grove-1` (4,6,3,2)→(3,8,2,8);
  `lan-grove-2` (-5,4,-1,8)→(-5,4,-1,0). Collider folgen dem Layout.
- `placementGeometry.ts`: `SEAT_SURFACE_Y.overlookBench = 0.34`
  ergänzt (Sitzhöhe der Talblick-Bank, vorher hartkodiert falsch).
- Keine Spielstand-/Save-Schema-Änderung, keine ID-Änderung,
  Fußabdrücke und Sitzflächenhöhen der Ersatzmodelle = Alt-Modelle.

## Tests

Neu: `objectAuditSpecs.test.ts` (Bank-Konstruktion: Sitzhöhe,
Pfosten tragen Lehne, Armlehnen abgestützt; Fundamenttiefe;
Lathe-Profile; Korb-Geflecht; Sammelstellen-Layouts je Art) und
`objectAuditPlacement.test.ts` (keine Durchdringung Deko↔Katalog
≥0,55 m, Katalog intern ≥0,45 m, keine Doppel-IDs, Bankfundamente
gegen echtes Terrain, Bäume↔Props, Katalog↔Renderer-Abdeckung).
