import {
  classifyDeviceTier,
  clearLearnedTier,
  loadLearnedTier,
  parseQualityOverride,
  persistLearnedTier,
  resolveQualityOverrideInfo,
  resolveStartTier,
  type DeviceSignals,
  type DeviceTier,
  type LearnedTierRecord,
  type QualityOverride,
  type StartTierSource,
} from './deviceTier';

export type { DeviceTier, QualityOverride } from './deviceTier';

export interface GraphicsCapabilities {
  webglSupported: boolean;
  isSoftwareGl: boolean;
  isMobile: boolean;
  maxDpr: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  antialias: boolean;
  /** UNMASKED_RENDERER_WEBGL (leer, wenn nicht verfügbar). */
  renderer: string;
  /**
   * Geräteklasse aus `deviceTier.ts`: „low" = Low-End-Profil
   * (Galaxy-A05s-Klasse), „high" = bisheriges Verhalten
   * (Xiaomi-14T-Pro-Klasse und Desktop). Enthält bereits eine
   * manuelle Übersteuerung (`?quality=low|high`), falls gesetzt.
   */
  deviceTier: DeviceTier;
  /** Erkennungsgrund für das Perf-Overlay. */
  deviceTierReason: string;
  /** Wirksame manuelle Übersteuerung (`auto` = Erkennung). */
  qualityOverride: QualityOverride;
  /** Ablauf der Übersteuerung (epoch ms), null bei `auto`. */
  qualityOverrideExpiresAt: number | null;
  /**
   * Tier nur aus schwachen Signalen geraten (maskierter Renderer):
   * Start-DPR 1,0 + Laufzeit-Absenkung als Netz (deviceTier.ts).
   * Gelerntes Tier/Override sind Belege und nie uncertain.
   */
  deviceTierUncertain: boolean;
  /** Woher das Start-Tier stammt (Override/gelernt/erkannt). */
  deviceTierSource: StartTierSource;
  /** Gelerntes Tier dieses Geräts/Browsers, null = nichts gelernt. */
  learnedTier: DeviceTier | null;
  /** Quelle des gelernten Tiers ('' = keins). */
  learnedTierSource: string;
  /** Ablauf des gelernten Tiers (epoch ms), null = keins. */
  learnedTierExpiresAt: number | null;
}

let cachedCapabilities: GraphicsCapabilities | null = null;

/**
 * Laufzeit-Absenkung (deviceTier.ts, stepTierDemotion) als
 * sitzungsweiter Zustand AUSSERHALB des Capabilities-Caches:
 * Vorher lebte sie nur als React-State in GardenCanvas — das
 * Qualitätsprofil dort wechselte (DPR-Deckel, Lichtpool, Bloom,
 * Schatten), aber jede Komponente, die `getGraphicsCapabilities()`
 * direkt liest (Vegetationsdichte, Gras-Halme, Partikel, Detail-
 * stufen, Terrain-Segmente, Texturgrößen …), sah weiter das
 * Start-Tier „high", weil der Cache unverändert blieb. Ergebnis
 * (Messung 27.12.2026, 14T Pro): „High-Szene im Low-Profil",
 * 1469 Calls/2,19 Mio. Dreiecke bei 12,1 fps — schlechter als die
 * frühere Fehlklassifikation als low. Die Absenkung mutiert
 * deshalb jetzt den Cache selbst (alle Leser sehen „low") und
 * überlebt zusätzlich ein Cache-Reset (GardenErrorBoundary-Retry),
 * damit sie nicht pro Remount erneut durch Warmup+Sustain laufen
 * muss. Kein Weg zurück in der Sitzung (keine Promotion, siehe
 * shouldArmTierDemotion).
 */
let runtimeDemotionReason: string | null = null;

/**
 * Signale der letzten Klassifikation (Fingerprint fürs gelernte
 * Tier, deviceTier.ts). Wird bei jeder Cache-Erzeugung gesetzt,
 * damit Demotion/Bestätigung ohne erneute Geräteabfrage lernen
 * können.
 */
let lastDeviceSignals: DeviceSignals | null = null;

export function resetGraphicsCapabilitiesCache(): void {
  cachedCapabilities = null;
  // runtimeDemotionReason bleibt absichtlich stehen (s. o.).
}

/** Nur für Tests: Sitzungs-Absenkung zurücksetzen. */
export function resetRuntimeTierDemotionForTests(): void {
  runtimeDemotionReason = null;
  cachedCapabilities = null;
}

