import { getDecorationInventoryKey } from '../editor/decorationCatalog';
import { WORKBENCH_RECIPES } from '../inventory/workbenchCatalog';
import type {
  CustomMomentRecord,
  MomentPresentationStyle,
  MomentUnlockConditionType,
} from '../storage/personalContentSchema';
import type { AreaId, GardenSaveData, PlantInstanceRecord } from '../storage/saveSchema';
import {
  getAtmosphereElapsedSec,
  getEffectiveTimeOfDay,
  getEffectiveWeatherMode,
  isWeatherRaining,
  type TimeOfDayMode,
  type WeatherMode,
} from '../world/atmosphereCatalog';
import { getAreaHeight } from '../world/terrainMath';

export const MOMENT_PRESENTATION_OPTIONS: Array<{
  id: MomentPresentationStyle;
  label: string;
  hint: string;
}> = [
  { id: 'letter', label: 'Brief', hint: 'Gefaltetes Cremepapier mit Goldsiegel' },
  { id: 'book-page', label: 'Kleine Buchseite', hint: 'Notizseite aus einem Tagebuch' },
  { id: 'photo-frame', label: 'Bilderrahmen', hint: 'Holzrahmen für gemeinsame Erinnerungen' },
  { id: 'bottle-message', label: 'Flaschenpost', hint: 'Glasflasche mit eingerollter Nachricht' },
  { id: 'stone-carving', label: 'Gravur auf Stein', hint: 'Schlichter Gedenkstein im Moos' },
  { id: 'tree-note', label: 'Nachricht am Baum', hint: 'Kleine Holzkarte mit Bastband' },
  { id: 'special-object', label: 'Besonderer Gegenstand', hint: 'Kleines Messing-Andenken' },
  { id: 'secret-note', label: 'Geheime Nachricht', hint: 'Leuchtet erst bei genauem Erkunden' },
];

export const MOMENT_UNLOCK_OPTIONS: Array<{
  id: MomentUnlockConditionType;
  label: string;
}> = [
  { id: 'always', label: 'Sofort sichtbar' },
  { id: 'visit-area', label: 'Beim Betreten eines Bereichs' },
  { id: 'plant-count', label: 'Nach bestimmter Pflanzanzahl' },
  { id: 'bloom-species', label: 'Wenn eine bestimmte Blume blüht' },
  { id: 'unlock-memory', label: 'Nach einer anderen Erinnerung' },
  { id: 'time-of-day', label: 'Zu einer bestimmten Tageszeit' },
  { id: 'rainy-day', label: 'Bei sanftem Regen im Garten' },
  { id: 'workbench-craft', label: 'Nach Fertigen eines Werkbank-Andenkens' },
];

export interface GardenSpotPreset {
  id: string;
  label: string;
  areaId: AreaId;
  x: number;
  z: number;
}

export const GARDEN_SPOT_PRESETS: GardenSpotPreset[] = [
  { id: 'clearing', label: 'Mitte der ersten Wiese', areaId: 'first-meadow', x: 0.4, z: 0.2 },
  { id: 'bench', label: 'Bei der Gartenbank', areaId: 'first-meadow', x: -3.1, z: -2.4 },
  { id: 'pond', label: 'Am Teichufer', areaId: 'first-meadow', x: 2.0, z: -1.8 },
  { id: 'tree', label: 'Unter dem Wiesenbaum', areaId: 'first-meadow', x: -4.7, z: -3.9 },
  { id: 'meadow-south', label: 'Südlicher Wieseneingang', areaId: 'first-meadow', x: -1.1, z: 5.5 },
  { id: 'forest-heart', label: 'Lichtung im Erinnerungs-Wald', areaId: 'memory-forest', x: 0.0, z: -1.5 },
  { id: 'evening-pergola', label: 'Unter der Abendfeld-Pergola', areaId: 'evening-field', x: 0.0, z: -3.4 },
  { id: 'treehouse-deck', label: 'Baumhaus-Terrasse', areaId: 'treehouse', x: 0.2, z: 1.4 },
  { id: 'star-basin', label: 'Am Mondbecken', areaId: 'star-garden', x: 0.0, z: 2.9 },
  { id: 'greenhouse-center', label: 'Im Gewächshaus', areaId: 'greenhouse', x: 0.0, z: -1.8 },
  { id: 'secret-spring', label: 'Quelllichtung im geheimen Hain', areaId: 'secret-grove', x: -1.5, z: -1.8 },
];

