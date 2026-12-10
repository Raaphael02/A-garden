import { describe, expect, it } from 'vitest';
import {
  EASEL_CANVAS,
  EASEL_FRONT_FEET,
  EASEL_FRONT_TOPS,
  EASEL_REAR_FOOT,
  GARDEN_HOUSE_COAT_STAND_LOCAL,
  GARDEN_HOUSE_DOOR_INTERIOR_TRIM,
  GARDEN_HOUSE_DOOR_LEAF,
  GARDEN_HOUSE_DOOR_OPEN_ANGLE,
  GARDEN_HOUSE_DOOR_OPENING,
  benchLocalToWorld,
  getEaselFrontPlaneZ,
  getGardenHouseDoorSwingRadius,
  getGreenhouseVentGlassGap,
  greenhouseThetaToPhi,
  isGreenhouseEntrancePhi,
  getHammockFabricLocalY,
  getPulleyBasketLoweredBottomWorldY,
  getPulleyBasketLoweredLocalY,
  getPulleyBasketWorldXZ,
  getPulleyRopeLength,
  getStarGardenBowlPositions,
  GREENHOUSE_ENTRANCE_HALF_ANGLE,
  GREENHOUSE_ENTRANCE_PHI,
  GREENHOUSE_GLAZING_RING_ROT_Y,
  GREENHOUSE_GLAZING_RING_YS,
  GREENHOUSE_GLASS_RADIUS,
  GREENHOUSE_VENT_BOTTOM_Y,
  GREENHOUSE_VENT_FIELD_ANGLE,
  GREENHOUSE_VENT_POS,
  GREENHOUSE_VENT_ROT_Y,
  GREENHOUSE_VENT_TOP_Y,
  GREENHOUSE_VENT_WIDTH,
  GREENHOUSE_WALL_THETA_LENGTH,
  GREENHOUSE_WALL_THETA_START,
  HAMMOCK_FABRIC_CENTER_LOCAL_Y,
  HAMMOCK_HALF_WIDTH,
  HAMMOCK_POS,
  HAMMOCK_SEAT_YAW,
  HAMMOCK_SEAT_Y_OFFSET,
  HAMMOCK_SPREADER_LOCAL_Y,
  HAMMOCK_SPREADER_OFFSET_Z,
  PET_BOWL_BASE_RADIUS,
  PET_BOWL_HEIGHT,
  PULLEY_BASKET_HALF_HEIGHT,
  PULLEY_BASKET_RAISED_LOCAL_Y,
  STAR_GARDEN_BENCH_POS,
  STAR_GARDEN_BENCH_ROT_Y,
  STAR_GARDEN_BENCH_SEAT,
  STAR_GARDEN_BOWL_LOCAL,
  STAR_GARDEN_CHEST,
  STAR_GARDEN_CHEST_POS,
  STAR_GARDEN_CHEST_ROT_Y,
} from './placementGeometry';
import { getAreaHeight, TREEHOUSE_DECK_HEIGHT } from './terrainMath';
import {
  GARDEN_HOUSE_CENTER,
  GARDEN_HOUSE_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_FURNITURE_OBBS,
} from './gardenHouseLayout';
import { getAreaAnimalStation } from './petCatalog';
import {
  INTERACTIVE_MECHANISMS,
  INTERACTIVE_OPENABLES,
  INTERACTIVE_SEATS,
  resolvePropWorldY,
} from './props/worldInteractionCatalog';
import {
  CHARACTER_COLLIDER_RADIUS,
  resolveCharacterWorldCollision,
} from './worldCollision';

