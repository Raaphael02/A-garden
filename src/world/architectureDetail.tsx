/**
 * architectureDetail.tsx — wiederverwendbare, konstruktiv glaubwürdige
 * Bau-Details für Paket C (Gebäude/Bauwerke):
 *
 * - Instanzierte Wiederholelemente (Dachziegel, Firstziegel, Fundament-
 *   steine, Fachwerkbalken, Baluster, Bücher, Moospolster, Keilsteine),
 *   damit die Detaildichte auf Android nicht in Draw-Calls explodiert.
 * - Sprossenfenster mit Rahmen, Fensterbank, Glas (Reflexion über die
 *   Szene-Umgebung, leichte Transparenz, warmes Innenlicht).
 * - (Gartenhaustür: eigenes Blatt in GardenHouseScene, kein zweiter Pfad.)
 * - Geländer mit Pfosten, Handlauf und Balustern.
 * - Detailstufen: Mobilgeräte/Software-GL bekommen gröbere Raster
 *   (weniger Instanzen), Desktop das volle Raster. Keine Allokationen
 *   pro Frame — alle Transform-Listen entstehen einmalig in useMemo.
 *
 * Materialien kommen aus buildingMaterials (Paket C: Massivholz ohne
 * Plankenfugen, Gewebe mit Webstruktur, Glas-Spezifikation) und der
 * vorhandenen prozeduralen API (proceduralTextures.ts, nur gelesen).
 * Helle Flächen sind bewusst off-white mit Struktur statt reinem Weiß
 * und werden gegen Ausbrennen im Sonnenlicht gedeckelt.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { getGraphicsCapabilities } from '../core/graphics';
import {
  clampPhysicalFeaturesForTier,
  isLowEndTier,
  materialRoughnessFor,
  repeatForSize,
  resolveSurfaceTextures,
  SURFACE_SPECS,
  type AnySurfaceKind,
  type BuildingSurfaceKind,
} from './buildingMaterials';
import { BuildingMaterial, GlassMaterial } from './buildingMaterials.tsx';

export type ArchitectureDetailTier = 'reduced' | 'full';

export function resolveArchitectureDetailTier(capabilities: {
  isMobile: boolean;
  isSoftwareGl: boolean;
}): ArchitectureDetailTier {
  return capabilities.isMobile || capabilities.isSoftwareGl
    ? 'reduced'
    : 'full';
}

export function currentArchitectureDetailTier(): ArchitectureDetailTier {
  return resolveArchitectureDetailTier(getGraphicsCapabilities());
}

/** Deterministischer Hash in [0,1) — stabile Variation ohne Math.random. */
export function detailHash01(seed: number): number {
  let h = (seed * 2654435761) >>> 0;
  h ^= h >> 15;
  h = (h * 2246822519) >>> 0;
  h ^= h >> 13;
  return (h >>> 0) / 4294967296;
}

export interface BoxTransform {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale: [number, number, number];
  /** Instanzfarbe (multipliziert Materialfarbe/Textur). */
  color?: string;
}


interface InstancedBoxesProps {
  items: ReadonlyArray<BoxTransform>;
  surface: AnySurfaceKind;
  /**
   * Texturwiederholung je Instanz. Ohne Angabe 1×1 (Altverhalten);
   * für kleine Bauteile (Baluster, Bücher, Ziegel) sollte sie zum
   * Bauteilmaß passen, sonst wird eine ganze Kachel auf wenige
   * Zentimeter gestaucht.
   */
  repeat?: readonly [number, number];
  /** Material-Grundfarbe; Instanzfarben multiplizieren sie. */
  tint?: string;
  roughness?: number;
  metalness?: number;
  /** false = nur Normal-/Roughness-Map (Farbe kommt aus den Instanzen). */
  useMap?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/**
 * Erzeugt ein InstancedMesh mit bereits gesetzten Instanzmatrizen
 * und -farben. Synchron bei der Erzeugung — nicht erst in einem
 * Layout-Effekt nach dem Mount. Grund (Türblatt-/Kisten-Bug):
 * R3F baut bei args-Wechsel (z. B. zustandsabhängiger Tint) ein
 * neues InstancedMesh mit Identitätsmatrizen; hing das Setzen der
 * Matrizen an Effekt-Deps/Ref-Timing, standen alle Instanzen als
 * 1×1×1-Kiste am Ursprung und das eigentliche Bauteil fehlte.
 * Hier existiert nie ein Mesh ohne gesetzte Matrizen.
 */
export function createInstancedBoxMesh(
  items: ReadonlyArray<BoxTransform>,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  options: { castShadow?: boolean; receiveShadow?: boolean } = {},
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    euler.set(
      item.rotation?.[0] ?? 0,
      item.rotation?.[1] ?? 0,
      item.rotation?.[2] ?? 0,
    );
    quaternion.setFromEuler(euler);
    pos.set(item.position[0], item.position[1], item.position[2]);
    scl.set(item.scale[0], item.scale[1], item.scale[2]);
    matrix.compose(pos, quaternion, scl);
    mesh.setMatrixAt(i, matrix);
    col.set(item.color ?? '#e9e2d4');
    mesh.setColorAt(i, col);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? true;
  // Frustum-Culling bleibt an: Die Bounding Sphere umfasst alle
  // Instanzen, außerhalb des Blickfelds kostet das Mesh dann
  // keinen Draw Call mehr (vorher frustumCulled=false).
  return mesh;
}

/**
 * Ein Draw-Call für beliebig viele gleichartige Bauteile (Ziegel, Balken,
 * Steine, Baluster …). Geometrie ist die Einheitsbox, Maße stecken in der
 * Instanz-Skalierung.
 */
export function InstancedBoxes({
  items,
  surface,
  repeat,
  tint = '#e9e2d4',
  roughness,
  metalness = 0,
  useMap = true,
  castShadow = true,
  receiveShadow = true,
}: InstancedBoxesProps) {
  const repeatX = repeat?.[0] ?? 1;
  const repeatY = repeat?.[1] ?? 1;
  const tex = useMemo(
    () => resolveSurfaceTextures(surface, repeatX, repeatY),
    [surface, repeatX, repeatY],
  );

  const mesh = useMemo(() => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const spec = SURFACE_SPECS[surface];
    const params = {
      color: tint,
      map: useMap ? tex.map : null,
      normalMap: tex.normalMap,
      normalScale: new THREE.Vector2(spec.normalScale, spec.normalScale),
      roughnessMap: tex.roughnessMap,
      aoMap: tex.aoMap,
      aoMapIntensity: spec.aoIntensity,
      roughness: materialRoughnessFor(surface, roughness ?? spec.roughAvg),
      // ORM-B-Kanal (Paket A) wie in BuildingMaterial.
      metalnessMap: metalness > 0 ? tex.metalnessMap : null,
      metalness,
      envMapIntensity:
        metalness > 0.3 ? Math.max(spec.envMapIntensity, 0.85) : spec.envMapIntensity,
    };
    // Stoff-/Glasur-Oberflächen brauchen Sheen/Clearcoat (Physical),
    // alles andere bleibt beim günstigeren Standard-Shader.
    // Low-Tier klemmt beides auf 0 (Physical→Standard).
    const physicalFeatures = clampPhysicalFeaturesForTier(
      { sheen: spec.sheen, clearcoat: spec.clearcoat, iridescence: 0 },
      isLowEndTier(),
    );
    const material =
      physicalFeatures.sheen > 0 || physicalFeatures.clearcoat > 0
        ? new THREE.MeshPhysicalMaterial({
            ...params,
            sheen: physicalFeatures.sheen,
            sheenRoughness: spec.sheenRoughness,
            sheenColor: new THREE.Color('#efe7d6'),
            clearcoat: physicalFeatures.clearcoat,
            clearcoatRoughness: spec.clearcoatRoughness,
          })
        : new THREE.MeshStandardMaterial(params);
    return createInstancedBoxMesh(items, geometry, material, {
      castShadow,
      receiveShadow,
    });
  }, [items, tex, surface, tint, roughness, metalness, useMap, castShadow, receiveShadow]);

  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    },
    [mesh],
  );

  if (items.length === 0) return null;
  return <primitive object={mesh} dispose={null} />;
}

