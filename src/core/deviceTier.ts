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
 *   eingestuftes Gerät, das trotz DPR am Leiterboden anhaltend
 *   langsam bleibt (oder CPU-gebunden über dem Frame-Budget liegt),
 *   wird für die Sitzung auf „low" abgesenkt. Nur einmal pro
 *   Sitzung, nur abwärts (kein Pendeln), transiente Einbrüche
 *   zählen nicht.
 * - Gelerntes Tier ({@link loadLearnedTier}): Das Ergebnis einer
 *   Demotion (oder einer anhaltend schnellen High-Sitzung) wird
 *   geräte-/browsergebunden persistiert, damit der nächste Start
 *   direkt mit der richtigen Dichte baut statt erst nach der
 *   Demotion umzubauen. Eigener Key, getrennt vom Spielstand.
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
 * eingestufte Geräte und für bekannte High-Geräte, deren Szene in
 * High-Dichte schlicht zu teuer ist (14T Pro, Build 7120d04:
 * Demotion erst bei 168,6 s, Welt 2 bis dahin sehr laggy; danach
 * 31,7 fps/430 Calls/784k Dreiecke in low).
 *
 * Warum so spät? Die alte Regel (Warmup 5 s + EMA > 26 ms am
 * DPR-Boden + 3 s Sustain, bei jedem Nicht-Boden- oder schnellen
 * Frame hart auf 0 zurückgesetzt) feuert nur bei ununterbrochener
 * Überlast am Boden. In leichteren Gebieten klettert die Leiter
 * wieder hoch (Stabil-Probe), die EMA bleibt ≤ 26 ms oder der
 * Sustain-Zähler wird zurückgesetzt — die Beweislage geht verloren,
 * statt sich zu summieren.
 *
 * Drei Pfade, alle nach kurzem Warmup (Shader-Compile/Textur-
 * Uploads der ersten Frames zählen nicht) und mit EMA-Hysterese:
 * - Severe: EMA > 40 ms (< 25 fps, deutlich über dem 33-ms-Budget
 *   für 30 fps) am DPR-Boden für 1,5 s. Die Leiter ist erschöpft,
 *   es gibt keinen anderen Regler — längeres Warten verlängert nur
 *   die Lag-Phase. (2× 33 ms = 66 ms als Schwelle wäre zu lax:
 *   schon 31,5 ms Frame-Ø fühlte sich in Welt 2 „sehr laggy" an.)
 * - Moderat: EMA > 26 ms (< ~38 fps) am DPR-Boden, 4 s akkumuliert.
 *   Der Zähler zerfällt bei Entlastung mit halber Rate statt hart
 *   zu resetten: Kurze Erholung oder eine Leiter-Probe nach oben
 *   löscht die Beweislage nicht, anhaltend schnelle Frames schon.
 * - CPU-gebunden: CPU-EMA > 33 ms für 2 s, unabhängig vom
 *   DPR-Boden. Main-Thread-Arbeit (Draw-Call-Submit, Sim) über dem
 *   30-fps-Budget kann die DPR-Leiter prinzipiell nicht senken —
 *   nur die Szenen-Dichte (Tier) hilft. Gemessen 80,2 ms CPU-Ø in
 *   High-Dichte vs. 29,0 ms nach Demotion (14T Pro). Ohne
 *   CPU-Sample (cpuMs undefined) ist der Pfad inaktiv.
 *
 * Ziel: Entscheidung < 15 s nach Überlast-Beginn (severe ~4 s,
 * CPU ~4,5 s, moderat ~6,5 s ab Start; nach Gebietswechsel plus
 * Grace, s. grantTierDemotionGrace). Starke Geräte/Desktop
 * (EMA ~16,7 ms) erreichen keine Schwelle; Einzel-Hitches werden
 * im EMA-Eingang gekappt und können keinen Sustain füllen.
 */
export const DEMOTION_WARMUP_SEC = 2.5;
export const DEMOTION_SLOW_FRAME_MS = 26;
export const DEMOTION_SUSTAIN_SEC = 4;
export const DEMOTION_SEVERE_FRAME_MS = 40;
export const DEMOTION_SEVERE_SUSTAIN_SEC = 1.5;
export const DEMOTION_CPU_FRAME_MS = 33;
export const DEMOTION_CPU_SUSTAIN_SEC = 2;
/** Zerfallsrate der Sustain-Zähler bei Entlastung (× Echtzeit). */
export const DEMOTION_DECAY_RATE = 0.5;
/** Grace nach Gebietswechsel (Compile/Staggered-Mount-Hitch). */
export const DEMOTION_AREA_GRACE_SEC = 2;
/**
 * Anhaltend schnelle High-Sitzung (EMA ≤ 20 ms, akkumuliert):
 * danach darf „high" als gelerntes Tier persistiert werden
 * (consumeLearnedHighConfirmation). 20 s in einem leichten Gebiet
 * beweisen kein schweres Gebiet — das gelernte high überspringt
 * nur den unsicheren Start-DPR, die Demotion bleibt scharf und
 * überschreibt es bei Überlast sofort mit low.
 */
export const LEARNED_HIGH_CONFIRM_SEC = 20;
export const LEARNED_HIGH_STABLE_FRAME_MS = 20;

export interface TierDemotionState {
  elapsedSec: number;
  emaMs: number | null;
  cpuEmaMs: number | null;
  slowAtFloorSec: number;
  severeAtFloorSec: number;
  cpuBoundSec: number;
  /** Restliche Grace-Zeit (Gebietswechsel), s. */
  graceSec: number;
  stableHighSec: number;
  highConfirmed: boolean;
  demoted: boolean;
  /** Grund der ausgelösten Absenkung ('' = keine). */
  demotionReason: string;
}

export function createTierDemotionState(): TierDemotionState {
  return {
    elapsedSec: 0,
    emaMs: null,
    cpuEmaMs: null,
    slowAtFloorSec: 0,
    severeAtFloorSec: 0,
    cpuBoundSec: 0,
    graceSec: 0,
    stableHighSec: 0,
    highConfirmed: false,
    demoted: false,
    demotionReason: '',
  };
}

/**
 * Grace nach einem Gebietswechsel: Compile-/Mount-Hitches des
 * Wechsels dürfen keine Demotion auslösen. Während der Grace
 * zerfallen die Sustain-Zähler (statt zu wachsen); echte Überlast
 * im neuen Gebiet feuert danach immer noch in wenigen Sekunden.
 * Der allererste Start braucht keine Grace (Warmup deckt ihn ab).
 */
export function grantTierDemotionGrace(
  state: TierDemotionState,
  graceSec: number = DEMOTION_AREA_GRACE_SEC,
): void {
  if (state.demoted) return;
  state.graceSec = Math.max(state.graceSec, graceSec);
}

/**
 * true genau einmal, wenn die Sitzung anhaltend schnell in high
 * lief und „high" als gelerntes Tier persistiert werden darf.
 */
export function consumeLearnedHighConfirmation(
  state: TierDemotionState,
): boolean {
  if (state.demoted || state.highConfirmed) return false;
  if (state.stableHighSec < LEARNED_HIGH_CONFIRM_SEC) return false;
  state.highConfirmed = true;
  return true;
}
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
 * von bekannter Low-GPU, Einsteiger-Display (≤1,3 MP),
 * Software-GL, Override oder gelerntem Tier — keiner dieser Fälle
 * wird durch schnelles Rendern der bereits reduzierten Szene
 * widerlegt (die leichte Szene läuft auch auf schwacher Hardware
 * schnell; ein Probe-Upgrade würde genau den teuren Umbau +
 * mögliches Pendeln auslösen, den die Einmal-Absenkung vermeidet).
 * Innerhalb von „low" erholt sich die DPR-Leiter bis 1,25, wenn
 * Luft ist. Zurück nach high geht es nur über die Probe beim
 * nächsten Start nach Ablauf des gelernten Tiers (30 Tage) oder
 * explizit per `?quality=high`/`?quality=auto`.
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

/**
 * Ein Frame-Schritt der Laufzeit-Absenkung (Pfade/Schwellen: siehe
 * Konstanten oben). `atDprFloor` = adaptive Leiter ist an der
 * untersten Stufe; `cpuMs` = Main-Thread-Zeit des Vorframes
 * (Sim+Render-Submit, wie PerfProbe misst), optional. Gibt true
 * zurück genau in dem Frame, in dem die Absenkung ausgelöst wird
 * (danach nie wieder); der Grund steht in `state.demotionReason`.
 */
export function stepTierDemotion(
  state: TierDemotionState,
  frameMs: number,
  atDprFloor: boolean,
  cpuMs?: number,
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
  if (typeof cpuMs === 'number' && Number.isFinite(cpuMs) && cpuMs > 0) {
    // CPU-EMA mit derselben Zeitkonstante, Eingang großzügiger
    // gekappt (80 ms CPU-Ø war der Messwert, kein Einzel-Hitch).
    const countedCpuMs = Math.min(cpuMs, 100);
    state.cpuEmaMs =
      state.cpuEmaMs === null
        ? countedCpuMs
        : state.cpuEmaMs + (countedCpuMs - state.cpuEmaMs) * alpha;
  }
  if (state.elapsedSec < DEMOTION_WARMUP_SEC) return false;

  const inGrace = state.graceSec > 0;
  if (inGrace) state.graceSec = Math.max(0, state.graceSec - dtSec);
  const decay = DEMOTION_DECAY_RATE * dtSec;
  const emaMs = state.emaMs;

  // Gelerntes-high-Bestätigung: nur anhaltend schnell zählt,
  // langsame Phasen zerfallen lassen, Hysterese-Zone hält.
  if (!inGrace && emaMs <= LEARNED_HIGH_STABLE_FRAME_MS) {
    state.stableHighSec += dtSec;
  } else if (emaMs > DEMOTION_SLOW_FRAME_MS) {
    state.stableHighSec = Math.max(0, state.stableHighSec - decay);
  }

  const severe = !inGrace && atDprFloor && emaMs > DEMOTION_SEVERE_FRAME_MS;
  state.severeAtFloorSec = severe
    ? state.severeAtFloorSec + dtSec
    : Math.max(0, state.severeAtFloorSec - decay);
  const slow = !inGrace && atDprFloor && emaMs > DEMOTION_SLOW_FRAME_MS;
  state.slowAtFloorSec = slow
    ? state.slowAtFloorSec + dtSec
    : Math.max(0, state.slowAtFloorSec - decay);
  const cpuBound =
    !inGrace &&
    state.cpuEmaMs !== null &&
    state.cpuEmaMs > DEMOTION_CPU_FRAME_MS;
  state.cpuBoundSec = cpuBound
    ? state.cpuBoundSec + dtSec
    : Math.max(0, state.cpuBoundSec - decay);

  const fire = (reason: string): boolean => {
    state.demoted = true;
    state.demotionReason = reason;
    return true;
  };
  if (state.severeAtFloorSec >= DEMOTION_SEVERE_SUSTAIN_SEC) {
    return fire(
      `Laufzeit-Absenkung (Frame-EMA ${emaMs.toFixed(0)} ms > ` +
        `${DEMOTION_SEVERE_FRAME_MS} ms am DPR-Boden)`,
    );
  }
  if (state.cpuBoundSec >= DEMOTION_CPU_SUSTAIN_SEC) {
    return fire(
      `Laufzeit-Absenkung (CPU-EMA ${(state.cpuEmaMs ?? 0).toFixed(0)} ms > ` +
        `${DEMOTION_CPU_FRAME_MS} ms, CPU-gebunden)`,
    );
  }
  if (state.slowAtFloorSec >= DEMOTION_SUSTAIN_SEC) {
    return fire(
      `Laufzeit-Absenkung (Frame-EMA ${emaMs.toFixed(0)} ms > ` +
        `${DEMOTION_SLOW_FRAME_MS} ms am DPR-Boden)`,
    );
  }
  return false;
}

/**
 * Gelerntes Tier: Ergebnis der Laufzeit-Beobachtung, persistiert
 * pro Gerät/Browser (localStorage ist browsergebunden), damit der
 * nächste Start direkt mit der richtigen Dichte baut statt erst
 * high zu bauen, zu laggen und per Demotion umzubauen (Kosten:
 * Lag-Phase + Umbau-Hitch bei jedem Start).
 *
 * Regeln:
 * - Eigener Key, getrennt von Spielstand/Settings/Override.
 * - Ablauf nach {@link LEARNED_TIER_TTL_MS} (30 Tage): Danach gilt
 *   wieder die Klassifikation — das ist die Probe, über die ein
 *   gelerntes low ohne manuellen Eingriff wieder high werden kann
 *   (z. B. nach einem Perf-Pass, der die High-Szene billiger
 *   macht). Innerhalb der TTL wird gelerntes low nie durch
 *   schnelles Rendern der leichten Szene widerlegt.
 * - Fingerprint aus Renderer, Mobil-Flag, Viewport-/Display-Klasse,
 *   RAM- und Kern-Bucket. Hardware-Wechsel-Signale (anderer
 *   Renderer, andere Display-Klasse, RAM/Kerne weit daneben)
 *   invalidieren den Eintrag; kleine Melde-Schwankungen nicht
 *   (Brave meldete auf demselben 14T Pro mal 4, mal 8 GiB RAM und
 *   7 statt 8 Kerne — das darf das Gelernte nicht verwerfen).
 * - Vorrang beim Start ({@link resolveStartTier}):
 *   Override > Software-GL > gelerntes low > bekannte GPU/Desktop >
 *   gelerntes high > Heuristik. Gelerntes low schlägt also auch
 *   eine bekannte High-GPU (die Szene war nachweislich zu teuer),
 *   gelerntes high schlägt nie eine bekannte Low-GPU (A05s bleibt
 *   low) und nie einen Override.
 * - Gelernt wird nur in Auto-Sitzungen auf Mobilgeräten: aus einer
 *   Demotion (low) oder anhaltend schneller High-Sitzung (high).
 *   Override-Sitzungen lernen nichts (bewusste Testentscheidung
 *   ist kein Gerätebeweis). `?quality=auto` löscht Override UND
 *   gelerntes Tier (expliziter Reset/Probe-Start).
 */
export const LEARNED_TIER_STORAGE_KEY = 'agfy_learned_tier_v1';
export const LEARNED_TIER_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type LearnedTierSource = 'runtime-demotion' | 'sustained-high';

export interface LearnedTierRecord {
  tier: DeviceTier;
  source: LearnedTierSource;
  /** Grund der Demotion/Bestätigung (Overlay/Diagnose). */
  reason: string;
  learnedAt: number;
  expiresAt: number;
  fingerprint: DeviceFingerprint;
}

export interface DeviceFingerprint {
  /** Normalisierter Renderer-String ('' = unbekannt/maskiert leer). */
  renderer: string;
  isMobile: boolean;
  /** Display-Klasse: physische MP in 0,5er-Schritten, -1 unbekannt. */
  displayClassMp: number;
  /** RAM-Bucket: 0 unbekannt, 1 ≤2, 2 ≤4, 3 ≤8, 4 >8 GiB. */
  memoryBucket: number;
  /** Gemeldete CPU-Kerne, 0 unbekannt. */
  cores: number;
}

export function deviceFingerprint(signals: DeviceSignals): DeviceFingerprint {
  const megapixels = physicalDisplayMegapixels(signals);
  const memory = signals.deviceMemoryGb;
  return {
    renderer: signals.renderer.trim().toLowerCase(),
    isMobile: signals.isMobile,
    displayClassMp:
      megapixels === null ? -1 : Math.round(megapixels * 2) / 2,
    memoryBucket:
      typeof memory !== 'number' || !Number.isFinite(memory) || memory <= 0
        ? 0
        : memory <= 2
          ? 1
          : memory <= 4
            ? 2
            : memory <= 8
              ? 3
              : 4,
    cores:
      typeof signals.hardwareConcurrency === 'number' &&
      Number.isFinite(signals.hardwareConcurrency) &&
      signals.hardwareConcurrency > 0
        ? Math.round(signals.hardwareConcurrency)
        : 0,
  };
}

/**
 * Passt ein gespeicherter Fingerprint noch zum Gerät? Renderer,
 * Mobil-Flag und Display-Klasse müssen stimmen (Display-Klasse nur,
 * wenn beide bekannt sind; ±0,5 MP Toleranz für Browser-Chrome/
 * Zoom). RAM-Bucket darf um eine Stufe schwanken (Brave-Deckung
 * 4↔8 GiB), Kerne um 2 (7↔8 auf demselben Gerät gemeldet);
 * darüber gilt es als Hardware-Wechsel und invalidiert.
 */
export function fingerprintMatches(
  stored: DeviceFingerprint,
  current: DeviceFingerprint,
): boolean {
  if (stored.renderer !== current.renderer) return false;
  if (stored.isMobile !== current.isMobile) return false;
  if (
    stored.displayClassMp >= 0 &&
    current.displayClassMp >= 0 &&
    Math.abs(stored.displayClassMp - current.displayClassMp) > 0.5
  ) {
    return false;
  }
  if (
    stored.memoryBucket > 0 &&
    current.memoryBucket > 0 &&
    Math.abs(stored.memoryBucket - current.memoryBucket) > 1
  ) {
    return false;
  }
  if (
    stored.cores > 0 &&
    current.cores > 0 &&
    Math.abs(stored.cores - current.cores) > 2
  ) {
    return false;
  }
  return true;
}

function isLearnedTierRecord(value: unknown): value is LearnedTierRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Partial<LearnedTierRecord>;
  const fingerprint = record.fingerprint as
    | Partial<DeviceFingerprint>
    | undefined;
  return (
    (record.tier === 'low' || record.tier === 'high') &&
    (record.source === 'runtime-demotion' ||
      record.source === 'sustained-high') &&
    typeof record.reason === 'string' &&
    typeof record.learnedAt === 'number' &&
    Number.isFinite(record.learnedAt) &&
    typeof record.expiresAt === 'number' &&
    Number.isFinite(record.expiresAt) &&
    typeof fingerprint === 'object' &&
    fingerprint !== null &&
    typeof fingerprint.renderer === 'string' &&
    typeof fingerprint.isMobile === 'boolean' &&
    typeof fingerprint.displayClassMp === 'number' &&
    typeof fingerprint.memoryBucket === 'number' &&
    typeof fingerprint.cores === 'number'
  );
}

