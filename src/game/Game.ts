import { FINAL_LAP_BPM, MUSIC_BPM, Sound } from '../audio/audio';
import { CHARACTERS, type CharacterId } from '../core/characters';
import { KART, PHYSICS_DT } from '../core/constants';
import type { RaceEvent } from '../core/events';
import { type DriverInput, NO_INPUT } from '../core/input';
import type { ItemType } from '../core/items';
import { Race, type RacerSetup } from '../core/race';
import { Rng } from '../core/rng';
import type { TrackDefinition } from '../core/track';
import { RACE_LAPS, TRACKS } from '../core/trackData';
import { type TextKey, language, t } from '../i18n/i18n';
import { GameRenderer } from '../render/GameRenderer';
import { Hud } from '../ui/hud';
import { type RecordResult, browserStorage, recordKey, submitRecord } from '../ui/records';
import { type RaceSettings, Screens } from '../ui/screens';
import { type GamepadSnapshot, type TouchState, inputFrom } from './inputMapping';

export type GameMode = 'menu' | 'race' | 'paused' | 'results';

export interface GameOptions {
  autostart?: boolean;
  autopilot?: boolean;
  timeScale?: number;
  seed?: number;
  settings?: Partial<RaceSettings>;
}

/** Grid slot of the player: the back row, there is a field to overtake. */
const PLAYER_SLOT = 4;
const RESULTS_DELAY = 3;
const MAX_STEPS_PER_FRAME = 240;

/** Glues simulation, rendering, HUD, menus, audio and input together and runs the frame loop. */
export class Game {
  readonly renderer: GameRenderer;
  private readonly hud: Hud;
  private readonly screens: Screens;
  private readonly sound = new Sound();
  private readonly keys = new Set<string>();
  /** Keys pressed since the last simulation step, so that a tap shorter than a frame still counts. */
  private readonly tapped = new Set<string>();
  private readonly touch: TouchState = { left: false, right: false, brake: false, drift: false, item: false };
  /** The same for the touch buttons. */
  private readonly touchTapped = new Set<keyof TouchState>();
  private touchEnabled = false;
  /** True while the touch buttons drive, keyboard or gamepad input switches it off. */
  private touchDriving = false;
  private touchPad: HTMLElement | null = null;
  private lastAlpha = 1;
  private race: Race;
  private mode: GameMode = 'menu';
  private playerId: number | null = null;
  private accumulator = 0;
  private last = 0;
  private timeScale: number;
  private autopilot: boolean;
  private seed: number;
  private resultsTimer: number | null = null;
  private lastInput: DriverInput = NO_INPUT;
  private fps = 60;
  private lastSettings: RaceSettings;
  private lastRecord: RecordResult | null = null;
  /** Seeds of the menu demo races, kept apart from the race seeds so that browsing does not change races. */
  private demoSeed = 1;
  private rouletteTick = 0;
  private rouletteTicks = 0;
  /** False while the constructor runs, some handlers wait for the whole game. */
  private ready = false;

  constructor(root: HTMLElement, options: GameOptions = {}) {
    this.timeScale = options.timeScale ?? 1;
    this.autopilot = options.autopilot ?? false;
    this.seed = options.seed ?? Math.floor(Math.random() * 1e9);

    const stage = document.createElement('div');
    stage.className = 'stage';
    root.appendChild(stage);
    this.renderer = new GameRenderer(stage);
    this.hud = new Hud(root);
    this.screens = new Screens(root, {
      onStart: (settings) => this.startRace(settings),
      onResume: () => this.setPaused(false),
      onRestart: () => this.startRace(this.lastSettings),
      onMenu: () => this.toMenu(),
      onToggleMute: () => this.sound.toggleMute(),
      onQuality: (quality) => this.renderer.setQuality(quality),
      onTrack: () => this.showDemo(),
      onItemMode: () => this.showDemo(),
      onLanguage: () => this.localize(),
      onInteract: () => {
        this.sound.unlock();
        this.sound.click();
      },
    });
    this.screens.applySettings(options.settings ?? {});
    this.lastSettings = { ...this.screens.settings };
    this.screens.setMuted(this.sound.isMuted);
    this.renderer.setQuality(this.screens.settings.quality);
    this.createTouchControls(root);
    this.bindKeys();
    this.localize();

    this.race = this.createDemoRace();
    this.renderer.attach(this.race, null, 'menu');
    if (options.autostart) {
      this.startRace(this.screens.settings);
    } else {
      this.screens.showMenu();
    }
    this.exposeTestHook();
    this.ready = true;
  }

