# Performance: Messen, Layer-Entladung, Schatten/AA

Stand: Aufgabe C (Layer-Entladung, Messbarkeit, Schatten/AA-Audit).
Dieses Dokument beschreibt, wie reproduzierbar gemessen wird, welche
Entscheidungen getroffen wurden und was hier **nicht** gemessen werden
konnte. Es enthält bewusst keine FPS-Werte aus der Entwicklungsumgebung:
Dort steht kein echtes Gerät (Desktop-GPU/Handy) zur Verfügung, und
Software-GL-Zahlen wären für Raphaels Geräte wertlos.

## 1. Perf-Overlay aktivieren

- URL-Parameter: `?perf=1` an die Adresse anhängen (z. B.
  `http://localhost:3000/?perf=1`), oder
- Tastatur: **Shift+P** schaltet das Overlay an/aus (nicht in
  Eingabefeldern). Auf dem Handy gibt es keine Tastatur — dort
  `?perf=1` verwenden.

Standardmäßig ist das Overlay aus; dann laufen weder Probe noch Timer,
und der React-Profiler zeichnet nichts auf.

Angezeigt werden (Aktualisierung 2×/s):

| Wert | Quelle / Bedeutung |
| --- | --- |
| Gebiet | `currentArea` aus dem Store |
| FPS (avg), Frame avg, Frame p95 | Ringpuffer der letzten ≤ 240 Frame-Zeiten (Delta aus `useFrame`, auf 250 ms gekappt, damit Tab-Wechsel die Werte nicht vergiften) |
| Draw Calls, Dreiecke | `renderer.info.render` |
| Geometrien, Texturen, Programme | `renderer.info.memory` / `renderer.info.programs` |

Wichtig zur Interpretation: Die Probe (`src/perf/PerfProbe.tsx`) setzt
`renderer.info.autoReset` aus, setzt die Zähler vor dem Render-Pass
zurück und liest sie danach. Draw Calls und Dreiecke enthalten damit
**alle** Pässe eines Frames: Shadow-Pass, Szenen-Render, Bloom-Mips und
Output-Quad. Das ist zwischen Szenen/Einstellungen vergleichbar, aber
keine reine „Szenen“-Zahl. Geometrien/Texturen/Programme sind dagegen
Bestandszahlen des Renderers (was aktuell auf der GPU liegt) — sie sind
der direkteste Indikator dafür, ob ein Gebietswechsel wirklich
entlädt: Nach dem Wechsel und einigen Sekunden sollten sie auf dem
Niveau des neuen Gebiets liegen und bei wiederholtem Hin- und
Herwechseln nicht weiter wachsen.

Buttons im Overlay:

- **JSON kopieren** — kopiert einen Snapshot (Gebiet, FPS, Frame
  avg/p95, Samples, Draw Calls, Dreiecke, Geometrien/Texturen/
  Programme, User-Agent, DPR, Viewport) in die Zwischenablage, zum
  Einfügen in Notizen/Issues.
- **Reset** — leert den Frame-Ringpuffer. Vor jeder Messung drücken,
  damit Anlauf-/Ladeframes nicht in avg/p95 landen.

### React-Profiler

Um Canvas und HUD liegt je eine `<Profiler>`-Komponente
(`GardenCanvas`, `GardenHud` in `src/App.tsx`). Sie bleibt dauerhaft
gemountet (sonst würde das Umschalten den Canvas remounten und den
WebGL-Kontext neu erzeugen); nur die Aufzeichnung ist an den Perf-Modus
gekoppelt. Aufgezeichnete Commits erscheinen als Zeilen im Overlay und
als `[perf:profiler] …`-Zeilen in der Browser-Konsole.

Einschränkungen:

- React ruft `Profiler.onRender` nur in Development-/Profiling-Builds
  auf. Für Profiler-Zahlen also `bun run dev` nutzen; im
  Produktions-Build (`bun run build` + `bun run preview`) bleiben die
  Profiler-Zeilen leer, die Frame-/Renderer-Metriken funktionieren
  dort aber normal.
- Der Canvas-Profiler misst den DOM-Commit von `<GardenCanvas>`, nicht
  den R3F-Szenenbaum (eigener Reconciler-Root im Canvas). Er zeigt
  also z. B. Kosten von Gebietswechseln auf React-Ebene, keine
  Frame-Kosten.

## 2. Messprotokoll (Desktop und Handy)

Gleiches Vorgehen auf beiden Geräten, damit Zahlen vergleichbar sind:

1. Frisch laden mit `?perf=1`, hohe Qualität an (Standard), keine
   weiteren Tabs/Apps mit GPU-Last. Auf dem Handy: Gerät nicht am
   Ladegerät-Throttling-Limit, Helligkeit fest, am besten nach
   Neustart der Browser-App.
2. Pro Szene: Szene betreten, **10 s warten** (Texturen/Programme
   laden, JIT), dann **Reset** drücken, dann **30 s** möglichst
   gleichmäßig bewegen (Kamera schwenken/laufen), dann **JSON
   kopieren** und mit Geräte-/Einstellungsnotiz ablegen.
3. Drei Szenen:
   - **Erste Wiese**: Startgebiet, Blick über Teich/Haus/Bank,
     einmal um die Wiese laufen.
   - **Erweitertes Gebiet**: ein freigeschaltetes Gebiet mit viel
     Szenerie (z. B. Flüsterbach oder Gewächshaus), ebenfalls
     durchlaufen. Notieren, welches Gebiet es war — das Overlay
     zeigt die Area-Id.
   - **Hausinnenraum**: Gartenhaus betreten (erste Wiese), drinnen
     umsehen/laufen. Hinweis: Der Innenraum ist Teil von
     `GardenHouseScene` und wird aktuell auch von außen mitgerendert
     (Dach wird nur ausgeblendet); die Zahl ist deshalb „Wiese +
     Innenraum“, kein isolierter Innenraum-Wert.
4. Optional pro Szene zusätzlich mit „Sparsam“ (hohe Qualität aus,
   im Journal umschaltbar) messen — das ist der Pfad ohne Bloom.
   Achtung AA-Hinweis in Abschnitt 4: Für einen fairen
   Sparsam-Vergleich die Seite nach dem Umschalten neu laden.
5. Entladungs-Check: Zwischen zwei Gebieten 5× hin- und herwechseln
   und Geometrien/Texturen/Programme notieren. Sie dürfen nicht
   monoton wachsen; ein einmaliger Anstieg beim ersten Betreten
   (Lazy-Chunk + neue Programme) ist normal.

Was hier **nicht** gemessen werden konnte: reale FPS/Frame-Zeiten auf
Raphaels PC (RTX 3080 Ti) und Handy, der tatsächliche Effekt der
AA-/Schatten-Änderungen auf Frame-Zeiten, Akku-/Thermik-Verhalten und
ob der Bloom-Pfad auf dem Handy GPU- oder CPU-limitiert ist. Dafür
braucht es das Protokoll oben auf den echten Geräten. Verifiziert
wurden nur Typecheck, Produktions-Build und Bundle-Größen (Abschnitt 6).

## 3. Layer-Klassifikation und Entladung

Die Klassifikation steht als Kommentar in
`src/world/GardenCanvas.tsx` über der Komponente. Kurzfassung:

- **Global** (einmal gemountet, Gebietswechsel aktualisiert nur
  Eingaben): `SceneEnvironment`, `SkyDome`, `PhotoCaptureBridge`,
  `GardenCamera`, `GardenCharacter3D`, `AmbientSoundscapeController`
  (einzige Sound-Instanz — Remount könnte Ambience doppeln),
  `WeatherAtmosphere` (Partikel-/Donner-Kontinuität),
  `GardenPetsLayer` (Ökosystem-Intervall, Breeding-Cooldown,
  mitwandernde Pets), `MeadowWildlife` (Vogel-Audio-Throttle und
  Fauna-Zustand sind intern gebietsbewusst), `PlantingGhostRing`,
  `WaterSplashEffects`, `PostProcessingEffects` und
  `FirstMeadowTerrain` — trotz des Namens das Terrain **aller**
  Gebiete; seine Geometrie/Material pro Gebiet werden intern neu
  erzeugt und disposed.
- **Gebietsspezifisch**: Erste-Wiese-Set (`GardenPond` …
  `GardenHouseScene`) bzw. `ExpandedAreasScenery` (eine Unter-Szene
  pro erweitertem Gebiet), `OuterWorldScenery`, `AreaPortalsLayer`,
  `TeleportWaystonesLayer`, `MemorySpotsLayer`, `GardenPlantsLayer`,
  `GardenDecorationsLayer`, `CustomMomentsLayer`, `SurprisesLayer`,
  `HiddenEasterEggsLayer`, `BotanicalGatherSpotsLayer`,
  `WorldThemedDecorAndInteractions`, `WorldAmbientThemedProps`,
  `PetHabitatsAndBowls`. Diese lagen bisher dauerhaft gemountet und
  haben ihre Kinder nur intern nach `currentArea` gefiltert; jetzt
  stehen sie in einem `<Fragment key={currentArea}>` und unmounten
  beim Gebietswechsel vollständig (Hooks, `useFrame`, Intervalle,
  Subscriptions laufen durch ihre Cleanups). Geprüft: Alle Intervalle/
  Effekte dieser Layer haben Cleanups, und keiner besitzt Sounds —
  Remount kann also nichts doppelt laufen lassen.
- **Sichtweitenabhängig** (zusätzliche Eigenschaft, keine eigene
  Mount-Logik): `SkyDome` (ferne Kuppel + Fog), `OuterWorldScenery`
  (Szenerie-Ring an der Fog-Grenze), `WeatherAtmosphere` (Partikel um
  den Spieler). Es gibt aktuell kein distanzbasiertes Ein-/Ausblenden
  einzelner Layer; Three.js-Frustum-Culling greift pro Mesh.

Bekannte Grenze: `GardenHouseInterior` wird innerhalb von
`GardenHouseScene` immer mitgemountet, auch wenn man draußen steht.
Es nur bei Betreten zu mounten wäre der nächste Entladungs-Schritt,
braucht aber Sorgfalt bei Dach-Übergang, Foto-Wand-Texturen und
Interaktionen von außen — deshalb hier nicht angefasst.

## 4. Antialiasing vs. Bloom

Ausgangslage (vor Paket B): Canvas-`antialias` war immer an (außer
Software-GL), während der Bloom-Composer die Szene in ein
Render-Target rendert (Desktop später `samples: 4` über das
Qualitätsprofil, Mobil `samples: 0`, nominelle Skalierung 0,72).

Canvas-MSAA wirkt nur auf den Default-Framebuffer. Mit aktivem Bloom
landet dort nur das finale Fullscreen-Quad des `OutputPass` — keine
Geometriekanten, also kein sichtbarer Nutzen, aber ein multisampled
Default-Buffer kostet Speicher/Bandbreite (auf Tile-GPUs im Handy
besonders). Ist Bloom beim Start aktiv (hohe Qualität an, kein
Software-GL), wird Canvas-AA deshalb deaktiviert.

Paket B (Treppchen an Hut/Rock/Haaren, hellgrauer Schleier):

