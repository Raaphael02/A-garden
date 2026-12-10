import { describe, expect, it } from 'vitest';
import {
  azimuthDeltaDeg,
  clampTelescopeView,
  moonIlluminatedPath,
  moonSkyPosition,
  panTelescopeView,
  projectToEyepiece,
  skyAzimuthAt,
  telescopeMoonVisibility,
  telescopeStarVisibility,
  zoomTelescopeView,
} from './telescopeView';

describe('clampTelescopeView', () => {
  it('erzwingt Schwenk- und Zoomgrenzen', () => {
    expect(clampTelescopeView({ azimuthDeg: 370, altitudeDeg: 95, zoom: 9 })).toEqual({
      azimuthDeg: 10,
      altitudeDeg: 84,
      zoom: 3,
    });
    expect(clampTelescopeView({ azimuthDeg: -20, altitudeDeg: 2, zoom: 0.2 })).toEqual({
      azimuthDeg: 340,
      altitudeDeg: 12,
      zoom: 1,
    });
  });
});

describe('panTelescopeView', () => {
  it('schwenkt mit dem Ziehen und stoppt am Anschlag', () => {
    const start = { azimuthDeg: 0, altitudeDeg: 50, zoom: 1 };
    const panned = panTelescopeView(start, -100, 0, 340);
    expect(panned.azimuthDeg).toBeGreaterThan(5);
    const up = panTelescopeView(start, 0, 10000, 340);
    expect(up.altitudeDeg).toBe(84);
  });

  it('Zoom macht das Schwenken feiner', () => {
    const base = { azimuthDeg: 0, altitudeDeg: 50, zoom: 1 };
    const zoomed = { ...base, zoom: 3 };
    const a = panTelescopeView(base, -60, 0, 340).azimuthDeg;
    const b = panTelescopeView(zoomed, -60, 0, 340).azimuthDeg;
    expect(b).toBeLessThan(a);
    expect(zoomTelescopeView(base, 2).zoom).toBe(2);
  });
});

describe('projectToEyepiece', () => {
  const view = { azimuthDeg: 315, altitudeDeg: 58, zoom: 1 };
  it('projiziert die Blickachse in die Mitte', () => {
    const p = projectToEyepiece(view, 315, 58);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(0);
    expect(p.inside).toBe(true);
  });
  it('Objekte außerhalb des Sichtfelds sind draußen, Zoom verengt weiter', () => {
    expect(projectToEyepiece(view, 180, 30).inside).toBe(false);
    const near = projectToEyepiece(view, 330, 58);
    expect(near.inside).toBe(true);
    expect(projectToEyepiece({ ...view, zoom: 3 }, 330, 58).inside).toBe(false);
  });
  it('Azimut-Differenz nimmt den kurzen Weg über Nord', () => {
    expect(azimuthDeltaDeg(5, 355)).toBe(10);
    expect(azimuthDeltaDeg(355, 5)).toBe(-10);
  });
});

describe('telescopeStarVisibility', () => {
  it('tagsüber und bei dichter Bewölkung keine Sterne', () => {
    expect(telescopeStarVisibility(0, 0)).toBe(0);
    expect(telescopeStarVisibility(1, 1)).toBeLessThan(0.1);
    expect(telescopeStarVisibility(1, 0)).toBe(1);
  });
});

describe('moonIlluminatedPath (Punkt 15)', () => {
  it('Neumond leer, Viertel halb, Vollmond voll (Terminator-Radius)', () => {
    // rx der Terminator-Ellipse steht als zweiter Bogen im Pfad.
    const rxOf = (phase: number) => {
      const path = moonIlluminatedPath(50, 50, 20, phase);
      const arcs = [...path.matchAll(/A ([\d.]+) ([\d.]+)/g)];
      return Number(arcs[1][1]);
    };
    expect(rxOf(0)).toBeCloseTo(20, 0); // Sichel-Entartung: kein Licht
    expect(rxOf(0.25)).toBeLessThan(0.1); // Halbmond: gerader Terminator
    expect(rxOf(0.5)).toBeCloseTo(20, 0); // Vollmond: volle Scheibe
    expect(rxOf(0.75)).toBeLessThan(0.1);
    expect(rxOf(0.125)).toBeGreaterThan(10);
    expect(rxOf(0.125)).toBeLessThan(20);
  });

  it('zunehmend beleuchtet rechts, abnehmend links', () => {
    // Äußerer Bogen: Sweep 1 = über rechts, Sweep 0 = über links.
    const outerSweep = (phase: number) =>
      moonIlluminatedPath(50, 50, 20, phase).match(/A 20 20 0 0 (\d)/)?.[1];
    expect(outerSweep(0.25)).toBe('1');
    expect(outerSweep(0.75)).toBe('0');
  });
});

describe('skyAzimuthAt / telescopeMoonVisibility (Punkt 15)', () => {
  it('Sternbilder driften mit derselben Rate wie der Mond', () => {
    expect(skyAzimuthAt(315, 0)).toBe(315);
    expect(skyAzimuthAt(315, 100)).toBeCloseTo(10, 5);
    const moonDelta = azimuthDeltaDeg(
      moonSkyPosition(100).azimuthDeg,
      moonSkyPosition(0).azimuthDeg,
    );
    expect(azimuthDeltaDeg(skyAzimuthAt(0, 100), skyAzimuthAt(0, 0))).toBeCloseTo(
      moonDelta,
      5,
    );
  });

  it('Mond tagsüber blass, hinter Wolken fast weg, nachts klar', () => {
    expect(telescopeMoonVisibility(1, 0)).toBe(1);
    expect(telescopeMoonVisibility(0, 0)).toBeGreaterThan(0.3);
    expect(telescopeMoonVisibility(0, 0)).toBeLessThan(0.6);
    expect(telescopeMoonVisibility(1, 1)).toBeLessThan(0.1);
  });
});

describe('moonSkyPosition', () => {
  it('bleibt über dem Horizont und wandert mit der Himmelsdrehung', () => {
    for (const deg of [0, 90, 180, 270, 359]) {
      const pos = moonSkyPosition(deg);
      expect(pos.altitudeDeg).toBeGreaterThanOrEqual(14);
      expect(pos.azimuthDeg).toBeGreaterThanOrEqual(0);
      expect(pos.azimuthDeg).toBeLessThan(360);
    }
    expect(moonSkyPosition(90).azimuthDeg).not.toBe(moonSkyPosition(0).azimuthDeg);
  });
});
