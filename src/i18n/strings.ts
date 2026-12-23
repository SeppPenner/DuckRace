/**
 * Every text the game shows, in German and English. The key says where the text appears, `{name}`
 * marks a value that is filled in while the game runs.
 *
 * The README lists this table. After a change run `npm run i18n:readme`, a unit test fails while
 * the README is out of date. This file must stay free of imports so that Node can run the script
 * on it directly.
 */
export const STRINGS = {
  // Page and start up
  'app.description': {
    de: 'DuckRace: das große Entenrennen im Browser. Enten, Karts, Items und Drifts.',
    en: 'DuckRace: the great duck race in your browser. Ducks, karts, items and drifts.',
  },
  'app.loading': { de: 'Der Teich wird befüllt …', en: 'Filling the pond …' },
  'app.noWebgl': {
    de: 'Dein Browser kann leider kein WebGL 2. Ohne WebGL 2 können die Enten nicht losfahren.',
    en: 'Sorry, your browser does not support WebGL 2. Without WebGL 2 the ducks cannot start.',
  },
  'app.crashed': {
    de: 'Beim Start ist etwas schiefgegangen. Lade die Seite neu oder probiere einen anderen Browser.',
    en: 'Something went wrong while starting. Reload the page or try another browser.',
  },

  // Main menu
  'menu.subtitle': { de: 'Das große Entenrennen', en: 'The great duck race' },
  'menu.track': { de: 'Strecke', en: 'Track' },
  'menu.duck': { de: 'Wähle deine Ente', en: 'Pick your duck' },
  'menu.duckGroup': { de: 'Ente', en: 'Duck' },
  'menu.opponents': { de: 'Gegner', en: 'Opponents' },
  'menu.laps': { de: 'Runden', en: 'Laps' },
  'menu.items': { de: 'Items', en: 'Items' },
  'menu.graphics': { de: 'Grafik', en: 'Graphics' },
  'menu.language': { de: 'Sprache', en: 'Language' },
  'menu.start': { de: "Los geht's!", en: "Let's go!" },
  'menu.controls': { de: 'Steuerung', en: 'Controls' },
  'menu.bestTime': { de: 'Bestzeit {time}', en: 'Best {time}' },
  'menu.sound': { de: 'Ton an oder aus', en: 'Sound on or off' },
  'difficulty.easy': { de: 'Leicht', en: 'Easy' },
  'difficulty.normal': { de: 'Normal', en: 'Normal' },
  'difficulty.hard': { de: 'Schwer', en: 'Hard' },
  'itemMode.normal': { de: 'Normal', en: 'Normal' },
  'itemMode.ultra': { de: 'Ultra', en: 'Ultra' },
  'quality.high': { de: 'Hoch', en: 'High' },
  'quality.low': { de: 'Schnell', en: 'Fast' },
  'language.de': { de: 'Deutsch', en: 'Deutsch' },
  'language.en': { de: 'English', en: 'English' },

  // Help
  'help.throttle': { de: 'Gas', en: 'Accelerate' },
  'help.brake': { de: 'Bremsen und rückwärts', en: 'Brake and reverse' },
  'help.steer': { de: 'Lenken', en: 'Steer' },
  'help.spaceKey': { de: 'Leertaste', en: 'Space' },
  'help.drift': {
    de: 'Driften: halten und lenken, loslassen für den Mini-Turbo',
    en: 'Drift: hold and steer, release for the mini turbo',
  },
  'help.useItem': { de: 'Item benutzen', en: 'Use item' },
  'help.pause': { de: 'Pause', en: 'Pause' },
  'help.sound': { de: 'Ton an und aus', en: 'Sound on and off' },
  'help.gamepad': {
    de: 'Gamepad: RT Gas, LT Bremse, Stick lenkt, RB driftet, B benutzt das Item.',
    en: 'Gamepad: RT accelerates, LT brakes, the stick steers, RB drifts, B uses the item.',
  },
  'help.rocketStart': {
    de: 'Tipp: Gib Gas, kurz bevor das „LOS!“ kommt, dann gibt es einen Raketenstart.',
    en: 'Tip: hit the throttle just before the "GO!" for a rocket start.',
  },
  'help.items': { de: 'Items', en: 'Items' },
  'help.itemSlots': {
    de: 'Du trägst zwei Items: eins zum Einsetzen und eins in Reserve. E setzt sie nacheinander ein.',
    en: 'You carry two items: one to use and one in reserve. E uses them one after the other.',
  },
  'help.ultra': {
    de: 'Ultra-Modus: Items ohne Ende. Drei passen auf Vorrat, jedes Ei bringt zwei und alle paar Sekunden gibt es eins geschenkt.',
    en: 'Ultra mode: items without end. You hold up to three, every egg brings two and every few seconds one comes for free.',
  },
  'help.close': { de: 'Alles klar', en: 'Got it' },

  // Pause
  'pause.title': { de: 'Pause', en: 'Paused' },
  'pause.resume': { de: 'Weiter', en: 'Resume' },
  'pause.restart': { de: 'Neustart', en: 'Restart' },
  'pause.mainMenu': { de: 'Hauptmenü', en: 'Main menu' },

  // Results
  'results.win': { de: 'Sieg! Du bist die schnellste Ente!', en: 'Victory! You are the fastest duck!' },
  'results.place': { de: 'Platz {n} von {count}', en: 'Place {n} of {count}' },
  'results.title': { de: 'Ergebnis', en: 'Results' },
  'results.unranked': { de: 'außer Wertung', en: 'not ranked' },
  'results.stillRacing': { de: 'fährt noch …', en: 'still racing …' },
  'results.bestLap': { de: 'Deine beste Runde: {time}', en: 'Your best lap: {time}' },
  'results.recordRace': { de: 'Bestzeit: {time}', en: 'Best time: {time}' },
  'results.recordLap': { de: 'Rundenrekord: {time}', en: 'Lap record: {time}' },
  'results.waiting': { de: 'Die letzten Enten sind noch unterwegs', en: 'The last ducks are still on their way' },
  'results.newRace': { de: 'Neue Bestzeit!', en: 'New best time!' },
  'results.newLap': { de: 'Neuer Rundenrekord!', en: 'New lap record!' },
  'results.again': { de: 'Nochmal', en: 'Race again' },
  'results.mainMenu': { de: 'Hauptmenü', en: 'Main menu' },

  // HUD during the race
  'hud.lap': { de: 'RUNDE {lap}/{laps}', en: 'LAP {lap}/{laps}' },
  'hud.finished': { de: 'ZIEL', en: 'FINISH' },
  'hud.lastLap': { de: 'Letzte Runde {time}', en: 'Last lap {time}' },
  'hud.speedUnit': { de: 'km/h', en: 'km/h' },
  'hud.go': { de: 'LOS!', en: 'GO!' },
  'hud.lapBanner': { de: 'Runde {lap}', en: 'Lap {lap}' },
  'hud.finalLap': { de: 'Letzte Runde!', en: 'Final lap!' },
  'hud.finishBanner': { de: 'ZIEL! {n}. Platz', en: 'FINISH! Place {n}' },
  'hud.hit': { de: 'Quaaak!', en: 'Quaaack!' },
  'hud.blocked': { de: 'Abgewehrt!', en: 'Blocked!' },
  'hud.rocketStart': { de: 'Raketenstart!', en: 'Rocket start!' },
  'hud.wrongWay': { de: 'Falsche Richtung!', en: 'Wrong way!' },
  'hud.ultra': { de: 'ULTRA', en: 'ULTRA' },
  'hud.ultraStart': { de: 'Item-Chaos!', en: 'Item chaos!' },

  // Touch buttons
  'touch.item': { de: 'Item', en: 'Item' },
  'touch.drift': { de: 'Drift', en: 'Drift' },
  'touch.brake': { de: 'Bremse', en: 'Brake' },

  // Start gate in the 3D world
  'gate.front': { de: 'DUCKRACE', en: 'DUCKRACE' },
  'gate.back': { de: 'ZIEL', en: 'FINISH' },

  // Tracks
  'track.pond-park': { de: 'Ententeich-Park', en: 'Duck Pond Park' },
  'track.mill-sunset': { de: 'Mühlenbach im Abendrot', en: 'Mill Creek at Sunset' },

  // Ducks
  'character.quietschi.name': { de: 'Quietschi', en: 'Quietschi' },
  'character.quietschi.tagline': { de: 'Gummiente mit Rennfieber', en: 'Rubber duck with racing fever' },
  'character.edgar.name': { de: 'Erpel Edgar', en: 'Edgar the Drake' },
  'character.edgar.tagline': { de: 'Stockerpel, Kurvenprofi', en: 'Mallard drake, cornering pro' },
  'character.frieda.name': { de: 'Frieda', en: 'Frieda' },
  'character.frieda.tagline': { de: 'Hausente mit Bleifuß', en: 'Farm duck with a lead foot' },
  'character.mandarina.name': { de: 'Mandarina', en: 'Mandarina' },
  'character.mandarina.tagline': { de: 'Mandarinente, schillernd schnell', en: 'Mandarin duck, dazzlingly fast' },
  'character.bruno.name': { de: 'Bruno', en: 'Bruno' },
  'character.bruno.tagline': { de: 'Gefleckt, gelassen, gefährlich', en: 'Spotted, calm, dangerous' },
  'character.kiki.name': { de: 'Kiki', en: 'Kiki' },
  'character.kiki.tagline': { de: 'Pinke Quietscheente, null Bremsen', en: 'Pink squeaky duck, zero brakes' },

  // Items
  'item.boost.name': { de: 'Brotkrumen-Turbo', en: 'Breadcrumb Turbo' },
  'item.boost.description': { de: 'Kurzer, kräftiger Schub nach vorn.', en: 'A short, strong push forward.' },
  'item.balloon.name': { de: 'Wasserbombe', en: 'Water Balloon' },
  'item.balloon.description': {
    de: 'Fliegt geradeaus und prallt zweimal von der Bande ab.',
    en: 'Flies straight ahead and bounces off the barrier twice.',
  },
  'item.pike.name': { de: 'Hecht', en: 'Pike' },
  'item.pike.description': { de: 'Jagt die Ente direkt vor dir.', en: 'Hunts the duck right in front of you.' },
  'item.duckweed.name': { de: 'Entengrütze', en: 'Duckweed' },
  'item.duckweed.description': {
    de: 'Bleibt hinter dir liegen und bringt Verfolger ins Schleudern.',
    en: 'Stays behind you and sends chasers into a spin.',
  },
  'item.shield.name': { de: 'Federschild', en: 'Feather Shield' },
  'item.shield.description': { de: 'Hält einen Treffer ab.', en: 'Blocks one hit.' },
  'item.quack.name': { de: 'Mega-Quak', en: 'Mega Quack' },
  'item.quack.description': {
    de: 'Eine Schallwelle wirft alle Enten in der Nähe aus der Bahn.',
    en: 'A sound wave knocks every duck nearby off course.',
  },
  'item.tailwind.name': { de: 'Rückenwind', en: 'Tailwind' },
  'item.tailwind.description': {
    de: 'Starker Schub, unverwundbar, rammt andere aus dem Weg.',
    en: 'Strong push, invulnerable, rams others out of the way.',
  },
} as const satisfies Record<string, { de: string; en: string }>;

export type TextKey = keyof typeof STRINGS;
