import './styles.css';
import type { Difficulty } from './core/ai';
import { CHARACTERS, type CharacterId } from './core/characters';
import { Game } from './game/Game';
import type { RaceSettings } from './ui/screens';

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** URL parameters for testing and sharing, for example ?autostart=1&character=kiki&laps=1. */
function readOptions(params: URLSearchParams): ConstructorParameters<typeof Game>[1] {
  const settings: Partial<RaceSettings> = {};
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
if (!webglAvailable()) {
  root.innerHTML = '<div class="fatal"><h1>DuckRace</h1><p>Dein Browser kann leider kein WebGL. Ohne WebGL können die Enten nicht losfahren.</p></div>';
} else {
  const loading = document.createElement('div');
  loading.className = 'loading';
  loading.innerHTML = '<div class="spinner"></div><span>Der Teich wird befüllt …</span>';
  root.appendChild(loading);
  // Give the browser a frame to paint the loading screen, building the world takes a moment.
  requestAnimationFrame(() =>
    setTimeout(() => {
      const game = new Game(root, readOptions(new URLSearchParams(window.location.search)));
      loading.remove();
      game.start();
    }, 30),
  );
}
