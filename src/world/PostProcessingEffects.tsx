/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import {
  resolveComposerPixelRatio,
  resolvePostAntialias,
} from '../core/graphics';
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
    uContrastPivot: { value: 0.5 },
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
    uniform float uContrastPivot;
    uniform float uAspect;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 color = texel.rgb;

      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luma), color, uSaturation);
      // Pivot unter 0,5 in der Nacht: Kontrast vertieft dann die
      // Schatten weniger stark, Materialdetails im Dunkeln bleiben
      // lesbar statt zu grauem Matsch zu zerfallen (colorGrading).
      color = (color - uContrastPivot) * uContrast + uContrastPivot;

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

/**
 * Output+Grade in einem Pass (nur Low-Kette: Grading ohne Bloom
 * und ohne SMAA). Repliziert den OutputPass exakt (ACES-Filmic
 * mit toneMappingExposure + sRGB-OETF aus den Three-Chunks,
 * RawShaderMaterial wie OutputPass) und wendet danach dieselbe
 * Grading-Mathematik wie COLOR_GRADE_SHADER an — Reihenfolge und
 * Formeln identisch, einziger Unterschied: kein HalfFloat-
 * Zwischenziel mehr (volle Float-Präzision statt ~3 Dezimalen).
 *
 * Warum: Mit getrennten Pässen alternieren beide Composer-
 * RenderTargets als Szenenziel (RenderPass schreibt in den
 * readBuffer, Output/Grade tauschen die Buffer), also mussten
 * beide MSAA + Depth tragen und das Grading las ein zusätzliches
 * Fullscreen-HalfFloat-Target. Gemerged (needsSwap=false)
 * rendert die Szene immer in dasselbe Target, der Final-Pass
 * geht direkt auf den Bildschirm, und das zweite Target braucht
 * weder MSAA noch Depth und wird nie beschrieben. High/Medium
 * (Bloom/SMAA-Kette) bleiben unverändert bei Output+Grade.
 */
const MERGED_OUTPUT_GRADE_VERTEX = /* glsl */ `
  precision highp float;
  uniform mat4 modelViewMatrix;
  uniform mat4 projectionMatrix;
  attribute vec3 position;
  attribute vec2 uv;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MERGED_OUTPUT_GRADE_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform float uVignetteStrength;
  uniform float uSaturation;
  uniform float uWarmth;
  uniform float uContrast;
  uniform float uContrastPivot;
  uniform float uAspect;
  #include <tonemapping_pars_fragment>
  #include <colorspace_pars_fragment>
  varying vec2 vUv;

  void main() {
    vec4 texel = texture2D(tDiffuse, vUv);
    // Wie OutputShader: erst Tone Mapping, dann sRGB-OETF.
    gl_FragColor = texel;
    #ifdef ACES_FILMIC_TONE_MAPPING
      gl_FragColor.rgb = ACESFilmicToneMapping(gl_FragColor.rgb);
    #endif
    #ifdef SRGB_TRANSFER
      gl_FragColor = sRGBTransferOETF(gl_FragColor);
    #endif
    // Danach identisches Grading wie COLOR_GRADE_SHADER.
    vec3 color = gl_FragColor.rgb;
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = mix(vec3(luma), color, uSaturation);
    color = (color - uContrastPivot) * uContrast + uContrastPivot;
    color.r *= 1.0 + 0.035 * uWarmth;
    color.g *= 1.0 + 0.01 * uWarmth;
    color.b *= 1.0 - 0.045 * uWarmth;
    float hiLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    if (hiLuma > 0.85) {
      float compressed = 0.85 + (hiLuma - 0.85) * 0.7;
      color *= compressed / hiLuma;
    }
    vec2 centered = (vUv - 0.5) * vec2(uAspect, 1.0);
    float dist = length(centered);
    float vignette = smoothstep(0.42, 1.02, dist);
    color *= 1.0 - uVignetteStrength * vignette;
    gl_FragColor = vec4(clamp(color, 0.0, 1.0), texel.a);
  }
`;

