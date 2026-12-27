/**
 * buildingMaterials.tsx — R3F-Materialkomponenten für Paket C.
 *
 * `BuildingMaterial` ersetzt die verstreuten
 * `<meshStandardMaterial color map normalMap roughness>`-Blöcke der
 * Gebäude: Es wählt Textur-Set, Wiederholung (aus realem Bauteilmaß),
 * Normalstärke, AO, Sheen/Clearcoat und Umgebungsreflexion aus der
 * Oberflächen-Spezifikation (`SURFACE_SPECS`) und deckelt helle
 * Albedos gegen Ausbrennen im Sonnenlicht. Ohne Sheen/Clearcoat wird
 * der günstigere Standard-Shader genutzt (Android), mit Stoff-/
 * Glasur-Eigenschaften der Physical-Shader.
 */
import { useMemo } from 'react';
import * as THREE from 'three';
import {
  capSunlitAlbedo,
  clampPhysicalFeaturesForTier,
  isLowEndTier,
  GLASS_SPECS,
  materialRoughnessFor,
  repeatForSize,
  resolveSurfaceTextures,
  SURFACE_SPECS,
  type AnySurfaceKind,
  type GlassVariant,
} from './buildingMaterials';

export interface BuildingMaterialProps {
  surface: AnySurfaceKind;
  color?: string;
  /**
   * Reale Maße der Hauptfläche in Metern [Breite, Höhe]; daraus wird
   * die Texturwiederholung im korrekten Maßstab berechnet.
   */
  size?: readonly [number, number];
  /** Explizite Wiederholung (überschreibt `size`). */
  repeat?: readonly [number, number];
  /** Geometrie trägt bereits Welt-UVs (siehe applyWorldUv). */
  worldUv?: boolean;
  /** Ziel-Roughness im Mittel (wird auf die Map normiert). */
  roughness?: number;
  metalness?: number;
  /** false = nur Normal-/Roughness-Struktur, Farbe pur (Instanzfarben). */
  useMap?: boolean;
  normalScale?: number;
  aoIntensity?: number;
  envMapIntensity?: number;
  sheen?: number;
  clearcoat?: number;
  emissive?: string;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
  side?: THREE.Side;
  /** Albedo-Deckel gegen Ausbrennen (Standard: an). */
  capAlbedo?: boolean;
}

export function BuildingMaterial({
  surface,
  color = '#e9e2d4',
  size,
  repeat,
  worldUv = false,
  roughness,
  metalness = 0,
  useMap = true,
  normalScale,
  aoIntensity,
  envMapIntensity,
  sheen,
  clearcoat,
  emissive,
  emissiveIntensity,
  transparent = false,
  opacity = 1,
  depthWrite = true,
  side,
  capAlbedo = true,
}: BuildingMaterialProps) {
  const spec = SURFACE_SPECS[surface];
  const [repeatX, repeatY] = worldUv
    ? [1, 1]
    : repeat
      ? [repeat[0], repeat[1]]
      : size
        ? repeatForSize(surface, size)
        : [1, 1];
  const tex = useMemo(
    () => resolveSurfaceTextures(surface, repeatX, repeatY),
    [surface, repeatX, repeatY],
  );
  const normalVec = useMemo(() => {
    const s = normalScale ?? spec.normalScale;
    return new THREE.Vector2(s, s);
  }, [normalScale, spec.normalScale]);
  const cappedColor = capAlbedo ? capSunlitAlbedo(color) : color;
  const effectiveRoughness = materialRoughnessFor(
    surface,
    roughness ?? spec.roughAvg,
  );
  // Low-Tier: Sheen/Clearcoat auf 0 → Standard-Shader statt
  // Physical (buildingMaterials.ts, clampPhysicalFeaturesForTier).
  const clamped = clampPhysicalFeaturesForTier(
    {
      sheen: sheen ?? spec.sheen,
      clearcoat: clearcoat ?? spec.clearcoat,
      iridescence: 0,
    },
    isLowEndTier(),
  );
  const effectiveSheen = clamped.sheen;
  const effectiveClearcoat = clamped.clearcoat;
  const common = {
    color: cappedColor,
    map: useMap ? tex.map : undefined,
    normalMap: tex.normalMap,
    normalScale: normalVec,
    roughnessMap: tex.roughnessMap,
    aoMap: tex.aoMap,
    aoMapIntensity: aoIntensity ?? spec.aoIntensity,
    roughness: effectiveRoughness,
    // Integration (Paket A): ORM-B-Kanal binden, sonst wirkt Metall
    // trotz Patina-Map überall gleich metallisch. Der Skalar bleibt
    // Obergrenze (lackiertes Metall 0,62 vs. Messing 0,85).
    metalnessMap: metalness > 0 ? tex.metalnessMap : undefined,
    metalness,
    envMapIntensity:
      envMapIntensity ?? (metalness > 0.3 ? Math.max(spec.envMapIntensity, 0.85) : spec.envMapIntensity),
    emissive,
    emissiveIntensity,
    transparent,
    opacity,
    depthWrite,
    side,
  };
  if (effectiveSheen > 0 || effectiveClearcoat > 0) {
    return (
      <meshPhysicalMaterial
        {...common}
        sheen={effectiveSheen}
        sheenRoughness={spec.sheenRoughness}
        sheenColor="#efe7d6"
        clearcoat={effectiveClearcoat}
        clearcoatRoughness={spec.clearcoatRoughness}
      />
    );
  }
  return <meshStandardMaterial {...common} />;
}

