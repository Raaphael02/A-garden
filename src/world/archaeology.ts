import type { AreaId } from '../storage/saveSchema';
import type { RuinDesign } from './monumentRuins';

/**
 * Archäologie / Weltgeschichte des Gartens.
 *
 * Die Fundorte sind echte Inspectables (siehe worldInteractionCatalog):
 * Klick und E-Taste laufen über den bestehenden Interaktionskatalog,
 * Kollision über worldCollision (colliderRadius) und die Entdeckung
 * wird zusätzlich zu den Secret-Features in
 * `GardenSaveData.discoveredArchaeologyIds` persistiert (optionales
 * Feld, alte Spielstände ohne Feld = noch nichts gefunden).
 * Diese Datei ist reine Logik/Daten und damit testbar.
 */

export type ArchaeologyVariant =
  | 'ruin-column'
  | 'ruin-arch'
  | 'ruin-tablet'
  | 'ruin-mosaic';

export interface ArchaeologySite {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  title: string;
  subtitle: string;
  /** Geschichte, die im Inspectable-Panel erzählt wird. */
  body: string;
  chapterId: string;
  chapterTitle: string;
  era: string;
  variant: ArchaeologyVariant;
  /** Eigenes Ruinen-Modell je Fundort (Punkt 9, keine Wiederholung). */
  design: RuinDesign;
  colliderRadius: number;
}

export const ARCHAEOLOGY_SITES: ReadonlyArray<ArchaeologySite> = [
  {
    id: 'inspect-arch-meadow-column',
    areaId: 'first-meadow',
    x: -9.5,
    z: 10.5,
    title: 'Gebrochene Gartensäule',
    subtitle: 'Archäologie · Kapitel „Die ersten Gärtner“',
    body: 'Die Säule trug einst ein Rankgerüst für Kletterrosen. In den Rillen stecken noch verwitterte Holzkeile – die ersten Gärtner banden ihre Rosen mit Weidenruten statt mit Draht, damit kein Stängel je verletzt wurde.',
    chapterId: 'first-gardeners',
    chapterTitle: 'Die ersten Gärtner',
    era: 'Vor etwa 120 Jahren',
    variant: 'ruin-column',
    design: 'rose-column',
    colliderRadius: 0.42,
  },
  {
    id: 'inspect-arch-forest-arch',
    areaId: 'memory-forest',
    x: 10.5,
    z: -6.5,
    title: 'Versunkener Waldbogen',
    subtitle: 'Archäologie · Kapitel „Die ersten Gärtner“',
    body: 'Zwei behauene Steine markieren ein ehemaliges Tor in den Wald. Die Schwelle ist in der Mitte blank poliert: Generationen von Füßen sind hier barfuß über den Stein gegangen, wie es der Brauch der ersten Gärtner verlangte.',
    chapterId: 'first-gardeners',
    chapterTitle: 'Die ersten Gärtner',
    era: 'Vor etwa 120 Jahren',
    variant: 'ruin-arch',
    design: 'sunken-gateway',
    colliderRadius: 0.62,
  },
  {
    id: 'inspect-arch-evening-tablet',
    areaId: 'evening-field',
    x: -10,
    z: -7,
    title: 'Saatkalender-Tafel',
    subtitle: 'Archäologie · Kapitel „Die ersten Gärtner“',
    body: 'In die Schiefertafel sind zwölf Mondsicheln geritzt, jede mit einem Samenzeichen daneben. Der Kalender verrät: Lavendel wurde hier nur bei zunehmendem Mond gesät – ein Aberglaube, der erstaunlich oft stimmte.',
    chapterId: 'first-gardeners',
    chapterTitle: 'Die ersten Gärtner',
    era: 'Vor etwa 110 Jahren',
    variant: 'ruin-tablet',
    design: 'slate-calendar',
    colliderRadius: 0.4,
  },
  {
    id: 'inspect-arch-star-mosaic',
    areaId: 'star-garden',
    x: -8,
    z: 6,
    title: 'Sternenmosaik-Fragment',
    subtitle: 'Archäologie · Kapitel „Die Sternenwächter“',
    body: 'Blaue und silberne Steinchen bilden den Anfang eines Sternbilds, das es am echten Himmel nicht gibt. Die Sternenwächter nannten es „Vanessas Kranz“ und schworen, es erscheine nur, wenn jemand im Garten glücklich sei.',
    chapterId: 'star-wardens',
    chapterTitle: 'Die Sternenwächter',
    era: 'Vor etwa 80 Jahren',
    variant: 'ruin-mosaic',
    design: 'star-mosaic',
    colliderRadius: 0.45,
  },
  {
    id: 'inspect-arch-greenhouse-tablet',
    areaId: 'greenhouse',
    x: 5.2,
    z: -4.2,
    title: 'Tontafel der Orchideen-Züchterin',
    subtitle: 'Archäologie · Kapitel „Die Sternenwächter“',
    body: 'Auf der Tontafel stehen Kreuzungsnotizen in feiner Handschrift, daneben ein gepresster Blütenabdruck. Die Züchterin vermerkte zu jeder Hybride auch, wem sie gewidmet war – keine einzige blieb ohne Namen.',
    chapterId: 'star-wardens',
    chapterTitle: 'Die Sternenwächter',
    era: 'Vor etwa 75 Jahren',
    variant: 'ruin-tablet',
    design: 'clay-lectern',
    colliderRadius: 0.38,
  },
  {
    id: 'inspect-arch-grove-column',
    areaId: 'secret-grove',
    x: -8.5,
    z: -5.5,
    title: 'Quellwächter-Stele',
    subtitle: 'Archäologie · Kapitel „Die Sternenwächter“',
    body: 'Die Stele zeigt eine kleine Figur mit einer Schale. Darunter steht: „Wer von der Quelle trinkt, lässt einen Wunsch für den Nächsten zurück.“ Die Schale ist noch heute nie ganz leer.',
    chapterId: 'star-wardens',
    chapterTitle: 'Die Sternenwächter',
    era: 'Vor etwa 70 Jahren',
    variant: 'ruin-column',
    design: 'stele-figure',
    colliderRadius: 0.42,
  },
  {
    id: 'inspect-arch-glade-arch',
    areaId: 'sunlit-glade',
    x: 9,
    z: 8,
    title: 'Birkenhain-Torbogen',
    subtitle: 'Archäologie · Kapitel „Der stille Garten“',
    body: 'Der Bogen rahmte einst den Blick ins Tal wie ein Gemälde. An seiner Innenseite sind Höhenmarken eingeritzt – Kinder wurden hier jeden Sommer gemessen, bis sie größer waren als der Bogen selbst.',
    chapterId: 'quiet-garden',
    chapterTitle: 'Der stille Garten',
    era: 'Vor etwa 45 Jahren',
    variant: 'ruin-arch',
    design: 'birch-arch',
    colliderRadius: 0.62,
  },
  {
    id: 'inspect-arch-brook-mosaic',
    areaId: 'whispering-brook',
    x: -13.5,
    z: 5.5,
    title: 'Flusskiesel-Mosaik',
    subtitle: 'Archäologie · Kapitel „Der stille Garten“',
    body: 'Hunderte glatte Bachkiesel formen eine Spirale, die zum Wasser hin offen bleibt. Wer dem Muster mit dem Finger folgt, hört angeblich den Bach ein Wort flüstern – meist ist es der eigene Name.',
    chapterId: 'quiet-garden',
    chapterTitle: 'Der stille Garten',
    era: 'Vor etwa 40 Jahren',
    variant: 'ruin-mosaic',
    design: 'spiral-mosaic',
    colliderRadius: 0.45,
  },
];

