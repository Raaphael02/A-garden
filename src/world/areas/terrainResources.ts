import * as THREE from 'three';
import { getGraphicsCapabilities } from '../../core/graphics';
import type { AreaId } from '../../storage/saveSchema';
import { AreaResourceCache } from '../areaResourceCache';
import {
  buildTerrainShaderChunks,
  getAreaGroundProfile,
  groundTextureRepeat,
} from '../areaGroundProfile';
import { getProceduralTextureSet } from '../proceduralTextures';
import {
  FIRST_MEADOW_SIZE,
  getAreaHeight,
  getAreaVertexColor,
} from '../terrainMath';

/**
 * Terrain-Ressourcen (Geometrie + Material) je Gebiet, gecacht.
 *
 * Vorher erzeugte FirstMeadowTerrain Geometrie (192²/224² Segmente,
 * Höhen- und Vertex-Farb-Loop über 37k–50k Vertices) und Material
 * bei JEDEM Weltwechsel synchron im Render neu und disposete die
 * alte Welt – Wiedereintritt in ein besuchtes Gebiet bezahlte
 * Generierung, GPU-Upload und Shader-Kompilierung (eigener
 * customProgramCacheKey je Welt, Programm wurde per dispose
 * freigegeben) jedes Mal erneut.
 *
 * Jetzt: einmal pro Gebiet erzeugen, danach Cache-Hit. Kapazität =
 * alle neun Gebiete, damit kein Wiedereintritt je regeneriert.
 * Speicherpreis (Proxy, aus den Attributgrößen gerechnet):
 * Geometrie mobil (192 Segmente) ≈ 2,5 MB GPU + CPU-Arrays,
 * Desktop (224) ≈ 3,4 MB; neun Gebiete also ≈ 22 MB mobil /
 * ≈ 31 MB Desktop. Dafür entfallen Generierungs-Hitch und
 * Programm-Rekompilierung des Terrains komplett. Das aktive Gebiet
 * ist zusätzlich gepinnt, falls die Kapazität je gesenkt wird.
 *
 * Dispose nur bei Eviction/Clear und nur Geometrie + Material.
 * Die Texturen stammen aus dem geteilten prozeduralen Textur-Cache
 * und werden hier bewusst NICHT disposed (Material.dispose() gibt
 * in three.js nur das Programm frei, nicht die Texturen).
 */

export interface TerrainResources {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  segments: number;
}

/** Alle Gebiete passen in den Cache: Wiedereintritt ist immer ein Hit. */
export const TERRAIN_CACHE_CAPACITY = 9;

const terrainCache = new AreaResourceCache<TerrainResources>(
  TERRAIN_CACHE_CAPACITY,
  (entry) => {
    entry.geometry.dispose();
    entry.material.dispose();
  },
);

export function terrainSegments(): number {
  const capabilities = getGraphicsCapabilities();
  // Low-End: 112 Segmente (25k statt 73k Dreiecke je Gebiet,
  // Raster 1,9 m auf 210 m) — Höhenfeld bleibt gleich, nur das
  // Raster wird gröber. 128→112 im zweiten Low-End-Pass
  // (A05s-Export: 1,25 Mio. Dreiecke, Ziel ≤300k im Low-Tier).
  if (capabilities.deviceTier === 'low') return 112;
  return capabilities.isMobile ? 192 : 224;
}

interface TerrainBuildState {
  geometry: THREE.PlaneGeometry;
  colors: Float32Array;
  segments: number;
  nextVertex: number;
}

function startTerrainBuild(): TerrainBuildState {
  const segments = terrainSegments();
  const geometry = new THREE.PlaneGeometry(
    FIRST_MEADOW_SIZE,
    FIRST_MEADOW_SIZE,
    segments,
    segments,
  );
  geometry.rotateX(-Math.PI / 2);
  const vertexCount = (geometry.attributes.position as THREE.BufferAttribute)
    .count;
  return {
    geometry,
    colors: new Float32Array(vertexCount * 3),
    segments,
    nextVertex: 0,
  };
}

/** Füllt höchstens `maxVertices` Vertices; true = Geometrie fertig. */
function fillTerrainVertices(
  areaId: AreaId,
  state: TerrainBuildState,
  maxVertices: number,
): boolean {
  const posAttr = state.geometry.attributes
    .position as THREE.BufferAttribute;
  const vertexCount = posAttr.count;
  const end = Math.min(vertexCount, state.nextVertex + maxVertices);
  const tempColor = new THREE.Color();
  for (let i = state.nextVertex; i < end; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getAreaHeight(areaId, x, z);
    posAttr.setY(i, y);

    getAreaVertexColor(areaId, x, z, y, tempColor);
    state.colors[i * 3] = tempColor.r;
    state.colors[i * 3 + 1] = tempColor.g;
    state.colors[i * 3 + 2] = tempColor.b;
  }
  state.nextVertex = end;
  return end >= vertexCount;
}

