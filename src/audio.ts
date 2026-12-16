/**
 * Pure Web Audio API procedural sound engine for Domino Cascade XR.
 * Synthesizes crisp ivory/wood domino clacks, felt thumps, brass bells,
 * and victory chimes with zero external audio assets.
 */
export class DominoAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private lastGlobalClackMs = 0;

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext})
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.noiseBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.045);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.007));
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  /** Unlock audio context on first user gesture. */
  unlock() {
    this.ensureContext();
  }

  /**
   * Crisp ceramic/ivory domino collision click.
   */
  playClack(intensity = 0.8, pitchJitter = 1.0) {
    const nowMs = performance.now();
    if (nowMs - this.lastGlobalClackMs < 24) return;
    this.lastGlobalClackMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const t = ctx.currentTime;
    const clamped = Math.max(0.15, Math.min(1.0, intensity));

    // 1. Short transient click from filtered noise
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1950 * pitchJitter, t);
    filter.Q.setValueAtTime(3.2, t);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.24 * clamped, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 0.032);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(t);

    // 2. Resonant wood/ivory modal body tone
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    const baseFreq = (740 + Math.random() * 140) * pitchJitter;
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.58, t + 0.038);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.16 * clamped, t);
    oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.042);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.045);
  }

  /** Soft thud when placing a domino onto baize felt. */
  playPlace(pitchScale = 1.0) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240 * pitchScale, t);
    osc.frequency.exponentialRampToValueAtTime(110 * pitchScale, t + 0.045);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  /** Subtle pop when erasing a tile. */
  playErase() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(170, t + 0.06);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  /** Resonant brass Goal Bell chime. */
  playBell() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t = ctx.currentTime;
    const partials = [
      {freq: 880, amp: 0.16, dur: 0.85},
      {freq: 1318.5, amp: 0.09, dur: 0.65},
      {freq: 1760, amp: 0.06, dur: 0.55},
      {freq: 2637, amp: 0.03, dur: 0.38},
    ];

    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(p.freq, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(p.amp, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + p.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + p.dur + 0.02);
    }
  }

  /** Bright ascending chime when all Goal Bells ring. */
  playVictory() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    const t0 = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const t = t0 + idx * 0.075;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  dispose() {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
