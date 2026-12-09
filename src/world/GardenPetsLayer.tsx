import { useEffect, useMemo, useRef } from 'react';
import { useGameStore } from '../state/useGameStore';
import type {
  PetCompanionRecord,
  PetGrowthStage,
} from '../storage/personalContentSchema';
import { GardenPet3D } from './GardenPet3D';
import {
  WILD_AREA_RESIDENTS,
  getPetInitialSpawn,
  petRuntimeRegistry,
} from './petCatalog';

const JUVENILE_TO_ADOLESCENT_MS = 210_000;
const ADOLESCENT_TO_ADULT_MS = 480_000;
const BREEDING_COOLDOWN_MS = 90_000;

export function GardenPetsLayer() {
  const currentArea = useGameStore((s) => s.currentArea);
  const petCompanions = useGameStore(
    (s) => s.personalContent.petCompanions ?? [],
  );
  const lastBreedingAttemptRef = useRef<number>(0);

  const visibleCompanions = useMemo(() => {
    return petCompanions.filter(
      (pet) =>
        !pet.homeAreaId || pet.homeAreaId === 'all' || pet.homeAreaId === currentArea,
    );
  }, [petCompanions, currentArea]);

  const wildResidents = useMemo<
    Array<{ seed: PetCompanionRecord; spawn: [number, number, number] }>
  >(() => {
    const seeds = WILD_AREA_RESIDENTS[currentArea] ?? [];
    return seeds.map((s) => ({
      seed: {
        id: s.id,
        type: s.type,
        name: s.name,
        personality: s.personalityId,
        personalityId: s.personalityId,
        homeAreaId: currentArea,
        createdAt: 1735689600000,
        hunger: 80,
        thirst: 82,
        energy: 86,
        mood: 88,
        growthStage: s.growthStage,
        coatVariant: s.coatVariant,
      },
      spawn: s.spawn,
    }));
  }, [currentArea]);

  // Periodic lightweight ecosystem sync: persist runtime hunger/thirst/energy, juvenile growth, and controlled breeding
  useEffect(() => {
    const timer = window.setInterval(() => {
      const state = useGameStore.getState();
      const companions = state.personalContent.petCompanions ?? [];
      if (companions.length === 0) return;

      const now = Date.now();
      const batch: Array<{
        id: string;
        hunger: number;
        thirst: number;
        energy: number;
        mood: number;
        growthStage?: PetGrowthStage;
      }> = [];

      for (const pet of companions) {
        const runtime = petRuntimeRegistry.get(pet.id);
        if (!runtime) continue;

        let nextStage: PetGrowthStage = pet.growthStage ?? 'adult';
        if (nextStage !== 'adult') {
          const ageMs = now - pet.createdAt;
          if (ageMs >= ADOLESCENT_TO_ADULT_MS) {
            nextStage = 'adult';
          } else if (ageMs >= JUVENILE_TO_ADOLESCENT_MS && nextStage === 'juvenile') {
            nextStage = 'adolescent';
          }
        }

        const avgMood = Math.round(
          (runtime.hunger * 0.35 + runtime.thirst * 0.35 + runtime.energy * 0.3),
        );
        batch.push({
          id: pet.id,
          hunger: runtime.hunger,
          thirst: runtime.thirst,
          energy: runtime.energy,
          mood: avgMood,
          growthStage: nextStage,
        });
      }

      if (batch.length > 0) {
        state.syncPetSimulationBatch(batch);
      }

      // Rare controlled reproduction when 2 healthy adults of the same species meet near each other
      if (
        companions.length < 6 &&
        now - lastBreedingAttemptRef.current >= BREEDING_COOLDOWN_MS
      ) {
        const activeAdults = companions.filter(
          (c) =>
            (c.growthStage ?? 'adult') === 'adult' &&
            (!c.homeAreaId || c.homeAreaId === 'all' || c.homeAreaId === state.currentArea) &&
            (c.hunger ?? 80) >= 65 &&
            (c.thirst ?? 80) >= 65,
        );
        for (let i = 0; i < activeAdults.length; i++) {
          for (let j = i + 1; j < activeAdults.length; j++) {
            const a = activeAdults[i];
            const b = activeAdults[j];
            if (a.type !== b.type) continue;
            const rtA = petRuntimeRegistry.get(a.id);
            const rtB = petRuntimeRegistry.get(b.id);
            if (!rtA || !rtB) continue;
            const d = Math.hypot(rtA.x - rtB.x, rtA.z - rtB.z);
            if (d <= 2.8) {
              lastBreedingAttemptRef.current = now;
              if (state.trySpawnOffspring(a.id, b.id, state.currentArea)) {
                return;
              }
            }
          }
        }
      }
    }, 6000);

    return () => window.clearInterval(timer);
  }, []);

  return (
    <group>
      {visibleCompanions.map((companion, index) => (
        <GardenPet3D
          key={companion.id}
          companion={companion}
          initialPosition={getPetInitialSpawn(companion.type, index, currentArea)}
        />
      ))}
      {wildResidents.map(({ seed, spawn }) => (
        <GardenPet3D
          key={seed.id}
          companion={seed}
          initialPosition={spawn}
          isWild
        />
      ))}
    </group>
  );
}