/* ------------------------------------------------------------------ */
/* Reine Layout-Builder (testbar, keine Allokationen pro Frame)        */
/* ------------------------------------------------------------------ */

const ROOF_TILE_PALETTE = [
  '#8a5a44',
  '#7d5140',
  '#96644a',
  '#83543e',
  '#75503f',
  '#8f5f45',
] as const;

export interface RoofTileLayout {
  tiles: BoxTransform[];
  ridge: BoxTransform[];
}

/**
 * Ziegelreihen auf beiden Dachflächen. Koordinaten wie im Roof-Group des
 * Gartenhauses: Ursprung an der Wandoberkante, First bei x=0, Traufe bei
 * ±eaveTopX/eaveTopY, Dachlänge entlang Z. Reihen überlappen sich wie
 * echte Biberschwanz-/Flachziegel (Reihenabstand < Ziegellänge), die
 * Fugen sind reihenweise versetzt, nahe der Traufe sitzen vereinzelt
 * moosige Ziegel (Alterung, wo Regenwasser am längsten steht).
 */
export function buildRoofTileLayout(options: {
  eaveTopX: number;
  eaveTopY: number;
  peakTopY: number;
  roofLengthZ: number;
  tier: ArchitectureDetailTier;
}): RoofTileLayout {
  const { eaveTopX, eaveTopY, peakTopY, roofLengthZ, tier } = options;
  const slopeDx = eaveTopX;
  const slopeDy = peakTopY - eaveTopY;
  const slopeLen = Math.hypot(slopeDx, slopeDy);
  const pitch = Math.atan2(slopeDy, slopeDx);
  const rowStep = tier === 'full' ? 0.235 : 0.31;
  const colStep = tier === 'full' ? 0.27 : 0.36;
  const tileLen = rowStep * 1.55;
  const tileWidth = colStep * 0.94;
  const rows = Math.max(2, Math.floor(slopeLen / rowStep));
  const cols = Math.max(2, Math.floor(roofLengthZ / colStep));
  const tiles: BoxTransform[] = [];

  for (const side of [-1, 1] as const) {
    // Flächennormale der Dachfläche (zeigt nach außen/oben).
    const nx = side * Math.sin(pitch);
    const ny = Math.cos(pitch);
    for (let row = 0; row < rows; row++) {
      // t=0 an der Traufe, t=1 am First.
      const t = (row + 0.5) / rows;
      const cx = side * eaveTopX * (1 - t);
      const cy = eaveTopY + slopeDy * t;
      const lift = 0.028 + (rows - row) * 0.0012;
      const stagger = row % 2 === 0 ? 0 : colStep * 0.5;
      for (let col = 0; col < cols; col++) {
        const z =
          -roofLengthZ / 2 + colStep * (col + 0.5) + stagger - colStep * 0.25;
        if (z > roofLengthZ / 2 - 0.04) continue;
        const h = detailHash01(side * 7919 + row * 131 + col * 17 + 101);
        const mossy = row <= 1 && h > 0.82;
        tiles.push({
          position: [cx + nx * lift, cy + ny * lift, z],
          rotation: [0, 0, -side * pitch],
          scale: [tileLen, 0.032, tileWidth],
          color: mossy
            ? '#6d7a52'
            : ROOF_TILE_PALETTE[
                Math.floor(h * ROOF_TILE_PALETTE.length) %
                  ROOF_TILE_PALETTE.length
              ],
        });
      }
    }
  }

  const ridge: BoxTransform[] = [];
  const ridgeStep = tier === 'full' ? 0.3 : 0.4;
  const ridgeCount = Math.max(2, Math.floor(roofLengthZ / ridgeStep));
  for (let i = 0; i < ridgeCount; i++) {
    const z = -roofLengthZ / 2 + ridgeStep * (i + 0.5);
    const h = detailHash01(4242 + i * 37);
    ridge.push({
      position: [0, peakTopY + 0.045, z],
      rotation: [Math.PI / 2, 0, 0],
      scale: [0.21, ridgeStep * 0.96, 0.21],
      color:
        ROOF_TILE_PALETTE[
          Math.floor(h * ROOF_TILE_PALETTE.length) % ROOF_TILE_PALETTE.length
        ],
    });
  }
  return { tiles, ridge };
}

