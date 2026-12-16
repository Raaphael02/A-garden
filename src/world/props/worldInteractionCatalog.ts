import type { AreaId } from '../../storage/saveSchema';
import { ARCHAEOLOGY_SITES } from '../archaeology';
import {
  getAreaHeight,
  getWhisperingBrookStreamCenterZ,
  SUNLIT_GLADE_OVERLOOK_CENTER,
  SUNLIT_GLADE_OVERLOOK_HEIGHT,
  TREEHOUSE_DECK_HEIGHT,
} from '../terrainMath';
import { GARDEN_HOUSE_CENTER, GARDEN_HOUSE_FLOOR_LOCAL_Y } from '../gardenHouseLayout';
import {
  getHiddenSidePathFeaturePosition,
  HIDDEN_SIDE_PATHS,
} from '../hiddenSidePaths';
import {
  getSitRootYForSurface,
  SEAT_SURFACE_Y,
  GREENHOUSE_VENT_POS,
  GREENHOUSE_VENT_ROT_Y,
  STAR_GARDEN_CHEST,
  STAR_GARDEN_CHEST_POS,
  STAR_GARDEN_CHEST_ROT_Y,
  HAMMOCK_POS,
  HAMMOCK_SEAT_POS,
  HAMMOCK_SEAT_YAW,
  HAMMOCK_SEAT_Y_OFFSET,
  EASEL_POS,
  PULLEY_HOIST_POS,
} from '../placementGeometry';
import { ROWBOAT_SEAT_YAW } from './rowboatGeometry';

export interface InteractiveLightDef {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  yOffset?: number;
  title: string;
  style: 'iron-post' | 'stone-lantern' | 'brazier' | 'paper-lantern' | 'willow-lantern' | 'driftwood-lantern' | 'desk-lamp';
  glowColor: string;
  defaultOn?: boolean;
  insideHouse?: boolean;
  absoluteY?: number;
}

export interface InteractiveOpenableDef {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  rotY: number;
  title: string;
  kind: 'gate' | 'wicket-gate' | 'pasture-gate' | 'chest' | 'cabinet' | 'vent' | 'drawer';
  openLabel: string;
  closeLabel: string;
  /** Kreis-Collider-Radius (Standard 0,38 m in worldCollision) */
  colliderRadius?: number;
  /** World-space collider while closed (only for walkable gates) */
  closedCollider?: {
    halfWidth: number;
    halfDepth: number;
    rotY: number;
  };
  inspectTitle?: string;
  inspectSubtitle?: string;
  inspectBody?: string;
  insideHouse?: boolean;
  absoluteY?: number;
}

export interface InteractiveMechanismDef {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  title: string;
  actionLabel: string;
  activeActionLabel?: string;
  kind:
    | 'birdbath-fountain'
    | 'forest-rune'
    | 'wind-harp'
    | 'pulley-hoist'
    | 'armillary'
    | 'rune-pillar'
    | 'moon-fountain'
    | 'mist-valve'
    | 'moon-well'
    | 'harmony-crystal'
    | 'alcove-switch'
    | 'waterwheel'
    | 'water-touch';
  soundKind: 'water' | 'harp' | 'crystal' | 'latch' | 'chime';
  crystalIndex?: number;
  feedbackOn: string;
  feedbackOff?: string;
  /** Rückmeldung bei erneuter Auslösung, wenn der Mechanismus aktiv bleibt (z. B. Quelle). */
  feedbackRepeat?: string;
  radius?: number;
  absoluteY?: number;
  /** Optional collider so solid fountains/pillars/mechanisms can't be walked through */
  colliderRadius?: number;
}

export interface InteractiveSeatDef {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  seatX: number;
  seatZ: number;
  seatYOffset: number;
  seatYaw: number;
  returnX: number;
  returnZ: number;
  title: string;
  actionLabel: string;
  kind:
    | 'moss-log'
    | 'hammock'
    | 'stone-steps'
    | 'iron-bench'
    | 'toadstool-seat'
    | 'birch-bench'
    | 'rowboat';
  absoluteY?: number;
}

export interface InteractiveGatherSpotDef {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  title: string;
  actionLabel: string;
  kind: 'clover' | 'forest-herb' | 'lavender' | 'glow-berries' | 'chamomile' | 'brook-mint' | 'orchid-bowl';
  rewardLabel: string;
  rewardKey: string;
  cooldownSec: number;
}

export interface InteractivePickupItemDef {
  id: string;
  areaId: AreaId;
  defaultX: number;
  defaultZ: number;
  defaultYOffset: number;
  title: string;
  kind:
    | 'watering-can'
    | 'brass-lantern'
    | 'star-scroll'
    | 'copper-mister'
    | 'picnic-basket'
    | 'porcelain-cup';
  insideHouse?: boolean;
  absoluteY?: number;
}

export interface InteractivePlaceSpotDef {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  yOffset: number;
  title: string;
  insideHouse?: boolean;
  absoluteY?: number;
}

export interface InteractiveInspectableDef {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  yOffset?: number;
  title: string;
  actionLabel: string;
  subtitle: string;
  body: string;
  loreTag: string;
  kind:
    | 'signpost'
    | 'root-hollow'
    | 'hollow-oak'
    | 'cave-grotto'
    | 'ranger-post'
    | 'sundial'
    | 'telescope'
    | 'spyglass'
    | 'orchid-cloche'
    | 'easel'
    | 'binoculars'
    | 'waterfall-grotto'
    | 'house-drawer-note'
    | 'ruin-column'
    | 'ruin-arch'
    | 'ruin-tablet'
    | 'ruin-mosaic';
  opensTelescopeModal?: boolean;
  isSecret?: boolean;
  radius?: number;
  insideHouse?: boolean;
  absoluteY?: number;
  colliderRadius?: number;
}

// Helper for Whispering Brook coordinates aligned to the winding stream
const WB_WHEEL_STREAM_Z = getWhisperingBrookStreamCenterZ(-5.8); // ~ -2.85
const WB_BOAT_STREAM_Z = getWhisperingBrookStreamCenterZ(5.4); // ~ +1.35
const WB_TOUCH_STREAM_Z = getWhisperingBrookStreamCenterZ(-1.8); // ~ -1.58

// Felsnische am Ende des versteckten Farnpfads im Erinnerungswald:
// Anker aus der gemeinsamen Nebenweg-Spec (hiddenSidePaths.ts), damit
// Pfad, Lichtung und Inspectable immer zusammenpassen.
const MF_FERN_NICHE_SPEC = HIDDEN_SIDE_PATHS.find(
  (p) => p.id === 'sidepath-mf-fern-niche',
)!;
const MF_FERN_NICHE_POS = getHiddenSidePathFeaturePosition(MF_FERN_NICHE_SPEC);

