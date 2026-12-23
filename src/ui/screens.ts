import type { Difficulty } from '../core/ai';
import { CHARACTERS, type CharacterId, characterById } from '../core/characters';
import type { Race } from '../core/race';
import { TRACKS } from '../core/trackData';
import { duckAvatarSvg, trackPreviewSvg } from './avatar';
import { type RecordResult, browserStorage, recordFor } from './records';
import { cssColor, formatGap, formatTime, placeClass } from './format';

export type Quality = 'high' | 'low';

export interface RaceSettings {
  track: string;
  character: CharacterId;
  difficulty: Difficulty;
  laps: number;
  quality: Quality;
}

export interface ScreenHandlers {
  onStart(settings: RaceSettings): void;
  onResume(): void;
  onRestart(): void;
  onMenu(): void;
  onToggleMute(): boolean;
  onQuality(quality: Quality): void;
  onTrack(trackId: string): void;
  onInteract(): void;
}

const SETTINGS_KEY = 'duckrace.settings';
const DIFFICULTIES: { id: Difficulty; label: string }[] = [
  { id: 'easy', label: 'Leicht' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Schwer' },
];
const LAP_OPTIONS = [1, 3, 5];

function loadSettings(): RaceSettings {
  const fallback: RaceSettings = { track: TRACKS[0]!.id, character: 'quietschi', difficulty: 'normal', laps: 3, quality: 'high' };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<RaceSettings>;
    return {
      track: TRACKS.some((t) => t.id === parsed.track) ? parsed.track! : fallback.track,
      character: CHARACTERS.some((c) => c.id === parsed.character) ? parsed.character! : fallback.character,
      difficulty: DIFFICULTIES.some((d) => d.id === parsed.difficulty) ? parsed.difficulty! : fallback.difficulty,
      laps: LAP_OPTIONS.includes(parsed.laps ?? 0) ? parsed.laps! : fallback.laps,
      quality: parsed.quality === 'low' ? 'low' : 'high',
    };
  } catch {
    return fallback;
  }
}

function saveSettings(settings: RaceSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Settings are a convenience, the game works without storage.
  }
}

/** Title menu with duck selection, pause menu, results and the help overlay. */
export class Screens {
  settings: RaceSettings;
  private readonly menu: HTMLElement;
  private readonly pause: HTMLElement;
  private readonly results: HTMLElement;
  private readonly help: HTMLElement;
  private readonly mute: HTMLButtonElement;
  private readonly loading: HTMLElement;
  private readonly handlers: ScreenHandlers;

  constructor(parent: HTMLElement, handlers: ScreenHandlers) {
    this.handlers = handlers;
    this.settings = loadSettings();

    this.menu = document.createElement('section');
    this.menu.className = 'screen menu';
    this.menu.dataset.testid = 'menu';
    this.menu.innerHTML = `
      <div class="menu-panel">
        <h1 class="logo"><span class="logo-duck">Duck</span><span class="logo-race">Race</span></h1>
        <p class="subtitle">Das große Entenrennen</p>
        <h2>Strecke</h2>
        <div class="tracks" role="radiogroup" aria-label="Strecke"></div>
        <h2>Wähle deine Ente</h2>
        <div class="characters" role="radiogroup" aria-label="Ente"></div>
        <div class="options">
          <div class="option"><span class="option-label">Gegner</span><div class="segmented difficulty"></div></div>
          <div class="option"><span class="option-label">Runden</span><div class="segmented laps"></div></div>
          <div class="option"><span class="option-label">Grafik</span><div class="segmented quality"></div></div>
        </div>
        <button class="btn primary start" data-testid="start">Los geht's!</button>
        <button class="btn link show-help">Steuerung</button>
      </div>`;
    parent.appendChild(this.menu);

    this.pause = document.createElement('section');
    this.pause.className = 'screen overlay hidden';
    this.pause.dataset.testid = 'pause';
    this.pause.innerHTML = `
      <div class="card">
        <h2>Pause</h2>
        <button class="btn primary resume">Weiter</button>
        <button class="btn restart">Neustart</button>
        <button class="btn to-menu">Hauptmenü</button>
      </div>`;
    parent.appendChild(this.pause);

    this.results = document.createElement('section');
    this.results.className = 'screen overlay hidden';
    this.results.dataset.testid = 'results';
    parent.appendChild(this.results);

    this.help = document.createElement('section');
    this.help.className = 'screen overlay hidden';
    this.help.innerHTML = `
      <div class="card help">
        <h2>Steuerung</h2>
        <table>
          <tr><td><kbd>↑</kbd> <kbd>W</kbd></td><td>Gas</td></tr>
          <tr><td><kbd>↓</kbd> <kbd>S</kbd></td><td>Bremsen und rückwärts</td></tr>
          <tr><td><kbd>←</kbd> <kbd>→</kbd> <kbd>A</kbd> <kbd>D</kbd></td><td>Lenken</td></tr>
          <tr><td><kbd>Leertaste</kbd></td><td>Driften: halten und lenken, loslassen für den Mini-Turbo</td></tr>
          <tr><td><kbd>E</kbd> <kbd>Shift</kbd></td><td>Item benutzen</td></tr>
          <tr><td><kbd>Esc</kbd> <kbd>P</kbd></td><td>Pause</td></tr>
          <tr><td><kbd>M</kbd></td><td>Ton an und aus</td></tr>
        </table>
        <p class="hint">Gamepad: RT Gas, LT Bremse, Stick lenkt, RB driftet, B benutzt das Item.</p>
        <p class="hint">Tipp: Gib Gas, kurz bevor das „LOS!“ kommt, dann gibt es einen Raketenstart.</p>
        <button class="btn primary close-help">Alles klar</button>
      </div>`;
    parent.appendChild(this.help);

    this.mute = document.createElement('button');
    this.mute.className = 'mute-button';
    this.mute.setAttribute('aria-label', 'Ton an oder aus');
    parent.appendChild(this.mute);

    this.loading = document.createElement('div');
    this.loading.className = 'loading hidden';
    this.loading.innerHTML = '<div class="spinner"></div><span>Der Teich wird befüllt …</span>';
    parent.appendChild(this.loading);

    this.buildMenu();
    this.wire();
  }