/**
 * Gelerntes Tier in den Capabilities-Cache spiegeln (Overlay liest
 * von dort; nach Demotion/Bestätigung ohne Neustart aktuell).
 */
function mirrorLearnedTier(
  capabilities: GraphicsCapabilities,
  record: LearnedTierRecord | null,
): void {
  capabilities.learnedTier = record?.tier ?? null;
  capabilities.learnedTierSource = record?.source ?? '';
  capabilities.learnedTierExpiresAt = record?.expiresAt ?? null;
}

/**
 * Tier für die restliche Sitzung auf „low" absenken. Idempotent;
 * gibt true zurück, wenn dieser Aufruf den Wechsel ausgelöst hat.
 * Bei manueller Übersteuerung (`?quality=high|low`) wirkungslos —
 * die Automatik überstimmt nie eine explizite Entscheidung
 * (Begründung: shouldArmTierDemotion in deviceTier.ts).
 * Aufrufer (GardenCanvas) baut danach die dichte-tragenden Layer
 * per Key-Wechsel neu, damit gebackene Counts/Geometrien dem
 * neuen Tier folgen; Save/Store/Spielerposition bleiben unberührt.
 */
export function applyRuntimeTierDemotion(reason: string): boolean {
  const capabilities = getGraphicsCapabilities();
  if (runtimeDemotionReason !== null) return false;
  if (capabilities.qualityOverride !== 'auto') return false;
  if (capabilities.deviceTier !== 'high') return false;
  runtimeDemotionReason = reason;
  capabilities.deviceTier = 'low';
  capabilities.deviceTierReason = reason;
  capabilities.deviceTierUncertain = false;
  capabilities.deviceTierSource = 'runtime-demotion';
  // Abgeleitete Deckel mitziehen, damit kein Leser (z. B.
  // Sternenpfad-Canvas, Terrain) High-Werte aus dem Cache nimmt.
  capabilities.maxDpr = Math.min(capabilities.maxDpr, 1.25);
  capabilities.shadowMapSize = Math.min(capabilities.shadowMapSize, 512);
  // Gelerntes Tier (nur mobil, nur Auto-Sitzung — Override ist
  // oben schon ausgeschlossen): Der nächste Start baut direkt
  // low, statt high zu bauen, zu laggen und umzubauen. Desktop
  // lernt nichts (dort ist high der Normalfall, eine Demotion
  // eher ein transienter Engpass als ein Gerätebeweis).
  if (capabilities.isMobile && lastDeviceSignals) {
    mirrorLearnedTier(
      capabilities,
      persistLearnedTier(
        'low',
        'runtime-demotion',
        reason,
        lastDeviceSignals,
      ),
    );
  }
  return true;
}

/**
 * Anhaltend schnelle High-Sitzung bestätigen (deviceTier.ts,
 * consumeLearnedHighConfirmation): „high" als gelerntes Tier
 * persistieren, damit ein unsicher erkanntes Gerät beim nächsten
 * Start nicht wieder mit Start-DPR 1,0 beginnt. Nur mobil + Auto;
 * eine spätere Demotion derselben Sitzung überschreibt es mit low.
 * Idempotent; true, wenn persistiert wurde.
 */
export function confirmLearnedHighTier(): boolean {
  const capabilities = getGraphicsCapabilities();
  if (capabilities.qualityOverride !== 'auto') return false;
  if (capabilities.deviceTier !== 'high') return false;
  if (!capabilities.isMobile || !lastDeviceSignals) return false;
  // Auch bei bereits gelerntem high neu persistieren: Die
  // Bestätigung frischt die 30-Tage-TTL auf, solange das Gerät
  // high Sitzung für Sitzung nachweislich schafft.
  const record = persistLearnedTier(
    'high',
    'sustained-high',
    'anhaltend schnell in high',
    lastDeviceSignals,
  );
  if (!record) return false;
  mirrorLearnedTier(capabilities, record);
  return true;
}

