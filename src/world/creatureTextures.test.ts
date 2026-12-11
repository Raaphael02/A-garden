import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CREATURE_SURFACE_SPECS,
  FUR_TILE_METERS,
  creatureIndividualTint,
  creatureRepeatForSize,
  generateCreatureSurfaceBuffers,
  resolveCreatureTextureSize,
  type CreatureSurfaceKind,
} from './creatureTextures';
import {
  applyArcLengthLatheUvs,
  normalizeShapeUvs,
  normalizeShapeUvsToUnit,
  orientTubeUvsAlongLength,
} from './creatureUvs';

const KINDS = Object.keys(CREATURE_SURFACE_SPECS) as CreatureSurfaceKind[];

// Puffer einmal erzeugen und teilen (Generierung ist der teure Teil).
const BUFFER_CACHE = new Map<CreatureSurfaceKind, ReturnType<typeof generateCreatureSurfaceBuffers>>();
function buffers(kind: CreatureSurfaceKind) {
  let buf = BUFFER_CACHE.get(kind);
  if (!buf) {
    buf = generateCreatureSurfaceBuffers(kind);
    BUFFER_CACHE.set(kind, buf);
  }
  return buf;
}

function stats(field: Float32Array) {
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const v of field) {
    min = Math.min(min, v);
    max = Math.max(max, v);
    sum += v;
  }
  return { min, max, mean: sum / field.length };
}

