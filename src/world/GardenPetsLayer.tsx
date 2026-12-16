import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../state/useGameStore';
import type {
  PetCompanionRecord,
  PetEggRecord,
  PetGrowthStage,
} from '../storage/personalContentSchema';
import { getAreaHeight } from './terrainMath';
import { GardenPet3D } from './GardenPet3D';
import { creatureSurfaceProps } from './creatureTextures';
import {
  BREEDING_MAX_DISTANCE,
  BREEDING_MIN_HUNGER,
  BREEDING_MIN_THIRST,
  MAX_PET_COMPANIONS,
  inheritCoatVariant,
  inheritPersonalityId,
  nextGrowthStage,
  offspringChance,
  wildGrowthStage,
} from './petBreeding';
import {
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
} from './atmosphereCatalog';
import { gameRandom } from '../core/random';
import type { AreaId } from '../storage/saveSchema';
import {
  WILD_AREA_RESIDENTS,
  getPetInitialSpawn,
  petRuntimeRegistry,
} from './petCatalog';


// Stabile Leer-Arrays für die Selektoren: `?? []` erzeugte bei
// fehlendem Feld (frischer/alter Spielstand) pro getSnapshot-Aufruf
// ein neues Array -> React-Endlosschleife ("getSnapshot should be
// cached", Maximum update depth, weißer Bildschirm bei Erststart).
const EMPTY_PET_COMPANIONS: PetCompanionRecord[] = [];
const EMPTY_PET_EGGS: PetEggRecord[] = [];

