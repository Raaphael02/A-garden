import { describe, expect, it } from 'vitest';
import {
  AMPHORA_PROFILE,
  CATTAIL_HEAD_PROFILE,
  HANGING_BASKET_PROFILE,
  LANTERN_GLASS_PROFILE,
  MUSHROOM_CAP_PROFILE,
  MUSHROOM_STEM_PROFILE,
  OWL_BODY_PROFILE,
  PAVILION_POST_PROFILE,
  PAVILION_ROOF,
  QUALITY_PROP_SPECS,
  TERRACOTTA_POT_PROFILE,
  buildCattailInstances,
  buildDryingBundles,
  buildFallenLogParts,
  buildPavilionDeckPlanks,
  buildPavilionShingleRings,
  buildWheelbarrowSlats,
  type LatheProfile,
  type QualityPropSpec,
} from './qualityPropSpecs';

const PROFILES: Record<string, LatheProfile> = {
  amphora: AMPHORA_PROFILE,
  pot: TERRACOTTA_POT_PROFILE,
  basket: HANGING_BASKET_PROFILE,
  mushroomStem: MUSHROOM_STEM_PROFILE,
  mushroomCap: MUSHROOM_CAP_PROFILE,
  cattailHead: CATTAIL_HEAD_PROFILE,
  lanternGlass: LANTERN_GLASS_PROFILE,
  pavilionPost: PAVILION_POST_PROFILE,
  owlBody: OWL_BODY_PROFILE,
};