function finishTerrainBuild(
  areaId: AreaId,
  state: TerrainBuildState,
): TerrainResources {
  const { geometry } = state;
  geometry.setAttribute(
    'color',
    new THREE.BufferAttribute(state.colors, 3),
  );
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  // Boden-Identität je Welt (areaGroundProfile): eigenes Material,
  // Weltmaß-Kachelung und Akzente statt überall derselben Wiese.
  const groundProfile = getAreaGroundProfile(areaId);
  const repeat = groundTextureRepeat(groundProfile, FIRST_MEADOW_SIZE);
  // Anisotropie/Filter kommen aus dem Textur-System (Paket C:
  // 16/8/4 je Stufe, Three klemmt auf die Geräte-Capability).
  // Geteiltes Cache-Set: nie hier disposen.
  const groundTex = getProceduralTextureSet(
    groundProfile.textureKind,
    repeat,
    repeat,
  );

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: groundTex.map,
    normalMap: groundTex.normalMap,
    normalScale: new THREE.Vector2(
      groundProfile.normalScale,
      groundProfile.normalScale,
    ),
    roughnessMap: groundTex.roughnessMap,
    aoMap: groundTex.aoMap,
    aoMapIntensity: groundProfile.aoMapIntensity,
    roughness: groundProfile.roughness,
    metalness: 0.0,
  });

  // Weltprofil-Shader (areaGroundProfile): Akzentfarben, Hang- und
  // Nässe-Verhalten, Anti-Kachel-Detail (Albedo + Normale) je Welt.
  const chunks = buildTerrainShaderChunks(groundProfile);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', chunks.vertexCommon)
      .replace('#include <worldpos_vertex>', chunks.vertexWorldPos);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', chunks.fragmentCommon)
      .replace('#include <color_fragment>', chunks.fragmentColor)
      .replace('#include <roughnessmap_fragment>', chunks.fragmentRoughness)
      .replace('#include <normal_fragment_maps>', chunks.fragmentNormal);
  };
  material.customProgramCacheKey = () =>
    `garden-terrain-micro-v5-${areaId}`;

  return { geometry, material, segments: state.segments };
}

function buildTerrainResources(areaId: AreaId): TerrainResources {
  const state = startTerrainBuild();
  fillTerrainVertices(areaId, state, Number.POSITIVE_INFINITY);
  return finishTerrainBuild(areaId, state);
}

/**
 * Terrain des Gebiets holen (erzeugt nur beim allerersten Betreten
 * bzw. wenn das Idle-Preload es noch nicht geschafft hat) und als
 * aktives Gebiet pinnen.
 */
export function getTerrainResources(areaId: AreaId): TerrainResources {
  terrainCache.pin(areaId);
  return terrainCache.getOrCreate(areaId, () =>
    buildTerrainResources(areaId),
  );
}

export function hasTerrainResources(areaId: AreaId): boolean {
  return terrainCache.has(areaId);
}

export function getTerrainCacheStats() {
  return terrainCache.stats();
}

/** Nur für Tests: Cache leeren (disposed alle Einträge). */
export function clearTerrainResourcesForTests(): void {
  terrainCache.clear();
}

/**
 * Tier-Wechsel (Laufzeit-Absenkung, graphics.ts): Die Segmentzahl
 * ist in die gecachte Geometrie gebacken (mobil/high 192² ≈ 73k
 * Dreiecke, low 112² ≈ 25k) und der Cache kennt kein Tier — ohne
 * Invalidierung bliebe das High-Terrain im Low-Profil stehen.
 * Alle Einträge disposen; das aktive Gebiet baut beim Remount der
 * Terrain-Komponente (Key-Wechsel in GardenCanvas) synchron in
 * Low-Auflösung neu, die übrigen entstehen beim Betreten bzw.
 * Idle-Preload neu. Einmalig pro Sitzung (nur Absenkung).
 * Gibt die Anzahl verworfener Gebiete zurück.
 */
export function clearTerrainResourcesForTierChange(): number {
  const discarded = terrainCache.keys().length;
  terrainCache.clear();
  return discarded;
}

/**
 * Gesliceter Terrain-Bau als Job (Perf-Pass 4, Paket A): Der
 * Aufrufer (Prepare-Phase hinter dem Veil bzw. Nachbar-Preload im
 * Idle) steuert die Slices selbst, statt dass diese Datei eigene
 * Idle-Planung dupliziert. `step` füllt höchstens `maxVertices`
 * Vertices und liefert true, wenn das Terrain fertig im Cache
 * liegt. Null, wenn das Gebiet schon gecacht ist.
 *
 * Voraussetzung: Das Boden-Texturset des Gebiets ist bereits
 * generiert (Prepare-Reihenfolge Texturen → Terrain), sonst würde
 * der Finish-Schritt es synchron erzeugen.
 */
export interface TerrainBuildJob {
  readonly areaId: AreaId;
  readonly totalVertices: number;
  readonly filledVertices: number;
  step: (maxVertices: number) => boolean;
  /** Halbfertigen Stand verwerfen (Abbruch). */
  cancel: () => void;
}

