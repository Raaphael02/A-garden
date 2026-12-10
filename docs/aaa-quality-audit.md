# AAA-Qualitäts-Audit aller Areas (Paket D)

Stand: Paket D (Beleuchtung, weiße Oberflächen, Spinnweben,
Qualitätskontrolle). **Methode: reine Code-Lektüre** von
`areasCatalog`, den Szenerie-/Dekorations-Layern, Terrain,
Material-/Textur-System und den Licht-Pfaden. **Nichts davon ist
visuell im laufenden Spiel geprüft** – alle Aussagen über
„wirkt/erscheint" sind aus Geometrie-, Material- und
Intensitätswerten abgeleitet und müssen im Spiel gegengeprüft
werden. Keine FPS-/Geräte-Messung (siehe `docs/performance.md`).

Kategorien: **M** Modelle, **V** Vegetation, **A** Architektur,
**Mat** Materialien, **L** Beleuchtung, **D** Details,
**G** Geometriefehler/-risiken.

Zuordnung: Paket D hat Beleuchtung/Postprocessing/Spinnweben
bearbeitet (Abschnitte 2–3). Tier-, Baum- und Gebäude-Dateien
gehören laut Aufgabenstellung anderen Paketen; ob diese die hier
genannten Punkte bereits abdecken, konnte aus dieser Arbeitskopie
nicht verifiziert werden – sie sind als „anderes Paket / offen"
markiert, nicht als erledigt.

## 1. Globale Befunde (alle Areas)

| Kategorie | Befund aus dem Code | Einschätzung |
| --- | --- | --- |
| M/G | Szenerie besteht überwiegend aus Primitiven: im gesamten `src` ca. 323 Box-, 233 Sphere-, 282 Cylinder-Geometrie-Stellen (grep, inkl. Schleifen-Instanzen). Organische Gegengewichte existieren (`organicGeometries`: skulptierte Stämme/Kronen, Felsen, Farne, Gras), werden aber nicht überall genutzt (z. B. Baumhaus-Eiche aus Zylindern, Schrein/Säulen aus Boxen). | Größtes AAA-Hindernis: Silhouetten-Konsistenz. Anderes Paket / offen. |
| V | Vegetation ist stark instanziiert (Gras, Blumen, Farne, Lavendel), aber Verteilungsmuster sind oft Ringe/Radien um das Zentrum (z. B. Erinnerungswald-Bäume r≈12,6–33, Farne r≈10,8–16,6; Abendfeld-Lavendel r≈10,5–25). Zentren wirken dadurch leerer als Ränder. | Dichte-Gradienten statt Ringe wären natürlicher. Offen. |
| Mat | 12 prozedurale Texturarten (wood/shingle/stone/bark/plaster/foliage/fur/meadow/moss/earth/metal/water-normal) mit Normal/Roughness/AO. Aber: ca. 819 JSX-`meshStandardMaterial`- und 188 `meshPhysicalMaterial`-Stellen, viele ohne `map` (nur Farbe+Roughness). Sheen/Clearcoat an vielen Stellen erhöht Shader-Kosten und Weiß-Glanz. | Material-Bibliothek statt Einzel-Materialien; Albedo-Deckel für Weiß (s. u.). Offen. |
| Mat/L | 35 Stellen mit `#ffffff` (teils Vertex-Colors-Träger, teils echte Weißflächen), dazu viele `#fff…`-Töne. Reines Weiß als Albedo ist physikalisch zu hell (real ≤ ~0,9) und verliert zuerst Texturzeichnung. Paket D hat Licht/Bloom so kalibriert, dass diffuses Weiß nicht mehr blüht/ausbrennt; die Albedo-Werte selbst liegen in fremden Dateien. | Empfehlung an andere Pakete: Weiß-Albedo auf ~`#f2efe8` deckeln, Sheen auf Federn/Stoff begrenzen. |
| L | Ein Key-Light (Sonne/Mond, Schatten ±20 m), Hemisphere-Fill, schattenloses Rim-Light, RoomEnvironment-IBL, dazu pro Area 0–2 Point-Lights (Laternen/Haus/Schrein). Kein echtes GI/AO außer Textur-AO und Schatten. Innenräume (Haus, Gewächshaus) teilen sich das Außenlicht + 1–2 Point-Lights. | Paket D kalibriert (Abschnitt 2). Strukturell bleibt es ein stilisiertes Lichtmodell. |
| D | Viele liebevolle Einzel-Details (Vogelhäuser, Laternen, Bänke, Tee-Tische, Ruinen, Trockengestell), aber dieselben Prop-Sets wiederholen sich über Areas (`expandedAreaPropLayout`: Bänke/Vogelhäuser/Laternen/Sträucher fast überall). | Area-Identität stärker über eigene Props schärfen. Offen. |
| G | Terrain: eine 192×192-Plane (210 m) für **alle** Areas mit derselben `meadow`-Textur (Repeat 40×40) + Vertex-Farben. Sternengarten/Gewächshaus-Boden sind damit texturseitig Wiese. Schatten-Kamera ±20 m: Außen-Szenerie (bis r≈33) wirft/empfängt keine Schatten mehr – sichtbare Grenze nicht geprüft. | Eigenes Bodenmaterial je Area wäre der größte einzelne Mat-Gewinn. Offen. |
| G | Transparente Flächen: ca. 120 `transparent`-Stellen (Glas, Wasser, Halos, Partikel), teils `depthWrite:false` + RenderOrder nur punktuell. Sortier-Artefakte sind aus dem Code nicht auszuschließen. | Visuell prüfen (Gewächshaus, Wasser, Halos). |
| Perf | `castShadow` an ca. 737 Stellen (grep). Adaptive DPR, Composer-Skalierung (0,72 mobil), MSAA nur Desktop – von Paket D unverändert gelassen. | Messung auf Geräten offen (`docs/performance.md`). |

