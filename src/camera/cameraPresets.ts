export type CameraPresetId = 'overview' | 'bench' | 'pond' | 'meadow';

export interface CameraViewPose {
  position: [number, number, number];
  target: [number, number, number];
  label: string;
}

export const CAMERA_PRESETS: Record<CameraPresetId, CameraViewPose> = {
  overview: {
    position: [0, 7.8, 13.8],
    target: [0, 0.45, -0.4],
    label: 'Übersicht',
  },
  bench: {
    position: [-0.9, 2.55, 0.25],
    target: [-3.95, 0.95, -3.45],
    label: 'Bank',
  },
  pond: {
    position: [1.95, 3.15, 1.35],
    target: [5.4, -0.05, -2.6],
    label: 'Teich',
  },
  meadow: {
    position: [2.6, 2.8, 5.4],
    target: [-0.4, 0.3, 1.2],
    label: 'Wiese',
  },
};

export const WORLD_PLAYABLE_RADIUS = 52.0;
export const CAMERA_MIN_DISTANCE = 3.2;
export const CAMERA_MAX_DISTANCE = 34.0;