const SITE_IDS = new Set(ARCHAEOLOGY_SITES.map((s) => s.id));

export function isArchaeologySiteId(id: string): boolean {
  return SITE_IDS.has(id);
}

export function getArchaeologySite(id: string): ArchaeologySite | undefined {
  return ARCHAEOLOGY_SITES.find((s) => s.id === id);
}

export interface ArchaeologyProgress {
  found: number;
  total: number;
  /** 0..1 */
  fraction: number;
  complete: boolean;
  /** Kapitel, deren alle Fundorte entdeckt sind (Titel, in Reihenfolge). */
  completedChapters: string[];
  /** Nächster noch unentdeckter Fundort (für einen dezenten Hinweis). */
  nextSite: ArchaeologySite | null;
}

/** Fortschritt aus der persistierten ID-Liste (unbekannte IDs zählen nicht). */
export function getArchaeologyProgress(
  discoveredIds: readonly string[] | undefined,
): ArchaeologyProgress {
  const foundIds = new Set(
    (discoveredIds ?? []).filter((id) => SITE_IDS.has(id)),
  );
  const chapters = new Map<string, { title: string; total: number; found: number }>();
  for (const site of ARCHAEOLOGY_SITES) {
    const entry = chapters.get(site.chapterId) ?? {
      title: site.chapterTitle,
      total: 0,
      found: 0,
    };
    entry.total += 1;
    if (foundIds.has(site.id)) entry.found += 1;
    chapters.set(site.chapterId, entry);
  }
  const total = ARCHAEOLOGY_SITES.length;
  const found = foundIds.size;
  return {
    found,
    total,
    fraction: total > 0 ? found / total : 0,
    complete: found >= total,
    completedChapters: [...chapters.values()]
      .filter((c) => c.found >= c.total)
      .map((c) => c.title),
    nextSite: ARCHAEOLOGY_SITES.find((s) => !foundIds.has(s.id)) ?? null,
  };
}

/**
 * Neue ID-Liste nach einer Entdeckung. Gibt dieselbe Referenz zurück,
 * wenn nichts Neues dazukommt (kein unnötiges Save-Schreiben).
 */
export function recordArchaeologyDiscovery(
  discoveredIds: readonly string[] | undefined,
  siteId: string,
): string[] {
  const existing = discoveredIds ?? [];
  if (!SITE_IDS.has(siteId) || existing.includes(siteId)) {
    return existing as string[];
  }
  return [...existing, siteId];
}