export const INTERACTIVE_LIGHTS: InteractiveLightDef[] = [
  // First Meadow
  {
    id: 'light-fm-gate',
    areaId: 'first-meadow',
    x: -4.25,
    z: 5.55,
    title: 'Wiesen-Torlaterne',
    style: 'iron-post',
    glowColor: '#ffd789',
    defaultOn: true,
  },
  {
    id: 'light-fm-birdbath',
    areaId: 'first-meadow',
    x: 0.45,
    z: 3.15,
    title: 'Quell-Laterne',
    style: 'iron-post',
    glowColor: '#ffe0a3',
    defaultOn: true,
  },
  // Garden House Interior
  {
    id: 'light-gh-desk',
    areaId: 'first-meadow',
    x: GARDEN_HOUSE_CENTER.x + 2.01,
    z: GARDEN_HOUSE_CENTER.z - 0.58,
    yOffset: 0.58,
    title: 'Schreibtischlampe',
    style: 'desk-lamp',
    glowColor: '#ffda8f',
    defaultOn: true,
    insideHouse: true,
  },
  // Memory Forest
  {
    id: 'light-mf-shrine',
    areaId: 'memory-forest',
    x: -4.4,
    z: -4.2,
    title: 'Moos-Steinlaterne',
    style: 'stone-lantern',
    glowColor: '#ffe29c',
    defaultOn: true,
  },
  {
    id: 'light-mf-trail',
    areaId: 'memory-forest',
    x: 4.1,
    z: 4.2,
    title: 'Waldpfad-Laterne',
    style: 'stone-lantern',
    glowColor: '#ffd68c',
    defaultOn: true,
  },
  // Evening Field
  {
    id: 'light-ef-brazier',
    areaId: 'evening-field',
    x: -2.4,
    z: -2.2,
    title: 'Kupfer-Feuerschale',
    style: 'brazier',
    glowColor: '#ff9d52',
    defaultOn: true,
  },
  {
    id: 'light-ef-pergola',
    areaId: 'evening-field',
    x: 3.2,
    z: -3.9,
    title: 'Abendfeld-Laterne',
    style: 'iron-post',
    glowColor: '#ffcf7d',
    defaultOn: true,
  },
  // Treehouse
  {
    id: 'light-th-rail-n',
    areaId: 'treehouse',
    x: -2.35,
    z: -2.42,
    title: 'Papierlaterne (Nord)',
    style: 'paper-lantern',
    glowColor: '#ffe199',
    defaultOn: true,
    absoluteY: TREEHOUSE_DECK_HEIGHT,
  },
  {
    id: 'light-th-rail-s',
    areaId: 'treehouse',
    x: 2.35,
    z: 2.42,
    title: 'Papierlaterne (Süd)',
    style: 'paper-lantern',
    glowColor: '#ffd485',
    defaultOn: true,
    absoluteY: TREEHOUSE_DECK_HEIGHT,
  },
  // Star Garden
  {
    id: 'light-sg-obs',
    areaId: 'star-garden',
    x: 5.5,
    z: -3.5,
    title: 'Sternwarten-Laterne',
    style: 'stone-lantern',
    glowColor: '#a8e4ff',
    defaultOn: true,
  },
  // Greenhouse
  {
    id: 'light-ghs-bench',
    areaId: 'greenhouse',
    x: 2.4,
    z: 3.8,
    title: 'Messing-Standlaterne',
    style: 'iron-post',
    glowColor: '#ffe5a8',
    defaultOn: true,
  },
  // Secret Grove
  {
    id: 'light-sec-willow',
    areaId: 'secret-grove',
    x: -2.1,
    z: -4.2,
    title: 'Weiden-Rankenlaterne',
    style: 'willow-lantern',
    glowColor: '#a8f0dc',
    defaultOn: true,
  },
  // Sunlit Glade
  {
    id: 'light-slg-gate',
    areaId: 'sunlit-glade',
    x: 4.1,
    z: -3.4,
    title: 'Weidetor-Laterne',
    style: 'iron-post',
    glowColor: '#ffe29c',
    defaultOn: true,
  },
  // Whispering Brook
  {
    id: 'light-wb-jetty',
    areaId: 'whispering-brook',
    x: 4.3,
    z: WB_BOAT_STREAM_Z + 1.55,
    title: 'Bootssteg-Laterne',
    style: 'driftwood-lantern',
    glowColor: '#ffd894',
    defaultOn: true,
  },
];

