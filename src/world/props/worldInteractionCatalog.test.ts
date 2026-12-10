import { describe, expect, it } from 'vitest';
import {
  getMechanismActionLabel,
  getMechanismToggleKind,
  INTERACTIVE_MECHANISMS,
  isRepeatableMechanism,
  shouldPlayCrystalToneOnToggle,
} from './worldInteractionCatalog';

describe('Kristall-Toggles (Punkt 15)', () => {
  const pillars = INTERACTIVE_MECHANISMS.filter((m) => m.kind === 'rune-pillar');
  const harmony = INTERACTIVE_MECHANISMS.filter((m) => m.kind === 'harmony-crystal');

  it('trennt Kristalllicht (Sternenpfeiler) von Kristallklang (Klangkristalle)', () => {
    expect(pillars.length).toBeGreaterThan(0);
    expect(harmony.length).toBe(3);
    for (const def of pillars) {
      expect(getMechanismToggleKind(def)).toBe('crystal-light');
      expect(getMechanismActionLabel(def, false)).toContain('Kristalllicht');
      expect(getMechanismActionLabel(def, true)).toContain('Kristalllicht');
      expect(getMechanismActionLabel(def, true)).not.toContain('Klang');
    }
    for (const def of harmony) {
      expect(getMechanismToggleKind(def)).toBe('crystal-sound');
      expect(getMechanismActionLabel(def, false)).toContain('Kristallklang');
      expect(getMechanismActionLabel(def, true)).toContain('Kristallklang');
      expect(def.feedbackOff).toBeTruthy();
    }
  });

  it('kein Mechanismus heißt mehr „Kristall aus“ oder nur „Klang beenden“', () => {
    for (const def of INTERACTIVE_MECHANISMS) {
      expect(def.actionLabel).not.toBe('Kristall aus');
      expect(def.activeActionLabel).not.toBe('Kristall aus');
      expect(def.activeActionLabel).not.toBe('Klang beenden');
    }
  });

  it('Kristallton erklingt nur beim Einschalten, nie beim Aus-/Dimmen', () => {
    for (const def of [...pillars, ...harmony]) {
      expect(shouldPlayCrystalToneOnToggle(def, true)).toBe(true);
      expect(shouldPlayCrystalToneOnToggle(def, false)).toBe(false);
    }
  });
});

describe('Quelle der geheimen Lichtung (Punkt 8)', () => {
  it('ist eine erkennbare, wiederholbare Trink-Interaktion am Quellrand', () => {
    const spring = INTERACTIVE_MECHANISMS.find((m) => m.id === 'mech-sec-moonwell');
    expect(spring).toBeDefined();
    expect(spring?.areaId).toBe('secret-grove');
    expect(spring?.actionLabel).toContain('Quelle trinken');
    expect(spring && isRepeatableMechanism(spring)).toBe(true);
    expect(spring?.feedbackRepeat).toBeTruthy();
    // Am Rand des Quellteichs (Mitte 2.4/-2.2, Radius ~1.66), nicht darin.
    const dist = Math.hypot((spring?.x ?? 0) - 2.4, (spring?.z ?? 0) - -2.2);
    expect(dist).toBeGreaterThan(1.4);
    expect(dist).toBeLessThan(2.1);
  });
});