export function getGraphicsCapabilities(): GraphicsCapabilities {
  if (cachedCapabilities) {
    return cachedCapabilities;
  }

  let webglSupported = true;
  let isSoftwareGl = false;
  let renderer = '';

  if (typeof document !== 'undefined') {
    try {
      const probeCanvas = document.createElement('canvas');
      const gl =
        probeCanvas.getContext('webgl2') ?? probeCanvas.getContext('webgl');
      if (!gl) {
        webglSupported = false;
        isSoftwareGl = true;
      } else {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        renderer = String(gl.getParameter(param) ?? '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(renderer);
      }
      probeCanvas.width = 0;
      probeCanvas.height = 0;
    } catch {
      webglSupported = true;
      isSoftwareGl = false;
    }
  }

  let isMobile = false;
  if (typeof window !== 'undefined') {
    try {
      isMobile =
        Boolean(window.matchMedia?.('(pointer: coarse)').matches) ||
        (navigator.maxTouchPoints > 0 && window.innerWidth <= 1180);
    } catch {
      isMobile = false;
    }
  }

  // Geräteklasse (deviceTier.ts): Renderer-String wurde bisher nur
  // für Software-GL gelesen und verworfen; jetzt entscheidet er
  // (plus RAM/Kerne als Fallback), ob ein Handy das Low-End-Profil
  // bekommt. Manuelle Übersteuerung ?quality=low|high|auto gewinnt
  // und wird getrennt vom Spielstand persistiert.
  const search =
    typeof window !== 'undefined' ? window.location.search : '';
  const overrideInfo =
    typeof window !== 'undefined'
      ? resolveQualityOverrideInfo(search)
      : { override: 'auto' as const, expiresAt: null };
  const qualityOverride = overrideInfo.override;
  // Explizites ?quality=auto ist der Reset/Probe-Start: löscht
  // Override (resolveQualityOverrideInfo) UND gelerntes Tier,
  // damit ein gelerntes low jederzeit manuell geprüft werden kann.
  if (parseQualityOverride(search) === 'auto') {
    clearLearnedTier();
  }
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number })
      : undefined;
  const signals: DeviceSignals = {
    renderer,
    isMobile,
    isSoftwareGl,
    deviceMemoryGb: nav?.deviceMemory,
    hardwareConcurrency: nav?.hardwareConcurrency,
    devicePixelRatio:
      typeof window !== 'undefined' ? window.devicePixelRatio : undefined,
    // Bildschirm- statt Viewport-Größe: Browser-Chrome/Splitscreen
    // darf die physische Display-Pixelzahl (Tier-Fallback bei
    // maskiertem Renderer, deviceTier.ts) nicht verfälschen.
    screenCssWidth:
      typeof window !== 'undefined'
        ? window.screen?.width || window.innerWidth
        : undefined,
    screenCssHeight:
      typeof window !== 'undefined'
        ? window.screen?.height || window.innerHeight
        : undefined,
  };
  lastDeviceSignals = signals;
  const classification = classifyDeviceTier(signals);
  // Gelerntes Tier (deviceTier.ts): Vorrang Override > Software-GL
  // > gelerntes low > bekannte GPU > gelerntes high > Heuristik.
  // Auch bei aktivem Override laden (Overlay zeigt es; der
  // Override gewinnt in resolveStartTier trotzdem).
  const learned =
    typeof window !== 'undefined' ? loadLearnedTier(signals) : null;
  const startTier = resolveStartTier(
    classification,
    qualityOverride,
    learned,
    isSoftwareGl,
  );
  let deviceTier: DeviceTier = startTier.tier;
  let deviceTierReason = startTier.reason;
  let deviceTierSource: StartTierSource = startTier.source;
  // Sitzungs-Absenkung überlebt Cache-Resets (Error-Boundary-Retry):
  // Neu-Klassifikation darf ein bereits abgesenktes Gerät nicht
  // wieder als „high" in die Szene lassen. Override gewinnt weiter.
  if (runtimeDemotionReason !== null && qualityOverride === 'auto') {
    deviceTier = 'low';
    deviceTierReason = runtimeDemotionReason;
    deviceTierSource = 'runtime-demotion';
  }

  cachedCapabilities = {
    webglSupported,
    isSoftwareGl,
    isMobile,
    renderer,
    deviceTier,
    deviceTierReason,
    qualityOverride,
    qualityOverrideExpiresAt: overrideInfo.expiresAt,
    deviceTierUncertain:
      runtimeDemotionReason === null && startTier.uncertain,
    deviceTierSource,
    learnedTier: learned?.tier ?? null,
    learnedTierSource: learned?.source ?? '',
    learnedTierExpiresAt: learned?.expiresAt ?? null,
    // Deckel 2,0 auf beiden Plattformen: Vorher mobil 1,5 ×
    // Composer-Skalierung 0,85 = effektiv 1,275 bei Geräte-DPR
    // ~2,6-3,0 — die Szene wurde auf weniger als der halben
    // linearen Displayauflösung gerendert und hochskaliert
    // (Pixelbildung/Unschärfe trotz MSAA). Die adaptive Leiter
    // senkt bei anhaltend langsamen Frames stufenweise ab, aber
    // nie unter 1,0. initialAdaptiveDpr klemmt zusätzlich auf die
    // echte Geräte-DPR (kein Supersampling auf DPR-1-Desktops).
    // Low-End-Geräte (A05s-Klasse) starten mit Deckel 1,25 statt 2:
    // 786×1746 → 491×1091 Renderpixel (−61 % Fragmentlast) auf
    // einem 393×873-CSS-Viewport; die adaptive Leiter darf dort
    // weiter bis 0,8 absenken (Profil minDpr). High-End/Desktop
    // unverändert Deckel 2.
    maxDpr: isSoftwareGl ? 1 : deviceTier === 'low' ? 1.25 : 2,
    shadowMapSize: isSoftwareGl
      ? 512
      : deviceTier === 'low'
        ? 512
        : isMobile
          ? 1024
          : 2048,
    shadowsEnabled: !isSoftwareGl,
    antialias: !isSoftwareGl,
  };

  return cachedCapabilities;
}

