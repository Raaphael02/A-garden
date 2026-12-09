import type { GentleSoundId } from '../audio/gentleSounds';
import { getPlantSpecies } from '../plants/plantCatalog';
import type {
  CustomMomentRecord,
  SurpriseCategory,
  SurpriseRecord,
  SurpriseTriggerType,
} from '../storage/personalContentSchema';
import type { AreaId, GardenSaveData } from '../storage/saveSchema';
import { GARDEN_AREAS_MAP } from '../world/areasCatalog';
import {
  getAtmosphereElapsedSec,
  getEffectiveTimeOfDay,
  getEffectiveWeatherMode,
  isWeatherRaining,
  TIME_OF_DAY_OPTIONS,
  type TimeOfDayMode,
  type WeatherMode,
} from '../world/atmosphereCatalog';
import { getAreaHeight } from '../world/terrainMath';
import {
  GARDEN_SPOT_PRESETS,
  hasAnyCraftedWorkbenchKeepsake,
  spreadAreaCoordinates,
} from './customMomentsHelpers';

export const SURPRISE_CATEGORY_OPTIONS: Array<{
  id: SurpriseCategory;
  label: string;
}> = [
  { id: 'message', label: 'Versteckte Nachricht' },
  { id: 'plant', label: 'Besondere Pflanze / Samen' },
  { id: 'secret-place', label: 'Geheimer Ort' },
  { id: 'situational', label: 'Situationsabhängiger Moment' },
];

export const SURPRISE_TRIGGER_OPTIONS: Array<{
  id: SurpriseTriggerType;
  label: string;
}> = [
  { id: 'visit-area', label: 'Beim Besuch eines Bereichs' },
  { id: 'plant-species', label: 'Nach dem Pflanzen einer bestimmten Blume' },
  { id: 'watch-sunset', label: 'Beim Betrachten der Goldenen Stunde' },
  { id: 'time-of-day', label: 'Zu einer bestimmten Tageszeit' },
  { id: 'rainy-day', label: 'Bei sanftem Regen im Garten' },
  { id: 'workbench-craft', label: 'Nach Fertigen eines Straußes / Andenkens' },
  { id: 'discover-moment', label: 'Nach dem Entdecken eines anderen Moments' },
  { id: 'explore-count', label: 'Nach bestimmter Anzahl erkundeter Orte' },
  { id: 'scheduled-date', label: 'Ab einem festgelegten Datum / Zeitpunkt' },
];

export const SURPRISE_SOUND_OPTIONS: Array<{
  id: GentleSoundId;
  label: string;
}> = [
  { id: 'chime-soft', label: 'Sanftes Glockenspiel' },
  { id: 'harp-warm', label: 'Warme Harfe' },
  { id: 'wind-bell', label: 'Zartes Windspiel' },
  { id: 'none', label: 'Lautlos' },
];

export interface SurpriseQuickTemplate {
  id: string;
  label: string;
  category: SurpriseCategory;
  title: string;
  content: string;
  triggerType: SurpriseTriggerType;
  targetTimeOfDay?: 'morning' | 'day' | 'golden' | 'night';
  targetAreaId?: AreaId;
  spotId: string;
  rewardSpeciesId?: string;
  rewardDecorationId?: string;
  soundId: GentleSoundId;
}

export const SURPRISE_QUICK_TEMPLATES: SurpriseQuickTemplate[] = [
  {
    id: 'sunset-whisper',
    label: 'Abendlicht-Brief',
    category: 'situational',
    title: 'Goldenes Licht für dich',
    content:
      'Wenn die Sonne langsam sinkt und die Laternen warm angehen, liegt ein kleiner Gruß auf der Pergola-Wiese bereit.',
    triggerType: 'time-of-day',
    targetTimeOfDay: 'golden',
    spotId: 'evening-pergola',
    soundId: 'harp-warm',
  },
  {
    id: 'treehouse-gift',
    label: 'Baumhaus-Samengeschenk',
    category: 'plant',
    title: 'Ein seltenes Päckchen unterm Eichendach',
    content:
      'Für dein Baumhaus wartet hier ein besonderes Samengeschenk, damit oben auf der Lichtung etwas Neues erblüht.',
    triggerType: 'visit-area',
    targetAreaId: 'treehouse',
    spotId: 'treehouse-deck',
    rewardSpeciesId: 'rose-peony',
    soundId: 'chime-soft',
  },
  {
    id: 'rain-comfort',
    label: 'Regentag-Überraschung',
    category: 'message',
    title: 'Tropfen auf den Blättern',
    content:
      'Bei sanftem Regen klingen die Windspiele im Garten besonders weich – hier wartet ein kleines Andenken zum Aufstellen.',
    triggerType: 'rainy-day',
    spotId: 'pond',
    rewardDecorationId: 'garden-lantern',
    soundId: 'wind-bell',
  },
];

