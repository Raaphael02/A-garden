/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { useGameStore } from '../state/useGameStore';

interface PostProcessingEffectsProps {
  enabled: boolean;
  isMobile: boolean;
}

/**
 * Thresholded HDR Bloom pass for lanterns, fairy lights, stars, and crystal/diamond glow.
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
}: PostProcessingEffectsProps) {
  const { gl, scene, camera, size } = useThree();
  const currentArea = useGameStore((state) => state.currentArea);

  const composerBundle = useMemo(() => {
    if (!enabled) return null;

    const rendererSize = gl.getSize(new THREE.Vector2());
    const w = Math.max(2, rendererSize.x || 800);
    const h = Math.max(2, rendererSize.y || 600);
    const scale = isMobile ? 0.72 : 1;
    const width = Math.max(2, Math.floor(w * scale));
    const height = Math.max(2, Math.floor(h * scale));

    const renderTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: isMobile ? 0 : 2,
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
      0.34,
      0.56,
      0.98,
    );
    const outputPass = new OutputPass();

    composer.addPass(renderPass);
    composer.addPass(bloomPass);
    composer.addPass(outputPass);

    return { composer, bloomPass, outputPass, renderTarget };
    // `size` only seeds the initial bloom resolution; the resize effect
    // below keeps it in sync, so recreating the composer on resize (by
    // depending on `size`) would be wasteful.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, gl, scene, camera, isMobile]);

  useEffect(() => {
    if (!composerBundle) return;
    composerBundle.composer.setSize(size.width, size.height);
    composerBundle.bloomPass.resolution.set(
      Math.max(2, Math.floor(size.width * 0.5)),
      Math.max(2, Math.floor(size.height * 0.5)),
    );
  }, [composerBundle, size.width, size.height]);

  useEffect(() => {
    if (!composerBundle) return;
    const isStarGarden = currentArea === 'star-garden';
    composerBundle.bloomPass.strength = isStarGarden ? 0.44 : 0.32;
    composerBundle.bloomPass.radius = isStarGarden ? 0.64 : 0.52;
    composerBundle.bloomPass.threshold = isStarGarden ? 0.9 : 0.98;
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
    };
  }, [composerBundle]);

  useFrame(() => {
    if (composerBundle) {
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