export type GraphicsQualityTier = 'low' | 'medium' | 'high';

/**
 * Ein zentrales, reines Qualitätsprofil statt verstreuter
 * `isMobile ? … : …`-Entscheidungen. `highQuality` ist die
 * Nutzereinstellung; Software-GL bleibt immer `low`, Mobilgeräte mit
 * hoher Einstellung `medium` (dort war bisher schon alles reduziert),
 * Desktop mit hoher Einstellung `high`. Alle Werte sind so gewählt,
 * dass `medium`/`low` das bisherige Verhalten erhalten und nur
 * `high` echte Mehrqualität bekommt (weichere Schattenkanten über
 * größeren Radius bei gleicher Map-Größe, mehr Vegetation, MSAA im
 * Composer, volles Sky-Detail).
 *
 * Antialiasing (Paket B): Vorher hatte nur `high` MSAA (4 Samples);
 * `medium` (Android, hohe Qualität) renderte mit `samples: 0` und
 * ohne SMAA/FXAA in das Composer-Target – Canvas-AA wirkt dort
 * nicht, also gab es auf dem Handy gar keine Kantenglättung
 * (Treppchen an Hut/Rock/Haaren). Jetzt: `high` MSAA 4 + SMAA
 * (SMAA fängt Alpha-/Shader-Kanten, die MSAA nicht sieht),
 * `medium` MSAA 2 (auf Tile-GPUs günstiger als drei SMAA-Pässe),
 * `low` MSAA 2 für den AA-only-Composer beim Umschalten auf
 * „Sparsam" in derselben Sitzung. Wo die GPU weniger Samples
 * kann als das Profil verlangt, springt SMAA als Fallback ein
 * (siehe {@link resolvePostAntialias}).
 */
