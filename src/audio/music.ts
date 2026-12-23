/**
 * A small step sequencer for the race music: bass, chord stabs, a lead melody
 * and drums, all synthesised. Notes are scheduled slightly ahead on the audio
 * clock, so the timing stays tight even when frames are late.
 */

const STEPS_PER_BAR = 8;

/** MIDI notes per eighth, 0 is a rest. Eight bars over C, Am, F and G. */
export const MELODY: number[] = [
  76, 0, 79, 0, 84, 0, 79, 76,
  81, 0, 79, 76, 74, 0, 76, 0,
  77, 0, 81, 0, 84, 0, 81, 77,
  79, 0, 83, 0, 86, 0, 83, 79,
  84, 0, 83, 84, 86, 0, 84, 0,
  81, 0, 84, 0, 81, 79, 76, 0,
  77, 79, 81, 0, 79, 77, 74, 0,
  79, 0, 0, 0, 74, 76, 77, 79,
];

/** Chord roots and triads per bar, as MIDI notes. */
export const CHORDS: { root: number; triad: [number, number, number] }[] = [
  { root: 36, triad: [60, 64, 67] },
  { root: 33, triad: [57, 60, 64] },
  { root: 29, triad: [57, 60, 65] },
  { root: 31, triad: [59, 62, 67] },
  { root: 36, triad: [60, 64, 67] },
  { root: 33, triad: [57, 60, 64] },
  { root: 29, triad: [57, 60, 65] },
  { root: 31, triad: [59, 62, 65] },
];

/** Bass line per eighth as offsets from the chord root. */
export const BASS = [0, 12, 7, 12, 0, 12, 7, 10];

export function midiToFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

export class Music {
  private readonly ctx: AudioContext;
  private readonly out: GainNode;
  private readonly noise: AudioBuffer;
  private timer: number | null = null;
  private step = 0;
  private nextTime = 0;
  private bpm = 140;

  constructor(ctx: AudioContext, destination: AudioNode, noise: AudioBuffer) {
    this.ctx = ctx;
    this.noise = noise;
    this.out = ctx.createGain();
    this.out.gain.value = 0.32;
    this.out.connect(destination);
  }

  get playing(): boolean {
    return this.timer !== null;
  }

  start(): void {
    if (this.timer !== null) {
      return;
    }
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.out.gain.setTargetAtTime(0.32, this.ctx.currentTime, 0.1);
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stop(): void {
    if (this.timer === null) {
      return;
    }
    window.clearInterval(this.timer);
    this.timer = null;
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
  }

  /** The final lap speeds the music up, the way racing games do it. */
  setTempo(bpm: number): void {
    this.bpm = bpm;
  }

  private schedule(): void {
    // Steps whose time already passed are skipped, playing them late would bunch them together.
    while (this.nextTime < this.ctx.currentTime) {
      this.advance();
    }
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextTime);
      this.advance();
    }
  }

  private advance(): void {
    this.nextTime += 60 / this.bpm / 2;
    this.step = (this.step + 1) % (STEPS_PER_BAR * CHORDS.length);
  }

  private playStep(step: number, time: number): void {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const beat = step % STEPS_PER_BAR;
    const chord = CHORDS[bar]!;
    this.voice('triangle', midiToFrequency(chord.root + BASS[beat]!), time, 0.2, 0.32);
    if (beat === 2 || beat === 6) {
      for (const note of chord.triad) {
        this.voice('sawtooth', midiToFrequency(note), time, 0.1, 0.025, 1400);
      }
    }
    const melody = MELODY[step]!;
    if (melody > 0) {
      this.voice('square', midiToFrequency(melody), time, 0.22, 0.06, 2600);
      this.voice('square', midiToFrequency(melody) * 1.006, time, 0.22, 0.03, 2600);
    }
    if (beat === 0 || beat === 4 || (beat === 7 && bar % 2 === 1)) {
      this.kick(time);
    }
    if (beat === 2 || beat === 6) {
      this.hiss(time, 0.12, 0.22, 1800, 'bandpass');
    }
    this.hiss(time, 0.035, beat % 2 === 0 ? 0.05 : 0.03, 7000, 'highpass');
  }

  private voice(type: OscillatorType, frequency: number, time: number, length: number, volume: number, cutoff?: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, time);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    let node: AudioNode = osc;
    if (cutoff) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      osc.connect(filter);
      node = filter;
    }
    node.connect(gain);
    gain.connect(this.out);
    osc.start(time);
    osc.stop(time + length + 0.02);
  }

  private kick(time: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.12);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.7, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(time);
    osc.stop(time + 0.18);
  }

  private hiss(time: number, length: number, volume: number, frequency: number, type: BiquadFilterType): void {
    const source = this.ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    source.start(time, (time * 0.37) % 0.5);
    source.stop(time + length + 0.02);
  }
}
