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
* Seven items from the item eggs: bread crumb turbo, water balloon, pike, duckweed, feather shield, mega quack and tailwind.
  Every duck carries two of them
* An ultra item mode in which items rain down, see below
* Five AI opponents in three difficulties, with items handed out by race position
* Bloom, speed blur, particles for sparks, flames, splashes and feathers, skid marks and animated water
* Synthesised sound: engine, quacks, item sounds and race music that speeds up in the final lap
* Best race and lap times per track and item mode, kept in the browser
* Keyboard, gamepad and touch controls, a layout for phones in landscape and a fast graphics mode for weaker machines
* German and English, see [Languages](#languages)

## Items
A duck carries two items: the one it uses next, in the big slot, and one in reserve, in the small slot next to it. The
item button fires them one after the other. With both slots taken, or rolling in the roulette, a further egg breaks but
gives nothing, and it is gone for the others as well until it grows back.

In the **ultra** item mode (menu: Items, Ultra) it gets wild:

* Every duck holds up to three items and fires them one after the other
* Every egg fills two slots, the roulette spins much faster and the eggs are back almost at once
* There are twice as many rows of eggs, and every 2.5 seconds every duck gets an item for free
* The AI fires right away and the odds lean towards water balloons, pikes and mega quacks
* Spin outs are shorter, and after one a duck blinks and cannot be hit for a moment, so nobody gets hit in a chain
* Best times are kept apart from the normal mode

![Ultra mode on the sunset track: a water balloon flies past while the player's duck spins out](docs/images/ultra.jpg)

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
DuckRace needs [Node.js](https://nodejs.org/) 26 or newer (`.nvmrc` names the version for nvm and the CI).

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
| `items=ultra` | The item mode: `normal` or `ultra` |
| `lang=en` | The language: `de` or `en` |

## Languages
DuckRace speaks German and English. On the first visit it follows the language of the browser (German for German, English
for everything else), the menu switches it and remembers the choice.

Every text the game shows lives in one table in [`src/i18n/strings.ts`](src/i18n/strings.ts): a key, the German and the
English text. `{name}` marks a value that is filled in while the game runs. To change a text or to add one, edit the table
and run `npm run i18n:readme`, which writes the list below. A unit test fails as long as the list is out of date, another
one fails when German text shows up in the code outside the table.

<!-- texts:start -->
| Key | Deutsch | English |
| --- | --- | --- |
| `app.description` | DuckRace: das große Entenrennen im Browser. Enten, Karts, Items und Drifts. | DuckRace: the great duck race in your browser. Ducks, karts, items and drifts. |
| `app.loading` | Der Teich wird befüllt … | Filling the pond … |
| `app.noWebgl` | Dein Browser kann leider kein WebGL 2. Ohne WebGL 2 können die Enten nicht losfahren. | Sorry, your browser does not support WebGL 2. Without WebGL 2 the ducks cannot start. |
| `app.crashed` | Beim Start ist etwas schiefgegangen. Lade die Seite neu oder probiere einen anderen Browser. | Something went wrong while starting. Reload the page or try another browser. |
| `menu.subtitle` | Das große Entenrennen | The great duck race |
| `menu.track` | Strecke | Track |
| `menu.duck` | Wähle deine Ente | Pick your duck |
| `menu.duckGroup` | Ente | Duck |
| `menu.opponents` | Gegner | Opponents |
| `menu.laps` | Runden | Laps |
| `menu.items` | Items | Items |
| `menu.graphics` | Grafik | Graphics |
| `menu.language` | Sprache | Language |
| `menu.start` | Los geht's! | Let's go! |
| `menu.controls` | Steuerung | Controls |
| `menu.bestTime` | Bestzeit {time} | Best {time} |
| `menu.sound` | Ton an oder aus | Sound on or off |
| `difficulty.easy` | Leicht | Easy |
| `difficulty.normal` | Normal | Normal |
| `difficulty.hard` | Schwer | Hard |
| `itemMode.normal` | Normal | Normal |
| `itemMode.ultra` | Ultra | Ultra |
| `quality.high` | Hoch | High |
| `quality.low` | Schnell | Fast |
| `language.de` | Deutsch | Deutsch |
| `language.en` | English | English |
| `help.throttle` | Gas | Accelerate |
| `help.brake` | Bremsen und rückwärts | Brake and reverse |
| `help.steer` | Lenken | Steer |
| `help.spaceKey` | Leertaste | Space |
| `help.drift` | Driften: halten und lenken, loslassen für den Mini-Turbo | Drift: hold and steer, release for the mini turbo |
| `help.useItem` | Item benutzen | Use item |
| `help.pause` | Pause | Pause |
| `help.sound` | Ton an und aus | Sound on and off |
| `help.gamepad` | Gamepad: RT Gas, LT Bremse, Stick lenkt, RB driftet, B benutzt das Item. | Gamepad: RT accelerates, LT brakes, the stick steers, RB drifts, B uses the item. |
| `help.rocketStart` | Tipp: Gib Gas, kurz bevor das „LOS!“ kommt, dann gibt es einen Raketenstart. | Tip: hit the throttle just before the "GO!" for a rocket start. |
| `help.items` | Items | Items |
| `help.itemSlots` | Du trägst zwei Items: eins zum Einsetzen und eins in Reserve. E setzt sie nacheinander ein. | You carry two items: one to use and one in reserve. E uses them one after the other. |
| `help.ultra` | Ultra-Modus: Items ohne Ende. Drei passen auf Vorrat, jedes Ei bringt zwei und alle paar Sekunden gibt es eins geschenkt. | Ultra mode: items without end. You hold up to three, every egg brings two and every few seconds one comes for free. |
| `help.close` | Alles klar | Got it |
| `pause.title` | Pause | Paused |
| `pause.resume` | Weiter | Resume |
| `pause.restart` | Neustart | Restart |
| `pause.mainMenu` | Hauptmenü | Main menu |
| `results.win` | Sieg! Du bist die schnellste Ente! | Victory! You are the fastest duck! |
| `results.place` | Platz {n} von {count} | Place {n} of {count} |
| `results.title` | Ergebnis | Results |
| `results.unranked` | außer Wertung | not ranked |
| `results.stillRacing` | fährt noch … | still racing … |
| `results.bestLap` | Deine beste Runde: {time} | Your best lap: {time} |
| `results.recordRace` | Bestzeit: {time} | Best time: {time} |
| `results.recordLap` | Rundenrekord: {time} | Lap record: {time} |
| `results.waiting` | Die letzten Enten sind noch unterwegs | The last ducks are still on their way |
| `results.newRace` | Neue Bestzeit! | New best time! |
| `results.newLap` | Neuer Rundenrekord! | New lap record! |
| `results.again` | Nochmal | Race again |
| `results.mainMenu` | Hauptmenü | Main menu |
| `hud.lap` | RUNDE {lap}/{laps} | LAP {lap}/{laps} |
| `hud.finished` | ZIEL | FINISH |
| `hud.lastLap` | Letzte Runde {time} | Last lap {time} |
| `hud.speedUnit` | km/h | km/h |
| `hud.go` | LOS! | GO! |
| `hud.lapBanner` | Runde {lap} | Lap {lap} |
| `hud.finalLap` | Letzte Runde! | Final lap! |
| `hud.finishBanner` | ZIEL! {n}. Platz | FINISH! Place {n} |
| `hud.hit` | Quaaak! | Quaaack! |
| `hud.blocked` | Abgewehrt! | Blocked! |
| `hud.rocketStart` | Raketenstart! | Rocket start! |
| `hud.wrongWay` | Falsche Richtung! | Wrong way! |
| `hud.ultra` | ULTRA | ULTRA |
| `hud.ultraStart` | Item-Chaos! | Item chaos! |
| `touch.item` | Item | Item |
| `touch.drift` | Drift | Drift |
| `touch.brake` | Bremse | Brake |
| `gate.front` | DUCKRACE | DUCKRACE |
| `gate.back` | ZIEL | FINISH |
| `track.pond-park` | Ententeich-Park | Duck Pond Park |
| `track.mill-sunset` | Mühlenbach im Abendrot | Mill Creek at Sunset |
| `character.quietschi.name` | Quietschi | Quietschi |
| `character.quietschi.tagline` | Gummiente mit Rennfieber | Rubber duck with racing fever |
| `character.edgar.name` | Erpel Edgar | Edgar the Drake |
| `character.edgar.tagline` | Stockerpel, Kurvenprofi | Mallard drake, cornering pro |
| `character.frieda.name` | Frieda | Frieda |
| `character.frieda.tagline` | Hausente mit Bleifuß | Farm duck with a lead foot |
| `character.mandarina.name` | Mandarina | Mandarina |
| `character.mandarina.tagline` | Mandarinente, schillernd schnell | Mandarin duck, dazzlingly fast |
| `character.bruno.name` | Bruno | Bruno |
| `character.bruno.tagline` | Gefleckt, gelassen, gefährlich | Spotted, calm, dangerous |
| `character.kiki.name` | Kiki | Kiki |
| `character.kiki.tagline` | Pinke Quietscheente, null Bremsen | Pink squeaky duck, zero brakes |
| `item.boost.name` | Brotkrumen-Turbo | Breadcrumb Turbo |
| `item.boost.description` | Kurzer, kräftiger Schub nach vorn. | A short, strong push forward. |
| `item.balloon.name` | Wasserbombe | Water Balloon |
| `item.balloon.description` | Fliegt geradeaus und prallt zweimal von der Bande ab. | Flies straight ahead and bounces off the barrier twice. |
| `item.pike.name` | Hecht | Pike |
| `item.pike.description` | Jagt die Ente direkt vor dir. | Hunts the duck right in front of you. |
| `item.duckweed.name` | Entengrütze | Duckweed |
| `item.duckweed.description` | Bleibt hinter dir liegen und bringt Verfolger ins Schleudern. | Stays behind you and sends chasers into a spin. |
| `item.shield.name` | Federschild | Feather Shield |
| `item.shield.description` | Hält einen Treffer ab. | Blocks one hit. |
| `item.quack.name` | Mega-Quak | Mega Quack |
| `item.quack.description` | Eine Schallwelle wirft alle Enten in der Nähe aus der Bahn. | A sound wave knocks every duck nearby off course. |
| `item.tailwind.name` | Rückenwind | Tailwind |
| `item.tailwind.description` | Starker Schub, unverwundbar, rammt andere aus dem Weg. | Strong push, invulnerable, rams others out of the way. |
<!-- texts:end -->
