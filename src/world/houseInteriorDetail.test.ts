import { describe, expect, it } from 'vitest';
import {
  WAINSCOT_BOARD_CENTER_Y,
  WAINSCOT_BOARD_HEIGHT,
  WAINSCOT_GAP,
  WAINSCOT_RAIL_CENTER_Y,
  WAINSCOT_RAIL_HEIGHT,
  buildAtticDetailLayout,
  buildInteriorDetailLayout,
} from './houseInteriorDetail';
import {
  GARDEN_HOUSE_ATTIC_HALF_W,
  GARDEN_HOUSE_INTERIOR_HALF_D,
  GARDEN_HOUSE_INTERIOR_HALF_W,
  GARDEN_HOUSE_ROOF_PITCH,
} from './gardenHouseLayout';

function allItems(layout: ReturnType<typeof buildInteriorDetailLayout>) {
  return Object.values(layout).flat();
}

describe('Gartenhaus-Innenraum-Details (Punkt 13)', () => {
  it('liefert dichte, aber instanzierte Details in allen Materialgruppen', () => {
    const full = buildInteriorDetailLayout('full');
    const reduced = buildInteriorDetailLayout('reduced');
    expect(allItems(full).length).toBeGreaterThan(180);
    expect(allItems(reduced).length).toBeGreaterThan(100);
    expect(allItems(reduced).length).toBeLessThan(allItems(full).length);
    for (const group of Object.values(full)) {
      expect(group.length).toBeGreaterThan(0);
    }
  });

  it('alle Teile liegen innerhalb der Innenmaße und unter der Decke', () => {
    for (const item of allItems(buildInteriorDetailLayout('full'))) {
      const [x, y, z] = item.position;
      expect(Math.abs(x)).toBeLessThanOrEqual(GARDEN_HOUSE_INTERIOR_HALF_W);
      expect(Math.abs(z)).toBeLessThanOrEqual(GARDEN_HOUSE_INTERIOR_HALF_D);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y + item.scale[1] / 2).toBeLessThanOrEqual(2.28);
    }
  });

  it('Deckenbalken spannen wand-zu-wand (keine schwebenden Balken)', () => {
    const joists = buildInteriorDetailLayout('full').timber.filter(
      (i) => i.position[1] > 2.1 && i.scale[0] > 4,
    );
    expect(joists.length).toBeGreaterThanOrEqual(5);
    for (const joist of joists) {
      expect(joist.scale[0]).toBeCloseTo(GARDEN_HOUSE_INTERIOR_HALF_W * 2);
    }
  });
});

describe('Vertäfelung Sockelzone (grüner Streifen)', () => {
  it('Leiste überlappt die Brettoberkante statt Fuge zu lassen', () => {
    const boardTop = WAINSCOT_BOARD_CENTER_Y + WAINSCOT_BOARD_HEIGHT / 2;
    const railBottom = WAINSCOT_RAIL_CENTER_Y - WAINSCOT_RAIL_HEIGHT / 2;
    expect(boardTop).toBeGreaterThanOrEqual(railBottom + 0.02);
    expect(WAINSCOT_GAP).toBeLessThanOrEqual(0.008);
  });

  it('Bretter decken Nordwand Ecke-zu-Ecke ohne Endspalten ab', () => {
    for (const tier of ['full', 'reduced'] as const) {
      const boards = buildInteriorDetailLayout(tier).timber
        .filter(
          (i) =>
            Math.abs(i.position[1] - WAINSCOT_BOARD_CENTER_Y) < 1e-9 &&
            i.position[2] < -GARDEN_HOUSE_INTERIOR_HALF_D + 0.05 &&
            i.scale[1] === WAINSCOT_BOARD_HEIGHT &&
            i.scale[0] < 1,
        )
        .sort((a, b) => a.position[0] - b.position[0]);
      expect(boards.length).toBeGreaterThan(5);
      const first = boards[0];
      const last = boards[boards.length - 1];
      expect(first.position[0] - first.scale[0] / 2).toBeLessThanOrEqual(
        -GARDEN_HOUSE_INTERIOR_HALF_W + 0.01,
      );
      expect(last.position[0] + last.scale[0] / 2).toBeGreaterThanOrEqual(
        GARDEN_HOUSE_INTERIOR_HALF_W - 0.01,
      );
      for (let i = 1; i < boards.length; i++) {
        const gap =
          boards[i].position[0] -
          boards[i].scale[0] / 2 -
          (boards[i - 1].position[0] + boards[i - 1].scale[0] / 2);
        expect(gap).toBeLessThanOrEqual(0.008);
      }
    }
  });

  it('Südwand hat Vertäfelung, Türöffnung bleibt frei', () => {
    const south = buildInteriorDetailLayout('full').timber.filter(
      (i) =>
        Math.abs(i.position[1] - WAINSCOT_BOARD_CENTER_Y) < 1e-9 &&
        i.position[2] > GARDEN_HOUSE_INTERIOR_HALF_D - 0.05,
    );
    expect(south.length).toBeGreaterThan(5);
    for (const item of south) {
      const left = item.position[0] - item.scale[0] / 2;
      const right = item.position[0] + item.scale[0] / 2;
      expect(right <= -1.78 || left >= -0.82).toBe(true);
    }
  });
});

describe('Dachboden-Details (Punkt 11)', () => {
  it('liefert Konstruktion, Lager und Dekoration instanziert', () => {
    const full = buildAtticDetailLayout('full');
    const reduced = buildAtticDetailLayout('reduced');
    expect(allItems(full).length).toBeGreaterThan(160);
    expect(allItems(reduced).length).toBeLessThan(allItems(full).length);
  });

  it('kein Teil ragt durch die Dachschräge', () => {
    const tan = Math.tan(GARDEN_HOUSE_ROOF_PITCH);
    for (const item of allItems(buildAtticDetailLayout('full'))) {
      const [x, y] = item.position;
      // Oberkante grob (Rotation nur bei Balken, die der Schräge folgen)
      const top = y + item.scale[1] / 2;
      const underside = 0.2 + (2.55 - Math.abs(x)) * tan;
      expect(top).toBeLessThanOrEqual(underside + 0.22);
    }
  });

  it('Traufen-Lager steht außerhalb der Begehfläche auf dem Boden', () => {
    const layout = buildAtticDetailLayout('full');
    const crates = layout.timber.filter(
      (i) => Math.abs(i.position[0]) > GARDEN_HOUSE_ATTIC_HALF_W && i.scale[1] > 0.25 && i.position[1] < 0.3,
    );
    expect(crates.length).toBeGreaterThanOrEqual(6);
    for (const crate of crates) {
      // Unterkante am Boden (stehend, nicht schwebend)
      expect(crate.position[1] - crate.scale[1] / 2).toBeCloseTo(0, 1);
    }
  });

  it('Firstbalken und Pfetten laufen über die volle Dachlänge', () => {
    const layout = buildAtticDetailLayout('full');
    const ridge = layout.timber.find((i) => i.position[1] > 2 && i.scale[2] > 3.5);
    expect(ridge).toBeDefined();
    const purlins = layout.timber.filter(
      (i) => Math.abs(Math.abs(i.position[0]) - 0.85) < 0.01 && i.scale[2] > 3.5,
    );
    expect(purlins).toHaveLength(2);
  });
});