/** Halbrunde Firstziegel als instanzierte Zylinder (ein Draw-Call). */
export function InstancedRidgeTiles({ items }: { items: BoxTransform[] }) {
  // Gebrannter Ton (Terrakotta-Struktur), Farbe je Instanz; die
  // Wiederholung passt zum Firstziegelmaß (~21 cm Ø, ~30 cm lang).
  const tex = useMemo(() => resolveSurfaceTextures('terracotta', 1.25, 0.5), []);
  const mesh = useMemo(() => {
    const geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, false);
    const spec = SURFACE_SPECS.terracotta;
    const material = new THREE.MeshStandardMaterial({
      color: '#e9e2d4',
      normalMap: tex.normalMap,
      normalScale: new THREE.Vector2(spec.normalScale, spec.normalScale),
      roughnessMap: tex.roughnessMap,
      aoMap: tex.aoMap,
      aoMapIntensity: spec.aoIntensity,
      roughness: materialRoughnessFor('terracotta', 0.84),
      envMapIntensity: spec.envMapIntensity,
    });
    // Gleiche synchrone Matrizen-Erzeugung wie InstancedBoxes
    // (kein Identitäts-Kisten-Zustand bei Neuerzeugung).
    return createInstancedBoxMesh(items, geometry, material);
  }, [items, tex]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    },
    [mesh],
  );
  if (items.length === 0) return null;
  return <primitive object={mesh} dispose={null} />;
}

const FOUNDATION_STONE_PALETTE = [
  '#8d897e',
  '#7f7c72',
  '#98938a',
  '#85817a',
  '#76736b',
] as const;

/**
 * Zwei sichtbare Steinlagen um den Haussockel (Bruchsteinmauerwerk mit
 * versetzten Fugen), die den Übergang Wand→Fundament→Gelände schließen.
 * `skipSouthRange` lässt die Veranda-Seite aus.
 */
export function buildFoundationStoneLayout(options: {
  halfW: number;
  halfD: number;
  baseY: number;
  tier: ArchitectureDetailTier;
}): BoxTransform[] {
  const { halfW, halfD, baseY, tier } = options;
  const stones: BoxTransform[] = [];
  const courseH = 0.17;
  const step = tier === 'full' ? 0.42 : 0.56;
  const sides: Array<{
    axis: 'x' | 'z';
    fixed: number;
    length: number;
    outward: 1 | -1;
  }> = [
    { axis: 'x', fixed: -halfD - 0.035, length: halfW * 2 + 0.1, outward: -1 },
    { axis: 'x', fixed: halfD + 0.035, length: halfW * 2 + 0.1, outward: 1 },
    { axis: 'z', fixed: -halfW - 0.035, length: halfD * 2 + 0.1, outward: -1 },
    { axis: 'z', fixed: halfW + 0.035, length: halfD * 2 + 0.1, outward: 1 },
  ];
  let seed = 17;
  for (const side of sides) {
    for (let course = 0; course < 2; course++) {
      const y = baseY + courseH * (course + 0.5);
      const stagger = course % 2 === 0 ? 0 : step * 0.5;
      const count = Math.floor(side.length / step);
      for (let i = 0; i < count; i++) {
        const along = -side.length / 2 + step * (i + 0.5) + stagger;
        if (along > side.length / 2 - 0.08) continue;
        seed += 13;
        const h = detailHash01(seed);
        const w = step * (0.86 + h * 0.1);
        const protrude = 0.02 + h * 0.025;
        const fixed = side.fixed + side.outward * protrude * 0.4;
        stones.push({
          position:
            side.axis === 'x' ? [along, y, fixed] : [fixed, y, along],
          rotation: [0, (h - 0.5) * 0.03, 0],
          scale:
            side.axis === 'x'
              ? [w, courseH * 0.92, 0.09 + protrude]
              : [0.09 + protrude, courseH * 0.92, w],
          color:
            FOUNDATION_STONE_PALETTE[
              Math.floor(h * FOUNDATION_STONE_PALETTE.length) %
                FOUNDATION_STONE_PALETTE.length
            ],
        });
      }
    }
  }
  return stones;
}