export interface GraphicsQualityProfile {
  tier: GraphicsQualityTier;
  shadowMapSize: number;
  /** PCF-Soft-Radius; nur wirksam mit PCFSoftShadowMap. */
  shadowRadius: number;
  shadowNormalBias: number;
  /**
   * Halbe Kantenlänge der (der Spielfigur folgenden) Schattenkamera
   * in Metern. Enger als die früheren festen ±20 m um den Ursprung:
   * schärfere Schatten (kleinere Texel) bei gleicher Map-Größe.
   */
  shadowCameraExtent: number;
  /**
   * Opazität der Blob-Kontaktschatten. Low hat keine echten
   * Schatten, dort trägt der Blob die Bodenhaftung allein und ist
   * entsprechend stärker; High ergänzt nur den Bodenkontakt.
   */
  contactShadowOpacity: number;
  /** Anteil der instanzierten Vegetation, der gezeichnet wird. */
  vegetationDensityScale: number;
  /** Halme pro instanziertem Grasbüschel (Geometrie-Detail). */
  grassBladesPerCluster: number;
  /**
   * Anisotropie der prozeduralen Texturen (Paket C: 16/8/4).
   * Muss mit resolveProceduralTextureAnisotropy übereinstimmen;
   * die Textur-Module lesen derzeit nur die Capabilities, nicht
   * die Nutzereinstellung `highQuality` — wer das Profil zentral
   * verdrahtet (Pipeline-Paket), sollte diesen Wert durchreichen,
   * statt ihn an den Texturen vorbei zu ändern (sonst entstehen
   * durch abweichende Sampling-Parameter doppelte GPU-Uploads).
   */
  textureAnisotropy: number;
  /** MSAA-Samples des Post-Processing-Render-Targets. */
  postSamples: number;
  /**
   * SMAA-Pass zusätzlich zum MSAA (nur `high`). Als Fallback bei
   * zu wenigen GPU-Samples wird SMAA unabhängig davon aktiviert.
   */
  postSmaa: boolean;
  /** Auflösungsskalierung des Composers (1 = volle Auflösung). */
  postResolutionScale: number;
  /**
   * Sky-Shader-Detail: 0 = nur Wolken-Makroform, 0,5 = Wolken-Detail
   * + Selbstbeschattung + Altocumulus (Mobil), 1 = zusätzlich
   * Sternen-Layer 3/4 (Desktop).
   */
  skyDetail: number;
  /**
   * DPR-Deckel der adaptiven Leiter für dieses Profil. High/Medium
   * unverändert 2; Low-End 1,25; „Sparsam"/Software-GL 1.
   */
  maxDpr: number;
  /**
   * Boden der adaptiven Leiter. Nur Low-End darf unter die
   * CSS-Auflösung (0,8), und auch dort nur nach anhaltend
   * langsamen Frames — Start ist immer maxDpr.
   */
  minDpr: number;
  /**
   * Konstantes Lichtpool-Ziel (lightPool.ts). High/Medium wie
   * bisher 13 Point + 1 Spot; Low-End 4 + 1, weil jedes echte
   * PointLight im Forward-Rendering jedes Fragment aller
   * beleuchteten Materialien verteuert.
   */
  lightPoolPointTarget: number;
  lightPoolSpotTarget: number;
  /**
   * true nur im Low-End-Profil: Überschüssige echte Lichter werden
   * nach Priorität (Intensität/Nähe) unterdrückt statt als
   * Overflow die Shader neu zu kompilieren; Emissive/Halo der
   * betroffenen Lampen bleibt sichtbar.
   */
  enforceLightBudget: boolean;
  /**
   * Bloom-Pass des Composers. Low-End: aus (UnrealBloom-Mips sind
   * Bandbreite, die der Adreno 610 nicht hat; Farbgrading + MSAA
   * bleiben). Sonst wie bisher an `highQuality` gekoppelt.
   */
  bloomEnabled: boolean;
  /**
   * Schattenkarte nur jeden n-ten Frame neu rendern (1 = bisher).
   * Low-End 3 (Perf-Pass 5, vorher 2): drittelt den Schatten-
   * Pass gegenüber jedem Frame, Schatten bewegter Caster hinkt
   * maximal zwei Frames hinterher.
   */
  shadowUpdateIntervalFrames: number;
  /** Anteil der Wetter-Partikel (Regen/Schnee/Blätter). */
  particleDensityScale: number;
}