  private buildMenu(): void {
    const tracks = this.menu.querySelector<HTMLElement>('.tracks')!;
    tracks.innerHTML = TRACKS.map(
      (t) =>
        `<button class="track" role="radio" data-id="${t.id}">${trackPreviewSvg(t)}<span class="track-text"><span class="track-name">${t.name}</span><span class="track-best"></span></span></button>`,
    ).join('');
    const characters = this.menu.querySelector<HTMLElement>('.characters')!;
    characters.innerHTML = CHARACTERS.map(
      (c) => `
      <button class="character" role="radio" data-id="${c.id}" style="--kart:${cssColor(c.colors.kart)}">
        ${duckAvatarSvg(c)}
        <span class="character-name">${c.name}</span>
        <span class="character-tag">${c.tagline}</span>
      </button>`,
    ).join('');

    const segmented = <T extends string | number>(selector: string, options: { id: T; label: string }[], current: () => T, set: (v: T) => void): void => {
      const box = this.menu.querySelector<HTMLElement>(selector)!;
      box.innerHTML = options.map((o) => `<button data-value="${o.id}">${o.label}</button>`).join('');
      box.querySelectorAll<HTMLButtonElement>('button').forEach((button, i) => {
        button.addEventListener('click', () => {
          this.handlers.onInteract();
          set(options[i]!.id);
          this.refreshMenu();
        });
      });
      box.dataset.current = String(current());
    };
    segmented('.difficulty', DIFFICULTIES, () => this.settings.difficulty, (v) => (this.settings.difficulty = v));
    segmented('.laps', LAP_OPTIONS.map((l) => ({ id: l, label: String(l) })), () => this.settings.laps, (v) => (this.settings.laps = v));
    segmented(
      '.quality',
      [
        { id: 'high' as const, label: 'Hoch' },
        { id: 'low' as const, label: 'Schnell' },
      ],
      () => this.settings.quality,
      (v) => {
        this.settings.quality = v;
        this.handlers.onQuality(v);
      },
    );
    this.refreshMenu();
  }

  private refreshMenu(save = true): void {
    this.menu.querySelectorAll<HTMLButtonElement>('.character').forEach((button) => {
      const selected = button.dataset.id === this.settings.character;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-checked', String(selected));
    });
    const storage = browserStorage();
    this.menu.querySelectorAll<HTMLButtonElement>('.track').forEach((button) => {
      const selected = button.dataset.id === this.settings.track;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-checked', String(selected));
      const best = recordFor(button.dataset.id!, storage).race;
      button.querySelector('.track-best')!.textContent = best !== null ? `Bestzeit ${formatTime(best)}` : '';
    });
    const mark = (selector: string, value: string): void => {
      this.menu.querySelectorAll<HTMLButtonElement>(`${selector} button`).forEach((b) => b.classList.toggle('active', b.dataset.value === value));
    };
    mark('.difficulty', this.settings.difficulty);
    mark('.laps', String(this.settings.laps));
    mark('.quality', this.settings.quality);
    if (save) {
      saveSettings(this.settings);
    }
  }

  private wire(): void {
    this.menu.querySelectorAll<HTMLButtonElement>('.track').forEach((button) => {
      button.addEventListener('click', () => {
        this.handlers.onInteract();
        const id = button.dataset.id!;
        if (id !== this.settings.track) {
          this.settings.track = id;
          this.refreshMenu();
          this.handlers.onTrack(id);
        }
      });
    });
    this.menu.querySelectorAll<HTMLButtonElement>('.character').forEach((button) => {
      button.addEventListener('click', () => {
        this.handlers.onInteract();
        this.settings.character = button.dataset.id as CharacterId;
        this.refreshMenu();
      });
    });
    this.menu.querySelector('.start')!.addEventListener('click', () => {
      this.handlers.onInteract();
      this.handlers.onStart({ ...this.settings });
    });
    this.menu.querySelector('.show-help')!.addEventListener('click', () => {
      this.handlers.onInteract();
      this.help.classList.remove('hidden');
    });
    this.help.querySelector('.close-help')!.addEventListener('click', () => {
      this.handlers.onInteract();
      this.help.classList.add('hidden');
    });
    this.pause.querySelector('.resume')!.addEventListener('click', () => this.handlers.onResume());
    this.pause.querySelector('.restart')!.addEventListener('click', () => this.handlers.onRestart());
    this.pause.querySelector('.to-menu')!.addEventListener('click', () => this.handlers.onMenu());
    this.mute.addEventListener('click', () => {
      this.handlers.onInteract();
      this.setMuted(this.handlers.onToggleMute());
    });
  }