/** Moospolster am Sockel (Nord-/Schattenseiten dichter als Südseite). */
export function buildMossSkirtLayout(options: {
  halfW: number;
  halfD: number;
  baseY: number;
  tier: ArchitectureDetailTier;
}): BoxTransform[] {
  const { halfW, halfD, baseY, tier } = options;
  const patches: BoxTransform[] = [];
  const step = tier === 'full' ? 0.34 : 0.5;
  let seed = 991;
  const runs: Array<{
    axis: 'x' | 'z';
    fixed: number;
    length: number;
    density: number;
  }> = [
    { axis: 'x', fixed: -halfD - 0.09, length: halfW * 2, density: 0.95 },
    { axis: 'x', fixed: halfD + 0.09, length: halfW * 2, density: 0.35 },
    { axis: 'z', fixed: -halfW - 0.09, length: halfD * 2, density: 0.7 },
    { axis: 'z', fixed: halfW + 0.09, length: halfD * 2, density: 0.55 },
  ];
  for (const run of runs) {
    const count = Math.floor(run.length / step);
    for (let i = 0; i < count; i++) {
      seed += 29;
      const h = detailHash01(seed);
      if (h > run.density) continue;
      const along = -run.length / 2 + step * (i + 0.5) + (h - 0.5) * 0.12;
      const w = 0.2 + h * 0.22;
      patches.push({
        position:
          run.axis === 'x'
            ? [along, baseY + 0.015, run.fixed]
            : [run.fixed, baseY + 0.015, along],
        rotation: [0, h * Math.PI, 0],
        scale: [w, 0.035 + h * 0.03, w * 0.62],
        color: h > 0.6 ? '#5d7d4a' : '#4c6b3e',
      });
    }
  }
  return patches;
}

/** Baluster-Positionen für ein Geländer der Länge `length` (entlang Z). */
export function buildBalusterLayout(options: {
  length: number;
  height: number;
  tier: ArchitectureDetailTier;
}): BoxTransform[] {
  const { length, height, tier } = options;
  const spacing = tier === 'full' ? 0.13 : 0.18;
  const count = Math.max(1, Math.floor(length / spacing));
  const items: BoxTransform[] = [];
  for (let i = 0; i < count; i++) {
    const z = -length / 2 + (length / count) * (i + 0.5);
    items.push({
      position: [0, height / 2, z],
      scale: [0.032, height, 0.032],
      color: '#e9e2d4',
    });
  }
  return items;
}

const BOOK_PALETTE = [
  '#8b5d4e',
  '#5c7a62',
  '#c2a15c',
  '#6a7c96',
  '#a86f6f',
  '#7e6d56',
  '#54626e',
  '#97785a',
] as const;

/** Bücherreihe mit variierenden Höhen/Breiten, ein Buch lehnt an. */
export function buildBookRowLayout(options: {
  width: number;
  seed: number;
  tier: ArchitectureDetailTier;
}): BoxTransform[] {
  const { width, seed, tier } = options;
  const items: BoxTransform[] = [];
  let x = -width / 2;
  let i = 0;
  while (x < width / 2 - 0.035) {
    const h = detailHash01(seed + i * 41);
    const bw = 0.032 + h * 0.03;
    if (x + bw > width / 2) break;
    const bh = 0.17 + detailHash01(seed + i * 41 + 7) * 0.07;
    const lean = tier === 'full' && i === 6 ? -0.13 : 0;
    items.push({
      position: [x + bw / 2, bh / 2, 0],
      rotation: [0, 0, lean],
      scale: [bw * 0.92, bh, 0.15],
      color: BOOK_PALETTE[Math.floor(h * BOOK_PALETTE.length) % BOOK_PALETTE.length],
    });
    x += bw + 0.004;
    i++;
  }
  return items;
}

/* ------------------------------------------------------------------ */
/* Fenster, Tür, Geländer, Beschläge                                   */
/* ------------------------------------------------------------------ */

export function GlassPane({
  width,
  height,
  emissive,
  opacity = 0.42,
}: {
  width: number;
  height: number;
  emissive: string;
  opacity?: number;
}) {
  return (
    // renderOrder nach opaken Teilen (Vorhang/Rahmen): Glas ist
    // transparent ohne depthWrite und darf nie durch sie scheinen.
    <mesh renderOrder={3}>
      <boxGeometry args={[width, height, 0.012]} />
      <GlassMaterial
        variant="window"
        emissive={emissive}
        emissiveIntensity={0.3}
        opacity={opacity}
        size={[width, height]}
      />
    </mesh>
  );
}

interface CasementSashProps {
  width: number;
  height: number;
  frameColor: string;
  glassEmissive: string;
  /** 'z' = Flügel in XY-Ebene (Südwand), 'x' = in ZY-Ebene (Ost/West). */
  axis?: 'z' | 'x';
  handleSide?: -1 | 1;
  /** Rahmenmaterial: Holz (Standard) oder lackiertes Metall (Gewächshaus). */
  frameSurface?: 'timber' | 'metal';
}

/**
 * Fensterflügel mit Rahmen (Stile/Riegel), Sprossen und Glas.
 * Zentriert um den Ursprung; der Aufrufer setzt ihn in sein Scharnier.
 */
