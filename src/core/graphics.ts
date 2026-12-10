export interface GraphicsCapabilities {
  isSoftwareGl: boolean;
  isMobile: boolean;
  maxDpr: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  antialias: boolean;
}

let cachedCapabilities: GraphicsCapabilities | null = null;

export function getGraphicsCapabilities(): GraphicsCapabilities {
  if (cachedCapabilities) {
    return cachedCapabilities;
  }

  let isSoftwareGl = false;

  if (typeof document !== 'undefined') {
    try {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2') ?? probeCanvas.getContext('webgl');
      if (!gl) {
        isSoftwareGl = true;
      } else {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) ?? '');
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      }
    } catch {
      isSoftwareGl = false;
    }
  }

  const isMobile =
    typeof window !== 'undefined' &&
    (Boolean(window.matchMedia?.('(pointer: coarse)').matches) ||
      (navigator.maxTouchPoints > 0 && window.innerWidth <= 1180));

  cachedCapabilities = {
    isSoftwareGl,
    isMobile,
    maxDpr: isSoftwareGl ? 1 : isMobile ? 1.35 : 1.75,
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
  textureAnisotropy: number;
  /** MSAA-Samples des Post-Processing-Render-Targets. */
  postSamples: number;
  /** Auflösungsskalierung des Composers (1 = volle Auflösung). */
  postResolutionScale: number;
  /** 0 = reduzierte Wolken-/Sternendetails im Sky-Shader, 1 = voll. */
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
      postSamples: 0,
      postResolutionScale: 0.72,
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
      textureAnisotropy: 4,
      postSamples: 0,
      postResolutionScale: 0.72,
      skyDetail: 0,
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
    textureAnisotropy: 8,
    postSamples: 4,
    postResolutionScale: 1,
    skyDetail: 1,
  };
}
