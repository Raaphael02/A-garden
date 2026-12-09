import { CAMERA_PRESETS } from '../camera/cameraPresets';
import { saveCameraPose } from '../storage/localSettingsStorage';
import { initialCameraPose } from './storeShared';
import type {
  GameState,
  GameStateSlice,
} from './gameStateTypes';

/** Kamera und Fotomodus. */
export const createCameraSlice: GameStateSlice<
  Pick<
    GameState,
  | 'activeCameraPreset'
  | 'cameraMode'
  | 'recenterCameraNonce'
  | 'savedCameraPose'
  | 'cameraTransition'
  | 'photoModeActive'
  | 'photoFilter'
  | 'photoZoom'
  | 'photoTimeOverride'
  | 'photoWeatherOverride'
  | 'photoPetPose'
  | 'setCameraMode'
  | 'toggleCameraMode'
  | 'recenterCharacterCamera'
  | 'focusCameraPreset'
  | 'focusCameraOnPoint'
  | 'clearCameraTransition'
  | 'markCameraManualMove'
  | 'persistCameraPose'
  | 'openPhotoMode'
  | 'closePhotoMode'
  | 'setPhotoFilter'
  | 'setPhotoZoom'
  | 'setPhotoTimeOverride'
  | 'setPhotoWeatherOverride'
  | 'setPhotoPetPose'
  >
> = (set, get) => ({
  activeCameraPreset: initialCameraPose ? initialCameraPose.presetId : 'overview',
  cameraMode: 'character',
  recenterCameraNonce: 0,
  savedCameraPose: initialCameraPose,
  cameraTransition: null,
  photoModeActive: false,
  photoFilter: 'normal',
  photoZoom: 1.0,
  photoTimeOverride: null,
  photoWeatherOverride: null,
  photoPetPose: 'auto',
  setCameraMode: (mode) =>
    set((state) => ({
      cameraMode: mode,
      recenterCameraNonce:
        mode === 'character'
          ? state.recenterCameraNonce + 1
          : state.recenterCameraNonce,
      cameraTransition: mode === 'character' ? null : state.cameraTransition,
      actionFeedback:
        mode === 'character'
          ? 'Kamera folgt der Spielfigur (V)'
          : 'Freie Kamera aktiv (V)',
    })),
  toggleCameraMode: () => {
    const nextMode = get().cameraMode === 'character' ? 'free' : 'character';
    get().setCameraMode(nextMode);
  },
  recenterCharacterCamera: () =>
    set((state) => ({
      cameraMode: 'character',
      cameraTransition: null,
      recenterCameraNonce: state.recenterCameraNonce + 1,
    })),
  focusCameraPreset: (presetId) =>
    set((state) => {
      const pose = CAMERA_PRESETS[presetId];
      return {
        cameraMode: 'free',
        activeCameraPreset: presetId,
        cameraTransition: {
          position: pose.position,
          target: pose.target,
          presetId,
          nonce: (state.cameraTransition?.nonce ?? 0) + 1,
        },
      };
    }),
  focusCameraOnPoint: (target, offset = [3.2, 2.4, 3.6]) =>
    set((state) => ({
      cameraMode: 'free',
      activeCameraPreset: null,
      cameraTransition: {
        position: [
          target[0] + offset[0],
          target[1] + offset[1],
          target[2] + offset[2],
        ],
        target,
        presetId: null,
        nonce: (state.cameraTransition?.nonce ?? 0) + 1,
      },
    })),
  clearCameraTransition: () => set({ cameraTransition: null }),
  markCameraManualMove: () => set({ activeCameraPreset: null }),
  persistCameraPose: (pose) => {
    saveCameraPose(pose);
    if (get().savedCameraPose !== pose) {
      set({ savedCameraPose: pose });
    }
  },
  openPhotoMode: () =>
    set({
      photoModeActive: true,
      activeMemoryId: null,
      activeCustomMomentId: null,
      activeSurpriseId: null,
      inspectedFeature: null,
      telescopeModalOpen: false,
      journalOpen: false,
    }),
  closePhotoMode: () =>
    set({
      photoModeActive: false,
      photoZoom: 1.0,
      photoTimeOverride: null,
      photoWeatherOverride: null,
      photoPetPose: 'auto',
    }),
  setPhotoFilter: (filter) => set({ photoFilter: filter }),
  setPhotoZoom: (zoom) => set({ photoZoom: zoom }),
  setPhotoTimeOverride: (timeMode) => set({ photoTimeOverride: timeMode }),
  setPhotoWeatherOverride: (weatherMode) =>
    set({ photoWeatherOverride: weatherMode }),
  setPhotoPetPose: (pose) => set({ photoPetPose: pose }),
});
