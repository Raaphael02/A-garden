import { describe, expect, it } from 'vitest';
import {
  ARMCHAIR_CUSHION,
  ATTIC_CUSHIONS,
  BED_MATTRESS_TOP_Y,
  BED_PILLOWS,
  cushionHalfExtentsXZ,
  DECK_CUSHIONS,
  DECK_CUSHION_TOP_Y,
  DECO_BENCH_CUSHION,
  EASEL_CANVAS,
  EASEL_FRAME,
  EASEL_TRAY,
  getEaselCanvasFrameBottomY,
  getEaselCanvasFrameTopY,
  getEaselTrayCenterY,
  getHammockPillowPlacement,
  getSitRootYForSurface,
  getSkirtSitHemRootY,
  HAMMOCK_OCCUPIED_SEAT_FABRIC_Y,
  HAMMOCK_SEAT_POS,
  PICNIC_CUSHIONS,
  SEAT_SURFACE_Y,
  SIT_HIP_ABOVE_SURFACE,
  SIT_HIP_LOCAL_Y,
  SIT_BODY_PIVOT_Y,
  SKIRT_SIT_ROT_X,
  STAR_BENCH_CUSHION,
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
  getGreenhouseGlassWallSegments,
  getGreenhouseVentOpenerArm,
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
  GREENHOUSE_ENTRANCE_HALF_WIDTH,
  GREENHOUSE_ENTRANCE_HEADER_BOTTOM_Y,
  GREENHOUSE_GLAZING_RING_ARC,
  GREENHOUSE_GLASS_BOTTOM_Y,
  GREENHOUSE_GLASS_TOP_Y,
  GREENHOUSE_ENTRANCE_PHI,
  GREENHOUSE_GLAZING_RING_ROT_Y,
  GREENHOUSE_GLAZING_RING_YS,
  GREENHOUSE_GLASS_RADIUS,
  GREENHOUSE_VENT_BOTTOM_Y,
  GREENHOUSE_VENT_FIELD_ANGLE,
  GREENHOUSE_VENT_OPEN_ANGLE,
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
  STONE_STEPS,
  STONE_STEPS_SEAT_SURFACE_Y,
  TOADSTOOL_CAP,
  getToadstoolCapSurfaceY,
  getToadstoolSpotPlacements,
  ORCHID_AERIAL_ROOTS,
  ORCHID_BLOOMS,
  ORCHID_CLOCHE,
  ORCHID_LEAVES,
  ORCHID_STEM_POINTS,
  getOrchidGlassRadiusAtY,
} from './placementGeometry';
import { ROWBOAT_THWARTS } from './props/rowboatGeometry';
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

  it('Durchhang vertieft sich unter Gewicht, Vorderkante gibt nach', () => {
    const unoccupied = getHammockFabricLocalY(0.12, 0, 0);
    const occupied = getHammockFabricLocalY(0.12, 0, 1);
    expect(occupied).toBeLessThan(unoccupied - 0.05);
    // An den Spreizstäben bleibt der Stoff auf Stabhöhe (verankert)
    expect(getHammockFabricLocalY(0, HAMMOCK_SPREADER_OFFSET_Z, 1)).toBeCloseTo(
      HAMMOCK_SPREADER_LOCAL_Y,
      6,
    );
    // Vorderkante unter den Oberschenkeln flacher als unbesetzt
    expect(getHammockFabricLocalY(HAMMOCK_HALF_WIDTH, 0, 1)).toBeLessThan(
      getHammockFabricLocalY(HAMMOCK_HALF_WIDTH, 0, 0) - 0.1,
    );
    // Teilbesetzung liegt dazwischen (sanftes Einsinken)
    const half = getHammockFabricLocalY(0.12, 0, 0.5);
    expect(half).toBeLessThan(unoccupied);
    expect(half).toBeGreaterThan(occupied);
  });

  it('Sitzhöhe: Hüfte ruht auf der besetzten Stofffläche statt zu schweben', () => {
    // Hüfte = Sitzpunkt + Pivot-Offset + Hüftgelenkhöhe
    const hipY = HAMMOCK_SEAT_Y_OFFSET + SIT_BODY_PIVOT_Y + SIT_HIP_LOCAL_Y;
    expect(hipY - HAMMOCK_OCCUPIED_SEAT_FABRIC_Y).toBeCloseTo(
      SIT_HIP_ABOVE_SURFACE,
      6,
    );
    // Oberschenkel-Unterseite (Kapselradius 0,056) nahe am Stoff,
    // nicht wie früher ~0,14 m darüber
    expect(hipY - 0.056 - HAMMOCK_OCCUPIED_SEAT_FABRIC_Y).toBeLessThan(0.05);
    expect(HAMMOCK_SEAT_YAW).toBeCloseTo(Math.PI / 2, 6);
    const seat = INTERACTIVE_SEATS.find((s) => s.id === 'seat-th-hammock');
    expect(seat).toBeDefined();
    expect(seat!.seatX).toBe(HAMMOCK_SEAT_POS.x);
    expect(seat!.seatZ).toBe(HAMMOCK_SEAT_POS.z);
    expect(seat!.seatYOffset).toBe(HAMMOCK_SEAT_Y_OFFSET);
    expect(seat!.seatYaw).toBe(HAMMOCK_SEAT_YAW);
    expect(seat!.absoluteY).toBe(TREEHOUSE_DECK_HEIGHT);
    // Gesäß zur Vorderkante versetzt, Knie an der Stoffkante
    expect(HAMMOCK_SEAT_POS.x).toBeGreaterThan(HAMMOCK_POS.x);
    expect(HAMMOCK_SEAT_POS.x - HAMMOCK_POS.x + 0.21).toBeGreaterThan(
      HAMMOCK_HALF_WIDTH - 0.02,
    );
  });

  it('Kopfkissen liegt tangential auf der Stoffkurve und sinkt mit', () => {
    const pillow = getHammockPillowPlacement(0);
    // Positive X-Rotation: Normale zur Mattenmitte, kein Eingraben
    expect(pillow.rotation[0]).toBeGreaterThan(0.3);
    const fabricY = getHammockFabricLocalY(0, pillow.position[2], 0);
    expect(pillow.position[1]).toBeGreaterThan(fabricY);
    expect(pillow.position[1] - fabricY).toBeLessThan(pillow.size[1]);
    // Besetzt sinkt das Kissen mit der Stofffläche
    const occupiedPillow = getHammockPillowPlacement(1);
    expect(occupiedPillow.position[1]).toBeLessThan(pillow.position[1] - 0.02);
    // Vollständig innerhalb der Stoffbreite
    expect(pillow.size[0] / 2).toBeLessThan(HAMMOCK_HALF_WIDTH);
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

  it('Ausstellarm verbindet Rahmen und Flügel in jeder Lage', () => {
    for (const angle of [0, -GREENHOUSE_VENT_OPEN_ANGLE / 2, -GREENHOUSE_VENT_OPEN_ANGLE]) {
      const arm = getGreenhouseVentOpenerArm(angle);
      expect(arm.length).toBeGreaterThan(0.1);
      expect(arm.from[1]).toBeGreaterThan(GREENHOUSE_VENT_BOTTOM_Y);
      expect(arm.to[1]).toBeGreaterThan(GREENHOUSE_VENT_BOTTOM_Y);
      expect(arm.to[1]).toBeLessThan(GREENHOUSE_VENT_TOP_Y);
    }
    // Offen schwingt der Flügel-Anlenkpunkt nach außen (+Z lokal).
    const closed = getGreenhouseVentOpenerArm(0);
    const open = getGreenhouseVentOpenerArm(-GREENHOUSE_VENT_OPEN_ANGLE);
    expect(open.to[2]).toBeGreaterThan(closed.to[2] + 0.2);
    expect(open.length).toBeGreaterThan(closed.length);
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

  it('Ablage trägt die geneigte Rahmenunterkante, ohne sie zu durchdringen', () => {
    const trayTopY = getEaselTrayCenterY() + EASEL_TRAY.thickness / 2;
    expect(trayTopY).toBeCloseTo(getEaselCanvasFrameBottomY(), 6);
    // Rahmenunterkante liegt durch die Neigung unter centerY - height/2
    expect(getEaselCanvasFrameBottomY()).toBeLessThan(
      EASEL_CANVAS.centerY - EASEL_CANVAS.height / 2,
    );
    // Ablage breiter als der Rahmen, Lippe vor der Bildfläche
    expect(EASEL_TRAY.width).toBeGreaterThan(
      EASEL_CANVAS.width + EASEL_FRAME.overhang * 2,
    );
    // Rahmenoberkante unter den Beinspitzen (Oberklemme erreichbar)
    expect(getEaselCanvasFrameTopY()).toBeLessThan(EASEL_FRONT_TOPS[0].y);
  });

  it('Füße folgen dem Gelände (Staffelei steht auf Hang)', () => {
    const heights = [...EASEL_FRONT_FEET, EASEL_REAR_FOOT].map((foot) => {
      const cos = Math.cos(0.55);
      const sin = Math.sin(0.55);
      return getAreaHeight(
        'sunlit-glade',
        -5.4 + foot.x * cos + foot.z * sin,
        3.8 - foot.x * sin + foot.z * cos,
      );
    });
    // Echte Höhendifferenz zwischen den Füßen -> Fußhöhen müssen
    // einzeln aus dem Gelände kommen, nicht aus einer Ebene.
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.02);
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

  it('Sockel/Korpus an Position und allen Ecken: kein Versinken, kein Schweben', () => {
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
    // Korpus auf dem Sockel, deutlich über Gelände/Bewuchs
    expect(bottomY - groundY).toBeCloseTo(STAR_GARDEN_CHEST.plinthTopLocalY, 6);
    expect(STAR_GARDEN_CHEST.plinthBottomLocalY).toBeLessThan(0);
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
    // Sockel-Unterkante an allen Ecken im Gelände eingelassen,
    // Sockel-Oberkante = Korpusunterkante
    for (const lx of [
      -STAR_GARDEN_CHEST.plinthHalfWidth,
      STAR_GARDEN_CHEST.plinthHalfWidth,
    ]) {
      for (const lz of [
        -STAR_GARDEN_CHEST.plinthHalfDepth,
        STAR_GARDEN_CHEST.plinthHalfDepth,
      ]) {
        const corner = benchLocalToWorld(
          STAR_GARDEN_CHEST_POS,
          STAR_GARDEN_CHEST_ROT_Y,
          { x: lx, z: lz },
        );
        expect(
          originY + STAR_GARDEN_CHEST.plinthBottomLocalY,
        ).toBeLessThanOrEqual(getAreaHeight('star-garden', corner.x, corner.z));
      }
    }
    expect(STAR_GARDEN_CHEST.bodyBottomLocalY).toBe(
      STAR_GARDEN_CHEST.plinthTopLocalY,
    );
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
      STAR_GARDEN_CHEST.plinthHalfWidth,
      STAR_GARDEN_CHEST.plinthHalfDepth,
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

  it('Glaswand-/Sockellücke ist nur die Türöffnung im Süden, nicht die ganze Bucht', () => {
    const halfDeg = deg(GREENHOUSE_ENTRANCE_HALF_ANGLE);
    // Regression: Früher 45° Lücke (~6,5 m) bei nur ~3,2 m Tür —
    // beidseits der Tür fehlte die Wand. Jetzt Türbreite.
    expect(halfDeg).toBeLessThan(12);
    expect(
      Math.sin(GREENHOUSE_ENTRANCE_HALF_ANGLE) * GREENHOUSE_GLASS_RADIUS,
    ).toBeCloseTo(GREENHOUSE_ENTRANCE_HALF_WIDTH, 6);
    expect(normDeg(greenhouseThetaToPhi(GREENHOUSE_WALL_THETA_START))).toBeCloseTo(90 - halfDeg, 6);
    expect(
      normDeg(
        greenhouseThetaToPhi(
          GREENHOUSE_WALL_THETA_START + GREENHOUSE_WALL_THETA_LENGTH,
        ),
      ),
    ).toBeCloseTo(90 + halfDeg, 6);
    expect(deg(GREENHOUSE_ENTRANCE_PHI)).toBeCloseTo(90, 6);
    // Die flankierenden Säulen (67,5°/112,5°) stehen jetzt in der
    // verglasten Bucht, nicht an der Lückenkante.
    expect(isGreenhouseEntrancePhi((67.5 * Math.PI) / 180)).toBe(false);
    expect(isGreenhouseEntrancePhi((112.5 * Math.PI) / 180)).toBe(false);
  });

  it('Sprossenpfosten und Sprossenringe lassen dieselbe Lücke frei', () => {
    // 15°-Raster: nur 90° (Türmitte) entfällt; 75°/105° stehen in
    // den fest verglasten Seitenfeldern neben der Tür.
    expect(isGreenhouseEntrancePhi(Math.PI / 2)).toBe(true);
    for (const d of [60, 75, 105, 120, 0, 180, 270]) {
      expect(isGreenhouseEntrancePhi((d * Math.PI) / 180)).toBe(false);
    }
    // Torus-Bogen = Wandlänge, Lückenmitte nach rotY bei phi = 90°
    expect(GREENHOUSE_GLAZING_RING_ARC).toBeCloseTo(GREENHOUSE_WALL_THETA_LENGTH, 9);
    const ringGapCenterDeg =
      -deg(GREENHOUSE_ENTRANCE_HALF_ANGLE) - deg(GREENHOUSE_GLAZING_RING_ROT_Y);
    expect(ringGapCenterDeg).toBeCloseTo(90, 6);
  });

  it('Klappen-Aussparung liegt normiert im Wandbereich, Segmente positiv', () => {
    const gap = getGreenhouseVentGlassGap();
    const wallEnd = GREENHOUSE_WALL_THETA_START + GREENHOUSE_WALL_THETA_LENGTH;
    expect(gap.thetaStart).toBeGreaterThan(GREENHOUSE_WALL_THETA_START);
    expect(gap.thetaStart + gap.thetaLength).toBeLessThan(wallEnd);
    expect(gap.thetaStart - GREENHOUSE_WALL_THETA_START).toBeGreaterThan(0);
    expect(wallEnd - (gap.thetaStart + gap.thetaLength)).toBeGreaterThan(0);
    const gapCenterTheta = gap.thetaStart + gap.thetaLength / 2;
    expect(normDeg(greenhouseThetaToPhi(gapCenterTheta))).toBeCloseTo(
      normDeg(GREENHOUSE_VENT_FIELD_ANGLE),
      6,
    );
    expect(isGreenhouseEntrancePhi(greenhouseThetaToPhi(gapCenterTheta))).toBe(false);
  });

  it('Glaswand deckt 360° ab — außer Türöffnung und Klappe', () => {
    const segments = getGreenhouseGlassWallSegments();
    for (const seg of segments) {
      expect(seg.thetaLength).toBeGreaterThan(0);
      expect(seg.height).toBeGreaterThan(0);
    }
    const covered = (phi: number, y: number) => {
      // Phi -> Theta (CylinderGeometry), auf Segmentbereiche prüfen.
      const theta = Math.PI / 2 - phi;
      return segments.some((seg) => {
        if (y < seg.centerY - seg.height / 2 || y > seg.centerY + seg.height / 2) {
          return false;
        }
        // Theta modulo 2π in [thetaStart, thetaStart+thetaLength] bringen
        let t = theta;
        while (t < seg.thetaStart) t += Math.PI * 2;
        while (t >= seg.thetaStart + Math.PI * 2) t -= Math.PI * 2;
        return t <= seg.thetaStart + seg.thetaLength + 1e-9;
      });
    };
    const ventPhi = GREENHOUSE_VENT_FIELD_ANGLE;
    for (let d = 0; d < 360; d += 1.5) {
      const phi = (d * Math.PI) / 180;
      const inEntrance = isGreenhouseEntrancePhi(phi);
      // Unteres Band (unter Klappe): nur Türöffnung offen.
      expect(covered(phi, 0.8), `phi=${d} y=0.8`).toBe(!inEntrance);
      // Klappenband: zusätzlich Klappenfeld offen.
      const inVent =
        Math.abs(((d - deg(ventPhi) + 540) % 360) - 180) <
        deg((GREENHOUSE_VENT_WIDTH / 2) / GREENHOUSE_GLASS_RADIUS);
      expect(covered(phi, (GREENHOUSE_VENT_BOTTOM_Y + GREENHOUSE_VENT_TOP_Y) / 2), `phi=${d} vent`).toBe(
        !inEntrance && !inVent,
      );
      // Oberes Band inkl. Kopfband über der Tür: rundum geschlossen.
      expect(covered(phi, 3.3), `phi=${d} y=3.3`).toBe(true);
      expect(covered(phi, GREENHOUSE_GLASS_TOP_Y - 0.02), `phi=${d} top`).toBe(true);
      expect(covered(phi, GREENHOUSE_GLASS_BOTTOM_Y + 0.02), `phi=${d} bottom`).toBe(!inEntrance);
    }
    // Kopfband beginnt über dem Sturz und reicht bis zur Kuppel.
    const header = segments.find((seg) => seg.kind === 'entrance-header');
    expect(header).toBeDefined();
    expect(header!.centerY - header!.height / 2).toBeCloseTo(
      GREENHOUSE_ENTRANCE_HEADER_BOTTOM_Y,
      6,
    );
    expect(header!.centerY + header!.height / 2).toBeCloseTo(GREENHOUSE_GLASS_TOP_Y, 6);
  });
});

describe('Sitzpose & Rock', () => {
  it('Sitzpunkt liegt unter der Sitzfläche, Hüfte knapp darüber', () => {
    const surfaceY = 0.45;
    const rootY = getSitRootYForSurface(surfaceY);
    expect(rootY).toBeLessThan(surfaceY);
    const hipY = rootY + SIT_BODY_PIVOT_Y + SIT_HIP_LOCAL_Y;
    expect(hipY - surfaceY).toBeCloseTo(SIT_HIP_ABOVE_SURFACE, 6);
  });

  it('Rocksaum fällt vorn über die Oberschenkel, hinten nicht durch die Fläche', () => {
    expect(SKIRT_SIT_ROT_X).toBeGreaterThan(0);
    const frontHem = getSkirtSitHemRootY(true);
    const backHem = getSkirtSitHemRootY(false);
    // Vorn tiefer als hinten
    expect(frontHem).toBeLessThan(backHem - 0.08);
    // Relativ zur Sitzfläche (Root = Fläche - 0,105): hinterer Saum
    // über der Fläche, vorderer Saum an der Flächenkante
    const surfaceY = 0.45;
    const rootY = getSitRootYForSurface(surfaceY);
    expect(rootY + backHem).toBeGreaterThan(surfaceY);
    expect(Math.abs(rootY + frontHem - surfaceY)).toBeLessThan(0.03);
  });
});

describe('Kissen liegen vollständig auf ihrer Sitz-/Liegefläche', () => {
  it('Bettkissen auf der Matratze, ohne Kopfteil/Bettkanten-Kontakt', () => {
    for (const pillow of BED_PILLOWS) {
      const { halfX, halfZ } = cushionHalfExtentsXZ(pillow);
      // Drehung um Z hebt die Kopfkante: X-Ausdehnung wächst leicht
      const tiltExtra = (pillow.size[1] / 2) * Math.abs(Math.sin(pillow.rotation[2]));
      expect(pillow.position[0] - halfX - tiltExtra).toBeGreaterThan(-0.49);
      expect(pillow.position[0] + halfX + tiltExtra).toBeLessThan(0.005);
      expect(Math.abs(pillow.position[2]) + halfZ).toBeLessThan(0.33);
      // Unterkante mit wenigen mm Kompression auf der Matratze
      const bottom =
        pillow.position[1] -
        (pillow.size[1] / 2) * Math.cos(pillow.rotation[2]) -
        (pillow.size[0] / 2) * Math.abs(Math.sin(pillow.rotation[2]));
      expect(bottom).toBeLessThanOrEqual(BED_MATTRESS_TOP_Y);
      expect(bottom).toBeGreaterThan(BED_MATTRESS_TOP_Y - 0.015);
    }
    // Kissen überlappen einander nicht
    const gap =
      Math.abs(BED_PILLOWS[1].position[2] - BED_PILLOWS[0].position[2]) -
      (BED_PILLOWS[0].size[2] + BED_PILLOWS[1].size[2]) / 2;
    expect(gap).toBeGreaterThan(0);
  });

  it('Sesselkissen zwischen Rückenlehne und Armlehnen', () => {
    const c = ARMCHAIR_CUSHION;
    expect(c.position[0] - c.size[0] / 2).toBeGreaterThanOrEqual(-0.17);
    expect(c.position[0] + c.size[0] / 2).toBeLessThan(0.31);
    expect(Math.abs(c.position[2]) + c.size[2] / 2).toBeLessThan(0.2);
    const bottom = c.position[1] - c.size[1] / 2;
    expect(bottom).toBeLessThanOrEqual(0.32);
    expect(bottom).toBeGreaterThan(0.32 - 0.015);
  });

  it('Deck-Kissen direkt auf den Planken, Sitzhöhe aus Oberkante', () => {
    for (const cushion of DECK_CUSHIONS) {
      const bottom = cushion.position[1] - cushion.size[1] / 2;
      expect(bottom).toBeLessThanOrEqual(0);
      expect(bottom).toBeGreaterThan(-0.015);
    }
    expect(DECK_CUSHION_TOP_Y).toBeCloseTo(
      DECK_CUSHIONS[0].position[1] + DECK_CUSHIONS[0].size[1] / 2,
      6,
    );
  });

  it('Dachboden-Kissen vollständig auf der Nest-Basis, ohne Überlappung', () => {
    for (const cushion of ATTIC_CUSHIONS) {
      const { halfX, halfZ } = cushionHalfExtentsXZ(cushion);
      const cornerRadius = Math.hypot(
        Math.abs(cushion.position[0]) + halfX,
        Math.abs(cushion.position[2]) + halfZ,
      );
      // Ecken innerhalb der runden Basis (r = 0,42) — konservativ
      // über die AABB-Ecke geprüft
      expect(cornerRadius).toBeLessThan(0.52);
      const centerDist = Math.hypot(cushion.position[0], cushion.position[2]);
      const halfDiag = Math.hypot(cushion.size[0] / 2, cushion.size[2] / 2);
      expect(centerDist + halfDiag).toBeLessThan(0.42);
      const bottom = cushion.position[1] - cushion.size[1] / 2;
      expect(bottom).toBeLessThanOrEqual(0.14);
      expect(bottom).toBeGreaterThan(0.14 - 0.015);
    }
    const dist = Math.hypot(
      ATTIC_CUSHIONS[0].position[0] - ATTIC_CUSHIONS[1].position[0],
      ATTIC_CUSHIONS[0].position[2] - ATTIC_CUSHIONS[1].position[2],
    );
    expect(dist).toBeGreaterThan(0.3);
  });

  it('Picknick-Kissen vollständig auf der Decke', () => {
    for (const cushion of PICNIC_CUSHIONS) {
      const { halfX, halfZ } = cushionHalfExtentsXZ(cushion);
      expect(Math.abs(cushion.position[0]) + halfX).toBeLessThan(0.84);
      expect(Math.abs(cushion.position[2]) + halfZ).toBeLessThan(0.68);
      const bottom = cushion.position[1] - cushion.size[1] / 2;
      expect(bottom).toBeLessThanOrEqual(0.0275);
      expect(bottom).toBeGreaterThan(0.0275 - 0.015);
    }
  });

  it('Mondbank- und Deko-Bank-Kissen mit Randabstand auf der Fläche', () => {
    const bench = STAR_BENCH_CUSHION;
    expect(Math.abs(bench.position[0]) + bench.size[0] / 2).toBeLessThan(0.74);
    expect(Math.abs(bench.position[2]) + bench.size[2] / 2).toBeLessThan(0.24);
    expect(bench.position[1] - bench.size[1] / 2).toBeGreaterThan(0.46 - 0.015);
    expect(bench.position[1] - bench.size[1] / 2).toBeLessThanOrEqual(0.46);

    const deco = DECO_BENCH_CUSHION;
    expect(Math.abs(deco.position[2]) + deco.size[2] / 2).toBeLessThanOrEqual(0.17);
    expect(deco.position[1] - deco.size[1] / 2).toBeGreaterThan(0.4125 - 0.015);
    expect(deco.position[1] - deco.size[1] / 2).toBeLessThanOrEqual(0.4125);
  });
});

describe('Alle Katalog-Sitzpunkte passen zur Sitzfläche', () => {
  it('Hüfte liegt bei jedem Sitz ~0,095 m über der Fläche', () => {
    const surfaceByKind: Record<string, number> = {
      'moss-log': SEAT_SURFACE_Y.mossLog,
      hammock: HAMMOCK_OCCUPIED_SEAT_FABRIC_Y,
      'stone-steps': SEAT_SURFACE_Y.stoneSteps,
      'iron-bench': SEAT_SURFACE_Y.slatBench,
      'toadstool-seat': SEAT_SURFACE_Y.toadstool,
      'birch-bench': SEAT_SURFACE_Y.slatBench,
      rowboat: SEAT_SURFACE_Y.rowboat,
    };
    for (const seat of INTERACTIVE_SEATS) {
      const surface = surfaceByKind[seat.kind];
      expect(surface, seat.id).toBeDefined();
      const hipY = seat.seatYOffset + SIT_BODY_PIVOT_Y + SIT_HIP_LOCAL_Y;
      expect(hipY - surface, seat.id).toBeCloseTo(SIT_HIP_ABOVE_SURFACE, 6);
    }
  });
});

describe('Restdefekte Sitzflächen, Pilzpunkte und Orchideen-Cloche', () => {
  it('Steinstufen-Sitzfläche ist exakt die mittlere Stufe', () => {
    expect(STONE_STEPS).toHaveLength(3);
    expect(STONE_STEPS[1].x).toBe(0);
    expect(STONE_STEPS_SEAT_SURFACE_Y).toBeCloseTo(0.3, 10);
    expect(SEAT_SURFACE_Y.stoneSteps).toBe(STONE_STEPS_SEAT_SURFACE_Y);
    for (const step of STONE_STEPS) {
      expect(step.centerY - step.height / 2).toBeCloseTo(0, 10);
    }
  });

  it('Ruderboot-Sitzfläche ist exakt die mittlere Ducht', () => {
    expect(SEAT_SURFACE_Y.rowboat).toBe(ROWBOAT_THWARTS[1].topY);
  });

  it('alle Fliegenpilz-Hutpunkte ragen sichtbar aus dem Hut, schweben aber nicht', () => {
    const halfHeight = TOADSTOOL_CAP.spotRadius * TOADSTOOL_CAP.spotScaleY;
    for (const spot of getToadstoolSpotPlacements()) {
      const [x, y, z] = spot.position;
      expect(spot.surfaceY).toBeCloseTo(getToadstoolCapSurfaceY(x, z), 10);
      expect(y + halfHeight).toBeGreaterThan(spot.surfaceY + 0.008);
      expect(y - halfHeight).toBeLessThan(spot.surfaceY);
      expect(y).toBeLessThan(spot.surfaceY);
    }
    expect(SEAT_SURFACE_Y.toadstool).toBeLessThan(getToadstoolCapSurfaceY(0, 0));
  });

  it('Orchideenblüten, Blätter und Luftwurzeln bleiben in der Glasglocke', () => {
    expect(ORCHID_BLOOMS.length).toBeGreaterThanOrEqual(4);
    for (const bloom of ORCHID_BLOOMS) {
      const [x, y, z] = bloom.position;
      const radial = Math.hypot(x, z) + bloom.radius;
      expect(radial).toBeLessThan(getOrchidGlassRadiusAtY(y));
      expect(y + bloom.radius).toBeLessThan(ORCHID_CLOCHE.glassTopY);
      expect(y - bloom.radius).toBeGreaterThan(ORCHID_CLOCHE.soilY);
    }
    for (const leaf of ORCHID_LEAVES) {
      const [x, y, z] = leaf.position;
      expect(Math.hypot(x, z) + leaf.length / 2).toBeLessThan(
        getOrchidGlassRadiusAtY(y) + 0.02,
      );
    }
    for (const root of ORCHID_AERIAL_ROOTS) {
      for (const [x, y, z] of root) {
        expect(Math.hypot(x, z)).toBeLessThan(getOrchidGlassRadiusAtY(y));
      }
    }
    // Stängel verbindet Substrat und oberste Blüte ohne Sprung.
    expect(ORCHID_STEM_POINTS[0][1]).toBeCloseTo(ORCHID_CLOCHE.soilY + 0.015, 10);
    const topStem = ORCHID_STEM_POINTS[ORCHID_STEM_POINTS.length - 1];
    const topBloom = ORCHID_BLOOMS[2].position;
    expect(Math.hypot(topStem[0] - topBloom[0], topStem[2] - topBloom[2])).toBeLessThan(0.04);
    expect(ORCHID_CLOCHE.baseRadiusBottom).toBe(0.3);
  });
});
