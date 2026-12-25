/**
 * Original jungle / drum-and-bass loop for gameplay. Synthesized in the
 * browser so the game does not ship a recorded track.
 *
 * A 4-bar pattern is rendered once into an AudioBuffer, then played by a
 * looping BufferSource so the wrap stays sample-accurate.
 */

const BPM = 172;
const STEPS = 64;
const TAIL_SEC = 0.4;
const LOOP_PEAK = 0.72;

type OfflineCtor = typeof OfflineAudioContext;

export class JungleEdm {
  private ctx: AudioContext;
  private dest: AudioNode;
  private noise: AudioBuffer;
  private loop: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private preparing: Promise<void> | null = null;
  private timer = 0;
  private nextTime = 0;
  private step = 0;
  private playing = false;
  private live = false;

  constructor(ctx: AudioContext, dest: AudioNode) {
    this.ctx = ctx;
    this.dest = dest;
    this.noise = makeDrumNoise(ctx);
  }

  get active(): boolean {
    return this.playing && (Boolean(this.source) || this.live);
  }

  prepare(): Promise<void> {
    if (this.loop) return Promise.resolve();
    if (this.preparing) return this.preparing;
    this.preparing = this.renderLoop()
      .then((buffer) => {
        this.loop = buffer;
      })
      .catch(() => {
        this.loop = null;
      });
    return this.preparing;
  }

  start(): void {
    if (this.playing) return;
    this.playing = true;
    void this.prepare().then(() => this.beginPlayback());
  }

  stop(): void {
    this.playing = false;
    this.stopPlayback();
  }

  private beginPlayback(): void {
    if (!this.playing || this.source || this.live) return;
    if (this.loop) {
      const source = this.ctx.createBufferSource();
      source.buffer = this.loop;
      source.loop = true;
      source.loopStart = 0;
      source.loopEnd = this.loop.duration;
      source.connect(this.dest);
      source.start();
      this.source = source;
      return;
    }
    this.startLive();
  }

  private stopPlayback(): void {
    if (this.source) {
      try {
        this.source.stop();
      } catch {
        /* already stopped */
      }
      this.source.disconnect();
      this.source = null;
    }
    this.live = false;
    if (this.timer) window.clearInterval(this.timer);
    this.timer = 0;
  }

  private async renderLoop(): Promise<AudioBuffer> {
    const Ctor = offlineCtor();
    if (!Ctor) throw new Error("OfflineAudioContext unavailable");
    const sampleRate = this.ctx.sampleRate;
    const loopSamples = Math.max(1, Math.round((sampleRate * STEPS * 60) / BPM / 4));
    const tailSamples = Math.ceil(TAIL_SEC * sampleRate);
    const offline = new Ctor(2, loopSamples + tailSamples, sampleRate);
    const noise = makeDrumNoise(offline);
    const stepDur = loopSamples / sampleRate / STEPS;
    for (let step = 0; step < STEPS; step++) {
      scheduleStep(offline, offline.destination, noise, step, step * stepDur, stepDur);
    }
    const rendered = await offline.startRendering();
    return foldAndNormalize(this.ctx, rendered, loopSamples);
  }

  private startLive(): void {
    this.live = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.04;
    this.tickLive();
    this.timer = window.setInterval(() => this.tickLive(), 25);
  }

  private tickLive(): void {
    if (!this.playing || !this.live) return;
    const stepDur = 60 / BPM / 4;
    while (this.nextTime < this.ctx.currentTime + 0.14) {
      scheduleStep(this.ctx, this.dest, this.noise, this.step, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step = (this.step + 1) % STEPS;
    }
  }
}

function scheduleStep(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noise: AudioBuffer,
  step: number,
  time: number,
  stepDur: number,
): void {
  const bar = Math.floor(step / 16);
  const i = step % 16;
  if (KICK[i]) kick(ctx, dest, noise, time, KICK[i]);
  if (SNARE[i]) snare(ctx, dest, noise, time, SNARE[i]);
  hat(ctx, dest, noise, time, i);
  if (i % 2 === 1) shaker(ctx, dest, noise, time, 0.018);
  const bassFreq = BASS[step];
  if (bassFreq) bass(ctx, dest, time, bassFreq, stepDur * 1.85);
  if (i === 0 || i === 10) stab(ctx, dest, time, STABS[bar] ?? STABS[0]);
  if (i === 14 && bar % 2 === 1) snare(ctx, dest, noise, time + 0.035, 0.32);
}

function kick(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noise: AudioBuffer,
  time: number,
  amp: number,
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(158, time);
  osc.frequency.exponentialRampToValueAtTime(46, time + 0.14);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.62 * amp, time + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.22);

  const click = ctx.createBufferSource();
  click.buffer = noise;
  const hipass = ctx.createBiquadFilter();
  hipass.type = "highpass";
  hipass.frequency.value = 1800;
  const clickGain = ctx.createGain();
  clickGain.gain.setValueAtTime(0.07 * amp, time);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.018);
  click.connect(hipass);
  hipass.connect(clickGain);
  clickGain.connect(dest);
  click.start(time);
  click.stop(time + 0.03);
}