export function createTerrainBuildJob(
  areaId: AreaId,
): TerrainBuildJob | null {
  if (terrainCache.has(areaId)) return null;
  const state = startTerrainBuild();
  const totalVertices = (
    state.geometry.attributes.position as THREE.BufferAttribute
  ).count;
  let cancelled = false;
  return {
    areaId,
    totalVertices,
    get filledVertices() {
      return state.nextVertex;
    },
    step: (maxVertices: number) => {
      if (cancelled) return true;
      if (terrainCache.has(areaId)) {
        // Synchroner Bau (Betreten) war schneller: Stand verwerfen.
        state.geometry.dispose();
        cancelled = true;
        return true;
      }
      const done = fillTerrainVertices(areaId, state, maxVertices);
      if (done) {
        terrainCache.set(areaId, finishTerrainBuild(areaId, state));
      }
      return done;
    },
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      state.geometry.dispose();
    },
  };
}

/**
 * Gecachte Terrain-Ressourcen ohne Erzeugung (Shader-Warmup für
 * Nachbarn, AreaPreloadController). Null, wenn nicht vorgeladen.
 * Besitz bleibt beim Cache — nie disposen.
 */
export function getCachedTerrainResources(
  areaId: AreaId,
): TerrainResources | null {
  // getOrCreate mit Wurf wäre ein Miss-Eintrag; stattdessen über
  // has + getOrCreate-Hit (Hit zählt ehrlich als Cache-Treffer).
  if (!terrainCache.has(areaId)) return null;
  return terrainCache.getOrCreate(areaId, () => {
    throw new Error('unreachable: has() geprüft');
  });
}

/**
 * Vertices pro Idle-Slice beim Vorbauen. Die Höhen-/Farb-Schleife
 * ist der teure Teil (37k–50k Vertices); in Scheiben zu je 4096
 * bleibt jeder Slice kurz, statt einen Frame komplett zu blockieren.
 */
export const TERRAIN_PRELOAD_VERTICES_PER_SLICE = 4096;

function scheduleIdleStep(step: (deadline?: IdleDeadline) => void): void {
  const idle = (
    window as unknown as {
      requestIdleCallback?: (
        cb: (deadline: IdleDeadline) => void,
        opts?: { timeout: number },
      ) => number;
    }
  ).requestIdleCallback;
  if (idle) {
    idle(step, { timeout: 2000 });
  } else {
    window.setTimeout(() => step(), 50);
  }
}

/**
 * Erzeugt fehlende Terrain-Ressourcen der angegebenen Gebiete
 * gestaffelt in Idle-Zeiten – chunkweise pro Gebiet
 * (TERRAIN_PRELOAD_VERTICES_PER_SLICE), damit das Vorbauen selbst
 * keinen Frame blockiert und der erste Wechsel dorthin keine
 * synchrone Generierung mehr bezahlt. Der GPU-Upload passiert
 * weiterhin beim ersten Rendern des Gebiets, die
 * Shader-Kompilierung übernimmt der compileAsync-Warmup nach dem
 * Wechsel (mit konstanter Lichtzahl aus dem Lichtpool).
 * Gibt die Anzahl vorab erzeugter Gebiete zurück. Wird ein Gebiet
 * während des Vorbauens betreten, gewinnt der synchrone Bau aus
 * getTerrainResources und der halbfertige Stand wird verworfen.
 */
export function preloadTerrainResources(
  areaIds: readonly AreaId[],
  isCancelled: () => boolean = () => false,
): Promise<number> {
  const missing = areaIds.filter((areaId) => !terrainCache.has(areaId));
  if (missing.length === 0 || typeof window === 'undefined') {
    return Promise.resolve(0);
  }
  return new Promise((resolve) => {
    let areaIndex = 0;
    let generated = 0;
    let buildState: TerrainBuildState | null = null;

    const step = (deadline?: IdleDeadline) => {
      // Deadline-Guard wie beim Textur-Preload (Paket B): Ein
      // Timeout-erzwungener Slice ist kein Leerlauf; der
      // Finish-Schritt generiert sonst synchron ein Boden-
      // Texturset mitten im Gameplay. Auf echte Idle-Zeit warten.
      if (
        deadline &&
        (deadline.didTimeout || deadline.timeRemaining() < 4) &&
        !isCancelled()
      ) {
        scheduleIdleStep(step);
        return;
      }
      if (isCancelled() || areaIndex >= missing.length) {
        buildState?.geometry.dispose();
        resolve(generated);
        return;
      }
      const areaId = missing[areaIndex];
      if (terrainCache.has(areaId)) {
        buildState?.geometry.dispose();
        buildState = null;
        areaIndex += 1;
        scheduleIdleStep(step);
        return;
      }
      buildState ??= startTerrainBuild();
      const done = fillTerrainVertices(
        areaId,
        buildState,
        TERRAIN_PRELOAD_VERTICES_PER_SLICE,
      );
      if (done) {
        terrainCache.set(areaId, finishTerrainBuild(areaId, buildState));
        buildState = null;
        generated += 1;
        areaIndex += 1;
      }
      scheduleIdleStep(step);
    };
    scheduleIdleStep(step);
  });
}
