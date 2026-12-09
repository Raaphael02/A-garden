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