export function CasementSash({
  width,
  height,
  frameColor,
  glassEmissive,
  axis = 'z',
  handleSide = 1,
  frameSurface = 'timber',
}: CasementSashProps) {
  const stile = 0.045;
  const depth = 0.05;
  const muntinV = width > 0.62 ? [-width / 6, width / 6] : [0];
  const muntinH = height > 0.62 ? [-height / 6, height / 6] : [0];
  // Massivholz ohne Plankenfugen; Maserung läuft längs der Leiste
  // (Stile/Sprossen senkrecht, Riegel waagerecht), Maßstab real.
  const metalFrame = frameSurface === 'metal';
  const stileMat = (
    <BuildingMaterial surface={metalFrame ? 'metal' : 'timber-vertical'} color={frameColor} size={[stile, height]} roughness={metalFrame ? 0.44 : 0.72} metalness={metalFrame ? 0.62 : 0} />
  );
  const railMat = (
    <BuildingMaterial surface={metalFrame ? 'metal' : 'timber'} color={frameColor} size={[width, stile]} roughness={metalFrame ? 0.44 : 0.72} metalness={metalFrame ? 0.62 : 0} />
  );
  const muntinVMat = (
    <BuildingMaterial surface={metalFrame ? 'metal' : 'timber-vertical'} color={frameColor} size={[0.024, height]} roughness={metalFrame ? 0.44 : 0.72} metalness={metalFrame ? 0.62 : 0} />
  );
  const muntinHMat = (
    <BuildingMaterial surface={metalFrame ? 'metal' : 'timber'} color={frameColor} size={[width, 0.024]} roughness={metalFrame ? 0.44 : 0.72} metalness={metalFrame ? 0.62 : 0} />
  );
  return (
    <group rotation={axis === 'x' ? [0, Math.PI / 2, 0] : [0, 0, 0]}>
      {/* Glas hinter den Sprossen */}
      <GlassPane
        width={width - stile * 0.6}
        height={height - stile * 0.6}
        emissive={glassEmissive}
      />
      {/* Stile + Riegel */}
      {[-1, 1].map((s) => (
        <mesh
          key={`stile-${s}`}
          position={[s * (width / 2 - stile / 2), 0, 0]}
          castShadow
        >
          <boxGeometry args={[stile, height, depth]} />
          {stileMat}
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh
          key={`rail-${s}`}
          position={[0, s * (height / 2 - stile / 2), 0]}
          castShadow
        >
          <boxGeometry args={[width - stile * 2, stile, depth]} />
          {railMat}
        </mesh>
      ))}
      {/* Sprossen */}
      {muntinV.map((mx, i) => (
        <mesh key={`mv-${i}`} position={[mx, 0, 0.004]}>
          <boxGeometry args={[0.024, height - stile * 2, 0.032]} />
          {muntinVMat}
        </mesh>
      ))}
      {muntinH.map((my, i) => (
        <mesh key={`mh-${i}`} position={[0, my, 0.004]}>
          <boxGeometry args={[width - stile * 2, 0.024, 0.032]} />
          {muntinHMat}
        </mesh>
      ))}
      {/* Fenstergriff (Olive) mit Rosette */}
      <group position={[handleSide * (width / 2 - stile - 0.012), -0.02, depth / 2]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 0.014, 10]} />
          <BuildingMaterial surface="metal" color="#8a6f3f" size={[0.04, 0.04]} roughness={0.34} metalness={0.85} />
        </mesh>
        <mesh position={[0, -0.045, 0.026]} rotation={[0.5, 0, 0]} castShadow>
          <cylinderGeometry args={[0.009, 0.011, 0.1, 8]} />
          <BuildingMaterial surface="metal" color="#a8843f" size={[0.03, 0.1]} roughness={0.3} metalness={0.88} />
        </mesh>
      </group>
    </group>
  );
}

interface WindowSurroundProps {
  width: number;
  height: number;
  color: string;
  axis?: 'z' | 'x';
}

/**
 * Fenster-Einfassung: Sturzbalken, seitliche Architrave und eine
 * abgesetzte Fensterbank mit Tropfkante und zwei Konsolen darunter —
 * so sitzt das Fenster konstruktiv in der Wand statt auf ihr zu kleben.
 */
export function WindowSurround({
  width,
  height,
  color,
  axis = 'z',
}: WindowSurroundProps) {
  const beamMat = (
    <BuildingMaterial surface="timber" color={color} size={[width + 0.16, 0.09]} roughness={0.78} />
  );
  const postMat = (
    <BuildingMaterial surface="timber-vertical" color={color} size={[0.07, height]} roughness={0.78} />
  );
  return (
    <group rotation={axis === 'x' ? [0, Math.PI / 2, 0] : [0, 0, 0]}>
      {/* Sturz */}
      <mesh position={[0, height / 2 + 0.045, 0.015]} castShadow>
        <boxGeometry args={[width + 0.16, 0.09, 0.2]} />
        {beamMat}
      </mesh>
      {/* Architrave */}
      {[-1, 1].map((s) => (
        <mesh
          key={`arch-${s}`}
          position={[s * (width / 2 + 0.035), 0, 0.01]}
          castShadow
        >
          <boxGeometry args={[0.07, height + 0.02, 0.17]} />
          {postMat}
        </mesh>
      ))}
      {/* Fensterbank mit leichtem Gefälle + Tropfkante */}
      <mesh
        position={[0, -height / 2 - 0.03, 0.045]}
        rotation={[0.1, 0, 0]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[width + 0.18, 0.05, 0.26]} />
        {beamMat}
      </mesh>
      <mesh position={[0, -height / 2 - 0.062, 0.15]} castShadow>
        <boxGeometry args={[width + 0.18, 0.022, 0.03]} />
        {beamMat}
      </mesh>
      {/* Konsolen unter der Bank */}
      {[-1, 1].map((s) => (
        <mesh
          key={`corbel-${s}`}
          position={[s * (width / 2 - 0.09), -height / 2 - 0.11, 0.055]}
          rotation={[0.6, 0, 0]}
          castShadow
        >
          <boxGeometry args={[0.055, 0.16, 0.055]} />
          {beamMat}
        </mesh>
      ))}
    </group>
  );
}