function snare(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noise: AudioBuffer,
  time: number,
  amp: number,
): void {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = 0.96 + (amp % 0.2);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 1900;
  filter.Q.value = 0.85;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.26 * amp, time + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + 0.15);

  const tone = ctx.createOscillator();
  const toneGain = ctx.createGain();
  tone.type = "triangle";
  tone.frequency.setValueAtTime(186, time);
  tone.frequency.exponentialRampToValueAtTime(148, time + 0.08);
  toneGain.gain.setValueAtTime(0.0001, time);
  toneGain.gain.exponentialRampToValueAtTime(0.1 * amp, time + 0.004);
  toneGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
  tone.connect(toneGain);
  toneGain.connect(dest);
  tone.start(time);
  tone.stop(time + 0.1);
}

function hat(ctx: BaseAudioContext, dest: AudioNode, noise: AudioBuffer, time: number, i: number): void {
  const open = i % 4 === 2;
  const amp = i % 2 === 0 ? (open ? 0.055 : 0.034) : 0.02;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = open ? 7200 : 8600;
  const gain = ctx.createGain();
  const dur = open ? 0.08 : 0.028;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(amp, time + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  const pan = ctx.createStereoPanner();
  pan.pan.value = i % 4 === 0 ? -0.18 : 0.16;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(pan);
  pan.connect(dest);
  src.start(time);
  src.stop(time + dur + 0.02);
}

function shaker(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noise: AudioBuffer,
  time: number,
  amp: number,
): void {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 6400;
  filter.Q.value = 1.4;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(amp, time + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(time);
  src.stop(time + 0.05);
}

function bass(ctx: BaseAudioContext, dest: AudioNode, time: number, freq: number, dur: number): void {
  const osc = ctx.createOscillator();
  const detune = ctx.createOscillator();
  const sub = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = "sawtooth";
  detune.type = "sawtooth";
  sub.type = "sine";
  osc.frequency.setValueAtTime(freq, time);
  detune.frequency.setValueAtTime(freq, time);
  detune.detune.setValueAtTime(9, time);
  sub.frequency.setValueAtTime(freq / 2, time);
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(420, time);
  filter.frequency.exponentialRampToValueAtTime(160, time + dur);
  filter.Q.value = 0.7;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.16, time + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  osc.connect(filter);
  detune.connect(filter);
  sub.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  osc.start(time);
  detune.start(time);
  sub.start(time);
  osc.stop(time + dur + 0.02);
  detune.stop(time + dur + 0.02);
  sub.stop(time + dur + 0.02);
}

function stab(ctx: BaseAudioContext, dest: AudioNode, time: number, chord: number[]): void {
  for (const freq of chord) {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, time);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1200, time);
    filter.frequency.exponentialRampToValueAtTime(380, time + 0.16);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.028, time + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + 0.2);
  }
}

function foldAndNormalize(ctx: AudioContext, rendered: AudioBuffer, loopSamples: number): AudioBuffer {
  const channels = rendered.numberOfChannels;
  const out = ctx.createBuffer(channels, loopSamples, rendered.sampleRate);
  let peak = 0.0001;
  for (let c = 0; c < channels; c++) {
    const src = rendered.getChannelData(c);
    const dest = out.getChannelData(c);
    for (let i = 0; i < loopSamples; i++) dest[i] = src[i] ?? 0;
    const tail = Math.min(src.length - loopSamples, loopSamples);
    for (let i = 0; i < tail; i++) dest[i] += src[loopSamples + i] ?? 0;
    for (let i = 0; i < loopSamples; i++) peak = Math.max(peak, Math.abs(dest[i]));
  }
  const scale = LOOP_PEAK / peak;
  const fade = Math.min(256, Math.max(64, Math.floor(loopSamples / 90)));
  for (let c = 0; c < channels; c++) {
    const dest = out.getChannelData(c);
    for (let i = 0; i < loopSamples; i++) dest[i] *= scale;
    const target = dest[0];
    for (let i = 0; i < fade; i++) {
      const t = (i + 1) / fade;
      const end = loopSamples - fade + i;
      dest[end] = dest[end] * (1 - t) + target * t;
    }
  }
  return out;
}

function makeDrumNoise(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * 1.5));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function offlineCtor(): OfflineCtor | null {
  if (typeof window === "undefined") return null;
  const extra = window as unknown as { webkitOfflineAudioContext?: OfflineCtor };
  return window.OfflineAudioContext ?? extra.webkitOfflineAudioContext ?? null;
}

const KICK = [1, 0, 0, 0.48, 0, 0, 0.82, 0, 0.94, 0, 0, 0.36, 0, 0.72, 0, 0];
const SNARE = [0, 0, 0, 0, 1, 0, 0, 0.22, 0, 0, 0.26, 0, 1, 0, 0.18, 0.34];
const BASS = [
  73.42, 0, 73.42, 0, 0, 87.31, 0, 73.42, 0, 0, 98.0, 0, 73.42, 0, 65.41, 0, 73.42, 0, 0, 73.42, 87.31,
  0, 0, 98.0, 0, 73.42, 0, 0, 110.0, 0, 98.0, 0, 65.41, 0, 65.41, 0, 0, 73.42, 0, 65.41, 0, 0, 82.41, 0,
  65.41, 0, 73.42, 0, 87.31, 0, 87.31, 0, 0, 98.0, 0, 87.31, 0, 73.42, 0, 0, 65.41, 0, 73.42, 58.27,
];
const STABS = [
  [293.66, 349.23, 440.0],
  [233.08, 293.66, 349.23],
  [349.23, 440.0, 523.25],
  [261.63, 329.63, 392.0],
];