describe('creature surface buffers', () => {
  it('liefert für jede Art endliche Puffer in gültigen Bereichen', { timeout: 30000 }, () => {
    for (const kind of KINDS) {
      const buf = buffers(kind);
      const spec = CREATURE_SURFACE_SPECS[kind];
      expect(buf.size).toBe(spec.size);
      for (const field of [buf.height, buf.r, buf.g, buf.b, buf.alpha, buf.ao]) {
        const s = stats(field);
        expect(Number.isFinite(s.mean), kind).toBe(true);
        expect(s.min, kind).toBeGreaterThanOrEqual(0);
        expect(s.max, kind).toBeLessThanOrEqual(1);
      }
      const rough = stats(buf.rough);
      expect(rough.min, kind).toBeGreaterThanOrEqual(spec.roughnessRange[0] - 1e-6);
      expect(rough.max, kind).toBeLessThanOrEqual(spec.roughnessRange[1] + 1e-6);
      // Roughness muss variieren (keine flache PBR-Attrappe).
      expect(rough.max - rough.min, kind).toBeGreaterThan(0.05);
      // AO darf nie schwarz zulaufen (Klemmung 0,42, Paket C).
      expect(stats(buf.ao).min, kind).toBeGreaterThanOrEqual(0.419);
    }
  });

  it('Albedo bleibt neutrale Multiplikationskarte (kein Ausbrennen, keine Matschfarbe)', () => {
    for (const kind of KINDS) {
      const buf = buffers(kind);
      for (const field of [buf.r, buf.g, buf.b]) {
        const s = stats(field);
        // Mittelwert nahe 0,9: Farbe trägt das Material, helle
        // Oberflächen behalten Struktur statt auf Weiß zu clippen.
        expect(s.mean, kind).toBeGreaterThan(0.62);
        expect(s.mean, kind).toBeLessThan(0.98);
        expect(s.max, kind).toBeLessThanOrEqual(1);
      }
      // Sichtbare Struktur: Albedo und Height müssen variieren.
      expect(stats(buf.r).max - stats(buf.r).min, kind).toBeGreaterThan(0.08);
      expect(stats(buf.height).max - stats(buf.height).min, kind).toBeGreaterThan(0.1);
    }
  });

  it('kachelbare Arten sind an den Rändern nahtlos', () => {
    for (const kind of KINDS) {
      if (!CREATURE_SURFACE_SPECS[kind].tileable) continue;
      const buf = buffers(kind);
      const { size } = buf;
      // Linke/rechte und obere/untere Kante müssen (bis auf den
      // Pixelversatz der Abtastung) ineinander übergehen: Der Sprung
      // über die Naht darf nicht größer sein als typische
      // Nachbarpixel-Sprünge im Inneren.
      let seamJump = 0;
      let innerJump = 0;
      for (let y = 0; y < size; y += 3) {
        seamJump = Math.max(
          seamJump,
          Math.abs(buf.height[y * size] - buf.height[y * size + size - 1]),
        );
        // Schärfste legitime Nachbarkante im Inneren (z. B. Ader-
        // ränder der Membran) als Maßstab für die Naht.
        for (let x = 0; x < size - 1; x++) {
          innerJump = Math.max(
            innerJump,
            Math.abs(buf.height[y * size + x] - buf.height[y * size + x + 1]),
          );
        }
      }
      expect(seamJump, kind).toBeLessThanOrEqual(innerJump * 1.5 + 0.02);
    }
  });

  it('coat-flake franst zur Spitze aus (Alpha) und ist an der Wurzel dunkler', () => {
    const buf = buffers('coat-flake');
    const { size } = buf;
    const rowMean = (field: Float32Array, y: number) => {
      let sum = 0;
      for (let x = 0; x < size; x++) sum += field[y * size + x];
      return sum / size;
    };
    // v=0 Basis, v→1 Spitze.
    expect(rowMean(buf.alpha, 2)).toBeGreaterThan(rowMean(buf.alpha, size - 3));
    expect(rowMean(buf.r, 2)).toBeLessThan(rowMean(buf.r, size - 3));
  });

  it('membrane ist teiltransparent mit opaken Adern', () => {
    const buf = buffers('membrane');
    const a = stats(buf.alpha);
    expect(a.min).toBeLessThan(0.85);
    expect(a.max).toBeGreaterThan(0.95);
  });

  it('Texturgrößen: Desktop 256, Mobil wie bisher ≤192 (Paket C)', () => {
    let totalMb = 0;
    let mobileMb = 0;
    for (const kind of KINDS) {
      const { size, mobileSize } = CREATURE_SURFACE_SPECS[kind];
      expect(size, kind).toBeLessThanOrEqual(256);
      expect(mobileSize, kind).toBeLessThanOrEqual(192);
      expect(mobileSize, kind).toBeLessThanOrEqual(size);
      totalMb += (3 * size * size * 4 * (4 / 3)) / (1024 * 1024);
      mobileMb += (3 * mobileSize * mobileSize * 4 * (4 / 3)) / (1024 * 1024);
    }
    // Alle Arten zusammen (werden nie alle gleichzeitig geladen):
    expect(totalMb).toBeLessThan(24);
    expect(mobileMb).toBeLessThan(totalMb);
    expect(
      resolveCreatureTextureSize('hair', { isMobile: false, isSoftwareGl: false }),
    ).toBe(256);
    expect(
      resolveCreatureTextureSize('hair', { isMobile: true, isSoftwareGl: false }),
    ).toBe(192);
    expect(
      resolveCreatureTextureSize('coat-flake', { isMobile: true, isSoftwareGl: false }),
    ).toBe(128);
  });

  it('flache Arten (Haut/Ei/Keratin) haben messbaren Kontrast', () => {
    const std = (f: Float32Array) => {
      const { mean } = stats(f);
      let sq = 0;
      for (const v of f) sq += (v - mean) * (v - mean);
      return Math.sqrt(sq / f.length);
    };
    // Vorher: Haut Std 0,013, Ei 0,012, Keratin 0,019.
    expect(std(buffers('skin').r)).toBeGreaterThan(0.015);
    expect(std(buffers('egg').r)).toBeGreaterThan(0.012);
    expect(std(buffers('keratin').r)).toBeGreaterThan(0.022);
    // AO dunkelt Vertiefungen sichtbar ab statt Mittel ~0,92.
    expect(stats(buffers('knit').ao).mean).toBeLessThan(0.75);
  });
});

