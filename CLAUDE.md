# Project rules for Claude

## What this is

DuckRace is a kart racing game for the browser in which ducks race each other, hosted at
[SeppPenner/DuckRace](https://github.com/SeppPenner/DuckRace) with the default branch `main`. It is a
Vite project with TypeScript and Three.js. There are no asset files: models, textures and sounds are
all generated in code. The user interface is German.

Layout:

- `src/core/`: the whole game logic, free of DOM and Three.js. `track.ts` (Catmull-Rom spline,
  projection, surfaces), `kart.ts` (arcade physics, drift, boosts, hits), `items.ts` (item types and
  odds), `ai.ts` (computer drivers), `race.ts` (countdown, laps, items in action, places, finish),
  `trackData.ts` (the track definitions), `constants.ts` (all tuning values), `events.ts` (what the
  simulation reports to the view), `rng.ts` (seeded random numbers).
- `src/render/`: Three.js. `GameRenderer.ts` owns renderer, scene and post processing and builds the
  static world once per track (`environment.ts`, `trackView.ts`, `decor.ts`) and keeps it for the
  next visit. `themes.ts` holds the look of each track (sky, light, fog, water, extras like lanterns). `entities.ts` keeps
  karts, projectiles, hazards and eggs in sync with the race, `effects.ts` turns events into
  particles (`particles.ts`), `camera.ts` is the chase and menu camera, `postfx.ts` bloom and speed blur.
- `src/ui/`: HUD, menus and results as plain DOM, `format.ts` holds the pure formatting helpers.
- `src/audio/`: Web Audio synthesis of every sound (`audio.ts`) and the race music sequencer (`music.ts`).
- `src/game/`: `Game.ts` runs the frame loop and glues everything together, `inputMapping.ts` maps
  keyboard, gamepad and touch to a `DriverInput`.
- `tests/unit/`: Vitest. `tests/e2e/`: Playwright.

## Build

```powershell
npm install
npm run dev
npm run build
```

```powershell
npm run typecheck
npm run lint
npm test
npm run test:coverage
```

- Node 22.12 or newer. TypeScript stays on 6.0 because `typescript-eslint` does not support 7 yet.
- The simulation runs in fixed steps of `PHYSICS_DT` (1/60 s), the renderer interpolates between the
  last two steps. Never let frame time leak into `src/core`.
- A race is deterministic for a seed and an input sequence. All randomness in `src/core` goes through
  `Rng`, never `Math.random`. The renderer may use `Math.random` for pure decoration.
- Coverage thresholds in `vite.config.ts` apply to `src/core`, `src/ui/format.ts` and
  `src/game/inputMapping.ts`. New game rules get unit tests that simulate them headless.
- A new track needs an entry in `TRACKS` and a theme in `themes.ts`. The track tests run for every
  track: no corner tighter than the barrier allows, distant parts of the loop never share a barrier,
  eggs and pads on dry road, and a full AI race that finishes.
- `window.__duckrace` exposes `state()`, `setTimeScale`, `setAutopilot` and `giveItem` for tests and
  debugging. URL parameters (`autostart`, `autopilot`, `speed`, `seed`, `track`, `laps`, `character`,
  `difficulty`, `quality`) are listed in the README.
- To look at the game, take screenshots with Playwright against `npm run dev` and look at them,
  a passing test does not show that the graphics are right.
- Never claim a test run happened without running it.

## Code conventions

- Coordinates: the simulation works on the ground plane with `Vec2`, `x` is world x and `y` is world
  z. A growing heading turns to the right as seen by the driver, `perp` and track normals point to
  the right, positive steering steers right. Models face +x, their yaw is `-heading`.
- Tuning values belong in `src/core/constants.ts`, not as literals in the logic.
- The simulation reports to the view only through `RaceEvent`s, the view never changes race state.
- `strict` TypeScript and ESLint with `curly` and `eqeqeq`. Fix warnings, do not silence them.
- Visible strings in the game are German with real umlauts.

## Git

- **Never amend a commit.** No `git commit --amend`, not for a typo in the message, not to add a
  forgotten file, not even when the commit is still local. Write a follow-up commit instead.
- **Never `git add -A` or `git add .` in this repository.** Working notes live untracked in
  `tim_local/`, which is ignored through the local `.git/info/exclude` only. Stage the files you
  changed by name.

## Writing style

- Commit messages are written **in English only**: short, precise subject line, explanatory body
  when needed.
- Code comments and comments in project files are **always English**, regardless of the language
  used in the conversation.
- **No em dashes or en dashes** (`—`, `–`), neither in prose, commit messages, code comments nor
  documentation. Use a regular hyphen, comma, colon, parentheses or a separate sentence.
- German texts (documentation, chat replies, the game's user interface) always use real umlauts and
  ß, never ASCII transliterations such as `ae`, `oe`, `ue` or `ss`. Identifiers, file names and
  configuration keys stay unchanged where umlauts are technically undesirable.
