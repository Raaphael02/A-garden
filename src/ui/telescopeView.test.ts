import { describe, expect, it } from 'vitest';
import {
  azimuthDeltaDeg,
  clampTelescopeView,
  moonSkyPosition,
  panTelescopeView,
  projectToEyepiece,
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
