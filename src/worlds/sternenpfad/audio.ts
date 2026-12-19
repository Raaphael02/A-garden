/**
 * Prozeduraler Audio-Hook für den Sternenpfad:
 * Ein sanfter Nacht-Ambient-Pad-Klang für den „Wenn du mich vermisst“-Spot
 * sowie weiche Kristall-Glockentöne bei Blüten, Sternschnuppen und
 * Meilensteinen. Komplett ohne externe Audio-Dateien, jederzeit stumm-
 * oder pausierbar und beim Verlassen sauber freigegeben.
 */

const PENTATONIC_HZ = [293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];

class SternenpfadAudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientNodes: Array<{ stop: () => void; disconnect: () => void }> =
    [];
  private chimeTimer: number | null = null;
  private muted = false;
  private ambientRunning = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      return this.ctx;
    }
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.72;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = master;
      return ctx;
    } catch {
      return null;
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.14);
  }

  public startAmbientPad(): void {
    if (this.muted || this.ambientRunning) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    padGain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 2.0);
    padGain.connect(this.masterGain);
    this.ambientGain = padGain;

    // Sanfter warmer Dreiklang (D-Moll-9 / D-Sus2) mit leichtem Lowpass
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.7;
    filter.connect(padGain);

    const freqs = [146.83, 220.0, 261.63, 329.63];
    const nodes: Array<{ stop: () => void; disconnect: () => void }> = [];

    for (let i = 0; i < freqs.length; i += 1) {
      const osc = ctx.createOscillator();
      const voiceGain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freqs[i];
      osc.detune.value = (i - 1.5) * 4.5;
      voiceGain.gain.value = 0.18 / freqs.length;
      osc.connect(voiceGain);
      voiceGain.connect(filter);
      osc.start();
      nodes.push(osc);
    }

    this.ambientNodes = nodes;
    this.ambientRunning = true;

    this.chimeTimer = window.setInterval(() => {
      if (this.muted || !this.ambientRunning) return;
      const idx = Math.floor(Math.random() * PENTATONIC_HZ.length);
      this.playSoftNote(PENTATONIC_HZ[idx] * 1.5, 0.032, 2.1);
    }, 3400);
  }

  public stopAmbientPad(): void {
    if (this.chimeTimer !== null) {
      window.clearInterval(this.chimeTimer);
      this.chimeTimer = null;
    }
    this.ambientRunning = false;

    const ctx = this.ctx;
    const padGain = this.ambientGain;
    const nodes = this.ambientNodes;
    this.ambientGain = null;
    this.ambientNodes = [];

    if (ctx && padGain) {
      const now = ctx.currentTime;
      padGain.gain.cancelScheduledValues(now);
      padGain.gain.setTargetAtTime(0.0001, now, 0.25);
      window.setTimeout(() => {
        for (const node of nodes) {
          try {
            node.stop();
            node.disconnect();
          } catch {
            // Bereits gestoppt
          }
        }
        try {
          padGain.disconnect();
        } catch {
          // Ignorieren
        }
      }, 650);
    }
  }

  public playBlossomChime(index = 0): void {
    if (this.muted) return;
    const freq = PENTATONIC_HZ[index % PENTATONIC_HZ.length];
    this.playSoftNote(freq * 1.5, 0.065, 1.45);
  }

  public playShootingStarSweep(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.9);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.1);
  }

  private playSoftNote(freq: number, peak: number, durationSec: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + durationSec + 0.08);
  }

  public dispose(): void {
    this.stopAmbientPad();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.masterGain = null;
    }
  }
}

export const sternenpfadAudio = new SternenpfadAudioController();