- Auf Mobilgeräten gab es mit `samples: 0` und ohne SMAA/FXAA gar
  keine Kantenglättung — Canvas-AA hat dort nie geholfen. Jetzt
  gilt je Qualitätsstufe (`src/core/graphics.ts`): `high`
  (Desktop) MSAA 4 + SMAA (SMAA fängt Alpha-/Shader-Kanten, die
  MSAA nicht sieht), `medium` (Android) MSAA 2, `low` MSAA 2 im
  AA-only-Composer (s. u.). Kann die GPU weniger Samples als das
  Profil verlangt (`MAX_SAMPLES`), springt SMAA als Fallback ein
  (`resolvePostAntialias`).
- Die Composer-Auflösungsskalierung war wirkungslos: Sie stand nur
  in der Startgröße des Render-Targets und wurde sofort von
  `setPixelRatio`/`setSize` überschrieben. Sie geht jetzt in die
  effektive PixelRatio ein (`resolveComposerPixelRatio`). Mobil:
  DPR-Obergrenze 1,5 × Skalierung 0,85 ≈ 1,28 effektive
  Auflösung — wie bisher (~1,25), jetzt aber mit MSAA 2 statt
  ohne AA. Die adaptive DPR-Leiter senkt bei Bedarf weiter ab.
- `gl.antialias` ist nur zur Erstellungszeit setzbar: Wer in
  derselben Sitzung auf „Sparsam“ schaltet, rendert nicht mehr
  ohne AA — `PostProcessingEffects` läuft dann als AA-only-
  Composer (RenderPass + MSAA 2 + ggf. SMAA + OutputPass, kein
  Bloom/Grading). Wer in „Sparsam“ startet, behält Canvas-AA und
  braucht keinen Composer.

Offen: Messung auf echten Android-Geräten (Abschnitt 2), ob
MSAA 2 im HalfFloat-Target auf schwächeren Tile-GPUs die
adaptive Leiter häufiger absenken lässt.

Nebenfund, behoben: `PostProcessingEffects` registriert immer ein
`useFrame` mit Priorität 1, was R3Fs Auto-Render deaktiviert. Bei
deaktiviertem Bloom (Sparsam/Software-GL) wurde dadurch gar nichts
gerendert. Der Disabled-Pfad rendert jetzt direkt
(`gl.render(scene, camera)`).

## 5. Schatten-Audit

Die Shadow-Kamera deckt ±20 m ab; bei 2048² (Desktop) ist ein
Shadow-Texel ≈ 2 cm, bei 1024² (Mobil) ≈ 4 cm. Objekte unter ~8 cm
werfen damit Sub-Texel-Schatten, die im PCFSoft-Blur (Radius 3,2)
untergehen — sie kosten aber je einen Draw Call im Shadow-Pass.

Entfernt wurde `castShadow` nur bei eindeutig unkritischen kleinen
Partikeln/Dekorationen: Blütenblätter aller Morphologien in
`FlowerPlant3D` (Zentren/Glöckchen/Knospen/Blätter werfen weiter),
Vogel-Kopf/Flügel/Schwanz in `MeadowWildlife` (Torso bleibt),
distante instanziierte Blumen/Farne in `OuterWorldScenery` (weitgehend
außerhalb der Shadow-Kamera), Socken-/Ärmelbündchen und Keks am
Charakter, Windspiel-Röhrchen, Girlanden-Stifte, Wachssiegel, Tassen
und Gebäck in Picknick-/Perimeter-Szenerie sowie eine Tasse in
`ExpandedAreasDecorations`.

Zählung (JSX-Vorkommen von `castShadow` in `src/`, per `grep`):
**735 → 706** (−29 Stellen; Laufzeit-Instanzen sind mehr, weil viele
Stellen in `.map()`-Schleifen stehen, z. B. 8–16 Blütenblätter pro
Blüte). Nicht angefasst: alles, was die Silhouette trägt (Bäume, Haus,
Charakter-Körper, Pflanzenstängel/-blätter, Möbel, Felsen, distante
Baumkronen).

## 6. Ressourcenbesitz (Geometrien/Materialien/Texturen)

Regeln, wie sie im Code gelebt werden (geprüft in den angefassten
Dateien und den zentralen Caches):

- **JSX-Elemente** (`<sphereGeometry>`, `<meshStandardMaterial>` …)
  besitzt R3F und disposed sie beim Unmount automatisch.
- **Per `useMemo` erzeugte Objekte**, die als `geometry=`/`material=`-
  Prop übergeben werden, besitzt die erzeugende Komponente; sie
  disposed sie im `useEffect`-Cleanup (Muster z. B. in
  `MeadowFoliage`, `OuterWorldScenery`, `MeadowWildlife`,
  `FlowerPlant3D`, `GardenCharacter3D`). R3F disposed Props-Objekte
  nicht selbst — wer das Muster bricht, leakt GPU-Speicher pro
  Gebietswechsel, was der Entladungs-Check in Abschnitt 2 sichtbar
  macht.
- **Geteilte Caches mit App-Lebensdauer**, bewusst nie disposed:
  prozedurale Texturen (`src/world/proceduralTextures.ts`,
  `TEXTURE_CACHE`), Blüten-Geometrie-Bank
  (`src/plants/flowerGeometries.ts`), Halo-Textur
  (`src/world/organicGeometries.ts`). Konsumenten dürfen diese
  Texturen/Geometrien **nicht** disposen; sie disposen nur ihre
  eigenen Materialien, die sie referenzieren.
- **Terrain** (`FirstMeadowTerrain`): Geometrie + Material pro Gebiet,
  beide im Cleanup disposed; die Texturen kommen aus dem Cache.
- **Post-Processing**: `EffectComposer.dispose()` gibt beide internen
  Render-Targets und den Copy-Pass frei; Bloom- und Output-Pass
  besitzen eigene Targets/Materialien. Gefunden und behoben:
  `outputPass.dispose()` fehlte im Cleanup von
  `PostProcessingEffects`.
- **Szenen-Environment**: PMREM-Render-Target wird im Cleanup
  disposed, `scene.environment` zurückgesetzt; Shadow-Map wird bei
  Größenwechsel disposed.

Offen/nicht auditiert: Dateien außerhalb des Aufgabe-C-Umfangs wurden
nicht flächendeckend auf fehlende `dispose`-Aufrufe geprüft. Der
Entladungs-Check (Abschnitt 2, Punkt 5) ist das praktische Netz dafür.

## 7. Verifikation

- `bun run typecheck` — bestanden.
- `bun run build` — bestanden. Bundle (initiales JS):
  vorher 2.005,69 kB (gzip 533,19 kB), nachher 2.010,28 kB
  (gzip 534,80 kB), also +4,59 kB (+1,61 kB gzip) für Overlay/Probe/
  Profiler-Anbindung; CSS +1,00 kB durch die Overlay-Klassen. Das
  Perf-Overlay wird mitgebündelt (kein Lazy-Chunk), damit Shift+P
  ohne Nachladen funktioniert.
- Keine Laufzeit-/FPS-Messung möglich (kein echtes Gerät in der
  Entwicklungsumgebung) — siehe Abschnitt 2.

## 8. Paket A: Adaptive DPR und Allokations-Audit

Stand: Paket A (Android-Performance & Stabilität). Keine
FPS-Messung auf echten Geräten möglich (siehe Abschnitt 2); alle
Angaben unten sind Code-Befunde und Logik-Tests, keine Messwerte.

### Adaptive Renderauflösung

Die DPR war statisch (mobil max. 1,35, Desktop max. 1,75, „Sparsam"
1). Jetzt regelt `src/perf/adaptiveQuality.ts` (reine Logik,
Unit-Tests in `adaptiveQuality.test.ts`) sie innerhalb dieser
Obergrenzen: Leiter 100 % / 85 % / 72 % / 60 % der Maximal-DPR,
Untergrenze 0,75. Abgesenkt wird nur bei anhaltend langsamen Frames
(EMA > 19 ms für 1,2 s, bei > 28 ms für 0,6 s), angehoben nach 8 s
stabilen Frames (EMA ≤ 17,2 ms — bewusst bei ~60 fps, weil das
Frame-Delta auf 60-Hz-Displays vsync-gebunden ist). Dazwischen liegt
eine Hysterese-Zone; nach jedem Stufenwechsel gilt 2,5 s Abkühlzeit,
nach einer gescheiterten Anhebe-Probe ein wachsender Backoff
(20–120 s) gegen Pendeln. Die ersten 1,5 s zählen nicht
(Shader-Kompilierung), Einzelspitzen werden auf 50 ms gekappt.

