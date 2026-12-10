import { describe, expect, it } from 'vitest';
import {
  getCrystalTogglePresentation,
  getMechanismActionLabel,
  getMechanismToggleKind,
  INTERACTIVE_MECHANISMS,
  isRepeatableMechanism,
  shouldPlayCrystalToneOnToggle,
} from './worldInteractionCatalog';

describe('Kristall-Toggles (Punkte 15/19)', () => {
  const pillars = INTERACTIVE_MECHANISMS.filter((m) => m.kind === 'rune-pillar');
  const harmony = INTERACTIVE_MECHANISMS.filter((m) => m.kind === 'harmony-crystal');

  it('beschriftet Licht und Klang kurz, parallel und zustandsgenau', () => {
    expect(pillars.length).toBeGreaterThan(0);
    expect(harmony.length).toBe(3);
    for (const def of pillars) {
      expect(getMechanismToggleKind(def)).toBe('crystal-light');
      expect(getMechanismActionLabel(def, false)).toBe('Kristalllicht an');
      expect(getMechanismActionLabel(def, true)).toBe('Kristalllicht aus');
      // Rückmeldung spricht nur vom Licht, nie vom Ton.
      expect(def.feedbackOn).toContain('Kristalllicht');
      expect(def.feedbackOn).not.toMatch(/Ton|Klang/);
      expect(def.feedbackOff).toContain('Kristalllicht');
      expect(def.feedbackOff).not.toMatch(/Ton|Klang/);
    }
    for (const def of harmony) {
      expect(getMechanismToggleKind(def)).toBe('crystal-sound');
      expect(getMechanismActionLabel(def, false)).toBe('Kristallklang an');
      expect(getMechanismActionLabel(def, true)).toBe('Kristallklang aus');
      expect(def.feedbackOn).toMatch(/Kristallton|Kristallklang/);
      expect(def.feedbackOff).toContain('Kristallklang');
    }
  });

  it('kein Mechanismus heißt mehr „Kristall aus“ oder nur „Klang beenden“', () => {
    for (const def of INTERACTIVE_MECHANISMS) {
      expect(def.actionLabel).not.toBe('Kristall aus');
      expect(def.activeActionLabel).not.toBe('Kristall aus');
      expect(def.activeActionLabel).not.toBe('Klang beenden');
      expect(def.activeActionLabel).not.toBe('Klang aus');
    }
  });

  it('Kristallton erklingt nur beim Klangkristall-Einschalten, nie beim Licht oder Aus', () => {
    for (const def of harmony) {
      expect(shouldPlayCrystalToneOnToggle(def, true)).toBe(true);
      expect(shouldPlayCrystalToneOnToggle(def, false)).toBe(false);
    }
    for (const def of pillars) {
      expect(shouldPlayCrystalToneOnToggle(def, true)).toBe(false);
      expect(shouldPlayCrystalToneOnToggle(def, false)).toBe(false);
    }
    const forestRune = INTERACTIVE_MECHANISMS.find(
      (m) => m.kind === 'forest-rune',
    );
    expect(forestRune).toBeDefined();
    if (forestRune) {
      expect(shouldPlayCrystalToneOnToggle(forestRune, true)).toBe(false);
    }
  });

  it('nur das Kristalllicht wechselt Leuchten/Halo, der Klangkristall bleibt gleich', () => {
    for (const def of pillars) {
      const off = getCrystalTogglePresentation(def, false);
      const on = getCrystalTogglePresentation(def, true);
      expect(on.emissiveIntensity).toBeGreaterThan(off.emissiveIntensity);
      expect(on.showHalo).toBe(true);
      expect(off.showHalo).toBe(false);
    }
    for (const def of harmony) {
      expect(getCrystalTogglePresentation(def, true)).toEqual(
        getCrystalTogglePresentation(def, false),
      );
      expect(getCrystalTogglePresentation(def, true).showHalo).toBe(false);
    }
  });
});

describe('Steinhebel der geheimen Lichtung (Punkt 8)', () => {
  it('ist ein erreichbarer Toggle mit verbundenem Lichtspiel-Feedback', () => {
    const lever = INTERACTIVE_MECHANISMS.find((m) => m.id === 'mech-sec-alcove');
    expect(lever).toBeDefined();
    expect(lever?.areaId).toBe('secret-grove');
    expect(lever?.kind).toBe('alcove-switch');
    // Kein Repeatable: Hebel rastet ein/aus (Zustand bleibt bestehen).
    expect(lever && isRepeatableMechanism(lever)).toBe(false);
    expect(lever?.feedbackOn).toContain('Lichtfäden');
    expect(lever?.feedbackOff).toBeTruthy();
    // Interaktionsradius greift trotz engem Standort (Baum/Stele).
    expect(lever?.radius ?? 0).toBeGreaterThanOrEqual(2);
    expect(lever?.colliderRadius).toBeGreaterThan(0);
  });
});

describe('Quelle der geheimen Lichtung (Punkt 9)', () => {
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
