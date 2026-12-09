import { getGrowthStage } from '../growth/growthEngine';
import type { ResourceId } from '../inventory/inventoryCatalog';
import {
  FIRST_MEADOW_BASE_SPECIES,
  HYBRID_SPECIES_LIST,
  MAGICAL_SPECIES_LIST,
} from '../plants/plantCatalog';
import type { GardenSaveData } from '../storage/saveSchema';

export interface GardenTaskDefinition {
  id: string;
  title: string;
  description: string;
  target: number;
  getProgress: (save: GardenSaveData) => number;
  rewardSeeds?: Array<{ speciesId: string; amount: number }>;
  rewardResources?: Partial<Record<ResourceId, number>>;
  rewardSummary: string;
}

export const GARDEN_TASKS: GardenTaskDefinition[] = [
  {
    id: 'task-first-plant',
    title: 'Erster Keim',
    description: 'Pflanze deine erste eigene Blume auf der Wiese.',
    target: 1,
    getProgress: (save) => save.stats.plantedCount,
    rewardSeeds: [{ speciesId: 'meadow-daisy', amount: 2 }],
    rewardResources: { dewdrop: 3 },
    rewardSummary: '2× Wiesen-Margerite · 3× Morgentau',
  },
  {
    id: 'task-water-care',
    title: 'Morgendliche Pflege',
    description: 'Gieße zweimal eine Pflanze auf der Wiese.',
    target: 2,
    getProgress: (save) => save.stats.wateredCount,
    rewardSeeds: [{ speciesId: 'sun-tulip', amount: 2 }],
    rewardResources: { pollen: 1, sunbeam: 1 },
    rewardSummary: '2× Sonnentulpe · 1× Blütenstaub · 1× Sonnenschimmer',
  },
  {
    id: 'task-three-blooms',
    title: 'Blühende Lichtung',
    description: 'Habe 3 blühende Pflanzen gleichzeitig in deinem Garten.',
    target: 3,
    getProgress: (save) =>
      save.plants.filter((p) => getGrowthStage(p.growthProgress) === 'bloom').length,
    rewardSeeds: [{ speciesId: 'sky-forget-me-not', amount: 2 }],
    rewardResources: { pollen: 2 },
    rewardSummary: '2× Vergissmeinnicht · 2× Blütenstaub',
  },
  {
    id: 'task-first-cross',
    title: 'Zarte Kreuzung',
    description: 'Kreuze zwei blühende Blumen miteinander oder ernte direkt nebeneinander.',
    target: 1,
    getProgress: (save) => save.stats.crossbredCount ?? 0,
    rewardSeeds: [{ speciesId: 'rose-peony', amount: 1 }],
    rewardResources: { pollen: 2, sunbeam: 1 },
    rewardSummary: '1× Garten-Pfingstrose · 2× Blütenstaub · 1× Sonnenschimmer',
  },
  {
    id: 'task-harvest-seeds',
    title: 'Ernte der Ruhe',
    description: 'Sammle Samen von einer voll erblühten Blume.',
    target: 1,
    getProgress: (save) => save.stats.harvestedCount,
    rewardSeeds: [{ speciesId: 'rose-peony', amount: 2 }],
    rewardResources: { sunbeam: 1 },
    rewardSummary: '2× Garten-Pfingstrose · 1× Sonnenschimmer',
  },
  {
    id: 'task-discover-all',
    title: 'Vielfalt der Wiese',
    description: 'Entdecke alle 4 Grundblumen der ersten Wiese.',
    target: FIRST_MEADOW_BASE_SPECIES.length,
    getProgress: (save) =>
      FIRST_MEADOW_BASE_SPECIES.filter((s) =>
        save.discoveredSpeciesIds.includes(s.id),
      ).length,
    rewardResources: { dewdrop: 5, pollen: 3, sunbeam: 2 },
    rewardSummary: '5× Morgentau · 3× Blütenstaub · 2× Sonnenschimmer',
  },
  {
    id: 'task-discover-hybrids',
    title: 'Blütenwunder',
    description: 'Züchte 2 neue gekreuzte Hybrid-Blumenarten.',
    target: 2,
    getProgress: (save) =>
      HYBRID_SPECIES_LIST.filter((s) => save.discoveredSpeciesIds.includes(s.id)).length,
    rewardResources: { pollen: 4, sunbeam: 3 },
    rewardSummary: '4× Blütenstaub · 3× Sonnenschimmer',
  },
  {
    id: 'task-discover-magical',
    title: 'Magische Flora',
    description: 'Entdecke 2 seltene oder magisch leuchtende Blumenarten.',
    target: 2,
    getProgress: (save) =>
      MAGICAL_SPECIES_LIST.filter((s) => save.discoveredSpeciesIds.includes(s.id)).length,
    rewardSeeds: [{ speciesId: 'starlight-lotus', amount: 1 }],
    rewardResources: { dewdrop: 4, pollen: 3, sunbeam: 3 },
    rewardSummary: '1× Sternen-Mondlilie · 4× Morgentau · 3× Sonnenschimmer',
  },
  {
    id: 'task-story-memories',
    title: 'Pfade der Erinnerung',
    description: 'Finde 3 leuchtende Kapitel von Vanessas Gartengeschichte.',
    target: 3,
    getProgress: (save) => save.unlockedMemoryIds.length,
    rewardSeeds: [{ speciesId: 'rose-peony', amount: 2 }],
    rewardResources: { dewdrop: 3, sunbeam: 3 },
    rewardSummary: '2× Garten-Pfingstrose · 3× Morgentau · 3× Sonnenschimmer',
  },
];

export function isTaskReadyToClaim(
  task: GardenTaskDefinition,
  save: GardenSaveData,
): boolean {
  if (save.claimedTaskIds.includes(task.id)) return false;
  return task.getProgress(save) >= task.target;
}

export function countReadyTasks(save: GardenSaveData): number {
  return GARDEN_TASKS.filter((task) => isTaskReadyToClaim(task, save)).length;
}