describe('1. Baumhaus-Korb senkt sich bis auf den Boden ab', () => {
  it('Korbunterkante in Endlage = Geländehöhe unter dem Ausleger', () => {
    const { x, z } = getPulleyBasketWorldXZ();
    const groundY = getAreaHeight('treehouse', x, z);
    expect(getPulleyBasketLoweredBottomWorldY()).toBeCloseTo(groundY, 6);
    // Deutlich unter Deckhöhe (früher hing der Korb bei 1,28 m)
    expect(getPulleyBasketLoweredBottomWorldY()).toBeLessThan(
      TREEHOUSE_DECK_HEIGHT - 1.5,
    );
    expect(getPulleyBasketLoweredLocalY() + PULLEY_BASKET_HALF_HEIGHT).toBeLessThan(0);
  });

  it('Seil reicht in beiden Endlagen von der Rolle bis zum Ring', () => {
    const raised = getPulleyRopeLength(PULLEY_BASKET_RAISED_LOCAL_Y);
    const lowered = getPulleyRopeLength(getPulleyBasketLoweredLocalY());
    expect(raised).toBeGreaterThan(0.2);
    // Seilweg = Höhenunterschied der Korblagen
    expect(lowered - raised).toBeCloseTo(
      PULLEY_BASKET_RAISED_LOCAL_Y - getPulleyBasketLoweredLocalY(),
      6,
    );
  });

  it('Katalog-Mechanismus sitzt an der Mastposition', () => {
    const mech = INTERACTIVE_MECHANISMS.find((m) => m.id === 'mech-th-pulley');
    expect(mech).toBeDefined();
    const { x, z } = getPulleyBasketWorldXZ();
    expect(Math.hypot(mech!.x - x, mech!.z - z)).toBeCloseTo(0.52, 6);
  });
});

describe('2. Hängematte: Durchhang, Anker, Sitzposition', () => {
  it('Stoff endet an den Spreizstäben auf Stabhöhe und hängt in der Mitte durch', () => {
    expect(getHammockFabricLocalY(0, HAMMOCK_SPREADER_OFFSET_Z)).toBeCloseTo(
      HAMMOCK_SPREADER_LOCAL_Y,
      6,
    );
    expect(getHammockFabricLocalY(0, -HAMMOCK_SPREADER_OFFSET_Z)).toBeCloseTo(
      HAMMOCK_SPREADER_LOCAL_Y,
      6,
    );
    expect(HAMMOCK_FABRIC_CENTER_LOCAL_Y).toBeLessThan(
      HAMMOCK_SPREADER_LOCAL_Y - 0.2,
    );
    // Muldenform: Kanten höher als Mitte, aber unter Spreizstabhöhe
    const edgeY = getHammockFabricLocalY(HAMMOCK_HALF_WIDTH, 0);
    expect(edgeY).toBeGreaterThan(HAMMOCK_FABRIC_CENTER_LOCAL_Y);
    expect(edgeY).toBeLessThan(HAMMOCK_SPREADER_LOCAL_Y);
    // Symmetrisch längs
    expect(getHammockFabricLocalY(0, 0.3)).toBeCloseTo(
      getHammockFabricLocalY(0, -0.3),
      6,
    );
  });

  it('Sitzpunkt liegt knapp über der Stoffmitte, Blick seitlich (+X)', () => {
    expect(HAMMOCK_SEAT_Y_OFFSET).toBeGreaterThan(HAMMOCK_FABRIC_CENTER_LOCAL_Y);
    expect(HAMMOCK_SEAT_Y_OFFSET).toBeLessThan(HAMMOCK_FABRIC_CENTER_LOCAL_Y + 0.1);
    expect(HAMMOCK_SEAT_YAW).toBeCloseTo(Math.PI / 2, 6);
    const seat = INTERACTIVE_SEATS.find((s) => s.id === 'seat-th-hammock');
    expect(seat).toBeDefined();
    expect(seat!.seatX).toBe(HAMMOCK_POS.x);
    expect(seat!.seatZ).toBe(HAMMOCK_POS.z);
    expect(seat!.seatYOffset).toBe(HAMMOCK_SEAT_Y_OFFSET);
    expect(seat!.seatYaw).toBe(HAMMOCK_SEAT_YAW);
  });
});

