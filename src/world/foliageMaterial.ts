import * as THREE from 'three';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  resolveAtmosphereFrame,
} from './atmosphereCatalog';
import { resolveWindForStoreState } from './windSystem';

/**
 * Gemeinsamer Vegetations-Shader für Bäume, Büsche, Gräser und Blüten.
 *
 * Zwei Effekte, die MeshStandard/PhysicalMaterial von Haus aus nicht
 * kennt, werden per `onBeforeCompile` ergänzt:
 *
 * 1. **Windbewegung im Vertex-Shader** – Böenphase aus der Weltposition
 *    (instanziert wie nicht instanziert), Höhengewichtung, sodass nur
 *    Spitzen/Kronen schwingen, plus kleines Blatt-Flattern entlang der
 *    Normalen. Die Windrichtung wird in den lokalen Raum der Instanz
 *    zurückgerechnet, damit rotierte Instanzen trotzdem alle in
 *    dieselbe Weltrichtung biegen statt jede in ihre eigene.
 * 2. **Gegenlicht-Transluzenz** – Näherung für Licht, das durch dünne
 *    Blätter/Blütenblätter scheint: stärkster Beitrag, wenn die Kamera
 *    Richtung Sonne blickt und das Blatt dazwischen liegt, moduliert
 *    über die Sonnenintensität der Atmosphäre (nachts praktisch null,
 *    kein künstliches Leuchten).
 *
 * Alle Verbraucher teilen sich einen Uniform-Satz; der erste Aufrufer
 * pro Frame aktualisiert ihn (Atmosphären-Auflösung gedrosselt auf
 * ~20 Hz), die übrigen schreiben nur dieselbe Zeit. Keine Allokationen
 * pro Frame: Scratch-Objekte leben auf Modulebene.
 */
export interface FoliageUniforms {
  uFoliageTime: { value: number };
  uWindSway: { value: number };
  uWindDir: { value: THREE.Vector2 };
  uSunDirection: { value: THREE.Vector3 };
  uSunIntensity: { value: number };
}

const sharedUniforms: FoliageUniforms = {
  uFoliageTime: { value: 0 },
  uWindSway: { value: 0.56 },
  uWindDir: { value: new THREE.Vector2(-1, 0) },
  uSunDirection: { value: new THREE.Vector3(0.45, 0.8, 0.4).normalize() },
  uSunIntensity: { value: 0.8 },
};

const atmosphereScratch = createAtmosphereFrameState();
let lastAtmosphereRefreshSec = -1;

export function getSharedFoliageUniforms(): FoliageUniforms {
  return sharedUniforms;
}

/**
 * Uniforms aus Store-Zustand + R3F-Clock aktualisieren. Darf von jeder
 * Vegetations-Komponente pro Frame gerufen werden; die teurere
 * Atmosphären-/Windauflösung läuft höchstens alle 50 ms.
 */
export function refreshSharedFoliageUniforms(
  state: Parameters<typeof resolveWindForStoreState>[0],
  clockElapsedSec: number,
): void {
  sharedUniforms.uFoliageTime.value = clockElapsedSec;
  if (clockElapsedSec - lastAtmosphereRefreshSec < 0.05) return;
  lastAtmosphereRefreshSec = clockElapsedSec;

  const elapsed = getAtmosphereElapsedSec();
  const wind = resolveWindForStoreState(state, elapsed);
  sharedUniforms.uWindSway.value = wind.swayMultiplier;
  sharedUniforms.uWindDir.value.set(wind.vectorX, wind.vectorZ);

  const { rawTimeOfDay, rawWeatherMode } = getEffectiveAtmosphereModes(
    state,
    elapsed,
  );
  resolveAtmosphereFrame(
    rawTimeOfDay,
    rawWeatherMode,
    elapsed,
    atmosphereScratch,
  );
  sharedUniforms.uSunDirection.value.copy(atmosphereScratch.sunDirection);
  // Preset-Intensitäten liegen bei ~0.55 (Nacht) bis ~1.8 (Tag);
  // auf einen ruhigen 0..1-Bereich für den Transluzenz-Term normieren.
  sharedUniforms.uSunIntensity.value = THREE.MathUtils.clamp(
    (atmosphereScratch.sunIntensity - 0.5) / 1.3,
    0,
    1,
  );
}