describe('creatureRepeatForSize (Maßstab)', () => {
  it('größere Körper bekommen mehr Wiederholungen, Strukturgröße bleibt absolut', () => {
    const bird = creatureRepeatForSize('feather', 0.19, 0.11);
    const duck = creatureRepeatForSize('feather', 0.8, 0.39);
    expect(duck.repeatX).toBeGreaterThan(bird.repeatX);
    // Effektive Kachelgröße bleibt nahe tileMeters (Rundung auf ganze
    // Zahlen für nahtlose geschlossene UVs).
    const tile = CREATURE_SURFACE_SPECS.feather.tileMeters;
    expect(Math.abs(0.8 / duck.repeatX - tile)).toBeLessThan(tile * 0.35);
    expect(Math.abs(0.19 / bird.repeatX - tile)).toBeLessThan(tile * 0.35);
  });

  it('Repeats sind immer ganzzahlig und begrenzt', () => {
    for (const kind of KINDS) {
      for (const meters of [0.01, 0.05, 0.2, 0.85, 2.5]) {
        const { repeatX, repeatY } = creatureRepeatForSize(kind, meters, meters);
        expect(Number.isInteger(repeatX)).toBe(true);
        expect(Number.isInteger(repeatY)).toBe(true);
        expect(repeatX).toBeGreaterThanOrEqual(1);
        expect(repeatX).toBeLessThanOrEqual(14);
      }
    }
    expect(FUR_TILE_METERS).toBeGreaterThan(0.1);
    expect(FUR_TILE_METERS).toBeLessThan(0.4);
  });
});

describe('Materialparameter je Oberflächenart', () => {
  it('Roughness-Bereiche entsprechen dem Materialcharakter', () => {
    const rough = (kind: CreatureSurfaceKind) =>
      CREATURE_SURFACE_SPECS[kind].roughnessRange;
    // Strick/Leinen matt, Leder halbglänzend, Schuppen/Membran nass-glänzend.
    expect(rough('knit')[0]).toBeGreaterThan(0.75);
    expect(rough('linen')[0]).toBeGreaterThan(0.7);
    expect(rough('leather')[1]).toBeLessThan(rough('knit')[0]);
    expect(rough('scale')[1]).toBeLessThan(0.65);
    expect(rough('membrane')[1]).toBeLessThan(0.5);
    expect(rough('skin')[0]).toBeGreaterThan(0.4);
    expect(rough('skin')[1]).toBeLessThan(0.75);
    for (const kind of KINDS) {
      const spec = CREATURE_SURFACE_SPECS[kind];
      expect(spec.normalScale, kind).toBeGreaterThan(0);
      expect(spec.normalScale, kind).toBeLessThanOrEqual(0.9);
      expect(spec.aoIntensity, kind).toBeGreaterThan(0);
      expect(spec.aoIntensity, kind).toBeLessThanOrEqual(0.85);
      expect(spec.tileMeters, kind).toBeGreaterThan(0.03);
      expect(spec.tileMeters, kind).toBeLessThan(0.3);
    }
    // Hautrelief dezent, Strickmaschen deutlich.
    expect(CREATURE_SURFACE_SPECS.skin.normalScale).toBeLessThan(
      CREATURE_SURFACE_SPECS.knit.normalScale,
    );
  });

  it('Artmaßstäbe: gleiche Federgröße bei Vogel und Ente, Maschenmaß der Figur', () => {
    // Singvogel-Torso (Umfang 0,19 m) vs. Entenkörper (0,8 m):
    const bird = creatureRepeatForSize('feather', 0.19, 0.11);
    const duck = creatureRepeatForSize('feather', 0.8, 0.39);
    expect(bird).toEqual({ repeatX: 2, repeatY: 1 });
    expect(duck).toEqual({ repeatX: 8, repeatY: 4 });
    // Strickjacke: 14 Maschen je Kachel, Repeat 4 -> 56 Maschen auf
    // 0,8 m Umfang = ~1,4 cm Maschenbreite (grober Strick, lesbar).
    const knit = creatureRepeatForSize('knit', 0.8, 0.43);
    const stitchMeters = 0.8 / (knit.repeatX * 14);
    expect(stitchMeters).toBeGreaterThan(0.008);
    expect(stitchMeters).toBeLessThan(0.02);
    // Ärmel bekommt weniger Repeats als Torso (gleicher Maßstab).
    const sleeve = creatureRepeatForSize('knit', 0.29, 0.3);
    expect(sleeve.repeatX).toBeLessThan(knit.repeatX);
  });
});