describe('4. Sterngarten-Näpfe unter der Bank', () => {
  it('beide Näpfe liegen unter der Sitzplatte zwischen den Beinen', () => {
    for (const local of [STAR_GARDEN_BOWL_LOCAL.food, STAR_GARDEN_BOWL_LOCAL.water]) {
      // Unter der Platte (lokal), Höhe passt unter die Plattenunterkante
      expect(Math.abs(local.x)).toBeLessThan(STAR_GARDEN_BENCH_SEAT.halfLength);
      expect(Math.abs(local.z)).toBeLessThan(STAR_GARDEN_BENCH_SEAT.halfDepth + 0.05);
      expect(Math.abs(local.x)).toBeLessThan(STAR_GARDEN_BENCH_SEAT.legOffsetX);
      expect(PET_BOWL_HEIGHT).toBeLessThan(STAR_GARDEN_BENCH_SEAT.undersideY);
    }
    // Steinplatten überlappen einander nicht
    const dist = Math.hypot(
      STAR_GARDEN_BOWL_LOCAL.food.x - STAR_GARDEN_BOWL_LOCAL.water.x,
      STAR_GARDEN_BOWL_LOCAL.food.z - STAR_GARDEN_BOWL_LOCAL.water.z,
    );
    expect(dist).toBeGreaterThanOrEqual(PET_BOWL_BASE_RADIUS * 2);
  });

  it('Station nutzt die Bankpositionen und steht auf dem Gelände', () => {
    const station = getAreaAnimalStation('star-garden');
    const bowls = getStarGardenBowlPositions();
    expect(station.foodBowl).toEqual(bowls.food);
    expect(station.waterBowl).toEqual(bowls.water);
    for (const [x, z] of [station.foodBowl, station.waterBowl]) {
      // Nahe an der Bank, Gelände dort flach -> Napfboden exakt auf y
      expect(Math.hypot(x - STAR_GARDEN_BENCH_POS.x, z - STAR_GARDEN_BENCH_POS.z)).toBeLessThan(0.6);
      expect(getAreaHeight('star-garden', x, z)).toBeCloseTo(
        getAreaHeight('star-garden', STAR_GARDEN_BENCH_POS.x, STAR_GARDEN_BENCH_POS.z),
        6,
      );
    }
    expect(STAR_GARDEN_BENCH_ROT_Y).toBeCloseTo(Math.atan2(3.3, 2.5), 6);
  });
});

describe('6. Gewächshaus-Lüftungsklappe in der Glaswand', () => {
  it('sitzt auf dem Glasradius und zeigt radial nach außen', () => {
    expect(Math.hypot(GREENHOUSE_VENT_POS.x, GREENHOUSE_VENT_POS.z)).toBeCloseTo(
      GREENHOUSE_GLASS_RADIUS,
      6,
    );
    // Lokale +Z-Achse (sin/cos rotY) = Außennormale
    const nx = GREENHOUSE_VENT_POS.x / GREENHOUSE_GLASS_RADIUS;
    const nz = GREENHOUSE_VENT_POS.z / GREENHOUSE_GLASS_RADIUS;
    expect(Math.sin(GREENHOUSE_VENT_ROT_Y)).toBeCloseTo(nx, 6);
    expect(Math.cos(GREENHOUSE_VENT_ROT_Y)).toBeCloseTo(nz, 6);
  });

  it('liegt zwischen zwei Sprossenringen, ohne sie zu kreuzen', () => {
    expect(GREENHOUSE_VENT_BOTTOM_Y).toBeGreaterThan(GREENHOUSE_GLAZING_RING_YS[0]);
    expect(GREENHOUSE_VENT_TOP_Y).toBeLessThan(GREENHOUSE_GLAZING_RING_YS[1]);
  });

  it('Glasaussparung deckt die Klappenbreite ab', () => {
    const gap = getGreenhouseVentGlassGap();
    const arcWidth = gap.thetaLength * GREENHOUSE_GLASS_RADIUS;
    expect(arcWidth).toBeGreaterThanOrEqual(GREENHOUSE_VENT_WIDTH);
    expect(arcWidth).toBeLessThan(GREENHOUSE_VENT_WIDTH + 0.15);
    const vent = INTERACTIVE_OPENABLES.find((o) => o.id === 'open-ghs-vent');
    expect(vent).toBeDefined();
    expect(vent!.x).toBeCloseTo(GREENHOUSE_VENT_POS.x, 6);
    expect(vent!.z).toBeCloseTo(GREENHOUSE_VENT_POS.z, 6);
    expect(vent!.rotY).toBeCloseTo(GREENHOUSE_VENT_ROT_Y, 6);
  });
});

