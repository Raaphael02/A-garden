/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { useGameStore } from '../state/useGameStore';
import {
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
} from './atmosphereCatalog';
import {
  getColorGradeParams,
  getColorGradeParamsInto,
  lerpColorGradeParamsInto,
  type ColorGradeParams,
} from './colorGrading';
import { BLOOM_DEFAULT, BLOOM_STAR_GARDEN } from './lightingCalibration';

/**
 * Dezentes Farbgrading als letzter Pass, also nach dem OutputPass
 * (Tone Mapping + sRGB sind da schon passiert; Vignette/Sättigung/Wärme
 * arbeiten bewusst im Display-Raum und bleiben klein, siehe
 * colorGrading.ts). Ein einziger Fullscreen-Quad, keine zusätzlichen
 * Render Targets – auf Mobile (Composer läuft dort skaliert) genauso
 * günstig wie der bisherige OutputPass. Im Software-GL-/Low-Quality-Pfad
 * ist der ganze Composer aus (`enabled=false`), dort ändert sich nichts.
 */
const COLOR_GRADE_SHADER = {
  name: 'GardenColorGradeShader',
  uniforms: {
    tDiffuse: { value: null },
    uVignetteStrength: { value: 0 },
    uSaturation: { value: 1 },
    uWarmth: { value: 0 },
    uContrast: { value: 1 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignetteStrength;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform float uContrast;
    uniform float uAspect;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 color = texel.rgb;

      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luma), color, uSaturation);
      color = (color - 0.5) * uContrast + 0.5;

      // Wärme als kleine Kanalverstärkung (max. ca. +/-4 %); der
      // Rot-Kanal darf helle Flächen nicht ins Clipping drücken.
      color.r *= 1.0 + 0.035 * uWarmth;
      color.g *= 1.0 + 0.01 * uWarmth;
      color.b *= 1.0 - 0.045 * uWarmth;

      // Weiche Highlight-Kompression oberhalb von 0,85 (skalar über
      // die Luminanz, damit der Farbton bleibt): Sättigung/Kontrast/
      // Wärme oben können Weißflächen sonst nach dem Tonemapping
      // doch noch flach auf 1,0 drücken und Texturzeichnung kosten.
      float hiLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      if (hiLuma > 0.85) {
        float compressed = 0.85 + (hiLuma - 0.85) * 0.7;
        color *= compressed / hiLuma;
      }

      // Seitenverhältnis-korrigierte, weiche Vignette.
      vec2 centered = (vUv - 0.5) * vec2(uAspect, 1.0);
      float dist = length(centered);
      float vignette = smoothstep(0.42, 1.02, dist);
      color *= 1.0 - uVignetteStrength * vignette;

      gl_FragColor = vec4(clamp(color, 0.0, 1.0), texel.a);
    }
  `,
};

function applyColorGradeParams(
  gradePass: ShaderPass,
  params: ColorGradeParams,
): void {
  gradePass.uniforms.uVignetteStrength.value = params.vignetteStrength;
  gradePass.uniforms.uSaturation.value = params.saturation;
  gradePass.uniforms.uWarmth.value = params.warmth;
  gradePass.uniforms.uContrast.value = params.contrast;
}

function currentColorGradeTarget(): ColorGradeParams {
  const modes = getEffectiveAtmosphereModes(
    useGameStore.getState(),
    getAtmosphereElapsedSec(),
  );
  return getColorGradeParams(
    modes.resolvedTimeOfDay,
    modes.resolvedWeather,
    useGameStore.getState().currentArea,
  );
}

// Wiederverwendetes Ziel-Objekt für den Frame-Pfad (keine Allokation
// pro Frame); wird nur synchron gelesen.
const gradeTargetScratch: ColorGradeParams = {
  vignetteStrength: 0,
  saturation: 1,
  warmth: 0,
  contrast: 1,
};

function writeCurrentColorGradeTarget(out: ColorGradeParams): void {
  const modes = getEffectiveAtmosphereModes(
    useGameStore.getState(),
    getAtmosphereElapsedSec(),
  );
  getColorGradeParamsInto(
    modes.resolvedTimeOfDay,
    modes.resolvedWeather,
    out,
    useGameStore.getState().currentArea,
  );
}

interface PostProcessingEffectsProps {
  enabled: boolean;
  isMobile: boolean;
  /** MSAA-Samples des Render-Targets (Qualitätsprofil, core/graphics). */
  samples?: number;
  /** Composer-Auflösungsskalierung (Qualitätsprofil). */
  resolutionScale?: number;
}

/**
 * Thresholded HDR Bloom pass for lanterns, fairy lights, stars, and crystal/diamond glow,
 * followed by OutputPass and a subtle color-grading ShaderPass (vignette,
 * saturation, warmth, contrast per time of day / weather, colorGrading.ts).
 * Skipped automatically on software GL or low-quality setting to keep mobile framerates smooth.
 *
 * Antialiasing: the scene is rendered into this composer's render
 * target, so MSAA must come from the target's `samples` (2 on desktop,
 * 0 on mobile), not from the canvas — canvas AA would only affect the
 * final fullscreen quad. GardenCanvas therefore disables canvas AA
 * when Bloom is active at startup. See docs/performance.md.
 */
export function PostProcessingEffects({
  enabled,
  isMobile,
  samples,
  resolutionScale,
}: PostProcessingEffectsProps) {
  const { gl, scene, camera, size } = useThree();
  const viewportDpr = useThree((state) => state.viewport.dpr);
  const currentArea = useGameStore((state) => state.currentArea);

  const composerBundle = useMemo(() => {
    if (!enabled) return null;

    const rendererSize = gl.getSize(new THREE.Vector2());
    const w = Math.max(2, rendererSize.x || 800);
    const h = Math.max(2, rendererSize.y || 600);
    const scale = resolutionScale ?? (isMobile ? 0.72 : 1);
    const width = Math.max(2, Math.floor(w * scale));
    const height = Math.max(2, Math.floor(h * scale));

    const renderTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: samples ?? (isMobile ? 0 : 2),
    });
    const composer = new EffectComposer(gl, renderTarget);
    composer.setPixelRatio(Math.min(gl.getPixelRatio(), isMobile ? 1.25 : 1.75));
    composer.setSize(w, h);

    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(2, Math.floor(size.width * 0.5)),
        Math.max(2, Math.floor(size.height * 0.5)),
      ),
      // Schwelle über diffuser Weiß-Radianz: nur echte Leuchtquellen
      // blühen, keine sonnenbeschienenen Weißflächen/Wolken
      // (lightingCalibration.ts).
      BLOOM_DEFAULT.strength,
      BLOOM_DEFAULT.radius,
      BLOOM_DEFAULT.threshold,
    );
    const outputPass = new OutputPass();
    const gradePass = new ShaderPass(COLOR_GRADE_SHADER);
    // Start direkt auf dem aktuellen Zielwert, damit das Grading beim
    // Mounten nicht sichtbar einfadet; Wechsel danach dämpft useFrame.
    const gradeParams = currentColorGradeTarget();
    applyColorGradeParams(gradePass, gradeParams);
    gradePass.uniforms.uAspect.value =
      size.height > 0 ? size.width / size.height : 1;

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);
    composer.addPass(gradePass);

    return { composer, bloomPass, outputPass, gradePass, gradeParams, renderTarget };
    // `size` only seeds the initial bloom resolution; the resize effect
    // below keeps it in sync, so recreating the composer on resize (by
    // depending on `size`) would be wasteful.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, gl, scene, camera, isMobile, samples, resolutionScale]);

  useEffect(() => {
    if (!composerBundle) return;
    // Adaptive DPR (AdaptiveDprController) ändert nur viewport.dpr,
    // nicht die CSS-Größe. Ohne diese Synchronisation bliebe das
    // Composer-Render-Target auf der Start-PixelRatio und die
    // Absenkung würde im Bloom-Pfad die Szene gar nicht entlasten.
    composerBundle.composer.setPixelRatio(
      Math.min(viewportDpr, isMobile ? 1.25 : 1.75),
    );
    composerBundle.composer.setSize(size.width, size.height);
    composerBundle.bloomPass.resolution.set(
      Math.max(2, Math.floor(size.width * 0.5)),
      Math.max(2, Math.floor(size.height * 0.5)),
    );
    composerBundle.gradePass.uniforms.uAspect.value =
      size.height > 0 ? size.width / size.height : 1;
  }, [composerBundle, size.width, size.height, viewportDpr, isMobile]);

  useEffect(() => {
    if (!composerBundle) return;
    const bloom =
      currentArea === 'star-garden' ? BLOOM_STAR_GARDEN : BLOOM_DEFAULT;
    composerBundle.bloomPass.strength = bloom.strength;
    composerBundle.bloomPass.radius = bloom.radius;
    composerBundle.bloomPass.threshold = bloom.threshold;
  }, [composerBundle, currentArea]);

  useEffect(() => {
    return () => {
      if (!composerBundle) return;
      // composer.dispose() releases both internal render targets (the
      // one passed in becomes renderTarget1) and its copy pass; the
      // bloom/output passes own additional targets/materials and must
      // be disposed separately. RenderPass owns no GPU resources.
      composerBundle.composer.dispose();
      composerBundle.bloomPass.dispose();
      composerBundle.outputPass.dispose();
      composerBundle.gradePass.dispose();
    };
  }, [composerBundle]);

  useFrame((_, rawDelta) => {
    if (composerBundle) {
      // Grading-Ziel aus effektiver Tageszeit/Wetter (inkl. Foto-
      // Overrides) exponentiell annähern, damit Auto-Zyklus-Wechsel
      // weich überblenden statt zu springen.
      const delta = Math.min(rawDelta, 0.1);
      const blend = 1 - Math.exp(-delta * 1.8);
      writeCurrentColorGradeTarget(gradeTargetScratch);
      lerpColorGradeParamsInto(
        composerBundle.gradeParams,
        gradeTargetScratch,
        blend,
        composerBundle.gradeParams,
      );
      applyColorGradeParams(composerBundle.gradePass, composerBundle.gradeParams);
      composerBundle.composer.render();
    } else {
      // A useFrame subscriber with priority > 0 disables R3F's
      // automatic rendering, so the disabled-Bloom path (low quality /
      // software GL) must render the scene itself — otherwise nothing
      // would be drawn at all in that mode.
      gl.render(scene, camera);
    }
  }, 1);

  return null;
}