export function getSurpriseCategoryLabel(
  category: SurpriseCategory | undefined,
): string {
  return (
    SURPRISE_CATEGORY_OPTIONS.find((c) => c.id === category)?.label ??
    'Versteckte Nachricht'
  );
}

export function formatSurpriseTriggerSummary(surprise: SurpriseRecord): string {
  switch (surprise.triggerType) {
    case 'visit-area': {
      const area =
        GARDEN_AREAS_MAP[surprise.targetAreaId ?? surprise.areaId]?.shortName ??
        'Gartenbereich';
      return `Beim Besuch: ${area}`;
    }
    case 'plant-species': {
      const speciesName = surprise.targetSpeciesId
        ? getPlantSpecies(surprise.targetSpeciesId)?.name ??
          surprise.targetSpeciesId
        : 'einer Blume';
      return `Nach Pflanzen von ${speciesName}`;
    }
    case 'watch-sunset':
      return 'Beim Betrachten der Abendstunde';
    case 'time-of-day': {
      const label =
        TIME_OF_DAY_OPTIONS.find((t) => t.id === surprise.targetTimeOfDay)
          ?.label ?? 'Goldene Stunde';
      return `Tageszeit: ${label}`;
    }
    case 'rainy-day':
      return 'Bei sanftem Regen';
    case 'workbench-craft':
      return 'Nach Werkbank-Fertigung';
    case 'discover-moment':
      return 'Nach Entdecken eines Moments';
    case 'explore-count':
      return `Ab ${surprise.targetCount ?? 2} besuchten Bereichen`;
    case 'scheduled-date':
      return surprise.scheduledAtIso
        ? `Ab ${new Date(surprise.scheduledAtIso).toLocaleDateString('de-DE')}`
        : 'Zu festem Datum';
    default:
      return 'Individueller Auslöser';
  }
}

function getRawSurpriseBaseXZ(surprise: SurpriseRecord): [number, number] {
  const areaId = surprise.areaId ?? 'first-meadow';
  if (surprise.position) {
    return [surprise.position[0], surprise.position[2]];
  }

  const preset =
    GARDEN_SPOT_PRESETS.find((p) => p.areaId === areaId) ??
    GARDEN_SPOT_PRESETS[0];
  return [preset.x + 0.55, preset.z + 0.4];
}

export function getSurpriseWorldPosition(
  surprise: SurpriseRecord,
  allSurprises?: ReadonlyArray<SurpriseRecord>,
  existingMoments?: ReadonlyArray<CustomMomentRecord>,
): [number, number, number] {
  const areaId = surprise.areaId ?? 'first-meadow';
  const [baseX, baseZ] = getRawSurpriseBaseXZ(surprise);

  const occupiedXZ: Array<[number, number]> = [];
  if (existingMoments) {
    for (const m of existingMoments) {
      if (m.enabled && (m.areaId ?? 'first-meadow') === areaId && m.gardenPosition) {
        occupiedXZ.push([m.gardenPosition[0], m.gardenPosition[2]]);
      }
    }
  }

  if (!allSurprises || allSurprises.length <= 1) {
    if (occupiedXZ.length === 0) {
      return [baseX, getAreaHeight(areaId, baseX, baseZ), baseZ];
    }
    return spreadAreaCoordinates(areaId, baseX, baseZ, occupiedXZ);
  }

  const sameAreaSorted = allSurprises
    .filter((s) => s.enabled && (s.areaId ?? 'first-meadow') === areaId)
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

  for (const other of sameAreaSorted) {
    if (other.id === surprise.id) {
      return spreadAreaCoordinates(areaId, baseX, baseZ, occupiedXZ);
    }
    const [ox, oz] = getRawSurpriseBaseXZ(other);
    const resolved = spreadAreaCoordinates(areaId, ox, oz, occupiedXZ);
    occupiedXZ.push([resolved[0], resolved[2]]);
  }

  return [baseX, getAreaHeight(areaId, baseX, baseZ), baseZ];
}

