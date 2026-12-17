import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  createArmrestPlaidGeometry,
  createBirdhousePerchGeometry,
  createCarvedGuardianOwlGeometry,
  createCarvedUrnGeometry,
  createChamferedFencePostGeometry,
  createCompassMedallionGeometry,
  createCottageBirdhouseBodyGeometry,
  createCottageBirdhouseRoofGeometry,
  createCrystalLanternCradleGeometry,
  createDirectionalSignGeometry,
  createDriedHerbBundleGeometry,
  createFlaredTerracottaPotGeometry,
  createKettleBodyGeometry,
  createLanternCageAssemblyGeometry,
  createLanternPedestalGeometry,
  createPendantShadeGeometry,
  createPortalCorbelGeometry,
  createSandstoneColumnGeometry,
  createTeardropGeometry,
  createTurnedFinialGeometry,
  createTurnedKnobGeometry,
} from './detailGeometries';
import {
  createAquaticRibbonPlantGeometry,
  createBotanicalLotusFlowerGeometry,
  createCrownLeafSprayShellGeometry,
  createSculptedIvySprigGeometry,
  resolveCrownLobeLayout,
} from '../organicGeometries';

function bounds(geo: THREE.BufferGeometry) {
  geo.computeBoundingBox();
  return geo.boundingBox as THREE.Box3;
}

describe('detailGeometries (Rekonstruktion der Gemini-Importe)', () => {
  it('Basis-Origin-Geometrien sitzen auf y=0 und erreichen ihre Höhe', () => {
    for (const [geo, height] of [
      [createTurnedFinialGeometry(0.068, 0.26, 18), 0.26],
      [createKettleBodyGeometry(0.09, 0.14), 0.14],
      [createFlaredTerracottaPotGeometry(0.122, 0.084, 0.2), 0.2],
      [createLanternPedestalGeometry(0.12, 0.175, 0.15), 0.15],
      [createCarvedUrnGeometry(0.24, 0.62), 0.62],
      [createLanternCageAssemblyGeometry(0.095, 0.23), 0.23],
      [createSandstoneColumnGeometry(0.38), 0.38],
    ] as const) {
      const box = bounds(geo);
      expect(box.min.y).toBeGreaterThan(-0.005);
      expect(box.max.y).toBeCloseTo(height, 1);
      expect(geo.attributes.position.count).toBeGreaterThan(50);
    }
  });

  it('Pendelschirm hängt abwärts, Knopf zeigt +Z, Pfosten zentriert', () => {
    const shade = bounds(createPendantShadeGeometry(0.175, 0.16));
    expect(shade.max.y).toBeLessThan(0.005);
    expect(shade.min.y).toBeCloseTo(-0.16, 2);
    const knob = bounds(createTurnedKnobGeometry(0.019, 0.03));
    expect(knob.min.z).toBeGreaterThan(-0.005);
    expect(knob.max.z).toBeCloseTo(0.03, 2);
    const post = bounds(createChamferedFencePostGeometry(0.062, 0.74));
    expect(post.min.y).toBeCloseTo(-0.37, 2);
    expect(post.max.y).toBeCloseTo(0.37, 2);
  });

  it('Tropfen/Herb/Schild zentriert, Schildspitze +X', () => {
    const drop = bounds(createTeardropGeometry(0.032, 0.078, 8));
    expect(drop.min.y).toBeCloseTo(-0.039, 2);
    expect(drop.max.y).toBeCloseTo(0.039, 2);
    const herb = createDriedHerbBundleGeometry(0.068, 0.24);
    expect(herb.attributes.color).toBeTruthy();
    const sign = bounds(createDirectionalSignGeometry(0.46, 0.16));
    expect(sign.max.x).toBeGreaterThan(0.2);
  });

  it('Korbel erstreckt sich +X/−Y, Medaillon flach, Vogelhaus-Maße', () => {
    const corbel = bounds(createPortalCorbelGeometry());
    expect(corbel.min.x).toBeGreaterThan(-0.02);
    expect(corbel.max.x).toBeLessThan(0.35);
    expect(corbel.min.y).toBeGreaterThan(-0.35);
    expect(corbel.max.y).toBeLessThan(0.02);
    const medallion = bounds(createCompassMedallionGeometry(0.245));
    expect(medallion.max.y).toBeLessThan(0.05);
    const body = bounds(createCottageBirdhouseBodyGeometry());
    expect(body.max.z).toBeGreaterThan(0.11);
    expect(body.min.y).toBeGreaterThan(-0.16);
    const roof = bounds(createCottageBirdhouseRoofGeometry());
    expect(roof.max.y).toBeGreaterThan(0.24);
    const perch = bounds(createBirdhousePerchGeometry());
    expect(perch.max.z).toBeGreaterThan(0.08);
  });

  it('Wächter-Eule in absoluten Monument-Koordinaten', () => {
    const owl = bounds(createCarvedGuardianOwlGeometry());
    expect(owl.min.y).toBeGreaterThan(0.95);
    expect(owl.min.y).toBeLessThan(1.2);
    expect(owl.max.y).toBeGreaterThan(2.5);
    expect(owl.max.y).toBeLessThan(2.75);
    expect(Math.abs(owl.min.x)).toBeGreaterThan(0.4);
    expect(owl.max.z).toBeGreaterThan(0.2);
  });

  it('Kristall-Wiege umschließt den Kristall-Fuß', () => {
    const cradle = bounds(createCrystalLanternCradleGeometry(0.115));
    expect(cradle.max.x).toBeGreaterThan(0.1);
    expect(cradle.max.y).toBeGreaterThan(0.05);
  });

  it('Sessel-Plaid liegt sauber über der Armlehne ohne Clipping', () => {
    const plaid = createArmrestPlaidGeometry();
    const box = bounds(plaid);
    expect(box.min.x).toBeGreaterThan(-0.17);
    expect(box.max.x).toBeLessThan(0.29);
    expect(box.max.y).toBeGreaterThan(0.585);
    expect(box.min.z).toBeLessThan(-0.31);
    const pos = plaid.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const z = pos.getZ(i);
      // Abstand zur Armlehnenrolle (y=0.52, z=-0.25, r=0.06) muss >= 0.061 sein
      if (y >= 0.455) {
        expect(Math.hypot(y - 0.52, z + 0.25)).toBeGreaterThan(0.0605);
      }
      // Unterhalb der Rolle darf es nicht in die Armlehnenwand (z >= -0.30) ragen
      if (y < 0.46) {
        expect(z).toBeLessThan(-0.305);
      }
    }
  });
});