function applyColorGradeParams(
  gradePass: ShaderPass,
  params: ColorGradeParams,
): void {
  gradePass.uniforms.uVignetteStrength.value = params.vignetteStrength;
  gradePass.uniforms.uSaturation.value = params.saturation;
  gradePass.uniforms.uWarmth.value = params.warmth;
  gradePass.uniforms.uContrast.value = params.contrast;
  gradePass.uniforms.uContrastPivot.value = params.contrastPivot;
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
  contrastPivot: 0.5,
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
  /**
   * Bloom + Farbgrading aktiv. `false` = AA-only-Composer (nur
   * RenderPass + ggf. SMAA + OutputPass): für den Fall, dass in
   * derselben Sitzung auf „Sparsam" umgeschaltet wurde und der
   * Canvas ohne MSAA erstellt wurde (GardenCanvas).
   */
  bloom?: boolean;
  /**
   * Farbgrading-Pass. Default: wie `bloom`. Low-End-Profil setzt
   * bloom=false, grading=true (Grading ist ein Fullscreen-Quad,
   * Bloom sind fünf Mip-Blur-Stufen); AA-only („Sparsam" nach
   * Bloom-Start) setzt beides false.
   */
  grading?: boolean;
  /** MSAA-Samples des Render-Targets (Qualitätsprofil, core/graphics). */
  samples?: number;
  /** SMAA zusätzlich zum MSAA (Qualitätsprofil, nur high). */
  smaa?: boolean;
  /** Composer-Auflösungsskalierung (Qualitätsprofil). */
  resolutionScale?: number;
}

/**
 * Thresholded HDR Bloom pass for lanterns, fairy lights, stars, and crystal/diamond glow,
 * followed by OutputPass and a subtle color-grading ShaderPass (vignette,
 * saturation, warmth, contrast per time of day / weather, colorGrading.ts).
 * Skipped on software GL; in low quality it only runs as AA-only
 * composer when the canvas was created without MSAA (GardenCanvas).
 *
 * Antialiasing: the scene is rendered into this composer's render
 * target, so MSAA must come from the target's `samples`, not from
 * the canvas — canvas AA would only affect the final fullscreen
 * quad. GardenCanvas therefore disables canvas AA when Bloom is
 * active at startup. Sample counts come from the quality profile
 * (high: MSAA 4 + SMAA, medium/Android: MSAA 2, low AA-only:
 * MSAA 2); if the GPU supports fewer samples than the profile
 * asks for, SMAA takes over as fallback (resolvePostAntialias).
 * SMAA runs in linear space before the OutputPass, after Bloom so
 * glow edges are smoothed too. See docs/performance.md.
 */