describe('creatureIndividualTint (Individuen-Variation)', () => {
  it('ist deterministisch je Seed und variiert zwischen Individuen', () => {
    expect(creatureIndividualTint('#8a6f52', 42)).toBe(
      creatureIndividualTint('#8a6f52', 42),
    );
    const variants = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((seed) =>
        creatureIndividualTint('#8a6f52', seed),
      ),
    );
    expect(variants.size).toBeGreaterThan(5);
  });

  it('bleibt dezent (keine Farbverfälschung der Art)', () => {
    const baseColor = new THREE.Color('#8a6f52');
    for (let seed = 0; seed < 40; seed++) {
      const tinted = new THREE.Color(creatureIndividualTint('#8a6f52', seed));
      expect(Math.abs(tinted.r - baseColor.r)).toBeLessThan(0.12);
      expect(Math.abs(tinted.g - baseColor.g)).toBeLessThan(0.12);
      expect(Math.abs(tinted.b - baseColor.b)).toBeLessThan(0.12);
    }
  });
});

describe('creature UV corrections', () => {
  it('normalizeShapeUvs rechnet Meter-UVs in Kacheln um (Extrude-Ursache)', () => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0.08, 0);
    shape.lineTo(0.08, 0.05);
    shape.lineTo(0, 0.05);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    const before = geo.attributes.uv as THREE.BufferAttribute;
    // Vorher: UVs in Metern (max 0,08) – Textur wurde kaum abgetastet.
    expect(Math.max(...Array.from({ length: before.count }, (_, i) => before.getX(i)))).toBeLessThan(0.1);
    normalizeShapeUvs(geo, 0.04);
    const after = geo.attributes.uv as THREE.BufferAttribute;
    const maxU = Math.max(...Array.from({ length: after.count }, (_, i) => after.getX(i)));
    expect(maxU).toBeCloseTo(2, 5); // 0,08 m / 0,04 m je Kachel
  });

  it('normalizeShapeUvsToUnit normiert auf 0…1 (Flügel-Einzelmuster)', () => {
    const shape = new THREE.Shape();
    shape.moveTo(0.02, -0.03);
    shape.lineTo(0.11, 0.01);
    shape.lineTo(0.03, 0.05);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    normalizeShapeUvsToUnit(geo);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getX(i)).toBeLessThanOrEqual(1);
      expect(uv.getY(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getY(i)).toBeLessThanOrEqual(1);
    }
  });

  it('applyArcLengthLatheUvs verteilt v nach Bogenlänge statt Punktindex', () => {
    // Punkte ungleichmäßig: langer erster Abschnitt, dann dicht.
    const profile = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.05, 0.3),
      new THREE.Vector2(0.055, 0.32),
      new THREE.Vector2(0.05, 0.34),
    ];
    const geo = new THREE.LatheGeometry(profile, 8);
    applyArcLengthLatheUvs(geo, profile);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const vs = new Set<number>();
    for (let i = 0; i < uv.count; i++) vs.add(Math.round(uv.getY(i) * 1000));
    const sorted = [...vs].sort((a, b) => a - b).map((v) => v / 1000);
    expect(sorted[0]).toBeCloseTo(0, 3);
    expect(sorted[sorted.length - 1]).toBeCloseTo(1, 3);
    // Zweiter Punkt liegt bei ~88 % der Bogenlänge, nicht bei 33 %.
    expect(sorted[1]).toBeGreaterThan(0.8);
  });

  it('orientTubeUvsAlongLength dreht Tube-UVs (Länge → v)', () => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.1, -0.05),
      new THREE.Vector3(0, 0.2, -0.02),
    ]);
    const geo = new THREE.TubeGeometry(curve, 8, 0.01, 6, false);
    orientTubeUvsAlongLength(geo, 3, 1);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    let maxU = 0;
    let maxV = 0;
    for (let i = 0; i < uv.count; i++) {
      maxU = Math.max(maxU, uv.getX(i));
      maxV = Math.max(maxV, uv.getY(i));
    }
    expect(maxU).toBeCloseTo(1, 5);
    expect(maxV).toBeCloseTo(3, 5);
  });
});
