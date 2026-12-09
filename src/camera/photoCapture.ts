export type PhotoFilterId = 'normal' | 'warm' | 'morning' | 'nostalgia' | 'clear';
export type PhotoPetPoseId = 'auto' | 'idle' | 'sit' | 'sleep' | 'happy';

export interface PhotoFilterDefinition {
  id: PhotoFilterId;
  label: string;
  cssFilter: string;
  vignetteColor?: string;
}

export const PHOTO_FILTER_LIST: PhotoFilterDefinition[] = [
  {
    id: 'normal',
    label: 'Natürlich',
    cssFilter: 'none',
  },
  {
    id: 'warm',
    label: 'Goldene Stunde',
    cssFilter: 'sepia(0.16) saturate(1.22) brightness(1.04) contrast(1.04)',
    vignetteColor: 'rgba(255, 198, 130, 0.14)',
  },
  {
    id: 'morning',
    label: 'Morgentau',
    cssFilter: 'hue-rotate(-6deg) saturate(0.96) brightness(1.07) contrast(0.96)',
    vignetteColor: 'rgba(210, 236, 245, 0.12)',
  },
  {
    id: 'nostalgia',
    label: 'Nostalgie',
    cssFilter: 'sepia(0.34) contrast(0.94) brightness(1.02) saturate(0.88)',
    vignetteColor: 'rgba(92, 62, 38, 0.24)',
  },
  {
    id: 'clear',
    label: 'Klar',
    cssFilter: 'contrast(1.1) saturate(1.16) brightness(1.03)',
  },
];

export const PHOTO_FILTER_MAP: Record<PhotoFilterId, PhotoFilterDefinition> =
  Object.fromEntries(PHOTO_FILTER_LIST.map((f) => [f.id, f])) as Record<
    PhotoFilterId,
    PhotoFilterDefinition
  >;

export const PHOTO_PET_POSE_OPTIONS: Array<{
  id: PhotoPetPoseId;
  label: string;
}> = [
  { id: 'auto', label: 'Frei' },
  { id: 'idle', label: 'Wach' },
  { id: 'sit', label: 'Sitzend' },
  { id: 'sleep', label: 'Schlafend' },
  { id: 'happy', label: 'Fröhlich' },
];

export function getPhotoCssFilter(filterId: PhotoFilterId): string {
  return PHOTO_FILTER_MAP[filterId]?.cssFilter ?? 'none';
}

export interface CapturedPhotoSet {
  downloadUrl: string;
  galleryUrl: string;
}

type SceneCaptureHandler = (filterId: PhotoFilterId) => CapturedPhotoSet | null;

let activeCaptureHandler: SceneCaptureHandler | null = null;

export function registerPhotoCaptureHandler(
  handler: SceneCaptureHandler | null,
): void {
  activeCaptureHandler = handler;
}

export function captureScenePhoto(
  filterId: PhotoFilterId,
): CapturedPhotoSet | null {
  if (activeCaptureHandler) {
    return activeCaptureHandler(filterId);
  }
  return null;
}

function drawFilteredSnapshot(
  sourceCanvas: HTMLCanvasElement,
  filterId: PhotoFilterId,
  targetWidth: number,
  targetHeight: number,
): HTMLCanvasElement {
  const outCanvas = document.createElement('canvas');
  outCanvas.width = targetWidth;
  outCanvas.height = targetHeight;
  const ctx = outCanvas.getContext('2d');

  if (!ctx) {
    return sourceCanvas;
  }

  const def = PHOTO_FILTER_MAP[filterId] ?? PHOTO_FILTER_MAP.normal;
  ctx.filter = def.cssFilter;
  ctx.drawImage(sourceCanvas, 0, 0, targetWidth, targetHeight);
  ctx.filter = 'none';

  if (def.vignetteColor) {
    const cx = targetWidth * 0.5;
    const cy = targetHeight * 0.5;
    const outerRadius = Math.hypot(cx, cy);
    const grad = ctx.createRadialGradient(
      cx,
      cy,
      outerRadius * 0.42,
      cx,
      cy,
      outerRadius,
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, def.vignetteColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, targetWidth, targetHeight);
  }

  return outCanvas;
}

export function renderFilteredCanvasSnapshotSet(
  sourceCanvas: HTMLCanvasElement,
  filterId: PhotoFilterId,
): CapturedPhotoSet {
  const srcW = sourceCanvas.width || sourceCanvas.clientWidth || 1280;
  const srcH = sourceCanvas.height || sourceCanvas.clientHeight || 720;

  const fullCanvas = drawFilteredSnapshot(sourceCanvas, filterId, srcW, srcH);
  const downloadUrl = fullCanvas.toDataURL('image/png');

  const maxGalleryWidth = 1024;
  if (srcW <= maxGalleryWidth) {
    return {
      downloadUrl,
      galleryUrl: fullCanvas.toDataURL('image/jpeg', 0.88),
    };
  }

  const scale = maxGalleryWidth / srcW;
  const thumbCanvas = drawFilteredSnapshot(
    sourceCanvas,
    filterId,
    maxGalleryWidth,
    Math.round(srcH * scale),
  );
  return {
    downloadUrl,
    galleryUrl: thumbCanvas.toDataURL('image/jpeg', 0.88),
  };
}
