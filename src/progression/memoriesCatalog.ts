import type { AreaId, GardenSaveData } from '../storage/saveSchema';
import { getAreaHeight, getFirstMeadowHeight } from '../world/terrainMath';

export interface GardenMemoryDefinition {
  id: string;
  chapterNumber: number;
  chapterLabel: string;
  areaId: AreaId;
  title: string;
  locationLabel: string;
  position: [number, number, number];
  cameraOffset: [number, number, number];
  message: string;
  closing: string;
  unlockHint?: string;
  isUnlocked: (save: GardenSaveData) => boolean;
}

export const GARDEN_MEMORIES: GardenMemoryDefinition[] = [
  {
    id: 'memory-bench',
    chapterNumber: 1,
    chapterLabel: 'Kapitel 1 · Ankommen',
    areaId: 'first-meadow',
    title: 'Ein Platz in der Sonne',
    locationLabel: 'An der Gartenbank',
    position: [-3.25, getFirstMeadowHeight(-3.25, -2.85) + 0.92, -2.85],
    cameraOffset: [3.2, 1.8, 3.6],
    message:
      'Diese kleine Wiese gehört ganz allein dir, Vanessa. Hier gibt es keine Uhren, keine Eile und nichts, das verwelkt, wenn du einmal Pause machst. Jeder Besuch knüpft genau dort an, wo du aufgehört hast.',
    closing: 'Für ruhige Abende & helle Morgen.',
    isUnlocked: () => true,
  },
  {
    id: 'memory-pond',
    chapterNumber: 2,
    chapterLabel: 'Kapitel 2 · Stille Wellen',
    areaId: 'first-meadow',
    title: 'Spiegel auf dem Wasser',
    locationLabel: 'Am Gartenteich',
    position: [2.15, getFirstMeadowHeight(2.15, -2.35) + 0.62, -2.35],
    cameraOffset: [-3.4, 2.1, 3.4],
    message:
      'Manchmal reicht ein ruhiger Blick auf sanfte Wellen, bis die Gedanken von selbst leiser werden. Ob morgens im Sonnenlicht, im warmen Sommerregen oder unter den Sternen – der Teich wartet immer auf dich.',
    closing: 'Durchatmen & ankommen.',
    isUnlocked: () => true,
  },
  {
    id: 'memory-tree',
    chapterNumber: 3,
    chapterLabel: 'Kapitel 3 · Tiefe Wurzeln',
    areaId: 'first-meadow',
    title: 'Schutz unter alten Ästen',
    locationLabel: 'Unter dem Wiesenbaum',
    position: [-5.1, getFirstMeadowHeight(-5.1, -3.75) + 1.15, -3.75],
    cameraOffset: [4.2, 1.9, 4.4],
    message:
      'Wie ein großer Baum, der schon viele Sommer gesehen hat, wächst auch das Schönste im Leben langsam und geduldig – aus vielen kleinen Momenten, die man mit Liebe pflegt.',
    closing: 'Wurzeln & Ruhe.',
    unlockHint: 'Pflanze oder gieße eine Blume auf der Wiese.',
    isUnlocked: (save) =>
      save.unlockedMemoryIds.includes('memory-tree') ||
      save.stats.plantedCount + save.stats.wateredCount >= 1,
  },
  {
    id: 'memory-blossom',
    chapterNumber: 4,
    chapterLabel: 'Kapitel 4 · Neues Licht',
    areaId: 'first-meadow',
    title: 'Neue Farben entstehen',
    locationLabel: 'Auf der Lichtung',
    position: [-0.25, getFirstMeadowHeight(-0.25, -0.55) + 0.72, -0.55],
    cameraOffset: [3.4, 2.0, 3.6],
    message:
      'Wenn zwei ganz verschiedene Blüten einander begegnen, entsteht etwas völlig Neues mit eigenem Leuchten. Manche Wunder sieht man erst, wenn man ihnen Zeit und Nähe schenkt.',
    closing: 'Zwei Blüten, ein neuer Schimmer.',
    unlockHint: 'Züchte deine erste Blumenkreuzung auf der Wiese.',
    isUnlocked: (save) =>
      save.unlockedMemoryIds.includes('memory-blossom') ||
      (save.stats.crossbredCount ?? 0) >= 1,
  },
  {
    id: 'memory-forest-sanctuary',
    chapterNumber: 5,
    chapterLabel: 'Kapitel 5 · Im Schattendach',
    areaId: 'memory-forest',
    title: 'Der Moosweg der Zuversicht',
    locationLabel: 'Farnlichtung im Erinnerungswald',
    position: [0.0, getAreaHeight('memory-forest', 0.0, -1.8) + 0.85, -1.8],
    cameraOffset: [2.8, 1.8, 3.2],
    message:
      'Wenn das Blätterdach dichter wird und der Wind sich legt, atmet der ganze Wald in sanfter Ruhe. Es braucht keinen großen Plan für den Tag – nur das Vertrauen, dass jeder Schritt auf weichem Moos dich genau dorthin führt, wo du heil ankommst.',
    closing: 'Geborgen im sanften Grün.',
    unlockHint: 'Schalte den Erinnerungswald frei.',
    isUnlocked: (save) =>
      save.unlockedMemoryIds.includes('memory-forest-sanctuary') ||
      save.unlockedAreas.includes('memory-forest'),
  },
  {
    id: 'memory-evening-dusk',
    chapterNumber: 6,
    chapterLabel: 'Kapitel 6 · Feierabend',
    areaId: 'evening-field',
    title: 'Goldene Stunden am Hang',
    locationLabel: 'Pergola auf dem Abendfeld',
    position: [0.0, getAreaHeight('evening-field', 0.0, -3.4) + 0.9, -3.4],
    cameraOffset: [3.0, 1.9, 3.4],
    message:
      'Wenn die Sonne den Himmel in sanftes Pfirsich und Bernstein taucht, duftet der Lavendel am süßesten. Dieser Ort erinnert dich daran, dass jeder Feierabend ein Geschenk ist – leg die Lasten des Tages an den Rand und lass dich wärmen.',
    closing: 'Wärme für deinen Feierabend.',
    unlockHint: 'Schalte das Abendfeld frei.',
    isUnlocked: (save) =>
      save.unlockedMemoryIds.includes('memory-evening-dusk') ||
      save.unlockedAreas.includes('evening-field'),
  },
  {
    id: 'memory-treehouse-view',
    chapterNumber: 7,
    chapterLabel: 'Kapitel 7 · Vogelperspektive',
    areaId: 'treehouse',
    title: 'Zwischen den Wipfeln',
    locationLabel: 'Holzterrasse im Baumhaus',
    position: [0.2, getAreaHeight('treehouse', 0.2, 1.4) + 0.85, 1.4],
    cameraOffset: [2.6, 1.7, 3.0],
    message:
      'Von hier oben über den Ästen wirken manche Sorgen plötzlich ganz winzig klein. Du hast diesen Platz mit Geduld und Sorgfalt erreicht. Nimm dir einen Moment Zeit, um hinunterzuschauen und zu sehen, wie viel Schönes du schon hast wachsen lassen.',
    closing: 'Weitblick & Leichtigkeit.',
    unlockHint: 'Schalte das Baumhaus frei.',
    isUnlocked: (save) =>
      save.unlockedMemoryIds.includes('memory-treehouse-view') ||
      save.unlockedAreas.includes('treehouse'),
  },
  {
    id: 'memory-star-basin',
    chapterNumber: 8,
    chapterLabel: 'Kapitel 8 · Nachtleuchten',
    areaId: 'star-garden',
    title: 'Stiller Sternenspiegel',
    locationLabel: 'Mondbecken im Sternengarten',
    position: [0.0, getAreaHeight('star-garden', 0.0, 2.9) + 0.75, 2.9],
    cameraOffset: [3.0, 1.8, 3.2],
    message:
      'Mitten im stillen Wasser spiegelt sich die Milchstraße. Selbst wenn es im Leben einmal dunkel scheint: Du bist nie allein, und an jedem dunklen Himmel gibt es Sterne, die nur darauf warten, dir den Weg zu leuchten.',
    closing: 'Stille, Sternenlicht & Geborgenheit.',
    unlockHint: 'Schalte den Sternengarten frei.',
    isUnlocked: (save) =>
      save.unlockedMemoryIds.includes('memory-star-basin') ||
      save.unlockedAreas.includes('star-garden'),
  },
  {
    id: 'memory-greenhouse-shelter',
    chapterNumber: 9,
    chapterLabel: 'Kapitel 9 · Behütet',
    areaId: 'greenhouse',
    title: 'Die Glaskuppel der Geduld',
    locationLabel: 'Mitte des Gewächshauses',
    position: [0.0, getAreaHeight('greenhouse', 0.0, -1.8) + 0.8, -1.8],
    cameraOffset: [2.8, 1.8, 3.0],
    message:
      'Unter dem schützenden Glas wachsen die zartesten Triebe am sichersten vor jedem Sturm. Es ist in Ordnung, sich Zeit zu nehmen. Wachsen geschieht im Stillen – Knospe für Knospe, ganz in deinem eigenen Tempo.',
    closing: 'Wärme & Zeit zum Wachsen.',
    unlockHint: 'Schalte das Gewächshaus frei.',
    isUnlocked: (save) =>
      save.unlockedMemoryIds.includes('memory-greenhouse-shelter') ||
      save.unlockedAreas.includes('greenhouse'),
  },
  {
    id: 'memory-secret-grove-spring',
    chapterNumber: 10,
    chapterLabel: 'Kapitel 10 · Das Herz',
    areaId: 'secret-grove',
    title: 'Das stille Herz des Gartens',
    locationLabel: 'Quelllichtung im geheimen Hain',
    position: [-1.5, getAreaHeight('secret-grove', -1.5, -1.8) + 0.85, -1.8],
    cameraOffset: [2.8, 1.8, 3.0],
    message:
      'Du hast den geheimsten Winkel dieses ganzen Gartens gefunden. Dieser Ort ist ein Versprechen: Wann immer du eine Pause von der Welt brauchst, wartet hier ein Ort, der dir ganz allein gehört. Du wirst geliebt, geschätzt und getragen – heute und an jedem neuen Tag.',
    closing: 'Von ganzem Herzen für dich, Vanessa.',
    unlockHint: 'Entdecke die geheime Lichtung.',
    isUnlocked: (save) =>
      save.unlockedMemoryIds.includes('memory-secret-grove-spring') ||
      save.unlockedAreas.includes('secret-grove'),
  },
];

export function getGardenMemory(
  memoryId: string,
): GardenMemoryDefinition | undefined {
  return GARDEN_MEMORIES.find((m) => m.id === memoryId);
}
