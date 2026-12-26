import type { Difficulty } from '../core/ai';
import { CHARACTERS, type CharacterId, characterById } from '../core/characters';
import { ITEM_ICONS, ITEM_MODES, ITEM_TYPES, type ItemMode } from '../core/items';
import type { Race } from '../core/race';
import { TRACKS } from '../core/trackData';
import {
  LANGUAGES,
  type Language,
  type TextKey,
  characterName,
  characterTagline,
  detectLanguage,
  isLanguage,
  itemDescription,
  itemName,
  ordinal,
  setLanguage,
  t,
  trackName,
} from '../i18n/i18n';
import { duckAvatarSvg, trackPreviewSvg } from './avatar';
import { cssColor, formatGap, formatTime, placeClass } from './format';
import { type RecordResult, browserStorage, recordFor, recordKey } from './records';

export type Quality = 'high' | 'low';

export interface RaceSettings {
  track: string;
  character: CharacterId;
  difficulty: Difficulty;
  laps: number;
  quality: Quality;
  items: ItemMode;
  language: Language;
}

export interface ScreenHandlers {
  onStart(settings: RaceSettings): void;
  onResume(): void;
  onRestart(): void;
  onMenu(): void;
  onToggleMute(): boolean;
  onQuality(quality: Quality): void;
  onTrack(trackId: string): void;
  onItemMode(mode: ItemMode): void;
  onLanguage(language: Language): void;
  onInteract(): void;
}

const SETTINGS_KEY = 'duckrace.settings';
const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];
const LAP_OPTIONS = [1, 3, 5];
const QUALITIES: readonly Quality[] = ['high', 'low'];

/** The language of the browser, for a first visit without stored settings. */
function browserLanguage(): Language {
  const preferred = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
  return detectLanguage(preferred.filter(Boolean));
}