export interface MomentQuickTemplate {
  id: string;
  label: string;
  title: string;
  quote: string;
  story: string;
  locationLabel: string;
  presentation: MomentPresentationStyle;
  unlockType: MomentUnlockConditionType;
  spotId: string;
  targetTimeOfDay?: 'morning' | 'day' | 'golden' | 'night';
  secret: boolean;
}

export const MOMENT_QUICK_TEMPLATES: MomentQuickTemplate[] = [
  {
    id: 'evening-letter',
    label: 'Abendbrief an der Bank',
    title: 'Für einen ruhigen Abend',
    quote: 'Manche Orte sind dafür gemacht, kurz durchzuatmen.',
    story:
      'Dieser Platz hier gehört ganz dir – wann immer der Tag laut war, wartet zwischen den Blumen eine leise Pause.',
    locationLabel: 'Gartenbank unter der Eiche',
    presentation: 'letter',
    unlockType: 'time-of-day',
    targetTimeOfDay: 'golden',
    spotId: 'bench',
    secret: false,
  },
  {
    id: 'pond-bottle',
    label: 'Flaschenpost am Teich',
    title: 'Kleine Flaschenpost vom Ufer',
    quote: 'Wie kleine Wellen auf dem Wasser bleiben schöne Gedanken.',
    story:
      'Zwischen den Seerosen liegt diese kleine Nachricht versteckt – als Erinnerung daran, wie viel Liebe in diesem Garten wächst.',
    locationLabel: 'Am stillen Gartenteich',
    presentation: 'bottle-message',
    unlockType: 'always',
    spotId: 'pond',
    secret: false,
  },
  {
    id: 'treehouse-secret',
    label: 'Geheime Notiz im Baumhaus',
    title: 'Über den Blättern',
    quote: 'Hoch oben im Eichenlaub leuchtet dein geheimer Rückzugsort.',
    story:
      'Du hast deinen eigenen Baumhaus-Platz entdeckt. Nimm dir eine Tasse Tee und schau hinunter auf deine Blüten.',
    locationLabel: 'Baumhaus-Terrasse',
    presentation: 'secret-note',
    unlockType: 'visit-area',
    spotId: 'treehouse-deck',
    secret: true,
  },
];

export function resolveSpotPosition(
  areaId: AreaId,
  x: number,
  z: number,
): [number, number, number] {
  return [
    Number(x.toFixed(2)),
    Number(getAreaHeight(areaId, x, z).toFixed(2)),
    Number(z.toFixed(2)),
  ];
}

export function spreadAreaCoordinates(
  areaId: AreaId,
  baseX: number,
  baseZ: number,
  occupiedXZ: ReadonlyArray<readonly [number, number]>,
  minDistance = 0.72,
): [number, number, number] {
  const isFree = (x: number, z: number) =>
    occupiedXZ.every(([ox, oz]) => Math.hypot(ox - x, oz - z) >= minDistance);

  if (isFree(baseX, baseZ)) {
    return resolveSpotPosition(areaId, baseX, baseZ);
  }

  for (let slot = 1; slot <= 24; slot++) {
    const ring = Math.floor((slot - 1) / 6);
    const radius = 0.82 + ring * 0.58;
    const angle = ((slot - 1) % 6) * (Math.PI / 3) + ring * 0.48 + 0.35;
    const tx = baseX + Math.cos(angle) * radius;
    const tz = baseZ + Math.sin(angle) * radius;
    if (isFree(tx, tz)) {
      return resolveSpotPosition(areaId, tx, tz);
    }
  }

  return resolveSpotPosition(areaId, baseX + 0.85, baseZ + 0.55);
}

