/**
 * architectureDetail.tsx — wiederverwendbare, konstruktiv glaubwürdige
 * Bau-Details für Paket C (Gebäude/Bauwerke):
 *
 * - Instanzierte Wiederholelemente (Dachziegel, Firstziegel, Fundament-
 *   steine, Fachwerkbalken, Baluster, Bücher, Moospolster, Keilsteine),
 *   damit die Detaildichte auf Android nicht in Draw-Calls explodiert.
 * - Sprossenfenster mit Rahmen, Fensterbank, Glas (Reflexion über die
 *   Szene-Umgebung, leichte Transparenz, warmes Innenlicht).
 * - Plankentür mit Querleisten, Diagonalstrebe, Bandbeschlägen, Ringgriff.
 * - Geländer mit Pfosten, Handlauf und Balustern.
 * - Detailstufen: Mobilgeräte/Software-GL bekommen gröbere Raster
 *   (weniger Instanzen), Desktop das volle Raster. Keine Allokationen
 *   pro Frame — alle Transform-Listen entstehen einmalig in useMemo.
 *
 * Materialien nutzen ausschließlich die vorhandenen prozeduralen
 * PBR-Texturen (proceduralTextures.ts wird nur gelesen, nicht geändert).
 * Helle Flächen sind bewusst off-white mit Struktur statt reinem Weiß.
 */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { getGraphicsCapabilities } from '../core/graphics';
import {
  getProceduralTextureSet,
  type ProceduralSurfaceKind,
} from './proceduralTextures';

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

const WOOD_N = new THREE.Vector2(0.5, 0.5);
const STONE_N = new THREE.Vector2(0.7, 0.7);
const SHINGLE_N = new THREE.Vector2(0.65, 0.65);
const PLASTER_N = new THREE.Vector2(0.3, 0.3);
const MOSS_N = new THREE.Vector2(0.55, 0.55);
const METAL_N = new THREE.Vector2(0.35, 0.35);

function normalScaleFor(kind: ProceduralSurfaceKind): THREE.Vector2 {
  switch (kind) {
    case 'stone':
      return STONE_N;
    case 'shingle':
      return SHINGLE_N;
    case 'plaster':
      return PLASTER_N;
    case 'moss':
      return MOSS_N;
    case 'metal':
      return METAL_N;
    default:
      return WOOD_N;
  }
}