Verdrahtung: `AdaptiveDprController` meldet Stufenwechsel an
`GardenCanvas`, das die DPR als Canvas-Prop führt (R3F setzt
`viewport.dpr` bei jedem Canvas-Re-Render auf den Prop-Wert zurück —
imperatives `setDpr` würde beim Gebietswechsel verworfen).
`PostProcessingEffects` synchronisiert die Composer-PixelRatio mit
`viewport.dpr`; ohne das bliebe das Bloom-Render-Target auf der
Startauflösung und die Absenkung entlastete die Szene nicht.
Software-GL bleibt fest bei DPR 1. Die aktuelle Stufe steht im
Perf-Overlay („DPR (adaptiv)") und im JSON-Snapshot — beim Messen
nach Abschnitt 2 also mitnotieren, sonst sind Frame-Zeiten zwischen
Läufen nicht vergleichbar. Qualitätswechsel setzt den Regler auf
die volle Auflösung der neuen Stufe zurück.

### Allokationen in heißen Pfaden (behoben)

- `getSeasonState()`/`getCurrentSeason()` erzeugten pro Aufruf
  `Date`-Objekte (Default-Parameter) plus Ergebnisobjekt — über
  `resolveAtmosphereFrame` und `getEffectiveAtmosphereModes` in
  fast jedem `useFrame`. Die Faktoren hängen nur vom Kalendertag
  ab; der tagesaktuelle Zustand wird jetzt exakt gecacht
  (`seasons.ts`, geteiltes Objekt, nicht mutieren).
- `resolveEffectiveAtmosphereModes(..., out)` als allokationsfreie
  Variante; die Wind-Auflösung (pro Pflanze/Baum und Frame) nutzt
  sie mit Scratch-Objekt.
- `resolveAtmosphereFrame` allokierte im Sternengarten- und
  Blitz-Zweig pro Aufruf neue `THREE.Color`-Objekte — jetzt
  Konstanten.
- Laternen (`DecorationItem3D`) und Lichterketten
  (`FairyLightString`) rechneten pro Instanz und Frame die volle
  Atmosphären-Interpolation nur für den Glow-Faktor; dafür gibt es
  jetzt `getLanternGlowFactor` (per Test exakt gleich zum
  `lanternGlowFactor` der vollen Auflösung).
- `AmbientFauna` (Bienen-Anker, zwei `filter()` pro Frame) und
  `MeadowWildlife` (Gebiets-Pflanzen-`filter()` plus neues
  Perch-`Set` pro Frame) cachen jetzt über die Referenz des
  immutablen Pflanzen-Arrays bzw. wiederverwenden das Set.
- Farbgrading (`PostProcessingEffects`): Ziel- und Lerp-Objekte
  werden wiederverwendet (`*Into`-Varianten in `colorGrading.ts`).
- `getWeatherFogDistances` und `getGroundEffectCounts` geben
  geteilte Konstanten statt neuer Objekte zurück.

Nicht angefasst (bewusst): Die 41 Dateien mit `useFrame` (123
Abonnements, viele pro Pflanze/Pet/Deko) bleiben; Pflanzen haben
bereits LOD (> 14,5 m) und Sway-Abschaltung (> 19 m), Partikel sind
instanziiert und mobil reduziert (Regen/Schnee 0,62×), Schatten
wurden in Abschnitt 5 auditiert. Draw Calls lassen sich ohne Gerät
nur über das Overlay (Abschnitt 2) beziffern.

## 9. Paket E: Hochformat-UI, Sound je Welt, Bundle/Framebuffer

Stand: Paket E. Keine FPS-/Gerätemessung möglich (Abschnitt 2 gilt
weiter); Angaben unten sind Code-Befunde, Logik-Tests und
Bundle-Größen aus dem Produktions-Build.

### Hochformat-UI

- Reine Layout-Logik in `src/ui/responsiveLayout.ts` (Modi
  portrait-compact/portrait/landscape-compact/landscape/desktop,
  Panel-Höhen in dvh, Touch-Ziele ≥ 44 px, Kamera-FOV je
  Seitenverhältnis: 44° quer, bis 58° im schmalen Hochformat statt
  Tunnelblick). Hook re-rendert nur bei Moduswechsel.
- Schmales Hochformat: Kopfbereich zeigt vier Primäraktionen,
  sekundäre (Kamera/Reset/Vollbild/Ausblenden) liegen im
  einklappbaren „Mehr“-Menü; Werkzeuge als vier gleich breite
  Spalten (Icon über Label, 48 px hoch); Kontext-Panels als
  höhenbegrenzte Sheets (42 dvh, intern scrollbar) statt
  bildfüllender Karten; Touch-Controls über dem Dock bzw. quer in
  den Ecken, immer mit Safe-Area (`env(safe-area-inset-*)`).
- Auf grobem Zeiger (`pointer: coarse`) erzwingt CSS global
  mindestens 44×44 px für Bedienelemente; Maus bleibt dicht.
- Der Querformat-Hinweis ist kein blockierendes Modal mehr,
  sondern eine schmale, wegklickbare Leiste; Vollbild erzwingt aus
  dem Hochformat kein Drehen mehr.
- Nicht visuell geprüft: tatsächliche Überlagerungen auf echten
  Geräten (Notch, Gestenbalken, kleine Displays) – bitte auf dem
  Handy in beiden Ausrichtungen ansehen.

### Sound je Welt

- `src/audio/worldSoundscape.ts`: Profil je Area (Tempo, Pausen,
  Wellenform/Filter, Pad-Dichte, Wind-/Blätter-/Regencharakter,
  Tier-/Ereignisraten, Vogelarten) plus reine Mix-Logik für
  Tageszeit (Morgenchor, Abendgrillen, Nacht-Eulen, leisere/
  langsamere Nachtmusik), Wetter und Innen/Außen.
- Verdrahtet über das vorhandene Audiosystem in `gentleSounds.ts`:
  generative Melodie als Random-Walk mit Phrasen-Atempausen statt
  festem 2,1-s-Loop, eigene Blätter-Schicht mit Böen-Modulation,
  Regenoberfläche je Welt (Glas hell, Wald dumpf, Dach im Haus),
  Stereo-Panning von Teich/Quelle/Bach/Wasserfall aus der
  tatsächlichen Quellenposition relativ zur Blickrichtung,
  Musik-Crossfade beim Weltwechsel, Audio-Pause im Hintergrund.
- Nicht akustisch geprüft: Lautstärke-Balance und ob die Profile
  auf Handy-Lautsprecher/Kopfhörern angenehm wirken.

### Performance

- `@react-three/drei` wird nicht mehr importiert: OrbitControls war
  die einzige Nutzung und kommt jetzt direkt aus
  `three/examples` (imperativ erzeugt, Listener-Cleanup bei
  Unmount, gleiche Grenzen/Gesten). Die Dependency steht noch in
  `package.json` und kann beim nächsten Lockfile-Update entfernt
  werden.
- Canvas ohne Alpha-/Stencil-Buffer (Szene rendert opak).
- Kleine Render-Einsparungen: Aufgaben-Zähler und
  Verbrauchsgegenstand memoisiert, Herb-Timer ohne
  Gleichstand-Re-Renders, Audio-Intervall pausiert im Hintergrund.
- Bewusst nicht angefasst: pauschale Qualitätsreduzierung,
  Schatten-/Partikel-Reduktion ohne Gerätemessung, Draw Calls
  (nur über das Perf-Overlay auf dem Gerät bezifferbar).

## 7. Schärfe- und Weltwechsel-Pass (16.12.2026)

Ursache der Pixelbildung/Unschärfe trotz MSAA: Die effektive
Renderauflösung auf Android war DPR-Deckel 1,5 × Composer-Skalierung
0,85 = 1,275 bei Geräte-DPR ~2,6–3,0, und die adaptive Leiter konnte
bis 0,75 × 0,85 = 0,64 absenken — die Szene wurde also auf weniger
als der halben linearen Displayauflösung gerendert und hochskaliert.
MSAA glättet Kanten, kann aber fehlende Auflösung nicht ersetzen.

Änderungen:

- DPR-Deckel 2,0 (Desktop + Mobil), geklemmt auf die echte
  Geräte-DPR (kein Supersampling auf DPR-1-Desktops).
- Keine zusätzliche Composer-Auflösungsskalierung mehr
  (`postResolutionScale` = 1 in allen Stufen).
- Adaptive Leiter: Stufen 1 / 0,88 / 0,76 / 0,65 des Deckels,
  Untergrenze 1,0 (nie unter CSS-Auflösung), Wiederanheben nach
  4 s stabil statt 8 s, Backoff 10 s statt 20 s.
- Anisotropie mobil 8 → 16; prozedurale Texturen mobil eine Stufe
  größer (Boden 768, Nahbereich 512, Mittel 384).
- Idle-Preload nach 3 s: Expanded-Areas-Chunk und alle prozeduralen
  Textursets gestaffelt (ein Set pro Idle-Slice) in den Cache, damit
  der erste Weltwechsel keine synchrone Generierung bezahlt.
- Shader-Warmup per `compileAsync` nach jedem Gebietswechsel.
- Perf-Overlay zeigt zusätzlich Weltwechsel-Dauer (Store-Wechsel
  bis 2. Frame), Textur-Cache (Sets/Hits/Generierungen/
  Generierungszeit) und geschätztes Textur-VRAM.
- Nebenfund: `petCompanions ?? []` / `petEggs ?? []` in
  Zustand-Selektoren erzeugte bei frischem Spielstand pro Aufruf ein
  neues Array → React-Endlosschleife, weißer Bildschirm bei
  Erststart (und der Grund, warum Headless-Screenshots nie gingen).
  Stabile Leer-Arrays behoben das; das Spiel startet headless jetzt
  (SwiftShader, Screenshot selbst scheitert weiterhin am Timeout der
  Software-GPU, Perf-Werte sind ablesbar).
- Grüner Streifen Gartenhaus: 25-mm-Brettfugen, 2,5-mm-Fuge unter
  der Abschlussleiste und bis 172 mm Endspalten der Vertäfelung
  legten die grüne Tapete frei. Jetzt geschlossene Konstruktion mit
  Rückenbrett, 6-mm-Fugen, Leisten-Überlappung und Südwand-Segmenten.

Selbst testen: `?perf=1` öffnen, Weltwechsel 5–10× ausführen und
„Weltwechsel“-Zeile ablesen (erster Wechsel in eine neue Welt darf
länger dauern, Wiederholungen müssen deutlich schneller sein und
nicht wachsen); Textur-Cache-Generierungen dürfen nach dem
Idle-Preload beim Wechseln nicht mehr steigen; DPR-Zeile zeigt die
aktuelle Leiterstufe (Start 2,0 auf dem Handy, Absenkung nur bei
anhaltend langsamen Frames, nie unter 1,0).

## 8. Lichtpool, Terrain-Cache, Staffelung (17.12.2026)

Gefundene Ursachen für Ruckler/Weltwechsel-Hänger:

- **Wechselnde PointLight-Anzahl**: 0 (Erinnerungswald,
  Flüsterbach) bis 9 + 1 Spot (Erste Wiese/Gartenhaus) statisch,
  plus 0–4 Deko-Lichter. Die Lichtanzahl ist Teil des
  Shader-Programm-Keys in three.js – jeder Wechsel kompilierte
  alle beleuchteten Materialien neu. Auch Laufzeit-Toggles
  änderten die Zahl: Feuerschale/Schreibtischlampe an/aus,
  Dachboden-Cutaway, Traumzustand der Quelllichtung,
  ZoneStreaming der Talblick-Laterne, Deko platzieren/entfernen.
- **Terrain-Neugenerierung bei jedem Wechsel**: Geometrie
  (192²/224² Segmente, Höhen-/Farb-Loop über 37k–50k Vertices)
  und Material wurden synchron im Render neu erzeugt und die alte
  Welt disposed – auch beim Wiedereintritt. Das Dispose gab das
  Terrain-Shader-Programm (eigener Cache-Key je Welt) frei.
- **Ein Commit baut die ganze Welt**: Alle Layer (Hauptszenerie,
  Kulissen, Ambient-Details) mounteten im selben Frame.
- `compileAsync` lief ohne Lichtpool-Sync und konnte für eine
  Lichtzahl vorkompilieren, die nie gerendert wird; gestaffelte
  bzw. anfangs unsichtbare Materialien wurden nicht erfasst.

Änderungen:

- **Lichtpool** (`src/world/lightPool.ts`, `LightPool.tsx`):
  Füller-Lichter (Intensität 0, weit unter der Welt) halten die
  sichtbare Gesamtzahl konstant auf 13 Point + 1 Spot (Maximum:
  9 Gartenhaus + 4 Deko). Sync pro Frame vor dem Render
  (Priorität 0.5), allokationsfrei. Echte Lichter unverändert;
  Preis ist die Fragment-Kosten des Maximums in allen Gebieten
  (Startgebiet hatte sie schon immer, adaptive DPR fängt ab).
  Overflow (echte Lichter über dem Ziel) wird im Overlay sichtbar,
  statt Lichter abzuschalten.
- **Terrain-Cache** (`src/world/areas/terrainResources.ts`,
  `src/world/areaResourceCache.ts`): Geometrie + Material je
  Gebiet einmal erzeugt, Wiedereintritt ist ein Cache-Hit ohne
  Neugenerierung/Re-Upload/Rekompilierung. Kapazität alle neun
  Gebiete (≈ 22 MB mobil / ≈ 31 MB Desktop, Proxy aus
  Attributgrößen), aktives Gebiet gepinnt, Dispose nur bei
  Eviction; geteilte Textursets werden nie disposed.
  Idle-Preload baut die Terrains freigeschalteter Gebiete
  chunkweise (4096 Vertices pro Idle-Slice) vor.
- **Gestaffeltes Mounten** (`src/perf/StaggeredMount.tsx`):
  Hauptszenerie + Interaktions-Layer sofort, Kulissen/Ambient
  nach 2 bzw. 4 Frames. Dieselbe Szene am Ende, Arbeit verteilt.
- **Warmup**: Pool-Sync vor jedem `compileAsync`, Zweit-Compile
  6 Frames nach Wechsel/Start (erfasst gestaffelte und anfangs
  unsichtbare Materialien).
- **Overlay**: Zeilen „Lichter (echt/gesamt)“,
  „Shader-Compile“ und „Terrain-Cache“; JSON-Export entsprechend.

Bewusst nicht angefasst: Schatten-Map pro Frame (animierte
Fauna/Wind-Shader brauchen sie), Draw Calls (2022 Mesh-Elemente
im Code, 60 InstancedMeshes – nur auf dem Gerät bezifferbar),
pauschale Detail-/Partikelreduktion.

Selbst testen: `?perf=1` öffnen. „Lichter“-Zeile muss in jedem
Gebiet und bei jedem Lampen-Toggle `… / 13+1S` zeigen (kein
OVERFLOW); „Programme“ darf beim Weltwechsel/Lampen-Toggle nicht
sprunghaft wachsen; „Terrain-Cache“ Hits steigen bei
Wiedereintritt, Misses nur beim allerersten Betreten (bzw. gar
nicht nach Idle-Preload); Weltwechsel 5–10× wiederholen –
Wiederholungen müssen deutlich schneller sein als der erste
Wechsel und nicht wachsen.

## 9. Geräteklassen: Low-End-Profil (26.12.2026)

Zwei Zielgeräte: Xiaomi 14T Pro (Dimensity-9300+-Klasse,
Immortalis-G720) mit voller bisheriger Qualität und Galaxy A05s
(Snapdragon 680, Adreno 610), auf dem das Spiel stark hing/laggte.
Vorher bekamen alle Handys dasselbe „medium"-Profil (DPR-Deckel 2,
13 PointLights + 1 Spot, 1024er-Schattenkarte jeden Frame, Bloom,
Anisotropie 16, Vegetation 0,55).