export const INTERACTIVE_OPENABLES: InteractiveOpenableDef[] = [
  // First Meadow wooden garden gate along south garden path
  {
    id: 'open-fm-gate',
    areaId: 'first-meadow',
    x: -5.6,
    z: 5.5,
    rotY: 0.15,
    title: 'Wiesen-Gartentor',
    kind: 'gate',
    openLabel: 'Gartentor öffnen',
    closeLabel: 'Gartentor schließen',
    closedCollider: {
      halfWidth: 0.72,
      halfDepth: 0.14,
      rotY: 0.15,
    },
  },
  // Garden House study drawer & herbal cabinet
  {
    id: 'open-gh-drawer',
    areaId: 'first-meadow',
    x: GARDEN_HOUSE_CENTER.x + 1.55,
    z: GARDEN_HOUSE_CENTER.z - 0.92,
    rotY: -Math.PI / 2,
    title: 'Schreibtisch-Schublade',
    kind: 'drawer',
    openLabel: 'Schublade aufziehen',
    closeLabel: 'Schublade zuschieben',
    inspectTitle: 'Vanessas gepresstes Kleeblatt',
    inspectSubtitle: 'Fundstück in der Schreibtisch-Schublade',
    inspectBody:
      'Zwischen Seidenpapier liegt ein vierblättriges Kleeblatt mit einer kleinen Bleistiftnotiz: „Jeder ruhige Nachmittag im Garten zählt doppelt.“',
    insideHouse: true,
    absoluteY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
  },
  {
    id: 'open-gh-cabinet',
    areaId: 'first-meadow',
    x: GARDEN_HOUSE_CENTER.x + 1.82,
    z: GARDEN_HOUSE_CENTER.z + 0.24,
    rotY: 0,
    title: 'Kräuter-Apothekerschrank',
    kind: 'cabinet',
    openLabel: 'Schranktüren öffnen',
    closeLabel: 'Schranktüren schließen',
    inspectTitle: 'Getrocknete Gartenkräuter',
    inspectSubtitle: 'Im Apothekerschrank des Gartenhauses',
    inspectBody:
      'Kleine Braungläser mit Lavendelblüten, Zitronenmelisse und Kamillenköpfen verströmen einen warmen Sommerduft.',
    insideHouse: true,
    absoluteY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
  },
  // Evening Field rustic lavender wicket gate
  {
    id: 'open-ef-wicket',
    areaId: 'evening-field',
    x: 2.2,
    z: 4.4,
    rotY: -0.22,
    title: 'Lavendel-Gattertor',
    kind: 'wicket-gate',
    openLabel: 'Gattertor öffnen',
    closeLabel: 'Gattertor schließen',
    closedCollider: {
      halfWidth: 0.7,
      halfDepth: 0.14,
      rotY: -0.22,
    },
  },
  // Treehouse deck chest
  {
    id: 'open-th-chest',
    areaId: 'treehouse',
    x: -1.55,
    z: -2.32,
    rotY: 0.25,
    title: 'Reise- & Logbuchtruhe',
    kind: 'chest',
    openLabel: 'Truhe öffnen',
    closeLabel: 'Truhe schließen',
    inspectTitle: 'Eintrag im Baumhaus-Logbuch',
    inspectSubtitle: 'Hoch in den Ästen der alten Eiche',
    inspectBody:
      '„Die Seilwinde zieht noch immer frische Tannenzapfen und Beeren bis hinauf in die Krone. Bei Westwind klingt das ganze Blätterdach wie ein Meer.“',
    absoluteY: TREEHOUSE_DECK_HEIGHT,
  },
  {
    id: 'open-th-floorboard',
    areaId: 'treehouse',
    x: -0.65,
    z: -1.45,
    rotY: 0,
    title: 'Geheimes Dielenfach',
    kind: 'drawer',
    // Kein Bodenkreis: Wand-/Bodenbauteil (s. worldCollision).
    colliderRadius: 0,
    openLabel: 'Lose Holzdiele anheben',
    closeLabel: 'Holzdiele schließen',
    inspectTitle: 'Verstecktes Baumhaus-Geheimnis',
    inspectSubtitle: 'Unter den Eichen-Bohlen',
    inspectBody:
      'Im verborgenen Hohlraum liegt eine alte Messingkassette mit handgezeichneten Sternenkarten und ein getrockneter Eichenzweig mit goldener Schleife.',
    absoluteY: TREEHOUSE_DECK_HEIGHT,
  },
  {
    id: 'open-th-shutter',
    areaId: 'treehouse',
    x: -2.35,
    z: -1.75,
    rotY: 0.8,
    title: 'Baumhaus-Holzfenster',
    kind: 'vent',
    // Kein Bodenkreis: Wand-/Bodenbauteil (s. worldCollision).
    colliderRadius: 0,
    openLabel: 'Fensterläden aufstoßen',
    closeLabel: 'Fensterläden anlehnen',
    inspectTitle: 'Ausblick ins Geäst',
    inspectSubtitle: 'Windgeschützte Baumhaus-Ecke',
    inspectBody:
      'Ein frischer Waldduft strömt herein. Durch die geöffneten Läden blickst du direkt in das goldgrüne Kronendach der uralten Eiche.',
    absoluteY: TREEHOUSE_DECK_HEIGHT,
  },
  // Star Garden chest west of the moon basin (placementGeometry);
  // no absoluteY -> group origin = terrain height, body on stone plinth
  {
    id: 'open-sg-chest',
    areaId: 'star-garden',
    x: STAR_GARDEN_CHEST_POS.x,
    z: STAR_GARDEN_CHEST_POS.z,
    rotY: STAR_GARDEN_CHEST_ROT_Y,
    title: 'Sternengarten-Truhe',
    kind: 'chest',
    openLabel: 'Truhe öffnen',
    closeLabel: 'Truhe schließen',
    inspectTitle: 'Sternenkarten der Sternenwächter',
    inspectSubtitle: 'In der Truhe am Mondbecken',
    inspectBody:
      'Aufgerollte Karten zeigen Sternbilder, die es am echten Himmel nicht gibt – darunter „Vanessas Kranz“, sorgfältig in Silberstift nachgezogen.',
    colliderRadius: STAR_GARDEN_CHEST.colliderRadius,
  },
  // Greenhouse seed drawers & side glass vent
  {
    id: 'open-ghs-drawers',
    areaId: 'greenhouse',
    x: 4.5,
    z: -2.1,
    rotY: -0.65,
    title: 'Saatgut-Schubladenschrank',
    kind: 'cabinet',
    openLabel: 'Saatgutschrank öffnen',
    closeLabel: 'Saatgutschrank schließen',
    inspectTitle: 'Historische Samen-Kärtchen',
    inspectSubtitle: 'Botanisches Archiv im Gewächshaus',
    inspectBody:
      'Handbeschriftete Pergamenttüten für Mond-Orchideen, Abend-Lavendel und Sternmoos ruhen ordentlich sortiert nach Blütezeit.',
  },
  {
    id: 'open-ghs-vent',
    areaId: 'greenhouse',
    // In der Glaswand (Nordfeld), nicht freistehend davor:
    // Position/Ausrichtung aus placementGeometry.
    x: GREENHOUSE_VENT_POS.x,
    z: GREENHOUSE_VENT_POS.z,
    rotY: GREENHOUSE_VENT_ROT_Y,
    title: 'Gewächshaus-Lüftungsklappe',
    kind: 'vent',
    // Kein Bodenkreis: Wand-/Bodenbauteil (s. worldCollision).
    colliderRadius: 0,
    openLabel: 'Lüftungsklappe öffnen',
    closeLabel: 'Lüftungsklappe schließen',
  },
  // Sunlit Glade dry-stone pasture gate
  {
    id: 'open-slg-gate',
    areaId: 'sunlit-glade',
    x: 5.2,
    z: -2.4,
    rotY: 0.42,
    title: 'Weidetor in der Steinmauer',
    kind: 'pasture-gate',
    openLabel: 'Weidetor öffnen',
    closeLabel: 'Weidetor schließen',
    closedCollider: {
      halfWidth: 0.78,
      halfDepth: 0.16,
      rotY: 0.42,
    },
  },
];