interface InstancedBoxesProps {
  items: ReadonlyArray<BoxTransform>;
  surface: ProceduralSurfaceKind;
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
 * Ein Draw-Call für beliebig viele gleichartige Bauteile (Ziegel, Balken,
 * Steine, Baluster …). Geometrie ist die Einheitsbox, Maße stecken in der
 * Instanz-Skalierung.
 */
export function InstancedBoxes({
  items,
  surface,
  tint = '#e9e2d4',
  roughness = 0.85,
  metalness = 0,
  useMap = true,
  castShadow = true,
  receiveShadow = true,
}: InstancedBoxesProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const tex = useMemo(() => getProceduralTextureSet(surface, 1, 1), [surface]);

  const { geometry, material } = useMemo(() => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshStandardMaterial({
      color: tint,
      map: useMap ? tex.map : null,
      normalMap: tex.normalMap,
      normalScale: normalScaleFor(surface),
      roughnessMap: tex.roughnessMap,
      aoMap: tex.aoMap,
      aoMapIntensity: 0.45,
      roughness,
      metalness,
      envMapIntensity: metalness > 0.3 ? 0.9 : 0.45,
    });
    return { geometry, material };
  }, [tex, surface, tint, roughness, metalness, useMap]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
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
    // geometry/material in den Deps: args-Wechsel (z. B. Tint) erzeugt ein
    // neues InstancedMesh mit Identitätsmatrizen – ohne erneutes Setzen
    // stünden alle Instanzen als 1×1×1-Kiste am Ursprung (Türblatt-Bug).
  }, [items, geometry, material]);

  if (items.length === 0) return null;
  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, items.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      frustumCulled={false}
    />
  );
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
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const tex = useMemo(() => getProceduralTextureSet('shingle', 1, 1), []);
  const { geometry, material } = useMemo(() => {
    const geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, false);
    const material = new THREE.MeshStandardMaterial({
      color: '#e9e2d4',
      normalMap: tex.normalMap,
      normalScale: SHINGLE_N,
      roughnessMap: tex.roughnessMap,
      aoMap: tex.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.82,
      envMapIntensity: 0.45,
    });
    return { geometry, material };
  }, [tex]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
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
      col.set(item.color ?? '#8a5a44');
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items, geometry, material]);
  if (items.length === 0) return null;
  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, items.length]}
      castShadow
      receiveShadow
      frustumCulled={false}
    />
  );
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
    <mesh>
      <boxGeometry args={[width, height, 0.012]} />
      <meshPhysicalMaterial
        color="#d7e6e2"
        emissive={emissive}
        emissiveIntensity={0.34}
        roughness={0.07}
        metalness={0}
        clearcoat={1}
        clearcoatRoughness={0.08}
        envMapIntensity={1.5}
        transparent
        depthWrite={false}
        opacity={opacity}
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
}: CasementSashProps) {
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const stile = 0.045;
  const depth = 0.05;
  const muntinV = width > 0.62 ? [-width / 6, width / 6] : [0];
  const muntinH = height > 0.62 ? [-height / 6, height / 6] : [0];
  const frameMat = (
    <meshStandardMaterial
      color={frameColor}
      map={woodTex.map}
      normalMap={woodTex.normalMap}
      normalScale={WOOD_N}
      roughness={0.78}
    />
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
          {frameMat}
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh
          key={`rail-${s}`}
          position={[0, s * (height / 2 - stile / 2), 0]}
          castShadow
        >
          <boxGeometry args={[width - stile * 2, stile, depth]} />
          {frameMat}
        </mesh>
      ))}
      {/* Sprossen */}
      {muntinV.map((mx, i) => (
        <mesh key={`mv-${i}`} position={[mx, 0, 0.004]}>
          <boxGeometry args={[0.024, height - stile * 2, 0.032]} />
          {frameMat}
        </mesh>
      ))}
      {muntinH.map((my, i) => (
        <mesh key={`mh-${i}`} position={[0, my, 0.004]}>
          <boxGeometry args={[width - stile * 2, 0.024, 0.032]} />
          {frameMat}
        </mesh>
      ))}
      {/* Fenstergriff (Olive) mit Rosette */}
      <group position={[handleSide * (width / 2 - stile - 0.012), -0.02, depth / 2]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 0.014, 10]} />
          <meshStandardMaterial color="#8a6f3f" roughness={0.32} metalness={0.85} />
        </mesh>
        <mesh position={[0, -0.045, 0.026]} rotation={[0.5, 0, 0]} castShadow>
          <cylinderGeometry args={[0.009, 0.011, 0.1, 8]} />
          <meshStandardMaterial color="#a8843f" roughness={0.28} metalness={0.88} />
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
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const mat = (
    <meshStandardMaterial
      color={color}
      map={woodTex.map}
      normalMap={woodTex.normalMap}
      normalScale={WOOD_N}
      roughness={0.8}
    />
  );
  return (
    <group rotation={axis === 'x' ? [0, Math.PI / 2, 0] : [0, 0, 0]}>
      {/* Sturz */}
      <mesh position={[0, height / 2 + 0.045, 0.015]} castShadow>
        <boxGeometry args={[width + 0.16, 0.09, 0.2]} />
        {mat}
      </mesh>
      {/* Architrave */}
      {[-1, 1].map((s) => (
        <mesh
          key={`arch-${s}`}
          position={[s * (width / 2 + 0.035), 0, 0.01]}
          castShadow
        >
          <boxGeometry args={[0.07, height + 0.02, 0.17]} />
          {mat}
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
        {mat}
      </mesh>
      <mesh position={[0, -height / 2 - 0.062, 0.15]} castShadow>
        <boxGeometry args={[width + 0.18, 0.022, 0.03]} />
        {mat}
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
          {mat}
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
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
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
  const mat = (
    <meshStandardMaterial
      color={color}
      map={woodTex.map}
      normalMap={woodTex.normalMap}
      normalScale={WOOD_N}
      roughness={0.82}
    />
  );
  return (
    <group rotation={axis === 'x' ? [0, Math.PI / 2, 0] : [0, 0, 0]}>
      {[-1, 1].map((s) => (
        <mesh key={`st-${s}`} position={[s * (width / 2 - 0.025), 0, 0]} castShadow>
          <boxGeometry args={[0.05, height, 0.04]} />
          {mat}
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={`rl-${s}`} position={[0, s * (height / 2 - 0.035), 0]} castShadow>
          <boxGeometry args={[width, 0.07, 0.04]} />
          {mat}
        </mesh>
      ))}
      <InstancedBoxes items={slats} surface="wood" tint={color} roughness={0.84} />
      {/* Ladenhaken */}
      <mesh position={[0, -height / 2 + 0.05, 0.035]}>
        <torusGeometry args={[0.028, 0.007, 6, 12]} />
        <meshStandardMaterial color="#3a3d40" roughness={0.42} metalness={0.8} />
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
        <meshStandardMaterial
          color="#33363a"
          roughness={0.44}
          metalness={0.82}
          envMapIntensity={0.8}
        />
      </mesh>
      <mesh position={[0, 0, 0]} castShadow>
        <cylinderGeometry args={[0.026, 0.026, 0.11, 10]} />
        <meshStandardMaterial color="#2c2f33" roughness={0.4} metalness={0.85} />
      </mesh>
      {[0.25, 0.55, 0.85].map((t, i) => (
        <mesh
          key={i}
          position={[length * t, 0, 0.012]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <cylinderGeometry args={[0.011, 0.011, 0.012, 8]} />
          <meshStandardMaterial color="#4a4e53" roughness={0.35} metalness={0.88} />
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
        <meshStandardMaterial
          color="#6e5a33"
          roughness={0.34}
          metalness={0.86}
          envMapIntensity={0.9}
        />
      </mesh>
      <mesh position={[0, -radius * 0.85, 0.022]} rotation={[0.18, 0, 0]} castShadow>
        <torusGeometry args={[radius, radius * 0.16, 8, 20]} />
        <meshStandardMaterial
          color="#7d683a"
          roughness={0.3}
          metalness={0.88}
          envMapIntensity={0.95}
        />
      </mesh>
    </group>
  );
}

interface PlankDoorProps {
  width: number;
  height: number;
  color: string;
  glassEmissive: string;
}

/**
 * Brettertür: Ursprung am Scharnier unten, Blatt erstreckt sich +X/+Y.
 * Senkrechte Planken mit Fugen, drei Querleisten + Diagonalstrebe auf der
 * Außenseite, Bandbeschläge, Ringgriff, verglastes Oberlicht mit Sprossen
 * und eine abgenutzte Trittkante unten.
 */
export function PlankDoor({ width, height, color, glassEmissive }: PlankDoorProps) {
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const planks = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    const count = 5;
    const pw = width / count;
    for (let i = 0; i < count; i++) {
      const h = detailHash01(300 + i * 19);
      items.push({
        position: [pw * (i + 0.5), height / 2, (h - 0.5) * 0.006],
        scale: [pw - 0.012, height - 0.02, 0.055],
        color: h > 0.5 ? '#f2ead9' : '#ded2bd',
      });
    }
    return items;
  }, [width, height]);
  const battenMat = (
    <meshStandardMaterial
      color={color}
      map={woodTex.map}
      normalMap={woodTex.normalMap}
      normalScale={WOOD_N}
      roughness={0.8}
    />
  );
  const winW = width * 0.42;
  const winH = height * 0.26;
  const winY = height * 0.76;
  return (
    <group>
      <InstancedBoxes items={planks} surface="wood" tint={color} roughness={0.8} />
      {/* Querleisten außen */}
      {[0.14, 0.5, 0.9].map((t, i) => (
        <mesh key={i} position={[width / 2, height * t, 0.045]} castShadow>
          <boxGeometry args={[width - 0.04, 0.11, 0.035]} />
          {battenMat}
        </mesh>
      ))}
      {/* Diagonalstrebe zwischen unterer und mittlerer Leiste */}
      <mesh
        position={[width / 2, height * 0.32, 0.045]}
        rotation={[0, 0, Math.atan2(height * 0.36, width - 0.1)]}
        castShadow
      >
        <boxGeometry args={[Math.hypot(width - 0.1, height * 0.36), 0.09, 0.032]} />
        {battenMat}
      </mesh>
      {/* Querleisten + Ringgriff auch innen, damit die Raumseite des
          Blatts fertig wirkt statt wie eine blanke Kiste */}
      {[0.14, 0.9].map((t, i) => (
        <mesh key={`inner-batten-${i}`} position={[width / 2, height * t, -0.045]} castShadow>
          <boxGeometry args={[width - 0.04, 0.11, 0.035]} />
          {battenMat}
        </mesh>
      ))}
      <group position={[width - 0.15, height * 0.52, -0.075]} rotation={[0, Math.PI, 0]}>
        <RingHandle position={[0, 0, 0]} radius={0.045} />
      </group>
      {/* Bandbeschläge vom Scharnier her */}
      <StrapHinge length={width * 0.52} position={[0.01, height * 0.9, 0.07]} />
      <StrapHinge length={width * 0.52} position={[0.01, height * 0.14, 0.07]} />
      {/* Oberlicht mit Rahmen + Sprossenkreuz */}
      <group position={[width / 2, winY, 0.02]}>
        <GlassPane width={winW} height={winH} emissive={glassEmissive} opacity={0.5} />
        {[-1, 1].map((s) => (
          <mesh key={`wf-${s}`} position={[s * (winW / 2 + 0.02), 0, 0.01]} castShadow>
            <boxGeometry args={[0.045, winH + 0.09, 0.05]} />
            {battenMat}
          </mesh>
        ))}
        {[-1, 1].map((s) => (
          <mesh key={`wh-${s}`} position={[0, s * (winH / 2 + 0.02), 0.01]} castShadow>
            <boxGeometry args={[winW + 0.09, 0.045, 0.05]} />
            {battenMat}
          </mesh>
        ))}
        <mesh position={[0, 0, 0.012]}>
          <boxGeometry args={[0.026, winH, 0.03]} />
          {battenMat}
        </mesh>
        <mesh position={[0, 0, 0.012]}>
          <boxGeometry args={[winW, 0.026, 0.03]} />
          {battenMat}
        </mesh>
      </group>
      {/* Ringgriff + Schlüsselschild */}
      <RingHandle position={[width - 0.15, height * 0.52, 0.075]} />
      <mesh position={[width - 0.15, height * 0.52 - 0.17, 0.068]} castShadow>
        <boxGeometry args={[0.045, 0.09, 0.014]} />
        <meshStandardMaterial color="#6e5a33" roughness={0.34} metalness={0.86} />
      </mesh>
      {/* Abgenutzte Trittkante / Wetterschenkel unten */}
      <mesh position={[width / 2, 0.045, 0.05]} rotation={[0.35, 0, 0]} castShadow>
        <boxGeometry args={[width - 0.03, 0.07, 0.03]} />
        <meshStandardMaterial
          color="#4c3524"
          map={woodTex.map}
          roughness={0.72}
        />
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
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const balusters = useMemo(
    () => buildBalusterLayout({ length: length - 0.16, height: height - 0.14, tier }),
    [length, height, tier],
  );
  const mat = (
    <meshStandardMaterial
      color={color}
      map={woodTex.map}
      normalMap={woodTex.normalMap}
      normalScale={WOOD_N}
      roughness={0.8}
    />
  );
  return (
    <group>
      {[-1, 1].map((s) => (
        <group key={s} position={[0, 0, s * (length / 2 - 0.045)]}>
          <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.09, height, 0.09]} />
            {mat}
          </mesh>
          <mesh position={[0, height + 0.035, 0]} castShadow>
            <sphereGeometry args={[0.058, 12, 9]} />
            {mat}
          </mesh>
          <mesh position={[0, 0.035, 0]} castShadow>
            <boxGeometry args={[0.13, 0.07, 0.13]} />
            {mat}
          </mesh>
        </group>
      ))}
      {/* Handlauf (gerundet) + Fußleiste */}
      <mesh position={[0, height - 0.035, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.042, 0.042, length, 12]} />
        {mat}
      </mesh>
      <mesh position={[0, 0.075, 0]} castShadow>
        <boxGeometry args={[0.055, 0.05, length - 0.08]} />
        {mat}
      </mesh>
      <group position={[0, 0.1, 0]}>
        <InstancedBoxes items={balusters} surface="wood" tint={color} roughness={0.82} />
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
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  return (
    <mesh position={position} rotation={[0, 0, rotationZ]} castShadow>
      <boxGeometry args={[length, 0.07, 0.07]} />
      <meshStandardMaterial
        color={color}
        map={woodTex.map}
        normalMap={woodTex.normalMap}
        normalScale={WOOD_N}
        roughness={0.82}
      />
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
      <meshStandardMaterial color="#3f2b1a" roughness={0.85} />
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
    <InstancedBoxes items={items} surface="stone" tint={color} roughness={0.92} />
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
      surface="stone"
      tint="#b9b3a6"
      roughness={0.95}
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
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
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
      <meshStandardMaterial
        color={color}
        map={woodTex.map}
        normalMap={woodTex.normalMap}
        normalScale={WOOD_N}
        roughness={0.78}
      />
    </mesh>
  );
}

/** Weiches Kissen: abgeflachte Kugel mit Paspel und Knopf. */
export function Cushion({
  size,
  color,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
}: {
  size: [number, number, number];
  color: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
}) {
  const textileTex = useMemo(() => getProceduralTextureSet('plaster', 2, 2), []);
  return (
    <group position={position} rotation={rotation}>
      <mesh scale={[size[0] / 2, size[1] / 2, size[2] / 2]} castShadow receiveShadow>
        <sphereGeometry args={[1, 18, 12]} />
        <meshPhysicalMaterial
          color={color}
          normalMap={textileTex.normalMap}
          normalScale={PLASTER_N}
          roughness={0.92}
          sheen={0.45}
          sheenColor="#e9e2d4"
        />
      </mesh>
      <mesh
        rotation={[Math.PI / 2, 0, 0]}
        scale={[size[0] / 2, size[2] / 2, 1]}
      >
        <torusGeometry args={[0.97, 0.045, 6, 28]} />
        <meshPhysicalMaterial color={color} roughness={0.9} sheen={0.4} />
      </mesh>
      <mesh position={[0, size[1] / 2 - 0.008, 0]}>
        <cylinderGeometry args={[0.018, 0.018, 0.014, 10]} />
        <meshPhysicalMaterial color={color} roughness={0.85} sheen={0.35} />
      </mesh>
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
      <InstancedBoxes items={items} surface="plaster" tint="#e9e2d4" roughness={0.84} />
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
      <meshStandardMaterial color="#3c3428" roughness={0.8} />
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
  const textileTex = useMemo(() => getProceduralTextureSet('plaster', 2, 2), []);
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
            <meshPhysicalMaterial
              color={color}
              normalMap={textileTex.normalMap}
              normalScale={PLASTER_N}
              roughness={0.94}
              sheen={0.5}
              sheenColor="#efe7d6"
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}
      {/* Saum + Raffband */}
      <mesh position={[0, -height / 2 + 0.02, 0]}>
        <boxGeometry args={[width, 0.035, 0.03]} />
        <meshPhysicalMaterial color={color} roughness={0.92} sheen={0.4} />
      </mesh>
    </group>
  );
}
