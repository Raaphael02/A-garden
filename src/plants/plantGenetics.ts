import * as THREE from 'three';
import { getGrowthStage } from '../growth/growthEngine';
import type {
  PlantGeneticTraits,
  PlantInstanceRecord,
} from '../storage/saveSchema';
import { HYBRID_SPECIES_LIST, getPlantSpecies } from './plantCatalog';

export interface CrossbreedOutcome {
  isNewHybridSpecies: boolean;
  speciesId: string;
  label: string;
  traits: PlantGeneticTraits;
  seedAmount: number;
}

const _colorA = new THREE.Color();
const _colorB = new THREE.Color();

export function blendHexColors(hexA: string, hexB: string, weightB = 0.5): string {
  _colorA.set(hexA);
  _colorB.set(hexB);
  _colorA.lerp(_colorB, THREE.MathUtils.clamp(weightB, 0, 1));
  return `#${_colorA.getHexString()}`;
}

export function findHybridSpeciesForParents(
  speciesIdA: string,
  speciesIdB: string,
) {
  return (
    HYBRID_SPECIES_LIST.find((spec) => {
      if (!spec.parentSpeciesIds) return false;
      const [p1, p2] = spec.parentSpeciesIds;
      return (
        (p1 === speciesIdA && p2 === speciesIdB) ||
        (p1 === speciesIdB && p2 === speciesIdA)
      );
    }) ?? null
  );
}

/**
 * Generates an inheritable crossbreeding outcome from two blooming plants.
 * Named parent combinations discover hybrid species; any other pair blends
 * petal colors, center tint, scale, and a soft bioluminescent shimmer trait.
 */
export function crossbreedPlants(
  plantA: PlantInstanceRecord,
  plantB: PlantInstanceRecord,
): CrossbreedOutcome | null {
  const specA = getPlantSpecies(plantA.speciesId);
  const specB = getPlantSpecies(plantB.speciesId);
  if (!specA || !specB) return null;

  const hybridSpec = findHybridSpeciesForParents(
    plantA.speciesId,
    plantB.speciesId,
  );
  const nextGen =
    Math.max(plantA.traits.generation ?? 1, plantB.traits.generation ?? 1) + 1;

  if (hybridSpec) {
    const inheritedScale = THREE.MathUtils.clamp(
      (hybridSpec.defaultTraits.scaleMultiplier +
        (plantA.traits.scaleMultiplier + plantB.traits.scaleMultiplier) * 0.5) *
        0.5 +
        (Math.random() - 0.5) * 0.04,
      0.9,
      1.28,
    );
    const inheritedGlow = THREE.MathUtils.clamp(
      Math.max(
        hybridSpec.defaultTraits.glowIntensity,
        (plantA.traits.glowIntensity + plantB.traits.glowIntensity) * 0.5 + 0.04,
      ),
      0,
      0.32,
    );

    return {
      isNewHybridSpecies: true,
      speciesId: hybridSpec.id,
      label: hybridSpec.name,
      seedAmount: 2,
      traits: {
        ...hybridSpec.defaultTraits,
        scaleMultiplier: Number(inheritedScale.toFixed(2)),
        glowIntensity: Number(inheritedGlow.toFixed(2)),
        generation: nextGen,
        parentSpeciesIds: [plantA.speciesId, plantB.speciesId],
      },
    };
  }

  // Inherited trait-variation seed when crossing same species or non-recipe pairs
  const chosenDominant = Math.random() < 0.5 ? plantA : plantB;
  const chosenSpec = getPlantSpecies(chosenDominant.speciesId) ?? specA;

  const palettePick =
    chosenSpec.petalVariants[
      Math.floor(Math.random() * chosenSpec.petalVariants.length)
    ] ?? chosenDominant.traits.petalColor;

  const blendedPetal = blendHexColors(
    blendHexColors(plantA.traits.petalColor, plantB.traits.petalColor, 0.45 + Math.random() * 0.2),
    palettePick,
    0.35,
  );

  const secA = plantA.traits.secondaryColor ?? specA.defaultTraits.secondaryColor ?? '#f6d46b';
  const secB = plantB.traits.secondaryColor ?? specB.defaultTraits.secondaryColor ?? '#f6d46b';
  const blendedSecondary = blendHexColors(secA, secB, 0.5);

  const avgScale =
    (plantA.traits.scaleMultiplier + plantB.traits.scaleMultiplier) * 0.5;
  const mutatedScale = THREE.MathUtils.clamp(
    avgScale + (Math.random() - 0.42) * 0.14,
    0.86,
    1.28,
  );

  const avgGlow =
    (plantA.traits.glowIntensity + plantB.traits.glowIntensity) * 0.5;
  const shimmerRoll = Math.random();
  const mutatedGlow = THREE.MathUtils.clamp(
    avgGlow + (shimmerRoll > 0.55 ? 0.08 : 0.02),
    0,
    0.32,
  );

  let variantLabel = 'Pastell-Zucht';
  if (mutatedGlow >= 0.14) {
    variantLabel = 'Lichtschimmer';
  } else if (mutatedScale >= 1.13) {
    variantLabel = 'Großblütig';
  } else if (plantA.speciesId !== plantB.speciesId) {
    variantLabel = 'Farbkreuzung';
  }

  return {
    isNewHybridSpecies: false,
    speciesId: chosenSpec.id,
    label: `${chosenSpec.name} · ${variantLabel}`,
    seedAmount: 2,
    traits: {
      petalColor: blendedPetal,
      secondaryColor: blendedSecondary,
      scaleMultiplier: Number(mutatedScale.toFixed(2)),
      glowIntensity: Number(mutatedGlow.toFixed(2)),
      variantLabel,
      generation: nextGen,
      parentSpeciesIds: [plantA.speciesId, plantB.speciesId],
    },
  };
}

export function findNearestBloomingNeighbor(
  plant: PlantInstanceRecord,
  allPlants: PlantInstanceRecord[],
  maxDistance = 2.8,
): PlantInstanceRecord | null {
  let closest: PlantInstanceRecord | null = null;
  let bestDistSq = maxDistance * maxDistance;

  for (const candidate of allPlants) {
    if (candidate.id === plant.id) continue;
    if (candidate.areaId !== plant.areaId) continue;
    if (getGrowthStage(candidate.growthProgress) !== 'bloom') continue;

    const dx = candidate.position[0] - plant.position[0];
    const dz = candidate.position[2] - plant.position[2];
    const distSq = dx * dx + dz * dz;
    if (distSq < bestDistSq) {
      // Prefer different species if within range for exciting discovery
      if (!closest || candidate.speciesId !== plant.speciesId) {
        bestDistSq = distSq;
        closest = candidate;
      }
    }
  }

  return closest;
}

export function formatTraitSummary(traits: PlantGeneticTraits): string {
  const parts: string[] = [];
  if (traits.generation && traits.generation > 1) {
    parts.push(`Gen. ${traits.generation}`);
  }
  parts.push(`Größe ${Math.round((traits.scaleMultiplier || 1) * 100)}%`);
  if (traits.glowIntensity >= 0.08) {
    parts.push(`Schimmer ${Math.round(traits.glowIntensity * 100)}%`);
  }
  return parts.join(' · ');
}
