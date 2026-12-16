import type {
  ArchitectureDetailTier,
  BoxTransform,
} from './architectureDetail';
import {
  GARDEN_HOUSE_ATTIC_HALF_W,
  GARDEN_HOUSE_INTERIOR_HALF_D,
  GARDEN_HOUSE_INTERIOR_HALF_W,
  GARDEN_HOUSE_ROOF_PITCH,
} from './gardenHouseLayout';

/**
 * houseInteriorDetail.ts — instanzierte Detail-LLayouts für
 * Gartenhaus-Innenraum (Punkt 13) und Dachboden (Punkt 11).
 *
 * Reine Layout-Builder (einmalig in useMemo, keine Allokationen pro
 * Frame). Alle Teile sind konstruktiv verankert: Deckenbalken tragen
 * auf den Wänden, Vertäfelung liegt flach an der Wand, Regale haben
 * Konsolen, Dachboden-Lager steht unter den Traufen außerhalb der
 * begehbaren Fläche (|x| > ATTIC_HALF_W), sodass Kollisionen und
 * Begehbarkeit unverändert bleiben. Detailstufen reduzieren die
 * Rasterdichte auf Mobilgeräten.
 */

export type HouseDetailSurface =
  | 'timber'
  | 'textile'
  | 'ceramic'
  | 'metal'
  | 'paper'
  | 'stone';

export type HouseDetailLayout = Record<HouseDetailSurface, BoxTransform[]>;

function emptyLayout(): HouseDetailLayout {
  return { timber: [], textile: [], ceramic: [], metal: [], paper: [], stone: [] };
}

const BOOK_COLORS = ['#8b5d4e', '#5c7a62', '#d2a45c', '#6a7c96', '#b67878', '#7e6d56'];
const JAR_COLORS = ['#b36846', '#87a9a5', '#d9c9a8', '#9a7b9e', '#7d9a66'];

/** Vertäfelung Sockelzone: Brett-/Leistenmaße (Tests prüfen die
 * Geschlossenheit: Überlappung statt Fuge, keine Endspalten). */
export const WAINSCOT_BOARD_HEIGHT = 0.95;
export const WAINSCOT_BOARD_CENTER_Y = WAINSCOT_BOARD_HEIGHT / 2;
export const WAINSCOT_RAIL_HEIGHT = 0.07;
export const WAINSCOT_RAIL_CENTER_Y = 0.955;
export const WAINSCOT_GAP = 0.006;
/** Tiefen ab Wandinnenfläche: Rückenbrett-Mitte, Brett-Mitte
 * (Rückseite 1,5 mm in der Wand, keine koplanare Fläche), Leiste. */
export const WAINSCOT_BACKING_DEPTH = 0.012;
export const WAINSCOT_BOARD_DEPTH = 0.016;
export const WAINSCOT_RAIL_DEPTH = 0.028;

/**
 * Erdgeschoss-Details, lokale Koordinaten der GardenHouseInterior-
 * Gruppe (Boden y=0, Wände bei ±INTERIOR_HALF_W/D, Decke ≈2,22).
 */