export const INTERACTIVE_MECHANISMS: InteractiveMechanismDef[] = [
  // First Meadow
  {
    id: 'mech-fm-birdbath',
    areaId: 'first-meadow',
    x: 1.15,
    z: 2.85,
    title: 'Moos-Vogeltränke',
    actionLabel: 'Brunnen aktivieren',
    activeActionLabel: 'Brunnen beruhigen',
    kind: 'birdbath-fountain',
    soundKind: 'water',
    feedbackOn: 'Klares Wasser sprudelt sanft in die alte Steinschale.',
    feedbackOff: 'Die Wasseroberfläche der Vogeltränke wird wieder spiegelglatt.',
    colliderRadius: 0.48,
  },
  // Memory Forest
  {
    id: 'mech-mf-rune',
    areaId: 'memory-forest',
    x: -7.5,
    z: 4.4,
    title: 'Moos-Runenstein',
    actionLabel: 'Waldmechanismus aktivieren',
    activeActionLabel: 'Runenlicht dämpfen',
    kind: 'forest-rune',
    soundKind: 'crystal',
    feedbackOn: 'Die alte Wald-Rune leuchtet auf und lässt goldenen Lichtstaub durch das Blätterdach rieseln!',
    feedbackOff: 'Das goldene Leuchten der Wald-Rune zieht sich leise ins Moos zurück.',
    colliderRadius: 0.42,
  },
  // Evening Field
  {
    id: 'mech-ef-harp',
    areaId: 'evening-field',
    x: -4.4,
    z: -4.6,
    title: 'Äolische Windharfe',
    actionLabel: 'Harfensaiten anspielen',
    activeActionLabel: 'Erneut erklingen lassen',
    kind: 'wind-harp',
    soundKind: 'harp',
    feedbackOn: 'Ein sanfter Windstoß entlockt der Holzharfe warme Abendakkorde.',
    colliderRadius: 0.44,
  },
  // Treehouse
  {
    id: 'mech-th-pulley',
    areaId: 'treehouse',
    x: PULLEY_HOIST_POS.x,
    z: PULLEY_HOIST_POS.z,
    title: 'Eichen-Seilwinde',
    actionLabel: 'Korb hinablassen / hochziehen',
    activeActionLabel: 'Korb wieder einholen',
    kind: 'pulley-hoist',
    soundKind: 'latch',
    feedbackOn: 'Die Seilwinde knarrt gemütlich und senkt den geflochtenen Korb ins Blattwerk.',
    feedbackOff: 'Der Korb schwebt sanft zurück hinauf ans Baumhausgeländer.',
    absoluteY: TREEHOUSE_DECK_HEIGHT,
    colliderRadius: 0.36,
  },
  // Star Garden
  {
    id: 'mech-sg-armillary',
    areaId: 'star-garden',
    x: -4.8,
    z: 3.8,
    title: 'Messing-Armillarsphäre',
    actionLabel: 'Himmelsringe ausrichten',
    activeActionLabel: 'Ringe anhalten',
    kind: 'armillary',
    soundKind: 'chime',
    feedbackOn: 'Die goldenen Ekliptik-Ringe drehen sich im Einklang mit den Sternbildern.',
    feedbackOff: 'Die Armillarsphäre rastet still auf dem aktuellen Sternbild ein.',
    colliderRadius: 0.48,
  },
  {
    id: 'mech-sg-moonwell',
    areaId: 'star-garden',
    x: 0.0,
    z: -2.05,
    title: 'Mondspiegel-Becken',
    actionLabel: 'Wasserfläche berühren',
    activeActionLabel: 'Wellenringe senden',
    kind: 'moon-fountain',
    soundKind: 'water',
    feedbackOn: 'Silberne Wellenringe breiten sich über den Mondteich aus.',
  },
  {
    id: 'mech-sg-pillar-nw',
    areaId: 'star-garden',
    x: -5.4,
    z: -5.4,
    title: 'Sternenpfeiler Nordwest',
    actionLabel: 'Kristalllicht an',
    activeActionLabel: 'Kristalllicht aus',
    kind: 'rune-pillar',
    soundKind: 'crystal',
    crystalIndex: 0,
    feedbackOn: 'Das Kristalllicht des nördlichen Sternenpfeilers leuchtet auf.',
    feedbackOff: 'Das Kristalllicht des Sternenpfeilers ist aus.',
    colliderRadius: 0.36,
  },
  {
    id: 'mech-sg-pillar-se',
    areaId: 'star-garden',
    x: 5.4,
    z: 5.4,
    title: 'Sternenpfeiler Südost',
    actionLabel: 'Kristalllicht an',
    activeActionLabel: 'Kristalllicht aus',
    kind: 'rune-pillar',
    soundKind: 'crystal',
    crystalIndex: 2,
    feedbackOn: 'Das Kristalllicht des südlichen Sternenpfeilers leuchtet warm auf.',
    feedbackOff: 'Das Kristalllicht des Sternenpfeilers ist aus.',
    colliderRadius: 0.36,
  },
  // Greenhouse
  {
    id: 'mech-ghs-mist',
    areaId: 'greenhouse',
    x: -3.2,
    z: -3.4,
    title: 'Messing-Nebelventil',
    actionLabel: 'Sprühnebel einschalten',
    activeActionLabel: 'Sprühnebel schließen',
    kind: 'mist-valve',
    soundKind: 'water',
    feedbackOn: 'Feiner Tropennebel rieselt kühlend aus den Messingrohren über die Orchideen!',
    feedbackOff: 'Das Messingventil schließt leise und die Luft wird wieder klar.',
    colliderRadius: 0.38,
  },
  // Secret Grove
  {
    id: 'mech-sec-moonwell',
    areaId: 'secret-grove',
    x: 0.9,
    z: -1.45,
    title: 'Kristallquelle der geheimen Lichtung',
    actionLabel: 'Aus der Quelle trinken',
    activeActionLabel: 'Erneut aus der Quelle trinken',
    kind: 'moon-well',
    soundKind: 'water',
    feedbackOn: 'Klares Quellwasser rinnt über den Stein in deine Hände – die Quelle sprudelt kräftiger und die Seerosen öffnen sich.',
    feedbackRepeat: 'Du trinkst noch einen Schluck; das Wasser schmeckt nach Moos und Mondlicht.',
  },
  {
    id: 'mech-sec-crystal-1',
    areaId: 'secret-grove',
    x: -5.2,
    z: -2.2,
    title: 'Klangkristall (Quarz)',
    actionLabel: 'Kristallklang an',
    activeActionLabel: 'Kristallklang aus',
    kind: 'harmony-crystal',
    soundKind: 'crystal',
    crystalIndex: 0,
    feedbackOn: 'Ein heller Kristallton schwingt durch die geheime Lichtung.',
    feedbackOff: 'Der Quarz-Kristallklang verklingt sanft über der Lichtung.',
    colliderRadius: 0.36,
  },
  {
    id: 'mech-sec-crystal-2',
    areaId: 'secret-grove',
    x: 5.8,
    z: -4.2,
    title: 'Klangkristall (Amethyst)',
    actionLabel: 'Kristallklang an',
    activeActionLabel: 'Kristallklang aus',
    kind: 'harmony-crystal',
    soundKind: 'crystal',
    crystalIndex: 1,
    feedbackOn: 'Der violette Kristallton antwortet in reiner Harmonie.',
    feedbackOff: 'Der Amethyst-Kristallklang verklingt sanft über der Lichtung.',
    colliderRadius: 0.36,
  },
  {
    id: 'mech-sec-crystal-3',
    areaId: 'secret-grove',
    x: 4.8,
    z: 3.4,
    title: 'Klangkristall (Smaragd)',
    actionLabel: 'Kristallklang an',
    activeActionLabel: 'Kristallklang aus',
    kind: 'harmony-crystal',
    soundKind: 'crystal',
    crystalIndex: 2,
    feedbackOn: 'Ein tiefer Kristallton schwingt durch die geheime Lichtung.',
    feedbackOff: 'Der Smaragd-Kristallklang verklingt sanft über der Lichtung.',
    colliderRadius: 0.36,
  },
  {
    id: 'mech-sec-alcove',
    areaId: 'secret-grove',
    x: -8.6,
    z: -7.0,
    title: 'Verborgener Ruinen-Schalter',
    actionLabel: 'Alten Steinhebel drücken',
    activeActionLabel: 'Steinhebel zurücksetzen',
    kind: 'alcove-switch',
    soundKind: 'latch',
    feedbackOn: 'Der Steinhebel rastet ein: Das Ruinen-Siegel dreht sich auf und Lichtfäden spannen sich zwischen den Runensteinen der Lichtung!',
    feedbackOff: 'Der Steinhebel springt zurück, das Siegel schließt sich und die Lichtfäden erlöschen.',
    // Großzügiger als Standard (1,85): Der Hebel steht eng zwischen
    // Kirschbaum und Quellwächter-Stele, die E-Taste soll greifen,
    // bevor man am Collider hängen bleibt.
    radius: 2.1,
    colliderRadius: 0.4,
  },
  // Whispering Brook
  {
    id: 'mech-wb-wheel',
    areaId: 'whispering-brook',
    x: -5.8,
    z: WB_WHEEL_STREAM_Z + 1.72,
    title: 'Mühlenschleuse & Wasserrad',
    actionLabel: 'Schleuse öffnen (schneller)',
    activeActionLabel: 'Schleuse drosseln',
    kind: 'waterwheel',
    soundKind: 'water',
    feedbackOn: 'Die Holzschleuse öffnet sich und das Wasserrad dreht munter im sprudelnden Bach!',
    feedbackOff: 'Das Wasserrad gleitet wieder in seinen gemächlichen Takt.',
    colliderRadius: 0.55,
  },
  {
    id: 'mech-wb-touch',
    areaId: 'whispering-brook',
    x: -1.8,
    // +1.85 (not +1.15): at +1.15 the marker sat in the carved channel
    // (terrain -0.36, top below the -0.18 water surface).
    z: WB_TOUCH_STREAM_Z + 1.85,
    title: 'Klares Bachufer',
    actionLabel: 'Wasser berühren',
    activeActionLabel: 'Kiesel springen lassen',
    kind: 'water-touch',
    soundKind: 'water',
    feedbackOn: 'Kühles, kristallklares Wasser umspielt deine Hand und wirft weite Wellenringe.',
  },
];