  /** Brings everything outside the menus to the current language. */
  private localize(): void {
    document.documentElement.lang = language();
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('app.description'));
    this.hud.localize();
    this.touchPad?.querySelectorAll<HTMLButtonElement>('button[data-label]').forEach((button) => {
      button.textContent = t(button.dataset.label as TextKey);
    });
    this.renderer.relabel();
    // The name tags over the karts are built with the race, the menu demo starts over in the new language.
    if (this.ready && this.mode === 'menu') {
      this.showDemo();
    }
  }

  start(): void {
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  private trackFor(id: string): TrackDefinition {
    return TRACKS.find((t) => t.id === id) ?? TRACKS[0]!;
  }

  /** The AI race behind the menu runs on the selected track. */
  private showDemo(): void {
    this.race = this.createDemoRace();
    this.renderer.attach(this.race, null, 'menu');
  }

  private createDemoRace(): Race {
    const race = new Race({
      track: this.trackFor(this.screens.settings.track),
      racers: CHARACTERS.map((c) => ({ character: c.id, isPlayer: false })),
      laps: 50,
      seed: this.demoSeed++,
      difficulty: 'hard',
      countdown: 0.01,
      itemMode: this.screens.settings.items,
    });
    return race;
  }

  private racers(character: CharacterId, rng: Rng): RacerSetup[] {
    const others = CHARACTERS.filter((c) => c.id !== character).map((c) => c.id);
    for (let i = others.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      [others[i], others[j]] = [others[j]!, others[i]!];
    }
    const racers: RacerSetup[] = others.map((id) => ({ character: id, isPlayer: false }));
    racers.splice(Math.min(PLAYER_SLOT, racers.length), 0, { character, isPlayer: true });
    return racers;
  }

  startRace(settings: RaceSettings): void {
    this.sound.unlock();
    this.lastSettings = { ...settings };
    const seed = this.seed++;
    this.race = new Race({
      track: this.trackFor(settings.track),
      racers: this.racers(settings.character, new Rng(seed)),
      laps: settings.laps,
      seed,
      difficulty: settings.difficulty,
      itemMode: settings.items,
    });
    this.playerId = this.race.player!.id;
    if (this.autopilot) {
      this.race.setAutopilot(this.playerId, true);
    }
    this.renderer.setQuality(settings.quality);
    this.renderer.attach(this.race, this.playerId, 'race');
    this.screens.hideAll();
    this.hud.show(this.race);
    this.mode = 'race';
    this.accumulator = 0;
    this.resultsTimer = null;
    this.lastRecord = null;
    this.keys.clear();
    this.clearTaps();
    this.sound.startEngine();
    this.sound.startMusic(MUSIC_BPM);
    this.setTouchVisible(true);
  }

  toMenu(): void {
    this.sound.stopEngine();
    this.sound.stopMusic();
    this.mode = 'menu';
    this.playerId = null;
    this.hud.hide();
    this.showDemo();
    this.screens.showMenu();
    this.setTouchVisible(false);
  }

  /** The engine needs an unlocked audio context, an autostarted race gets it on the first input. */
  private startEngineIfRacing(): void {
    if (this.mode === 'race' || this.mode === 'paused') {
      this.sound.startEngine();
    }
  }

  private setPaused(paused: boolean): void {
    if (paused && this.mode === 'race') {
      this.mode = 'paused';
      this.screens.showPause(true);
      this.sound.updateEngine(0, 0, false);
      this.sound.stopMusic();
      this.rouletteTick = 0;
    } else if (!paused && this.mode === 'paused') {
      this.mode = 'race';
      this.screens.showPause(false);
      this.sound.startMusic(this.musicTempo());
      this.clearTaps();
      this.last = performance.now();
    }
  }

  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const real = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (real > 0) {
      this.fps += (1 / real - this.fps) * 0.05;
    }
    const dt = real * this.timeScale;

    if (this.mode !== 'paused') {
      this.accumulator += dt;
      let steps = 0;
      while (this.accumulator >= PHYSICS_DT && steps < MAX_STEPS_PER_FRAME) {
        this.lastInput = this.currentInput();
        this.clearTaps();
        this.race.step(PHYSICS_DT, this.lastInput);
        this.handleEvents(this.race.drainEvents());
        this.accumulator -= PHYSICS_DT;
        steps++;
      }
      if (steps === MAX_STEPS_PER_FRAME) {
        this.accumulator = 0;
      }
    }

    if (this.mode === 'menu' && this.race.phase === 'finished') {
      this.showDemo();
    }

    if (this.resultsTimer !== null && this.mode === 'race') {
      this.resultsTimer -= real;
      if (this.resultsTimer <= 0) {
        this.resultsTimer = null;
        this.mode = 'results';
        this.screens.showResults(this.race, this.playerId, this.race.phase === 'finished', this.lastRecord);
        this.setTouchVisible(false);
      }
    }

    if (this.mode !== 'paused') {
      this.lastAlpha = this.accumulator / PHYSICS_DT;
    }
    this.renderer.render(this.mode === 'paused' ? 0 : dt, this.lastAlpha);
    if (this.mode === 'race' || this.mode === 'results' || this.mode === 'paused') {
      this.hud.update(this.race, this.playerId, this.mode === 'paused' ? 0 : real);
    }
    const player = this.race.player;
    if (player && this.mode !== 'paused' && this.mode !== 'menu') {
      this.sound.updateEngine(player.speed / KART.maxSpeed, player.finished ? 0.3 : this.lastInput.throttle, player.boosting);
      this.sound.setMusicTempo(this.musicTempo());
      this.tickRoulette(real);
    }
  };

  /** The music runs faster from the moment the player starts the final lap until the finish. */
  private musicTempo(): number {
    const player = this.race.player;
    const finalLap = player !== undefined && this.race.racing && !player.finished && player.lap >= this.race.laps;
    return finalLap ? FINAL_LAP_BPM : MUSIC_BPM;
  }

  /** Roulette ticks follow the simulation, so they stop with a pause or a new race. */
  private tickRoulette(dt: number): void {
    const player = this.race.player;
    if (!player || player.rouletteTimer <= 0) {
      this.rouletteTick = 0;
      this.rouletteTicks = 0;
      return;
    }
    this.rouletteTick -= dt * this.timeScale;
    if (this.rouletteTick <= 0) {
      this.sound.tick(this.rouletteTicks++);
      this.rouletteTick = 0.085;
    }
  }

  private handleEvents(events: RaceEvent[]): void {
    if (events.length === 0) {
      return;
    }
    this.renderer.handleEvents(events);
    if (this.mode === 'menu') {
      return;
    }
    for (const event of events) {
      this.hud.onEvent(event, this.race, this.playerId);
      this.sound.play(event, this.playerId);
      if (event.type === 'finish' && event.kartId === this.playerId) {
        this.resultsTimer = RESULTS_DELAY;
        const player = this.race.player!;
        // Autopilot races are demos, they do not set records.
        this.lastRecord = this.autopilot
          ? null
          : submitRecord(
              recordKey(this.race.track.definition.id, this.race.itemMode),
              event.time,
              player.lapTimes,
              this.race.laps === RACE_LAPS,
              browserStorage(),
            );
      }
      if ((event.type === 'raceOver' || event.type === 'finish') && this.mode === 'results') {
        this.screens.updateResults(this.race, this.playerId, this.race.phase === 'finished');
      }
    }
  }

  private currentInput(): DriverInput {
    if (this.mode !== 'race') {
      return NO_INPUT;
    }
    const pads = this.gamepads();
    const keys = this.tapped.size > 0 ? new Set([...this.keys, ...this.tapped]) : this.keys;
    if (keys.size > 0 || pads.some((p) => p.buttons.some((b) => b.pressed) || Math.abs(p.axes[0] ?? 0) > 0.5)) {
      this.touchDriving = false;
    }
    return inputFrom(keys, pads, this.touchDriving ? this.touchState() : undefined);
  }

  /** The touch buttons that are held or were tapped since the last step. */
  private touchState(): TouchState {
    const state = { ...this.touch };
    for (const key of this.touchTapped) {
      state[key] = true;
    }
    return state;
  }

  private clearTaps(): void {
    this.tapped.clear();
    this.touchTapped.clear();
  }

  /** Connected gamepads. A permissions policy can forbid the API, then there simply are none. */
  private gamepads(): GamepadSnapshot[] {
    const pads: GamepadSnapshot[] = [];
    try {
      const list = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
      for (const pad of list) {
        if (pad && pad.connected) {
          pads.push(pad);
        }
      }
    } catch {
      return [];
    }
    return pads;
  }

  private bindKeys(): void {
    const gameKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
    window.addEventListener('keydown', (e) => {
      this.sound.unlock();
      this.startEngineIfRacing();
      // Enter and Space on a focused button belong to the button.
      const onControl = e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement;
      if (onControl && (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter')) {
        return;
      }
      if (gameKeys.has(e.code) && this.mode === 'race') {
        e.preventDefault();
      }
      // Held keys count even when the press began before a restart, only shortcuts ignore repeats.
      this.keys.add(e.code);
      if (e.repeat) {
        return;
      }
      this.tapped.add(e.code);
      switch (e.code) {
        case 'Escape':
        case 'KeyP':
          if (this.screens.helpOpen) {
            this.screens.closeHelp();
          } else if (this.mode === 'race') {
            this.setPaused(true);
          } else if (this.mode === 'paused') {
            this.setPaused(false);
          }
          break;
        case 'KeyM':
          this.screens.setMuted(this.sound.toggleMute());
          break;
        case 'Enter':
          if (this.mode === 'menu' && !this.screens.helpOpen) {
            this.startRace(this.screens.settings);
          } else if (this.mode === 'results') {
            this.startRace(this.lastSettings);
          }
          break;
        case 'KeyR':
          if (this.mode === 'paused' || this.mode === 'results') {
            this.startRace(this.lastSettings);
          }
          break;
        default:
          break;
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    const leave = (): void => {
      this.keys.clear();
      this.setPaused(true);
      this.sound.sleep();
    };
    window.addEventListener('blur', leave);
    window.addEventListener('focus', () => this.sound.wake());
    // Phones hide the page without a blur.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        leave();
      } else {
        this.sound.wake();
      }
    });
  }

  private createTouchControls(root: HTMLElement): void {
    this.touchEnabled = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    this.touchDriving = this.touchEnabled;
    const pad = document.createElement('div');
    pad.className = 'touch hidden';
    pad.innerHTML = `
      <div class="touch-left"><button data-key="left">◀</button><button data-key="right">▶</button></div>
      <div class="touch-right"><button data-key="item" data-label="touch.item"></button><button data-key="drift" data-label="touch.drift"></button><button data-key="brake" data-label="touch.brake"></button></div>`;
    root.appendChild(pad);
    pad.querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
      const key = button.dataset.key as keyof TouchState;
      const set = (down: boolean) => (event: PointerEvent): void => {
        event.preventDefault();
        this.sound.unlock();
        this.startEngineIfRacing();
        this.touchDriving = true;
        this.touch[key] = down;
        if (down) {
          this.touchTapped.add(key);
        }
        button.classList.toggle('down', down);
      };
      button.addEventListener('pointerdown', set(true));
      button.addEventListener('pointerup', set(false));
      button.addEventListener('pointercancel', set(false));
      button.addEventListener('pointerleave', set(false));
    });
    this.touchPad = pad;
  }

  private setTouchVisible(visible: boolean): void {
    this.touchPad?.classList.toggle('hidden', !(visible && this.touchEnabled));
  }

  /** A small debugging and testing interface on window.__duckrace. */
  private exposeTestHook(): void {
    const hook = {
      state: () => {
        const player = this.race.player;
        return {
          mode: this.mode,
          phase: this.race.phase,
          track: this.race.track.definition.id,
          itemMode: this.race.itemMode,
          language: language(),
          time: this.race.time,
          laps: this.race.laps,
          karts: this.race.karts.length,
          projectiles: this.race.projectiles.length,
          hazards: this.race.hazards.length,
          fps: Math.round(this.fps),
          audio: this.sound.status(),
          render: this.renderer.stats(),
          player: player
            ? {
                character: player.character,
                place: player.place,
                lap: player.lap,
                speed: player.speed,
                item: player.item,
                items: [...player.items],
                finished: player.finished,
                x: player.pos.x,
                z: player.pos.y,
                heading: player.heading,
                boosting: player.boosting,
                drifting: player.drifting,
              }
            : null,
        };
      },
      setTimeScale: (scale: number) => {
        this.timeScale = scale;
      },
      setAutopilot: (enabled: boolean) => {
        this.autopilot = enabled;
        if (this.playerId !== null) {
          this.race.setAutopilot(this.playerId, enabled);
        }
      },
      giveItem: (item: ItemType) => {
        const player = this.race.player;
        if (player) {
          // Replaces everything the player holds or rolls, so the slots are never overfilled.
          player.items = [item];
          player.pendingItems = [];
          player.rouletteTimer = 0;
        }
      },
      /** Fires an item for the player right away, also on autopilot. */
      useItem: (item: ItemType) => {
        const player = this.race.player;
        if (player && this.race.racing) {
          this.race.useItem(player, item);
        }
      },
    };
    (window as unknown as { __duckrace: typeof hook }).__duckrace = hook;
  }
}
