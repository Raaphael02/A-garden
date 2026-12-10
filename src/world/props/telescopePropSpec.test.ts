import { describe, expect, it } from 'vitest';
import {
  TELESCOPE_SPECS,
  telescopeEyepieceHeight,
  telescopePartList,
  telescopeTopHeight,
  telescopeTripodLegs,
  telescopeTubeRadiusAt,
  telescopeTubeRingPositions,
  telescopeTubeSegments,
  type TelescopeVariant,
} from './telescopePropSpec';

const VARIANTS = Object.keys(TELESCOPE_SPECS) as TelescopeVariant[];

describe('TELESCOPE_SPECS', () => {
  it('deckt alle vier Standorte ab', () => {
    expect(VARIANTS.sort()).toEqual(['attic', 'observatory', 'panorama', 'spyglass']);
  });

  it('Standflaeche bleibt innerhalb des bestehenden Kollisionsradius', () => {
    for (const variant of VARIANTS) {
      const spec = TELESCOPE_SPECS[variant];
      expect(spec.footprintRadius).toBeLessThan(spec.colliderRadius);
    }
  });

  it('Objektiv zeigt plausibel zum Himmel, Okular bleibt erreichbar', () => {
    for (const variant of VARIANTS) {
      const spec = TELESCOPE_SPECS[variant];
      // Sternen-Teleskope steil, Ausguck/Panorama flach ueber die Landschaft.
      expect(spec.elevationDeg).toBeGreaterThan(0);
      expect(spec.elevationDeg).toBeLessThan(45);
      expect(telescopeEyepieceHeight(spec)).toBeGreaterThan(0.45);
      expect(telescopeEyepieceHeight(spec)).toBeLessThan(spec.mountHeight);
      expect(telescopeTopHeight(spec)).toBeGreaterThan(spec.mountHeight);
    }
    expect(TELESCOPE_SPECS.observatory.elevationDeg).toBeGreaterThan(
      TELESCOPE_SPECS.spyglass.elevationDeg,
    );
  });
});

describe('telescopeTubeSegments', () => {
  it('Segmente schliessen lueckenlos und decken die Tubuslaenge ab', () => {
    for (const variant of VARIANTS) {
      const spec = TELESCOPE_SPECS[variant];
      const segments = telescopeTubeSegments(spec);
      expect(segments).toHaveLength(3);
      const total = segments.reduce((sum, segment) => sum + segment.length, 0);
      expect(total).toBeCloseTo(spec.tubeLength, 10);
      expect(segments[0].z - segments[0].length / 2).toBeCloseTo(-spec.tubeLength / 2, 10);
      expect(segments[2].z + segments[2].length / 2).toBeCloseTo(spec.tubeLength / 2, 10);
      for (let i = 1; i < segments.length; i++) {
        const prevEnd = segments[i - 1].z + segments[i - 1].length / 2;
        const nextStart = segments[i].z - segments[i].length / 2;
        expect(nextStart).toBeCloseTo(prevEnd, 10);
        // Radius an der Nahtstelle ist stetig.
        expect(segments[i].radiusRear).toBeCloseTo(segments[i - 1].radiusFront, 10);
      }
    }
  });

  it('Tubus verjuengt sich monoton zum Okular hin', () => {
    for (const variant of VARIANTS) {
      const spec = TELESCOPE_SPECS[variant];
      expect(spec.tubeRadiusFront).toBeGreaterThan(spec.tubeRadiusRear);
      const rear = telescopeTubeRadiusAt(spec, -spec.tubeLength / 2);
      const mid = telescopeTubeRadiusAt(spec, 0);
      const front = telescopeTubeRadiusAt(spec, spec.tubeLength / 2);
      expect(rear).toBeCloseTo(spec.tubeRadiusRear, 10);
      expect(front).toBeCloseTo(spec.tubeRadiusFront, 10);
      expect(mid).toBeGreaterThan(rear);
      expect(mid).toBeLessThan(front);
    }
  });

  it('Klemmringe liegen auf dem Tubus', () => {
    for (const variant of VARIANTS) {
      const spec = TELESCOPE_SPECS[variant];
      for (const ringZ of telescopeTubeRingPositions(spec)) {
        expect(Math.abs(ringZ)).toBeLessThan(spec.tubeLength / 2);
      }
    }
  });
});

describe('telescopeTripodLegs', () => {
  it('drei Fuesse auf dem Boden im 120-Grad-Raster auf der Standflaeche', () => {
    for (const variant of VARIANTS) {
      const spec = TELESCOPE_SPECS[variant];
      const legs = telescopeTripodLegs(spec);
      expect(legs).toHaveLength(3);
      for (const leg of legs) {
        expect(leg.foot[1]).toBe(0);
        expect(Math.hypot(leg.foot[0], leg.foot[2])).toBeCloseTo(spec.footprintRadius, 10);
        expect(leg.top[1]).toBeLessThan(spec.mountHeight);
        expect(leg.spreaderAnchor[1]).toBeGreaterThan(0);
        expect(leg.spreaderAnchor[1]).toBeLessThan(leg.top[1]);
      }
      // Ein Bein unter dem Okular (-Z), Blickrichtung +Z bleibt frei.
      expect(legs[0].foot[2]).toBeLessThan(0);
      expect(Math.abs(legs[0].foot[0])).toBeLessThan(1e-9);
    }
  });
});

describe('telescopePartList', () => {
  it('jede Variante hat die Kernbaugruppen', () => {
    const core = [
      'tripod-legs',
      'spreader-arms',
      'accessory-tray',
      'tube-segments',
      'dew-shield',
      'objective-lens',
      'tube-rings',
      'focuser',
      'focus-knobs',
      'eyepiece',
      'screws',
    ];
    for (const variant of VARIANTS) {
      const parts = telescopePartList(TELESCOPE_SPECS[variant]);
      for (const part of core) expect(parts).toContain(part);
    }
  });

  it('Montierungs- und Variantenteile sind korrekt zugeordnet', () => {
    expect(telescopePartList(TELESCOPE_SPECS.observatory)).toEqual(
      expect.arrayContaining(['polar-housing', 'counterweight', 'finder-scope', 'stone-plinth']),
    );
    expect(telescopePartList(TELESCOPE_SPECS.attic)).toEqual(
      expect.arrayContaining(['polar-housing', 'counterweight', 'finder-scope']),
    );
    expect(telescopePartList(TELESCOPE_SPECS.attic)).not.toContain('stone-plinth');
    expect(telescopePartList(TELESCOPE_SPECS.spyglass)).toEqual(
      expect.arrayContaining(['fork-arms', 'pivot-discs', 'finder-scope']),
    );
    expect(telescopePartList(TELESCOPE_SPECS.panorama)).toEqual(
      expect.arrayContaining(['fork-arms', 'pivot-discs', 'twin-bridge']),
    );
    expect(telescopePartList(TELESCOPE_SPECS.panorama)).not.toContain('finder-scope');
  });
});
