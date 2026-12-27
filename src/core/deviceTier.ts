/**
 * Geräteklasse (Low-End vs. High-End) für die Qualitätsprofile.
 *
 * Hintergrund (26.12.2026): Raphael spielt auf einem Xiaomi 14T Pro
 * (Dimensity-9300+-Klasse, Immortalis-G720), Vanessa auf einem
 * Galaxy A05s (Snapdragon 680, Adreno 610) — dort hängt/laggt das
 * Spiel stark. Bisher bekamen alle Handys dasselbe „medium"-Profil
 * (DPR-Deckel 2, 13 PointLights, 1024er-Schattenkarte, Bloom,
 * Anisotropie 16), weil `resolveGraphicsQualityProfile` nur
 * mobil/Desktop und die Nutzereinstellung „Sparsam" kannte.
 *
 * Diese Datei ist reine Logik ohne React/three.js (deterministisch
 * testbar, gleiches Muster wie `src/perf/adaptiveQuality.ts`):
 *
 * - {@link classifyDeviceTier}: belastbare Signale in dieser
 *   Reihenfolge: WebGL-Renderer-String (GPU-Familie/Modell),
 *   `navigator.deviceMemory`, `hardwareConcurrency`, Bildschirm-
 *   Pixel. Bewusst KEINE User-Agent-Modellnamen (Chrome friert die
 *   UA ein, Modellnamen sind unzuverlässig).
 * - Manuelle Übersteuerung `?quality=low|high|auto` zum Testen auf
 *   beiden Handys; persistiert unter einem eigenen localStorage-Key
 *   (getrennt vom Spielstand UND von den Settings, Muster wie der
 *   Audio-Mixer-Key). Das Save-Format bleibt unverändert.
 * - Laufzeit-Absenkung ({@link stepTierDemotion}): Ein als „high"
 *   eingestuftes, aber unbekanntes Gerät, das trotz DPR am
 *   Leiterboden anhaltend langsam bleibt, wird für die Sitzung auf
 *   „low" abgesenkt. Nur einmal pro Sitzung, nur abwärts (kein
 *   Pendeln), transiente Einbrüche zählen nicht.
 */

export type DeviceTier = 'low' | 'high';
export type QualityOverride = 'auto' | DeviceTier;

export interface DeviceSignals {
  /** UNMASKED_RENDERER_WEBGL, falls verfügbar (sonst leer). */
  renderer: string;
  isMobile: boolean;
  isSoftwareGl: boolean;
  /** navigator.deviceMemory in GiB (Chrome: 0.25…8, sonst undefined). */
  deviceMemoryGb?: number;
  /** navigator.hardwareConcurrency, falls vorhanden. */
  hardwareConcurrency?: number;
  /** Geräte-DPR (window.devicePixelRatio). */
  devicePixelRatio?: number;
  /** CSS-Breite/-Höhe des Viewports. */
  screenCssWidth?: number;
  screenCssHeight?: number;
}

export interface DeviceTierClassification {
  tier: DeviceTier;
  /** Kurzer, overlay-tauglicher Erkennungsgrund (Deutsch). */
  reason: string;
  /**
   * true, wenn das Tier nur aus schwachen Signalen geraten ist
   * (maskierter/unbekannter Renderer). Solche Geräte starten mit
   * DPR 1,0 statt am Deckel und erholen sich per Leiter, wenn sie
   * stark sind; schwache fängt die Laufzeit-Absenkung. Bekannte
   * GPUs (Adreno 610, Immortalis) sind nie uncertain.
   */
  uncertain?: boolean;
}

/**
 * GPU-Familien, die für dieses Spiel als Low-End gelten. Die Szene
 * ist Forward-Rendering mit vielen PointLights, MSAA-Composer und
 * Schattenkarte — Entry-/untere Mittelklasse-GPUs (Adreno 610 des
 * Galaxy A05s ist der Referenzfall) schaffen das bei DPR 2 nicht.
 *
 * Adreno-Nummern: 5xx/6xx unterhalb 660 = Snapdragon 6xx/7xx bis
 * 778G-Klasse → low. 660 (888), 7xx (8 Gen 1+) und 8xx → high.
 * Mali: G5x/G57/G68 (Entry), G610/G615 (untere Mittelklasse) → low;
 * G7xx und Immortalis (Dimensity 9000+/9300+, z. B. G720 des
 * 14T Pro) → high. PowerVR GE/GT-Entry und Xclipse 5xx → low.
 */
