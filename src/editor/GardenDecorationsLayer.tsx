import { useMemo } from 'react';
import { characterMotionState } from '../character/characterState';
import { useGameStore } from '../state/useGameStore';
import { selectDecorationLightIds } from './decorationLightBudget';
import {
  InstancedContactShadows,
  type ContactShadowPlacement,
} from '../world/ContactShadow';
import { contactShadowRadiusForFootprint } from '../world/contactShadow';
import { getDecorationDefinition } from './decorationCatalog';
import { DecorationItem3D } from './DecorationItem3D';

export function GardenDecorationsLayer() {
  const currentArea = useGameStore((state) => state.currentArea);
  const decorations = useGameStore((state) => state.gardenSave.decorations);

  const areaDecorations = useMemo(
    () => decorations.filter((d) => d.areaId === currentArea),
    [decorations, currentArea],
  );

  // Bodenkontakt für bodenstehende Deko (nicht Wand/Decke/Ast):
  // ein instanzierter Blob je Stück, Radius aus der Standfläche.
  const contactShadows = useMemo<ContactShadowPlacement[]>(
    () =>
      areaDecorations
        .filter(
          (deco) =>
            deco.mountType === undefined ||
            deco.mountType === 'ground' ||
            deco.mountType === 'surface',
        )
        .map((deco) => ({
          x: deco.position[0],
          y: deco.position[1] + 0.02,
          z: deco.position[2],
          radius: contactShadowRadiusForFootprint(
            (getDecorationDefinition(deco.itemId)?.footprintRadius ?? 0.45) *
              deco.scale,
          ),
          rotationY: deco.rotationY,
        })),
    [areaDecorations],
  );

  // Lichtbudget (decorationLightBudget): Nur die nächsten
  // lichtragenden Stücke bekommen ein echtes PointLight, der Rest
  // leuchtet per Emissive/Halo. Auswahl stabil pro Area/Deko-Stand,
  // damit die Lichtanzahl beim Laufen nicht wechselt (Shader-Hitch).
  const lightIds = useMemo(
    () =>
      selectDecorationLightIds(areaDecorations, {
        x: characterMotionState.x,
        z: characterMotionState.z,
      }),
    [areaDecorations],
  );

  return (
    <group>
      <InstancedContactShadows placements={contactShadows} />
      {areaDecorations.map((deco) => (
        <DecorationItem3D
          key={deco.id}
          decoration={deco}
          realLight={lightIds.has(deco.id)}
        />
      ))}
    </group>
  );
}