## 2. Beleuchtung / weiße Oberflächen – Paket D umgesetzt

Kalibrierung zentral in `src/world/lightingCalibration.ts`
(mit Rechnung), Grenzwerte per Tests gesichert
(`lightingCalibration.test.ts`, `colorGrading.test.ts`).

| Wert | Vorher | Nachher | Begründung |
| --- | --- | --- | --- |
| ACES-Exposure | 1,05 | **0,95** | Weißflächen raus aus der ACES-Schulter, Texturzeichnung bleibt. |
| Sonne Tag/Morgen/Abend | 1,78/1,58/1,38 | **1,62/1,44/1,26** | Zusammen mit Hemi/Rim/Env Weiß-Budget (s. u.). Nacht (Mond 0,56) unverändert. |
| Hemisphere Tag/Morgen/Abend | 0,92/0,85/0,78 | **0,84/0,78/0,72** | Fill darf Schatten nicht flach waschen. |
| Rim-Light | 0,35–0,42 (Sternengarten ≥0,52) | **0,28–0,30** (Sternengarten ≥0,42) | Schattenloses Gegenlicht ist keine zweite Sonne. |
| Env-Intensität (RoomEnvironment) | 0,45–0,58 | **0,38–0,46** | Heller Studio-Raum ließ glatte Weißflächen aufleuchten. |
| Bloom-Schwelle | 0,98 (Sternengarten 0,90) | **1,15** (Sternengarten **1,05**) | Über diffuser Weiß-Radianz (~0,75, max. Nutzer-Helligkeit ~0,92); nur Emissive-Quellen blühen. |
| Bloom-Stärke/Radius | 0,32/0,52 (SG 0,44/0,64) | **0,26/0,45** (SG **0,36/0,55**) | Kein Glow-Hof über helle Nachbarflächen. |
| Nutzer-Helligkeit 200 % | Licht ×1,28, Env ×1,20 | **×1,22 / ×1,16** | Einstellung bleibt wirksam, Extreme brennen nicht aus. |
| Blitz-Boost | Katalog +2,8/+1,6 **und** SceneEnvironment +3,4/+1,8 (doppelt!) | **nur Katalog +2,2/+1,2** | Doppelzählung ergab ausgebrannte Weißbilder pro Blitz. |
| Wolkenweiß/Silberrand (SkyDome) | bis >1,5 HDR | **< Bloom-Schwelle** | Wolken sind keine Leuchtquelle. Sonnenscheibe 1,38→1,22 (glüht nur selbst). |
| Farbgrading | Sättigung ≤1,06, Kontrast ≤1,04–1,06, Wärme ±5 % | **Sättigung ≤1,06 (Abend 1,04), Kontrast ≤1,04, Wärme ±4 % + Highlight-Kompression >0,85** | Grading läuft nach Tonemapping und darf Weiß nicht clippen. |

