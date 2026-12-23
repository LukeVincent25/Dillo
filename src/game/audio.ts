import { JungleEdm } from "./jungleEdm";

type AudioContextCtor = typeof AudioContext;

/**
 * Optional mobile game audio. Playback stays silent until a player gesture
 * unlocks the AudioContext; missing Web Audio never blocks the game.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private rollGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private rollSource: AudioBufferSourceNode | null = null;
  private grainGain: GainNode | null = null;
  private grainFilter: BiquadFilterNode | null = null;
  private grainSource: AudioBufferSourceNode | null = null;
  private music: JungleEdm | null = null;
  private unlocked = false;
  private disposed = false;
  private lastImpact = 0;
  private lastClack = 0;
  private lastRollTick = 0;
  private rolling = 0;
  private musicWanted = false;
  private pending: Array<() => void> = [];

  get ready(): boolean {
    return this.unlocked && this.ctx?.state === "running";
  }

  get musicActive(): boolean {
    return Boolean(this.music?.active);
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
    if (now - this.lastImpact < 0.12) return;
    const amount = clamp(intensity, 0, 1);
    if (amount < 0.1) return;
    this.lastImpact = now;
    this.whenReady(() => {
      const freq = 150 + amount * 80;
      this.playTone(freq, 0.08 + amount * 0.04, 0.1 + amount * 0.1, "sine");
      this.playNoiseBurst(0.05, 800 + amount * 900, 0.1 + amount * 0.1);
    });
  }

  playWallClack(intensity: number): void {
    const now = performance.now() / 1000;
    if (now - this.lastClack < 0.08) return;
    const amount = clamp(intensity, 0.2, 1);
    this.lastClack = now;
    this.whenReady(() => this.emitClack(amount));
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
    this.setMusicPlaying(false);
    this.whenReady(() => {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        window.setTimeout(() => this.playTone(freq, 0.16, 0.11, "triangle"), i * 90);
      });
    });
  }

  setRolling(speed: number, grounded: boolean): void {
    this.rolling = grounded ? clamp(speed / 4.8, 0, 1) : 0;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const audible = this.ready && this.rolling > 0.04;
    if (this.rollGain && this.rollFilter) {
      const target = audible ? 0.16 + this.rolling * 0.38 : 0;
      this.rollGain.gain.cancelScheduledValues(t);
      this.rollGain.gain.setTargetAtTime(target, t, 0.04);
      this.rollFilter.frequency.setTargetAtTime(240 + this.rolling * 780, t, 0.05);
    }
    if (this.grainGain && this.grainFilter) {
      const grain = audible ? 0.05 + this.rolling * 0.2 : 0;
      this.grainGain.gain.cancelScheduledValues(t);
      this.grainGain.gain.setTargetAtTime(grain, t, 0.04);
      this.grainFilter.frequency.setTargetAtTime(900 + this.rolling * 1600, t, 0.05);
    }
    if (audible) this.maybeRollTick();
  }

  setMusicPlaying(playing: boolean): void {
    this.musicWanted = playing;
    if (!this.ready) return;
    this.syncMusic();
  }

  dispose(): void {
    this.disposed = true;
    this.unlocked = false;
    this.pending = [];
    this.musicWanted = false;
    this.music?.stop();
    this.music = null;
    this.stopLoop(this.rollSource);
    this.stopLoop(this.grainSource);
    this.rollSource?.disconnect();
    this.grainSource?.disconnect();
    this.rollGain?.disconnect();
    this.grainGain?.disconnect();
    this.rollFilter?.disconnect();
    this.grainFilter?.disconnect();
    this.sfx?.disconnect();
    this.musicGain?.disconnect();
    this.master?.disconnect();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.master = null;
    this.sfx = null;
    this.musicGain = null;
    this.noise = null;
    this.rollGain = null;
    this.rollFilter = null;
    this.rollSource = null;
    this.grainGain = null;
    this.grainFilter = null;
    this.grainSource = null;
  }

  private markUnlocked(): void {
    if (this.disposed || !this.ctx) return;
    this.unlocked = this.ctx.state === "running";
    if (!this.unlocked) return;
    this.ensureRollLoop();
    this.syncMusic();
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
      const sfx = ctx.createGain();
      const musicGain = ctx.createGain();
      master.gain.value = 0.86;
      sfx.gain.value = 1;
      musicGain.gain.value = 0.34;
      sfx.connect(master);
      musicGain.connect(master);
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      this.sfx = sfx;
      this.musicGain = musicGain;
      this.noise = makeNoiseBuffer(ctx);
      this.music = new JungleEdm(ctx, musicGain, this.noise);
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

  private syncMusic(): void {
    if (!this.music || !this.musicGain || !this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.musicWanted && this.ready) {
      this.musicGain.gain.cancelScheduledValues(t);
      this.musicGain.gain.setTargetAtTime(0.34, t, 0.08);
      this.music.start();
    } else {
      this.musicGain.gain.cancelScheduledValues(t);
      this.musicGain.gain.setTargetAtTime(0.0001, t, 0.06);
      this.music.stop();
    }
  }

  private ensureRollLoop(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfx || !this.noise || this.rollSource) return;

    const rumble = ctx.createBufferSource();
    rumble.buffer = this.noise;
    rumble.loop = true;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = "bandpass";
    rumbleFilter.frequency.value = 280;
    rumbleFilter.Q.value = 0.7;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0;
    rumble.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(this.sfx);
    rumble.start();

    const grain = ctx.createBufferSource();
    grain.buffer = this.noise;
    grain.loop = true;
    grain.playbackRate.value = 1.35;
    const grainFilter = ctx.createBiquadFilter();
    grainFilter.type = "bandpass";
    grainFilter.frequency.value = 1200;
    grainFilter.Q.value = 1.1;
    const grainGain = ctx.createGain();
    grainGain.gain.value = 0;
    grain.connect(grainFilter);
    grainFilter.connect(grainGain);
    grainGain.connect(this.sfx);
    grain.start();

    this.rollSource = rumble;
    this.rollFilter = rumbleFilter;
    this.rollGain = rumbleGain;
    this.grainSource = grain;
    this.grainFilter = grainFilter;
    this.grainGain = grainGain;
    this.setRolling(this.rolling * 4.8, this.rolling > 0);
  }

  private maybeRollTick(): void {
    const now = performance.now() / 1000;
    const gap = 0.11 - this.rolling * 0.055;
    if (now - this.lastRollTick < gap) return;
    this.lastRollTick = now;
    this.playTone(520 + this.rolling * 180, 0.028, 0.035 + this.rolling * 0.04, "triangle");
    this.playNoiseBurst(0.022, 2400, 0.03 + this.rolling * 0.035);
  }

  private emitClack(amount: number): void {
    const ctx = this.running();
    if (!ctx || !this.sfx || !this.noise) return;
    const t = ctx.currentTime;
    const knock = ctx.createOscillator();
    const knockGain = ctx.createGain();
    knock.type = "triangle";
    knock.frequency.setValueAtTime(620 + amount * 180, t);
    knock.frequency.exponentialRampToValueAtTime(240, t + 0.07);
    knockGain.gain.setValueAtTime(0.0001, t);
    knockGain.gain.exponentialRampToValueAtTime(0.22 + amount * 0.16, t + 0.004);
    knockGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    knock.connect(knockGain);
    knockGain.connect(this.sfx);
    knock.start(t);
    knock.stop(t + 0.1);

    const click = ctx.createBufferSource();
    click.buffer = this.noise;
    const hipass = ctx.createBiquadFilter();
    hipass.type = "highpass";
    hipass.frequency.value = 1800;
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.28 + amount * 0.18, t);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
    click.connect(hipass);
    hipass.connect(clickGain);
    clickGain.connect(this.sfx);
    click.start(t);
    click.stop(t + 0.05);

    window.setTimeout(() => {
      if (!this.ready) return;
      this.playTone(480 + amount * 90, 0.04, 0.07 + amount * 0.05, "triangle");
    }, 28);
  }

  private emitBoost(): void {
    const ctx = this.running();
    if (!ctx || !this.sfx) return;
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
    gain.connect(this.sfx);
    osc.start(t);
    osc.stop(t + 0.24);
    this.playNoiseBurst(0.16, 2400, 0.1);
  }

  private emitFall(): void {
    const ctx = this.running();
    if (!ctx || !this.sfx) return;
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
    gain.connect(this.sfx);
    osc.start(t);
    osc.stop(t + 0.48);
    this.playNoiseBurst(0.28, 700, 0.08);
  }

  private playTone(freq: number, duration: number, volume: number, type: OscillatorType): void {
    const ctx = this.running();
    if (!ctx || !this.sfx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(this.sfx);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private playNoiseBurst(duration: number, cutoff: number, volume: number): void {
    const ctx = this.running();
    if (!ctx || !this.sfx || !this.noise) return;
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
    gain.connect(this.sfx);
    source.start(t);
    source.stop(t + duration + 0.02);
  }

  private stopLoop(source: AudioBufferSourceNode | null): void {
    try {
      source?.stop();
    } catch {
      /* already stopped */
    }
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