export function buildInteriorDetailLayout(
  tier: ArchitectureDetailTier,
): HouseDetailLayout {
  const layout = emptyLayout();
  const hw = GARDEN_HOUSE_INTERIOR_HALF_W;
  const hd = GARDEN_HOUSE_INTERIOR_HALF_D;
  const full = tier === 'full';

  // Deckenbalkenlage: Balken spannen über die volle Breite und liegen
  // auf West-/Ostwand auf; Konsolen an den Auflagern.
  const joistStep = full ? 0.6 : 0.9;
  for (let z = -1.8; z <= 1.81; z += joistStep) {
    layout.timber.push({
      position: [0, 2.14, z],
      scale: [hw * 2, 0.14, 0.11],
      color: '#8a6a4c',
    });
    for (const side of [-1, 1]) {
      layout.timber.push({
        position: [side * (hw - 0.09), 2.02, z],
        scale: [0.18, 0.1, 0.14],
        color: '#75563c',
      });
    }
  }
  // Längs-Unterzug über der Mitteltrennwand mit Stützkonsolen.
  layout.timber.push({
    position: [0.08, 2.02, 0.05],
    scale: [0.13, 0.12, hd * 2 - 0.1],
    color: '#7d5c3e',
  });

  // Wandvertäfelung (Sockelzone) als geschlossene Konstruktion an
  // allen vier Wänden (Süd in zwei Segmenten beidseits der Tür):
  // Rückenbrett + senkrechte Bretter + Abschlussleiste mit
  // Überlappung. Vorher legten 25-mm-Brettfugen, eine 2,5-mm-Fuge
  // unter der Leiste und bis zu 172 mm breite Endspalten die grüne
  // Tapete frei (sichtbarer grüner Streifen an der Unterwand).
  // Maße als Konstanten, damit Tests die Geschlossenheit prüfen.
  const boardStep = full ? 0.24 : 0.36;
  const wainscot = (
    from: number,
    to: number,
    place: (along: number, depth: number) => [number, number, number],
    alongZ: boolean,
    color: string,
  ) => {
    const length = to - from;
    const mid = (from + to) / 2;
    // Rückenbrett: deckt die Brettfugen (Schattennut im Holz statt
    // Tapete), Vorderseite hinter der Brettvorderseite.
    layout.timber.push({
      position: place(mid, WAINSCOT_BACKING_DEPTH),
      scale: alongZ
        ? [0.02, WAINSCOT_BOARD_HEIGHT, length]
        : [length, WAINSCOT_BOARD_HEIGHT, 0.02],
      color: '#5d4630',
    });
    // Bretter gleichmäßig von Ecke zu Ecke verteilt (kein Restmaß,
    // keine Endspalten), Fuge nur noch 6 mm.
    const count = Math.max(1, Math.ceil(length / boardStep));
    const step = length / count;
    for (let i = 0; i < count; i++) {
      const along = from + step * (i + 0.5);
      layout.timber.push({
        position: place(along, WAINSCOT_BOARD_DEPTH),
        scale: alongZ
          ? [0.035, WAINSCOT_BOARD_HEIGHT, step - WAINSCOT_GAP]
          : [step - WAINSCOT_GAP, WAINSCOT_BOARD_HEIGHT, 0.035],
        color,
      });
    }
    // Abschlussleiste überlappt die Brettoberkante um 30 mm.
    layout.timber.push({
      position: (() => { const [x, , z] = place(mid, WAINSCOT_RAIL_DEPTH); return [x, WAINSCOT_RAIL_CENTER_Y, z] as [number, number, number]; })(),
      scale: alongZ
        ? [0.06, WAINSCOT_RAIL_HEIGHT, length]
        : [length, WAINSCOT_RAIL_HEIGHT, 0.06],
      color: '#6e4f33',
    });
  };
  // Nordwand (z = -hd), Bretter zeigen in +z-Richtung in den Raum.
  wainscot(-hw, hw, (x, d) => [x, WAINSCOT_BOARD_CENTER_Y, -hd + d], false, '#9a7a56');
  // West-/Ostwand.
  for (const side of [-1, 1]) {
    wainscot(
      -hd,
      hd,
      (z, d) => [side * (hw - d), WAINSCOT_BOARD_CENTER_Y, z],
      true,
      '#93734f',
    );
  }
  // Südwand in zwei Segmenten, Türöffnung x -1,79..-0,81 frei.
  wainscot(-hw, -1.79, (x, d) => [x, WAINSCOT_BOARD_CENTER_Y, hd - d], false, '#9a7a56');
  wainscot(-0.81, hw, (x, d) => [x, WAINSCOT_BOARD_CENTER_Y, hd - d], false, '#9a7a56');

  // Wandregale mit Konsolen: über dem Schreibtisch (Ostwand) und über
  // der Pflanzenbank (Südwand). Bücher/Keramik stehen auf den Brettern.
  const shelf = (
    cx: number,
    cy: number,
    cz: number,
    alongZ: boolean,
    length: number,
  ) => {
    layout.timber.push({
      position: [cx, cy, cz],
      scale: alongZ ? [0.19, 0.04, length] : [length, 0.04, 0.19],
      color: '#7a5638',
    });
    for (const end of [-1, 1]) {
      layout.metal.push({
        position: alongZ
          ? [cx + 0.05, cy - 0.09, cz + end * (length / 2 - 0.09)]
          : [cx + end * (length / 2 - 0.09), cy - 0.09, cz - 0.05],
        scale: alongZ ? [0.025, 0.15, 0.025] : [0.025, 0.15, 0.025],
        color: '#4a4238',
      });
    }
  };
  shelf(hw - 0.12, 1.66, -1.45, true, 0.8);
  shelf(1.52, 1.82, hd - 0.12, false, 1.25);
  // Bücher auf dem Schreibtisch-Regal (Oberkante Brett y=1,64)
  let bz = -1.8;
  for (let i = 0; i < (full ? 7 : 5); i++) {
    const h = 0.2 + ((i * 37) % 5) * 0.018;
    layout.paper.push({
      position: [hw - 0.12, 1.68 + h / 2, bz],
      scale: [0.13, h, 0.038],
      color: BOOK_COLORS[i % BOOK_COLORS.length],
    });
    bz += 0.045;
  }
  // Keramikgefäße auf beiden Regalen
  const jarSpots: Array<[number, number, number]> = [
    [hw - 0.12, 1.68, -1.28],
    [hw - 0.12, 1.68, -1.16],
    [1.08, 1.84, hd - 0.12],
    [1.34, 1.84, hd - 0.12],
    [1.86, 1.84, hd - 0.12],
  ];
  jarSpots.forEach(([jx, jy, jz], i) => {
    const h = 0.13 + (i % 3) * 0.03;
    layout.ceramic.push({
      position: [jx, jy + h / 2, jz],
      scale: [0.085, h, 0.085],
      color: JAR_COLORS[i % JAR_COLORS.length],
    });
    layout.ceramic.push({
      position: [jx, jy + h + 0.012, jz],
      scale: [0.06, 0.025, 0.06],
      color: '#6e4f33',
    });
  });

  // Gerahmte botanische Drucke an der Mitteltrennwand (Westseite) und
  // ein gewebter Wandbehang an der Nordwand über dem Bett.
  for (const [fz, fy] of [
    [-1.58, 1.42],
    [1.63, 1.42],
  ] as const) {
    layout.timber.push({
      position: [0.005, fy, fz],
      scale: [0.03, 0.52, 0.42],
      color: '#533722',
    });
    layout.paper.push({
      position: [-0.012, fy, fz],
      scale: [0.012, 0.44, 0.34],
      color: '#e8dfc8',
    });
    layout.textile.push({
      position: [-0.02, fy - 0.04, fz],
      scale: [0.008, 0.3, 0.1],
      color: '#6d8a56',
    });
  }
  layout.textile.push({
    position: [-1.72, 1.52, -hd + 0.025],
    scale: [0.78, 0.92, 0.03],
    color: '#b67878',
  });
  layout.textile.push({
    position: [-1.72, 1.52, -hd + 0.045],
    scale: [0.6, 0.72, 0.012],
    color: '#d9b5b9',
  });
  layout.timber.push({
    position: [-1.72, 2.0, -hd + 0.05],
    scale: [0.95, 0.035, 0.035],
    color: '#533722',
  });
  // Stein-Schwelle an der Tür + Kragsteine unter dem Kaminsims
  layout.stone.push({
    position: [-1.3, 0.015, hd - 0.12],
    scale: [0.98, 0.03, 0.22],
    color: '#8d897e',
  });
  for (const cx of [-0.74, -0.14]) {
    layout.stone.push({
      position: [cx, 0.97, -hd + 0.14],
      scale: [0.1, 0.13, 0.2],
      color: '#97958b',
    });
  }

  // Teppich-Bordürenmuster (flach auf beiden Läufern)
  const rugBorders: Array<[number, number, number, number]> = [
    [-1.28, -0.32, 1.8, 1.9],
    [1.18, 0.05, 1.28, 2.2],
  ];
  for (const [cx, cz, rw, rd] of rugBorders) {
    const n = full ? 12 : 8;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1) - 0.5;
      for (const end of [-1, 1]) {
        layout.textile.push({
          position: [cx + t * rw, 0.016, cz + end * (rd / 2)],
          scale: [0.07, 0.006, 0.045],
          color: '#8a6a4c',
        });
        layout.textile.push({
          position: [cx + end * (rw / 2), 0.016, cz + t * rd],
          scale: [0.045, 0.006, 0.07],
          color: '#8a6a4c',
        });
      }
    }
  }

  // Wandbilder an Ostwand (zwischen den Fenstern, über der Halbwand),
  // Westwand Süd und Südwand West — keine leeren Wandflächen.
  for (const [fx, fy, fz, alongZ, tint] of [
    [hw - 0.025, 1.58, 0.06, true, '#6a7c96'],
    [-hw + 0.025, 1.5, 1.25, true, '#7d9a66'],
    [-2.08, 1.52, hd - 0.025, false, '#b67878'],
  ] as const) {
    layout.timber.push({
      position: [fx, fy, fz],
      scale: alongZ ? [0.03, 0.52, 0.42] : [0.42, 0.52, 0.03],
      color: '#533722',
    });
    layout.paper.push({
      position: alongZ ? [fx - Math.sign(fx) * 0.012, fy, fz] : [fx, fy, fz - 0.012],
      scale: alongZ ? [0.012, 0.44, 0.34] : [0.34, 0.44, 0.012],
      color: '#e8dfc8',
    });
    layout.textile.push({
      position: alongZ
        ? [fx - Math.sign(fx) * 0.02, fy - 0.04, fz]
        : [fx, fy - 0.04, fz - 0.02],
      scale: alongZ ? [0.008, 0.3, 0.1] : [0.1, 0.3, 0.008],
      color: tint,
    });
  }
  // Töpfe mit Grünpflanzen auf der Halbwand (Oberkante y≈1,09).
  for (const [px, tint] of [
    [1.45, '#b36846'],
    [2.05, '#87a9a5'],
  ] as const) {
    layout.ceramic.push({
      position: [px, 1.16, 0.06],
      scale: [0.13, 0.14, 0.13],
      color: tint,
    });
    layout.textile.push({
      position: [px, 1.31, 0.06],
      scale: [0.17, 0.16, 0.17],
      color: '#5d8a4f',
    });
  }
  // Bodenkissen vor dem Kamin + Bücherstapel auf dem Teetisch.
  layout.textile.push({
    position: [-0.44, 0.07, -0.92],
    scale: [0.52, 0.14, 0.44],
    color: '#a87e6a',
  });
  layout.textile.push({
    position: [-0.44, 0.155, -0.92],
    scale: [0.44, 0.03, 0.36],
    color: '#c9a189',
  });
  for (let i = 0; i < 3; i++) {
    layout.paper.push({
      position: [-1.3 + i * 0.012, 0.405 + i * 0.038, 0.24],
      rotation: [0, i * 0.22, 0],
      scale: [0.2, 0.034, 0.15],
      color: BOOK_COLORS[(i + 1) % BOOK_COLORS.length],
    });
  }
  // Garderoben-Hakenleiste an der Südwand westlich der Tür.
  layout.timber.push({
    position: [-2.08, 1.62, hd - 0.035],
    scale: [0.56, 0.07, 0.035],
    color: '#6e4f33',
  });
  for (const hx of [-2.28, -2.08, -1.88]) {
    layout.metal.push({
      position: [hx, 1.56, hd - 0.07],
      rotation: [0.7, 0, 0],
      scale: [0.025, 0.12, 0.025],
      color: '#4a4238',
    });
  }

  // Kaminbesteck-Ständer neben dem Herd (innerhalb der Herd-OBB,
  // an der Nordwand verankert) + Messing-Kessel auf der Herdplatte.
  layout.metal.push({
    position: [-0.78, 0.3, -1.86],
    scale: [0.03, 0.6, 0.03],
    color: '#3a3d40',
  });
  for (let i = 0; i < 3; i++) {
    layout.metal.push({
      position: [-0.72 + i * 0.05, 0.28, -1.8],
      rotation: [0.12, 0, 0.08 - i * 0.06],
      scale: [0.016, 0.54, 0.016],
      color: '#4a4238',
    });
  }
  layout.metal.push({
    position: [-0.44, 0.16, -1.52],
    scale: [0.2, 0.05, 0.2],
    color: '#8a6f3f',
  });

  return layout;
}

