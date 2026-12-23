import './styles.css';
import type { Difficulty } from './core/ai';
import { CHARACTERS, type CharacterId } from './core/characters';
import { TRACKS } from './core/trackData';
import { Game, type GameOptions } from './game/Game';
import { isLanguage, setLanguage, t } from './i18n/i18n';
import { type RaceSettings, loadSettings } from './ui/screens';

/** Three.js needs WebGL 2. */
function webglAvailable(): boolean {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}

function showFatal(root: HTMLElement, message: string): void {
  root.innerHTML = `<div class="fatal"><h1>DuckRace</h1><p>${message}</p></div>`;
}

/** URL parameters for testing and sharing, for example ?autostart=1&character=kiki&laps=1. */
function readOptions(params: URLSearchParams): GameOptions {
  const settings: Partial<RaceSettings> = {};
  const track = params.get('track');
  if (track && TRACKS.some((t) => t.id === track)) {
    settings.track = track;
  }
  const character = params.get('character');
  if (character && CHARACTERS.some((c) => c.id === character)) {
    settings.character = character as CharacterId;
  }
  const difficulty = params.get('difficulty');
  if (difficulty === 'easy' || difficulty === 'normal' || difficulty === 'hard') {
    settings.difficulty = difficulty as Difficulty;
  }
  const laps = Number(params.get('laps'));
  if (Number.isInteger(laps) && laps >= 1 && laps <= 9) {
    settings.laps = laps;
  }
  const quality = params.get('quality');
  if (quality === 'high' || quality === 'low') {
    settings.quality = quality;
  }
  const items = params.get('items');
  if (items === 'normal' || items === 'ultra') {
    settings.items = items;
  }
  const lang = params.get('lang');
  if (isLanguage(lang)) {
    settings.language = lang;
  }
  const speed = Number(params.get('speed'));
  const seed = Number(params.get('seed'));
  return {
    autostart: params.get('autostart') === '1',
    autopilot: params.get('autopilot') === '1',
    timeScale: Number.isFinite(speed) && speed > 0 ? Math.min(speed, 20) : 1,
    seed: Number.isInteger(seed) && seed > 0 ? seed : undefined,
    settings,
  };
}

const root = document.getElementById('app')!;
const options = readOptions(new URLSearchParams(window.location.search));
// The loading screen and the error messages come before the game, they need the language already.
const startLanguage = options.settings?.language ?? loadSettings().language;
setLanguage(startLanguage);
document.documentElement.lang = startLanguage;
if (!webglAvailable()) {
  showFatal(root, t('app.noWebgl'));
} else {
  const loading = document.createElement('div');
  loading.className = 'loading';
  loading.innerHTML = `<div class="spinner"></div><span>${t('app.loading')}</span>`;
  root.appendChild(loading);
  // Give the browser a frame to paint the loading screen, building the world takes a moment.
  requestAnimationFrame(() =>
    setTimeout(() => {
      try {
        const game = new Game(root, options);
        loading.remove();
        game.start();
      } catch (error) {
        console.error(error);
        showFatal(root, t('app.crashed'));
      }
    }, 30),
  );
}
