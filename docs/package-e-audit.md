# Paket E – Audits, Welten-Identität, Modell-Ersatz, Performance

Stand: Paket E. **Methode: Code-Lektüre + Tests, kein visueller/
akustischer Check im laufenden Spiel, keine Geräte-/FPS-Messung.**
Alle „wirkt"-Aussagen sind aus Geometrie-/Materialwerten abgeleitet.
Nicht angefasst (andere Pakete): Haus/Tür/UI/Hängematte/Teleskop/
Monumente.

## 1. Textur-/Material-Audit

Geprüft: `proceduralTextures` (jetzt 14 Kinds, alle mit Normal/
Roughness/AO, nahtlos kachelbar per Test), Terrain, Rinden,
Dekorations-Modelle, Laternen-Materialien. Keine externen Assets
(keine Bild-/GLB-Dateien im Repo) – fehlende Pfade sind damit
ausgeschlossen; alles ist prozedural.

| Fund | Ursache | Fix |
| --- | --- | --- |
| Terrain in allen 9 Areas dieselbe `meadow`-Textur (40×40) + derselbe Moos/Klee/Lehm-Shader; Sternengarten-/Gewächshaus-Boden texturseitig Wiese | Ein Material für alle Areas in `FirstMeadowTerrain` | `areaGroundProfile.ts`: eigenes Kind/Kachelmaß (Weltmeter)/Normal/Roughness/AO/Shader-Akzente je Welt (s. §3). Erste Wiese unverändert (meadow 40×40, Akzente 1) |
| Birken mit generischer Längsfurchen-Rinde (`bark`), Sonnenlichtungs-Birken zusätzlich mit generischer Stamm-/Kronen-Geometrie statt Birken-Proportionen | Kein Birken-Material; `createSculptedTree*Geometry` ohne `species` aufgerufen | Neues Kind `birch-bark` (helle Rinde, dunkle horizontale Lentizellen, abblätternde Streifen, glatter: Normal 1,35 statt 2,8); Sonnenlichtung nutzt `species:'birch'` + Roughness/AO-Maps; Perimeter-Birken eigenes Stamm-Material je Art statt Einheitsmaterial |
| Wegweiser/Hochbeet ohne jede Textur (flache Farben) | Alt-Modelle in `DecorationItem3D` | Ersetzt/aufgewertet, s. §4 |
| Laternen-Glas Erste Wiese eigene Emissive-Formel an der Kalibrierung vorbei; Flammen-Emissive 2,2 über Cap | Lokale Formel in `MeadowPerimeterScenery`/`QualityProps` | `scaledLanternEmissive(1.45, glow)` (gedeckelt 2,0, tagsüber fast aus); Flamme auf 2,0 |

Nicht behoben / nur dokumentiert: ~135 `transparent`-Stellen (44 mit
`depthWrite:false`) – Sortier-/Overdraw-Risiko bleibt visuell zu
prüfen; viele Einzel-Materialien ohne `map` in Szenerie-Dateien
anderer Pakete; Weiß-Albedo-Deckel (siehe `aaa-quality-audit.md`).

## 2. Kollisions-Audit

Geprüft: `worldCollision` gegen die Render-Layouts aller Areas
(fest/begehbar/interaktiv/Deko/beweglich getrennt; Tore/Türen/
Möbel/Boden/Brücken waren bereits spezifiziert).

| Fund | Fix |
| --- | --- |
| **Erinnerungswald: alle 28 Bäume ohne Collider** – Figur/Pets liefen durch Stämme (begehbar bis r=48) | Gemeinsame Quelle `sceneryTreeLayout.ts` für Rendering + Kollision; alle 28 mit Fußradius-Collider |
| Sonnenlichtung: nur 7/13 Birken, Radien 0,40–0,46 m bei sichtbarem Fuß ~0,26·scale (unsichtbare Wand) | Alle 13, Radius = Stammradius × Wurzelanlauf (0,165×1,55×scale) |
| Flüsterbach: nur 6/11 Talbäume, Radien über Stammfuß | Alle 11, Radius 0,24×1,55×scale |
| Positionen doppelt gepflegt (Renderer vs. Kollision) – Ursache der Lücken | `sceneryTreeLayout` ist einzige Quelle; Tests sichern Anzahl, Radius und tatsächliches Blockieren inkl. „neben der Birke stehen bleiben" |

Unverändert geprüft/ok (Code): Geheimlichtung-Bäume vollständig,
Gewächshaus-Säulen/Pflanzer, Sternengarten-Säulen/Becken/Bank,
Pergola-Pfosten, Baumhaus-Deck/Pfosten, Brücken-Geländer,
Teich/Bach-Kanal/Trittsteine, Zäune, interaktive Objekte mit
eigenen Radien, Dekorationen über Footprint (walkable ausgenommen).

## 3. Welten-Identität

- **Boden je Welt** (neu, s. §1): Wiese (Erste Wiese/Birkenwiese,
  unterschiedliche Kachelung/Akzente), Moos (Erinnerungswald,
  Geheimlichtung, Flüsterbach), Erde (Abendfeld trocken/golden,
  Baumhaus-Wurzelboden, Gewächshaus feucht), Stein (Sternengarten-
  Terrasse, kein Klee-Akzent). Dazu eigene Vertex-Farben (Bestand),
  Atmosphäre/Licht/Fog (Bestand) und Birken-Art (neu).