/** Geschlossener, an die Wand geklappter Fensterladen mit Lamellen. */
export function ShutterPanel({
  width,
  height,
  color,
  axis = 'z',
}: {
  width: number;
  height: number;
  color: string;
  axis?: 'z' | 'x';
}) {
  const slats = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    const count = Math.max(4, Math.floor(height / 0.085));
    for (let i = 0; i < count; i++) {
      const y = -height / 2 + 0.07 + (height - 0.14) * (i / (count - 1));
      items.push({
        position: [0, y, 0],
        rotation: [0.55, 0, 0],
        scale: [width - 0.07, 0.055, 0.014],
        color: '#e9e2d4',
      });
    }
    return items;
  }, [width, height]);
  const stileMat = (
    <BuildingMaterial surface="timber-vertical" color={color} size={[0.05, height]} roughness={0.8} />
  );
  const railMat = (
    <BuildingMaterial surface="timber" color={color} size={[width, 0.07]} roughness={0.8} />
  );
  return (
    <group rotation={axis === 'x' ? [0, Math.PI / 2, 0] : [0, 0, 0]}>
      {[-1, 1].map((s) => (
        <mesh key={`st-${s}`} position={[s * (width / 2 - 0.025), 0, 0]} castShadow>
          <boxGeometry args={[0.05, height, 0.04]} />
          {stileMat}
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={`rl-${s}`} position={[0, s * (height / 2 - 0.035), 0]} castShadow>
          <boxGeometry args={[width, 0.07, 0.04]} />
          {railMat}
        </mesh>
      ))}
      <InstancedBoxes items={slats} surface="timber" repeat={[0.5, 0.125]} tint={color} roughness={0.82} />
      {/* Ladenhaken */}
      <mesh position={[0, -height / 2 + 0.05, 0.035]}>
        <torusGeometry args={[0.028, 0.007, 6, 12]} />
        <BuildingMaterial surface="metal" color="#3a3d40" size={[0.06, 0.06]} roughness={0.44} metalness={0.8} />
      </mesh>
    </group>
  );
}

/** Schmiedeeisernes Bandbeschlag mit Schraubenköpfen. */
export function StrapHinge({
  length,
  position,
  rotationY = 0,
}: {
  length: number;
  position: [number, number, number];
  rotationY?: number;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[length / 2, 0, 0]} castShadow>
        <boxGeometry args={[length, 0.045, 0.014]} />
        <BuildingMaterial surface="metal" color="#33363a" size={[length, 0.045]} roughness={0.46} metalness={0.82} />
      </mesh>
      <mesh position={[0, 0, 0]} castShadow>
        <cylinderGeometry args={[0.026, 0.026, 0.11, 10]} />
        <BuildingMaterial surface="metal" color="#2c2f33" size={[0.08, 0.11]} roughness={0.42} metalness={0.85} />
      </mesh>
      {[0.25, 0.55, 0.85].map((t, i) => (
        <mesh
          key={i}
          position={[length * t, 0, 0.012]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <cylinderGeometry args={[0.011, 0.011, 0.012, 8]} />
          <BuildingMaterial surface="metal" color="#4a4e53" size={[0.03, 0.03]} roughness={0.37} metalness={0.88} />
        </mesh>
      ))}
    </group>
  );
}

/** Ringgriff mit Rosette (Tür/Tor/Truhe). */
export function RingHandle({
  position,
  radius = 0.055,
}: {
  position: [number, number, number];
  radius?: number;
}) {
  return (
    <group position={position}>
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[radius * 0.55, radius * 0.62, 0.018, 12]} />
        <BuildingMaterial surface="metal" color="#6e5a33" size={[radius * 2, radius * 2]} roughness={0.36} metalness={0.86} />
      </mesh>
      <mesh position={[0, -radius * 0.85, 0.022]} rotation={[0.18, 0, 0]} castShadow>
        <torusGeometry args={[radius, radius * 0.16, 8, 20]} />
        <BuildingMaterial surface="metal" color="#7d683a" size={[radius * 4, radius * 2]} roughness={0.32} metalness={0.88} />
      </mesh>
    </group>
  );
}

interface RailingProps {
  /** Länge entlang Z, zentriert um den Ursprung, Fuß bei y=0. */
  length: number;
  height: number;
  color: string;
  tier: ArchitectureDetailTier;
}

/** Holzgeländer: Endpfosten mit Kugelkappen, Handlauf, Baluster, Fußleiste. */
export function Railing({ length, height, color, tier }: RailingProps) {
  const balusters = useMemo(
    () => buildBalusterLayout({ length: length - 0.16, height: height - 0.14, tier }),
    [length, height, tier],
  );
  const postMat = (
    <BuildingMaterial surface="timber-vertical" color={color} size={[0.09, height]} roughness={0.78} />
  );
  const railMat = (
    <BuildingMaterial surface="timber" color={color} size={[length, 0.09]} roughness={0.74} />
  );
  return (
    <group>
      {[-1, 1].map((s) => (
        <group key={s} position={[0, 0, s * (length / 2 - 0.045)]}>
          <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.09, height, 0.09]} />
            {postMat}
          </mesh>
          <mesh position={[0, height + 0.035, 0]} castShadow>
            <sphereGeometry args={[0.058, 12, 9]} />
            {postMat}
          </mesh>
          <mesh position={[0, 0.035, 0]} castShadow>
            <boxGeometry args={[0.13, 0.07, 0.13]} />
            {postMat}
          </mesh>
        </group>
      ))}
      {/* Handlauf (gerundet, abgegriffen glatter) + Fußleiste */}
      <mesh position={[0, height - 0.035, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.042, 0.042, length, 12]} />
        {railMat}
      </mesh>
      <mesh position={[0, 0.075, 0]} castShadow>
        <boxGeometry args={[0.055, 0.05, length - 0.08]} />
        {railMat}
      </mesh>
      <group position={[0, 0.1, 0]}>
        <InstancedBoxes items={balusters} surface="timber-vertical" repeat={[0.125, 0.5]} tint={color} roughness={0.8} />
      </group>
    </group>
  );
}

