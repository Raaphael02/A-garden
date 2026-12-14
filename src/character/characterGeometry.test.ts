import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  FACE,
  FOREARM_LENGTH,
  UPPER_ARM_LENGTH,
  createBootCuffGeometry,
  createBootSoleGeometry,
  createBootUpperGeometry,
  createButtonGeometry,
  createCalfGeometry,
  createCardiganPlacketGeometry,
  createCheekBlushGeometry,
  createCorneaDomeGeometry,
  createEyeScleraGeometry,
  createForearmSleeveGeometry,
  createFringeLockGeometry,
  createHairBunBraidGeometry,
  createHairCapGeometry,
  createHairStrandGeometry,
  createHatBandGeometry,
  createHatBrimGeometry,
  createHeadGeometry,
  createIrisGeometry,
  createLipGeometry,
  createLowerEyelashGeometry,
  createNoseGeometry,
  createPalmGeometry,
  createPetalGeometry,
  createRibbonKnotGeometry,
  createSkirtGeometry,
  createSleeveCuffGeometry,
  createTaperedLimbGeometry,
  createTempleCurlGeometry,
  createTorsoGeometry,
  createHatCrownGeometry,
  createUpperArmSleeveGeometry,
} from './characterGeometry';
import { CHARACTER_COLLIDER_RADIUS, HEAD_SCALE } from './characterGait';

function bounds(geo: THREE.BufferGeometry): THREE.Box3 {
  geo.computeBoundingBox();
  return geo.boundingBox as THREE.Box3;
}

describe('Kopf/Haar', () => {
  it('Kopf ist höher als breit und schmaler als die alte Kugel', () => {
    const b = bounds(createHeadGeometry());
    const size = b.getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(size.x);
    expect(size.x).toBeLessThan(0.28);
    expect(size.y).toBeGreaterThan(0.27);
    expect(size.y).toBeLessThan(0.31);
  });

  it('Haarkappe verdeckt die Augenpartie nicht mehr', () => {
    // Augen relativ zum Kappenzentrum: x ±0,05, y -0,026, z +0,14
    // (Kappe sitzt bei Kopfzentrum + (0, 0,03, -0,022), Augen bei
    // Kopfzentrum + (±0,05, 0,004, 0,118)). Kein Haarvertex darf in
    // diesem Fenster vor z = 0,125 liegen.
    const geo = createHairCapGeometry();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    let maxZ = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = Math.abs(pos.getX(i));
      const y = pos.getY(i);
      if (x > 0.02 && x < 0.085 && y > -0.06 && y < 0.01) {
        maxZ = Math.max(maxZ, pos.getZ(i));
      }
    }
    expect(maxZ).toBeLessThan(0.125);
  });

  it('Haarsträhnen verjüngen sich zur Spitze', () => {
    const geo = createHairStrandGeometry(1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    let topSpread = 0;
    let tipSpread = 0;
    for (let i = 0; i < pos.count; i++) {
      const t = uv.getX(i);
      if (t < 0.05) topSpread = Math.max(topSpread, Math.abs(pos.getX(i) - 0.098));
      if (t > 0.95) tipSpread = Math.max(tipSpread, Math.abs(pos.getX(i) - 0.118));
    }
    expect(tipSpread).toBeLessThan(topSpread * 0.6);
  });
});

describe('Körper/Kleidung', () => {
  it('Torso bleibt innerhalb des Kollisionsradius', () => {
    const b = bounds(createTorsoGeometry());
    expect(Math.max(Math.abs(b.min.x), Math.abs(b.max.x))).toBeLessThan(
      CHARACTER_COLLIDER_RADIUS,
    );
    expect(b.max.y - b.min.y).toBeGreaterThan(0.4);
  });

  it('Rocksaum hat Falten und bleibt im Kollisionsradius', () => {
    const geo = createSkirtGeometry(0.128, 0.242, 0.32);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    let minHemR = Infinity;
    let maxHemR = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < -0.15) {
        const r = Math.hypot(pos.getX(i), pos.getZ(i));
        minHemR = Math.min(minHemR, r);
        maxHemR = Math.max(maxHemR, r);
      }
    }
    // Faltenwurf: Saumradius variiert sichtbar (kein Kegel).
    expect(maxHemR - minHemR).toBeGreaterThan(0.015);
    expect(maxHemR).toBeLessThan(CHARACTER_COLLIDER_RADIUS);
  });

  it('Hutkrempe ragt mit Kopfskalierung nicht über den Collider', () => {
    const b = bounds(createHatBrimGeometry());
    const maxR = Math.max(Math.abs(b.min.x), Math.abs(b.max.x));
    // Früher 0,295 > 0,28: Krempe schnitt in Wände, bevor die
    // Kollision griff. Mit HEAD_SCALE bleibt sie darunter.
    expect(maxR * HEAD_SCALE).toBeLessThan(CHARACTER_COLLIDER_RADIUS);
  });
});

