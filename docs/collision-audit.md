# Kollisions-Audit (Paket C)

Struktur, Kategorien und Ergebnisse der vollständigen Kollisionsprüfung
aller neun Welten. Regressionstests: `src/world/collisionAudit.test.ts`.

## Architektur

Eine Registry in `src/world/worldCollision.ts`, gespeist aus denselben
Specs wie das Rendering (keine handduplizierten Positionslisten):

| Kategorie | Quelle | Form |
|---|---|---|
| Feste Hindernisse (rund) | `getAreaStaticCircleColliders(area)` – Bäume (`sceneryTreeLayout`, `firstMeadowPropLayout`), Felsen, Pfosten, Außenwelt (`OuterWorldScenery`), Nebenweg-Props (`hiddenSidePaths`), Interaktions-Props (`worldInteractionCatalog`) | Kreis + Höhe (+ optional `minActorY` für Deck-Ebene) |
| Feste Hindernisse (eckig) | `getAreaStaticObbColliders(area)` – Gewächshauswand (45 Segmente) + Eingangspfosten/-flügel, Hauswände/-möbel, Bänke, Brückengeländer, Zäune, Ruinenwände, Kräutertisch | OBB |
| Dynamisch | Gartenhaus-Tür (offen/geschlossen), Tore (Pfosten immer, Flügel zustandsabhängig), Spieler-Dekorationen (Footprint × Skalierung, nur Boden-/Flächen-Montage), Rollball (nutzt dieselbe Registry) | OBB/Kreis |
| Begehbar (Containment statt Collider) | Teichufer, Bachkanal + Trittsteine + Brücke, Quellkanal, Baumhaus-Deck/Treppe, Dachboden, Gebietsradius | analytisch |
| Interaktiv ohne Bodenkreis | Wandklappen, Bodenbrett (`colliderRadius: 0`), Sitzflächen (Pose umgeht Kollision, Aufsteh-Position geprüft frei), Sammel-Patches mit sichtbarer Basis | – |
| Dekorativ / weich | Farne, Hängekörbe, hohe Lampen über Kopfhöhe, Papierboote, Tiere untereinander | kein Collider (bewusst) |

Bewegung: positionelles Push-out in zwei Pässen, bei bekannter
Vorposition in ≤ 0,12-m-Substeps zerlegt (kein Tunneln durch dünne
Wände/Zäune bei großen Frame-Schritten). Figur und Pets nutzen
denselben Resolver; schwimmende Enten dürfen Wasserflächen betreten.

## Collider-Bestand je Welt (statisch)

| Welt | Kreise | OBBs | Schwerpunkte |
|---|---:|---:|---|
| Erste Wiese | 161 | 27 | Haus, Teich, Zäune, Brücke, alle Bäume inkl. Außenring |
| Erinnerungswald | 148 | 1 | Bäume, Ruine, Nebenweg, Bank |
| Abendfeld | 112 | 1 | Pergola, Bank, Außenwelt |
| Sterngarten | 107 | 1 | Becken, Säulen, Bank |
| Gewächshaus | 93 | 50 | 45 Wandsegmente + 4 Eingang + Kräutertisch |
| Baumhaus | 116 | 0 | Eiche, Pfähle, Deck-Containment |
| Geheime Lichtung | 126 | 1 | Quelle, Schrein, Ruinen, Bank |
| Sonnenlichtung | 102 | 3 | Birken, Ruinenwände, Bank, Rollball |
| Flüsterbach | 126 | 3 | Kanal/Trittsteine/Brücke, Felsen, Bank |

## Behobene Fehler (Schwere)

- **Kritisch:** Gewächshaus-Glaswand hatte gar keinen Collider
  (Durchlaufen überall). Jetzt 45 Segment-OBBs am Glasradius,
  Eingang exakt ausgespart, Pfosten + offene Flügel als OBBs,
  Lüftungsklappe ohne Zusatzkreis (keine Beule).
- **Hoch:** Tunneln durch dünne OBBs bei 0,43-m-Frame-Schritten
  (Substeps); 11 Außenring-Bäume der ersten Wiese durchlaufbar;
  offene Tore ohne Pfosten-/Flügel-Collider; erweiterte Bänke als
  fetter Kreis (Luftwand + Aufsteh-Position im eigenen Collider);
  Portal-Ankunft Geheimlichtung→Erinnerungswald im Nebenweg-Fels;
  Spawn/Wegpunkt Wiesenmitte im Laternen-Collider.
- **Mittel:** unsichtbare Kreise an Wandklappen/Bodenbrett;
  Deck-Lichter blockierten den Boden unter dem Baumhaus;
  Dekorationen ignorierten Skalierung und Montageart (Wand-Deko
  erzeugte Bodenkreis); Teleport landete 0,65 m neben dem Wegpunkt;
  Rollball kollidierte nur mit einem hartkodierten Kreis;
  Kräutertisch als Kreis statt OBB; Boot-Aufsteh-Position im
  Kanalrand; Bank-Aufsteh-Positionen in Nachbar-Collidern
  (Sammelspot/Kristall/Bachufer) – jetzt Spec-Daten je Bank.

## Geprüft und in Ordnung

- Alle Portal-Ankünfte, Standard-Spawns, Teleport-Wegpunkte,
  Sitz-Aufsteh-Positionen: kollisionsfrei (Tests).
- Jeder Interaktionspunkt (Licht/Tor/Mechanismus/Inspectable/
  Sammelspot) hat einen freien Standpunkt ≤ 1,3 m.
- Haus-Tür offen/geschlossen, Baumhaus-Geländer + Treppenöffnung,
  Bach-Trittsteine/Brücke, Nebenweg-Korridore (bestehende Tests).
- Keine exakten Collider-Duplikate, alle Radien endlich/positiv.

## Offen / nicht visuell geprüft

- Keine Sichtprüfung im Spiel (Browser/Android): Flügel-OBBs der
  Gewächshaustür, Torflügel im offenen Zustand und Bank-OBBs sind
  rechnerisch aus den Render-Maßen abgeleitet, nicht gerendert
  verifiziert.
- Sprung: Collider-Höhen werden für die Figur nicht ausgewertet –
  niedrige Hindernisse (Zäune, Pflanzer) lassen sich nicht
  überspringen (bewusstes Design, kein Stehen auf Möbeln).
- Figur↔Tier und Figur↔Rollball haben keine gegenseitige
  Kollision; Sitzflächen selbst sind per Pose erreichbar und
  werden nicht als Standfläche geprüft.
- Botanische Sammelgefäße (Klick-Objekte, Basis r ≈ 0,2) und
  kleine Boden-Deko bleiben durchlaufbar (niedrig).
