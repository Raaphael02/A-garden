import {
  loadCameraPose,
  loadUserSettings,
  saveUserSettings,
} from '../storage/localSettingsStorage';
import type { UserSettingsSave } from '../storage/saveSchema';

/** Beim Start einmalig geladene lokale Einstellungen und Kamerapose. */
export const initialSettings = loadUserSettings();
export const initialCameraPose = loadCameraPose();

export function persistSettingsSnapshot(settings: UserSettingsSave) {
  saveUserSettings(settings);
}
