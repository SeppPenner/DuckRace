DuckRace
====================================

DuckRace is a kart racing game for the browser in which ducks race each other. Drift through the corners for mini turbos,
crack item eggs, throw water balloons and send a pike after the duck in front of you. Built with
[Three.js](https://threejs.org/) and TypeScript. Every model, texture and sound is generated in code, there are no asset files.

[![GitHub issues](https://img.shields.io/github/issues/SeppPenner/DuckRace.svg)](https://github.com/SeppPenner/DuckRace/issues)
[![GitHub forks](https://img.shields.io/github/forks/SeppPenner/DuckRace.svg)](https://github.com/SeppPenner/DuckRace/network)
[![GitHub stars](https://img.shields.io/github/stars/SeppPenner/DuckRace.svg)](https://github.com/SeppPenner/DuckRace/stargazers)

![Rocket start under the DuckRace gate in the Ententeich-Park](docs/images/rocket-start.jpg)

## Features
* Six ducks in their own karts: Quietschi, Erpel Edgar, Frieda, Mandarina, Bruno and Kiki
* Two tracks: Ententeich-Park, a sunny park circuit with a wooden bridge across the pond, and Mühlenbach im Abendrot, a sunset
  course with glowing lanterns, fireflies and a windmill. Both have boost pads and a grandstand full of cheering ducks
* Drifting with three mini turbo stages, boost pads and a rocket start for well timed throttle
* Seven items from the item eggs: bread crumb turbo, water balloon, pike, duckweed, feather shield, mega quack and tailwind
* Five AI opponents in three difficulties, with items handed out by race position
* Bloom, speed blur, particles for sparks, flames, splashes and feathers, skid marks and animated water
* Synthesised sound: engine, quacks, item sounds and race music that speeds up in the final lap
* Best race and lap times per track, kept in the browser
* Keyboard, gamepad and touch controls, a layout for phones in landscape and a fast graphics mode for weaker machines
* The user interface is in German

## Screenshots
| Pick a track and a duck | Drifting for a mini turbo |
| --- | --- |
| ![Main menu with the track and duck selection](docs/images/menu.jpg) | ![Blue mini turbo sparks while drifting under the feather shield](docs/images/drift.jpg) |

| Mühlenbach im Abendrot | Boosting into the sunset |
| --- | --- |
| ![Countdown on the grid of the sunset track](docs/images/sunset-start.jpg) | ![Boost flames at 177 km/h on the sunset track](docs/images/sunset-boost.jpg) |

| Tailwind across the bridge | Results |
| --- | --- |
| ![Tailwind trail on the wooden bridge over the pond](docs/images/bridge.jpg) | ![Results after a won race](docs/images/results.jpg) |

## Controls
| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Accelerate | `↑` or `W` | RT or A |
| Brake and reverse | `↓` or `S` | LT or X |
| Steer | `←` `→` or `A` `D` | Left stick or d-pad |
| Drift (hold and steer, release for the mini turbo) | `Space` | RB or LB |
| Use item | `E` or `Shift` | B or Y |
| Pause | `Esc` or `P` | |
| Sound on and off | `M` | |

## Basic usage
DuckRace needs [Node.js](https://nodejs.org/) 22.12 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5173. `npm run build` writes a static build to `dist`, which any web server can host.

## Tests
```bash
npm test                 # unit tests of the simulation
npm run test:coverage    # the same with a coverage report and thresholds
npm run typecheck
npm run lint
npx playwright install chromium   # once, for the browser tests
npm run test:e2e         # Playwright drives the real game in Chromium
npm run check            # all of the above in one go
```

The whole race logic (track, kart physics, drifting, items, AI, laps and the finish) lives in `src/core` and does not
depend on the browser, so the unit tests can simulate complete races. The browser tests start the built game, pick a duck,
drive, pause, fire items and let the autopilot finish a race up to the results screen. GitHub Actions runs everything on
every push.

## URL parameters
For testing and for sharing a setup:

| Parameter | Meaning |
| --- | --- |
| `autostart=1` | Skip the menu and start a race |
| `track=mill-sunset` | The track: `pond-park` or `mill-sunset` |
| `character=kiki` | The duck: `quietschi`, `edgar`, `frieda`, `mandarina`, `bruno`, `kiki` |
| `difficulty=hard` | `easy`, `normal` or `hard` |
| `laps=1` | Laps per race, 1 to 9 |
| `quality=low` | `high` or `low` |
| `autopilot=1` | The AI drives your duck |
| `speed=4` | Simulation speed factor |
| `seed=7` | Fixed seed for the race |
