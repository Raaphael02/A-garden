import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  applyWorldUv,
  buildingTextureBudgetBytes,
  capSunlitAlbedo,
  clampPhysicalFeaturesForTier,
  buildBuildingTextureRgba,
  generateBuildingSurfaceBuffers,
  GLASS_SPECS,
  materialRoughnessFor,
  quantizeRepeat,
  relativeLuminance,
  resolveBuildingTextureSize,
  repeatForSize,
  SUNLIT_ALBEDO_MAX_LUMINANCE,
  SURFACE_SPECS,
  type BuildingSurfaceKind,
} from './buildingMaterials';

const BUILDING_KINDS: BuildingSurfaceKind[] = [
  'timber', 'timber-vertical', 'floorboards', 'siding', 'board-batten',
  'roof-tile', 'shingle-wood', 'brick', 'stone-flags', 'limewash',
  'wallpaper', 'linen', 'twill', 'velvet', 'boucle', 'carpet',
  'rug-pattern', 'quilt', 'curtain-sheer', 'ceramic', 'terracotta',
  'leather', 'book-cloth', 'rope', 'paper', 'condensation',
];

describe('buildingMaterials: Oberflächen-Puffer', () => {
  it('alle eigenen Oberflächen sind vollständig, endlich und im Wertebereich', () => {
    for (const kind of BUILDING_KINDS) {
      // Mobil-Größe für alle Arten (Desktop ist 2-4x Pixel und wird
      // unten stichprobenartig + im Naht-Test geprüft); die Muster
      // sind größenparametrisch.
      const buf = generateBuildingSurfaceBuffers(
        kind,
        SURFACE_SPECS[kind].mobileTextureSize,
      );
      expect(buf.size).toBe(SURFACE_SPECS[kind].mobileTextureSize);
      expect(SURFACE_SPECS[kind].textureSize).toBeLessThanOrEqual(512);
      for (const field of [buf.height, buf.rough, buf.ao, buf.r, buf.g, buf.b]) {
        expect(field.length).toBe(buf.size * buf.size);
        for (let i = 0; i < field.length; i += 97) {
          expect(Number.isFinite(field[i])).toBe(true);
          expect(field[i]).toBeGreaterThanOrEqual(0);
          expect(field[i]).toBeLessThanOrEqual(1);
        }
      }
      // Struktur statt Matsch: Height und Albedo variieren messbar.
      const span = (f: Float32Array) => {
        let min = 1;
        let max = 0;
        for (let i = 0; i < f.length; i += 13) {
          min = Math.min(min, f[i]);
          max = Math.max(max, f[i]);
        }
        return max - min;
      };
      expect(span(buf.height)).toBeGreaterThan(0.12);
      if (kind !== 'condensation') {
        expect(span(buf.r)).toBeGreaterThan(0.05);
      }
    }
    // Desktop-Stichprobe in voller Auflösung.
    const desktop = generateBuildingSurfaceBuffers('floorboards');
    expect(desktop.size).toBe(512);
    expect(desktop.height.length).toBe(512 * 512);
  }, 30000);

  it('Texturen sind nahtlos kachelbar (Randspalten/-zeilen schließen an)', () => {
    // Periodische Muster: Der Sprung über die Kachelgrenze darf nicht
    // größer sein als typische Sprünge im Inneren.
    for (const kind of ['siding', 'roof-tile', 'linen', 'brick', 'floorboards'] as const) {
      const buf = generateBuildingSurfaceBuffers(kind);
      const s = buf.size;
      let seamJump = 0;
      let innerJump = 0;
      for (let y = 0; y < s; y += 7) {
        seamJump = Math.max(seamJump, Math.abs(buf.height[y * s] - buf.height[y * s + s - 1]));
        innerJump = Math.max(innerJump, Math.abs(buf.height[y * s + s / 2] - buf.height[y * s + s / 2 - 1]));
      }
      expect(seamJump).toBeLessThanOrEqual(Math.max(0.35, innerJump * 2.2));
    }
  });

  it('Stoffe haben Web-/Florstruktur und Sheen, Roughness bleibt stofftypisch hoch', () => {
    for (const kind of BUILDING_KINDS) {
      const spec = SURFACE_SPECS[kind];
      if (!spec.fabric) continue;
      expect(spec.sheen).toBeGreaterThan(0);
      expect(spec.roughMin).toBeGreaterThanOrEqual(0.83);
      expect(spec.tileMeters).toBeLessThanOrEqual(2.2);
    }
    // Leinen: 64 Fäden auf 0,28 m => Fadenabstand im mm-Bereich.
    expect(SURFACE_SPECS.linen.tileMeters / 64).toBeGreaterThan(0.002);
    expect(SURFACE_SPECS.linen.tileMeters / 64).toBeLessThan(0.006);
  });

  it('Maßstäbe: Schalungsbrett, Ziegel und Diele in realen Größen', () => {
    // Stülpschalung: 8 Bretter je Kachel.
    expect(SURFACE_SPECS.siding.tileMeters / 8).toBeCloseTo(0.15, 2);
    // Tonziegel: 4 Spalten, 6 Reihen Deckmaß.
    expect(SURFACE_SPECS['roof-tile'].tileMeters / 4).toBeCloseTo(0.24, 2);
    expect(SURFACE_SPECS['roof-tile'].tileMeters / 6).toBeCloseTo(0.16, 2);
    // Dielen: 8 Stück je Kachel.
    expect(SURFACE_SPECS.floorboards.tileMeters / 8).toBeCloseTo(0.18, 2);
    // Backstein: 4 Läufer je Kachel.
    expect(SURFACE_SPECS.brick.tileMeters / 4).toBeGreaterThan(0.2);
    expect(SURFACE_SPECS.brick.tileMeters / 4).toBeLessThan(0.3);
  });

  it('GPU-Budget: Desktop großzügig, Mobil Android-tauglich', () => {
    // 3 Maps (Albedo/Normal/ORM) je Oberfläche inkl. Mipmaps, falls
    // ALLE geladen wären (lazy pro Area ist der reale Wert kleiner;
    // Repeat-Klone teilen den GPU-Upload).
    const desktop = buildingTextureBudgetBytes();
    const mobile = buildingTextureBudgetBytes({
      isMobile: true,
      isSoftwareGl: false,
    });
    expect(desktop).toBeGreaterThan(20 * 1024 * 1024);
    expect(desktop).toBeLessThan(70 * 1024 * 1024);
    expect(mobile).toBeLessThan(25 * 1024 * 1024);
    expect(mobile).toBeLessThan(desktop / 2);
  });

  it('Auflösungen je Stufe und Texeldichte über der Matsch-Schwelle', () => {
    // Vorher: alles 128–256 px (Dielen 178, Steinplatten 160,
    // Teppich 116, Kalkputz 137 px/m).
    for (const kind of BUILDING_KINDS) {
      const spec = SURFACE_SPECS[kind];
      expect(spec.textureSize / spec.tileMeters, kind).toBeGreaterThanOrEqual(220);
      expect(spec.mobileTextureSize / spec.tileMeters, kind).toBeGreaterThanOrEqual(110);
      expect(spec.mobileTextureSize, kind).toBeLessThanOrEqual(spec.textureSize);
    }
    expect(
      resolveBuildingTextureSize('floorboards', { isMobile: false, isSoftwareGl: false }),
    ).toBe(512);
    expect(
      resolveBuildingTextureSize('floorboards', { isMobile: true, isSoftwareGl: false }),
    ).toBe(256);
    expect(
      resolveBuildingTextureSize('linen', { isMobile: true, isSoftwareGl: true }),
    ).toBe(192);
  });

  it('flache Oberflächen haben jetzt messbaren Kontrast und AO', () => {
    const std = (f: Float32Array) => {
      let sum = 0;
      for (const v of f) sum += v;
      const avg = sum / f.length;
      let sq = 0;
      for (const v of f) sq += (v - avg) * (v - avg);
      return Math.sqrt(sq / f.length);
    };
    const mean = (f: Float32Array) => {
      let sum = 0;
      for (const v of f) sum += v;
      return sum / f.length;
    };
    // Vorher: timber Std 0,047 / AO-Mittel 0,987; limewash 0,014/0,991.
    const timber = generateBuildingSurfaceBuffers('timber', 256);
    expect(std(timber.r)).toBeGreaterThan(0.05);
    expect(mean(timber.ao)).toBeLessThan(0.97);
    const limewash = generateBuildingSurfaceBuffers('limewash', 192);
    expect(std(limewash.r)).toBeGreaterThan(0.02);
    expect(mean(limewash.ao)).toBeLessThan(0.985);
    const terracotta = generateBuildingSurfaceBuffers('terracotta', 192);
    expect(std(terracotta.r)).toBeGreaterThan(0.025);
  });
});

