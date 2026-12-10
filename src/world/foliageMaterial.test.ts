import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  applyFoliageShader,
  getSharedFoliageUniforms,
  softenBrightColor,
} from './foliageMaterial';

describe('softenBrightColor', () => {
  it('caps pure white to a warm off-white', () => {
    const softened = softenBrightColor('#ffffff');
    expect(softened.toLowerCase()).not.toBe('#ffffff');
    const color = new THREE.Color(softened);
    expect(Math.max(color.r, color.g, color.b)).toBeLessThanOrEqual(0.87);
    // Warm: Rot >= Grün >= Blau
    expect(color.r).toBeGreaterThanOrEqual(color.g);
    expect(color.g).toBeGreaterThanOrEqual(color.b);
  });

  it('caps near-white blossom colors but keeps saturated colors', () => {
    expect(softenBrightColor('#fffaf0').toLowerCase()).not.toBe('#fffaf0');
    expect(softenBrightColor('#e2543e')).toBe('#e2543e');
    expect(softenBrightColor('#5e914a')).toBe('#5e914a');
  });
});

describe('applyFoliageShader', () => {
  it('injects wind displacement and backlight translucency', () => {
    const material = new THREE.MeshStandardMaterial();
    applyFoliageShader(material, { windAmplitude: 0.05, translucency: 0.4 });
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <begin_vertex>\n#include <project_vertex>',
      fragmentShader: '#include <emissivemap_fragment>',
    };
    material.onBeforeCompile(
      shader as never,
      undefined as never,
    );
    expect(shader.vertexShader).toContain('uWindDir');
    expect(shader.vertexShader).toContain('foliageSway');
    expect(shader.fragmentShader).toContain('foliageBacklight');
    expect(shader.uniforms.uFoliageTime).toBe(
      getSharedFoliageUniforms().uFoliageTime,
    );
    material.dispose();
  });

  it('uses distinct program cache keys per option set', () => {
    const a = new THREE.MeshStandardMaterial();
    const b = new THREE.MeshStandardMaterial();
    applyFoliageShader(a, { windAmplitude: 0.02 });
    applyFoliageShader(b, { windAmplitude: 0.09 });
    expect(a.customProgramCacheKey()).not.toBe(b.customProgramCacheKey());
    a.dispose();
    b.dispose();
  });
});