/** Knie-/Kopfband: diagonale Strebe zwischen Pfosten und Balken. */
export function KneeBrace({
  position,
  rotationZ,
  length = 0.42,
  color,
}: {
  position: [number, number, number];
  rotationZ: number;
  length?: number;
  color: string;
}) {
  return (
    <mesh position={position} rotation={[0, 0, rotationZ]} castShadow>
      <boxGeometry args={[length, 0.07, 0.07]} />
      <BuildingMaterial surface="timber" color={color} size={[length, 0.07]} roughness={0.8} />
    </mesh>
  );
}

/** Holznagel/Kopfbolzen an einer Balkenverbindung. */
export function TimberPeg({
  position,
  axis = 'z',
}: {
  position: [number, number, number];
  axis?: 'x' | 'z';
}) {
  return (
    <mesh
      position={position}
      rotation={axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, Math.PI / 2]}
    >
      <cylinderGeometry args={[0.016, 0.016, 0.03, 8]} />
      <BuildingMaterial surface="timber-vertical" color="#3f2b1a" size={[0.03, 0.03]} roughness={0.85} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* Steinbogen, Säule, Möbel-Details                                    */
/* ------------------------------------------------------------------ */

/**
 * Keilsteinbogen (Voussoirs) als Instanzen: Halbkreis in XY-Ebene,
 * Ursprung im Bogenmittelpunkt, Tiefe entlang Z. Schlussstein betont.
 */
export function VoussoirArch({
  radius,
  depth,
  color,
  tier,
}: {
  radius: number;
  depth: number;
  color: string;
  tier: ArchitectureDetailTier;
}) {
  const items = useMemo<BoxTransform[]>(() => {
    const count = tier === 'full' ? 11 : 7;
    const list: BoxTransform[] = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const angle = Math.PI * (1 - t);
      const isKey = i === Math.floor(count / 2);
      const h = detailHash01(600 + i * 23);
      list.push({
        position: [Math.cos(angle) * radius, Math.sin(angle) * radius, 0],
        rotation: [0, 0, angle - Math.PI / 2],
        scale: [
          (Math.PI * radius) / count * 0.92,
          isKey ? 0.17 : 0.13,
          depth,
        ],
        color: isKey ? '#a49d90' : h > 0.5 ? '#e6e0d2' : '#cfc8b8',
      });
    }
    return list;
  }, [radius, depth, tier]);
  return (
    <InstancedBoxes items={items} surface="limestone" repeat={[0.25, 0.25]} tint={color} roughness={0.9} />
  );
}

/** Kanneluren-Andeutung: schmale Schattenrillen um einen Säulenschaft. */
export function ColumnFluting({
  radius,
  height,
  tier,
}: {
  radius: number;
  height: number;
  tier: ArchitectureDetailTier;
}) {
  const items = useMemo<BoxTransform[]>(() => {
    const count = tier === 'full' ? 16 : 10;
    const list: BoxTransform[] = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      list.push({
        position: [Math.cos(a) * (radius - 0.004), 0, Math.sin(a) * (radius - 0.004)],
        rotation: [0, -a, 0],
        scale: [0.02, height, 0.012],
        color: '#8f8a7e',
      });
    }
    return list;
  }, [radius, height, tier]);
  return (
    <InstancedBoxes
      items={items}
      surface="limestone"
      repeat={repeatForSize('limestone', [0.02, height])}
      tint="#b9b3a6"
      roughness={0.92}
      castShadow={false}
    />
  );
}

/** Gedrechseltes Bein / Sockel (Lathe-Profil), Fuß bei y=0. */
export function TurnedLeg({
  height,
  radius,
  color,
}: {
  height: number;
  radius: number;
  color: string;
}) {
  const geometry = useMemo(() => {
    const profile: Array<[number, number]> = [
      [0.72, 0],
      [0.95, 0.04],
      [0.62, 0.12],
      [0.55, 0.3],
      [0.85, 0.48],
      [0.6, 0.62],
      [0.58, 0.82],
      [0.9, 0.95],
      [0.9, 1],
    ];
    const points = profile.map(
      ([r, t]) => new THREE.Vector2(Math.max(0.004, r * radius), t * height),
    );
    return new THREE.LatheGeometry(points, 12);
  }, [height, radius]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <BuildingMaterial
        surface="timber-vertical"
        color={color}
        size={[Math.PI * 2 * radius, height]}
        roughness={0.68}
      />
    </mesh>
  );
}

/**
 * Geformte Kissen-Geometrie statt Box/abgeflachter Kugel: Aus einer
 * Kugel wird per Superellipsen-Verformung ein rechteckig aufgepolstertes
 * Volumen mit gerundeten Ecken, abgeflachter Unterseite (liegt satt auf
 * der Sitzfläche statt nur punktuell), leichter Mittelvertiefung oben
 * (Stoff gibt nach) und feinen Falten an den Seiten. Die Bounding-Box
 * entspricht exakt `size`, damit Platzierungen als Daten prüfbar sind.
 */