export const INTERACTIVE_SEATS: InteractiveSeatDef[] = [
  {
    id: 'seat-mf-log',
    areaId: 'memory-forest',
    x: 6.4,
    z: 2.2,
    seatX: 6.4,
    seatZ: 2.2,
    seatYOffset: getSitRootYForSurface(SEAT_SURFACE_Y.mossLog),
    seatYaw: -0.9,
    returnX: 5.5,
    returnZ: 2.8,
    title: 'Moosiger Baumstamm',
    actionLabel: 'Auf Baumstamm setzen',
    kind: 'moss-log',
  },
  {
    id: 'seat-th-hammock',
    areaId: 'treehouse',
    x: HAMMOCK_POS.x,
    z: HAMMOCK_POS.z,
    seatX: HAMMOCK_SEAT_POS.x,
    seatZ: HAMMOCK_SEAT_POS.z,
    // Sitzpunkt aus der besetzten Stoffhöhe unter dem Gesäß, Blick +X
    // (seitlich in der Matte) — siehe placementGeometry.
    seatYOffset: HAMMOCK_SEAT_Y_OFFSET,
    seatYaw: HAMMOCK_SEAT_YAW,
    returnX: -0.75,
    returnZ: 0.85,
    title: 'Lesehängematte',
    actionLabel: 'In Hängematte schaukeln',
    kind: 'hammock',
    absoluteY: TREEHOUSE_DECK_HEIGHT,
  },
  {
    id: 'seat-sg-steps',
    areaId: 'star-garden',
    x: 2.85,
    z: 2.15,
    seatX: 2.85,
    seatZ: 2.15,
    seatYOffset: getSitRootYForSurface(SEAT_SURFACE_Y.stoneSteps),
    seatYaw: -2.4,
    returnX: 3.5,
    returnZ: 2.8,
    title: 'Mondpool-Steinstufen',
    actionLabel: 'Am Mondbecken sitzen',
    kind: 'stone-steps',
  },
  {
    id: 'seat-ghs-bench',
    areaId: 'greenhouse',
    x: 3.4,
    z: 3.8,
    seatX: 3.4,
    seatZ: 3.8,
    seatYOffset: getSitRootYForSurface(SEAT_SURFACE_Y.slatBench),
    seatYaw: -2.35,
    returnX: 2.6,
    returnZ: 3.0,
    title: 'Schmiedeeiserne Botanikbank',
    actionLabel: 'Im Wintergarten sitzen',
    kind: 'iron-bench',
  },
  {
    id: 'seat-sec-toadstool',
    areaId: 'secret-grove',
    x: -4.6,
    z: 3.8,
    seatX: -4.6,
    seatZ: 3.8,
    seatYOffset: getSitRootYForSurface(SEAT_SURFACE_Y.toadstool),
    seatYaw: 0.85,
    returnX: -3.7,
    returnZ: 3.4,
    title: 'Elfenring-Pilzsitz',
    actionLabel: 'Im Moosring ausruhen',
    kind: 'toadstool-seat',
  },
  {
    id: 'seat-slg-birch',
    areaId: 'sunlit-glade',
    x: 2.4,
    z: 5.2,
    seatX: 2.4,
    seatZ: 5.2,
    seatYOffset: getSitRootYForSurface(SEAT_SURFACE_Y.slatBench),
    seatYaw: -2.6,
    returnX: 1.8,
    returnZ: 4.3,
    title: 'Birkenholz-Bank',
    actionLabel: 'Unter Birken ausruhen',
    kind: 'birch-bench',
  },
  {
    id: 'seat-wb-boat',
    areaId: 'whispering-brook',
    x: 5.4,
    z: WB_BOAT_STREAM_Z + 1.15,
    seatX: 5.4,
    seatZ: WB_BOAT_STREAM_Z,
    seatYOffset: getSitRootYForSurface(SEAT_SURFACE_Y.rowboat),
    // Float on the brook water surface (-0.18) instead of the channel
    // bed (-0.46): without this the hull was fully submerged and only
    // the pier post / vertical oar stuck out of the water like a stick.
    absoluteY: -0.18,
    seatYaw: ROWBOAT_SEAT_YAW,
    returnX: 5.4,
    returnZ: WB_BOAT_STREAM_Z + 1.8,
    title: 'Vertäutes Holzruderboot',
    actionLabel: 'Ins Ruderboot steigen',
    kind: 'rowboat',
  },
];