export interface FoliageShaderOptions {
  /** Maximale Biege-Amplitude in lokalen Einheiten (Meter). */
  windAmplitude?: number;
  /** Lokale Y-Höhe, ab der die Bewegung einsetzt. */
  windHeightMin?: number;
  /** Lokale Y-Höhe voller Bewegung. */
  windHeightMax?: number;
  /** Hochfrequentes Blatt-Flattern entlang der Normalen. */
  flutterAmplitude?: number;
  /** Stärke des Gegenlicht-Terms (0 = aus). */
  translucency?: number;
  /**
   * Weltpositions-Farbvariation (0..1): großflächige, weiche
   * Warm-/Kühl-Nuancen über die Fläche, damit sich die prozedurale
   * Textur nicht als erkennbares Kachelmuster wiederholt und
   * Nachbarbäume/Büsche nicht exakt denselben Ton haben.
   */
  hueVariation?: number;
}

/**
 * Wind + Transluzenz in ein Standard/Physical-Material einhängen.
 * Das Material bleibt ansonsten unverändert (PBR-Texturen, Sheen,
 * Vertexfarben, Instanzfarben funktionieren wie bisher).
 */
export function applyFoliageShader(
  material: THREE.MeshStandardMaterial,
  options: FoliageShaderOptions = {},
): void {
  const amplitude = options.windAmplitude ?? 0.04;
  const heightMin = options.windHeightMin ?? 0;
  const heightMax = Math.max(heightMin + 0.001, options.windHeightMax ?? 1);
  const flutter = options.flutterAmplitude ?? 0.006;
  const translucency = options.translucency ?? 0.35;
  const hueVariation = Math.min(1, Math.max(0, options.hueVariation ?? 0));

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFoliageTime = sharedUniforms.uFoliageTime;
    shader.uniforms.uWindSway = sharedUniforms.uWindSway;
    shader.uniforms.uWindDir = sharedUniforms.uWindDir;
    shader.uniforms.uSunDirection = sharedUniforms.uSunDirection;
    shader.uniforms.uSunIntensity = sharedUniforms.uSunIntensity;

    shader.vertexShader =
      [
        'uniform float uFoliageTime;',
        'uniform float uWindSway;',
        'uniform vec2 uWindDir;',
        'uniform vec3 uSunDirection;',
        'varying vec3 vFoliageSunView;',
        'varying vec3 vFoliageNormalView;',
        'varying vec3 vFoliageWorldPos;',
      ].join('\n') +
      '\n' +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vFoliageSunView = normalize((viewMatrix * vec4(uSunDirection, 0.0)).xyz);
      vFoliageNormalView = transformedNormal;
      {
        float foliageWeight = smoothstep(${heightMin.toFixed(4)}, ${heightMax.toFixed(4)}, position.y);
        vec4 foliageWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          foliageWorld = instanceMatrix * foliageWorld;
        #endif
        foliageWorld = modelMatrix * foliageWorld;
        vFoliageWorldPos = foliageWorld.xyz;
        float foliagePhase = foliageWorld.x * 0.55 + foliageWorld.z * 0.42
          + position.x * 1.7 + position.y * 1.3 + position.z * 1.1;
        float foliageGust = 0.72
          + 0.38 * sin(uFoliageTime * 0.45 + foliageWorld.x * 0.16 + foliageWorld.z * 0.11)
          + 0.16 * sin(uFoliageTime * 1.07 + foliageWorld.z * 0.23);
        float foliageSway = sin(uFoliageTime * 1.5 + foliagePhase)
          * ${amplitude.toFixed(4)} * foliageGust * uWindSway;
        float foliageCross = cos(uFoliageTime * 1.13 + foliagePhase * 0.83)
          * ${amplitude.toFixed(4)} * 0.45 * uWindSway;
        vec3 foliageWindWorld = vec3(uWindDir.x, 0.0, uWindDir.y);
        #ifdef USE_INSTANCING
          vec2 foliageWindLocal = vec2(
            dot(foliageWindWorld, normalize(instanceMatrix[0].xyz)),
            dot(foliageWindWorld, normalize(instanceMatrix[2].xyz))
          );
        #else
          vec2 foliageWindLocal = uWindDir;
        #endif
        transformed.x += (foliageSway * foliageWindLocal.x
          - foliageCross * foliageWindLocal.y) * foliageWeight;
        transformed.z += (foliageSway * foliageWindLocal.y
          + foliageCross * foliageWindLocal.x) * foliageWeight;
        transformed.y -= abs(foliageSway) * 0.32 * foliageWeight;
        transformed += normal
          * sin(uFoliageTime * 2.6 + foliagePhase * 3.1 + position.y * 6.0)
          * ${flutter.toFixed(4)} * foliageWeight * uWindSway;
      }
      `,
    );

    shader.fragmentShader =
      [
        'uniform float uSunIntensity;',
        'varying vec3 vFoliageSunView;',
        'varying vec3 vFoliageNormalView;',
        'varying vec3 vFoliageWorldPos;',
      ].join('\n') +
      '\n' +
      shader.fragmentShader;

    if (hueVariation > 0) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          // Mehrfrequente räumliche Farb- und Helligkeitsnuance gegen Kachelung
          float foliageMacro = sin(vFoliageWorldPos.x * 0.31
              + vFoliageWorldPos.z * 0.47 + vFoliageWorldPos.y * 0.53)
            * 0.58
            + sin(vFoliageWorldPos.x * 1.13 - vFoliageWorldPos.z * 0.71
              + vFoliageWorldPos.y * 1.71) * 0.42;
          float foliageNuance = foliageMacro * ${hueVariation.toFixed(4)};
          diffuseColor.rgb *= 1.0 + foliageNuance * 0.085;
          diffuseColor.rgb = mix(
            diffuseColor.rgb,
            diffuseColor.rgb * vec3(1.12, 1.06, 0.84),
            clamp(foliageNuance, 0.0, 1.0) * 0.62
          );
          diffuseColor.rgb = mix(
            diffuseColor.rgb,
            diffuseColor.rgb * vec3(0.88, 1.02, 1.1),
            clamp(-foliageNuance, 0.0, 1.0) * 0.62
          );
        }
        `,
      );
    }

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `
      #include <emissivemap_fragment>
      {
        vec3 foliageViewDir = normalize(vViewPosition);
        vec3 foliageNView = normalize(vFoliageNormalView);
        float foliageBacklight = pow(
          clamp(dot(foliageViewDir, -vFoliageSunView) * 0.5 + 0.5, 0.0, 1.0),
          2.6
        );
        float foliageWrap = clamp(
          dot(foliageNView, vFoliageSunView) * 0.5 + 0.5,
          0.0, 1.0
        );
        // Durchscheinendes Blattlicht (warm-gelbgrün) + weiches Himmels-Streulicht
        // gegen schwarze Schatten in Kronen-Unterseiten und bei Nacht.
        vec3 foliageTransmitted = diffuseColor.rgb
          * vec3(1.24, 1.14, 0.56);
        float sunOrMoon = max(0.14, uSunIntensity);
        totalEmissiveRadiance += foliageTransmitted
          * foliageBacklight * ${translucency.toFixed(4)}
          * sunOrMoon * (0.4 + 0.6 * foliageWrap);
        float skyBounce = clamp(foliageNView.y * 0.35 + 0.65, 0.35, 1.0);
        totalEmissiveRadiance += diffuseColor.rgb
          * (0.04 + 0.055 * uSunIntensity)
          * skyBounce * ${Math.min(1, translucency * 1.45).toFixed(4)};
      }
      `,
    );
  };
  // Unterschiedliche Konstanten => unterschiedliche Programme; ohne
  // eigenen Cache-Key würde Three das erste Programm für alle nehmen.
  material.customProgramCacheKey = () =>
    `foliage-${amplitude}-${heightMin}-${heightMax}-${flutter}-${translucency}-${hueVariation}`;
}