describe('Gliedmaßen/Stiefel', () => {
  it('verjüngtes Bein: Länge exakt, unten schmaler als oben', () => {
    const geo = createTaperedLimbGeometry(0.24, 0.062, 0.056, 0.044);
    const b = bounds(geo);
    expect(b.max.y).toBeLessThanOrEqual(0.013);
    expect(b.min.y).toBeCloseTo(-0.24, 3);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    let topR = 0;
    let bottomR = 0;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (pos.getY(i) > -0.03) topR = Math.max(topR, r);
      if (pos.getY(i) < -0.21) bottomR = Math.max(bottomR, r);
    }
    expect(bottomR).toBeLessThan(topR);
  });

  it('Sohlenunterkante ist definiert (kein Einsinken wie Kapselstiefel)', () => {
    const b = bounds(createBootSoleGeometry());
    // Unterkante -0,0105..-0,0075: mit Platzierung Fußgelenk 0,035
    // und Sohlenoffset -0,0265 endet die Sohle bei ~0 (Boden).
    expect(b.min.y).toBeGreaterThan(-0.011);
    expect(b.min.y).toBeLessThan(-0.007);
    expect(0.035 - 0.0265 + b.min.y).toBeGreaterThan(-0.003);
    expect(0.035 - 0.0265 + b.min.y).toBeLessThan(0.002);
    // Zehenfeder: vordere Unterkante höher als Ferse.
    const geo = createBootSoleGeometry();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    let toeMinY = Infinity;
    let heelMinY = Infinity;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getZ(i) > 0.06) toeMinY = Math.min(toeMinY, pos.getY(i));
      if (pos.getZ(i) < -0.06) heelMinY = Math.min(heelMinY, pos.getY(i));
    }
    expect(toeMinY).toBeGreaterThan(heelMinY);
  });

  it('Handfläche ist flach und länglich (keine Kugelhand)', () => {
    const b = bounds(createPalmGeometry());
    const size = b.getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(size.x);
    expect(size.z).toBeLessThan(size.x * 0.75);
  });
});

/** Maximaler Achsabstand der Vertices in einem y-Fenster. */
function radiusNearY(
  geo: THREE.BufferGeometry,
  yMin: number,
  yMax: number,
): number {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  let maxR = 0;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y >= yMin && y <= yMax) {
      maxR = Math.max(maxR, Math.hypot(pos.getX(i), pos.getZ(i)));
    }
  }
  return maxR;
}