**Erkennung** (`src/core/deviceTier.ts`, rein/testbar): WebGL-
Renderer-String (GPU-Familie/Modell; Adreno < 660, Mali-G5x/G6xx,
PowerVR = low; Adreno ≥ 660/7xx, Mali-G7xx/Immortalis, Desktop/
Apple = high), Fallback `deviceMemory` (≤ 4 GiB low, ≥ 8 high),
dann Kernzahl. Keine User-Agent-Modellnamen. Desktop bleibt immer
high. Manuelle Übersteuerung `?quality=low|high|auto` (persistiert
unter eigenem localStorage-Key `agfy_quality_override_v1`, getrennt
von Spielstand und Settings; `auto` löscht sie). Sicherheitsnetz:
Ein automatisch als high erkanntes Gerät, das trotz DPR-Leiter am
Boden anhaltend > 26 ms/Frame bleibt (Warmup 8 s + 5 s Sustain),
wird für die Sitzung auf low abgesenkt — nur einmal, nur abwärts,
nie gegen eine manuelle Übersteuerung.

**Low-End-Profil** (hohe Qualität an; „Sparsam" bleibt orthogonal
und bekommt auf Low-End-Geräten zusätzlich das kleine Lichtbudget):

| Stellschraube | High-End-Handy (unverändert) | Low-End |
| --- | --- | --- |
| DPR-Deckel / Leiterboden | 2 / 1,0 | 1,25 / 0,8 |
| Lichtpool-Ziel (konstant) | 13 Point + 1 Spot | 4 Point + 1 Spot, Budget erzwungen |
| Schattenkarte / Frustum / Update | 1024 / ±15 m / jeden Frame | 512 / ±12 m / jeden 2. Frame |
| Bloom | an | aus (Grading + MSAA 2 bleiben) |
| Textur-Anisotropie / Größen-Cap | 16 / 768 | 4 / 512 |
| Vegetationsdichte / Gras-Halme | 0,55 / 5 | 0,35 / 4 |
| Wetter-Partikel | 0,62 | 0,4 |
| Terrain-Segmente | 192 | 128 |
| Sky-Detail | 0,5 | 0 |
| Sternenpfad-DPR-Deckel | 1,5 | 1,1 (Bloom bleibt) |

Lichtbudget: Überschüssige echte PointLights werden nach Priorität
(Intensität × Nähe zur Kamera relativ zur Reichweite, Hysterese
gegen Pendeln) unterdrückt (`visible=false`); Emissive/Halo der
Lampen bleibt, die Gesamtzahl bleibt konstant 4+1, also keine
Shader-Rekompilierung bei Gebietswechseln/Toggles innerhalb des
Tiers. Auf High-End wird nichts unterdrückt (Overflow wird wie
bisher nur gemeldet).

Proxy-Rechnung (393×873 CSS-Viewport, keine Geräte-Messung):
Renderpixel 786×1746 → 491×1091 (−61 %); Lichtauswertungen pro
Frame grob Pixel × PointLights: 17,8 Mio → 2,1 Mio (−88 %);
Schatten-Texel pro Sekunde −87 % (512², halbe Rate); Terrain
73k → 32k Dreiecke je Gebiet.

**Verifikation:** Tier-Klassifikation (A05s low, 14T Pro high),
Override/Persistenz, Laufzeit-Absenkung, Low-/High-Profilwerte,
DPR-Leiter inkl. Erholung nach Transienten und Lichtbudget
(Konstanz, Kamera-Folge, Wiederherstellung) sind unit-getestet.
Geräte-FPS sind damit NICHT bewiesen — das entscheidet die
Testroute auf beiden Handys mit `?perf=1` (Overlay zeigt jetzt
Geräteklasse + Grund + Override und unterdrückte Lichter):
A05s `?perf=1` (muss „low (GPU Adreno 610)" zeigen, DPR ≤ 1,25,
Lichter gesamt 4+1), 14T Pro `?perf=1` („high", DPR bis 2, Lichter
13+1), Gegenprobe `?quality=high` auf dem A05s bzw.
`?quality=low` auf dem 14T Pro, danach `?quality=auto`.

## 10. Zweiter Low-End-Pass: CPU, Draw Calls, Dreiecke (2026-12-27)