describe('10. Sonnenlichtung-Staffelei', () => {
  it('Stützbein steht deutlich hinter den Vorderfüßen (Standfläche)', () => {
    expect(EASEL_REAR_FOOT.z).toBeLessThan(EASEL_FRONT_FEET[0].z - 0.4);
    expect(EASEL_FRONT_FEET[0].x).toBeLessThan(0);
    expect(EASEL_FRONT_FEET[1].x).toBeGreaterThan(0);
  });

  it('Bild hängt vor der Vorderbein-Ebene und über der Ablage', () => {
    const planeZ = getEaselFrontPlaneZ(EASEL_CANVAS.centerY);
    expect(planeZ).toBeLessThan(EASEL_FRONT_FEET[0].z);
    expect(planeZ).toBeGreaterThan(EASEL_FRONT_TOPS[0].z);
    const bottomY = EASEL_CANVAS.centerY - EASEL_CANVAS.height / 2;
    expect(bottomY).toBeGreaterThan(0.45);
    expect(EASEL_CANVAS.centerY + EASEL_CANVAS.height / 2).toBeLessThan(
      EASEL_FRONT_TOPS[0].y,
    );
  });
});

describe('14. Gartenhaustür: Blatt, Rahmen, Schwenkbereich', () => {
  it('Blatt füllt die Öffnung mit Spalt und steht über der Schwelle', () => {
    const leafRight = GARDEN_HOUSE_DOOR_LEAF.pivotX + GARDEN_HOUSE_DOOR_LEAF.width;
    expect(leafRight).toBeLessThan(GARDEN_HOUSE_DOOR_OPENING.rightX);
    expect(leafRight).toBeGreaterThan(GARDEN_HOUSE_DOOR_OPENING.rightX - 0.04);
    expect(GARDEN_HOUSE_DOOR_LEAF.pivotY).toBeGreaterThan(
      GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.03,
    );
    expect(
      GARDEN_HOUSE_DOOR_LEAF.pivotY + GARDEN_HOUSE_DOOR_LEAF.height,
    ).toBeLessThan(GARDEN_HOUSE_DOOR_OPENING.topY);
  });

  it('Innenzierleisten rahmen die Öffnung, ohne in sie zu ragen', () => {
    const trim = GARDEN_HOUSE_DOOR_INTERIOR_TRIM;
    expect(trim.leftCenterX + trim.width / 2).toBeLessThanOrEqual(
      GARDEN_HOUSE_DOOR_OPENING.leftX,
    );
    expect(trim.rightCenterX - trim.width / 2).toBeGreaterThanOrEqual(
      GARDEN_HOUSE_DOOR_OPENING.rightX,
    );
    expect(trim.headCenterY - trim.width / 2).toBeGreaterThanOrEqual(
      GARDEN_HOUSE_DOOR_OPENING.topY - 0.01,
    );
    // Auf der Raumseite der Wand
    expect(trim.faceZ).toBeLessThan(GARDEN_HOUSE_DOOR_OPENING.interiorFaceZ);
  });

  it('Garderobe steht außerhalb des Blattradius, Kollision folgt ihr', () => {
    const radius = getGardenHouseDoorSwingRadius(
      GARDEN_HOUSE_COAT_STAND_LOCAL.x,
      GARDEN_HOUSE_COAT_STAND_LOCAL.z,
    );
    expect(radius).toBeGreaterThan(GARDEN_HOUSE_DOOR_LEAF.width + 0.24);
    const obb = GARDEN_HOUSE_FURNITURE_OBBS.find(
      (o) =>
        Math.abs(o.x - (GARDEN_HOUSE_CENTER.x + GARDEN_HOUSE_COAT_STAND_LOCAL.x)) < 0.01 &&
        Math.abs(o.z - (GARDEN_HOUSE_CENTER.z + GARDEN_HOUSE_COAT_STAND_LOCAL.z)) < 0.01,
    );
    expect(obb).toBeDefined();
    // Öffnungswinkel unter 90 Grad + Reserve gegen Haustierkissen
    expect(GARDEN_HOUSE_DOOR_OPEN_ANGLE).toBeLessThan(Math.PI / 2);
    expect(GARDEN_HOUSE_DOOR_OPEN_ANGLE).toBeGreaterThan(1.35);
  });
});