describe('Ärmel/Schultern (Paket A: keine Kugelgelenke)', () => {
  it('Schulterkappe ist Teil des Ärmels und läuft in den Torso', () => {
    for (const side of [-1, 1] as const) {
      const b = bounds(createUpperArmSleeveGeometry(side));
      // Medialer Ausläufer weit innerhalb der Torsoflanke
      // (Pivot |x| 0,172, Torsoflanke ~0,155): kein Spalt, den
      // eine Kugel überbrücken müsste.
      const medialReach = side > 0 ? -b.min.x : b.max.x;
      expect(medialReach).toBeGreaterThan(0.07);
      // Kappe steigt medial zur Schulterlinie an ...
      expect(b.max.y).toBeGreaterThan(0.05);
      // ... bleibt lateral aber eine Deltamuskel-Silhouette
      // (früher Kugel r 0,052 um den Pivot).
      const lateralReach = side > 0 ? b.max.x : -b.min.x;
      expect(lateralReach).toBeGreaterThan(0.045);
      expect(lateralReach).toBeLessThan(0.06);
      expect(b.min.y).toBeLessThan(-UPPER_ARM_LENGTH);
    }
  });

  it('Ärmelradius verläuft stetig (keine Nahtstufe zur Kugel)', () => {
    // Ringradien (um den jeweiligen Ringmittelpunkt) dürfen von
    // Station zu Station nur sanft variieren.
    const geo = createUpperArmSleeveGeometry(1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const rings = new Map<number, Array<[number, number]>>();
    for (let i = 0; i < pos.count; i++) {
      const y = Math.round(pos.getY(i) * 1000);
      const ring = rings.get(y) ?? [];
      ring.push([pos.getX(i), pos.getZ(i)]);
      rings.set(y, ring);
    }
    const radii = [...rings.entries()]
      .filter(([, ring]) => ring.length > 8) // Endkappen-Pole auslassen
      .sort((a, b) => b[0] - a[0])
      .map(([, ring]) => {
        const cx = ring.reduce((sum, [x]) => sum + x, 0) / ring.length;
        const cz = ring.reduce((sum, [, z]) => sum + z, 0) / ring.length;
        return Math.max(
          ...ring.map(([x, z]) => Math.hypot(x - cx, z - cz)),
        );
      });
    expect(radii.length).toBeGreaterThan(8);
    for (let i = 1; i < radii.length; i++) {
      expect(Math.abs(radii[i] - radii[i - 1])).toBeLessThan(0.012);
    }
  });

  it('Ober-/Unterarm haben am Ellbogen denselben Querschnitt', () => {
    const upper = createUpperArmSleeveGeometry(1);
    const fore = createForearmSleeveGeometry(1);
    const upperR = radiusNearY(
      upper,
      -UPPER_ARM_LENGTH - 0.002,
      -UPPER_ARM_LENGTH + 0.006,
    );
    const foreR = radiusNearY(fore, -0.016, -0.004);
    expect(Math.abs(upperR - foreR)).toBeLessThan(0.004);
    // Unterarm überlappt oberhalb des Pivots (Ellbogenpunkt bei
    // Beugung) und verjüngt sich dort statt Kugel.
    const fb = bounds(fore);
    expect(fb.max.y).toBeGreaterThan(0.04);
    expect(radiusNearY(fore, 0.04, 0.06)).toBeLessThan(0.02);
    expect(fb.min.y).toBeLessThan(-FOREARM_LENGTH);
    // Handgelenk schmaler als Ellbogen.
    expect(radiusNearY(fore, -FOREARM_LENGTH, -0.135)).toBeLessThan(
      foreR - 0.006,
    );
  });

  it('Bündchen setzt den Unterarm fort und ist gerippt', () => {
    const cuff = createSleeveCuffGeometry();
    const b = bounds(cuff);
    // Überlappt den Unterarm (bis -0,145) und endet am Handgelenk.
    expect(b.max.y).toBeGreaterThan(-0.115);
    expect(b.min.y).toBeLessThan(-0.145);
    const pos = cuff.attributes.position as THREE.BufferAttribute;
    let minR = Infinity;
    let maxR = 0;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getY(i) + 0.133) < 0.002) {
        const r = Math.hypot(pos.getX(i), pos.getZ(i));
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);
      }
    }
    expect(maxR - minR).toBeGreaterThan(0.0008); // Rippen
    expect(maxR).toBeGreaterThan(0.029); // leicht ausgestellt
  });

  it('Torsoflanken weiten sich auf Schulterhöhe in den Ärmel', () => {
    const torso = createTorsoGeometry();
    const pos = torso.attributes.position as THREE.BufferAttribute;
    let shoulderX = 0;
    let waistX = 0;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i); // Torso-lokal, Schulterpivot ~+0,09
      if (Math.abs(y - 0.09) < 0.03) {
        shoulderX = Math.max(shoulderX, Math.abs(pos.getX(i)));
      }
      if (Math.abs(y + 0.1) < 0.03) {
        waistX = Math.max(waistX, Math.abs(pos.getX(i)));
      }
    }
    // Früher endete der Torso bei ~0,14 (Lücke zum Armpivot 0,172).
    expect(shoulderX).toBeGreaterThan(0.15);
    expect(shoulderX).toBeLessThan(CHARACTER_COLLIDER_RADIUS);
    expect(shoulderX).toBeGreaterThan(waistX + 0.015);
  });

  it('keine separaten Schulter-/Ellbogen-/Kniekugeln im JSX', () => {
    const src = readFileSync(
      'src/character/GardenCharacter3D.tsx',
      'utf8',
    );
    expect(src).not.toContain('sphereGeometry args={[0.052');
    expect(src).not.toContain('sphereGeometry args={[0.037');
    expect(src).not.toContain('sphereGeometry args={[0.047');
    expect(src).toContain('createUpperArmSleeveGeometry');
    expect(src).toContain('createForearmSleeveGeometry');
  });

  it('Unterschenkel: Kniepartie integriert, Knöchel schmaler', () => {
    const calf = createCalfGeometry(0.225);
    const b = bounds(calf);
    expect(b.max.y).toBeGreaterThan(0.04); // Überlappung im Oberschenkel
    const kneeR = radiusNearY(calf, -0.01, 0.01);
    expect(kneeR).toBeGreaterThan(0.04);
    expect(kneeR).toBeLessThan(0.052);
    expect(radiusNearY(calf, -0.225, -0.21)).toBeLessThan(kneeR - 0.01);
  });
});