Geräte-Messung nach PR #18 (first-meadow, `?perf=1`-Export):
Galaxy A05s (Samsung Browser, Low-Tier korrekt aktiv) 6,1 FPS,
Frame-Ø 163 ms, 432 Draw Calls, 1,25 Mio. Dreiecke, DPR 0,95;
Xiaomi 14T Pro (Brave) 21,5 FPS, 321 Draw Calls, 1,19 Mio.
Dreiecke, DPR am Boden 0,813 — dort fälschlich als low
klassifiziert (maskierter Renderer „Brave", `deviceMemory` 4 GiB).
Fill-Rate war nicht der Engpass; Dreieck-/CPU-Last schon.

Maßnahmen: Transmission am Honigglas entfernt (zweiter kompletter
Opaque-Pass, alle Tiers); Haus-Interior im Low-Tier nur bei
Kamera-Nähe/Figur drinnen; Composer-Output+Grade im Low-Tier ein
Pass, kein doppeltes MSAA; zentrales Schatten-Caster-Budget Low
(Sub-Texel, Transparente, Blattspray-Shells, Fern-Instanzen raus);
Physical-Materialien Low ohne Sheen/Clearcoat/Iridescence;
SkyDome nach opaken Objekten; Fern-LOD-Geometrien (OuterWorld,
Perimeter, Hero-Baum), Terrain Low 112 Segmente, Gras-Halme 3.
DPR-Leiter: Timer in Echtzeit, Severe-Cooldown 0,8 s, Doppelstufe
> 45 ms, Low-Start-DPR 1,0 (Boden 0,813 in ~2,1 s statt ~11 s,
Proxy-Simulation). Tier-Erkennung: bekannte GPU entscheidet
(Adreno 610 → low), RAM ≤ 4 GiB allein ist kein Low-Beleg mehr
(Brave-Deckung), maskierte Renderer starten ggf. high+unsicher mit
schnellerer Demotion; Override läuft nach 7 Tagen ab. Overlay
zeigt Build-ID, CPU-ms, Hitch-Max/-Zähler ungekappt, Renderer,
Leiterstand. Preload-Disziplin Low (Texturen/Chunk/Terrain später
und nur idle), Veil Low 7 Frames, Erststart-Compile sofort.
CPU: Pflanzen memoisiert, Wachstumstick Low alle 5 s (zeitbasiert
integriert, Ergebnis gleich), OBB-Collider gecacht,
Joystick-Knob per Ref statt Re-Render pro Pointermove.

Zielwerte Low (Proxy, Geräte-Export entscheidet): Dreiecke
Richtung ≤ 300k, Draw Calls deutlich unter 200 inkl. Schattenpass.
Nicht bewiesen, bis der nächste `?perf=1`-Export von beiden
Geräten vorliegt (Build-ID, CPU avg/p95, Hitch-Max, Leiterstand,
Dreiecke/Calls mitschicken).

## 11. Wirksame Demotion + Overlay-Diagnose (Perf-Pass 3, Paket C)

Messung 14T Pro (Brave, first-meadow, Build `e117767`): Start
korrekt high, Szene in High-Dichte (1469 Calls, 2,19 Mio.
Dreiecke), 12,1 FPS, CPU-Ø 80,2 ms, DPR am Boden 0,813 — die
Laufzeit-Absenkung auf low wechselte nur das Profil in
GardenCanvas (DPR-Deckel, Lichtpool, Bloom, Schatten), aber alle
Komponenten, die `getGraphicsCapabilities()` direkt lesen
(Vegetationsdichte, Gras-Halme, Partikel, Detailstufen,
Terrain-Segmente), sahen weiter den unveränderten Cache „high".
Ergebnis: „High-Szene im Low-Profil".

Fix: Die Absenkung senkt jetzt zentral den Capabilities-Cache
(`applyRuntimeTierDemotion`, sitzungsweit, überlebt
Error-Boundary-Cache-Reset), verwirft den Terrain-Cache
(Segmentzahl gebacken) und remountet die dichte-tragenden Layer
per Key (Gebiet+Tier, `densityRemountKey`; Terrain/Wetter/
Boden-Effekte per Tier-Key) über denselben Cleanup-Pfad wie ein
Gebietswechsel. Charakter, Kamera, Audio, Save/Store und
Spielerposition bleiben gemountet. Shader-Warmup
(`AreaSwitchWarmup`) läuft beim Tier-Wechsel wie beim
Gebietswechsel. Einmalig pro Sitzung, keine Promotion (Start-low
wird durch schnelles Rendern der leichten Szene nicht widerlegt;
DPR-Leiter erholt sich innerhalb von low bis 1,25). Explizites
`?quality=high` wird nie demotiert (Test-/Nutzerentscheidung,
Override-Ablauf 7 Tage unverändert); die DPR-Leiter senkt auch
dort bis zum Boden. Kosten: ein einmaliger Umbau-Hitch in der
Größenordnung eines Gebietswechsels (Sekundär-Layer gestaffelt
2/4 Frames).

Overlay/Export zusätzlich: Start-Tier, Tier-Wechsel-Zähler +
Grund + Zeitpunkt + Historie (`tierTransitions`), Szenen-Counts
(Meshes sichtbar/gesamt, InstancedMeshes, Instanzen) und
Schatten-Call-Schätzung aus Frames mit/ohne Schatten-Update
(`shadowDrawCallsEstimate`/`mainDrawCallsEstimate`, null =
unbekannt, z. B. High mit Update jeden Frame). Bestehende
Export-Felder unverändert.
Hitch-Max zusätzlich mit Zeitpunkt (s seit Seitenstart) und Phase
aus dem Lade-Flow (`hitches.maxAtSec`/`maxPhase`/
`maxPhaseDetail`: Start, Veil, Area-Wechsel, Laufzeit) — Anlass:
A05s-Baseline `e117767` mit 22,7 s Max-Hitch bei 8,3 FPS
(269 Calls, 904k Dreiecke, CPU-Ø 43,2 ms), ohne Zuordnung nicht
diagnostizierbar.

## 12. Perf-Pass 3: Draw Calls, CPU, Texturen (2026-12-27)

Baselines `e117767` (first-meadow, `?perf=1`): Xiaomi 14T Pro
(Brave, High-Start, Laufzeit-Demotion ohne Dichte-Umbau) 12,1 FPS,
Frame-Ø 82,6 ms, CPU-Ø 80,2 ms, 1.469 Draw Calls, 2,19 Mio.
Dreiecke, Textur-Generierung 72,8 s kumuliert/135 MB. Galaxy A05s
(Low korrekt): 8,3 FPS, Frame-Ø 119,8 ms, CPU-Ø 43,2 ms, 269
Calls, 904k Dreiecke, Hitch-Max 22,7 s.

`cpuAvgMs` misst ab PerfProbe-Registrierung (Priorität 0, letzte
Komponente) bis nach dem Render-Submit: LightPool, Schattenbudget,
`composer.render()` inkl. Schattenpass/Programmwechseln/Uploads
und GPU-Backpressure — nicht die frühe Priorität-0-Simulation,
nicht Vsync/GPU-Ausführung. 80 ms CPU bei 82,6 ms Frame heißt
also Render-Submit/Backpressure bei 1.469 Calls, nicht Sim-Last.

Paket A (Merging/Sektor-Culling/Low-Fern-LOD): StaticBatch backt
statische Teilbäume (Transform+Farbe in Vertexfarben, Gruppen nach
Material/Schatten/Raumzelle), Originale bleiben versteckte
Raycast-Ziele; Ring-InstancedMeshes (nie frustum-gecullt, größte
Tri-Quelle) in Quadranten gesplittet; GlowMushrooms instanziert;
nur Low: Trunk-LOD −1 (428 statt 904 Tris), Perimeter/OuterWorld
reduziert. Proxy-Schätzung: High ≈480–650 Calls / 1,35–1,5 Mio.
Tris, Low ≈170–220 Calls / ≈280k Tris ohne, 340–420k mit
Schatten-Frame. Ziele (<500 High, ≤300k Low inkl. Schatten) damit
nicht nachgewiesen erreicht; Geräte-Export entscheidet.

Paket B (CPU/Texturen): Atmosphären-Interpolation 50-ms-Cache
(~15 Aufrufe/Frame → −77 % Proxy), LightPool-Signatur-Fast-Path +
Low-Auswahl ≤10 Hz (Lichtzahl bleibt framegenau konstant),
Schatten-Safe-Modus auch High (transparente/Mikro-Caster raus),
Preload-Disziplin auch Mobil-High + Deadline-Guard (keine
timeout-erzwungenen Generierungs-Slices im Gameplay; Ursache der
72,8 s war `preloadProceduralTextureSets` aller 25 Kinds 3 s nach
Start), Textur-Generierung −12–18 % bei bit-identischer Ausgabe.

Paket C: siehe §11 (wirksame Demotion, Overlay).

Verifikation integriert: 1.158/1.158 Tests, Lint und Build grün.
Keine Geräte-FPS bewiesen; Testroute: beide Handys `?perf=1`,
first-meadow, Export mit Build-ID/Tier-Wechsel/Hitch-Phase.

## 13. Perf-Pass 4, Paket A: Weltwechsel-Hänger / Erstbesuch (2026-12-27)

Messung 14T Pro (Brave, buildId `7120d04`): Erstbesuch einer neuen
Welt 13–15 s Ladezeit (Hitch-Max 14,0 s, Phase area-switch),
Wiederbesuch 2,79 s. Welt 2 (memory-forest) sehr laggy, Welt 3
(evening-field) kaum. Gerätezeiten sind damit die Baseline; alle
folgenden Zahlen sind Code-Proxys, keine neue Geräte-Messung.

### Inventar: Was blockierte synchron beim Erstbesuch?

| Phase | Vorher (synchron im Mount-Commit hinter dem Veil) | Proxy |
| --- | --- | --- |
| Veil/Modul | Veil-Paint abgewartet, Expanded-Chunk awaitet | Chunk 117 kB / 31 kB gzip — nicht die Ursache |
| Texturen | Fehlende Kinds generierten synchron in `useMemo` beim Mount (25 prozedurale + 26 Building-Kinds, je eigener Cache ohne Preload für Building) | Mobil-High: Boden-Set 768², Hero 512², Mid 384²; gemessen 0,5–3 s/Set, kumuliert 57,9–72,8 s / 107–135 MB für alle Sets. Memory-Forest-Erstbesuch: ~5–8 neue Kinds (leaf-litter 768, moss 768, stone/bark/limestone 512 …) ≈ 8–14 s — Hauptursache, erklärt 13–15 s und warum Welt 3 danach kaum noch zahlte (Kinds schon gecacht) |
| Terrain | Cache vorhanden, aber Idle-Vorbau lief praktisch nie (s. u.) → 192²-Segmente synchron im Render | 37.249 Vertices Höhen-/Farb-Loop + Normalen, ~40–110 ms Proxy |
| Mount | Haupt-Kulisse + Portale/Wegsteine/Pflanzen/Deko/Themen-Layer in einem Commit; Kulissen 129+28 Mesh-JSX (Expanded+Decorations), Themen 328, Laufzeit-Instanzen über Maps ein Vielfaches; organische Geometrien in `useMemo` neu erzeugt | Tausende React/R3F-Objekte + Geometrie-/Material-Konstruktion in einem Frame |
| StaticBatch | Komplettes Backen aller Batches synchron in `useLayoutEffect`, bei jedem Wechsel neu (Dispose beim Verlassen) | Vertexfarb-Loop + Klonen + Merge über die gemergte Dreieckszahl (High ~1 Mio.+) |
| Shader | compileAsync nach Wechsel, aber Enthüllung nach 3/7 Frames unabhängig vom Compile-Ende; Terrain-Programm-Key je Welt, neue Materialvarianten | Rest kompilierte als Hänger im Gameplay |
| PMREM | Nur beim Canvas-Mount (Tag+Nacht), **nicht** pro Wechsel | 0 beim Wechsel |
| Layouts | Baum-Layouts modulweit beim Chunk-Import; Platzierungen/Geometrien in `useMemo` pro Mount | Teil der Mount-Kosten |

Kernursache, warum der vorhandene Idle-Preload nicht rettete:
Mobil startete der Textur-Preload nach 15 s mit
`requestIdleCallback`-Timeout 30 s, und der Deadline-Guard
(Pass 3 B) verwarf jeden timeout-erzwungenen Slice als „kein
Leerlauf". Im Gameplay feuert rIC aber praktisch nur per Timeout —
also endloser Aufschub, Preload lief nie. Terrain-Preload
(Timeout 2 s + gleicher Guard) ebenso. Nur der Chunk-Warmup
(setTimeout ohne Guard) lief. Wiederbesuch 2,79 s = Unmount/
Dispose + Remount + komplettes Neu-Backen + Geometrie-Regenerierung
+ erste Frames, ohne Textur-/Terrain-Generierung (Caches warm).

### Änderungen

- **Prepare-Phase hinter dem Veil** (`src/world/areaPrepare.ts`,
  Meilenstein `prepare`): Fehlende Textur-/Building-Kinds und
  Terrain des Zielgebiets werden vor dem `currentArea`-Wechsel
  gesliced erzeugt (ein Kind = ein Slice, Paint + ehrliches
  Phasen-Detail dazwischen, Terrain in 4096-Vertex-Scheiben).
  Gilt für Switch, Unlock, Teleport und Erststart (Canvas mountet
  erst nach Prepare der Startwelt). Kein Weißbild: Veil steht vor
  jeder Arbeit, Prozent bleibt Meilenstein-Anteil.
- **Nachbar-Preload im Idle** (`AreaPreloadController.tsx`, ersetzt
  die drei alten Idle-Effekte): Nur direkte Portal-Nachbarn
  (areaConnections, nur freigeschaltete), nach Ruhephase, in echten
  Idle-Slices mit Deadline- + Last-Guard (Frame-EMA, Bewegung,
  Tab-Sichtbarkeit, Lade-Flow; `shouldRunIdleSlice`). Modul,
  Texturen, Terrain, Shader-Warmup über Dummy-Szene mit
  Lichtpool-Lichtzahl + echtem Terrain-Material. Abbruch bei
  Wechsel/Tier/Unlock/Flow. StaticBatch wird nicht vorgebakt
  (erforderte Mounten der Nachbar-Kulisse mit Raycast-/Effekt-
  Risiken); stattdessen Cache + geslicetes Backen.
- **StaticBatch gesliced + Cache** (`planStaticBatch`,
  `staticBatchCache.ts`): Gruppen in Zeit-Slices (28 ms hinter
  Veil, 8 ms Gameplay), Originale sichtbar bis ihre Gruppe
  gemergt ist. Ergebnis-Cache je cacheId+batchKey+Tier+HQ+Zelle+
  Transform mit Pfad-/Struktur-Validierung, LRU 32 MB/96 Einträge,
  inUse-Schutz. Cache-Ids an Gebiets-Kulissen (Expanded, Hidden,
  Special, Ambient, Botanical, Outer, Perimeter, Star, Haus,
  Themen-Props je def.id); zustandsabhängige Batches (Pflanzen,
  Deko, Charakter, Pets) bleiben uncached.
- **Mount-Staging**: Interaktions-Layer 1 Frame nach Haupt-Kulisse
  (Portal-Trigger sind datengetrieben), Kulissen/Ambient wie
  bisher 2/4 Frames.
- **Enthüllungs-Gates** (Meilensteine `batch`/`compile`): Veil
  öffnet erst, wenn Backen fertig und Zweit-Compile (Frame 6)
  durch ist, plus Frames-Gate; Sicherheits-Timeout 25 s mit
  ehrlicher Markierung (`gateTimedOut`) statt Hängens.
- **Overlay additiv**: Gebiet als „Nummer · id" (1 first-meadow,
  2 memory-forest, 3 evening-field, Rest Katalogreihenfolge),
  letzter Wechsel mit Erstbesuch (Sitzung)/Wiederbesuch und
  Phasen-Zeiten (Veil/Modul/Textur/Terrain/Mount/Batch/Compile),
  Wechsel-Historie, Preload- und Batch-Cache-Statistik im JSON.
  Bestehende Export-Felder unverändert.

### Proxys vorher/nachher (keine Gerätezeit bewiesen)

