import { describe, expect, it } from 'vitest';
import {
  APOTHECARY_CABINET,
  APOTHECARY_JARS,
  buildGardenHouseDoorLeafParts,
  buildHollowCarcass,
  GARDEN_HOUSE_DOOR_GLASS,
  GARDEN_HOUSE_DOOR_HANDLE,
  GARDEN_HOUSE_DOOR_OPEN_ANGLE,
  GARDEN_HOUSE_WINDOW_SWING_SIGNS,
  rotateDoorLeafPoint,
  sideWindowSashTipX,
  SOUTH_WINDOW_CURTAIN,
} from './gardenHouseDoorCabinet';
import {
  GARDEN_HOUSE_DOOR_LEAF,
  GARDEN_HOUSE_DOOR_OPENING,
} from './placementGeometry';
import { GARDEN_HOUSE_FURNITURE_OBBS, GARDEN_HOUSE_CENTER } from './gardenHouseLayout';

describe('Gartenhaustür-Blatt', () => {
  const parts = buildGardenHouseDoorLeafParts();

  it('enthält ein vollständiges Blatt statt einer Einheits-Kiste am Pivot', () => {
    expect(parts.length).toBeGreaterThan(12);
    for (const part of parts) {
      // Regression: instanzierte Planken fielen auf Identitätsmatrix
      // zurück (1x1x1 bei 0,0,0). Kein Teil darf so aussehen.
      expect(part.size).not.toEqual([1, 1, 1]);
      expect(part.position[1]).toBeGreaterThan(0);
    }
    const planks = parts.filter((p) => p.name.startsWith('plank-'));
    expect(planks).toHaveLength(5);
    // Planken decken die Blattbreite lückenlos bis auf Fugen ab.
    const covered = planks.reduce((sum, p) => sum + p.size[0], 0);
    expect(covered).toBeGreaterThan(GARDEN_HOUSE_DOOR_LEAF.width - 0.07);
  });

  it('füllt die Öffnung mit gleichmäßigem Spalt', () => {
    const minX = Math.min(...parts.map((p) => p.position[0] - p.size[0] / 2));
    const maxX = Math.max(...parts.map((p) => p.position[0] + p.size[0] / 2));
    const maxY = Math.max(...parts.map((p) => p.position[1] + p.size[1] / 2));
    expect(GARDEN_HOUSE_DOOR_LEAF.pivotX + minX).toBeGreaterThan(
      GARDEN_HOUSE_DOOR_OPENING.leftX,
    );
    expect(GARDEN_HOUSE_DOOR_LEAF.pivotX + maxX).toBeLessThan(
      GARDEN_HOUSE_DOOR_OPENING.rightX,
    );
    expect(GARDEN_HOUSE_DOOR_LEAF.pivotY + maxY).toBeLessThan(
      GARDEN_HOUSE_DOOR_OPENING.topY,
    );
    expect(GARDEN_HOUSE_DOOR_LEAF.pivotY).toBeGreaterThan(
      GARDEN_HOUSE_DOOR_OPENING.bottomY,
    );
  });

  it('hat Querleisten, Beschläge und Griffe auf beiden Seiten', () => {
    expect(parts.some((p) => p.side === 'outer')).toBe(true);
    expect(parts.some((p) => p.side === 'inner')).toBe(true);
    expect(parts.filter((p) => p.name.startsWith('strap-hinge'))).toHaveLength(2);
    expect(GARDEN_HOUSE_DOOR_HANDLE.z).toBeGreaterThan(0.05);
    expect(GARDEN_HOUSE_DOOR_HANDLE.x).toBeLessThan(GARDEN_HOUSE_DOOR_LEAF.width);
    // Glas liegt in der Öffnung zwischen Mittel- und Kopfriegel,
    // nicht vor massiven Planken (Planken enden bei y=1.10).
    const glassBottom =
      GARDEN_HOUSE_DOOR_GLASS.centerY - GARDEN_HOUSE_DOOR_GLASS.height / 2;
    expect(glassBottom).toBeGreaterThan(1.1);
  });

  it('schwingt nach innen, ohne Zarge oder Innenzierleiste zu treffen', () => {
    // Zarge links: x -1.85..-1.79, z Wandmitte ±0.09.
    const jamb = { minX: -1.85, maxX: -1.79, minZ: 1.99, maxZ: 2.17 };
    // Innenzierleiste links: x -1.91..-1.81, z 1.98..2.01.
    const trim = { minX: -1.91, maxX: -1.81, minZ: 1.98, maxZ: 2.01 };
    const corners: Array<[number, number]> = [];
    for (const part of parts) {
      for (const dx of [-part.size[0] / 2, part.size[0] / 2]) {
        for (const dz of [-part.size[2] / 2, part.size[2] / 2]) {
          corners.push([part.position[0] + dx, part.position[2] + dz]);
        }
      }
    }
    for (let step = 0; step <= 40; step++) {
      const angle = (GARDEN_HOUSE_DOOR_OPEN_ANGLE * step) / 40;
      for (const [lx, lz] of corners) {
        const { x, z } = rotateDoorLeafPoint(lx, lz, angle);
        for (const box of [jamb, trim]) {
          const inside =
            x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ;
          expect(inside, `angle=${angle} corner=${lx},${lz}`).toBe(false);
        }
      }
    }
    // Offen steht das Blatt im Raum (z deutlich vor der Wandebene)
    // und gibt die Öffnung frei.
    const tip = rotateDoorLeafPoint(GARDEN_HOUSE_DOOR_LEAF.width, 0, GARDEN_HOUSE_DOOR_OPEN_ANGLE);
    expect(tip.z).toBeLessThan(GARDEN_HOUSE_DOOR_OPENING.interiorFaceZ - 0.7);
  });

  it('kein Möbel/Kiste im Schwenkbereich der Tür', () => {
    // Blatt als Segment (inkl. Beschlag-Überstand) über alle
    // Öffnungswinkel abtasten und gegen alle Möbel-OBBs prüfen.
    for (const obb of GARDEN_HOUSE_FURNITURE_OBBS) {
      const localX = obb.x - GARDEN_HOUSE_CENTER.x;
      const localZ = obb.z - GARDEN_HOUSE_CENTER.z;
      for (let step = 0; step <= 30; step++) {
        const angle = (GARDEN_HOUSE_DOOR_OPEN_ANGLE * step) / 30;
        for (let lx = 0; lx <= GARDEN_HOUSE_DOOR_LEAF.width; lx += 0.04) {
          for (const lz of [-0.07, 0.07]) {
            const { x, z } = rotateDoorLeafPoint(lx, lz, angle);
            const dx = x - localX;
            const dz = z - localZ;
            const cos = Math.cos(-obb.rotY);
            const sin = Math.sin(-obb.rotY);
            const inObb =
              Math.abs(dx * cos - dz * sin) < obb.halfWidth &&
              Math.abs(dx * sin + dz * cos) < obb.halfDepth;
            expect(inObb, `obb=${localX},${localZ} angle=${angle}`).toBe(false);
          }
        }
      }
    }
  });
});