export function resolveGraphicsQualityProfile(
  capabilities: Pick<
    GraphicsCapabilities,
    'isMobile' | 'isSoftwareGl' | 'shadowMapSize'
  > & { deviceTier?: DeviceTier },
  highQuality: boolean,
): GraphicsQualityProfile {
  const isLowEndDevice = capabilities.deviceTier === 'low';
  if (capabilities.isSoftwareGl || !highQuality) {
    return {
      tier: 'low',
      shadowMapSize: Math.min(1024, capabilities.shadowMapSize),
      shadowRadius: 2.4,
      shadowNormalBias: 0.03,
      // „Sparsam" auf Low-End darf nicht teurer sein als das
      // Low-End-Profil selbst (vorher Extent 15/Intervall 1 gegen
      // 9,5/3 — mehr Schatten-Calls bei weniger Qualität).
      shadowCameraExtent: isLowEndDevice ? 9.5 : 15,
      contactShadowOpacity: 0.44,
      vegetationDensityScale: 0.5,
      grassBladesPerCluster: 5,
      textureAnisotropy: 4,
      // Nur für den AA-only-Composer (Umschalten auf „Sparsam"
      // nach Start mit Bloom, GardenCanvas): MSAA 2 bei voller
      // Auflösung (DPR ist dort ohnehin 1), kein Bloom/Grading.
      postSamples: 2,
      postSmaa: false,
      postResolutionScale: 1,
      skyDetail: 0,
      maxDpr: 1,
      minDpr: 1,
      // „Sparsam" auf einem Low-End-Gerät bekommt zusätzlich das
      // kleine Lichtbudget; sonst bleibt die Lichtzahl wie bisher.
      lightPoolPointTarget: isLowEndDevice ? 4 : 13,
      lightPoolSpotTarget: 1,
      enforceLightBudget: isLowEndDevice,
      bloomEnabled: false,
      shadowUpdateIntervalFrames: isLowEndDevice ? 3 : 1,
      particleDensityScale: 0.62,
    };
  }
  if (isLowEndDevice) {
    // Low-End-Profil (Galaxy-A05s-Klasse, hohe Qualität an):
    // Tier „low", damit alle tier-abhängigen Konsumenten
    // (Vegetationsdichte, Tier-/Partikel-Budgets, Baum-Detail)
    // automatisch ihre kleinste Stufe nehmen. Schatten und
    // Farbgrading bleiben an — nur kleiner/seltener; Bloom aus.
    // Keine Inhalte entfernt, keine Collider/Interaktionen berührt.
    return {
      tier: 'low',
      shadowMapSize: 512,
      shadowRadius: 2.4,
      shadowNormalBias: 0.03,
      // Engerer Frustum: feinere Texel bei 512er-Map und weniger
      // Caster im Schatten-Pass. Perf-Pass 5: 12 → 9,5 m
      // (Fläche −37 %; gemessen star-garden Low 146 Schatten-Calls
      // im Update-Frame bei ±12 m). Sichtbar: Cast-Schatten
      // beginnen/enden ~9,5 m um die Spielfigur statt 12 m,
      // dafür schärfere Texel (3,7 statt 4,7 cm) im Nahbereich,
      // wo Schatten gelesen werden. Kontaktschatten bleiben.
      shadowCameraExtent: 9.5,
      contactShadowOpacity: 0.42,
      // Perf-Pass 5: 0,35 → 0,27 (first-meadow Low gemessen
      // 5.871 Instanzen/859k Dreiecke — Low war keine Low-Dichte).
      vegetationDensityScale: 0.27,
      // 3 statt 4 Halme je Büschel (zweiter Low-End-Pass,
      // Dreieck-Ziel ≤300k): Gras ist instanziert, jeder Halm
      // zählt tausendfach.
      grassBladesPerCluster: 3,
      textureAnisotropy: 4,
      postSamples: 2,
      postSmaa: false,
      postResolutionScale: 1,
      skyDetail: 0,
      maxDpr: 1.25,
      minDpr: 0.8,
      lightPoolPointTarget: 4,
      lightPoolSpotTarget: 1,
      enforceLightBudget: true,
      bloomEnabled: false,
      // Perf-Pass 5: 2 → 3 (Schatten-Pass nur jeder 3. Frame,
      // amortisiert −33 % Schatten-Calls/-Dreiecke gegenüber
      // Intervall 2). Bewegte Caster (Figur/Pets/Fauna) hinken
      // bis zu 2 Frames hinterher; der Kontaktschatten der Figur
      // folgt jeden Frame und trägt die Bodenhaftung.
      shadowUpdateIntervalFrames: 3,
      particleDensityScale: 0.3,
    };
  }
  if (capabilities.isMobile) {
    return {
      tier: 'medium',
      shadowMapSize: capabilities.shadowMapSize,
      shadowRadius: 3.2,
      shadowNormalBias: 0.024,
      // Mobil: 1024er-Map auf ±15 m statt ±20 m = ~33 % feinere
      // Texel, ohne einen Byte mehr Shadow-Map-Speicher.
      shadowCameraExtent: 15,
      contactShadowOpacity: 0.34,
      vegetationDensityScale: 0.55,
      grassBladesPerCluster: 5,
      textureAnisotropy: 16,
      // MSAA 2 + volle Composer-Auflösung (keine zusätzliche
      // 0,85-Skalierung mehr — sie war zusammen mit dem alten
      // DPR-Deckel 1,5 die Hauptursache der Unschärfe auf
      // Android). Entlastung nur noch über die adaptive
      // DPR-Leiter, wenn Frames anhaltend langsam sind.
      postSamples: 2,
      postSmaa: false,
      postResolutionScale: 1,
      maxDpr: 2,
      minDpr: 1,
      lightPoolPointTarget: 13,
      lightPoolSpotTarget: 1,
      enforceLightBudget: false,
      bloomEnabled: true,
      shadowUpdateIntervalFrames: 1,
      particleDensityScale: 0.62,
      // 0,5 statt 0: Android bekam bisher nur die Wolken-Makroform
      // (blobbig, ohne Selbstbeschattung/Altocumulus). Die zwei
      // zusätzlichen FBM-Samples laufen nur über dem Horizont und
      // die adaptive DPR-Leiter fängt schwächere Geräte ab;
      // Sternen-Layer 3/4 bleiben Desktop (uDetail > 0,75).
      skyDetail: 0.5,
    };
  }
  return {
    tier: 'high',
    shadowMapSize: capabilities.shadowMapSize,
    // Größerer Radius + etwas mehr Normal-Bias: weichere, weniger
    // treppige Schattenkanten ohne größere (teurere) Shadow-Map und
    // ohne Panning-Artefakte auf den glatteren organischen Formen.
    shadowRadius: 4.6,
    shadowNormalBias: 0.032,
    shadowCameraExtent: 16,
    contactShadowOpacity: 0.27,
    vegetationDensityScale: 1,
    grassBladesPerCluster: 7,
    textureAnisotropy: 16,
    postSamples: 4,
    postSmaa: true,
    postResolutionScale: 1,
    skyDetail: 1,
    maxDpr: 2,
    minDpr: 1,
    lightPoolPointTarget: 13,
    lightPoolSpotTarget: 1,
    enforceLightBudget: false,
    bloomEnabled: true,
    shadowUpdateIntervalFrames: 1,
    particleDensityScale: 1,
  };
}

