export type MemoryCategory = 'alltag' | 'insider' | 'meilenstein';

export type Vec3Tuple = readonly [number, number, number];

export type MilestoneThreshold = 3 | 7 | 15;

export interface AnchorSlot {
  readonly id: string;
  readonly index: number;
  readonly branchId: string;
  /** Normierter Verlauf entlang des Asts (0 = Ansatz, 1 = Spitze). */
  readonly branchT: number;
  /** Feste Weltposition am Erinnerungsbaum. */
  readonly position: Vec3Tuple;
  /** Fester Ausrichtungs-Normalenvektor für den Blütenkelch. */
  readonly normal: Vec3Tuple;
  readonly category: MemoryCategory;
  readonly scale: number;
}

export interface MemorySeedDefinition {
  readonly id: string;
  readonly slotId: string;
  readonly category: MemoryCategory;
  readonly title: string;
  readonly message: string;
  readonly dateHint: string;
  readonly defaultUnlocked?: boolean;
}

export interface UnlockedMemoryRecord {
  id: string;
  slotId: string;
  category: MemoryCategory;
  unlockedAt: number;
  /** Optionaler individueller Text-Seed (z. B. eigene Notiz für Vanessa). */
  textSeed?: string;
}

export interface ResolvedMemory {
  id: string;
  slotId: string;
  category: MemoryCategory;
  title: string;
  message: string;
  dateHint: string;
  unlockedAt: number;
  textSeed?: string;
}

export interface MilestoneDefinition {
  readonly threshold: MilestoneThreshold;
  readonly title: string;
  readonly description: string;
}

export type SternenpfadMode = 'explore' | 'missing-you';

export interface SternenpfadSaveData {
  version: 1;
  memories: UnlockedMemoryRecord[];
  audioMuted: boolean;
  lastVisitedAt: number;
}