Nicht visuell geprüft: ob die Szene jetzt zu dunkel wirkt
(Exposure −10 % plus Licht −9 % sind spürbar, aber bewusst
konservativ gewählt), Laternen-Bloom ab Abendlicht, Blitzbild.

## 3. Spinnweben – Paket D umgesetzt

Vorher: 6 zufällig gestreute, frei in der Luft schwebende Netze
pro Außen-Area (Radius bis ~0,44 m, 26 Tautropfen auch mittags),
ohne jeden Anker. Nachher: 10 explizit verankerte Netze
(`src/world/spiderwebPlacements.ts`, Tests in
`spiderwebPlacements.test.ts`): Erste Wiese 2 (Haus-NW-Ecke,
Astgabel), je 1 in Erinnerungswald (Vogelhaus-Rückseite),
Abendfeld (Pergola-Pfosten/Sturz), Baumhaus (unter Deck:
Pfosten/Brace/Ringbalken), Sternengarten (Säule/Sockel),
Gewächshaus (Säule/Kranzring), Geheime Lichtung
(Schrein-Rückseite), Sonnenlichtung (Plattform-Eckpfosten),
Flüsterbach (unter Brücke: Pfahl/Querkappe/Brace). Rahmenfäden
laufen bis zu den benannten Ankerpunkten; Tau nur an feuchten
Standorten (nicht unter Deck, nicht am trockenen Aussichtspunkt,
nicht im Sternengarten) und nur morgens/nach Regen sichtbar.
Netz-Opazität tageszeitabhängig gedeckelt (nachts 0,11 statt
selbstleuchtend). Nicht visuell geprüft: exakte Passung an den
Strukturen (Koordinaten aus Layout-Konstanten/Geometrie-Maßen
abgeleitet).

## 4. Area für Area

### 4.1 Die erste Wiese (`first-meadow`)
Stärken (Code): dichteste Szenerie (Teich, Pfad, Bank, Hero-Baum
mit echten Ast-Geometrien, Perimeter, Picknick, Gartenhaus mit
Innenraum/Dachboden), skulptierte Bäume, instanziierte Flora.
- **M/G:** Gartenhaus aus 59 Box-Geometrie-Stellen; Innenraum wird
  auch von außen mitgerendert (bekannte Grenze, `performance.md`).
  Anderes Paket / offen.
- **V:** Perimeter-/Hainbäume als Ring um die Lichtung; Übergang
  zur Außenwelt über `OuterWorldScenery` – Naht nicht geprüft.
- **Mat/L:** Weiße Haus-/Textilflächen waren Haupt-Überbelichtungs-
  Kandidaten; durch Paket D entschärft, Albedo-Deckel offen (s. o.).
- **D:** Picknick/Bank/Wheelbarrow gut; Weg-/Teichränder sind
  Geometrie-Übergänge ohne sichtbare Naht-Garantie (nicht geprüft).

### 4.2 Der Erinnerungswald (`memory-forest`)
Stärken: 28 skulptierte Bäume (innen+außen, Streaming),
Moos-Felsen, Trittsteine, instanziierte Farne, Ruinenbogen-Prop.
- **V:** Bäume/Farne als Ringe (r≈11–33), Zentrum vergleichsweise
  leer; keine Unterholz-Schichtung (Sträucher nur 3 Props).