export function PostProcessingEffects({
  enabled,
  isMobile,
  bloom = true,
  grading,
  samples,
  smaa,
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
    const scale = resolutionScale ?? 1;
    // Die Auflösungsskalierung muss in die PixelRatio des Composers
    // eingehen: Früher stand sie nur in der Startgröße des Render-
    // Targets und wurde sofort von setPixelRatio/setSize
    // überschrieben – wirkungslos (Mobil renderte faktisch mit
    // Skalierung 1, dafür aber ohne jedes AA).
    const pixelRatio = resolveComposerPixelRatio(
      gl.getPixelRatio(),
      isMobile,
      scale,
    );
    const width = Math.max(2, Math.floor(w * pixelRatio));
    const height = Math.max(2, Math.floor(h * pixelRatio));

    // GPU-Sample-Maximum für den AA-Plan (MSAA-Klemmung/SMAA-
    // Fallback). Schlägt die Abfrage fehl, gilt 0 → SMAA.
    let maxSamples: number;
    try {
      const context = gl.getContext();
      // three.js rendert nur noch WebGL2; MAX_SAMPLES existiert
      // nur dort, der Guard hält den Fallback (SMAA) offen.
      maxSamples =
        'MAX_SAMPLES' in context
          ? Number(context.getParameter(context.MAX_SAMPLES)) || 0
          : 0;
    } catch {
      maxSamples = 0;
    }
    const antialias = resolvePostAntialias(
      { postSamples: samples ?? 2, postSmaa: smaa ?? false },
      maxSamples,
    );

    let supportsHalfFloatRt: boolean;
    try {
      const glCtx = gl.getContext();
      if (!gl.capabilities.isWebGL2) {
        supportsHalfFloatRt = Boolean(
          glCtx.getExtension('EXT_color_buffer_half_float') ||
            glCtx.getExtension('OES_texture_half_float'),
        );
      } else {
        supportsHalfFloatRt = Boolean(
          glCtx.getExtension('EXT_color_buffer_float') ||
            glCtx.getExtension('EXT_color_buffer_half_float'),
        );
      }
    } catch {
      supportsHalfFloatRt = false;
    }

    try {
      const renderTarget = new THREE.WebGLRenderTarget(width, height, {
        type: supportsHalfFloatRt
          ? THREE.HalfFloatType
          : THREE.UnsignedByteType,
        samples: supportsHalfFloatRt ? antialias.msaaSamples : 0,
      });
      const composer = new EffectComposer(gl, renderTarget);
      composer.setPixelRatio(pixelRatio);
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
      const smaaPass = antialias.smaa ? new SMAAPass() : null;
      // Im AA-only-Modus (bloom=false) kein Grading: „Sparsam" soll
      // günstig bleiben, der Composer liefert dort nur das AA, das
      // der ohne MSAA erstellte Canvas nicht mehr liefern kann.
      const gradingEnabled = grading ?? bloom;
      // Output+Grade-Merge nur in der Low-Kette (Grading ohne
      // Bloom/SMAA) und nur mit der fest verdrahteten Ausgabe
      // (ACES + sRGB, GardenCanvas); sonst getrennte Pässe wie
      // bisher. Begründung am MERGED_OUTPUT_GRADE_FRAGMENT.
      const mergedOutputGrade =
        gradingEnabled &&
        !bloom &&
        !smaaPass &&
        gl.toneMapping === THREE.ACESFilmicToneMapping &&
        gl.outputColorSpace === THREE.SRGBColorSpace;
      const gradePass = gradingEnabled
        ? mergedOutputGrade
          ? new ShaderPass(
              new THREE.RawShaderMaterial({
                name: 'GardenMergedOutputGradeShader',
                defines: {
                  ACES_FILMIC_TONE_MAPPING: '',
                  SRGB_TRANSFER: '',
                },
                uniforms: {
                  tDiffuse: { value: null },
                  toneMappingExposure: { value: gl.toneMappingExposure },
                  uVignetteStrength: { value: 0 },
                  uSaturation: { value: 1 },
                  uWarmth: { value: 0 },
                  uContrast: { value: 1 },
                  uContrastPivot: { value: 0.5 },
                  uAspect: { value: 1 },
                },
                vertexShader: MERGED_OUTPUT_GRADE_VERTEX,
                fragmentShader: MERGED_OUTPUT_GRADE_FRAGMENT,
              }),
            )
          : new ShaderPass(COLOR_GRADE_SHADER)
        : null;
      // Start direkt auf dem aktuellen Zielwert, damit das Grading beim
      // Mounten nicht sichtbar einfadet; Wechsel danach dämpft useFrame.
      const gradeParams = currentColorGradeTarget();
      if (gradePass) {
        applyColorGradeParams(gradePass, gradeParams);
        gradePass.uniforms.uAspect.value =
          size.height > 0 ? size.width / size.height : 1;
      }

      composer.addPass(renderPass);
      if (bloom) composer.addPass(bloomPass);
      // SMAA arbeitet im linearen Raum und muss VOR dem OutputPass
      // laufen (Three-Doku); vorher stand es dahinter und seine
      // Edge-Threshold war im Display-Raum falsch kalibriert.
      if (smaaPass) composer.addPass(smaaPass);
      if (mergedOutputGrade && gradePass) {
        // Ein Final-Pass direkt auf den Bildschirm, kein
        // Buffer-Tausch: Die Szene rendert immer in denselben
        // readBuffer (renderTarget2-Klon mit MSAA+Depth), der
        // writeBuffer (renderTarget1) wird nie beschrieben und
        // braucht weder MSAA noch Depth.
        gradePass.needsSwap = false;
        composer.addPass(gradePass);
        composer.renderTarget1.samples = 0;
        composer.renderTarget1.depthBuffer = false;
        composer.renderTarget1.dispose();
      } else if (!bloom && !smaaPass && !gradePass) {
        // AA-only-Kette (Render + Output auf den Bildschirm):
        // ebenfalls kein Buffer-Tausch nötig, zweites Target
        // ohne MSAA/Depth.
        outputPass.needsSwap = false;
        composer.addPass(outputPass);
        composer.renderTarget1.samples = 0;
        composer.renderTarget1.depthBuffer = false;
        composer.renderTarget1.dispose();
      } else {
        composer.addPass(outputPass);
        if (gradePass) composer.addPass(gradePass);
      }

      return {
        composer,
        bloomPass,
        smaaPass,
        outputPass,
        gradePass,
        gradeParams,
        renderTarget,
      };
    } catch {
      return null;
    }
    // `size` only seeds the initial bloom resolution; the resize effect
    // below keeps it in sync, so recreating the composer on resize (by
    // depending on `size`) would be wasteful.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, gl, scene, camera, isMobile, bloom, grading, samples, smaa, resolutionScale]);

  useEffect(() => {
    if (!composerBundle) return;
    // Adaptive DPR (AdaptiveDprController) ändert nur viewport.dpr,
    // nicht die CSS-Größe. Ohne diese Synchronisation bliebe das
    // Composer-Render-Target auf der Start-PixelRatio und die
    // Absenkung würde im Bloom-Pfad die Szene gar nicht entlasten.
    composerBundle.composer.setPixelRatio(
      resolveComposerPixelRatio(
        viewportDpr,
        isMobile,
        resolutionScale ?? 1,
      ),
    );
    composerBundle.composer.setSize(size.width, size.height);
    composerBundle.bloomPass.resolution.set(
      Math.max(2, Math.floor(size.width * 0.5)),
      Math.max(2, Math.floor(size.height * 0.5)),
    );
    if (composerBundle.gradePass) {
      composerBundle.gradePass.uniforms.uAspect.value =
        size.height > 0 ? size.width / size.height : 1;
    }
  }, [
    composerBundle,
    size.width,
    size.height,
    viewportDpr,
    isMobile,
    resolutionScale,
  ]);

  useEffect(() => {
    if (!composerBundle) return;
    const calibration =
      currentArea === 'star-garden' ? BLOOM_STAR_GARDEN : BLOOM_DEFAULT;
    composerBundle.bloomPass.strength = calibration.strength;
    composerBundle.bloomPass.radius = calibration.radius;
    composerBundle.bloomPass.threshold = calibration.threshold;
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
      composerBundle.smaaPass?.dispose();
      composerBundle.outputPass.dispose();
      composerBundle.gradePass?.dispose();
    };
  }, [composerBundle]);

  useFrame((_, rawDelta) => {
    if (composerBundle) {
      // Grading-Ziel aus effektiver Tageszeit/Wetter (inkl. Foto-
      // Overrides) exponentiell annähern, damit Auto-Zyklus-Wechsel
      // weich überblenden statt zu springen.
      if (composerBundle.gradePass) {
        const delta = Math.min(rawDelta, 0.1);
        const blend = 1 - Math.exp(-delta * 1.8);
        writeCurrentColorGradeTarget(gradeTargetScratch);
        lerpColorGradeParamsInto(
          composerBundle.gradeParams,
          gradeTargetScratch,
          blend,
          composerBundle.gradeParams,
        );
        applyColorGradeParams(
          composerBundle.gradePass,
          composerBundle.gradeParams,
        );
        // Gemergter Output+Grade-Pass: Exposure wie OutputPass
        // jeden Frame vom Renderer übernehmen.
        const exposure = composerBundle.gradePass.uniforms.toneMappingExposure;
        if (exposure) exposure.value = gl.toneMappingExposure;
      }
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