describe('Sterngarten-Truhe steht vollständig auf dem Gelände', () => {
  it('Katalogeintrag nutzt Position/Drehung aus placementGeometry, ohne absoluteY', () => {
    const chest = INTERACTIVE_OPENABLES.find((o) => o.id === 'open-sg-chest');
    expect(chest).toBeDefined();
    expect(chest!.areaId).toBe('star-garden');
    expect(chest!.kind).toBe('chest');
    expect(chest!.x).toBe(STAR_GARDEN_CHEST_POS.x);
    expect(chest!.z).toBe(STAR_GARDEN_CHEST_POS.z);
    expect(chest!.rotY).toBeCloseTo(STAR_GARDEN_CHEST_ROT_Y, 6);
    expect(chest!.absoluteY).toBeUndefined();
    expect(chest!.colliderRadius).toBe(STAR_GARDEN_CHEST.colliderRadius);
  });

  it('Unterkante liegt an Position und allen Ecken >= Geländehöhe', () => {
    const groundY = getAreaHeight(
      'star-garden',
      STAR_GARDEN_CHEST_POS.x,
      STAR_GARDEN_CHEST_POS.z,
    );
    const originY = resolvePropWorldY(
      'star-garden',
      STAR_GARDEN_CHEST_POS.x,
      STAR_GARDEN_CHEST_POS.z,
    );
    const bottomY = originY + STAR_GARDEN_CHEST.bodyBottomLocalY;
    expect(bottomY).toBeGreaterThanOrEqual(groundY);
    expect(bottomY - groundY).toBeCloseTo(0.01, 6);
    for (const lx of [-STAR_GARDEN_CHEST.halfWidth, STAR_GARDEN_CHEST.halfWidth]) {
      for (const lz of [-STAR_GARDEN_CHEST.halfDepth, STAR_GARDEN_CHEST.halfDepth]) {
        const corner = benchLocalToWorld(
          STAR_GARDEN_CHEST_POS,
          STAR_GARDEN_CHEST_ROT_Y,
          { x: lx, z: lz },
        );
        expect(bottomY).toBeGreaterThanOrEqual(
          getAreaHeight('star-garden', corner.x, corner.z),
        );
      }
    }
    // Nicht im Mondbecken (Rim-Collider r = 2,28) und nicht in der Bank
    expect(
      Math.hypot(STAR_GARDEN_CHEST_POS.x, STAR_GARDEN_CHEST_POS.z),
    ).toBeGreaterThan(2.28 + STAR_GARDEN_CHEST.colliderRadius);
    expect(
      Math.hypot(
        STAR_GARDEN_CHEST_POS.x - STAR_GARDEN_BENCH_POS.x,
        STAR_GARDEN_CHEST_POS.z - STAR_GARDEN_BENCH_POS.z,
      ),
    ).toBeGreaterThan(0.82 + STAR_GARDEN_CHEST.colliderRadius);
  });

  it('Collider deckt die Grundfläche ab und schiebt die Figur heraus', () => {
    const halfDiagonal = Math.hypot(
      STAR_GARDEN_CHEST.halfWidth,
      STAR_GARDEN_CHEST.halfDepth,
    );
    expect(STAR_GARDEN_CHEST.colliderRadius).toBeGreaterThanOrEqual(
      halfDiagonal - 0.01,
    );
    const out = { x: 0, z: 0 };
    resolveCharacterWorldCollision(
      'star-garden',
      STAR_GARDEN_CHEST_POS.x + 0.1,
      STAR_GARDEN_CHEST_POS.z,
      [],
      out,
    );
    expect(
      Math.hypot(out.x - STAR_GARDEN_CHEST_POS.x, out.z - STAR_GARDEN_CHEST_POS.z),
    ).toBeGreaterThanOrEqual(
      STAR_GARDEN_CHEST.colliderRadius + CHARACTER_COLLIDER_RADIUS - 0.02,
    );
  });
});