function classifyRenderer(renderer: string): DeviceTierClassification | null {
  const gpu = renderer.trim();
  if (!gpu) return null;

  const adreno = /adreno(?:\s*\(tm\))?\s*(\d{3})/i.exec(gpu);
  if (adreno) {
    const model = Number(adreno[1]);
    return model >= 660
      ? { tier: 'high', reason: `GPU Adreno ${model}` }
      : { tier: 'low', reason: `GPU Adreno ${model} (Low-End)` };
  }
  // Maskierte Strings wie „Adreno (TM) 6xx" – Familie reicht.
  if (/adreno/i.test(gpu)) {
    return /adreno(?:\s*\(tm\))?\s*[78]/i.test(gpu)
      ? { tier: 'high', reason: 'GPU Adreno 7xx/8xx' }
      : { tier: 'low', reason: 'GPU Adreno (Low-End-Familie)' };
  }

  if (/immortalis/i.test(gpu)) {
    return { tier: 'high', reason: 'GPU Immortalis' };
  }
  const mali = /mali[-\s]?g(\d{2,3})/i.exec(gpu);
  if (mali) {
    const model = Number(mali[1]);
    // G710/G715/G720/G925 = Flaggschiff-Klasse; G610/G615 und
    // alles Zweistellige (G52/G57/G68 …) = Entry/Mittelklasse.
    return model >= 700
      ? { tier: 'high', reason: `GPU Mali-G${model}` }
      : { tier: 'low', reason: `GPU Mali-G${model} (Low-End)` };
  }
  if (/mali/i.test(gpu)) {
    return { tier: 'low', reason: 'GPU Mali (Low-End-Familie)' };
  }

  if (/powervr|imgtec/i.test(gpu)) {
    return { tier: 'low', reason: 'GPU PowerVR (Low-End)' };
  }
  const xclipse = /xclipse\s*(\d{3})/i.exec(gpu);
  if (xclipse) {
    const model = Number(xclipse[1]);
    return model >= 900
      ? { tier: 'high', reason: `GPU Xclipse ${model}` }
      : { tier: 'low', reason: `GPU Xclipse ${model} (Low-End)` };
  }

  // Desktop-/Apple-GPUs: bisheriges Verhalten (high) erhalten.
  if (
    /apple|nvidia|geforce|radeon|amd|intel|iris|arc|rtx|gtx/i.test(gpu)
  ) {
    return { tier: 'high', reason: 'GPU Desktop/Apple' };
  }
  return null;
}

/**
 * Physische Display-Pixel in Megapixeln aus CSS-Größe × Geräte-DPR².
 * Referenzwerte (27.12.2026): Xiaomi 14T Pro in Brave 375×672 CSS
 * bei DPR 3,25 ≈ 2,66 MP (Panel 1220×2712 ≈ 3,31 MP); Galaxy A05s
 * Viewport 384×716 bei Geräte-DPR 2,8125, also 1080-px-Panel
 * (1080×2400 ≈ 2,59 MP) — NICHT 720p. Display-Pixel allein trennen
 * ein maskiertes A05s deshalb nicht vom 14T Pro; sie taugen nur an
 * den Extremen (≤1,3 MP Einsteiger-Panel → low, ≥2 MP kein
 * Low-Beleg). Dazwischen entscheidet die Laufzeit-Absenkung:
 * Start-high-Fehler korrigieren sich in Sekunden, Start-low-Fehler
 * nie (keine Promotion).
 */
export function physicalDisplayMegapixels(
  signals: DeviceSignals,
): number | null {
  const { screenCssWidth: w, screenCssHeight: h, devicePixelRatio: dpr } =
    signals;
  if (
    typeof w !== 'number' ||
    typeof h !== 'number' ||
    typeof dpr !== 'number' ||
    !Number.isFinite(w) ||
    !Number.isFinite(h) ||
    !Number.isFinite(dpr) ||
    w <= 0 ||
    h <= 0 ||
    dpr <= 0
  ) {
    return null;
  }
  return (w * h * dpr * dpr) / 1_000_000;
}

/** Ab hier gilt ein Mobil-Display als Flaggschiff-Klasse. */
export const HIGH_DISPLAY_MEGAPIXELS = 2;
/** Bis hier gilt ein Mobil-Display als Einsteiger-Klasse. */
export const LOW_DISPLAY_MEGAPIXELS = 1.3;