- Erstbesuch: Textur-/Terrain-Arbeit bleibt gleich groß, läuft
  aber gesliced mit Fortschritt statt als ein 14-s-Frame; mit
  gelaufenem Nachbar-Preload ist sie beim Wechsel bereits erledigt
  (Prepare ≈ Prüfung). Mount-Commit ohne Interaktions-Layer und
  ohne Generierung; Backen in ≤28-ms-Slices.
- Wiederbesuch: Backen der Kulissen-Batches entfällt bei
  Cache-Hit (nur Anhängen + Verstecken), Prepare ≈ 0 ms; übrig
  bleiben Mount/Dispose/Geometrie-Regenerierung/erste Frames —
  die 2,79 s sollten deutlich sinken, Betrag misst das Overlay
  (Mount/Batch-Phasen).
- Speicher: Batch-Cache ≤ 32 MB Proxy zusätzlich; Nachbar-Preload
  erzeugt nur Kinds der Nachbarn statt aller 25 (weniger
  Heiz-/VRAM-Druck als der alte Desktop-Plan, auf Mobil vorher
  effektiv 0, weil er nie lief).

### Schnittstellen zu Paket B (Tier) und C (Texturen)

- B: Nur `getGraphicsCapabilities().deviceTier` wird gelesen
  (Cache-Key, Preload-Neustart, Warmup-Lichtziel über
  `resolveGraphicsQualityProfile`). Demotion ruft zusätzlich
  `clearStaticBatchCache()` (GardenCanvas); Korrektheit hängt
  nicht daran, der Key enthält das Tier.
- C: Additive Prädikate `hasProceduralTextureSet` /
  `hasBuildingTextureSet` plus bestehende Generatoren;
  `createTerrainBuildJob`/`getCachedTerrainResources` in
  terrainResources. Ein Kind = ein Slice; chunkweise Generierung
  innerhalb eines Kinds wäre ein C-API, das Prepare/Preload ohne
  Umbau aufnehmen (Schritte sind Funktionen). Kind-Listen je
  Gebiet stehen in `src/perf/areaSwitch.ts` und sind aus den
  Kulissen-Dateien abgeleitet; Lücken zeigt das Overlay
  (generierte Kinds je Wechsel + Textur-Cache-Generierungen).

### Risiken / unverifiziert

- Keine Gerätezeit gemessen: Ob Erstbesuch-Veil, Wiederbesuch und
  Preload auf 14T Pro/A05s wie prognostiziert ausfallen, zeigt erst
  der `?perf=1`-Export (areaSwitch-Phasen, preload, batchCache).
- Plan-Sammlung des Batchings (Traverse + Material-Signaturen)
  bleibt synchron im Layout-Effekt; bei sehr großen Bäumen kann
  sie selbst > 28 ms kosten (Mount-Phase im Overlay).
- Ein Textur-Kind blockiert weiterhin monolithisch (bis ~5 s
  Boden-Set mobil-high Proxy), nur eben mit gepaintetem Veil und
  Detail statt Freeze ohne Fortschritt. Idle-Generierung eines
  Kinds friert bei Eingabe entsprechend ein — deshalb nur bei
  stehendem Charakter + gesunder Frame-EMA; Restrisiko bleibt,
  bis Paket C chunkweise generiert.
- Shader-Warmup-Dummy-Szene: compileAsync auf Fremdszene während
  des Render-Loops ist auf dem Gerät unverifiziert (Programm-
  Varianten sind Proxy: Lichtzahl/Fog/Env/Terrain echt, übrige
  Varianten repräsentativ).
- Batch-Cache-Validierung fängt Strukturänderungen, aber keine
  reine Farb-/Materialänderung bei gleicher Struktur und gleichem
  batchKey — der batchKey-Vertrag bleibt die Garantie (für
  ExpandedAreasScenery um Shutter/Floorboard/Spring-Flags
  ergänzt).

Testroute: `?perf=1`, frisch laden, 30 s in Welt 1 stehen
(Preload läuft), dann Welt 2 betreten (Erstbesuch: Veil mit
Prepare-Detail, kein Freeze), zurück und erneut Welt 2
(Wiederbesuch: Batch-Cache-Hits, Phasen im Export), Welt 3
ebenfalls; JSON exportieren (areaSwitchHistory, preload,
batchCache, hitches.maxPhase).
## 14. Frühe Demotion + gelerntes Tier (Perf-Pass 4, Paket B)

Messung 14T Pro (Brave, Build `7120d04`, memory-forest): Start
high, Demotion erst bei 168,6 s, danach 31,7 fps, Frame-Ø
31,5 ms, CPU-Ø 29,0 ms, 430 Calls, 784k Dreiecke, DPR-Boden
0,813. Ursache der späten Demotion: Die alte Regel (Warmup 5 s +
Frame-EMA > 26 ms am DPR-Boden + 3 s Sustain, Hard-Reset bei
jedem Nicht-Boden-/schnellen Frame) feuert nur bei
ununterbrochener Überlast am Boden; in leichteren Gebieten
klettert die Leiter wieder hoch und die Beweislage geht verloren.

Neue Demotion (`stepTierDemotion`, Warmup 2,5 s gegen
Compile-/Upload-Frames, EMA-Hysterese, Sustain-Zähler zerfallen
mit halber Rate statt Hard-Reset, 2 s Grace nach Gebietswechsel
gegen Compile-/Mount-Hitches):

- Severe: Frame-EMA > 40 ms (< 25 fps) am DPR-Boden, 1,5 s
  Sustain → Entscheidung ~4 s nach Überlast-Beginn. 66 ms
  (2× 33-ms-Budget) wäre zu lax — schon 31,5 ms Frame-Ø fühlte
  sich „sehr laggy" an.
- Moderat: Frame-EMA > 26 ms am DPR-Boden, 4 s akkumuliert
  → ~6,5 s.
- CPU-gebunden: CPU-EMA > 33 ms (30-fps-Budget) für 2 s,
  unabhängig vom DPR-Boden → ~4,5 s. DPR-Senkung kann
  Main-Thread-Arbeit nicht senken, nur die Szenen-Dichte.
  CPU-Messung im `AdaptiveDprController` (Priorität 0→2 wie
  PerfProbe), nur wenn die Demotion scharf ist (Auto + high);
  `?quality=high` wird weiterhin nie demotiert, starke
  Geräte/Desktop (EMA ~16,7 ms) erreichen keine Schwelle,
  Einzel-Hitches füllen keinen Sustain (EMA-Eingang gekappt).

Gelerntes Tier (`agfy_learned_tier_v1`, getrennt von
Spielstand/Settings/Override, nur mobil + Auto-Sitzung):
Demotion persistiert `low`, anhaltend schnelle High-Sitzung
(EMA ≤ 20 ms, 20 s akkumuliert) persistiert `high`. Nächster
Start baut direkt richtig. Ablauf 30 Tage = Probe über die
Klassifikation (gelerntes low wird innerhalb der TTL nie durch
die leichte Szene widerlegt). Fingerprint aus Renderer,
Mobil-Flag, Display-Klasse (0,5-MP-Schritte), RAM-Bucket und
Kernzahl; Hardware-Wechsel-Signale invalidieren, Melde-
Schwankungen desselben Geräts (Brave: RAM 4↔8 GiB, 7↔8 Kerne)
nicht. Vorrang: Override > Software-GL > gelerntes low >
bekannte GPU/Desktop > gelerntes high > Heuristik.
`?quality=auto` löscht Override und gelerntes Tier (Reset/
Probe-Start). Overlay/Export zusätzlich: `deviceTierSource`,
`learnedTier`/`learnedTierSource`/`learnedTierExpiresAt`,
Demotion-Grund + Zeitpunkt (vorhanden: `tierTransitions`).

