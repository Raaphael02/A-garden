import {
  normalizePersonalContentVault,
  type PersonalContentVault,
} from './personalContentSchema';
import {
  normalizeGardenSaveData,
  type GardenSaveData,
} from './saveSchema';

interface GardenBackupEnvelope {
  app: string;
  version: number;
  exportedAt: string;
  data: GardenSaveData;
  personalContent?: PersonalContentVault;
}

export interface ParsedGardenBackup {
  gardenSave: GardenSaveData;
  personalContent?: PersonalContentVault;
}

export function serializeGardenBackup(
  save: GardenSaveData,
  personalContent?: PersonalContentVault,
): string {
  const envelope: GardenBackupEnvelope = {
    app: 'A Garden for You',
    version: save.version,
    exportedAt: new Date().toISOString(),
    data: save,
    personalContent,
  };
  return JSON.stringify(envelope, null, 2);
}

export function downloadGardenBackup(
  save: GardenSaveData,
  personalContent?: PersonalContentVault,
): void {
  const json = serializeGardenBackup(save, personalContent);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `a-garden-for-you-${dateStamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

export function parseGardenBackupText(rawText: string): ParsedGardenBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Die Datei enthält kein gültiges JSON-Format.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Ungültige Sicherungsdatei.');
  }

  const candidate = parsed as Partial<GardenBackupEnvelope> &
    Partial<GardenSaveData>;
  const rawSave =
    candidate.data && typeof candidate.data === 'object'
      ? candidate.data
      : candidate;

  if (!Array.isArray((rawSave as Partial<GardenSaveData>).plants)) {
    throw new Error('In dieser Datei wurden keine Gartendaten gefunden.');
  }

  const normalizedSave = normalizeGardenSaveData(rawSave);
  const normalizedPersonal =
    candidate.personalContent && typeof candidate.personalContent === 'object'
      ? normalizePersonalContentVault(candidate.personalContent)
      : undefined;

  return {
    gardenSave: {
      ...normalizedSave,
      initializedStarter: true,
      initializedDecorations: true,
      updatedAt: Date.now(),
    },
    personalContent: normalizedPersonal,
  };
}
