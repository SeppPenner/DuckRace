import type { RaceEvent } from '../core/events';
import { Music } from './music';

export const MUSIC_BPM = 140;
export const FINAL_LAP_BPM = 158;

const MUTE_KEY = 'duckrace.muted';

/**
 * All sounds are synthesised with the Web Audio API, there are no audio
 * files. The context starts on the first user gesture, as browsers require.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private engine: { osc: OscillatorNode; sub: OscillatorNode; filter: BiquadFilterNode; gain: GainNode } | null = null;
  private muted: boolean;
  /** The race wants the engine sound, it starts as soon as the audio context exists. */
  private engineWanted = false;
  private music: Music | null = null;
  private musicWanted = false;
  private musicBpm = MUSIC_BPM;
  /** The player looks at something else, the audio clock stands still. */
  private asleep = false;

  constructor() {
    let stored: string | null;
    try {
      stored = window.localStorage.getItem(MUTE_KEY);
    } catch {
      stored = null;
    }
    this.muted = stored === '1';
  }

  get isMuted(): boolean {
    return this.muted;
  }

  /** For the test hook: is the audio running, and are music and engine on. */
  status(): { context: string; music: boolean; engine: boolean } {
    return { context: this.ctx?.state ?? 'none', music: this.music?.playing ?? false, engine: this.engine !== null };
  }

  /** Silences everything while the window is in the background. */
  sleep(): void {
    this.asleep = true;
    void this.ctx?.suspend();
  }

  wake(): void {
    this.asleep = false;
    void this.ctx?.resume();
  }

  /** Call from a user gesture. Safe to call often. */
  unlock(): void {
    if (this.asleep) {
      this.wake();
    }
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    // Creating the context before any user gesture only produces a suspended context and a warning.
    const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    if (activation && !activation.hasBeenActive) {
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) {
      return;
    }
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.ratio.value = 4;
    this.master.connect(compressor);
    compressor.connect(this.ctx.destination);
    const length = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    if (this.engineWanted) {
      this.startEngine();
    }
    if (this.musicWanted) {
      this.startMusic(this.musicBpm);
    }
  }

  startMusic(bpm = MUSIC_BPM): void {
    this.musicWanted = true;
    this.musicBpm = bpm;
    if (!this.ctx || !this.master || !this.noise) {
      return;
    }
    this.music ??= new Music(this.ctx, this.master, this.noise);
    this.music.setTempo(bpm);
    this.music.start();
  }

  stopMusic(): void {
    this.musicWanted = false;
    this.music?.stop();
  }

  setMusicTempo(bpm: number): void {
    this.musicBpm = bpm;
    this.music?.setTempo(bpm);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // Storage can be blocked, muting still works for this session.
    }
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  private tone(
    type: OscillatorType,
    from: number,
    to: number,
    duration: number,
    volume: number,
    delay = 0,
    filterFreq?: number,
  ): void {
    if (!this.ctx || !this.master) {
      return;
    }
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + duration);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    let node: AudioNode = osc;
    if (filterFreq) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFreq;
      filter.Q.value = 3;
      osc.connect(filter);
      node = filter;
    }
    node.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  private hiss(duration: number, volume: number, from: number, to: number, type: BiquadFilterType = 'bandpass', delay = 0): void {
    if (!this.ctx || !this.master || !this.noise) {
      return;
    }
    const t = this.ctx.currentTime + delay;
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + duration);
    filter.Q.value = 1.2;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(t, Math.random() * 0.5);
    source.stop(t + duration + 0.05);
  }

  /** A synthesised quack: a nasal sawtooth through two formant filters with a falling pitch. */
  quack(pitch = 1, volume = 0.5, delay = 0): void {
    if (!this.ctx || !this.master) {
      return;
    }
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520 * pitch, t);
    osc.frequency.linearRampToValueAtTime(610 * pitch, t + 0.04);
    osc.frequency.exponentialRampToValueAtTime(300 * pitch, t + 0.22);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.015);
    gain.gain.setValueAtTime(volume, t + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    for (const [freq, q] of [
      [1100, 4],
      [2600, 6],
    ] as const) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = freq * pitch;
      filter.Q.value = q;
      osc.connect(filter);
      filter.connect(gain);
    }
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  startEngine(): void {
    this.engineWanted = true;
    if (!this.ctx || !this.master || this.engine) {
      return;
    }
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const sub = this.ctx.createOscillator();
    sub.type = 'square';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start();
    sub.start();
    this.engine = { osc, sub, filter, gain };
  }

  stopEngine(): void {
    this.engineWanted = false;
    if (!this.engine || !this.ctx) {
      return;
    }
    const { osc, sub, gain } = this.engine;
    gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    osc.stop(this.ctx.currentTime + 0.3);
    sub.stop(this.ctx.currentTime + 0.3);
    this.engine = null;
  }

  /** Engine pitch follows the speed, the volume follows the throttle. */
  updateEngine(speedRatio: number, throttle: number, boosting: boolean): void {
    if (!this.engine || !this.ctx || this.asleep) {
      return;
    }
    const t = this.ctx.currentTime;
    const base = 55 + Math.abs(speedRatio) * 95 + (boosting ? 25 : 0);
    this.engine.osc.frequency.setTargetAtTime(base, t, 0.05);
    this.engine.sub.frequency.setTargetAtTime(base * 0.5, t, 0.05);
    this.engine.filter.frequency.setTargetAtTime(350 + Math.abs(speedRatio) * 900 + (boosting ? 500 : 0), t, 0.08);
    this.engine.gain.gain.setTargetAtTime(0.05 + Math.max(0, throttle) * 0.05 + (boosting ? 0.03 : 0), t, 0.1);
  }

  /** One tick of the item roulette, the game calls it while the roulette spins. */
  tick(index: number): void {
    if (this.asleep) {
      return;
    }
    this.tone('square', 1500 + (index % 12) * 40, 1500 + (index % 12) * 40, 0.03, 0.05, 0, 3000);
  }

  click(): void {
    this.tone('triangle', 900, 700, 0.06, 0.18);
  }

  /** Plays the sound of a race event. `focusId` is the player kart, its events are loud. */
  play(event: RaceEvent, focusId: number | null): void {
    // On the standing clock the sounds would pile up and all start at once on return.
    if (this.asleep) {
      return;
    }
    const mine = (id: number): boolean => id === focusId;
    switch (event.type) {
      case 'countdown':
        if (event.value > 0) {
          this.tone('square', 440, 440, 0.18, 0.18, 0, 1800);
        } else {
          this.tone('square', 880, 880, 0.45, 0.22, 0, 2400);
          this.quack(1.1, 0.35, 0.05);
        }
        break;
      case 'eggBreak':
        if (mine(event.kartId)) {
          this.hiss(0.15, 0.2, 4000, 9000, 'highpass');
          [660, 880, 1100, 1320].forEach((f, i) => this.tone('triangle', f, f, 0.07, 0.12, i * 0.05));
        }
        break;
      case 'itemReady':
        if (mine(event.kartId)) {
          this.tone('sine', 1320, 1760, 0.18, 0.18);
        }
        break;
      case 'itemUse':
        if (event.item === 'quack') {
          this.quack(0.7, 0.7);
          this.quack(0.75, 0.5, 0.12);
          this.hiss(0.6, 0.25, 300, 80, 'lowpass');
        } else if (mine(event.kartId)) {
          this.tone('triangle', 500, 900, 0.12, 0.14);
        }
        break;
      case 'boost':
        if (mine(event.kartId)) {
          this.hiss(event.source === 'drift' ? 0.45 : 0.8, 0.3, 500, 3500);
          this.tone('sawtooth', 120, 260, 0.5, 0.08);
        }
        break;
      case 'driftTier':
        if (mine(event.kartId)) {
          this.tone('sine', 700 + event.tier * 250, 900 + event.tier * 250, 0.12, 0.14);
        }
        break;
      case 'hop':
        if (mine(event.kartId)) {
          this.tone('sine', 300, 500, 0.08, 0.08);
        }
        break;
      case 'hit':
        this.hiss(0.3, mine(event.kartId) ? 0.4 : 0.12, 2000, 300);
        this.quack(mine(event.kartId) ? 1.25 : 1.1, mine(event.kartId) ? 0.6 : 0.2);
        this.quack(1.3, mine(event.kartId) ? 0.45 : 0.15, 0.18);
        break;
      case 'blocked':
        this.tone('sine', 1500, 2400, 0.2, mine(event.kartId) ? 0.2 : 0.06);
        break;
      case 'wallHit':
        if (mine(event.kartId)) {
          this.tone('sine', 140, 50, 0.18, 0.25 * event.strength + 0.1);
          this.hiss(0.12, 0.12, 1800, 600);
        }
        break;
      case 'bump':
        if (mine(event.a) || mine(event.b)) {
          this.tone('sine', 180, 80, 0.12, 0.2);
        }
        break;
      case 'projectileGone':
        if (event.splashed) {
          this.hiss(0.35, 0.18, 2500, 600);
        }
        break;
      case 'lap':
        if (mine(event.kartId)) {
          [523, 659, 784].forEach((f, i) => this.tone('triangle', f, f, 0.14, 0.16, i * 0.09));
        }
        break;
      case 'finish':
        if (mine(event.kartId)) {
          [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone('square', f, f, 0.16, 0.12, i * 0.11, 2500));
          this.quack(1, 0.5, 0.7);
        }
        break;
      default:
        break;
    }
  }
}
