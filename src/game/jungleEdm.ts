/**
 * Original jungle / drum-and-bass loop for gameplay. Synthesized in the
 * browser so the game does not ship a recorded track.
 */
export class JungleEdm {
  private ctx: AudioContext;
  private dest: AudioNode;
  private noise: AudioBuffer;
  private timer = 0;
  private nextTime = 0;
  private step = 0;
  private playing = false;

  constructor(ctx: AudioContext, dest: AudioNode, noise: AudioBuffer) {
    this.ctx = ctx;
    this.dest = dest;
    this.noise = noise;
  }

  get active(): boolean {
    return this.playing;
  }

  start(): void {
    if (this.playing) return;
    this.playing = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.04;
    this.tick();
    this.timer = window.setInterval(() => this.tick(), 25);
  }

  stop(): void {
    this.playing = false;
    if (this.timer) window.clearInterval(this.timer);
    this.timer = 0;
  }

  private tick(): void {
    if (!this.playing) return;
    const stepDur = 60 / 168 / 4;
    while (this.nextTime < this.ctx.currentTime + 0.14) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += stepDur;
      this.step = (this.step + 1) % 64;
    }
  }

  private playStep(step: number, time: number): void {
    const bar = Math.floor(step / 16);
    const i = step % 16;
    if (KICK[i]) this.kick(time, KICK[i]);
    if (SNARE[i]) this.snare(time, SNARE[i]);
    if (i % 2 === 0) this.hat(time, i % 4 === 2 ? 0.045 : 0.028, i % 4 === 2);
    if (BASS[step]) this.bass(time, BASS[step], stepDurSafe());
    if (i === 0 || i === 10) this.stab(time, STABS[bar] ?? STABS[0]);
    if (i === 14 && bar % 2 === 1) this.snare(time + 0.04, 0.35);
  }

  private kick(time: number, amp: number): void {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(148, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.16);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.55 * amp, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
    osc.connect(gain);
    gain.connect(this.dest);
    osc.start(time);
    osc.stop(time + 0.22);
  }

  private snare(time: number, amp: number): void {
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1800;
    filter.Q.value = 0.7;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.28 * amp, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.dest);
    noise.start(time);
    noise.stop(time + 0.14);

    const tone = this.ctx.createOscillator();
    const toneGain = this.ctx.createGain();
    tone.type = "triangle";
    tone.frequency.setValueAtTime(196, time);
    toneGain.gain.setValueAtTime(0.12 * amp, time);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
    tone.connect(toneGain);
    toneGain.connect(this.dest);
    tone.start(time);
    tone.stop(time + 0.1);
  }

  private hat(time: number, amp: number, open: boolean): void {
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 7000;
    const gain = this.ctx.createGain();
    const dur = open ? 0.09 : 0.035;
    gain.gain.setValueAtTime(amp, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.dest);
    noise.start(time);
    noise.stop(time + dur + 0.02);
  }

  private bass(time: number, freq: number, dur: number): void {
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    sub.type = "sine";
    osc.frequency.setValueAtTime(freq, time);
    sub.frequency.setValueAtTime(freq / 2, time);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(280, time);
    filter.frequency.exponentialRampToValueAtTime(140, time + dur);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.2, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.dest);
    osc.start(time);
    sub.start(time);
    osc.stop(time + dur + 0.02);
    sub.stop(time + dur + 0.02);
  }

  private stab(time: number, chord: number[]): void {
    for (const freq of chord) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, time);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(1400, time);
      filter.frequency.exponentialRampToValueAtTime(420, time + 0.18);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.045, time + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.dest);
      osc.start(time);
      osc.stop(time + 0.22);
    }
  }
}

const KICK = [1, 0, 0, 0.55, 0, 0, 0.8, 0, 1, 0, 0, 0, 0.7, 0, 0.45, 0];
const SNARE = [0, 0, 0, 0, 1, 0, 0, 0.25, 0, 0, 0.4, 0, 1, 0, 0, 0.3];
const BASS = [
  73.42, 0, 73.42, 0, 0, 87.31, 0, 73.42, 0, 0, 98.0, 0, 73.42, 0, 65.41, 0, 73.42, 0, 0, 73.42, 87.31,
  0, 0, 98.0, 0, 73.42, 0, 0, 110.0, 0, 98.0, 0, 65.41, 0, 65.41, 0, 0, 73.42, 0, 65.41, 0, 0, 82.41, 0,
  65.41, 0, 73.42, 0, 87.31, 0, 87.31, 0, 0, 98.0, 0, 87.31, 0, 73.42, 0, 0, 65.41, 0, 73.42, 0,
];
const STABS = [
  [293.66, 349.23, 440.0],
  [233.08, 293.66, 349.23],
  [349.23, 440.0, 523.25],
  [261.63, 329.63, 392.0],
];

function stepDurSafe(): number {
  return 60 / 168 / 2;
}
