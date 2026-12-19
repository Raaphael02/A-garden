import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

interface SternenpfadPostProcessingProps {
  enabled: boolean;
  isMobile: boolean;
}

/**
 * Kontrolliertes HDR-Bloom mit hoher Schwelle (1.08), damit ausschließlich
 * Blütenkerne, Sternschnuppen, Pfadkanten und Meilenstein-Akzente blühen.
 * Auf Software-GL wird der Composer übersprungen und direkt gerendert.
 */
export function SternenpfadPostProcessing({
  enabled,
  isMobile,
}: SternenpfadPostProcessingProps) {
  const { gl, scene, camera, size } = useThree();
  const viewportDpr = useThree((state) => state.viewport.dpr);

  const bundle = useMemo(() => {
    if (!enabled) return null;
    const rendererSize = gl.getSize(new THREE.Vector2());
    const w = Math.max(2, rendererSize.x || 390);
    const h = Math.max(2, rendererSize.y || 844);
    const pixelRatio = Math.min(gl.getPixelRatio(), isMobile ? 1.5 : 2);

    let samples = isMobile ? 2 : 4;
    try {
      const ctx = gl.getContext();
      if ('MAX_SAMPLES' in ctx) {
        const max = Number(ctx.getParameter(ctx.MAX_SAMPLES)) || 0;
        samples = Math.min(samples, max);
      } else {
        samples = 0;
      }
    } catch {
      samples = 0;
    }

    let supportsHalfFloatRt: boolean;
    try {
      const ctx = gl.getContext();
      if (!gl.capabilities.isWebGL2) {
        supportsHalfFloatRt = Boolean(
          ctx.getExtension('EXT_color_buffer_half_float') ||
            ctx.getExtension('OES_texture_half_float'),
        );
      } else {
        supportsHalfFloatRt = Boolean(
          ctx.getExtension('EXT_color_buffer_float') ||
            ctx.getExtension('EXT_color_buffer_half_float'),
        );
      }
    } catch {
      supportsHalfFloatRt = false;
    }

    try {
      const renderTarget = new THREE.WebGLRenderTarget(
        Math.max(2, Math.floor(w * pixelRatio)),
        Math.max(2, Math.floor(h * pixelRatio)),
        {
          type: supportsHalfFloatRt
            ? THREE.HalfFloatType
            : THREE.UnsignedByteType,
          samples: supportsHalfFloatRt ? samples : 0,
        },
      );

      const composer = new EffectComposer(gl, renderTarget);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(w, h);

      const renderPass = new RenderPass(scene, camera);
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(
          Math.max(2, Math.floor(w * 0.5)),
          Math.max(2, Math.floor(h * 0.5)),
        ),
        0.42,
        0.56,
        1.08,
      );
      const outputPass = new OutputPass();

      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(outputPass);

      return { composer, bloomPass, outputPass, renderTarget };
    } catch {
      return null;
    }
  }, [enabled, gl, scene, camera, isMobile]);

  useEffect(() => {
    if (!bundle) return;
    const ratio = Math.min(viewportDpr, isMobile ? 1.5 : 2);
    bundle.composer.setPixelRatio(ratio);
    bundle.composer.setSize(size.width, size.height);
    bundle.bloomPass.resolution.set(
      Math.max(2, Math.floor(size.width * 0.5)),
      Math.max(2, Math.floor(size.height * 0.5)),
    );
  }, [bundle, size.width, size.height, viewportDpr, isMobile]);

  useEffect(() => {
    return () => {
      if (!bundle) return;
      bundle.composer.dispose();
      bundle.bloomPass.dispose();
      bundle.outputPass.dispose();
      bundle.renderTarget.dispose();
    };
  }, [bundle]);

  useFrame(() => {
    if (bundle) {
      bundle.composer.render();
    } else {
      gl.render(scene, camera);
    }
  }, 1);

  return null;
}