function getRawMomentBaseXZ(
  moment: CustomMomentRecord,
  plants: PlantInstanceRecord[],
): [number, number] {
  const areaId = moment.areaId ?? 'first-meadow';

  if (moment.gardenPosition) {
    return [moment.gardenPosition[0], moment.gardenPosition[2]];
  }

  if (moment.linkedSpeciesId) {
    const linkedPlant = plants.find(
      (p) => p.areaId === areaId && p.speciesId === moment.linkedSpeciesId,
    );
    if (linkedPlant) {
      return [linkedPlant.position[0] + 0.34, linkedPlant.position[2] + 0.24];
    }
  }

  const preset =
    GARDEN_SPOT_PRESETS.find((p) => p.areaId === areaId) ??
    GARDEN_SPOT_PRESETS[0];
  return [preset.x, preset.z];
}

export function getMomentWorldPosition(
  moment: CustomMomentRecord,
  plants: PlantInstanceRecord[],
  allMoments?: ReadonlyArray<CustomMomentRecord>,
): [number, number, number] {
  const areaId = moment.areaId ?? 'first-meadow';
  const [baseX, baseZ] = getRawMomentBaseXZ(moment, plants);

  if (!allMoments || allMoments.length <= 1) {
    return [baseX, getAreaHeight(areaId, baseX, baseZ), baseZ];
  }

  const sameAreaSorted = allMoments
    .filter((m) => m.enabled && (m.areaId ?? 'first-meadow') === areaId)
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

  const occupiedXZ: Array<[number, number]> = [];
  for (const other of sameAreaSorted) {
    if (other.id === moment.id) {
      return spreadAreaCoordinates(areaId, baseX, baseZ, occupiedXZ);
    }
    const [ox, oz] = getRawMomentBaseXZ(other, plants);
    const resolved = spreadAreaCoordinates(areaId, ox, oz, occupiedXZ);
    occupiedXZ.push([resolved[0], resolved[2]]);
  }

  return [baseX, getAreaHeight(areaId, baseX, baseZ), baseZ];
}

export function pickFreeSpotForArea(
  areaId: AreaId,
  occupiedPositions: ReadonlyArray<readonly [number, number]>,
): [number, number, number] {
  const areaPresets = GARDEN_SPOT_PRESETS.filter((p) => p.areaId === areaId);
  const candidates = areaPresets.length > 0 ? areaPresets : [GARDEN_SPOT_PRESETS[0]];

  for (const preset of candidates) {
    const isFree = occupiedPositions.every(
      ([ox, oz]) => Math.hypot(ox - preset.x, oz - preset.z) >= 0.72,
    );
    if (isFree) {
      return resolveSpotPosition(areaId, preset.x, preset.z);
    }
  }

  const anchor = candidates[0];
  return spreadAreaCoordinates(areaId, anchor.x, anchor.z, occupiedPositions);
}