describe('Gesicht (Paket A: feinere Proportionen)', () => {
  it('Auge ist mandelförmig, Iris natürlich proportioniert', () => {
    const b = bounds(createEyeScleraGeometry());
    const size = b.getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(FACE.eyeWidth, 3);
    expect(size.y).toBeCloseTo(FACE.eyeHeight, 3);
    expect(size.x).toBeGreaterThan(size.y * 1.5);
    expect(size.z).toBeLessThan(0.016); // flach in der Höhle
    // Iris ~45 % der Augenbreite (früher 64 % = starr/puppenhaft).
    const irisRatio = (FACE.irisRadius * 2) / FACE.eyeWidth;
    expect(irisRatio).toBeGreaterThan(0.38);
    expect(irisRatio).toBeLessThan(0.52);
    // Augenabstand ~ eine Augenbreite zwischen den Innenwinkeln.
    const innerGap = FACE.eyeX * 2 - FACE.eyeWidth;
    expect(innerGap).toBeGreaterThan(FACE.eyeWidth * 1.2);
    expect(innerGap).toBeLessThan(FACE.eyeWidth * 1.9);
  });

  it('Gesichtsvertikale: Braue > Auge > Nasenspitze > Mund', () => {
    expect(FACE.browY).toBeGreaterThan(FACE.eyeY + 0.02);
    expect(FACE.eyeY).toBeGreaterThan(FACE.noseTipY + 0.02);
    expect(FACE.noseTipY).toBeGreaterThan(FACE.mouthY + 0.025);
    // Nasenspitze ist der vorderste Punkt, Mund dahinter.
    expect(FACE.noseTipZ).toBeGreaterThan(FACE.mouthZ + 0.02);
    const nose = bounds(createNoseGeometry());
    expect(nose.max.z).toBeCloseTo(FACE.noseTipZ, 2);
    expect(nose.max.x - nose.min.x).toBeLessThan(0.036);
    expect(nose.min.y).toBeGreaterThan(FACE.mouthY + 0.012);
  });

  it('Lippen folgen der Mundbreite und verjüngen zu den Winkeln', () => {
    for (const upper of [true, false]) {
      const b = bounds(createLipGeometry(upper));
      const size = b.getSize(new THREE.Vector3());
      expect(size.x).toBeGreaterThan(FACE.mouthWidth * 0.92);
      expect(size.x).toBeLessThan(FACE.mouthWidth * 1.12);
      expect(size.y).toBeLessThan(0.014);
    }
  });

  it('Pony-Schwung bleibt über Braue/Auge frei', () => {
    for (const side of [-1, 1] as const) {
      const geo = createFringeLockGeometry(side);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      // Über der Braue (x ~±0,05) darf kein Haar unter y 0,185
      // hängen (Braue bei 0,163, Auge bei 0,134).
      let minY = Infinity;
      for (let i = 0; i < pos.count; i++) {
        if (Math.abs(Math.abs(pos.getX(i)) - 0.05) < 0.02) {
          minY = Math.min(minY, pos.getY(i));
        }
      }
      expect(minY).toBeGreaterThan(FACE.browY + 0.02);
    }
  });
});

