import { describe, expect, it } from 'vitest';
import {
  resolveComposerPixelRatio,
  resolveGraphicsQualityProfile,
  resolvePostAntialias,
} from './graphics';

const desktop = { isMobile: false, isSoftwareGl: false, shadowMapSize: 2048 };
const mobile = { isMobile: true, isSoftwareGl: false, shadowMapSize: 1024 };
const software = { isMobile: false, isSoftwareGl: true, shadowMapSize: 512 };

describe('resolveGraphicsQualityProfile', () => {
  it('gives desktop + high quality the full profile', () => {
    const p = resolveGraphicsQualityProfile(desktop, true);
    expect(p.tier).toBe('high');
    expect(p.shadowMapSize).toBe(2048);
    expect(p.vegetationDensityScale).toBe(1);
    expect(p.grassBladesPerCluster).toBeGreaterThan(5);
    expect(p.postSamples).toBe(4);
    expect(p.postSmaa).toBe(true);
    expect(p.postResolutionScale).toBe(1);
    expect(p.skyDetail).toBe(1);
  });

  it('keeps mobile reduced even with high quality on', () => {
    const p = resolveGraphicsQualityProfile(mobile, true);
    expect(p.tier).toBe('medium');
    expect(p.shadowMapSize).toBe(1024);
    expect(p.vegetationDensityScale).toBeLessThan(1);
    // Paket B: Android bekommt echtes MSAA statt gar kein AA.
    expect(p.postSamples).toBe(2);
    expect(p.postSmaa).toBe(false);
    expect(p.postResolutionScale).toBeLessThan(1);
    expect(p.postResolutionScale).toBeGreaterThan(0.72);
  });

  it('gives every tier real antialiasing in the composer path', () => {
    // Kein Tier darf mehr mit samples=0 und ohne SMAA rendern
    // (das war die Treppchen-Ursache auf Android).
    for (const caps of [desktop, mobile]) {
      for (const highQuality of [true, false]) {
        const p = resolveGraphicsQualityProfile(caps, highQuality);
        expect(p.postSamples).toBeGreaterThanOrEqual(2);
      }
    }
    // Low = AA-only-Composer beim Umschalten auf „Sparsam".
    const low = resolveGraphicsQualityProfile(desktop, false);
    expect(low.postSamples).toBe(2);
    expect(low.postResolutionScale).toBe(1);
  });

  it('forces low for software GL and for the sparse setting', () => {
    expect(resolveGraphicsQualityProfile(software, true).tier).toBe('low');
    const sparse = resolveGraphicsQualityProfile(desktop, false);
    expect(sparse.tier).toBe('low');
    expect(sparse.shadowMapSize).toBeLessThanOrEqual(1024);
    expect(sparse.vegetationDensityScale).toBeLessThan(
      resolveGraphicsQualityProfile(mobile, true).vegetationDensityScale,
    );
  });

  it('softens shadows with tier without growing the shadow map', () => {
    const low = resolveGraphicsQualityProfile(desktop, false);
    const high = resolveGraphicsQualityProfile(desktop, true);
    expect(high.shadowRadius).toBeGreaterThan(low.shadowRadius);
    expect(high.shadowNormalBias).toBeGreaterThan(0);
    expect(high.shadowMapSize).toBe(desktop.shadowMapSize);
  });

  it('uses a tighter, character-following shadow frustum than the old +-20m', () => {
    for (const caps of [desktop, mobile, software]) {
      const p = resolveGraphicsQualityProfile(caps, true);
      expect(p.shadowCameraExtent).toBeLessThan(20);
      expect(p.shadowCameraExtent).toBeGreaterThanOrEqual(14);
    }
    // Mobile texels get finer without a bigger map.
    const m = resolveGraphicsQualityProfile(mobile, true);
    expect((2 * m.shadowCameraExtent) / m.shadowMapSize).toBeLessThan(
      40 / 1024,
    );
  });

  it('strengthens contact shadows where real shadows are absent', () => {
    const low = resolveGraphicsQualityProfile(desktop, false);
    const medium = resolveGraphicsQualityProfile(mobile, true);
    const high = resolveGraphicsQualityProfile(desktop, true);
    expect(low.contactShadowOpacity).toBeGreaterThan(medium.contactShadowOpacity);
    expect(medium.contactShadowOpacity).toBeGreaterThan(high.contactShadowOpacity);
    expect(high.contactShadowOpacity).toBeGreaterThan(0.15);
    expect(low.contactShadowOpacity).toBeLessThan(0.55);
  });
});

