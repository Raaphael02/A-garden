export interface GraphicsCapabilities {
  webglSupported: boolean;
  isSoftwareGl: boolean;
  isMobile: boolean;
  maxDpr: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  antialias: boolean;
}

let cachedCapabilities: GraphicsCapabilities | null = null;

export function resetGraphicsCapabilitiesCache(): void {
  cachedCapabilities = null;
}

export function getGraphicsCapabilities(): GraphicsCapabilities {
  if (cachedCapabilities) {
    return cachedCapabilities;
  }

  let webglSupported = true;
  let isSoftwareGl = false;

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
        const gpu = String(gl.getParameter(param) ?? '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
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

  cachedCapabilities = {
    webglSupported,
    isSoftwareGl,
    isMobile,
    // Deckel 2,0 auf beiden Plattformen: Vorher mobil 1,5 ×
    // Composer-Skalierung 0,85 = effektiv 1,275 bei Geräte-DPR
    // ~2,6-3,0 — die Szene wurde auf weniger als der halben
    // linearen Displayauflösung gerendert und hochskaliert
    // (Pixelbildung/Unschärfe trotz MSAA). Die adaptive Leiter
    // senkt bei anhaltend langsamen Frames stufenweise ab, aber
    // nie unter 1,0. initialAdaptiveDpr klemmt zusätzlich auf die
    // echte Geräte-DPR (kein Supersampling auf DPR-1-Desktops).
    maxDpr: isSoftwareGl ? 1 : 2,
    shadowMapSize: isSoftwareGl ? 512 : isMobile ? 1024 : 2048,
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
}

export function resolveGraphicsQualityProfile(
  capabilities: Pick<
    GraphicsCapabilities,
    'isMobile' | 'isSoftwareGl' | 'shadowMapSize'
  >,
  highQuality: boolean,
): GraphicsQualityProfile {
  if (capabilities.isSoftwareGl || !highQuality) {
    return {
      tier: 'low',
      shadowMapSize: Math.min(1024, capabilities.shadowMapSize),
      shadowRadius: 2.4,
      shadowNormalBias: 0.03,
      shadowCameraExtent: 15,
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