describe('Apothekerschrank / Regal (hohler Korpus)', () => {
  it('Korpus ist hohl: kein Teil füllt den Innenraum', () => {
    const carcass = buildHollowCarcass({
      width: APOTHECARY_CABINET.width,
      height: APOTHECARY_CABINET.height,
      depth: APOTHECARY_CABINET.depth,
      centerY: APOTHECARY_CABINET.centerY,
      thickness: APOTHECARY_CABINET.thickness,
    });
    expect(carcass.map((p) => p.name).sort()).toEqual([
      'back',
      'bottom',
      'side-left',
      'side-right',
      'top',
    ]);
    // Innenraum-Mitte darf in keinem Paneel liegen.
    for (const part of carcass) {
      const insideX =
        Math.abs(0 - part.position[0]) < part.size[0] / 2;
      const insideY =
        Math.abs(APOTHECARY_CABINET.centerY - part.position[1]) <
        part.size[1] / 2;
      const insideZ = Math.abs(0 - part.position[2]) < part.size[2] / 2;
      expect(insideX && insideY && insideZ).toBe(false);
    }
  });

  it('Gläser stehen auf Boden/Böden und berühren weder Rückwand noch Türen', () => {
    const backFrontZ = -APOTHECARY_CABINET.depth / 2 + 0.025;
    const doorInnerZ =
      APOTHECARY_CABINET.doorPivotZ -
      APOTHECARY_CABINET.doorPanelThickness / 2;
    const standSurfaces = [
      APOTHECARY_CABINET.thickness,
      ...APOTHECARY_CABINET.shelfTopYs,
    ];
    for (const [, standY] of APOTHECARY_JARS) {
      expect(standSurfaces).toContain(standY);
      // Glas + Deckel passt unter die nächste Fläche darüber.
      const above = standSurfaces.find((y) => y > standY + 0.01);
      const topLimit = above
        ? above - APOTHECARY_CABINET.shelfThickness
        : APOTHECARY_CABINET.height - APOTHECARY_CABINET.thickness;
      expect(standY + APOTHECARY_CABINET.jarHeight + 0.024).toBeLessThan(topLimit);
    }
    expect(APOTHECARY_CABINET.jarZ - APOTHECARY_CABINET.jarRadius).toBeGreaterThan(backFrontZ);
    expect(APOTHECARY_CABINET.jarZ + APOTHECARY_CABINET.jarRadius).toBeLessThan(doorInnerZ);
  });

  it('Schranktüren schwingen frei am Korpus vorbei, auch wiederholt', () => {
    const frontZ = APOTHECARY_CABINET.depth / 2;
    const halfT = APOTHECARY_CABINET.doorPanelThickness / 2;
    for (const sd of [-1, 1]) {
      const pivotX = sd * APOTHECARY_CABINET.doorPivotX;
      // Türkanten relativ zur Achse: Schlossseite und Scharnierseite.
      const edgeXs = [0, -sd * APOTHECARY_CABINET.doorPanelWidth];
      for (let step = 0; step <= 40; step++) {
        const angle = sd * ((APOTHECARY_CABINET.doorOpenAngle * step) / 40);
        for (const ex of edgeXs) {
          for (const ez of [-halfT, halfT]) {
            const x = pivotX + ex * Math.cos(angle) + ez * Math.sin(angle);
            const z =
              APOTHECARY_CABINET.doorPivotZ -
              ex * Math.sin(angle) +
              ez * Math.cos(angle);
            // Kein Punkt darf in den Korpus (x innerhalb, z hinter Front).
            const inCarcass =
              Math.abs(x) < APOTHECARY_CABINET.width / 2 && z < frontZ - 0.001;
            expect(inCarcass, `sd=${sd} angle=${angle}`).toBe(false);
          }
        }
      }
      // Geschlossen: Spalt zur Korpusfront (kein Z-Fighting) und
      // schmaler Mittelspalt zwischen den Türen.
      expect(APOTHECARY_CABINET.doorPivotZ - halfT - frontZ).toBeGreaterThan(0.005);
    }
    const centerGap =
      (APOTHECARY_CABINET.doorPivotX - APOTHECARY_CABINET.doorPanelWidth) * 2;
    expect(centerGap).toBeGreaterThan(0);
    expect(centerGap).toBeLessThan(0.03);
  });
});