describe('rekonstruierte Organic-Exporte', () => {
  it('Blattspray-Karten liegen auf dem Kronen-Layout mit UV/Vertexfarben', () => {
    const lobes = resolveCrownLobeLayout(3, 'oak', 1.02);
    const geo = createCrownLeafSprayShellGeometry(lobes, 3, 46, 0.58);
    expect(geo.attributes.position.count).toBe(46 * 4);
    expect(geo.attributes.uv).toBeTruthy();
    expect(geo.attributes.color).toBeTruthy();
    const box = bounds(geo);
    expect(box.max.y).toBeGreaterThan(3);
  });

  it('Efeu zentriert mit Vertexfarben, Wasserpflanze Basis-Origin', () => {
    const ivy = createSculptedIvySprigGeometry(5, 0.22, '#f0b6c9');
    expect(ivy.attributes.color).toBeTruthy();
    const ivyBox = bounds(ivy);
    expect(ivyBox.max.x - ivyBox.min.x).toBeLessThan(0.75);
    const plant = bounds(createAquaticRibbonPlantGeometry(0.42, 7));
    expect(plant.min.y).toBeCloseTo(0, 3);
    expect(plant.max.y).toBeCloseTo(0.42, 2);
  });

  it('Lotus mit Vertexfarben und Ziel-Durchmesser', () => {
    const lotus = createBotanicalLotusFlowerGeometry('#ffffff', '#ffe285', 0.08);
    expect(lotus.attributes.color).toBeTruthy();
    const box = bounds(lotus);
    expect(box.max.x - box.min.x).toBeGreaterThan(0.1);
    expect(box.max.x - box.min.x).toBeLessThan(0.3);
  });
});
