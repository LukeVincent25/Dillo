type AudioContextCtor = typeof AudioContext;

/**
 * Optional mobile game audio. Playback stays silent until a player gesture
 * unlocks the AudioContext; missing Web Audio never blocks the game.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private rollGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private rollSource: AudioBufferSourceNode | null = null;
  private unlocked = false;
  private disposed = false;
  private lastImpact = 0;
  private rolling = 0;
  private pending: Array<() => void> = [];

  get ready(): boolean {
    return this.unlocked && this.ctx?.state === "running";
  }

  unlockFromGesture(): void {
    if (this.disposed) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().then(() => this.markUnlocked()).catch(() => {});
    } else {
      this.markUnlocked();
    }
  }

  playMenu(): void {
    this.whenReady(() => {
      this.playTone(740, 0.045, 0.09, "triangle");
      this.playNoiseBurst(0.035, 1800, 0.05);
    });
  }

  playImpact(intensity: number): void {
    const now = performance.now() / 1000;
    if (now - this.lastImpact < 0.13) return;
    const amount = clamp(intensity, 0, 1);
    if (amount < 0.1) return;
    this.lastImpact = now;
    this.whenReady(() => {
      const freq = 160 + amount * 90;
      this.playTone(freq, 0.07 + amount * 0.05, 0.08 + amount * 0.12, "sine");
      this.playNoiseBurst(0.04 + amount * 0.03, 900 + amount * 1400, 0.08 + amount * 0.14);
    });
  }

  playBoost(): void {
    this.whenReady(() => this.emitBoost());
  }

  playFall(): void {
    this.setRolling(0, false);
    this.whenReady(() => this.emitFall());
  }

  playWin(): void {
    this.setRolling(0, false);
    this.whenReady(() => {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        window.setTimeout(() => this.playTone(freq, 0.16, 0.11, "triangle"), i * 90);
      });
    });
  }

  setRolling(speed: number, grounded: boolean): void {
    this.rolling = grounded ? clamp(speed / 9, 0, 1) : 0;
    if (!this.rollGain || !this.rollFilter || !this.ctx) return;
    const t = this.ctx.currentTime;
    const target = this.ready ? this.rolling * 0.22 : 0;
    this.rollGain.gain.cancelScheduledValues(t);
    this.rollGain.gain.setTargetAtTime(target, t, 0.05);
    this.rollFilter.frequency.setTargetAtTime(180 + this.rolling * 920, t, 0.06);
  }

  dispose(): void {
    this.disposed = true;
    this.unlocked = false;
    this.pending = [];
    try {
      this.rollSource?.stop();
    } catch {
      /* already stopped */
    }
    this.rollSource?.disconnect();
    this.rollGain?.disconnect();
    this.rollFilter?.disconnect();
    this.master?.disconnect();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.rollGain = null;
    this.rollFilter = null;
    this.rollSource = null;
  }

  private markUnlocked(): void {
    if (this.disposed || !this.ctx) return;
    this.unlocked = this.ctx.state === "running";
    if (!this.unlocked) return;
    this.ensureRollLoop();
    const jobs = this.pending;
    this.pending = [];
    for (const job of jobs) job();
  }

  private whenReady(job: () => void): void {
    if (this.disposed) return;
    if (this.ready) {
      job();
      return;
    }
    if (this.ctx) this.pending.push(job);
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = audioContextCtor();
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = 0.7;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      this.noise = makeNoiseBuffer(ctx);
      return ctx;
    } catch {
      this.ctx = null;
      this.master = null;
      return null;
    }
  }

  private running(): AudioContext | null {
    if (this.disposed) return null;
    if (!this.ready) return null;
    return this.ctx;
  }

  private ensureRollLoop(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise || this.rollSource) return;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 220;
    filter.Q.value = 0.85;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
    this.rollSource = source;
    this.rollFilter = filter;
    this.rollGain = gain;
    this.setRolling(this.rolling * 9, this.rolling > 0);
  }

  private emitBoost(): void {
    const ctx = this.running();
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.18);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.12, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.24);
    this.playNoiseBurst(0.16, 2400, 0.1);
  }

  private emitFall(): void {
    const ctx = this.running();
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(90, t + 0.42);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.16, t + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.48);
    this.playNoiseBurst(0.28, 700, 0.08);
  }

  private playTone(freq: number, duration: number, volume: number, type: OscillatorType): void {
    const ctx = this.running();
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private playNoiseBurst(duration: number, cutoff: number, volume: number): void {
    const ctx = this.running();
    if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(t);
    source.stop(t + duration + 0.02);
  }
}

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const extra = window as unknown as { webkitAudioContext?: AudioContextCtor };
  return window.AudioContext ?? extra.webkitAudioContext ?? null;
}

function makeNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.5;
  }
  return buffer;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