describe('buildingMaterials: Wiederholung und Maßstab', () => {
  it('quantizeRepeat begrenzt die Zahl der Textur-Uploads', () => {
    expect(quantizeRepeat(1)).toBe(1);
    expect(quantizeRepeat(1.1)).toBe(1);
    expect(quantizeRepeat(1.13)).toBe(1.25);
    expect(quantizeRepeat(3.3)).toBe(3.25);
    expect(quantizeRepeat(5.3)).toBe(5.25);
    expect(quantizeRepeat(6.3)).toBe(6.5);
    expect(quantizeRepeat(0.01)).toBe(0.125);
    expect(quantizeRepeat(99)).toBe(48);
  });

  it('repeatForSize rechnet Bauteilmaße in Kacheln um', () => {
    // 5,1 m breite Hauswand, 2,6 m hoch, Schalungskachel 1,2 m.
    const [rx, ry] = repeatForSize('siding', [5.1, 2.6]);
    expect(rx).toBeCloseTo(4.25, 1);
    expect(ry).toBeCloseTo(2.25, 1);
    // Kleine Fensterrahmenleiste bekommt keine ganze Kachel gestaucht.
    const [sx] = repeatForSize('timber', [0.045, 0.8]);
    expect(sx).toBeLessThan(0.25);
  });

  it('materialRoughnessFor normiert auf die Map-Mittelwerte', () => {
    // Keramik-Map ist glatt; Ziel 0,24 muss Faktor ~1 ergeben.
    expect(materialRoughnessFor('ceramic', 0.24)).toBeCloseTo(1, 1);
    // Stoff darf nicht glänzend werden.
    expect(materialRoughnessFor('linen', 0.93)).toBeCloseTo(1, 1);
    expect(materialRoughnessFor('linen', 0.2)).toBeLessThan(0.3);
  });
});