export function createCushionGeometry(
  size: [number, number, number],
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 28, 20);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const signedPow = (v: number, e: number) =>
    Math.sign(v) * Math.pow(Math.abs(v), e);
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Rechteckiger aufpolstern: Ecken füllen sich, Kanten bleiben rund.
    x = signedPow(x, 0.68);
    z = signedPow(z, 0.68);
    y = signedPow(y, 0.82);
    // Unterseite abflachen, damit das Kissen flächig aufliegt.
    if (y < -0.45) {
      y = -0.45 + (y + 0.45) * 0.42;
    }
    // Oberseite abflachen und in der Mitte leicht vertiefen
    // (eingesessener Stoff statt Kugeldom).
    if (y > 0.45) {
      y = 0.45 + (y - 0.45) * 0.55;
    }
    if (y > 0) {
      const dimple = Math.exp(-(x * x + z * z) / 0.16) * 0.28;
      y -= dimple * y;
    }
    // Stofffalten: kleine radiale Wellen, am stärksten an den Flanken.
    const angle = Math.atan2(z, x);
    const flank = 1 - Math.abs(y);
    const wrinkle =
      Math.sin(angle * 9 + y * 3.5) * 0.014 * flank +
      Math.sin(angle * 5 - 1.3) * 0.008 * flank;
    const radial = Math.hypot(x, z);
    if (radial > 0.01) {
      x += (x / radial) * wrinkle;
      z += (z / radial) * wrinkle;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  // Exakt auf die Zielgröße normieren (Bounding-Box = size).
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const scaleX = size[0] / (box.max.x - box.min.x);
  const scaleY = size[1] / (box.max.y - box.min.y);
  const scaleZ = size[2] / (box.max.z - box.min.z);
  geo.scale(scaleX, scaleY, scaleZ);
  geo.computeBoundingBox();
  const centered = geo.boundingBox!;
  geo.translate(
    -(centered.max.x + centered.min.x) / 2,
    -(centered.max.y + centered.min.y) / 2,
    -(centered.max.z + centered.min.z) / 2,
  );
  geo.computeVertexNormals();
  return geo;
}

/** Weiches Kissen: geformtes Volumen mit Paspel und Knopf. */
export function Cushion({
  size,
  color,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  fabric = 'twill',
}: {
  size: [number, number, number];
  color: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  /** Bezugstoff mit erkennbarer Web-/Florstruktur. */
  fabric?: Extract<BuildingSurfaceKind, 'twill' | 'velvet' | 'boucle' | 'linen'>;
}) {
  const geometry = useMemo(
    () => createCushionGeometry(size),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- size als Tupel stabil über Werte
    [size[0], size[1], size[2]],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  // Paspel-Rohrstärke proportional zur Kissendicke, damit sie bei
  // flachen Kissen nicht über Ober-/Unterseite hinausragt.
  const pipingTube = Math.min(0.011, size[1] * 0.16);
  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={geometry} castShadow receiveShadow>
        <BuildingMaterial surface={fabric} color={color} size={[size[0], size[2]]} roughness={0.94} />
      </mesh>
      <mesh
        rotation={[Math.PI / 2, 0, 0]}
        scale={[size[0] / 2 - pipingTube, size[2] / 2 - pipingTube, 1]}
      >
        <torusGeometry args={[1, pipingTube, 6, 36]} />
        <BuildingMaterial surface={fabric} color={color} size={[size[0] * 2, 0.03]} roughness={0.92} />
      </mesh>
      {size[1] >= 0.07 && (
        <mesh position={[0, size[1] / 2 - 0.012, 0]}>
          <cylinderGeometry args={[0.016, 0.016, 0.012, 10]} />
          <BuildingMaterial surface={fabric} color={color} size={[0.04, 0.04]} roughness={0.9} />
        </mesh>
      )}
    </group>
  );
}

/** Bücherreihe als ein InstancedMesh (Ursprung: Mitte, Unterkante y=0). */
export function BookRow({
  width,
  seed,
  tier,
  position = [0, 0, 0],
}: {
  width: number;
  seed: number;
  tier: ArchitectureDetailTier;
  position?: [number, number, number];
}) {
  const items = useMemo(
    () => buildBookRowLayout({ width, seed, tier }),
    [width, seed, tier],
  );
  return (
    <group position={position}>
      <InstancedBoxes items={items} surface="book-cloth" repeat={[0.25, 1]} tint="#e9e2d4" roughness={0.88} />
    </group>
  );
}

/** Durchhängendes Kabel einer Lichterkette (statische Tube-Geometrie). */
export function FairyWire({
  points,
}: {
  points: ReadonlyArray<[number, number, number]>;
}) {
  const geometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(
      points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    );
    return new THREE.TubeGeometry(curve, 32, 0.006, 5, false);
  }, [points]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry}>
      <BuildingMaterial surface="rope" color="#3c3428" repeat={[6, 0.25]} roughness={0.88} />
    </mesh>
  );
}

/** Leinen-Vorhang mit Faltenwurf (nebeneinander gesetzte Halbröhren). */
export function CurtainPanel({
  width,
  height,
  color,
  axis = 'z',
}: {
  width: number;
  height: number;
  color: string;
  axis?: 'z' | 'x';
}) {
  const folds = 5;
  return (
    <group rotation={axis === 'x' ? [0, Math.PI / 2, 0] : [0, 0, 0]}>
      {Array.from({ length: folds }, (_, i) => {
        const x = -width / 2 + (width / folds) * (i + 0.5);
        return (
          <mesh
            key={i}
            position={[x, 0, i % 2 === 0 ? 0.012 : -0.012]}
            scale={[1, 1, 0.55]}
            castShadow
          >
            <cylinderGeometry args={[width / folds / 2, width / folds / 1.7, height, 10]} />
            {/* Voile mit feiner Webstruktur; bewusst opak statt
                transparent, damit die Sortierung gegen das Glas
                dahinter stabil bleibt. */}
            <BuildingMaterial
              surface="curtain-sheer"
              color={color}
              size={[width / folds, height]}
              roughness={0.94}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}
      {/* Saum + Raffband */}
      <mesh position={[0, -height / 2 + 0.02, 0]}>
        <boxGeometry args={[width, 0.035, 0.03]} />
        <BuildingMaterial surface="linen" color={color} size={[width, 0.035]} roughness={0.92} />
      </mesh>
    </group>
  );
}
