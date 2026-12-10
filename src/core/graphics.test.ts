import { describe, expect, it } from 'vitest';
import { resolveGraphicsQualityProfile } from './graphics';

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
    expect(p.postSamples).toBeGreaterThan(0);
    expect(p.skyDetail).toBe(1);
  });

  it('keeps mobile reduced even with high quality on', () => {
    const p = resolveGraphicsQualityProfile(mobile, true);
    expect(p.tier).toBe('medium');
    expect(p.shadowMapSize).toBe(1024);
    expect(p.vegetationDensityScale).toBeLessThan(1);
    expect(p.postSamples).toBe(0);
    expect(p.postResolutionScale).toBeLessThan(1);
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
});