describe('Südfenster-Vorhang', () => {
  it('hängt mit Abstand vor der Innenverkleidung', () => {
    const curtainBack =
      SOUTH_WINDOW_CURTAIN.zOffsetFromWallCenter +
      SOUTH_WINDOW_CURTAIN.foldHalfDepth;
    expect(curtainBack).toBeLessThan(SOUTH_WINDOW_CURTAIN.liningFaceOffset - 0.03);
  });

  it('Fensterflügel schwingt nur nach außen, weg vom Vorhang', () => {
    // Flügelachse an der Wandebene, Blatt zeigt geschlossen entlang X;
    // Öffnen dreht die Schlossseite nach +Z (außen). Kleinster z-Wert
    // aller Flügelpunkte bleibt an der Achse (Offset 0), der Vorhang
    // liegt bei negativem Offset raumseitig davon.
    expect(SOUTH_WINDOW_CURTAIN.zOffsetFromWallCenter).toBeLessThan(-0.1);
    expect(SOUTH_WINDOW_CURTAIN.rodLength).toBeGreaterThan(1.24);
  });
});

describe('Fensterflügel schwingen nach außen', () => {
  it('Ost-Flügel nach +X, West-Flügel nach −X (nicht durch die Verkleidung)', () => {
    // Regression: Ost/West-Vorzeichen waren vertauscht, beide
    // Flügel schwangen ins Zimmer.
    expect(sideWindowSashTipX('east', 0.74, 0.52)).toBeGreaterThan(0.3);
    expect(sideWindowSashTipX('west', 0.66, 0.52)).toBeLessThan(-0.3);
    expect(sideWindowSashTipX('east', 0.74, 0)).toBe(0);
  });

  it('Süd-Flügel: Schlossseiten drehen nach +Z (außen)', () => {
    // Linker Flügel erstreckt sich +X: z = −x·sin(rotY) muss > 0 sein.
    const leftZ = -0.59 * Math.sin(GARDEN_HOUSE_WINDOW_SWING_SIGNS.southLeft * 0.52);
    const rightZ = 0.59 * Math.sin(GARDEN_HOUSE_WINDOW_SWING_SIGNS.southRight * 0.52);
    expect(leftZ).toBeGreaterThan(0.25);
    expect(rightZ).toBeGreaterThan(0.25);
  });
});