/**
 * Klassifikation aus allen Signalen. Desktop bleibt immer „high"
 * (bisheriges Verhalten); Software-GL ist ohnehin schon der
 * sparsamste Pfad und wird als „low" geführt.
 *
 * Bekannte GPU (Renderer-String) entscheidet allein — Adreno 610
 * bleibt low, Immortalis high, egal was RAM/Display sagen.
 *
 * Maskierter/unbekannter Renderer (z. B. Brave meldet nur „Brave"
 * und deckelt deviceMemory auf 4 GiB — so wurde das 14T Pro am
 * 27.12.2026 fälschlich als low eingestuft): deviceMemory ≤ 4 ist
 * dann KEIN Low-Beleg mehr, sondern ein schwaches Signal. Die
 * Reihenfolge ist Display-Pixel (nicht deckelbar) → RAM nur an den
 * Extremen (≥ 8 high, ≤ 2 low) → Kernzahl → vorsichtig „high" mit
 * Laufzeit-Absenkung als Sicherheitsnetz: Ein unbekanntes starkes
 * Gerät darf nicht ohne Beleg gedrosselt werden, ein unbekanntes
 * schwaches wird nach anhaltend langsamen Frames am DPR-Boden
 * abgesenkt (stepTierDemotion).
 */
export function classifyDeviceTier(
  signals: DeviceSignals,
): DeviceTierClassification {
  if (signals.isSoftwareGl) {
    return { tier: 'low', reason: 'Software-GL' };
  }
  const byRenderer = classifyRenderer(signals.renderer);
  if (byRenderer) return byRenderer;
  if (!signals.isMobile) {
    return { tier: 'high', reason: 'Desktop' };
  }
  const masked = signals.renderer.trim() !== '';
  const memory = signals.deviceMemoryGb;
  const hasMemory =
    typeof memory === 'number' && Number.isFinite(memory) && memory > 0;
  const cores = signals.hardwareConcurrency;
  const hasCores =
    typeof cores === 'number' && Number.isFinite(cores) && cores > 0;

  const megapixels = physicalDisplayMegapixels(signals);
  if (megapixels !== null) {
    const mp = megapixels.toFixed(2).replace('.', ',');
    if (megapixels >= HIGH_DISPLAY_MEGAPIXELS) {
      return {
        tier: 'high',
        uncertain: true,
        reason: `Display ${mp} MP${masked ? ', Renderer maskiert' : ''}${
          hasMemory && memory <= 4 ? `, RAM ${memory} GiB ignoriert` : ''
        }`,
      };
    }
    if (megapixels <= LOW_DISPLAY_MEGAPIXELS) {
      return {
        tier: 'low',
        uncertain: true,
        reason: `Display ${mp} MP (Low-End)${masked ? ', Renderer maskiert' : ''}`,
      };
    }
  }
  if (hasMemory && memory >= 8) {
    return { tier: 'high', uncertain: true, reason: `RAM ${memory} GiB` };
  }
  if (hasMemory && memory <= 2) {
    return { tier: 'low', uncertain: true, reason: `RAM ${memory} GiB (Low-End)` };
  }
  if (hasCores && cores <= 4) {
    return { tier: 'low', uncertain: true, reason: `${cores} CPU-Kerne (Low-End)` };
  }
  if (hasMemory && memory <= 4 && hasCores && cores <= 6) {
    return {
      tier: 'low',
      uncertain: true,
      reason: `RAM ${memory} GiB + ${cores} Kerne (Low-End)`,
    };
  }
  return {
    tier: 'high',
    uncertain: true,
    reason: masked
      ? 'Renderer maskiert, Laufzeit-Prüfung aktiv'
      : 'GPU unbekannt, Laufzeit-Prüfung aktiv',
  };
}

/** Eigener Key, getrennt von Spielstand (`agfy_*_save`) und Settings. */
export const QUALITY_OVERRIDE_STORAGE_KEY = 'agfy_quality_override_v1';