/**
 * Schatten-Tiefenmaterial mit synchronem Wind-Vertexshader und Alpha-Cutout,
 * damit bewegte Blattzweige realistisches, gesprenkeltes Licht auf den Boden werfen.
 */
export function createFoliageDepthMaterial(
  map: THREE.Texture | null,
  alphaTest = 0.42,
  options: Pick<
    FoliageShaderOptions,
    'windAmplitude' | 'windHeightMin' | 'windHeightMax' | 'flutterAmplitude'
  > = {},
): THREE.MeshDepthMaterial {
  const amplitude = options.windAmplitude ?? 0.04;
  const heightMin = options.windHeightMin ?? 0;
  const heightMax = Math.max(heightMin + 0.001, options.windHeightMax ?? 1);
  const flutter = options.flutterAmplitude ?? 0.008;

  const mat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: map ?? undefined,
    alphaTest,
    side: THREE.DoubleSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFoliageTime = sharedUniforms.uFoliageTime;
    shader.uniforms.uWindSway = sharedUniforms.uWindSway;
    shader.uniforms.uWindDir = sharedUniforms.uWindDir;

    shader.vertexShader =
      [
        'uniform float uFoliageTime;',
        'uniform float uWindSway;',
        'uniform vec2 uWindDir;',
      ].join('\n') +
      '\n' +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      {
        float foliageWeight = smoothstep(${heightMin.toFixed(4)}, ${heightMax.toFixed(4)}, position.y);
        vec4 foliageWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          foliageWorld = instanceMatrix * foliageWorld;
        #endif
        foliageWorld = modelMatrix * foliageWorld;
        float foliagePhase = foliageWorld.x * 0.55 + foliageWorld.z * 0.42
          + position.x * 1.7 + position.y * 1.3 + position.z * 1.1;
        float foliageGust = 0.72
          + 0.38 * sin(uFoliageTime * 0.45 + foliageWorld.x * 0.16 + foliageWorld.z * 0.11)
          + 0.16 * sin(uFoliageTime * 1.07 + foliageWorld.z * 0.23);
        float foliageSway = sin(uFoliageTime * 1.5 + foliagePhase)
          * ${amplitude.toFixed(4)} * foliageGust * uWindSway;
        float foliageCross = cos(uFoliageTime * 1.13 + foliagePhase * 0.83)
          * ${amplitude.toFixed(4)} * 0.45 * uWindSway;
        vec3 foliageWindWorld = vec3(uWindDir.x, 0.0, uWindDir.y);
        #ifdef USE_INSTANCING
          vec2 foliageWindLocal = vec2(
            dot(foliageWindWorld, normalize(instanceMatrix[0].xyz)),
            dot(foliageWindWorld, normalize(instanceMatrix[2].xyz))
          );
        #else
          vec2 foliageWindLocal = uWindDir;
        #endif
        transformed.x += (foliageSway * foliageWindLocal.x
          - foliageCross * foliageWindLocal.y) * foliageWeight;
        transformed.z += (foliageSway * foliageWindLocal.y
          + foliageCross * foliageWindLocal.x) * foliageWeight;
        transformed.y -= abs(foliageSway) * 0.32 * foliageWeight;
        transformed += normalize(position + vec3(0.0001, 0.001, 0.0001))
          * sin(uFoliageTime * 2.6 + foliagePhase * 3.1 + position.y * 6.0)
          * ${flutter.toFixed(4)} * foliageWeight * uWindSway;
      }
      `,
    );
  };
  mat.customProgramCacheKey = () =>
    `foliage-depth-${amplitude}-${heightMin}-${heightMax}-${flutter}-${alphaTest}`;
  return mat;
}

/**
 * Helle Blüten-/Blattfarben aus dem reinen Weiß holen: Farben nahe
 * #ffffff brennen im Sonnenlicht aus und verlieren jede Struktur.
 * Sehr helle Farben werden auf ein warmes Off-White gedeckelt,
 * gesättigte Farben bleiben unverändert. Reine Funktion, verändert
 * keine Spielstand-Daten – nur die Anzeige.
 */
export function softenBrightColor(color: string): string {
  const parsed = new THREE.Color(color);
  const maxComponent = Math.max(parsed.r, parsed.g, parsed.b);
  const cap = 0.86; // linearer Arbeitsfarbraum, entspricht ~#f0e9d8 sRGB
  if (maxComponent <= cap) return color;
  const scale = cap / maxComponent;
  parsed.r *= scale;
  parsed.g *= scale * 0.985;
  parsed.b *= scale * 0.93;
  return `#${parsed.getHexString()}`;
}