- **A:** Keine Architektur außer Ruine/Bank/Vogelhäusern – für
  „Wald" ok, aber Area-Identität hängt an Deko-Props.
- **Mat:** Baumkronen 2 Geometrie-Varianten für 28 Bäume –
  Wiederholung aus Code absehbar, visuell nicht geprüft.
- **L:** Kein eigenes Licht; Waldschatten nur über Key-Light ±20 m,
  Außenring schattenlos.

### 4.3 Das Abendfeld (`evening-field`)
Stärken: Pergola mit Pfosten/Sturz/Sparren, Hängelaternen mit
Point-Lights, 64 instanziierte Lavendel, Trockengestell/Amphoren.
- **V:** Lavendel nur r≈10,5–25 (Außenring), Zentrum um Pergola
  ohne Lavendelfeld – „Feld" entsteht erst am Rand.
- **A:** Pergola ist einzige Architektur; Ranken sind 6
  Foliage-Loben-Kugeln an festen Punkten (G-Schwachstelle:
  schwebende/angeheftete Kugeln statt Ranken-Geometrie).
- **L:** Laternen-Emissive 1,75×Glow – mit neuer Bloom-Schwelle
  erst ab Abendlicht glühend (gewollt, nicht geprüft).

### 4.4 Das Baumhaus (`treehouse`)
Stärken: aufwändigste Holz-Architektur (Deck, Pfosten, Braces,
Treppe mit Stringern/Handläufen, Balustrade, Kabinen-Nook,
Hängematte), Vektor-Balken statt geschätzter Winkel.
- **M/G:** Eiche aus Zylinder-Stamm + 2 Zylinder-Ästen – Bruch
  zum skulptierten Stil anderer Areas. Anderes Paket / offen.
- **A:** Kabine nur Nord-/Westwand (offener Nook) – von außen
  ggf. als unfertig lesbar, nicht geprüft.
- **Mat:** Viel Holz mit derselben Textur (Repeat 2×2) an Deck,
  Treppe, Pfosten – Gleichförmigkeit möglich.
- **L:** 1 Point-Light + Laternen; Unter-Deck-Zone ohne eigenes
  Licht/AO, hängt am Hemisphere-Fill.

### 4.5 Der Sternengarten (`star-garden`)
Stärken: Mondbecken, 4 Kristallsäulen, eigene Atmosphäre
(Bank, Laternen, Motes, Biolumineszenz), erzwungene Nachtstimmung.
- **Mat/G:** Wasser mit `metalness 0,32, reflectivity 0,95` –
  physikalisch eher Metallspiegel als Wasser; Kristalle
  Emissive 1,25 + additiver Halo-Sprite (Doppel-Glow).
- **V:** Kaum Vegetation (bewusst?), Boden ist Wiesen-Textur
  (s. global) – Stein-Terrasse nur als Beckenrand/Pflaster-Props.
- **L:** Paket D: Bloom-Schwelle 0,90→1,05, Rim-Floor 0,52→0,42.
  Ob Kristalle noch genug glühen: nicht visuell geprüft.
- **D:** Säulen sind Boxen mit Kristall – „geschnitzt" nur über
  Textur, keine Relief-Geometrie.

### 4.6 Das Gewächshaus (`greenhouse`)
Stärken: Glaskuppel mit Säulen/Kranzring/Rippen, Eingangstüren,
Kräutertisch, Hänge-Orchideen, warmes Innenlicht.
- **G:** Glashülle ist 8-seitiger Zylinder + 8×6-Sphärenkuppel –
  grobe Facettierung an der größten sichtbaren Fläche der Area.
  Türen: massive Box (1,2×2,5) mit Glas-Plane davor – liest sich
  als dunkle Platte statt Rahmen+Glas. Anderes Paket / offen.
- **A:** Keine horizontalen Sprossen außer Kranzring; Rippen sind
  gerade Boxen statt Bögen.
- **V:** Nur 4 Topf-Sträucher + Kräutertisch-Pflanzen als
  Innen-Vegetation; „Gewächshaus" wirkt aus Code dünn bepflanzt.