- **Akustik**: Soundprofile je Welt existierten bereits vollständig
  (`worldSoundscape.ts`: Tempo/Timbre/Wind/Blätter/Regencharakter/
  Tierraten/Vogelarten je Area) und sind in `gentleSounds.ts`
  verdrahtet – geprüft, keine Änderung nötig. Nicht gehört/geprüft.
- Architektur/Vegetation/Tiere/Deko je Welt: Bestand (Pergola,
  Glaskuppel, Mondbecken, Bach/Brücke, Lavendel, Farne …), hier
  nicht dupliziert.

## 4. Ersetzte Alt-Modelle

| Modell | Vorher | Nachher |
| --- | --- | --- |
| Wegweiser (`WoodenSignpostModel`) | Glatter Zylinder, Kugel, eine flache Tafel, keine Texturen | Stein-Fundament + Moos, verjüngter Pfosten mit Holz-PBR, zwei versetzte Pfeil-Tafeln mit Gravur-Linien und Messing-Nägeln, gedrechselter Knauf. Fußabdruck/Höhe gleich |
| Hochbeet (`RaisedFlowerBedModel`) | Flache Farb-Erde, Dauben ohne Maserung, ein Band | Erd-PBR + Erdklumpen, Holz-PBR-Dauben, zwei Spannbänder. Maße gleich |
| Sonnenlichtungs-Birken | Generische Stamm-/Kronenform + Eichenrinde | Birken-Proportionen (schlank/hoch) + Birkenrinde |

## 5. Licht/Schatten

Kalibrierung (Exposure/Bloom/Laternen-Caps/Kontaktschatten) war
bereits zentral vorhanden (`lightingCalibration.ts`, Tests) –
geprüft und die zwei Ausreißer aus §1 daran angeglichen. Keine
weiteren Werte geändert (ohne visuellen Check wäre das Raten).

## 6. Performance (keine FPS-Behauptungen)

| Engpass | Fix |
| --- | --- |
| `getStaticAreaCircles` baute bei **jedem** Aufruf (Figur + jedes Pet + Kamera, pro Frame) neue Arrays und scannte alle Interaktions-Kataloge | Cache je Area (alle Quellen statisch; Tore/Türen/Deko getrennt dynamisch) |
| Push-out allokierte ein `[x,z]`-Array je Collider und Pass (hunderte/Frame) | Wiederverwendetes Ergebnis-Tupel, Aufrufer destrukturieren sofort |
| Tor-OBB-Objekt pro Tor und Frame neu | Vorgecachte `CLOSED_GATE_COLLIDERS` |
| Terrain-Material/Shader je Area | Ein Material wie bisher, nur Profilwerte; Programm-Cache-Key je Area (keine Extra-Pässe) |

Nicht angefasst: 140 `useFrame`-Stellen, ~1025 `castShadow`-Stellen,
Baum-Einzelmeshes (28×2 Wald, 13×2 Birken – Instancing wäre ein
eigener Umbau inkl. Streaming), Draw Calls insgesamt. Messung auf
Geräten weiterhin offen (`docs/performance.md`, `?perf=1`).

## 7. Verifikation

- Neu: `areaGroundProfile.test.ts` (5), `sceneryTreeLayout.test.ts`
  (4, inkl. Kollision Integration), Birkenrinde in
  `proceduralTextures.test.ts` (+5).
- `npx tsc --noEmit` grün; betroffene Tests grün (s. Abschlussbericht).
- **Nicht visuell/akustisch geprüft:** Boden-Look je Welt (v. a.
  Stein-Terrasse Sternengarten, Erde Abendfeld/Gewächshaus),
  Birkenrinde/-form, Wegweiser/Hochbeet, Laternen tagsüber,
  Kollision an den neuen Baum-Collidern im Spielgefühl.

## 8. Audit-Runde 2026-12-11 (main PR #10, Kopie ohne Gewächshaus-Fix)

Methode wie oben: Code-Lektüre + Tests, **kein visueller/akustischer
Check, keine Geräte-/FPS-Messung**. Basis dieser Kopie: 645 Tests
(2 Timeout-Fehler in `proceduralTextures.test.ts` unter paralleler
CPU-Last), nicht 652.

### Fehlerliste und Fixes