export interface PostAntialiasPlan {
  /** Tatsächlich zu nutzende MSAA-Samples des Composer-Targets. */
  msaaSamples: number;
  /** SMAA-Pass aktiv (Profilwunsch oder Fallback). */
  smaa: boolean;
}

/**
 * Antialiasing-Plan aus Qualitätsprofil und GPU-Fähigkeit
 * (`MAX_SAMPLES` des WebGL2-Kontexts). Reine Funktion für Tests.
 *
 * - MSAA wird auf das GPU-Maximum geklemmt (nie darüber – ein
 *   Renderbuffer mit zu vielen Samples wäre unvollständig und
 *   würde gar nichts rendern).
 * - Reicht das Maximum nicht für mindestens 2 Samples, übernimmt
 *   SMAA die Kantenglättung, statt aliasiert zu rendern.
 * - `high` bekommt SMAA zusätzlich zum MSAA (Alpha-Kanten von
 *   Haar/Stroh/Foliage und Specular-Aliasing sieht MSAA nicht).
 * - Ungültige `maxSamples` (NaN, negativ) gelten als 0 → SMAA.
 */
export function resolvePostAntialias(
  profile: Pick<GraphicsQualityProfile, 'postSamples' | 'postSmaa'>,
  maxSamples: number,
): PostAntialiasPlan {
  const cap =
    Number.isFinite(maxSamples) && maxSamples > 0
      ? Math.floor(maxSamples)
      : 0;
  const wanted =
    Number.isFinite(profile.postSamples) && profile.postSamples > 0
      ? Math.floor(profile.postSamples)
      : 0;
  const msaaSamples = Math.min(wanted, cap);
  return {
    msaaSamples,
    smaa: profile.postSmaa || (wanted >= 2 && msaaSamples < 2),
  };
}

/**
 * Effektive PixelRatio des EffectComposers: adaptive DPR, gedeckelt
 * je Plattform (Deckel 2,0), mal der
 * Auflösungsskalierung des Qualitätsprofils. Vorher wurde
 * `postResolutionScale` nur in die Startgröße des Render-Targets
 * gerechnet und danach von `composer.setSize()` überschrieben –
 * die Skalierung war wirkungslos. Reine Funktion für Tests.
 */
export function resolveComposerPixelRatio(
  viewportDpr: number,
  _isMobile: boolean,
  resolutionScale: number,
): number {
  const dpr =
    Number.isFinite(viewportDpr) && viewportDpr > 0 ? viewportDpr : 1;
  const scale =
    Number.isFinite(resolutionScale) && resolutionScale > 0
      ? resolutionScale
      : 1;
  return Math.min(dpr, 2) * scale;
}
