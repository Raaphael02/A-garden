/**
 * Jahreszeiten-System (reine Logik, Nordhalbkugel / meteorologische
 * Jahreszeiten: Frühling Mär–Mai, Sommer Jun–Aug, Herbst Sep–Nov,
 * Winter Dez–Feb).
 *
 * Aus einem Kalenderdatum werden neben der diskreten Jahreszeit
 * weiche Übergangs-Faktoren (jeweils 0..1) abgeleitet:
 * - `blossomFactor`: Blüte, Höhepunkt im April.
 * - `autumnColorFactor`: Laubfärbung, Höhepunkt im Oktober.
 * - `leafFallFactor`: fallende Blätter, Höhepunkt im Oktober.
 * - `snowCoverFactor`: Schneelage-Wahrscheinlichkeit, Höhepunkt im Januar.
 * - `greennessFactor`: sattes Grün, Höhepunkt im späten Frühling/Sommer.
 *
 * Die Faktoren interpolieren linear zwischen Monats-Ankern (Werte zur
 * Monatsmitte) und sind über den Jahreswechsel hinweg stetig, damit
 * Farbgebung/Partikel nicht an Monatsgrenzen springen. Es wird kein
 * Spielstand-Format geändert: Die Jahreszeit folgt allein dem
 * Kalenderdatum des Geräts (lokale Zeit).
 */

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export interface SeasonState {
  season: Season;
  blossomFactor: number;
  autumnColorFactor: number;
  leafFallFactor: number;
  snowCoverFactor: number;
  greennessFactor: number;
}

export const SEASON_LABELS: Record<Season, string> = {
  spring: 'Frühling',
  summer: 'Sommer',
  autumn: 'Herbst',
  winter: 'Winter',
};

/** Diskrete Jahreszeit für einen Monat (1 = Januar … 12 = Dezember). */
export function getSeasonForMonth(month: number): Season {
  const m = ((Math.trunc(month) - 1) % 12 + 12) % 12 + 1;
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  if (m >= 9 && m <= 11) return 'autumn';
  return 'winter';
}

export function getSeasonForDate(date: Date): Season {
  if (!Number.isFinite(date.getTime())) return 'summer';
  return getSeasonForMonth(date.getMonth() + 1);
}

// Monats-Anker (Januar … Dezember), Wert jeweils zur Monatsmitte.
const BLOSSOM_ANCHORS = [0, 0.05, 0.45, 1, 0.75, 0.25, 0.05, 0, 0, 0, 0, 0];
const AUTUMN_COLOR_ANCHORS = [0, 0, 0, 0, 0, 0, 0.02, 0.08, 0.45, 1, 0.7, 0.15];
const LEAF_FALL_ANCHORS = [0, 0, 0, 0, 0, 0, 0, 0.05, 0.4, 1, 0.75, 0.15];
const SNOW_COVER_ANCHORS = [0.9, 0.75, 0.3, 0.05, 0, 0, 0, 0, 0, 0.02, 0.25, 0.7];
const GREENNESS_ANCHORS = [
  0.25, 0.3, 0.55, 0.8, 1, 1, 0.95, 0.9, 0.75, 0.55, 0.4, 0.3,
];

/**
 * Zyklische lineare Interpolation der Monats-Anker.
 * `monthCoordinate` läuft 0 (1. Januar) bis knapp 12 (31. Dezember);
 * Anker `i` liegt bei `i + 0.5` (Monatsmitte).
 */
function interpolateAnchors(anchors: number[], monthCoordinate: number): number {
  const shifted = monthCoordinate - 0.5;
  const base = Math.floor(shifted);
  const t = shifted - base;
  const idx = ((base % 12) + 12) % 12;
  const next = (idx + 1) % 12;
  const value = anchors[idx] + (anchors[next] - anchors[idx]) * t;
  return Math.min(1, Math.max(0, value));
}

/**
 * Cache für den tagesaktuellen Zustand. Die Faktoren hängen nur vom
 * Kalendertag ab (nicht von der Uhrzeit), der Cache ist also exakt —
 * er erspart den vielen Frame-Verbrauchern (`resolveAtmosphereFrame`,
 * `getEffectiveAtmosphereModes` über ihre Default-Parameter) pro
 * Aufruf zwei `Date`-Allokationen plus ein Ergebnisobjekt. Das
 * zurückgegebene Objekt ist geteilt und darf nicht mutiert werden.
 */
let cachedCurrentState: SeasonState | null = null;
let cachedUntilMs = 0;

function getCurrentSeasonState(): SeasonState {
  const nowMs = Date.now();
  if (cachedCurrentState && nowMs < cachedUntilMs) {
    return cachedCurrentState;
  }
  const now = new Date(nowMs);
  cachedCurrentState = computeSeasonState(now);
  // Bis zur nächsten lokalen Mitternacht gültig.
  cachedUntilMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
  ).getTime();
  return cachedCurrentState;
}

/**
 * Jahreszeit + Übergangs-Faktoren für ein Datum (lokale Zeit).
 * Ungültige Daten fallen auf einen neutralen Sommerzustand zurück,
 * damit Verbraucher nie mit NaN-Faktoren rechnen müssen. Ohne Datum
 * wird der tagesaktuelle, gecachte Zustand zurückgegeben (geteilt,
 * nicht mutieren).
 */
export function getSeasonState(date?: Date): SeasonState {
  if (!date) return getCurrentSeasonState();
  return computeSeasonState(date);
}

function computeSeasonState(date: Date): SeasonState {
  if (!Number.isFinite(date.getTime())) {
    return {
      season: 'summer',
      blossomFactor: 0.05,
      autumnColorFactor: 0.02,
      leafFallFactor: 0,
      snowCoverFactor: 0,
      greennessFactor: 0.95,
    };
  }
  const month = date.getMonth(); // 0-basiert
  const daysInMonth = new Date(date.getFullYear(), month + 1, 0).getDate();
  const monthCoordinate = month + (date.getDate() - 1) / daysInMonth;
  return {
    season: getSeasonForMonth(month + 1),
    blossomFactor: interpolateAnchors(BLOSSOM_ANCHORS, monthCoordinate),
    autumnColorFactor: interpolateAnchors(AUTUMN_COLOR_ANCHORS, monthCoordinate),
    leafFallFactor: interpolateAnchors(LEAF_FALL_ANCHORS, monthCoordinate),
    snowCoverFactor: interpolateAnchors(SNOW_COVER_ANCHORS, monthCoordinate),
    greennessFactor: interpolateAnchors(GREENNESS_ANCHORS, monthCoordinate),
  };
}

/** Bequemer Zugriff auf die aktuelle Jahreszeit (Geräte-Kalender). */
export function getCurrentSeason(now?: Date): Season {
  if (!now) return getCurrentSeasonState().season;
  return getSeasonForDate(now);
}