export function GardenPetsLayer() {
  const currentArea = useGameStore((s) => s.currentArea);
  const petCompanions = useGameStore(
    (s) => s.personalContent.petCompanions ?? EMPTY_PET_COMPANIONS,
  );
  const petEggs = useGameStore((s) => s.personalContent.petEggs ?? EMPTY_PET_EGGS);
  // Wildtiere werden nicht persistiert: Wachstum und Nachwuchs laufen
  // über die Sitzungszeit bzw. Runtime-State, ohne Spielstand-Bruch.
  const [sessionStart] = useState(() => Date.now());
  const [wildNow, setWildNow] = useState(() => Date.now());
  const [wildOffspring, setWildOffspring] = useState<
    Array<{ areaId: AreaId; seed: PetCompanionRecord; spawn: [number, number, number] }>
  >([]);
  const wildOffspringRef = useRef(wildOffspring);
  useEffect(() => {
    wildOffspringRef.current = wildOffspring;
  }, [wildOffspring]);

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
    const residents = seeds.map((s) => ({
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
        // Wilde Jungtiere wachsen mit der Sitzungszeit.
        growthStage: wildGrowthStage(s.growthStage, wildNow - sessionStart),
        coatVariant: s.coatVariant,
      } as PetCompanionRecord,
      spawn: s.spawn,
    }));
    for (const child of wildOffspring) {
      if (child.areaId !== currentArea) continue;
      residents.push({
        seed: {
          ...child.seed,
          growthStage: nextGrowthStage(
            child.seed.growthStage ?? 'juvenile',
            wildNow - child.seed.createdAt,
          ),
        },
        spawn: child.spawn,
      });
    }
    return residents;
  }, [currentArea, wildNow, sessionStart, wildOffspring]);

  // Wildtier-Nachwuchs: gleichartiges wildes Adult-Paar in der Nähe,
  // Wahrscheinlichkeit wie bei Begleitern, max. 1 Jungtier pro Gebiet
  // und Sitzung, nur Runtime (kein Spielstand-Eintrag).
  const maybeSpawnWildOffspring = (state: ReturnType<typeof useGameStore.getState>) => {
    const areaId = state.currentArea;
    if (wildOffspringRef.current.some((c) => c.areaId === areaId)) return;
    const seeds = (WILD_AREA_RESIDENTS[areaId] ?? []).filter(
      (seed) => seed.growthStage === 'adult',
    );
    const { resolvedTimeOfDay } = getEffectiveAtmosphereModes(
      state,
      getAtmosphereElapsedSec(),
    );
    const chance =
      offspringChance({
        month: new Date().getMonth(),
        timeOfDay: resolvedTimeOfDay,
      }) * 0.5;
    for (let i = 0; i < seeds.length; i++) {
      for (let j = i + 1; j < seeds.length; j++) {
        const a = seeds[i];
        const b = seeds[j];
        if (a.type !== b.type) continue;
        const rtA = petRuntimeRegistry.get(a.id);
        const rtB = petRuntimeRegistry.get(b.id);
        if (!rtA || !rtB) continue;
        if (Math.hypot(rtA.x - rtB.x, rtA.z - rtB.z) > BREEDING_MAX_DISTANCE) continue;
        if (gameRandom.next() >= chance) return;
        const now = Date.now();
        const parentA: PetCompanionRecord = {
          id: a.id, type: a.type, name: a.name, personality: a.personalityId,
          personalityId: a.personalityId, createdAt: now, coatVariant: a.coatVariant,
        };
        const parentB: PetCompanionRecord = {
          id: b.id, type: b.type, name: b.name, personality: b.personalityId,
          personalityId: b.personalityId, createdAt: now, coatVariant: b.coatVariant,
        };
        const child: PetCompanionRecord = {
          id: `wild-offspring-${areaId}-${now}`,
          type: a.type,
          name: a.type === 'duck' ? 'Wildes Küken' : 'Wildes Jungtier',
          personality: '',
          personalityId: inheritPersonalityId(parentA, parentB, gameRandom.next),
          homeAreaId: areaId,
          createdAt: now,
          hunger: 85,
          thirst: 85,
          energy: 95,
          mood: 96,
          growthStage: 'juvenile',
          parentIds: [a.id, b.id],
          coatVariant: inheritCoatVariant(parentA, parentB, gameRandom.next),
        };
        setWildOffspring((prev) => [
          ...prev,
          {
            areaId,
            seed: child,
            spawn: [(rtA.x + rtB.x) / 2, 0, (rtA.z + rtB.z) / 2] as [number, number, number],
          },
        ]);
        state.setActionFeedback(
          `Wildtier-Nachwuchs! Bei ${a.name} und ${b.name} trippelt nun ein Jungtier mit.`,
        );
        return;
      }
    }
  };

  // Periodic lightweight ecosystem sync: persist runtime hunger/thirst/energy, juvenile growth, and controlled breeding
  useEffect(() => {
    const timer = window.setInterval(() => {
      const state = useGameStore.getState();
      const companions = state.personalContent.petCompanions ?? [];
      // Enteneier schlüpfen, sobald die Brutzeit um ist (Cap wartet).
      state.hatchReadyEggs();
      setWildNow(Date.now());
      maybeSpawnWildOffspring(state);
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

        const nextStage: PetGrowthStage = nextGrowthStage(
          pet.growthStage ?? 'adult',
          now - pet.createdAt,
        );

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

      // Controlled reproduction when 2 healthy adults of the same species
      // meet. Thresholds/cooldown/kinship live in petBreeding; the store
      // re-checks eligibility, so a failed attempt consumes nothing.
      if (companions.length < MAX_PET_COMPANIONS) {
        const activeAdults = companions.filter(
          (c) =>
            (c.growthStage ?? 'adult') === 'adult' &&
            (!c.homeAreaId || c.homeAreaId === 'all' || c.homeAreaId === state.currentArea) &&
            (c.hunger ?? 80) >= BREEDING_MIN_HUNGER &&
            (c.thirst ?? 80) >= BREEDING_MIN_THIRST,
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
            if (d <= BREEDING_MAX_DISTANCE) {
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

  // Stabile Spawn-Positionen: Jungtiere erscheinen am Geburtsort bei den
  // Eltern/im Nest, alle anderen am generischen Startpunkt.
  const companionSpawns = useMemo(
    () =>
      visibleCompanions.map((companion, index) => ({
        companion,
        spawn:
          companion.spawnHint && companion.spawnHint.areaId === currentArea
            ? ([companion.spawnHint.x, 0, companion.spawnHint.z] as [
                number,
                number,
                number,
              ])
            : getPetInitialSpawn(companion.type, index, currentArea),
      })),
    [visibleCompanions, currentArea],
  );

  return (
    <group>
      {companionSpawns.map(({ companion, spawn }) => (
        <GardenPet3D
          key={companion.id}
          companion={companion}
          initialPosition={spawn}
        />
      ))}
      {petEggs
        .filter((egg) => egg.areaId === currentArea)
        .map((egg) => (
          <PetEgg3D key={egg.id} egg={egg} />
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


function createOvoidEggGeometry(seed: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.105),
    new THREE.Vector2(0.056, -0.095),
    new THREE.Vector2(0.088, -0.052),
    new THREE.Vector2(0.092, -0.005),
    new THREE.Vector2(0.078, 0.048),
    new THREE.Vector2(0.052, 0.092),
    new THREE.Vector2(0.022, 0.118),
    new THREE.Vector2(0.0, 0.126),
  ];
  const geo = new THREE.LatheGeometry(pts, 20);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const base = new THREE.Color('#f6efdc');
  const speckle = new THREE.Color('#c9b084');
  const shadow = new THREE.Color('#e2d5b7');
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = Math.sin(x * 46 + y * 31 + seed * 1.7) * Math.cos(z * 52 - y * 27);
    const n2 = Math.sin(x * 88 - z * 74 + seed * 3.1);
    const tY = THREE.MathUtils.clamp((y + 0.105) / 0.231, 0, 1);
    tmp.copy(base).lerp(shadow, (1 - tY) * 0.25);
    if (n1 > 0.42 || n2 > 0.72) {
      tmp.lerp(speckle, 0.65);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Entenei im Nest; wackelt kurz vor dem Schlüpfen. */
function PetEgg3D({ egg }: { egg: PetEggRecord }) {
  const groupRef = useRef<THREE.Group>(null);
  const y = getAreaHeight(egg.areaId, egg.x, egg.z);
  const eggSeed = useMemo(() => {
    let h = 1;
    for (let i = 0; i < egg.id.length; i++) {
      h = (h * 31 + egg.id.charCodeAt(i)) % 997;
    }
    return h;
  }, [egg.id]);
  const eggGeo = useMemo(() => createOvoidEggGeometry(eggSeed), [eggSeed]);
  useEffect(() => () => eggGeo.dispose(), [eggGeo]);

  useFrame((state) => {
    const group = groupRef.current;
    if (!group) return;
    const msLeft = egg.hatchAt - Date.now();
    const wobble = msLeft < 30_000 ? Math.sin(state.clock.elapsedTime * 7) * 0.09 : 0;
    group.rotation.z = wobble;
  });
  return (
    <group ref={groupRef} position={[egg.x, y + 0.095, egg.z]}>
      <mesh geometry={eggGeo} castShadow receiveShadow>
        <meshPhysicalMaterial
          {...creatureSurfaceProps('egg', 3, 3)}
          vertexColors
          roughness={0.85}
          clearcoat={0.28}
          clearcoatRoughness={0.35}
        />
      </mesh>
    </group>
  );
}