describe('buildingMaterials: weiße Flächen und Glas', () => {
  it('capSunlitAlbedo deckelt Cremeweiß, lässt Farben sonst unverändert', () => {
    for (const hex of ['#ffffff', '#f7f3ea', '#fff5d4', '#eee6d8']) {
      const capped = capSunlitAlbedo(hex);
      expect(relativeLuminance(capped)).toBeLessThanOrEqual(
        SUNLIT_ALBEDO_MAX_LUMINANCE + 0.02,
      );
    }
    expect(capSunlitAlbedo('#7f5c41')).toBe('#7f5c41');
    expect(capSunlitAlbedo('#c88c7f')).toBe('#c88c7f');
    // Farbton bleibt: warmes Weiß bleibt warm (r >= g >= b).
    const c = new THREE.Color(capSunlitAlbedo('#f7ecd8'));
    expect(c.r).toBeGreaterThanOrEqual(c.g);
    expect(c.g).toBeGreaterThanOrEqual(c.b);
  });

  it('Glas: keine Transmission, Reflexion über Umgebung, depthWrite aus', () => {
    for (const spec of Object.values(GLASS_SPECS)) {
      expect(spec.depthWrite).toBe(false);
      expect(spec.opacity).toBeGreaterThan(0.1);
      expect(spec.opacity).toBeLessThan(0.75);
      expect(spec.roughness).toBeLessThan(0.16);
      expect(spec.envMapIntensity).toBeGreaterThan(1);
      expect(spec.ior).toBeCloseTo(1.5, 1);
      expect('transmission' in spec).toBe(false);
    }
    // Gewächshaus ist durchsichtiger als Fenster und hat Kondenswasser.
    expect(GLASS_SPECS.greenhouse.opacity).toBeLessThan(GLASS_SPECS.window.opacity);
    expect(GLASS_SPECS.greenhouse.condensation).toBe(true);
    expect(GLASS_SPECS.greenhouse.side).toBe('double');
    expect(GLASS_SPECS.window.side).toBe('front');
  });
});