export const INTERACTIVE_GATHER_SPOTS: InteractiveGatherSpotDef[] = [
  {
    id: 'gather-fm-clover',
    areaId: 'first-meadow',
    x: -6.8,
    z: 1.6,
    title: 'Blumen- & Kleefleck',
    actionLabel: 'Wiesenblumen pflücken',
    kind: 'clover',
    rewardLabel: '+1 Wiesen-Gänseblümchen Samen & +1 Morgentau',
    rewardKey: 'seed:meadow-daisy',
    cooldownSec: 45,
  },
  {
    id: 'gather-mf-herb',
    areaId: 'memory-forest',
    x: -4.2,
    z: 6.2,
    title: 'Waldkräuter-Fleck',
    actionLabel: 'Waldkräuter sammeln',
    kind: 'forest-herb',
    rewardLabel: '+1 Waldfarn-Sporen & +1 Kräuterharz',
    rewardKey: 'resource:herb-resin',
    cooldownSec: 50,
  },
  {
    id: 'gather-ef-lavender',
    areaId: 'evening-field',
    x: 6.4,
    z: -2.4,
    title: 'Duftendes Lavendelbeet',
    actionLabel: 'Lavendel pflücken',
    kind: 'lavender',
    rewardLabel: '+1 Abend-Lavendel Samen & +1 Blütenstaub',
    rewardKey: 'seed:lavender-haze',
    cooldownSec: 45,
  },
  {
    id: 'gather-ghs-orchid',
    areaId: 'greenhouse',
    x: -2.2,
    z: 4.4,
    title: 'Glashaus-Kräuterschale',
    actionLabel: 'Blütenstaub sammeln',
    kind: 'orchid-bowl',
    rewardLabel: '+2 Blütenstaub & +1 Morgentau',
    rewardKey: 'resource:pollen',
    cooldownSec: 45,
  },
  {
    id: 'gather-sec-berries',
    areaId: 'secret-grove',
    x: 6.2,
    z: 4.8,
    title: 'Leuchtbeeren-Strauch',
    actionLabel: 'Leuchtbeeren pflücken',
    kind: 'glow-berries',
    rewardLabel: '+1 Sternenmoos-Sporen & +1 Morgentau',
    rewardKey: 'resource:dewdrop',
    cooldownSec: 50,
  },
  {
    id: 'gather-slg-chamomile',
    areaId: 'sunlit-glade',
    x: -7.2,
    z: 1.4,
    title: 'Sonnen-Kamillenfeld',
    actionLabel: 'Kamille pflücken',
    kind: 'chamomile',
    rewardLabel: '+1 Goldkamille-Samen & +1 Blütenstaub',
    rewardKey: 'seed:sun-chamomile',
    cooldownSec: 45,
  },
  {
    id: 'gather-wb-mint',
    areaId: 'whispering-brook',
    x: -4.2,
    z: 3.6,
    title: 'Wilde Bachminze',
    actionLabel: 'Bachminze sammeln',
    kind: 'brook-mint',
    rewardLabel: '+1 Quell-Kräuterharz & +1 Morgentau',
    rewardKey: 'resource:herb-resin',
    cooldownSec: 45,
  },
];

export const INTERACTIVE_PICKUPS: InteractivePickupItemDef[] = [
  {
    id: 'pickup-fm-can',
    areaId: 'first-meadow',
    defaultX: 2.35,
    defaultZ: -4.25,
    defaultYOffset: 0.0,
    title: 'Messing-Gießkanne',
    kind: 'watering-can',
  },
  {
    id: 'pickup-gh-cup',
    areaId: 'first-meadow',
    defaultX: GARDEN_HOUSE_CENTER.x - 1.26,
    defaultZ: GARDEN_HOUSE_CENTER.z + 0.18,
    defaultYOffset: 0.39,
    title: 'Warme Teetasse',
    kind: 'porcelain-cup',
    insideHouse: true,
    absoluteY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
  },
  {
    id: 'pickup-ef-lantern',
    areaId: 'evening-field',
    defaultX: 4.1,
    defaultZ: 1.85,
    defaultYOffset: 0.0,
    title: 'Tragbare Messinglaterne',
    kind: 'brass-lantern',
  },
  {
    id: 'pickup-th-scroll',
    areaId: 'treehouse',
    defaultX: 1.45,
    defaultZ: -0.65,
    defaultYOffset: 0.48,
    title: 'Alte Sternenkarte',
    kind: 'star-scroll',
    absoluteY: TREEHOUSE_DECK_HEIGHT,
  },
  {
    id: 'pickup-ghs-mister',
    areaId: 'greenhouse',
    defaultX: 4.15,
    defaultZ: -1.4,
    defaultYOffset: 0.0,
    title: 'Kupfer-Blumensprüher',
    kind: 'copper-mister',
  },
  {
    id: 'pickup-slg-basket',
    areaId: 'sunlit-glade',
    defaultX: 3.25,
    defaultZ: 5.5,
    defaultYOffset: 0.0,
    title: 'Geflochtener Vesperkorb',
    kind: 'picnic-basket',
  },
];

export const INTERACTIVE_PLACE_SPOTS: InteractivePlaceSpotDef[] = [
  {
    id: 'place-fm-tea',
    areaId: 'first-meadow',
    x: 7.45,
    z: -6.85,
    yOffset: 0.62,
    title: 'Teetisch im Garten',
  },
  {
    id: 'place-fm-bench-side',
    areaId: 'first-meadow',
    x: -4.75,
    z: -3.2,
    yOffset: 0.0,
    title: 'Platz neben der Gartenbank',
  },
  {
    id: 'place-gh-desk',
    areaId: 'first-meadow',
    x: GARDEN_HOUSE_CENTER.x + 1.81,
    z: GARDEN_HOUSE_CENTER.z - 1.24,
    yOffset: 0.58,
    title: 'Schreibtisch',
    insideHouse: true,
    absoluteY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
  },
  {
    id: 'place-ef-pergola',
    areaId: 'evening-field',
    x: 0.0,
    z: -3.5,
    yOffset: 0.0,
    title: 'Pergola-Steintritt',
  },
  {
    id: 'place-th-railing',
    areaId: 'treehouse',
    x: -1.1,
    z: 2.2,
    yOffset: 0.0,
    title: 'Baumhaus-Tischplatz',
    absoluteY: TREEHOUSE_DECK_HEIGHT,
  },
  {
    id: 'place-ghs-potting',
    areaId: 'greenhouse',
    x: 0.0,
    z: -5.4,
    yOffset: 0.65,
    title: 'Pflanztisch im Gewächshaus',
  },
  {
    id: 'place-slg-overlook',
    areaId: 'sunlit-glade',
    x: SUNLIT_GLADE_OVERLOOK_CENTER.x - 0.85,
    z: SUNLIT_GLADE_OVERLOOK_CENTER.z - 0.85,
    yOffset: 0.14,
    title: 'Talblick-Terrasse',
    absoluteY: SUNLIT_GLADE_OVERLOOK_HEIGHT,
  },
];