/**
 * Dachboden-Details, lokale Koordinaten der Attic-Gruppe
 * (Boden y=0). Dachunterseite: y(x) ≈ 0,20 + (2,55−|x|)·tan(Pitch).
 */
export function buildAtticDetailLayout(
  tier: ArchitectureDetailTier,
): HouseDetailLayout {
  const layout = emptyLayout();
  const full = tier === 'full';
  const pitch = GARDEN_HOUSE_ROOF_PITCH;
  const hd = GARDEN_HOUSE_INTERIOR_HALF_D;

  // Firstbalken + Pfetten unter den Sparren (tragende Längsbalken).
  layout.timber.push({
    position: [0, 2.04, 0],
    scale: [0.13, 0.17, hd * 2 - 0.06],
    color: '#6b4a30',
  });
  for (const side of [-1, 1]) {
    layout.timber.push({
      position: [side * 0.85, 1.32, 0],
      rotation: [0, 0, -side * pitch],
      scale: [0.1, 0.12, hd * 2 - 0.06],
      color: '#75563c',
    });
    // Fußpfette auf der Drempelwand
    layout.timber.push({
      position: [side * 2.02, 0.63, 0],
      scale: [0.12, 0.09, hd * 2 - 0.06],
      color: '#6b4a30',
    });
  }

  // Binder je Sparrenpaar: Hängesäule (Kehlbalken→First) + Streben.
  for (const rz of [-1.8, -1.2, -0.6, 0, 0.6, 1.2, 1.8]) {
    layout.timber.push({
      position: [0, 1.79, rz],
      scale: [0.09, 0.56, 0.08],
      color: '#7d5c3e',
    });
    for (const side of [-1, 1]) {
      layout.timber.push({
        position: [side * 0.34, 1.76, rz],
        rotation: [0, 0, side * 0.72],
        scale: [0.07, 0.68, 0.06],
        color: '#86644a',
      });
      // Holzkeile an den Sparrenfüßen
      layout.timber.push({
        position: [side * 1.98, 0.72, rz],
        rotation: [0, 0, -side * pitch],
        scale: [0.3, 0.07, 0.09],
        color: '#5f4129',
      });
    }
  }

  // Giebel-Fachwerk Nord/Süd: Pfosten bis zur Dachschräge,
  // Riegel beidseits des Rundfensters, Eckstreben.
  for (const gz of [-1.96, 1.96]) {
    for (const px of [-1.7, -0.85, 0.85, 1.7]) {
      const top = 0.2 + (2.55 - Math.abs(px)) * Math.tan(pitch) - 0.04;
      layout.timber.push({
        position: [px, top / 2, gz],
        scale: [0.09, top, 0.07],
        color: '#75563c',
      });
    }
    for (const seg of [-1, 1]) {
      layout.timber.push({
        position: [seg * 0.92, 0.92, gz],
        scale: [1.12, 0.08, 0.07],
        color: '#7d5c3e',
      });
      layout.timber.push({
        position: [seg * 1.42, 0.42, gz],
        rotation: [0, 0, seg * 0.65],
        scale: [0.07, 0.85, 0.06],
        color: '#86644a',
      });
    }
  }

  // Drempel-Vertäfelung unter beiden Traufen (senkrechte Bretter).
  const boardStep = full ? 0.26 : 0.39;
  for (const side of [-1, 1]) {
    for (let z = -hd + 0.16; z <= hd - 0.12; z += boardStep) {
      layout.timber.push({
        position: [side * 2.02, 0.3, z],
        scale: [0.035, 0.6, boardStep - 0.03],
        color: '#93734f',
      });
    }
  }

  // Dielenfugen des Dachbodenbodens + Lukenrahmen mit Scharnieren.
  const seamStep = full ? 0.31 : 0.47;
  for (let z = -1.86; z <= 1.87; z += seamStep) {
    layout.timber.push({
      position: [0, 0.004, z],
      scale: [4.6, 0.006, 0.016],
      color: '#4c3524',
    });
  }
  for (const [hx, hz, sx, sz] of [
    [0.36, -1.72, 0.8, 0.07],
    [0.36, -1.04, 0.8, 0.07],
    [-0.04, -1.38, 0.07, 0.68],
    [0.76, -1.38, 0.07, 0.68],
  ] as const) {
    layout.timber.push({
      position: [hx, 0.02, hz],
      scale: [sx, 0.04, sz],
      color: '#533722',
    });
  }
  for (const hx of [0.14, 0.58]) {
    layout.metal.push({
      position: [hx, 0.045, -1.68],
      scale: [0.09, 0.015, 0.05],
      color: '#3a3d40',
    });
  }

  // Lager unter den Traufen (außerhalb der Begehfläche, auf dem
  // Boden stehend, Höhe unter der Dachschräge): Kisten, Koffer,
  // Buchkartons, Keramik.
  const crates: Array<[number, number, number, number, number]> = [
    // x, z, breite, höhe, tiefe
    [-1.84, -0.55, 0.52, 0.44, 0.72],
    [-1.86, 0.32, 0.48, 0.36, 0.6],
    [-1.82, 1.05, 0.54, 0.3, 0.66],
    [1.84, 0.62, 0.52, 0.42, 0.7],
    [1.86, -0.18, 0.48, 0.34, 0.58],
    [1.83, 1.32, 0.54, 0.28, 0.6],
  ];
  crates.forEach(([cx, cz, w, h, d], i) => {
    layout.timber.push({
      position: [cx, h / 2, cz],
      scale: [w, h, d],
      color: i % 2 === 0 ? '#8a6a4c' : '#7a5c40',
    });
    // Deckel + Latten der Kiste
    layout.timber.push({
      position: [cx, h + 0.018, cz],
      scale: [w + 0.03, 0.035, d + 0.03],
      color: '#6e4f33',
    });
    for (const end of [-1, 1]) {
      layout.timber.push({
        position: [cx, h / 2, cz + end * (d / 2 - 0.05)],
        scale: [w + 0.015, h - 0.04, 0.045],
        color: '#75563c',
      });
    }
  });
  // Koffer mit Riemen auf der Westkiste
  layout.textile.push({
    position: [-1.8, 0.11, -1.28],
    scale: [0.44, 0.22, 0.6],
    color: '#8b5d4e',
  });
  for (const dz of [-0.16, 0.16]) {
    layout.metal.push({
      position: [-1.8, 0.11, -1.28 + dz],
      scale: [0.46, 0.23, 0.035],
      color: '#4a3226',
    });
  }
  // Keramikkrüge auf Ostkisten
  const atticJars: Array<[number, number, number]> = [
    [1.78, 0.455, 0.45],
    [1.92, 0.455, 0.78],
    [1.84, 0.375, -0.18],
  ];
  atticJars.forEach(([jx, jy, jz], i) => {
    const h = 0.12 + (i % 2) * 0.025;
    layout.ceramic.push({
      position: [jx, jy + h / 2, jz],
      scale: [0.11, h, 0.11],
      color: JAR_COLORS[(i + 2) % JAR_COLORS.length],
    });
  });

  // Nordgiebel-Regal über der Truhe mit Konsolen, Büchern und Krügen.
  layout.timber.push({
    position: [-0.6, 0.95, -1.88],
    scale: [0.85, 0.04, 0.2],
    color: '#7a5638',
  });
  for (const bx of [-0.95, -0.25]) {
    layout.metal.push({
      position: [bx, 0.85, -1.9],
      scale: [0.025, 0.16, 0.025],
      color: '#4a4238',
    });
  }
  let bx = -0.98;
  for (let i = 0; i < (full ? 8 : 6); i++) {
    const h = 0.19 + ((i * 29) % 5) * 0.02;
    layout.paper.push({
      position: [bx, 0.97 + h / 2, -1.88],
      scale: [0.04, h, 0.14],
      color: BOOK_COLORS[(i + 2) % BOOK_COLORS.length],
    });
    bx += 0.048;
  }
  layout.ceramic.push({
    position: [-0.32, 1.06, -1.88],
    scale: [0.1, 0.18, 0.1],
    color: '#87a9a5',
  });

  // Gerahmte Bilder am Südgiebel beidseits des Rundfensters.
  for (const fx of [-0.82, 0.82]) {
    layout.timber.push({
      position: [fx, 0.98, 1.955],
      scale: [0.4, 0.5, 0.03],
      color: '#533722',
    });
    layout.paper.push({
      position: [fx, 0.98, 1.938],
      scale: [0.32, 0.42, 0.012],
      color: '#e8dfc8',
    });
    layout.textile.push({
      position: [fx, 0.94, 1.93],
      scale: [0.12, 0.28, 0.008],
      color: fx < 0 ? '#6a7c96' : '#b67878',
    });
  }

  // Nordgiebel-Regal Ost (Spiegel zum West-Regal, neben dem Kamin).
  layout.timber.push({
    position: [0.62, 0.95, -1.88],
    scale: [0.85, 0.04, 0.2],
    color: '#7a5638',
  });
  for (const bx2 of [0.3, 0.95]) {
    layout.metal.push({
      position: [bx2, 0.85, -1.9],
      scale: [0.025, 0.16, 0.025],
      color: '#4a4238',
    });
  }
  let ex = 0.32;
  for (let i = 0; i < (full ? 7 : 5); i++) {
    const h = 0.18 + ((i * 41) % 5) * 0.02;
    layout.paper.push({
      position: [ex, 0.97 + h / 2, -1.88],
      scale: [0.04, h, 0.14],
      color: BOOK_COLORS[(i + 4) % BOOK_COLORS.length],
    });
    ex += 0.048;
  }
  layout.ceramic.push({
    position: [0.88, 1.06, -1.88],
    scale: [0.1, 0.18, 0.1],
    color: '#b36846',
  });

  // Hängelaternen am Firstbalken (Kette + Gehäuse + warmes Glas).
  for (const lz of [-0.95, 0.95]) {
    layout.metal.push({
      position: [0, 1.86, lz],
      scale: [0.02, 0.22, 0.02],
      color: '#3a3d40',
    });
    layout.metal.push({
      position: [0, 1.72, lz],
      scale: [0.16, 0.04, 0.16],
      color: '#3a3d40',
    });
    layout.paper.push({
      position: [0, 1.6, lz],
      scale: [0.12, 0.2, 0.12],
      color: '#f3dfae',
    });
    layout.metal.push({
      position: [0, 1.48, lz],
      scale: [0.14, 0.03, 0.14],
      color: '#3a3d40',
    });
  }

  // Lager-Lücken unter den Traufen schließen (Südwest/Nordost) +
  // Körbe mit Wolle/Textilien darauf.
  for (const [cx, cz, w, h, d] of [
    [-1.84, 1.62, 0.52, 0.34, 0.5],
    [1.84, -1.62, 0.52, 0.38, 0.5],
  ] as const) {
    layout.timber.push({
      position: [cx, h / 2, cz],
      scale: [w, h, d],
      color: '#84684a',
    });
    layout.timber.push({
      position: [cx, h + 0.018, cz],
      scale: [w + 0.03, 0.035, d + 0.03],
      color: '#6e4f33',
    });
    layout.textile.push({
      position: [cx, h + 0.11, cz],
      scale: [0.34, 0.15, 0.34],
      color: cx < 0 ? '#b67878' : '#6a7c96',
    });
  }
  // Kräuterbund-Schiene an der Ost-Traufe (Spiegel zur Westseite).
  layout.timber.push({
    position: [1.42, 1.0, -0.2],
    scale: [0.055, 0.055, 1.2],
    color: '#583c26',
  });
  for (const hz of [-0.62, -0.2, 0.22]) {
    layout.textile.push({
      position: [1.42, 0.8, hz],
      scale: [0.11, 0.3, 0.11],
      color: hz === -0.2 ? '#b894b9' : '#6c8759',
    });
  }
  // Kleiner Läufer von der Luke Richtung Südgiebel.
  layout.textile.push({
    position: [0.36, 0.006, -0.35],
    scale: [0.72, 0.012, 1.1],
    color: '#8a6a72',
  });
  layout.textile.push({
    position: [0.36, 0.01, -0.35],
    scale: [0.58, 0.008, 0.96],
    color: '#a87e88',
  });

  // Läufer-Bordüre + Fransen am Dachboden-Teppich.
  const n = full ? 14 : 9;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) - 0.5;
    for (const end of [-1, 1]) {
      layout.textile.push({
        position: [-0.1 + t * 1.9, 0.018, 0.25 + end * 1.12],
        scale: [0.07, 0.006, 0.05],
        color: '#8a6a4c',
      });
      layout.textile.push({
        position: [-0.1 + t * 1.9, 0.006, 0.25 + end * 1.28],
        scale: [0.018, 0.005, 0.09],
        color: '#e9e2d4',
      });
    }
  }

  return layout;
}

/** Begehbare Halbbreite des Dachbodens (für Tests/Abgleich). */
export const ATTIC_WALK_HALF_W = GARDEN_HOUSE_ATTIC_HALF_W;