describe('Hut/Rock-Details (Paket A)', () => {
  it('Hutband folgt der Kronenform', () => {
    const b = bounds(createHatBandGeometry());
    const size = b.getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(0.29);
    expect(size.x).toBeLessThan(0.33);
    expect(size.y).toBeGreaterThan(0.035);
    expect(size.y).toBeLessThan(0.055);
  });

  it('Blütenblatt ist spitz zulaufend statt Kugel', () => {
    const b = bounds(createPetalGeometry());
    const size = b.getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(size.y * 1.6);
    expect(size.z).toBeLessThan(size.y);
  });

  it('Rock: Bundfältchen und elliptische Form', () => {
    const geo = createSkirtGeometry(0.128, 0.242, 0.3);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    let minTopR = Infinity;
    let maxTopR = 0;
    let maxX = 0;
    let maxZ = 0;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (y > 0.14) {
        minTopR = Math.min(minTopR, r);
        maxTopR = Math.max(maxTopR, r);
      }
      if (y < -0.14) {
        maxX = Math.max(maxX, Math.abs(pos.getX(i)));
        maxZ = Math.max(maxZ, Math.abs(pos.getZ(i)));
      }
    }
    expect(maxTopR - minTopR).toBeGreaterThan(0.002); // Fältchen
    expect(maxZ).toBeLessThan(maxX); // vorn/hinten flacher
  });
});

describe('Detail-Upgrade (Schritt 4: Stiefel, Auge, Kleidung, Haar)', () => {
  it('Stiefel-Oberschuh ist ein zusammenhängendes Loft und bleibt über dem Boden', () => {
    const upper = createBootUpperGeometry();
    const b = bounds(upper);
    // Unterkante bündig auf der Sohle (-0,0265 + 0,007), ragt nicht unter y = -0,025.
    expect(b.min.y).toBeGreaterThan(-0.025);
    expect(b.min.y).toBeLessThan(-0.015);
    expect(b.max.y).toBeGreaterThan(0.09);
    expect(b.max.z).toBeGreaterThan(0.09); // Zehenbox vorn
    expect(b.min.z).toBeLessThan(-0.04); // Ferse hinten
    const cuff = bounds(createBootCuffGeometry());
    expect(cuff.max.x - cuff.min.x).toBeGreaterThan(0.09);
  });

  it('Iris hat zentrierte Polar-UVs und eine eigene Hornhaut-Linse', () => {
    const iris = createIrisGeometry();
    const uv = iris.attributes.uv as THREE.BufferAttribute;
    let sumU = 0;
    let sumV = 0;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      expect(u).toBeGreaterThan(0);
      expect(u).toBeLessThan(1);
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(1);
      sumU += u;
      sumV += v;
    }
    expect(sumU / uv.count).toBeCloseTo(0.5, 1);
    expect(sumV / uv.count).toBeCloseTo(0.5, 1);
    const cornea = bounds(createCorneaDomeGeometry());
    expect(cornea.max.x - cornea.min.x).toBeGreaterThan(FACE.irisRadius * 2);
    const lowerLash = bounds(createLowerEyelashGeometry());
    expect(lowerLash.min.y).toBeLessThan(0);
  });

  it('Strickjacken-Blende, Knopf, Wangen-Patch und Zopf-Elemente sind modelliert', () => {
    for (const side of [-1, 1] as const) {
      const placket = bounds(createCardiganPlacketGeometry(side));
      expect(placket.max.y - placket.min.y).toBeGreaterThan(0.19);
      const curl = bounds(createTempleCurlGeometry(side));
      expect(curl.max.y - curl.min.y).toBeGreaterThan(0.09);
    }
    const button = bounds(createButtonGeometry());
    expect(button.max.z - button.min.z).toBeLessThan(0.01);
    const blush = bounds(createCheekBlushGeometry());
    expect(blush.max.z - blush.min.z).toBeLessThan(0.008);
    const braid = bounds(createHairBunBraidGeometry(0.05, 0.014));
    expect(braid.max.x - braid.min.x).toBeGreaterThan(0.11);
    const knot = bounds(createRibbonKnotGeometry());
    expect(knot.max.x - knot.min.x).toBeLessThan(0.028);
  });

  it('keine alten Stiefel-/Augen-/Nasen-/Wangen-Kugeln mehr im JSX', () => {
    const src = readFileSync('src/character/GardenCharacter3D.tsx', 'utf8');
    expect(src).not.toContain('sphereGeometry args={[0.042, 22, 16]}');
    expect(src).not.toContain('sphereGeometry args={[0.0042, 10, 8]}');
    expect(src).not.toContain('sphereGeometry args={[0.019, 16, 12]}');
    expect(src).not.toContain('sphereGeometry args={[0.0022, 10, 8]}');
    expect(src).toContain('createBootUpperGeometry');
    expect(src).toContain('createCorneaDomeGeometry');
    expect(src).toContain('createCardiganPlacketGeometry');
  });
});