export const INTERACTIVE_INSPECTABLES: InteractiveInspectableDef[] = [
  // First Meadow
  {
    id: 'inspect-fm-signpost',
    areaId: 'first-meadow',
    x: 1.9,
    z: 4.8,
    title: 'Geschnitzter Garten-Wegweiser',
    actionLabel: 'Wegweiser lesen',
    subtitle: 'Die erste Wiese · Kreuzung der Gartenpfade',
    body:
      'Vier handbemalte Holzpfeile weisen zum Teich im Osten, zum alten Gartenhaus unter den Eichen und zu den geheimen Pfaden hinter den Blumenhügeln.',
    loreTag: 'Gartenpfad',
    kind: 'signpost',
    colliderRadius: 0.25,
  },
  {
    id: 'inspect-fm-roots',
    areaId: 'first-meadow',
    x: -12.1,
    z: 6.2,
    title: 'Moosige Wurzelhöhle',
    actionLabel: 'Wurzelhöhle untersuchen',
    subtitle: 'Versteck unter alten Weidenwurzeln',
    body:
      'Zwischen moosigen Wurzeln liegt ein winziges Porzellan-Glöckchen neben einem zusammengefalteten Zettel: „Wo Wurzeln still zusammenwachsen, findet jedes Herz nach Hause.“',
    loreTag: 'Geheimnis',
    kind: 'root-hollow',
    isSecret: true,
    colliderRadius: 0.45,
  },
  // Memory Forest
  {
    id: 'inspect-mf-hollow',
    areaId: 'memory-forest',
    x: 4.8,
    z: -5.8,
    title: 'Hohler uralter Eichenstamm',
    actionLabel: 'Baumstamm untersuchen',
    subtitle: 'Erinnerungswald · Eiche der Jahresringe',
    body:
      'In der warmen, trockenen Höhlung des Stammes glitzern kleine Eichelhütchen und eine getrocknete Eulenfeder. Jemand hat eine Jahreszahl ins Kernholz geritzt.',
    loreTag: 'Naturfund',
    kind: 'hollow-oak',
    colliderRadius: 0.56,
  },
  {
    id: 'inspect-mf-cave',
    areaId: 'memory-forest',
    x: -11.0,
    z: -10.5,
    title: 'Überwucherte Waldgrotte',
    actionLabel: 'Versteckte Höhle entdecken',
    subtitle: 'Geheime Moosgrotte im Nordwesten',
    body:
      'Hinter einem Vorhang aus hängendem Efeu schimmert kühler Waldquarz im Halbdunkel der kleinen Felsgrotte. Sanftes Leuchtmoos malt silbrige Linien an die Decke.',
    loreTag: 'Versteckte Höhle',
    kind: 'cave-grotto',
    isSecret: true,
    colliderRadius: 0.9,
  },
  {
    id: 'inspect-mf-fern-niche',
    areaId: 'memory-forest',
    x: MF_FERN_NICHE_POS.x,
    z: MF_FERN_NICHE_POS.z,
    title: 'Farn-Felsnische',
    actionLabel: 'Felsnische untersuchen',
    subtitle: 'Versteckter Nebenweg im Nordosten des Erinnerungswalds',
    body:
      'Am Ende des schmalen Farnpfads schmiegt sich eine moosige Felsnische in den Hang. In einer Mulde liegt ein glatt geschliffener Flusskiesel, daneben blitzt ein kleiner Bergkristall im Farnlicht.',
    loreTag: 'Versteckter Ort',
    kind: 'cave-grotto',
    isSecret: true,
    colliderRadius: 0.55,
  },
  {
    id: 'inspect-mf-ranger',
    areaId: 'memory-forest',
    x: 2.3,
    z: 5.4,
    title: 'Waldführer-Beobachtungstafel',
    actionLabel: 'Beobachtungen lesen',
    subtitle: 'Tiere des Erinnerungswalds',
    body:
      'Notierte Spuren: Rotkehlchen nisten im Haselstrauch, morgens trinken zwei Rehe am westlichen Farnbach und abends fliegen Glühwürmchen um die Runensteine.',
    loreTag: 'Tierwelt',
    kind: 'ranger-post',
    colliderRadius: 0.3,
  },
  // Evening Field
  {
    id: 'inspect-ef-sundial',
    areaId: 'evening-field',
    x: -7.1,
    z: 2.6,
    title: 'Dämmerungs-Sonnenuhr',
    actionLabel: 'Inschrift betrachten',
    subtitle: 'Abendfeld · Bronzener Schattenzeiger',
    body:
      'Auf dem verwitterten Steinring steht eingraviert: „Ich zähle nur die Stunden, in denen das Goldlicht über dem Lavendel steht.“',
    loreTag: 'Sonnenuhr',
    kind: 'sundial',
    colliderRadius: 0.42,
  },
  // Treehouse
  {
    id: 'inspect-th-spyglass',
    areaId: 'treehouse',
    x: 2.8,
    z: -1.8,
    title: 'Messing-Ausguckrohr',
    actionLabel: 'Über die Baumkronen blicken',
    subtitle: 'Baumhaus-Geländer · Fernblick',
    body:
      'Hoch über dem Gartenboden sieht man im Osten die weißen Birkenkronen der Lichtung und dahinter die gläserne Kuppel des Gewächshauses schimmern.',
    loreTag: 'Ausblick',
    kind: 'spyglass',
    absoluteY: TREEHOUSE_DECK_HEIGHT,
    colliderRadius: 0.3,
  },
  // Star Garden
  {
    id: 'inspect-sg-telescope',
    areaId: 'star-garden',
    x: 4.4,
    z: -4.6,
    title: 'Messing-Sternwarten-Teleskop',
    actionLabel: 'Durch Teleskop blicken',
    subtitle: 'Sternenobservatorium am Mondteich',
    body:
      'Das fein geschliffene Messingteleskop richtet sich auf die Milchstraße, Mondkrater und märchenhafte Sternbilder.',
    loreTag: 'Observatorium',
    kind: 'telescope',
    opensTelescopeModal: true,
    colliderRadius: 0.52,
  },
  // Greenhouse
  {
    id: 'inspect-ghs-cloche',
    areaId: 'greenhouse',
    x: -4.8,
    z: 1.8,
    title: 'Mond-Orchidee unter Glasglocke',
    actionLabel: 'Rarität untersuchen',
    subtitle: 'Botanische Kostbarkeit',
    body:
      'Unter mundgeblasenem Klarglas öffnet eine silbrig-violette Mond-Orchidee ihre Blüten. Ihre Luftwurzeln nehmen feinen Sprühnebel direkt aus der Luft auf.',
    loreTag: 'Botanik',
    kind: 'orchid-cloche',
    colliderRadius: 0.42,
  },
  // Sunlit Glade
  {
    id: 'inspect-slg-sundial',
    areaId: 'sunlit-glade',
    x: -3.8,
    z: -3.2,
    title: 'Marmor-Sonnenuhr',
    actionLabel: 'Sonnenzeit ablesen',
    subtitle: 'Sonnige Lichtung',
    body:
      'Feine Messingziffern fangen das Sonnenlicht auf hellem Kalkstein ein und zeigen, wie lang der Nachmittag auf der Lichtung noch verweilt.',
    loreTag: 'Sonnenlicht',
    kind: 'sundial',
    colliderRadius: 0.45,
  },
  {
    id: 'inspect-slg-easel',
    areaId: 'sunlit-glade',
    x: EASEL_POS.x,
    z: EASEL_POS.z,
    title: 'Künstler-Staffelei mit Aquarell',
    actionLabel: 'Gemälde betrachten',
    subtitle: 'Skizze einer Sommerwiese',
    body:
      'Auf dem aufgespannten Aquarellpapier leuchten zarte Birkenstämme, Goldkamille und ein ferner Horizont – die Pinsel liegen frisch bereit auf der Palette.',
    loreTag: 'Atelier im Freien',
    kind: 'easel',
    colliderRadius: 0.42,
  },
  {
    id: 'inspect-slg-binoculars',
    areaId: 'sunlit-glade',
    x: SUNLIT_GLADE_OVERLOOK_CENTER.x + 1.2,
    z: SUNLIT_GLADE_OVERLOOK_CENTER.z - 1.2,
    title: 'Talblick-Panoramaspiegel',
    actionLabel: 'Ins Tal schauen',
    subtitle: 'Aussichtsplattform · Birkenhügel',
    body:
      'Durch die blank geputzten Linsen schweift der Blick über sanfte Hügel, weiße Birkenkronen und den fernen Rauch des kleinen Gartenhaus-Kamins.',
    loreTag: 'Panorama',
    kind: 'binoculars',
    absoluteY: SUNLIT_GLADE_OVERLOOK_HEIGHT + 0.12,
    colliderRadius: 0.28,
  },
  // Whispering Brook
  {
    id: 'inspect-wb-grotto',
    areaId: 'whispering-brook',
    x: 16.5,
    z: -12.0,
    title: 'Wasserfall-Quarz-Grotte',
    actionLabel: 'Quarzader untersuchen',
    subtitle: 'Geheimnis hinter dem Wasserfall',
    body:
      'Wo die Gischt des Wasserfalls auf kühlen Schiefer trifft, zieht sich eine schimmernde Ader aus reinem Bergkristall durch das moosige Gestein.',
    loreTag: 'Versteckter Ort',
    kind: 'waterfall-grotto',
    isSecret: true,
    colliderRadius: 0.55,
  },
  // Archäologie-Fundorte (Daten/Geschichten in world/archaeology.ts,
  // Fortschritt in GardenSaveData.discoveredArchaeologyIds)
  ...ARCHAEOLOGY_SITES.map(
    (site): InteractiveInspectableDef => ({
      id: site.id,
      areaId: site.areaId,
      x: site.x,
      z: site.z,
      title: site.title,
      actionLabel: 'Fundort untersuchen',
      subtitle: `${site.subtitle} · ${site.era}`,
      body: site.body,
      loreTag: 'Archäologie',
      kind: site.variant,
      isSecret: true,
      colliderRadius: site.colliderRadius,
    }),
  ),
];