describe('6b. Gewächshaus-Südeingang: Glas-, Sprossen- und Türlücke deckungsgleich', () => {
  const deg = (rad: number) => (rad * 180) / Math.PI;
  const normDeg = (rad: number) => ((deg(rad) % 360) + 360) % 360;

  it('Glaswand-/Sockellücke liegt bei phi = 90° (Süden), nicht im Osten', () => {
    // Wandkanten als Phi: thetaStart -> 67,5°, thetaEnde -> 112,5°
    expect(normDeg(greenhouseThetaToPhi(GREENHOUSE_WALL_THETA_START))).toBeCloseTo(67.5, 6);
    expect(
      normDeg(
        greenhouseThetaToPhi(
          GREENHOUSE_WALL_THETA_START + GREENHOUSE_WALL_THETA_LENGTH,
        ),
      ),
    ).toBeCloseTo(112.5, 6);
    // Lückenmitte = Eingangsmittelachse (Tür bei [0, r], phi = 90°)
    expect(deg(GREENHOUSE_ENTRANCE_PHI)).toBeCloseTo(90, 6);
    expect(deg(GREENHOUSE_ENTRANCE_HALF_ANGLE)).toBeCloseTo(22.5, 6);
    expect(Math.cos(GREENHOUSE_ENTRANCE_PHI)).toBeCloseTo(0, 6);
    expect(Math.sin(GREENHOUSE_ENTRANCE_PHI)).toBeCloseTo(1, 6);
    // Säulen idx 1/2 (22,5° + idx·45°) flankieren die Lücke exakt
    expect(22.5 + 1 * 45).toBeCloseTo(90 - 22.5, 6);
    expect(22.5 + 2 * 45).toBeCloseTo(90 + 22.5, 6);
  });

  it('Sprossenpfosten und Sprossenringe lassen dieselbe Lücke frei', () => {
    // 15°-Raster der Pfosten: 75/90/105 entfallen, 60/120 bleiben
    for (const d of [75, 90, 105]) {
      expect(isGreenhouseEntrancePhi((d * Math.PI) / 180)).toBe(true);
    }
    for (const d of [60, 120, 0, 180, 270]) {
      expect(isGreenhouseEntrancePhi((d * Math.PI) / 180)).toBe(false);
    }
    // Torus-Bogenlücke bei phi = −22,5°, rotY dreht sie auf 90°
    const ringGapCenterDeg = -22.5 - deg(GREENHOUSE_GLAZING_RING_ROT_Y);
    expect(ringGapCenterDeg).toBeCloseTo(90, 6);
  });

  it('Klappen-Aussparung liegt normiert im Wandbereich, Segmente positiv', () => {
    const gap = getGreenhouseVentGlassGap();
    const wallEnd = GREENHOUSE_WALL_THETA_START + GREENHOUSE_WALL_THETA_LENGTH;
    expect(gap.thetaStart).toBeGreaterThan(GREENHOUSE_WALL_THETA_START);
    expect(gap.thetaStart + gap.thetaLength).toBeLessThan(wallEnd);
    // Beide Glasband-Segmente links/rechts der Klappe haben echte Länge
    expect(gap.thetaStart - GREENHOUSE_WALL_THETA_START).toBeGreaterThan(0);
    expect(wallEnd - (gap.thetaStart + gap.thetaLength)).toBeGreaterThan(0);
    // Aussparungsmitte zeigt auf das Klappenfeld (phi = 277,5°, Norden)
    const gapCenterTheta = gap.thetaStart + gap.thetaLength / 2;
    expect(normDeg(greenhouseThetaToPhi(gapCenterTheta))).toBeCloseTo(
      normDeg(GREENHOUSE_VENT_FIELD_ANGLE),
      6,
    );
    expect(isGreenhouseEntrancePhi(greenhouseThetaToPhi(gapCenterTheta))).toBe(false);
  });
});