describe('Naht-Normalen / Sohle / Hutprofil (Teilbereich C)', () => {
  function seamNormalMismatch(geo: THREE.BufferGeometry): number {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const normal = geo.attributes.normal as THREE.BufferAttribute;
    const byPos = new Map<string, [number, number, number]>();
    let maxMismatch = 0;
    for (let i = 0; i < pos.count; i++) {
      const key = [pos.getX(i), pos.getY(i), pos.getZ(i)]
        .map((v) => v.toFixed(6))
        .join(',');
      const n: [number, number, number] = [
        normal.getX(i),
        normal.getY(i),
        normal.getZ(i),
      ];
      const seen = byPos.get(key);
      if (seen) {
        const dot = n[0] * seen[0] + n[1] * seen[1] + n[2] * seen[2];
        maxMismatch = Math.max(maxMismatch, 1 - dot);
      } else {
        byPos.set(key, n);
      }
    }
    return maxMismatch;
  }

  it('UV-Naht hat keine Schattierungskante mehr (Ärmel/Rock/Hut/Kopf)', () => {
    const geos = [
      createUpperArmSleeveGeometry(1),
      createForearmSleeveGeometry(-1),
      createSkirtGeometry(0.13, 0.24, 0.34),
      createHatBrimGeometry(),
      createHatCrownGeometry(),
      createHeadGeometry(),
    ];
    for (const geo of geos) {
      expect(seamNormalMismatch(geo)).toBeLessThan(1e-6);
      geo.dispose();
    }
  });

  it('Sohlenunterkante endet exakt auf dem Boden (kein 2-mm-Einsinken)', () => {
    const b = bounds(createBootSoleGeometry());
    // Fußgelenk 0,035 + Sohlenoffset -0,0265 + Unterkante = 0
    expect(0.035 - 0.0265 + b.min.y).toBeCloseTo(0, 3);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.0086);
  });

  it('Hutprofil ist dicht abgetastet, Maße bleiben erhalten', () => {
    const brim = createHatBrimGeometry();
    const crown = createHatCrownGeometry();
    // Vorher 7 Profilpunkte × 48/40 Segmente, jetzt Spline-Profil
    expect(brim.attributes.position.count).toBeGreaterThan(1200);
    expect(crown.attributes.position.count).toBeGreaterThan(1000);
    const bb = bounds(brim);
    expect(Math.max(Math.abs(bb.min.x), bb.max.x) * HEAD_SCALE).toBeLessThan(
      CHARACTER_COLLIDER_RADIUS,
    );
    const cb = bounds(crown);
    expect(cb.max.y).toBeGreaterThan(0.12);
    expect(cb.max.y).toBeLessThan(0.16);
    brim.dispose();
    crown.dispose();
  });

  it('Unterarm-Querschnitt am Ellbogen-Pivot exakt wie Oberarm-Ende', () => {
    const forearm = createForearmSleeveGeometry(1);
    const pos = forearm.attributes.position as THREE.BufferAttribute;
    let radiusAtPivot = 0;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getY(i)) < 0.0005) {
        radiusAtPivot = Math.max(
          radiusAtPivot,
          Math.hypot(pos.getX(i), pos.getZ(i)),
        );
      }
    }
    // Oberarm endet mit rx 0,034 / rz 0,031 (Shape-Modulation ±)
    expect(radiusAtPivot).toBeGreaterThan(0.032);
    expect(radiusAtPivot).toBeLessThan(0.037);
    forearm.dispose();
  });
});