export function resolvePropWorldY(
  areaId: AreaId,
  x: number,
  z: number,
  options?: { absoluteY?: number; yOffset?: number; insideHouse?: boolean },
): number {
  if (options?.insideHouse) {
    const base = getAreaHeight('first-meadow', GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) - 0.04;
    return base + (options.absoluteY ?? GARDEN_HOUSE_FLOOR_LOCAL_Y) + (options.yOffset ?? 0);
  }
  if (options?.absoluteY !== undefined) {
    return options.absoluteY + (options.yOffset ?? 0);
  }
  return getAreaHeight(areaId, x, z) + (options?.yOffset ?? 0);
}

/**
 * Kristall-Toggles sind zwei verschiedene Dinge und werden getrennt
 * beschriftet, dargestellt und verdrahtet (Punkte 15/19):
 * - `rune-pillar` = Kristall**licht** an/aus: nur das Leuchten
 *   wechselt, kein Ton.
 * - `harmony-crystal` = Kristall**klang** an/aus: nur der Ton
 *   wechselt, das Leuchten bleibt gleichmäßig dezent.
 * Die Beschriftungen sind kurz und parallel („Kristalllicht aus“
 * vs. „Kristallklang aus“), damit sie auf der Touch-Schaltfläche
 * vollständig lesbar bleiben statt abgeschnitten zu werden. Zuvor
 * kreuzten sich die Funktionen trotz getrennter Namen: Auch der
 * Lichtpfeiler spielte den Kristallton und auch der Klangkristall
 * dimmte sein Leuchten, was weiter wie „Kristall aus“/„Klang aus“
 * für dieselbe Sache wirkte.
 */
export type MechanismToggleKind = 'crystal-light' | 'crystal-sound' | 'other';

export function getMechanismToggleKind(
  def: Pick<InteractiveMechanismDef, 'kind'>,
): MechanismToggleKind {
  if (def.kind === 'rune-pillar') return 'crystal-light';
  if (def.kind === 'harmony-crystal') return 'crystal-sound';
  return 'other';
}

/** Beschriftung passend zum aktuellen Zustand (einzige Quelle für HUD/Touch). */
export function getMechanismActionLabel(
  def: InteractiveMechanismDef,
  isActive: boolean,
): string {
  return isActive && def.activeActionLabel ? def.activeActionLabel : def.actionLabel;
}

/**
 * Ob beim Umschalten der Kristallton erklingen darf: nur beim
 * Klangkristall und nur beim Einschalten. Licht-Toggles
 * (Sternenpfeiler, Wald-Rune) bleiben still, Klang-Aus ebenso.
 */
export function shouldPlayCrystalToneOnToggle(
  def: Pick<InteractiveMechanismDef, 'kind' | 'soundKind'>,
  nextActive: boolean,
): boolean {
  return def.kind === 'harmony-crystal' && nextActive;
}

/**
 * Sichtbare Darstellung der Kristall-Toggles: Nur das Kristalllicht
 * wechselt Leuchtstärke/Halo mit dem Zustand; der Klangkristall
 * leuchtet unabhängig vom Klang gleichmäßig dezent, damit „Klang
 * aus“ nicht wie „Kristall/Licht aus“ aussieht.
 */
export function getCrystalTogglePresentation(
  def: Pick<InteractiveMechanismDef, 'kind'>,
  isActive: boolean,
): { emissiveIntensity: number; showHalo: boolean } {
  if (def.kind === 'harmony-crystal') {
    return { emissiveIntensity: 0.55, showHalo: false };
  }
  return {
    emissiveIntensity: isActive ? 1.85 : 0.45,
    showHalo: isActive,
  };
}

/** Mechanismen, die aktiv bleiben und bei jedem Druck erneut wirken. */
export function isRepeatableMechanism(
  def: Pick<InteractiveMechanismDef, 'kind'>,
): boolean {
  return (
    def.kind === 'wind-harp' ||
    def.kind === 'moon-fountain' ||
    def.kind === 'water-touch' ||
    def.kind === 'moon-well'
  );
}