export function getSurpriseCooldownRemainingSec(
  surprise: SurpriseRecord,
  gardenSave: GardenSaveData,
  now = Date.now(),
): number {
  if (!surprise.repeatable || !surprise.cooldownSec || surprise.cooldownSec <= 0) {
    return 0;
  }
  const lastTriggeredAt = gardenSave.surpriseTriggerTimestamps?.[surprise.id];
  if (!lastTriggeredAt || !Number.isFinite(lastTriggeredAt)) {
    return 0;
  }
  const remainingMs = lastTriggeredAt + surprise.cooldownSec * 1000 - now;
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

export function isSurpriseOnCooldown(
  surprise: SurpriseRecord,
  gardenSave: GardenSaveData,
  now = Date.now(),
): boolean {
  return getSurpriseCooldownRemainingSec(surprise, gardenSave, now) > 0;
}

export interface SurpriseEvalContext {
  currentArea: AreaId;
  gardenSave: GardenSaveData;
  timeOfDay: TimeOfDayMode;
  weatherMode?: WeatherMode;
  now?: number;
}

export function isSurpriseConditionMet(
  surprise: SurpriseRecord,
  ctx: SurpriseEvalContext,
): boolean {
  if (!surprise.enabled) return false;

  const now = ctx.now ?? Date.now();
  const { gardenSave, currentArea, timeOfDay } = ctx;

  switch (surprise.triggerType) {
    case 'visit-area': {
      const targetArea = surprise.targetAreaId ?? surprise.areaId ?? 'first-meadow';
      return currentArea === targetArea;
    }
    case 'plant-species': {
      if (surprise.targetSpeciesId) {
        return gardenSave.plants.some(
          (p) => p.speciesId === surprise.targetSpeciesId,
        );
      }
      return gardenSave.stats.plantedCount >= 1;
    }
    case 'watch-sunset': {
      return (
        getEffectiveTimeOfDay(timeOfDay, getAtmosphereElapsedSec(now)) ===
        'golden'
      );
    }
    case 'time-of-day': {
      const targetTime = surprise.targetTimeOfDay ?? 'golden';
      return (
        getEffectiveTimeOfDay(timeOfDay, getAtmosphereElapsedSec(now)) ===
        targetTime
      );
    }
    case 'rainy-day': {
      return isWeatherRaining(
        getEffectiveWeatherMode(
          ctx.weatherMode ?? 'clear',
          getAtmosphereElapsedSec(now),
        ),
      );
    }
    case 'workbench-craft': {
      return hasAnyCraftedWorkbenchKeepsake(gardenSave);
    }
    case 'discover-moment': {
      if (surprise.targetMomentId) {
        return gardenSave.unlockedMemoryIds.includes(surprise.targetMomentId);
      }
      return gardenSave.unlockedMemoryIds.length >= 1;
    }
    case 'explore-count': {
      const visited = gardenSave.visitedAreaIds?.length ?? 1;
      return visited >= (surprise.targetCount ?? 2);
    }
    case 'scheduled-date': {
      if (!surprise.scheduledAtIso) return true;
      const targetMs = new Date(`${surprise.scheduledAtIso}T00:00:00`).getTime();
      if (!Number.isFinite(targetMs)) return true;
      return now >= targetMs;
    }
    default:
      return false;
  }
}

export function isSurpriseVisibleInWorld(
  surprise: SurpriseRecord,
  ctx: SurpriseEvalContext,
): boolean {
  if (!surprise.enabled) return false;
  if ((surprise.areaId ?? 'first-meadow') !== ctx.currentArea) return false;

  const alreadyTriggered =
    ctx.gardenSave.triggeredSurpriseIds?.includes(surprise.id) ?? false;
  if (alreadyTriggered && !surprise.repeatable) {
    return false;
  }

  const now = ctx.now ?? Date.now();
  if (
    alreadyTriggered &&
    surprise.repeatable &&
    surprise.hiddenUntilTriggered &&
    isSurpriseOnCooldown(surprise, ctx.gardenSave, now)
  ) {
    return false;
  }

  if (!surprise.hiddenUntilTriggered) {
    return true;
  }

  return isSurpriseConditionMet(surprise, ctx);
}

export function getSurpriseActionLabel(surprise: SurpriseRecord): string {
  switch (surprise.category) {
    case 'plant':
      return 'Päckchen öffnen';
    case 'secret-place':
      return 'Geheimnis entdecken';
    case 'situational':
      return 'Augenblick öffnen';
    case 'message':
    default:
      return 'Überraschung öffnen';
  }
}