  setMuted(muted: boolean): void {
    this.mute.textContent = muted ? '🔇' : '🔊';
    this.mute.classList.toggle('muted', muted);
  }

  /** Overrides from the URL, shown in the menu right away. */
  applySettings(overrides: Partial<RaceSettings>): void {
    this.settings = { ...this.settings, ...overrides };
    // Overrides from the URL are for this visit only, they do not replace the stored choice.
    this.refreshMenu(false);
  }

  get helpOpen(): boolean {
    return !this.help.classList.contains('hidden');
  }

  closeHelp(): void {
    this.help.classList.add('hidden');
  }

  showLoading(visible: boolean): void {
    this.loading.classList.toggle('hidden', !visible);
  }

  showMenu(): void {
    this.refreshMenu(false);
    this.menu.classList.remove('hidden');
    this.pause.classList.add('hidden');
    this.results.classList.add('hidden');
  }

  hideAll(): void {
    this.menu.classList.add('hidden');
    this.pause.classList.add('hidden');
    this.results.classList.add('hidden');
    this.help.classList.add('hidden');
  }

  showPause(visible: boolean): void {
    this.pause.classList.toggle('hidden', !visible);
  }

  private record: RecordResult | null = null;

  /** Opens the results card. */
  showResults(race: Race, playerId: number | null, final: boolean, record: RecordResult | null = null): void {
    this.record = record;
    this.results.innerHTML = `
      <div class="card results">
        <h2></h2>
        <div class="record-badge hidden" data-testid="record"></div>
        <table class="results-table"></table>
        <p class="hint"></p>
        <div class="buttons">
          <button class="btn primary again" data-testid="again">Nochmal</button>
          <button class="btn to-menu">Hauptmenü</button>
        </div>
      </div>`;
    this.results.querySelector('.again')!.addEventListener('click', () => this.handlers.onRestart());
    this.results.querySelector('.to-menu')!.addEventListener('click', () => this.handlers.onMenu());
    this.updateResults(race, playerId, final);
    this.results.classList.remove('hidden');
  }

  /** Refreshes headline and table while the last ducks come in, the buttons and their focus stay. */
  updateResults(race: Race, playerId: number | null, final: boolean): void {
    const card = this.results.querySelector('.results');
    if (!card) {
      return;
    }
    const standings = race.standings();
    const winner = standings[0]?.finishTime ?? null;
    const player = race.karts.find((k) => k.id === playerId);
    const bestLap = player && player.lapTimes.length > 0 ? Math.min(...player.lapTimes) : null;
    const rows = standings
      .map((kart, index) => {
        const character = characterById(kart.character);
        const place = index + 1;
        const time = kart.finished ? (kart.finishTime !== null ? formatTime(kart.finishTime) : 'außer Wertung') : 'fährt noch …';
        return `<tr class="${kart.id === playerId ? 'me' : ''}">
          <td class="place ${placeClass(place)}">${place}.</td>
          <td class="avatar">${duckAvatarSvg(character)}</td>
          <td class="name">${character.name}</td>
          <td class="time">${time}</td>
          <td class="gap">${kart.finishTime !== null && kart.finished ? formatGap(kart.finishTime, winner) : ''}</td>
        </tr>`;
      })
      .join('');
    const headline = player ? (player.place === 1 ? 'Sieg! Du bist die schnellste Ente!' : `Platz ${player.place} von ${race.karts.length}`) : 'Ergebnis';
    const title = card.querySelector('h2')!;
    title.textContent = headline;
    title.className = player?.place === 1 ? 'champion' : '';
    card.querySelector('.results-table')!.innerHTML = rows;
    const record = this.record;
    const parts = [
      bestLap !== null ? `Deine beste Runde: ${formatTime(bestLap)}` : '',
      record && record.record.race !== null ? `Bestzeit: ${formatTime(record.record.race)}` : '',
      record && record.record.lap !== null ? `Rundenrekord: ${formatTime(record.record.lap)}` : '',
      final ? '' : 'Die letzten Enten sind noch unterwegs',
    ];
    card.querySelector('.hint')!.textContent = parts.filter(Boolean).join(' · ');
    const badge = card.querySelector<HTMLElement>('.record-badge')!;
    const news = [record?.newRace ? 'Neue Bestzeit!' : '', record?.newLap ? 'Neuer Rundenrekord!' : ''].filter(Boolean);
    badge.textContent = news.join(' ');
    badge.classList.toggle('hidden', news.length === 0);
  }

  get resultsVisible(): boolean {
    return !this.results.classList.contains('hidden');
  }
}
