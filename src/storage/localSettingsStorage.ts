import {
  createDefaultUserSettings,
  normalizeCameraPoseSave,
  normalizeUserSettings,
  type CameraPoseSave,
  type UserSettingsSave,
} from './saveSchema';

const SETTINGS_STORAGE_KEY = 'agfy_settings_v1';
const CAMERA_STORAGE_KEY = 'agfy_camera_v1';

export function loadUserSettings(): UserSettingsSave {
  if (typeof window === 'undefined') {
    return createDefaultUserSettings();
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return createDefaultUserSettings();
    return normalizeUserSettings(JSON.parse(raw));
  } catch {
    return createDefaultUserSettings();
  }
}

export function saveUserSettings(settings: UserSettingsSave): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private mode errors gracefully
  }
}

export function loadCameraPose(): CameraPoseSave | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CAMERA_STORAGE_KEY);
    if (!raw) return null;
    return normalizeCameraPoseSave(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveCameraPose(pose: CameraPoseSave): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CAMERA_STORAGE_KEY, JSON.stringify(pose));
  } catch {
    // Ignore storage quota or private mode errors gracefully
  }
}

export function clearCameraPose(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CAMERA_STORAGE_KEY);
  } catch {
    // Ignore storage access errors gracefully
  }
}