export function parseQualityOverride(
  search: string,
): QualityOverride | null {
  try {
    const value = new URLSearchParams(search).get('quality');
    if (value === 'low' || value === 'high' || value === 'auto') {
      return value;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Persistierte Übersteuerung läuft nach 7 Tagen ab: Ein einmal zum
 * Testen gesetztes ?quality=low darf das Gerät nicht dauerhaft und
 * unsichtbar drosseln. Format JSON {value, expiresAt}; das alte
 * Klartext-Format („low"/„high") wird einmalig übernommen und mit
 * Ablauf neu geschrieben (abwärtskompatibel, kein harter Bruch).
 */
export const QUALITY_OVERRIDE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface QualityOverrideInfo {
  override: QualityOverride;
  /** Ablaufzeitpunkt (epoch ms), null bei „auto". */
  expiresAt: number | null;
}

interface OverrideStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): OverrideStorage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadPersistedQualityOverrideInfo(
  storage: OverrideStorage | null = defaultStorage(),
  nowMs: number = Date.now(),
): QualityOverrideInfo {
  try {
    const raw = storage?.getItem(QUALITY_OVERRIDE_STORAGE_KEY);
    if (raw === 'low' || raw === 'high') {
      // Altformat: übernehmen und mit Ablauf migrieren.
      const expiresAt = nowMs + QUALITY_OVERRIDE_TTL_MS;
      try {
        storage?.setItem(
          QUALITY_OVERRIDE_STORAGE_KEY,
          JSON.stringify({ value: raw, expiresAt }),
        );
      } catch {
        // Migration ist best effort.
      }
      return { override: raw, expiresAt };
    }
    if (raw) {
      const parsed = JSON.parse(raw) as {
        value?: unknown;
        expiresAt?: unknown;
      };
      if (
        (parsed.value === 'low' || parsed.value === 'high') &&
        typeof parsed.expiresAt === 'number' &&
        Number.isFinite(parsed.expiresAt)
      ) {
        if (parsed.expiresAt > nowMs) {
          return { override: parsed.value, expiresAt: parsed.expiresAt };
        }
        // Abgelaufen: aufräumen, damit nichts Stales zurückbleibt.
        try {
          storage?.removeItem(QUALITY_OVERRIDE_STORAGE_KEY);
        } catch {
          // best effort
        }
      }
    }
  } catch {
    return { override: 'auto', expiresAt: null };
  }
  return { override: 'auto', expiresAt: null };
}

export function loadPersistedQualityOverride(
  storage: OverrideStorage | null = defaultStorage(),
  nowMs: number = Date.now(),
): QualityOverride {
  return loadPersistedQualityOverrideInfo(storage, nowMs).override;
}

export function persistQualityOverride(
  override: QualityOverride,
  storage: OverrideStorage | null = defaultStorage(),
  nowMs: number = Date.now(),
): number | null {
  try {
    if (!storage) return null;
    if (override === 'auto') {
      storage.removeItem(QUALITY_OVERRIDE_STORAGE_KEY);
      return null;
    }
    const expiresAt = nowMs + QUALITY_OVERRIDE_TTL_MS;
    storage.setItem(
      QUALITY_OVERRIDE_STORAGE_KEY,
      JSON.stringify({ value: override, expiresAt }),
    );
    return expiresAt;
  } catch {
    // Privater Modus/Quota: Übersteuerung gilt dann nur für die Sitzung.
    return null;
  }
}

/**
 * Wirksame Übersteuerung beim Start: URL-Parameter gewinnt und wird
 * persistiert (damit der Test auf dem Handy Reloads überlebt, ohne
 * die URL jedes Mal anzufassen); `?quality=auto` löscht sie wieder.
 * Ohne URL-Parameter gilt der persistierte Wert (mit Ablauf, siehe
 * {@link QUALITY_OVERRIDE_TTL_MS}), sonst „auto".
 */
export function resolveQualityOverrideInfo(
  search: string,
  storage: OverrideStorage | null = defaultStorage(),
  nowMs: number = Date.now(),
): QualityOverrideInfo {
  const fromUrl = parseQualityOverride(search);
  if (fromUrl !== null) {
    const expiresAt = persistQualityOverride(fromUrl, storage, nowMs);
    return { override: fromUrl, expiresAt };
  }
  return loadPersistedQualityOverrideInfo(storage, nowMs);
}

export function resolveQualityOverride(
  search: string,
  storage: OverrideStorage | null = defaultStorage(),
  nowMs: number = Date.now(),
): QualityOverride {
  return resolveQualityOverrideInfo(search, storage, nowMs).override;
}

/**
 * Laufzeit-Absenkung als Sicherheitsnetz für falsch/unbekannt
 * eingestufte Geräte: Erst wenn die adaptive DPR-Leiter bereits am
 * Boden ist UND die Frames trotzdem anhaltend langsam bleiben, wird
 * das Tier für die Sitzung auf „low" gesenkt. Die DPR-Leiter allein
 * ist der erste Regler; das Tier wechselt nur, wenn sie nachweislich
 * nicht reicht. Hysterese gegen Transienten: EMA wie in
 * adaptiveQuality.ts, Mindestdauer im langsamen Bereich, Warmup.
 */
export const DEMOTION_WARMUP_SEC = 5;
export const DEMOTION_SLOW_FRAME_MS = 26;
export const DEMOTION_SUSTAIN_SEC = 3;

export interface TierDemotionState {
  elapsedSec: number;
  emaMs: number | null;
  slowAtFloorSec: number;
  demoted: boolean;
}

export function createTierDemotionState(): TierDemotionState {
  return { elapsedSec: 0, emaMs: null, slowAtFloorSec: 0, demoted: false };
}

/**
 * Ein Frame-Schritt. `atDprFloor` = adaptive Leiter ist an der
 * untersten Stufe. Gibt true zurück genau in dem Frame, in dem die
 * Absenkung ausgelöst wird (danach nie wieder).
 */
/**
 * Ist die Laufzeit-Absenkung scharf? Nur bei automatischer
 * Erkennung (`auto`) und aktuell „high":
 * - Explizites `?quality=high` ist eine bewusste Test-/Nutzer-
 *   entscheidung (z. B. Raphael prüft die volle Qualität auf dem
 *   14T Pro) und wird NIE durch die Automatik überstimmt — sonst
 *   wäre der Override als Diagnosewerkzeug wertlos und ein
 *   einmaliges Ruckeln würde die gewählte Qualität still
 *   zurücknehmen. Der Preis (anhaltend langsame Frames bei
 *   Override-high) ist dann gewollt sichtbar; die DPR-Leiter
 *   senkt trotzdem bis zu ihrem Boden ab.
 * - `?quality=low` und erkanntes „low" brauchen keine Absenkung.
 * Es gibt bewusst KEINE Promotion in der Sitzung: Start-low kommt
 * nur von bekannter Low-GPU, Einsteiger-Display (≤1,3 MP),
 * Software-GL oder Override — keiner dieser Fälle wird durch
 * schnelles Rendern der bereits reduzierten Szene widerlegt
 * (die leichte Szene läuft auch auf schwacher Hardware schnell;
 * ein Probe-Upgrade würde genau den teuren Umbau + mögliches
 * Pendeln auslösen, den die Einmal-Absenkung vermeidet). Innerhalb
 * von „low" erholt sich die DPR-Leiter bis 1,25, wenn Luft ist.
 */
export function shouldArmTierDemotion(
  override: QualityOverride,
  tier: DeviceTier,
): boolean {
  return override === 'auto' && tier === 'high';
}

/**
 * Remount-Key der dichte-tragenden Szenen-Layer (GardenCanvas).
 * Die Dichten (Vegetation, Partikel, Detailstufen) werden beim
 * Mount aus den Capabilities gelesen und in Geometrien/Counts
 * gebacken; ein Tier-Wechsel ohne Key-Wechsel ließe die alte
 * High-Dichte im Low-Profil stehen (Messung 27.12.2026: 1469
 * Calls/2,19 Mio. Dreiecke trotz Demotion). Der Key hängt deshalb
 * an Gebiet UND Tier: Gebietswechsel und Demotion nutzen denselben,
 * bereits bewährten Unmount-/Cleanup-Pfad.
 */
export function densityRemountKey(areaId: string, tier: DeviceTier): string {
  return `${areaId}-${tier}`;
}

export function stepTierDemotion(
  state: TierDemotionState,
  frameMs: number,
  atDprFloor: boolean,
): boolean {
  if (state.demoted) return false;
  if (!Number.isFinite(frameMs) || frameMs <= 0) return false;
  const countedMs = Math.min(frameMs, 50);
  // Timer in echter Zeit (wie adaptiveQuality.ts), EMA gekappt:
  // Bei 15 fps dauerte Warmup+Sustain sonst 13 s statt 10,4 s real.
  const dtSec = Math.min(frameMs, 250) / 1000;
  state.elapsedSec += dtSec;
  const alpha = 1 - Math.exp(-countedMs / 1000 / 0.5);
  state.emaMs =
    state.emaMs === null
      ? countedMs
      : state.emaMs + (countedMs - state.emaMs) * alpha;
  if (state.elapsedSec < DEMOTION_WARMUP_SEC) return false;
  if (atDprFloor && state.emaMs > DEMOTION_SLOW_FRAME_MS) {
    state.slowAtFloorSec += dtSec;
    if (state.slowAtFloorSec >= DEMOTION_SUSTAIN_SEC) {
      state.demoted = true;
      return true;
    }
  } else {
    state.slowAtFloorSec = 0;
  }
  return false;
}