/**
 * Gelerntes Tier laden; abgelaufene oder nicht mehr zum Gerät
 * passende Einträge werden entfernt und als „nichts gelernt"
 * behandelt (Probe über die Klassifikation).
 */
export function loadLearnedTier(
  signals: DeviceSignals,
  storage: OverrideStorage | null = defaultStorage(),
  nowMs: number = Date.now(),
): LearnedTierRecord | null {
  try {
    const raw = storage?.getItem(LEARNED_TIER_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      !isLearnedTierRecord(parsed) ||
      parsed.expiresAt <= nowMs ||
      !fingerprintMatches(parsed.fingerprint, deviceFingerprint(signals))
    ) {
      try {
        storage?.removeItem(LEARNED_TIER_STORAGE_KEY);
      } catch {
        // best effort
      }
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function persistLearnedTier(
  tier: DeviceTier,
  source: LearnedTierSource,
  reason: string,
  signals: DeviceSignals,
  storage: OverrideStorage | null = defaultStorage(),
  nowMs: number = Date.now(),
): LearnedTierRecord | null {
  const record: LearnedTierRecord = {
    tier,
    source,
    reason,
    learnedAt: nowMs,
    expiresAt: nowMs + LEARNED_TIER_TTL_MS,
    fingerprint: deviceFingerprint(signals),
  };
  try {
    if (!storage) return null;
    storage.setItem(LEARNED_TIER_STORAGE_KEY, JSON.stringify(record));
    return record;
  } catch {
    // Privater Modus/Quota: Lernen ist best effort, die Sitzung
    // selbst bleibt unverändert korrekt.
    return null;
  }
}

export function clearLearnedTier(
  storage: OverrideStorage | null = defaultStorage(),
): void {
  try {
    storage?.removeItem(LEARNED_TIER_STORAGE_KEY);
  } catch {
    // best effort
  }
}

export type StartTierSource =
  | 'override'
  | 'classification'
  | 'learned'
  | 'runtime-demotion';

export interface StartTierResolution {
  tier: DeviceTier;
  reason: string;
  source: StartTierSource;
  /** Nur Heuristik ohne gelernten/Override-Beleg ist uncertain. */
  uncertain: boolean;
}

/**
 * Start-Tier aus Klassifikation, Override und gelerntem Tier
 * (Vorrang: siehe Abschnitt oben). Reine Logik, testbar.
 */
export function resolveStartTier(
  classification: DeviceTierClassification,
  override: QualityOverride,
  learned: LearnedTierRecord | null,
  isSoftwareGl: boolean,
): StartTierResolution {
  if (override !== 'auto') {
    return {
      tier: override,
      reason: `manuell ?quality=${override} (erkannt: ${classification.tier}, ${classification.reason})`,
      source: 'override',
      uncertain: false,
    };
  }
  if (isSoftwareGl) {
    return {
      tier: 'low',
      reason: classification.reason,
      source: 'classification',
      uncertain: false,
    };
  }
  if (learned?.tier === 'low') {
    return {
      tier: 'low',
      reason: `gelernt low (${learned.reason})`,
      source: 'learned',
      uncertain: false,
    };
  }
  if (!classification.uncertain) {
    return {
      tier: classification.tier,
      reason: classification.reason,
      source: 'classification',
      uncertain: false,
    };
  }
  if (learned?.tier === 'high') {
    return {
      tier: 'high',
      reason: `gelernt high (${learned.reason})`,
      source: 'learned',
      uncertain: false,
    };
  }
  return {
    tier: classification.tier,
    reason: classification.reason,
    source: 'classification',
    uncertain: true,
  };
}
