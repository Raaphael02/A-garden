# A Garden for You

Ein ruhiges, persönliches 3D-Gartenspiel zum Erkunden, Pflanzen und Verweilen. Die Anwendung läuft vollständig im Browser; Spielstand und persönliche Inhalte werden lokal in IndexedDB gespeichert.

## Voraussetzungen

- [Bun](https://bun.sh/) für Installation und Skripte
- Ein aktueller Browser mit WebGL-Unterstützung

Für den normalen Spielbetrieb sind keine API-Schlüssel und kein eigener Server erforderlich.

## Entwicklung

Abhängigkeiten installieren:

```bash
bun install
```

Entwicklungsserver starten:

```bash
bun run dev
```

Die App ist danach standardmäßig unter <http://localhost:3000> erreichbar.

## Prüfung und Produktions-Build

TypeScript-Prüfung ausführen:

```bash
bun run typecheck
```

Linting (ESLint + TypeScript) und Unit-Tests (Vitest) ausführen:

```bash
bun run lint
bun run test
```

Produktions-Build erzeugen:

```bash
bun run build
```

Der Build führt zuerst die TypeScript-Prüfung aus und schreibt das Ergebnis anschließend nach `dist/`. Eine lokale Vorschau des Builds startet mit:

```bash
bun run preview
```

## Projektstruktur

| Pfad | Inhalt |
| --- | --- |
| `src/world/` | 3D-Welt, Gebiete, Wetter, Haus, Tiere und Szenerie |
| `src/character/` | Spielfigur, Bewegung und Interaktionen |
| `src/plants/` und `src/growth/` | Pflanzen, Genetik und Wachstumssimulation |
| `src/state/` | Zentraler Spielzustand mit Zustand |
| `src/storage/` | IndexedDB-Persistenz, Migrationen und Backups |
| `src/ui/` | HUD, Modals, Editoren und Overlays |
| `src/audio/` | Prozedurale Ambient- und Interaktionssounds |
| `src/editor/` | Dekorationen und Gestaltungsmodus |
| `src/progression/` | Erinnerungen, Überraschungen, Aufgaben und Freischaltungen |

## Performance-Hinweise

- Die erweiterten Gebiete werden erst geladen, wenn die erste Wiese verlassen wird.
- Journal, Teleportkarte, Teleskop, Foto-Modus und der Dialog für einen neuen Garten werden erst beim ersten Öffnen geladen.
- Persistenz- und Wachstums-Controller sind vom Renderpfad der 3D-Szene und des HUD entkoppelt.
- Grafikqualität, DPR, Schatten und Bloom werden anhand der erkannten Gerätefähigkeiten angepasst.

## Daten und Privatsphäre

Spielstand und persönliche Inhalte bleiben im Browserprofil des jeweiligen Geräts. Es gibt keine Cloud-Synchronisierung. Vor dem Löschen von Browserdaten sollte deshalb ein Backup über die App exportiert werden, sofern der Spielstand erhalten bleiben soll.