describe('texture anisotropy per tier (Paket C)', () => {
  it('16 high / 8 medium (mobile) / 4 low', () => {
    expect(resolveGraphicsQualityProfile(desktop, true).textureAnisotropy).toBe(16);
    expect(resolveGraphicsQualityProfile(mobile, true).textureAnisotropy).toBe(8);
    expect(resolveGraphicsQualityProfile(software, true).textureAnisotropy).toBe(4);
    expect(resolveGraphicsQualityProfile(desktop, false).textureAnisotropy).toBe(4);
  });
});

describe('resolvePostAntialias', () => {
  const high = resolveGraphicsQualityProfile(desktop, true);
  const medium = resolveGraphicsQualityProfile(mobile, true);
  const low = resolveGraphicsQualityProfile(desktop, false);

  it('uses MSAA 4 + SMAA on desktop/high when the GPU allows it', () => {
    expect(resolvePostAntialias(high, 8)).toEqual({
      msaaSamples: 4,
      smaa: true,
    });
    expect(resolvePostAntialias(high, 4)).toEqual({
      msaaSamples: 4,
      smaa: true,
    });
  });

  it('uses MSAA 2 without SMAA on mobile/medium', () => {
    expect(resolvePostAntialias(medium, 4)).toEqual({
      msaaSamples: 2,
      smaa: false,
    });
    expect(resolvePostAntialias(low, 4)).toEqual({
      msaaSamples: 2,
      smaa: false,
    });
  });

  it('clamps MSAA to the GPU maximum instead of exceeding it', () => {
    expect(resolvePostAntialias(high, 2).msaaSamples).toBe(2);
    expect(resolvePostAntialias(medium, 2).msaaSamples).toBe(2);
  });

  it('falls back to SMAA when the GPU cannot do MSAA', () => {
    for (const maxSamples of [0, 1, -1, Number.NaN]) {
      const plan = resolvePostAntialias(medium, maxSamples);
      expect(plan.msaaSamples).toBeLessThan(2);
      expect(plan.smaa).toBe(true);
    }
  });
});

describe('resolveComposerPixelRatio', () => {
  it('applies the resolution scale instead of dropping it', () => {
    // Mobil: DPR-Deckel 1,5 × Skalierung 0,85 ≈ bisherige
    // effektive Auflösung 1,25–1,28, jetzt aber mit MSAA 2.
    expect(resolveComposerPixelRatio(2.96, true, 0.85)).toBeCloseTo(1.275);
    expect(resolveComposerPixelRatio(1.2, true, 0.85)).toBeCloseTo(1.02);
  });

  it('caps desktop at 1.75 and keeps full scale on high', () => {
    expect(resolveComposerPixelRatio(2, false, 1)).toBeCloseTo(1.75);
    expect(resolveComposerPixelRatio(1, false, 1)).toBeCloseTo(1);
  });

  it('follows the adaptive DPR below the cap', () => {
    expect(resolveComposerPixelRatio(0.9, true, 0.85)).toBeCloseTo(0.765);
    expect(resolveComposerPixelRatio(1.26, false, 1)).toBeCloseTo(1.26);
  });

  it('treats invalid inputs as neutral', () => {
    expect(resolveComposerPixelRatio(Number.NaN, false, 1)).toBe(1);
    expect(resolveComposerPixelRatio(1.5, false, Number.NaN)).toBeCloseTo(1.5);
  });
});