export function getMomentCooldownRemainingSec(
  moment: CustomMomentRecord,
  gardenSave: GardenSaveData,
  now = Date.now(),
): number {
  if (!moment.repeatable || !moment.cooldownSec || moment.cooldownSec <= 0) {
    return 0;
  }
  const lastTriggeredAt = gardenSave.momentTriggerTimestamps?.[moment.id];
  if (!lastTriggeredAt || !Number.isFinite(lastTriggeredAt)) {
    return 0;
  }
  const remainingMs = lastTriggeredAt + moment.cooldownSec * 1000 - now;
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

export function isMomentOnCooldown(
  moment: CustomMomentRecord,
  gardenSave: GardenSaveData,
  now = Date.now(),
): boolean {
  return getMomentCooldownRemainingSec(moment, gardenSave, now) > 0;
}

export function formatCooldownDuration(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  if (clamped < 60) {
    return `${clamped} Sek.`;
  }
  const minutes = Math.floor(clamped / 60);
  const remSec = clamped % 60;
  if (remSec === 0 || minutes >= 10) {
    return `${minutes} Min.`;
  }
  return `${minutes} Min. ${remSec} Sek.`;
}

export function getMomentActionLabel(
  style: MomentPresentationStyle | undefined,
): string {
  switch (style) {
    case 'letter':
      return 'Brief lesen';
    case 'book-page':
      return 'Buchseite lesen';
    case 'photo-frame':
      return 'Foto ansehen';
    case 'bottle-message':
      return 'Flaschenpost öffnen';
    case 'stone-carving':
      return 'Inschrift lesen';
    case 'tree-note':
      return 'Nachricht lesen';
    case 'special-object':
      return 'Andenken ansehen';
    case 'secret-note':
      return 'Geheimnis öffnen';
    default:
      return 'Moment ansehen';
  }
}

export function getPresentationLabel(
  style: MomentPresentationStyle | undefined,
): string {
  return (
    MOMENT_PRESENTATION_OPTIONS.find((o) => o.id === style)?.label ?? 'Brief'
  );
}

export function hasAnyCraftedWorkbenchKeepsake(gardenSave: GardenSaveData): boolean {
  for (const recipe of WORKBENCH_RECIPES) {
    if ((gardenSave.inventory[recipe.outputInventoryKey] ?? 0) > 0) {
      return true;
    }
    if (
      recipe.placeableDecorationId &&
      ((gardenSave.inventory[getDecorationInventoryKey(recipe.placeableDecorationId)] ??
        0) > 0 ||
        gardenSave.decorations.some(
          (d) => d.itemId === recipe.placeableDecorationId,
        ))
    ) {
      return true;
    }
  }
  return false;
}

export function isCustomMomentUnlocked(
  moment: CustomMomentRecord,
  gardenSave: GardenSaveData,
  timeOfDay: TimeOfDayMode,
  weatherMode: WeatherMode = 'clear',
  currentArea?: AreaId,
  nowMs: number = Date.now(),
): boolean {
  if (!moment.enabled) return false;
  const cond = moment.unlockCondition;
  if (!cond || cond.type === 'always') return true;

  switch (cond.type) {
    case 'visit-area': {
      if (!cond.targetAreaId) return true;
      const visited = gardenSave.visitedAreaIds ?? [];
      return (
        gardenSave.unlockedAreas.includes(cond.targetAreaId) &&
        (currentArea === cond.targetAreaId ||
          visited.includes(cond.targetAreaId) ||
          gardenSave.lastSavedArea === cond.targetAreaId)
      );
    }
    case 'plant-count':
      return gardenSave.plants.length >= (cond.targetCount ?? 3);
    case 'bloom-species':
      return gardenSave.plants.some(
        (p) =>
          (!cond.targetSpeciesId || p.speciesId === cond.targetSpeciesId) &&
          p.growthProgress >= 0.85,
      );
    case 'unlock-memory':
      return cond.targetMemoryId
        ? gardenSave.unlockedMemoryIds.includes(cond.targetMemoryId)
        : gardenSave.unlockedMemoryIds.length >= 1;
    case 'time-of-day':
      if (!cond.targetTimeOfDay) return true;
      return (
        getEffectiveTimeOfDay(timeOfDay, getAtmosphereElapsedSec(nowMs)) ===
        cond.targetTimeOfDay
      );
    case 'rainy-day':
      return isWeatherRaining(
        getEffectiveWeatherMode(weatherMode, getAtmosphereElapsedSec(nowMs)),
      );
    case 'workbench-craft':
      return hasAnyCraftedWorkbenchKeepsake(gardenSave);
    default:
      return true;
  }
}