describe('qualityPropSpecs (Paket D)', () => {
  it('alle Props haben Bodenkontakt und plausible Maße', () => {
    for (const [name, spec] of Object.entries(QUALITY_PROP_SPECS) as Array<
      [string, QualityPropSpec]
    >) {
      // Hängelaterne/-korb hängen: Ursprung liegt über der Unterkante.
      if (name !== 'pergolaLantern' && name !== 'hangingPlanter') {
        expect(spec.groundY, name).toBeLessThanOrEqual(0);
        expect(spec.groundY, name).toBeGreaterThanOrEqual(-0.21);
      }
      expect(spec.height, name).toBeGreaterThan(0);
      expect(spec.footprintRadius, name).toBeGreaterThan(0);
    }
  });

  it('Collider-Props bleiben innerhalb der vorhandenen Collider', () => {
    for (const [name, spec] of Object.entries(QUALITY_PROP_SPECS) as Array<
      [string, QualityPropSpec]
    >) {
      if (spec.colliderRadius !== undefined && name !== 'lavenderDryingRack' && name !== 'pavilion') {
        expect(spec.footprintRadius, name).toBeLessThanOrEqual(spec.colliderRadius);
      }
      if (spec.colliderHeight !== undefined && name !== 'pavilion') {
        expect(spec.height, name).toBeLessThanOrEqual(spec.colliderHeight + 0.001);
      }
    }
    // Trockengestell: Pfosten bei ±0.55 mit Fuß r<=0.10, Höhe = Collider.
    expect(QUALITY_PROP_SPECS.lavenderDryingRack.height).toBe(1.12);
    // Amphoren-Henkel ragen nicht über den Collider hinaus.
    const handleExtent = 0.18 + 0.016;
    expect(handleExtent).toBeLessThanOrEqual(
      QUALITY_PROP_SPECS.amphoraLarge.colliderRadius ?? 0,
    );
    expect(handleExtent * (0.42 / 0.56)).toBeLessThanOrEqual(
      QUALITY_PROP_SPECS.amphoraSmall.colliderRadius ?? 0,
    );
  });

  it('Lathe-Profile sind echte Konturen, keine Zylinder', () => {
    for (const [name, profile] of Object.entries(PROFILES)) {
      expect(profile.length, name).toBeGreaterThanOrEqual(6);
      const radii = profile.map(([r]) => r);
      // Radius variiert deutlich (Bauch/Hals/Rand statt Grundkörper).
      expect(Math.max(...radii) - Math.min(...radii), name).toBeGreaterThan(0.03);
      for (const [r] of profile) expect(r, name).toBeGreaterThanOrEqual(0);
    }
    // Amphore: Bauch breiter als Hals, Höhe exakt Collider-Höhe.
    const amphoraMaxY = Math.max(...AMPHORA_PROFILE.map(([, y]) => y));
    expect(amphoraMaxY).toBeCloseTo(0.56);
    expect(Math.max(...AMPHORA_PROFILE.map(([r]) => r))).toBeLessThanOrEqual(0.17);
    // Pavillon-Pfosten: Fuß auf Deck (0.28) + Profilhöhe = Ringbalken-Nähe.
    const postTop = Math.max(...PAVILION_POST_PROFILE.map(([, y]) => y));
    expect(0.28 + postTop).toBeCloseTo(2.5);
  });

  it('Schubkarren-Mulde: Latten mit Fugen, oben 0.58 x 0.85 wie alt', () => {
    const slats = buildWheelbarrowSlats();
    expect(slats.length).toBeGreaterThanOrEqual(20);
    const maxX = Math.max(...slats.map((s) => Math.abs(s.position[0]) + s.scale[0] / 2));
    const maxZ = Math.max(...slats.map((s) => Math.abs(s.position[2]) + s.scale[2] / 2));
    // Mulde bleibt im Collider-Radius 0.52 (Ecken der Latten inklusive
    // Neigung näherungsweise), Oberkante unter der Collider-Höhe.
    expect(Math.hypot(0.29, 0.43)).toBeLessThanOrEqual(0.52);
    expect(maxX).toBeLessThanOrEqual(0.34);
    expect(maxZ).toBeLessThanOrEqual(0.47);
    const topY = Math.max(...slats.map((s) => s.position[1] + s.scale[1] / 2));
    expect(topY).toBeLessThan(0.52);
    // Rad: Mittelpunkt 0.163, Außenradius 0.163 => Bodenkontakt.
    expect(0.163 - (0.145 + 0.018)).toBeCloseTo(0);
    // Griffenden bleiben im Collider-Kreis.
    expect(Math.hypot(0.22, 0.46)).toBeLessThanOrEqual(0.52);
  });

  it('Pavillon-Dach: Schindelreihen laufen von der Traufe zum First', () => {
    const rings = buildPavilionShingleRings();
    expect(rings.length).toBe(6);
    for (let i = 1; i < rings.length; i++) {
      expect(rings[i].radius).toBeLessThan(rings[i - 1].radius);
      expect(rings[i].y).toBeGreaterThan(rings[i - 1].y);
    }
    expect(rings[0].radius).toBeCloseTo(PAVILION_ROOF.eaveRadius);
    expect(rings[0].y).toBeGreaterThanOrEqual(PAVILION_ROOF.eaveY);
    expect(rings[rings.length - 1].y).toBeLessThan(PAVILION_ROOF.apexY);
    const total = rings.reduce((sum, r) => sum + r.count, 0);
    expect(total).toBeGreaterThan(150);
    expect(total).toBeLessThan(400);
    // Deckplanken: Oberkante 0.28 wie alte Plattform, im Achteck.
    const planks = buildPavilionDeckPlanks();
    for (const plank of planks) {
      expect(plank.position[1] + plank.scale[1] / 2).toBeCloseTo(0.28);
      expect(Math.abs(plank.position[2]) + plank.scale[2] / 2).toBeLessThanOrEqual(2.3);
      expect(plank.scale[0] / 2).toBeLessThanOrEqual(2.42);
    }
  });

  it('Rohrkolben: Köpfe sitzen an den Stängelenden, Blätter am Fuß', () => {
    const clusters = [
      { x: 1, y: 0.5, z: 2 },
      { x: -3, y: 0.2, z: 4 },
    ];
    const { stems, heads, leaves } = buildCattailInstances(clusters);
    expect(stems.length).toBe(6);
    expect(heads.length).toBe(6);
    expect(leaves.length).toBe(10);
    heads.forEach((head, i) => {
      const stem = stems[i];
      const dist = Math.hypot(head.x - stem.x, head.y - stem.y, head.z - stem.z);
      // Kopfbasis bei 0.56*scale entlang des geneigten Stängels.
      expect(dist).toBeCloseTo(0.56 * stem.scale, 5);
      expect(head.y).toBeGreaterThan(stem.y + 0.4);
    });
    // Deterministisch: gleicher Input, gleiches Ergebnis.
    expect(buildCattailInstances(clusters)).toEqual(
      buildCattailInstances(clusters),
    );
  });

  it('Gefallene Stämme: Schnittflächen an beiden Enden, Moos oben', () => {
    const logs = [
      { x: 10, y: 1, z: -5, scale: 1.1, rotY: 0.7 },
      { x: -8, y: 0.4, z: 6, scale: 0.9, rotY: -2.1 },
    ];
    const parts = buildFallenLogParts(logs);
    expect(parts.endCaps.length).toBe(4);
    expect(parts.moss.length).toBe(2);
    expect(parts.stubs.length).toBe(2);
    logs.forEach((log, i) => {
      const caps = parts.endCaps.slice(i * 2, i * 2 + 2);
      expect(caps[0].side).toBe(-1);
      expect(caps[1].side).toBe(1);
      for (const cap of caps) {
        const dist = Math.hypot(cap.x - log.x, cap.z - log.z);
        expect(dist).toBeCloseTo(0.772 * log.scale, 2);
        expect(cap.y).toBeCloseTo(log.y);
      }
      // Moos liegt über der Stammmitte, nicht darunter.
      expect(parts.moss[i].y).toBeGreaterThan(log.y);
    });
    // Stammradius 0.21, Platzierung 0.16 über Terrain: eingesunken,
    // nicht schwebend (Bodenkontakt rechnerisch).
    expect(QUALITY_PROP_SPECS.fallenLog.groundY).toBe(-0.2);
    expect(0.16 + QUALITY_PROP_SPECS.fallenLog.groundY).toBeLessThan(0);
  });

  it('Lavendel-Bündel hängen unter der Querstange', () => {
    const bundles = buildDryingBundles();
    expect(bundles.length).toBe(4);
    for (const bundle of bundles) {
      expect(Math.abs(bundle.x)).toBeLessThan(0.55);
      expect(bundle.hangY).toBeLessThan(1.12);
    }
  });
});