describe('buildingMaterials: Welt-UVs', () => {
  it('Box-Flächen bekommen UV-Spannen im realen Maßstab', () => {
    const geo = applyWorldUv(new THREE.BoxGeometry(2.4, 1.2, 0.1), 1.2);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    let maxU = -Infinity;
    let minU = Infinity;
    let maxV = -Infinity;
    let minV = Infinity;
    for (let i = 0; i < uv.count; i++) {
      maxU = Math.max(maxU, uv.getX(i));
      minU = Math.min(minU, uv.getX(i));
      maxV = Math.max(maxV, uv.getY(i));
      minV = Math.min(minV, uv.getY(i));
    }
    // Frontfläche 2,4 m / 1,2 m Kachel = 2 Kacheln breit.
    expect(maxU - minU).toBeCloseTo(2, 1);
    expect(maxV - minV).toBeGreaterThanOrEqual(1);
  });

  it('Dachschräge: V-Spanne folgt der Schrägenlänge, nicht der Projektion', () => {
    // Schräge 3 m lang, 38° geneigt, 4 m breit (Z).
    const pitch = (38 * Math.PI) / 180;
    const slopeLen = 3;
    const dx = Math.cos(pitch) * slopeLen;
    const dy = Math.sin(pitch) * slopeLen;
    const positions = new Float32Array([
      0, dy, -2, dx, 0, -2, dx, 0, 2,
      0, dy, -2, dx, 0, 2, 0, dy, 2,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    applyWorldUv(geo, 0.96);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    let minV = Infinity;
    let maxV = -Infinity;
    let minU = Infinity;
    let maxU = -Infinity;
    for (let i = 0; i < uv.count; i++) {
      minV = Math.min(minV, uv.getY(i));
      maxV = Math.max(maxV, uv.getY(i));
      minU = Math.min(minU, uv.getX(i));
      maxU = Math.max(maxU, uv.getX(i));
    }
    expect(maxV - minV).toBeCloseTo(slopeLen / 0.96, 1);
    expect(maxU - minU).toBeCloseTo(4 / 0.96, 1);
  });

  it('Ost-/Westwand: V zeigt nach oben (Reihen stehen nicht kopf)', () => {
    // Ostwand-Quad in ZY-Ebene, Normale +X.
    const positions = new Float32Array([
      0, 0, -1, 0, 0, 1, 0, 2, 1,
      0, 0, -1, 0, 2, 1, 0, 2, -1,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    applyWorldUv(geo, 1.2);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      // V wächst mit der Höhe.
      expect(uv.getY(i)).toBeCloseTo(pos.getY(i) / 1.2, 5);
    }
  });
});

describe('clampPhysicalFeaturesForTier', () => {
  it('zeroes sheen/clearcoat/iridescence on low tier only', () => {
    const features = { sheen: 0.9, clearcoat: 0.6, iridescence: 0.35 };
    expect(clampPhysicalFeaturesForTier(features, true)).toEqual({
      sheen: 0,
      clearcoat: 0,
      iridescence: 0,
    });
    expect(clampPhysicalFeaturesForTier(features, false)).toBe(features);
  });
});

describe('buildBuildingTextureRgba (Prebake-Quelle, Pass 5 A)', () => {
  it('liefert Albedo/Normal/ORM-Bytes, ORM-B opak (Metalness 1)', () => {
    const buf = generateBuildingSurfaceBuffers('brick', 128);
    const rgba = buildBuildingTextureRgba('brick', buf);
    for (const channel of [rgba.albedo, rgba.normal, rgba.orm]) {
      expect(channel).toHaveLength(128 * 128 * 4);
    }
    for (let i = 0; i < rgba.orm.length; i += 4) {
      expect(rgba.orm[i + 2]).toBe(255);
      expect(rgba.orm[i + 3]).toBe(255);
    }
  });
});