- **L/Mat:** Glas `opacity 0,16–0,22`, kein Transmission; Innen-
  pflanzen bekommen volles Außen-Sonnenlicht (kein Glas-Schatten).

### 4.7 Die geheime Lichtung (`secret-grove`)
Stärken: Quelle mit Steinring, Mondstein-Schrein mit Kristall +
Point-Light, 6 Blütenbäume, Glühwürmchen (tageszeitgesteuert).
- **M/G:** Schrein aus 4 Boxen; Kristall + Halo + Point-Light
  wiederholen das Sternengarten-Muster.
- **V:** Nur 6 Bäume + Standard-Deko-Set; „verborgene Lichtung"
  hängt an Fog/Atmosphäre statt dichter Randvegetation.
- **Mat:** Quellwasser Emissive 0,25 dauerhaft – leuchtet auch
  mittags leicht (aus Code; ob störend: nicht geprüft).

### 4.8 Die Sonnenlichtung (`sunlit-glade`)
Stärken: 13 Birken (innen+Außenring, Streaming), Talblick-
Plattform mit Rampe/Bank/Laterne, 64 Wildblumen instanziiert.
- **Mat:** Birkenstämme `#ece5d5` mit generischer Bark-Textur –
  kein Birkenrinden-Muster (schwarz-weiße Bänderung fehlt),
  hellster Stamm aller Areas (Überbelichtungs-Kandidat, durch
  Paket D entschärft).
- **A/G:** Plattform-Eckpfosten ohne Geländer/Seile dazwischen –
  offene Kanten an erhöhter Plattform (Architektur-Lücke).
- **V:** Blumen r≈4,2–23,7 gestreut; kein Pfad-/Wiesenmuster,
  das zur Plattform führt (Rampe ohne Weg-Anschluss im Code).

### 4.9 Der Flüsterbach (`whispering-brook`)
Stärken: detaillierteste Area – Bachlauf mit Ufersteinen,
Bogenbrücke (Widerlager, Tretböcke, Stringer, Geländer,
Laternen), Wasserfall-Grotte mit Pool/Quelle/Schaum, Wasserrad
und weitere Interaktions-Props.
- **Mat/G:** Viele transparente Schaum-/Spritz-/Nebel-Flächen
  (12 `transparent` in der Szenerie + weitere in Props) –
  Sortier-/Overdraw-Risiko, mobil relevant, nicht gemessen.
- **L:** Wasser-/Schaum-Emissive an mehreren Stellen; mit neuer
  Bloom-Schwelle sollte nur noch die Brücken-Laterne blühen
  (nicht visuell geprüft).
- **D:** Dichte ist hoch, aber stark auf Bach/Brücke/Wasserfall
  konzentriert; Talränder nutzen Standard-Deko-Set.
- **G:** Wasserflächen sind mehrere überlappende Custom-Geometrien
  (Bach, Pool, Quelle, Auslauf) – Nähte nur über Höhen-Konstanten
  abgestimmt, visuell nicht geprüft.

## 5. Prioritäten (aus Code-Lektüre, nicht visuell verifiziert)

1. **Visuelle Gegenprüfung Paket D** (Exposure/Bloom/Netze/Blitz)
   auf Desktop + Handy, alle Tageszeiten/Wetter.
2. Bodenmaterial je Area statt einheitlicher Wiesen-Textur (Mat).
3. Weiß-Albedo-Deckel + Sheen/Clearcoat-Audit in Tier-/Gebäude-
   Dateien (Mat/L, andere Pakete).
4. Gewächshaus-Glas Facettierung + Tür-Konstruktion (G/A).
5. Baumhaus-Eiche skulptiert statt Zylinder (M, anderes Paket).
6. Vegetations-Verteilung: Dichte-Gradienten statt Ringe (V).
7. Plattform-Geländer Sonnenlichtung, Pergola-Ranken (A/G).
8. Geräte-Messung nach `docs/performance.md` (Perf/Transparenz).
