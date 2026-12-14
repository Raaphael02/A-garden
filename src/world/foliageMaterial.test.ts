import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  applyFoliageShader,
  getSharedFoliageUniforms,
  resolveFoliageShaderParams,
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

describe('sky fill / parameter bounds (Teilbereich C)', () => {
  it('clamps translucency and sky fill to non-glowing ranges', () => {
    const params = resolveFoliageShaderParams({
      translucency: 5,
      skyFill: 5,
      windAmplitude: 5,
      hueVariation: -2,
    });
    expect(params.translucency).toBeLessThanOrEqual(0.75);
    expect(params.skyFill).toBeLessThanOrEqual(0.6);
    expect(params.amplitude).toBeLessThanOrEqual(0.12);
    expect(params.hueVariation).toBe(0);
    expect(resolveFoliageShaderParams().skyFill).toBeGreaterThan(0);
  });

  it('injects hemisphere sky/ground fill tied to sun intensity', () => {
    const material = new THREE.MeshStandardMaterial();
    applyFoliageShader(material, { skyFill: 0.4, hueVariation: 0.5 });
    const shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <begin_vertex>\n#include <project_vertex>',
      fragmentShader:
        '#include <color_fragment>\n#include <emissivemap_fragment>',
    };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain('foliageSkyTint');
    expect(shader.fragmentShader).toContain('foliageGroundTint');
    expect(shader.fragmentShader).toContain('uSunIntensity');
    const other = new THREE.MeshStandardMaterial();
    applyFoliageShader(other, { skyFill: 0.1, hueVariation: 0.5 });
    expect(material.customProgramCacheKey()).not.toBe(
      other.customProgramCacheKey(),
    );
    material.dispose();
    other.dispose();
  });
});