export interface GlassMaterialProps {
  variant?: GlassVariant;
  /** Warmes Innenlicht (Fenster abends). */
  emissive?: string;
  emissiveIntensity?: number;
  opacity?: number;
  /** Scheibenmaß für die Kondenswasser-Wiederholung (Gewächshaus). */
  size?: readonly [number, number];
  /** Explizite Kondenswasser-Wiederholung (überschreibt `size`). */
  repeat?: readonly [number, number];
  side?: THREE.Side;
}

/**
 * Glas ohne Transmission: Reflexion über Umgebung + Clearcoat,
 * Durchsicht über Opazität, Gewächshaus zusätzlich mit
 * Kondenswasser-Roughness/Normalen (Tropfen + Ablaufspuren).
 */
export function GlassMaterial({
  variant = 'window',
  emissive,
  emissiveIntensity = 0.3,
  opacity,
  size,
  repeat,
  side,
}: GlassMaterialProps) {
  const spec = GLASS_SPECS[variant];
  const condensation = useMemo(() => {
    if (!spec.condensation) return null;
    const [rx, ry] = repeat
      ? [repeat[0], repeat[1]]
      : size
        ? repeatForSize('condensation', size)
        : [2, 2];
    return resolveSurfaceTextures('condensation', rx, ry);
  }, [spec.condensation, size, repeat]);
  const condensationNormal = useMemo(
    () => new THREE.Vector2(0.45, 0.45),
    [],
  );
  return (
    <meshPhysicalMaterial
      color={spec.color}
      emissive={emissive}
      emissiveIntensity={emissive ? emissiveIntensity : 0}
      // Mit Kondenswasser-Map trägt die Map die absolute Roughness
      // (0,06 klar bis 0,55 beschlagen), der Faktor bleibt dann 1.
      roughness={condensation ? 1 : spec.roughness}
      metalness={0}
      clearcoat={spec.clearcoat}
      clearcoatRoughness={spec.clearcoatRoughness}
      envMapIntensity={spec.envMapIntensity}
      specularIntensity={spec.specularIntensity}
      ior={spec.ior}
      transparent
      opacity={opacity ?? spec.opacity}
      depthWrite={spec.depthWrite}
      side={side ?? (spec.side === 'double' ? THREE.DoubleSide : THREE.FrontSide)}
      roughnessMap={condensation?.roughnessMap}
      normalMap={condensation?.normalMap}
      normalScale={condensation ? condensationNormal : undefined}
    />
  );
}