/** The stored settings, or the defaults for a first visit. */
export function loadSettings(): RaceSettings {
  const fallback: RaceSettings = {
    track: TRACKS[0]!.id,
    character: 'quietschi',
    difficulty: 'normal',
    laps: 3,
    quality: 'high',
    items: 'normal',
    language: browserLanguage(),
  };
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<RaceSettings>;
    return {
      track: TRACKS.some((t) => t.id === parsed.track) ? parsed.track! : fallback.track,
      character: CHARACTERS.some((c) => c.id === parsed.character) ? parsed.character! : fallback.character,
      difficulty: DIFFICULTIES.includes(parsed.difficulty!) ? parsed.difficulty! : fallback.difficulty,
      laps: LAP_OPTIONS.includes(parsed.laps ?? 0) ? parsed.laps! : fallback.laps,
      quality: parsed.quality === 'low' ? 'low' : 'high',
      items: parsed.items === 'ultra' ? 'ultra' : 'normal',
      language: isLanguage(parsed.language) ? parsed.language : fallback.language,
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
  /** Settings that came from the URL: they apply to this visit but are not stored. */
  private overrides: Partial<RaceSettings> = {};

  constructor(parent: HTMLElement, handlers: ScreenHandlers) {
    this.handlers = handlers;
    this.settings = loadSettings();
    setLanguage(this.settings.language);

    this.menu = document.createElement('section');
    this.menu.className = 'screen menu';
    this.menu.dataset.testid = 'menu';
    parent.appendChild(this.menu);

    this.pause = document.createElement('section');
    this.pause.className = 'screen overlay hidden';
    this.pause.dataset.testid = 'pause';
    parent.appendChild(this.pause);

    this.results = document.createElement('section');
    this.results.className = 'screen overlay hidden';
    this.results.dataset.testid = 'results';
    parent.appendChild(this.results);

    this.help = document.createElement('section');
    this.help.className = 'screen overlay hidden';
    this.help.dataset.testid = 'help';
    parent.appendChild(this.help);

    this.mute = document.createElement('button');
    this.mute.className = 'mute-button';
    this.mute.addEventListener('click', (event) => {
      // After a mouse click Space has to drift again. Keyboard clicks (detail 0) keep the focus.
      if (event.detail > 0) {
        this.mute.blur();
      }
      this.handlers.onInteract();
      this.setMuted(this.handlers.onToggleMute());
    });
    parent.appendChild(this.mute);

    this.loading = document.createElement('div');
    this.loading.className = 'loading hidden';
    parent.appendChild(this.loading);

    this.localize();
  }

  /** Builds every screen in the current language. Called again when the language changes. */
  private localize(): void {
    this.menu.innerHTML = `
      <div class="menu-panel">
        <h1 class="logo"><span class="logo-duck">Duck</span><span class="logo-race">Race</span></h1>
        <p class="subtitle">${t('menu.subtitle')}</p>
        <h2>${t('menu.track')}</h2>
        <div class="tracks" role="radiogroup" aria-label="${t('menu.track')}"></div>
        <h2>${t('menu.duck')}</h2>
        <div class="characters" role="radiogroup" aria-label="${t('menu.duckGroup')}"></div>
        <div class="options">
          <div class="option"><span class="option-label">${t('menu.opponents')}</span><div class="segmented difficulty"></div></div>
          <div class="option"><span class="option-label">${t('menu.laps')}</span><div class="segmented laps"></div></div>
          <div class="option"><span class="option-label">${t('menu.items')}</span><div class="segmented items" data-testid="item-mode"></div></div>
          <div class="option"><span class="option-label">${t('menu.graphics')}</span><div class="segmented quality"></div></div>
          <div class="option"><span class="option-label">${t('menu.language')}</span><div class="segmented language" data-testid="language"></div></div>
        </div>
        <button class="btn primary start" data-testid="start">${t('menu.start')}</button>
        <button class="btn link show-help">${t('menu.controls')}</button>
      </div>`;

    this.pause.innerHTML = `
      <div class="card">
        <h2>${t('pause.title')}</h2>
        <button class="btn primary resume">${t('pause.resume')}</button>
        <button class="btn restart">${t('pause.restart')}</button>
        <button class="btn to-menu">${t('pause.mainMenu')}</button>
      </div>`;

    const items = ITEM_TYPES.map(
      (item) => `<tr><td class="item-icon">${ITEM_ICONS[item]}</td><td><strong>${itemName(item)}</strong><br><span>${itemDescription(item)}</span></td></tr>`,
    ).join('');
    this.help.innerHTML = `
      <div class="card help">
        <h2>${t('menu.controls')}</h2>
        <table>
          <tr><td><kbd>↑</kbd> <kbd>W</kbd></td><td>${t('help.throttle')}</td></tr>
          <tr><td><kbd>↓</kbd> <kbd>S</kbd></td><td>${t('help.brake')}</td></tr>
          <tr><td><kbd>←</kbd> <kbd>→</kbd> <kbd>A</kbd> <kbd>D</kbd></td><td>${t('help.steer')}</td></tr>
          <tr><td><kbd>${t('help.spaceKey')}</kbd></td><td>${t('help.drift')}</td></tr>
          <tr><td><kbd>E</kbd> <kbd>Shift</kbd></td><td>${t('help.useItem')}</td></tr>
          <tr><td><kbd>Esc</kbd> <kbd>P</kbd></td><td>${t('help.pause')}</td></tr>
          <tr><td><kbd>M</kbd></td><td>${t('help.sound')}</td></tr>
        </table>
        <p class="hint">${t('help.gamepad')}</p>
        <p class="hint">${t('help.rocketStart')}</p>
        <h3>${t('help.items')}</h3>
        <p class="hint">${t('help.itemSlots')}</p>
        <table class="help-items">${items}</table>
        <p class="hint">${t('help.ultra')}</p>
        <button class="btn primary close-help">${t('help.close')}</button>
      </div>`;

    this.mute.setAttribute('aria-label', t('menu.sound'));
    this.loading.innerHTML = `<div class="spinner"></div><span>${t('app.loading')}</span>`;

    this.buildMenu();
    this.wire();
  }

  private buildMenu(): void {
    const tracks = this.menu.querySelector<HTMLElement>('.tracks')!;
    tracks.innerHTML = TRACKS.map(
      (track) =>
        `<button class="track" role="radio" data-id="${track.id}">${trackPreviewSvg(track)}<span class="track-text"><span class="track-name">${trackName(track.id)}</span><span class="track-best"></span></span></button>`,
    ).join('');
    const characters = this.menu.querySelector<HTMLElement>('.characters')!;
    characters.innerHTML = CHARACTERS.map(
      (c) => `
      <button class="character" role="radio" data-id="${c.id}" style="--kart:${cssColor(c.colors.kart)}">
        ${duckAvatarSvg(c)}
        <span class="character-name">${characterName(c.id)}</span>
        <span class="character-tag">${characterTagline(c.id)}</span>
      </button>`,
    ).join('');

    const segmented = <T extends string | number>(selector: string, options: { id: T; label: string }[], set: (v: T) => void): void => {
      const box = this.menu.querySelector<HTMLElement>(selector)!;
      box.innerHTML = options.map((o) => `<button data-value="${o.id}">${o.label}</button>`).join('');
      box.querySelectorAll<HTMLButtonElement>('button').forEach((button, i) => {
        button.addEventListener('click', () => {
          this.handlers.onInteract();
          set(options[i]!.id);
          this.refreshMenu();
        });
      });
    };
    const labelled = <T extends string>(ids: readonly T[], prefix: string): { id: T; label: string }[] =>
      ids.map((id) => ({ id, label: t(`${prefix}.${id}` as TextKey) }));
    segmented('.difficulty', labelled(DIFFICULTIES, 'difficulty'), (v) => this.choose('difficulty', v));
    segmented('.laps', LAP_OPTIONS.map((l) => ({ id: l, label: String(l) })), (v) => this.choose('laps', v));
    segmented('.items', labelled(ITEM_MODES, 'itemMode'), (v) => {
      const changed = v !== this.settings.items;
      // Choosing also stores a value that so far only came from the URL.
      this.choose('items', v);
      if (changed) {
        this.handlers.onItemMode(v);
      }
    });
    segmented('.quality', labelled(QUALITIES, 'quality'), (v) => {
      this.choose('quality', v);
      this.handlers.onQuality(v);
    });
    segmented('.language', labelled(LANGUAGES, 'language'), (v) => {
      const changed = v !== this.settings.language;
      this.choose('language', v);
      if (changed) {
        setLanguage(v);
        this.handlers.onLanguage(v);
        this.localize();
        this.menu.querySelector<HTMLButtonElement>(`.language button[data-value="${v}"]`)?.focus();
      }
    });
    this.refreshMenu(false);
  }

  /** A choice in the menu replaces a URL override of the same setting, from then on it is stored. */
  private choose<K extends keyof RaceSettings>(key: K, value: RaceSettings[K]): void {
    this.settings[key] = value;
    delete this.overrides[key];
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
      const best = recordFor(recordKey(button.dataset.id!, this.settings.items), storage).race;
      button.querySelector('.track-best')!.textContent = best !== null ? t('menu.bestTime', { time: formatTime(best) }) : '';
    });
    const mark = (selector: string, value: string): void => {
      this.menu.querySelectorAll<HTMLButtonElement>(`${selector} button`).forEach((b) => b.classList.toggle('active', b.dataset.value === value));
    };
    mark('.difficulty', this.settings.difficulty);
    mark('.laps', String(this.settings.laps));
    mark('.items', this.settings.items);
    mark('.quality', this.settings.quality);
    mark('.language', this.settings.language);
    if (save) {
      // URL overrides are for this visit only, the stored choice stays as it was.
      saveSettings({ ...loadSettings(), ...this.stored() });
    }
  }

  /** The settings without the URL overrides, as they go into storage. */
  private stored(): Partial<RaceSettings> {
    const stored: Partial<RaceSettings> = { ...this.settings };
    for (const key of Object.keys(this.overrides) as (keyof RaceSettings)[]) {
      delete stored[key];
    }
    return stored;
  }

  private wire(): void {
    this.menu.querySelectorAll<HTMLButtonElement>('.track').forEach((button) => {
      button.addEventListener('click', () => {
        this.handlers.onInteract();
        const id = button.dataset.id!;
        if (id !== this.settings.track) {
          this.choose('track', id);
          this.refreshMenu();
          this.handlers.onTrack(id);
        }
      });
    });
    this.menu.querySelectorAll<HTMLButtonElement>('.character').forEach((button) => {
      button.addEventListener('click', () => {
        this.handlers.onInteract();
        this.choose('character', button.dataset.id as CharacterId);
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
  }

  setMuted(muted: boolean): void {
    this.mute.textContent = muted ? '🔇' : '🔊';
    this.mute.classList.toggle('muted', muted);
  }

  /** Overrides from the URL, shown in the menu right away but not stored. */
  applySettings(overrides: Partial<RaceSettings>): void {
    this.overrides = { ...this.overrides, ...overrides };
    const languageChanged = overrides.language !== undefined && overrides.language !== this.settings.language;
    this.settings = { ...this.settings, ...overrides };
    if (languageChanged) {
      setLanguage(this.settings.language);
      this.handlers.onLanguage(this.settings.language);
      this.localize();
    } else {
      this.refreshMenu(false);
    }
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
          <button class="btn primary again" data-testid="again">${t('results.again')}</button>
          <button class="btn to-menu">${t('results.mainMenu')}</button>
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
        const time = kart.finished ? (kart.finishTime !== null ? formatTime(kart.finishTime) : t('results.unranked')) : t('results.stillRacing');
        return `<tr class="${kart.id === playerId ? 'me' : ''}">
          <td class="place ${placeClass(place)}">${ordinal(place)}</td>
          <td class="avatar">${duckAvatarSvg(character)}</td>
          <td class="name">${characterName(character.id)}</td>
          <td class="time">${time}</td>
          <td class="gap">${kart.finishTime !== null && kart.finished ? formatGap(kart.finishTime, winner) : ''}</td>
        </tr>`;
      })
      .join('');
    const headline = player
      ? player.place === 1
        ? t('results.win')
        : t('results.place', { n: player.place, count: race.karts.length })
      : t('results.title');
    const title = card.querySelector('h2')!;
    title.textContent = headline;
    title.className = player?.place === 1 ? 'champion' : '';
    card.querySelector('.results-table')!.innerHTML = rows;
    const record = this.record;
    const parts = [
      bestLap !== null ? t('results.bestLap', { time: formatTime(bestLap) }) : '',
      record && record.record.race !== null ? t('results.recordRace', { time: formatTime(record.record.race) }) : '',
      record && record.record.lap !== null ? t('results.recordLap', { time: formatTime(record.record.lap) }) : '',
      final ? '' : t('results.waiting'),
    ];
    card.querySelector('.hint')!.textContent = parts.filter(Boolean).join(' · ');
    const badge = card.querySelector<HTMLElement>('.record-badge')!;
    const news = [record?.newRace ? t('results.newRace') : '', record?.newLap ? t('results.newLap') : ''].filter(Boolean);
    badge.textContent = news.join(' ');
    badge.classList.toggle('hidden', news.length === 0);
  }

  get resultsVisible(): boolean {
    return !this.results.classList.contains('hidden');
  }
}