Risiko Fehl-Demotion: Ein starkes Gerät mit anhaltend schweren
Frames nur in einem Gebiet (z. B. Welt 2) wird demotiert und
lernt low für 30 Tage — gewollt, solange die High-Szene dort
nachweislich zu teuer ist; nach einem Perf-Pass, der High
billiger macht, bleibt low bis Ablauf oder `?quality=auto`/
`?quality=high`. Geräte-FPS sind damit nicht bewiesen;
Testroute: 14T Pro Brave `?perf=1` (erster Start: Demotion
< 15 s mit Grund im Export, zweiter Start: direkt low,
„gelernt low"), Gegenprobe `?quality=auto` (Probe-Start high),
A05s unverändert low (Adreno 610).
## 15. Perf-Pass 4, Paket C: Erinnerungswald + Texturen (2026-12-27)

Baseline (14T Pro, Brave, buildId `7120d04`, memory-forest nach
Demotion auf low): 31,7 FPS, Frame-Ø 31,5 ms, p95 49,6 ms,
CPU-Ø 29,0 ms (Render-Submit/Backpressure, §12), 430 Calls
(Main ~295 + Schatten ~135), 783.719 Dreiecke, 684 sichtbare
Meshes, Texturen 215, Programme 336, Textur-Cache 24
Generationen/57,9 s/107 MB geschätzt. Welt 2 „sehr laggy",
Welt 3 (evening-field) kaum — Inventar erklärt den Unterschied:
Nur der Erinnerungswald hat 28 nahe Bäume in Nahdetail ohne
Tier-LOD, dazu die höchsten OuterWorld-Zahlen (96 Bäume/76 Farne
gegen 76/42 im Abendfeld).

Inventar memory-forest (Proxys aus Geometrie-/Codezählung, keine
Geräte-Messung; „alle" = ohne Frustum-/Schatten-Culling):

| Layer | Calls (alle) | Dreiecke (alle) | Anmerkung |
| --- | ---: | ---: | --- |
| Waldbäume 28× (Stamm/Krone/Spray) | 84 | 195.308 | Stamm detail 2 ≈3,9k, Krone detail 2/leaf72 ≈3,2k je Baum, auch im Low-Tier; Kronen/Sprays wegen Wind-Shader (lokale Koordinaten) nicht mergebar |
| Wald-Rest (Farne/Felsen/Trittsteine) | ~8 | ~8k | Farne 2 InstancedMeshes mit Schatten |
| ExpandedAreasDecorations | ~25 | ~75k | Blumen-Spray 704×48=33,8k + Schatten, Pilze 252×48=12,1k + Schatten, Büsche 3×3,3k, Gras/Moos/Felsen/Kies instanziert |
| OuterWorld (Low-LOD vorhanden) | ~90 | ~165k | Bäume 96×≈1,07k=102k, Büsche 760×56=42,6k, Blumen/Farne/Felsen; Sektor-Culling zeichnet nur einen Teil |
| Terrain (Low 112 Segmente) | 1 | 25k | |
| Übrige Layer (Themen-Props 9, Portale, Magie, Spezial, Fauna, Charakter, Wetter …) | Rest | Rest | überwiegend StaticBatch/instanziert; 684 sichtbare Meshes sind größtenteils versteckte Batch-Originale + Kleinteile, nicht 684 Calls |

Maßnahmen Paket C:

- **Waldbäume instanziert + Low-LOD** (`areas/memoryForestTrees.ts`):
  Gruppen Ring (innen ≤22 m/außen) × Quadrant × Formvariante =
  16 Gruppen × 3 Teile = 48 InstancedMeshes statt 84 Einzel-Meshes
  (gezeichnet nur der Frustum-Anteil, Proxy ~54 → ~25 Baum-Calls).
  Instancing statt Merging, weil der Wind-Shader lokale
  Positionen braucht — Bewegung bleibt exakt. Kronenfarbe als
  Instanzfarbe (Material Weiß wie Horizontwald). High-Geometrie
  unverändert (detail 2/leafCount 72/Spray 46/44). Low: innen
  detail 1/leafCount 36/Spray 28, außen Stamm detail −1, Krone
  detail 0/leafCount 12, Spray 16. Proxy alle Bäume:
  195.308 → 59.896 Dreiecke (−69 %; innen 82.700 → 40.104,
  außen 112.608 → 19.792). Außen-Streaming jetzt 9 statt 16
  useFrame-Abonnements (Gruppen-Schwerpunkt statt Einzelbaum).
  Schatten Low: Außen-Instanzen fallen unter die Fern-Instanz-
  Regel des Schattenbudgets (>24 m, wie Horizontwald), Spray-
  Shells waren schon unterdrückt, Innen-Bäume werfen weiter.
- **Decorations Low-LOD/Schatten** (alle erweiterten Welten, nur
  Low): Blumen-Spray detail 0 (704 → 220 Dreiecke), Busch
  detail 1/leafCount 20 (1.560 → 1.040), Akzentcluster 6 statt
  11 Knospen (1.760 → 960), Felsen detail 2 statt 3. Pilze/
  Blumen/Busch-Akzente/Farne (Wald) und Horizont-Büsche werfen
  im Low-Tier keinen Schatten mehr (klein bzw. außerhalb der
  ±12-m-Schattenkarte, Ring-/Sektor-Sphären erzwangen den
  Schatten-Pass trotzdem). Proxy Schatten-Ersparnis allein
  Blumen+Pilze ≈ 23k Dreiecke + 2 Calls je Schatten-Update.
- **Per-Frame-JS**: Laternen-Glühen in ExpandedAreasDecorations
  von Voll-Atmosphärenauflösung pro Frame auf 10 Hz +
  `getLanternGlowFactor` (per Test exakt gleich). Übrige
  useFrame der Welt (Portale/Themen/Magie/Fauna) sind klein
  bzw. schon gedrosselt und blieben unverändert.
- **Texturen — keine Neugenerierung nach Demotion** (Sticky-
  Größe): Fordert ein Konsument nach high→low ein kleineres Set
  an, als schon generiert vorliegt, wird das vorhandene größere
  wiederverwendet statt dasselbe Kind ein zweites Mal zu
  generieren (zweites GPU-Set + Sekunden CPU). Das war Teil der
  24 Generationen/57,9 s.
- **Texturen — Low-Größen konsequent**: Boden 512 (wie bisher),
  übrige Sets max. 384 (Hero 512 → 384 = −44 % Texel/VRAM/
  Generierung), Glas 256. High unverändert.
- **Texturen — Preload-Umfang**: Idle-Preload generiert nur noch
  Material-Kinds + Terrain-Kinds freigeschalteter Welten statt
  aller 25 Sets. Boden-Sets verschlossener Welten (je ≈9,8 MB
  geschätzt, brook-bank im Desktop-Profil teuerstes Kind) und
  das konsumentenlose `sand` entfallen. Proxy Schätzung:
  alle 25 Sets mobil-high 135,1 MB → 3 freigeschaltete Welten
  105,9 MB (high) bzw. 61,7 MB (low-Größen). Fehlende Sets
  entstehen wie bisher synchron unter dem Übergangs-Schleier
  beim ersten Betreten; Idle-Disziplin/Deadline-Guard
  unverändert (Schnittstelle zu Paket A: nur der `kinds`-
  Parameter des Preload-Aufrufs in GardenCanvas).
- **Session-Cache (IndexedDB/Cache API) geprüft und abgelehnt**:
  `getProceduralTextureSet` ist synchron und wird im Render/
  useMemo konsumiert; ein asynchroner Cache bräuchte Platzhalter
  + Material-Tausch oder einen blockierenden Hydrations-Schritt
  vor dem ersten Frame. Die Sets der Startwelt werden ohnehin
  synchron gebraucht, bevor eine IDB-Lesung fertig wäre — der
  Cache könnte nur Preload-Kinds sparen, die jetzt schon nur in
  echter Idle-Zeit entstehen. Dazu PNG-Encode/-Decode von
  3 Canvases je Kind (rauschige Albedo komprimiert schlecht,
  Größenordnung 1–2 MB je Set, 25–50 MB gesamt, Quota/Eviction
  geräteabhängig) und Build-Invalidierung (BUILD_ID ist im
  Dev-Build konstant — veraltete Texturen nach Generator-
  Änderung wären ohne manuelle Versionspflege möglich). Nutzen/
  Risiko steht in keinem Verhältnis zu Sticky-Größe +
  Preload-Umfang; bei Bedarf später als reiner Preload-Hydrator
  mit Versionskonstante nachrüstbar.

Proxy-Erwartung memory-forest Low (keine Geräte-Messung):
Dreiecke −135k (Bäume) −23k (Blumen/Pilze-Schatten) −weitere
Schatten-/Detailposten, Calls Main −~30 (Bäume), Schatten
−~15–25 (Außenbäume/Farne/Blumen/Pilze/Büsche). Ob damit das
Low-Ziel (<200 Calls/≤300k Dreiecke inkl. Schatten) erreicht
wird, entscheidet der nächste `?perf=1`-Export; die übrigen
Layer (OuterWorld-Sektoren, Themen-Props, Fauna/Charakter)
bleiben die nächsten Posten, falls nicht.

Verifikation: neue Tests memoryForestTrees (Gruppierung,
High-Detail unverändert, Low-Proxy <75k) und
proceduralTextures (Low-Kappen, Sticky, Preload-Umfang);
Gesamt-Tests/Lint/Build siehe Commit. Geräte-FPS und Sicht
(Wind-Bewegung der instanzierten Kronen, Low-LOD-Silhouette,
fehlende Low-Schatten) sind damit NICHT bewiesen.

## 16. Perf-Pass 4: Integration A+B+C (2026-12-27)

Basis `main` `7120d04` (Merge PR #20), lokale Commits A `539ba4c`, B `c7860db`, C `6bfc3b6` auf `feat/perf4-area-switch-cpu`, kein Push/PR/Merge ohne Raphaels Anweisung. Ausgangsmessung 14T Pro Brave, memory-forest (Welt 2; Welt 1 first-meadow, Welt 3 evening-field) nach Demotion: 31,7 FPS, frameAvg 31,5 ms, cpuAvg 29,0 ms, 430 Calls (Main ~295 + Schatten ~135), 783.719 Tris, Demotion erst bei 168,6 s, Erstbesuch neue Welt 13–15 s (Hitch-Max 14,0 s area-switch), Wiederbesuch 2,79 s, Texturen 57,9 s/107 MB.

Integration: Paket Cs Preload-Umfang (nur freigeschaltete Welten) ist durch Paket As Nachbar-Preload (nur direkte Portal-Nachbarn, Idle-Slices mit Last-Guard) ersetzt — engerer Umfang, gleiches Ziel; Cs Sticky-Größe und Low-Texturgrößen bleiben wirksam. Paket Bs gelerntes low bleibt bis TTL (30 Tage) oder `?quality=auto`/`?quality=high` bestehen, auch wenn A/C die Szene billiger machen (bewusst, sonst wäre Lernen bei jedem Deploy wertlos).

Verifikation Integration: 1.213/1.213 Tests (98 Dateien), Lint und Build grün. Geräte-FPS/-Zeiten und Sicht unbewiesen.

Testroute (ersetzt frühere Routen): 14T Pro Brave `?perf=1&quality=auto`: Welt 1 30 s stehen (Demotion < 15 s mit Grund oder direkt „gelernt low“ beim 2. Start) → Welt 2 Erstbesuch (Veil-Fortschritt, kein Freeze; Export mit `areaSwitchHistory`/Phasen) → zurück Welt 1 → Welt 2 Wiederbesuch (Phasen Mount/Batch) → Welt 3; Exporte pro Welt. A05s `?perf=1`: Start low, Welt 1→2→1→2→3, Exporte mit Switch-Phasen, Calls/Tris/CPU in Welt 2. Sicht: Erinnerungswald-Kronen/Wind, Low-Schatten, Texturschärfe Low.

## 17. Perf-Pass 5, Paket B: Compile/Mount/Preload/Batch-Cache (2026-12-28)

Basis `3b9b4ab` (= `main` `1d4d8cc`-Baum), Branch `feat/perf5-b`, kein Push/PR/Merge. Ausgangsmessungen 14T Pro Brave, gelernt low: star-garden Erstbesuch 63,1 s (Textur 17,6, Mount 7,9, Batch 0,6, Compile 24,3, ~12,3 nicht zugeordnet; Preload 0/0, Batch-Cache 0 Hits/15 Misses, 246 Programme); memory-forest Erstbesuch 19,8 s (Compile 13,1, Textur 0, Cache 0/55, 251 Programme); first-meadow Erstbesuch 45,8 s (Compile 22,4, Textur 13,9, Mount 4,1, 284 Programme); first-meadow Wiederbesuch 18,3 s (Compile erneut 13,2, Textur/Terrain 0, Cache erst jetzt 22 Hits/57 Misses, 321 Programme). Overlay-Schätzung kaputt (277 Calls, Schatten ~450/Main ~0).

Ursachen (Code-Belege):
- **Compile bei jedem Wechsel**: `AreaSwitchWarmup` rief `compileAsync` auf die gesamte Szene bei Commit, Frame 6 (Enthüllungs-Gate) und ggf. Frame 54. `compileAsync` ruft in three 0.187 zuerst synchron `compile()` (Traverse + `prepareMaterial` für jedes Material). Programme sind parameter-gecacht, aber tausende Materialinstanzen wurden je Wechsel dreimal vorbereitet, das Gate wartete auf alle Varianten inkl. unsichtbarer Layer, und die Frames dazwischen renderten mit unfertigen Programmen. Variantenursachen: `MeshPhysicalMaterial` ist das Projekt-Standardmaterial (153 JSX- + 68 Code-Stellen; clearcoat 118×, sheen 134×, iridescence 34×, vertexColors 95×, Maps je Slot), jede Define-Kombination (Maps, Vertexfarben, Instancing, receiveShadow, Licht-/Schattenlicht-Zahl, Fog, Env) ist ein eigenes großes Programm — Wachstum 246 → 321 über die Gebiete. Transmission kommt nirgends mehr vor. Lichtzahl ist per Lichtpool je Tier konstant (low 4+1), real 2+0 in star-garden wird per Füller kompensiert; der Preload-Dummy baute dagegen eigene Lichter ohne `castShadow`-Directional und kompilierte Varianten mit falscher Schattenlicht-Zahl.
- **Mount + 12,3 s Rest**: Phasen waren keine Partition (Batch nur CPU-Slice-Summe statt Wandzeit, Plan-Traverse/Signaturen ungemessen im Mount-Commit, Frames-/Stagger-Warten während Compile-Stalls nirgends). Stagger-Layer mounteten in 3 Blöcken; das Batch-Gate nutzte eine Frame-Karenz statt echter ausstehender Layer (Race bei Stall-Frames/Fallback-Timer).
- **Preload 0/0**: Ruhephase 2,5 s + `requestIdleCallback` (30-s-Timeout, `didTimeout` = verwerfen) + Frame-EMA-Gate > 26 ms. Bei 26,5 FPS (37,7 ms) konnte das Gate nie öffnen; bei Besuchen < ~32 s wurde der rIC vor dem ersten Feuern abgebrochen (nicht einmal Defer gezählt). Bewegte Figur blockierte auch asynchrone Schritte.
- **Batch-Cache**: 0 Hits beim Erstbesuch ist korrekt (kein Eintrag); Hits kamen beim Wiederbesuch (22). Ohne Miss-Gründe war das nicht von Fehlern unterscheidbar. Leer-Ergebnisse (nichts gemergt) wurden gecacht und hätten späteres echtes Mergen als „Hit" blockiert. Signaturen waren ~920 Zeichen (40 Felder inkl. Defaults), Proxy 45 ms/3000 auf Desktop.
- **Schatten-Schätzung**: Differenz zweier Frames mit/ohne Schatten-Update; stammen sie aus verschiedenen Gebieten, übersteigt sie die aktuelle Gesamtzahl.

Änderungen (nur Paket-B-Dateien + neue `src/perf/shaderWarmup.ts`, `src/perf/shadowEstimate.ts`):
- **Inkrementelles Varianten-Compile** (`shaderWarmup.ts`, GardenCanvas): Signatur-Dedupe (nur Define-relevante Felder; Farbe/Roughness/Textur-UUID sind Uniforms bzw. Slot+Kanal+Farbraum), Sitzungs-Registry mit Scope (Lichtzahl/Schatten/Fog/Env/Tier — Lichtpool-Konstanz unberührt), Compile nur neuer Varianten über Dummy-Szene mit `targetScene` = echte Szene. Reveal-kritisch (sichtbar im Frustum) gatet mit 3-s-Budget, Rest in Hintergrund-Tranchen (Sync gesliced, Einreichung ohne Warten auf Fertigstellung, Vorrang vor Preload). Wiederbesuch ohne neue Varianten: kein Compile-Aufruf. Sync/Warten/Sammeln/Varianten/Programme getrennt im Overlay.
- **Gate-Budgets** (Loading-Controller): Batch 4 s, Compile 6 s Rückfall statt 25 s; Batch darf nach Enthüllung in Slices weiterlaufen (Bild jederzeit korrekt). Timeouts ehrlich markiert.
- **Phasen-Detail-Registry** (areaSwitch): Zeitstempel aller Meilensteine, Segmente partitionieren die Gesamtzeit, Rest explizit; Batch-Wandzeit + Plan-Zeit; Stagger-Registry statt Frame-Karenz; Stagger-Gruppen feiner (7 Frames), Fallback-Timer gestaffelt.
- **Preload-Scheduler**: Poll statt rIC, Gate je Schrittart (Modul/Shader async auch bei Bewegung, Terrain gesliced, Textur nur bei ≥1,5 s Standzeit), Reihenfolge Modul → Terrain → Shader → Texturen über alle Nachbarn, Defer-Gründe/Fortschritt im Overlay. Warmup-Dummies über `targetScene` (echte Lichtzahl), ohne versteckte Textur-Generierung, Registry-Markierung.
- **Batch**: Signatur ohne Default-Felder (921 → 305 Zeichen im Proxy, Gleichheit exakt), Plan-Zeit gemessen, Miss-/Store-Gründe + Hit-Rate im Overlay, Leer-Ergebnisse werden nicht gecacht.
- **Overlay**: Schatten/Main sanitisiert (Summe = Gesamt oder ehrlich unbekannt), Segmente/Compile-Split/Batch-Wand/Preload-Gründe als Zeilen + additive JSON-Felder (`switchDetail`, `switchDetailHistory`, `preloadDetail`, `batchCache.events/hitRate`).

Proxys (Desktop, keine Geräte-Messung): Signatur 921 → 305 Zeichen; Plan/Bake synthetisch 3000 Meshes ~107–180/113–186 ms (Shared-CPU-Rauschen, keine präzise Quote). Erwartung Gerät: Wiederbesuch-Compile von 13,2 s auf Sammelzeit + ggf. wenige neue Varianten; Erstbesuch-Gate ≤ 3 s Compile-Warten statt 13–24 s, Rest Hintergrund. Ob Erststart < 5 s / Erstbesuch-Veil < 3 s / Wiederbesuch < 1 s erreicht werden, hängt zusätzlich an Paket A (Texturen) und ist erst mit Geräte-Export beweisbar.

Risiken/unverifiziert: Signatur ist Define-Approximation — übersehene Differenz = Sync-Compile beim ersten Draw (Hänger), nie falsches Bild. Depth-Programme des Schattenpasses werden nicht vorgewärmt (klein, entstehen beim ersten Schatten-Render). Kritikalität nutzt Kamera-Frustum beim Commit (Kamera ggf. noch nicht am Spawn) — Budget + Hintergrund fangen das ab. Hintergrund-Compile kann bei Budget-Ablauf erste Draws stallen. Keine Geräte-/Sichtprüfung in diesem Paket.

Testroute: 14T Pro Brave `?perf=1`: Welt 1 (Erststart: Compile-Split, Segmente Rest ~0) → 30 s stehen (Preload-Schritte/Defer-Grund) → Welt 2 Erstbesuch → Welt 1 Wiederbesuch (Varianten neu ~0, Compile-Warten ~0, Cache-Hit-Rate/Gründe) → Welt 5; JSON je Welt mit `switchDetailHistory`. A05s: Start low, 1→2→1→2→3.

## 18. Perf-Pass 5: Integration A+B+C (2026-12-28)

Basis `main` `1d4d8cc` (Merge PR #21), Branch `feat/perf5-loadtime`, kein Push/PR/Merge ohne Raphaels Anweisung. Ausgangslage 14T Pro Brave, gelernt low: 20–30 FPS, Erststart 55 s, Welt-Erstbesuch 15–20 s; star-garden Erstbesuch 63,1 s (Compile 24,3, Textur 17,6, Mount 7,9, ~12,3 nicht zugeordnet, Preload 0/0, Batch-Cache 0 Hits); memory-forest 20,1 FPS/664 Calls/781k Tris/CPU-Ø 45,1 ms, Erstbesuch 19,8 s (Compile 13,1, Textur 0); first-meadow 14,5 FPS/480 Calls (Schatten ~389)/859k Tris, Erstbesuch 45,8 s (Compile 22,4, Textur 13,9); first-meadow Wiederbesuch 15,3 FPS/937 Calls/1,23M Tris/CPU-Ø 59,2 ms, 18,3 s (Compile erneut 13,2, Textur 0); Programme 246 → 321.

Paket A (Textur-Prebake): 118 Basis-Sets/354 WebP-Dateien zur Build-Zeit (sharp als devDependency, in `npm run build` eingehängt, gitignored, Content-Hash-Namen + Manifest, keine Binärdateien im Repo), Runtime-Loader nur Area-Kinds parallel (Konkurrenz 4), Cache API mit Selbst-Invalidierung über Hash-URLs, Fallback Generierung (Dev/kein Manifest). Größen: prozedural desktop 7,56 / mobil 4,45 / low 2,68 MB, Building desktop 1,74 / mobil 0,72 MB, dist gesamt +16,50 MB; pro Area low first-meadow 2,58 MB, memory-forest 1,60 MB, star-garden 1,56 MB. Height-Map nirgends gebunden, wird nicht mehr generiert. VM-Generierung aller Kinds mobil 1.980 ms/low 910 ms + Building 632 ms (Handy ~30× langsamer). Prebake lokal 37,7 s, Build gesamt 47,7 s auf geteilter VM; CI ungemessen, Lockfile unberührt (CI: `npm install --legacy-peer-deps`).

Paket B (Compile/Mount/Preload/Batch): siehe §17. Inkrementelles Varianten-Compile mit Signatur-Dedupe und Sitzungs-Registry, Reveal-Gate nur sichtbare Varianten mit 3-s-Budget, Rest Hintergrund; Wiederbesuch ohne neue Varianten ohne Compile-Aufruf. Preload-Scheduler ohne rIC (EMA-Gate konnte bei 37,7 ms nie öffnen). Phasen partitionieren die Gesamtzeit mit explizitem Rest. Batch-Signatur 921 → 305 Zeichen, Miss-Gründe, Leer-Ergebnisse nicht gecacht. Overlay-Schatten/Main sanitisiert.

Paket C (Low-FPS): Kernbefund: gelernt-low senkte nur Vegetation/Außenwelt/DPR/Lichter — Haus/Themed-Props/Charakter/Pflanzen/Deko hatten keine Tier-Dichte (first-meadow 3.385 Meshes, Schatten-Calls 389–443). Schatten Low: Extent 12 → 9,5 m, Update alle 3 Frames, Caster-Budget drastisch (tiny/flat/small-instanced/far). OuterWorld/Deko/Lavendel/Birken/Talbäume/Becken Low-LOD und Dichte runter, Batch-Zellen eigener Layer Low 24 m, Vegetationsdichte 0,35 → 0,27. DPR-Leiter erkennt CPU-Bindung und erholt Richtung Startstufe statt am Boden zu kleben. Ziele <200 Calls/≤300k Tris/CPU-Ø <15 ms/stabil ≥30 FPS sind damit nicht bewiesen und in first-meadow/memory-forest ohne Tier-Dichte für Haus/Themed/Charakter/Pflanzen nach Paket-C-Einschätzung nicht erreichbar.

Integration: AreaPreloadController lädt Nachbar-Kinds jetzt über den Prebake-Loader statt synchroner Generierung im Gameplay (Fallback bleibt Prepare-Phase); PerfOverlay exportiert `texturePrebake` (Laden vs. Cache-Hit vs. Fallback). B/C-Commits lagen interleaved auf einem geteilten Worktree und wurden per Cherry-Pick getrennt (A `9e22cc2`, B 8 Commits, C 7 Commits).

Verifikation Integration: Tests/Lint/Build siehe Commit (Build inkl. Prebake). Gerätezeiten/-FPS und Sicht (WebP-Normal-Maps, Low-Schatten/-Dichten, DPR-Erholung) unbewiesen. Ziele Erststart spielbar <5 s, Erstbesuch-Veil <3 s, Wiederbesuch <1 s sind Proxys, keine Messung.

Testroute (ersetzt frühere Routen): 14T Pro Brave `?perf=1`: kalter Erststart Welt 1 (Start-Phasen, `texturePrebake`, Compile-Split, Segmente Rest ~0) → 30 s stehen (Preload-Schritte/Defer-Grund) → Welt 2 Erstbesuch → Welt 1 Wiederbesuch (Varianten neu ~0, Compile-Warten ~0, Batch-Hit-Rate) → Welt 2 → Welt 3 → Welt 5; zweiter Start (Cache-Hits, keine Downloads); Exporte pro Welt mit `switchDetailHistory`. A05s `?perf=1`: Start low, 1→2→1→2→3, Exporte mit Calls Main/Schatten, Tris, CPU-Ø, DPR. Sicht: Texturschärfe/Relief (WebP), Schatten bei 9,5 m, Lavendel/Birken Low, Haus/Props/Charakter. Save liegt lokal im Browser — keine Website-Daten löschen.