| Schwere | Fund | Fix |
| --- | --- | --- |
| Hoch (Identität) | 8 von 9 Welten teilten identischen Himmel, Lichtintensitäten und Nebeldistanzen; nur Sternengarten abweichend. Farbgrading nur nach Tageszeit/Wetter | `areaLightIdentity.ts`: Tint/Skalen/Nebeldichte/Laternen-Glow-Boden/Glühwürmchen-Boden je Welt, verdrahtet in `resolveAtmosphereFrame`, `getAreaFogDistances` (SceneEnvironment) und Farbgrading-Delta je Area (PostProcessing). Erste Wiese + Sternengarten neutral; Skalen bleiben im Weißflächen-Budget (Hemi max. 0,89, Env max. 0,483) |
| Hoch (Performance) | Jede platzierte Gartenlaterne/jeder Fairy-Bogen = eigenes PointLight, unbegrenzt; Forward-Rendering verteuert damit alle Fragmente, Anzahlwechsel kompiliert Shader neu | `decorationLightBudget.ts`: max. 4 echte PointLights (nächste Stücke bei Area-Eintritt/Deko-Änderung, stabil), Rest Emissive+Halo |
| Mittel (Licht) | Fairy-Bogen brannte konstant (Emissive 1,65, PointLight 0,95, Halo 0,4) auch mittags; Laternen-/Fairy-Glow ignorierte die Area (kein Sternengarten-/Schattenwelten-Boden) | Glow-gesteuert über `lanternEmissiveIntensity`/`lanternPointLightIntensity`/`lanternHaloOpacity` + `getLanternGlowFactor(..., currentArea)` in Deko und FairyLightString; geteilte Bulb/Halo-Materialien |
| Mittel (Performance/Android) | Prozedurale Texturgenerierung synchron mit `sin()` pro Pixel×Modus (~1,8 Mio. pro 384²-Feld, 5–6 Felder je Oberfläche, 0,35–0,57 s je Oberfläche auf dieser CPU) – Hitch beim ersten Area-Betreten, Test-Timeouts | Separables Trig (1D-Tabellen, mathematisch identisch, exakt kachelbar): `proceduralTextures.test.ts` ~5,0 s → 2,25 s |
| Niedrig (Material) | Dielektrika mit Metalness: Gewächshaus-Glas 0,05 (ohne Clearcoat/Env, inkonsistent zu GlassPane), Wasser 0,22 (2×), Holz-Lampenschirm 0,25, Glasflasche 0,05 | Metalness 0; Glas mit Clearcoat/Env-Intensität an GlassPane-Familie angeglichen |

### Geprüft, ohne Änderung

- Materialien: 1078 Standard + 220 Physical, 485+31 mit Map; Roughness
  0,05–0,98 plausibel verteilt, keine reinen Weiß-Albedos (#fff fehlt),
  hellste Farbe #f2ffff (1×), Emissive > 1,5 nur 4× (Laternen/Kristalle,
  gedeckelt), 14 prozedurale Kinds mit Normal/Roughness/AO, AO-Intensität
  0,35–0,6, Normal-Scales über geteilte Konstanten je Materialfamilie.
- Licht/Schatten: ACES 0,95, Bloom-Schwelle 1,15/1,05, Schattenkamera
  folgt Figur mit Texel-Snap, Kontaktschatten für Figur/Pets/Pflanzen/
  Deko instanziert. **Offen:** statische Szenerie hat bei Schatten-aus
  (Low/Software-GL) keine Kontakt-Blobs – Bodenkontakt dort schwächer.
- Weltidentität Bestand: Bodenprofil, Soundscape (Tempo/Timbre/Wind/
  Regen/Tiere), Biome-Paletten, Landmarken, Ambient-Props je Area
  vorhanden und verdrahtet; Modelle werden mit Farb-/Skalen-Varianten
  wiederverwendet (Pavillon/Monument), aber nicht identisch.
- Performance Bestand: 58 InstancedMesh, Zone-Streaming mit Hysterese
  (Außen-Radien 58/62 m bewusst groß gegen Fog-Pop-in), Area-Layer
  unmounten bei Wechsel, adaptive DPR, Composer-Skalierung, Dispose
  in PostProcessing/Textur-Klonen. **Offen:** 1660 Mesh-JSX/1058
  castShadow statisch gezählt (Draw Calls nicht gemessen); Textur-Cache
  worst-case ~45,5 MB GPU (25 Sets inkl. Mipmaps, session-akkumuliert,
  Repeat-Klone laden dasselbe Bild mehrfach hoch); 138 transparent-
  Stellen (Overdraw/Sortierung visuell zu prüfen); Haus-Innenraum-
  PointLights (9) immer aktiv, auch von außen.

### Verifikation

- Neu: `areaLightIdentity.test.ts` (13), `decorationLightBudget.test.ts`
  (4). Gesamt **662/662 Tests**, `npm run lint` (ESLint + tsc) grün,
  `npm run build` grün.
- Bundle: `dist` 2,7 MB; Haupt-Chunk 2.417,23 kB (gzip 648,97 kB),
  ExpandedAreasScenery 111,21 kB (gzip 26,43 kB), CSS 54,94 kB
  (gzip 11,04 kB). Vite-Warnung > 500 kB besteht fort.
- **Nicht visuell/akustisch geprüft:** Lichtsignaturen je Welt (v. a.
  Wald-Dunkelheit, Gewächshaus-Nebel/Fülllicht, Abendfeld-Wärme),
  Laternen tagsüber in Schattenwelten, Deko ohne echtes Licht ab dem
  5. Stück, Glas-Clearcoat, Farbgrading-Deltas. Keine FPS-/Android-
  Messung; Performance-Aussagen nur aus Code + Testlaufzeiten.
