import { type CharacterId, characterById } from '../core/characters';
import { KART } from '../core/constants';
import type { RaceEvent } from '../core/events';
import { ITEM_ICONS, ITEM_TYPES } from '../core/items';
import type { Race } from '../core/race';
import { characterName, itemName, ordinal, t } from '../i18n/i18n';
import { cssColor, formatTime, placeClass, speedKmh } from './format';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent?: HTMLElement): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  parent?.appendChild(node);
  return node;
}

/** Sets text only when it changed, DOM writes every frame are costly. */
function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) {
    node.textContent = text;
  }
}

/** Sets the class only when it changed, so that CSS animations on it are not restarted. */
function setClass(node: HTMLElement, className: string): void {
  if (node.className !== className) {
    node.className = className;
  }
}

/** Everything drawn over the 3D view during a race. */
export class Hud {
  readonly root: HTMLElement;
  private readonly place: HTMLElement;
  private readonly placeOf: HTMLElement;
  private readonly lap: HTMLElement;
  private readonly time: HTMLElement;
  private readonly lastLap: HTMLElement;
  private readonly itemSlot: HTMLElement;
  private readonly itemIcon: HTMLElement;
  private readonly itemName: HTMLElement;
  /** The smaller slots of the ultra mode, for the items that come after the current one. */
  private readonly itemQueue: HTMLElement;
  private readonly ultraBadge: HTMLElement;
  private readonly speedUnit: HTMLElement;
  private readonly speed: HTMLElement;
  private readonly speedBar: HTMLElement;
  private readonly driftPips: HTMLElement[];
  private readonly standings: HTMLElement;
  private readonly countdown: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly minimap: HTMLCanvasElement;
  private minimapBase: HTMLCanvasElement | null = null;
  private mapTransform = { scale: 1, offsetX: 0, offsetY: 0 };
  private rows = new Map<number, HTMLElement>();
  private bannerTimer = 0;
  private countdownTimer = 0;
  private rouletteClock = 0;
  private wrongWayTime = 0;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'hud hidden', parent);
    this.root.dataset.testid = 'hud';

    const left = el('div', 'hud-left', this.root);
    const placeBox = el('div', 'hud-place', left);
    this.place = el('span', 'hud-place-num', placeBox);
    this.placeOf = el('span', 'hud-place-of', placeBox);
    const info = el('div', 'hud-info', left);
    this.lap = el('div', 'hud-lap', info);
    this.lap.dataset.testid = 'lap';
    this.time = el('div', 'hud-time', info);
    this.lastLap = el('div', 'hud-lastlap', info);
    this.ultraBadge = el('div', 'hud-ultra hidden', info);
    this.ultraBadge.dataset.testid = 'ultra-badge';
    this.standings = el('ol', 'hud-standings', left);

    const right = el('div', 'hud-right', this.root);
    this.itemSlot = el('div', 'hud-item', right);
    this.itemSlot.dataset.testid = 'item-slot';
    this.itemIcon = el('div', 'hud-item-icon', this.itemSlot);
    this.itemQueue = el('div', 'hud-item-queue', right);
    this.itemQueue.dataset.testid = 'item-queue';
    this.itemName = el('div', 'hud-item-name', right);

    const meter = el('div', 'hud-speed', this.root);
    this.speedBar = el('div', 'hud-speed-bar', meter);
    this.speed = el('div', 'hud-speed-num', meter);
    this.speedUnit = el('div', 'hud-speed-unit', meter);
    const pips = el('div', 'hud-drift', meter);
    this.driftPips = [0, 1, 2].map((i) => el('span', `hud-drift-pip tier-${i + 1}`, pips));

    this.minimap = el('canvas', 'hud-minimap', this.root);
    this.minimap.width = 220;
    this.minimap.height = 220;

    this.countdown = el('div', 'hud-countdown', parent);
    this.countdown.dataset.testid = 'countdown';
    this.banner = el('div', 'hud-banner', parent);
    this.banner.dataset.testid = 'banner';
    this.localize();
  }

  /** Static texts in the current language. */
  localize(): void {
    this.speedUnit.textContent = t('hud.speedUnit');
    this.ultraBadge.textContent = t('hud.ultra');
    for (const row of this.rows.values()) {
      const name = row.querySelector('.name');
      if (name && row.dataset.character) {
        name.textContent = characterName(row.dataset.character as CharacterId);
      }
    }
  }

  show(race: Race): void {
    this.root.classList.remove('hidden');
    this.buildMinimap(race);
    this.standings.innerHTML = '';
    this.rows.clear();
    for (const kart of race.karts) {
      const character = characterById(kart.character);
      const row = el('li', kart.isPlayer ? 'me' : '', this.standings);
      row.dataset.character = character.id;
      row.innerHTML = `<span class="pos"></span><span class="dot" style="background:${cssColor(character.colors.kart)}"></span><span class="name">${characterName(character.id)}</span>`;
      this.rows.set(kart.id, row);
    }
    this.ultraBadge.classList.toggle('hidden', !race.ultra);
    this.itemQueue.innerHTML = '';
    for (let i = 1; i < race.itemSlots; i++) {
      el('div', 'hud-item-small', this.itemQueue);
    }
    this.countdown.className = 'hud-countdown';
    this.banner.className = 'hud-banner';
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.countdown.className = 'hud-countdown';
    this.banner.className = 'hud-banner';
  }

  private buildMinimap(race: Race): void {
    const size = this.minimap.width;
    const pad = 16;
    const xs = race.track.samples.map((s) => s.pos.x);
    const ys = race.track.samples.map((s) => s.pos.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const scale = (size - pad * 2) / Math.max(maxX - minX, maxY - minY);
    this.mapTransform = {
      scale,
      offsetX: pad + ((size - pad * 2) - (maxX - minX) * scale) / 2 - minX * scale,
      offsetY: pad + ((size - pad * 2) - (maxY - minY) * scale) / 2 - minY * scale,
    };
    const base = document.createElement('canvas');
    base.width = size;
    base.height = size;
    const ctx = base.getContext('2d')!;
    const { offsetX, offsetY } = this.mapTransform;
    for (const pond of race.track.definition.ponds) {
      ctx.fillStyle = 'rgba(90,190,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(pond.center[0] * scale + offsetX, pond.center[1] * scale + offsetY, pond.radiusX * scale, pond.radiusZ * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const path = (): void => {
      ctx.beginPath();
      race.track.samples.forEach((s, i) => {
        const x = s.pos.x * scale + offsetX;
        const y = s.pos.y * scale + offsetY;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.closePath();
    };
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(10,12,30,0.75)';
    ctx.lineWidth = 11;
    path();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 6;
    path();
    ctx.stroke();
    const start = race.track.samples[0]!;
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo((start.pos.x - start.normal.x * 9) * scale + offsetX, (start.pos.y - start.normal.y * 9) * scale + offsetY);
    ctx.lineTo((start.pos.x + start.normal.x * 9) * scale + offsetX, (start.pos.y + start.normal.y * 9) * scale + offsetY);
    ctx.stroke();
    this.minimapBase = base;
  }

  private drawMinimap(race: Race, playerId: number | null): void {
    const ctx = this.minimap.getContext('2d');
    if (!ctx || !this.minimapBase) {
      return;
    }
    const { scale, offsetX, offsetY } = this.mapTransform;
    ctx.clearRect(0, 0, this.minimap.width, this.minimap.height);
    ctx.drawImage(this.minimapBase, 0, 0);
    for (const p of race.projectiles) {
      ctx.fillStyle = p.kind === 'pike' ? '#9bd36a' : '#3fa9f5';
      ctx.beginPath();
      ctx.arc(p.pos.x * scale + offsetX, p.pos.y * scale + offsetY, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    const ordered = [...race.karts].sort((a, b) => (a.id === playerId ? 1 : 0) - (b.id === playerId ? 1 : 0));
    for (const kart of ordered) {
      const me = kart.id === playerId;
      ctx.fillStyle = cssColor(characterById(kart.character).colors.kart);
      ctx.strokeStyle = me ? '#ffffff' : 'rgba(0,0,0,0.6)';
      ctx.lineWidth = me ? 3 : 1.5;
      ctx.beginPath();
      ctx.arc(kart.pos.x * scale + offsetX, kart.pos.y * scale + offsetY, me ? 6.5 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  update(race: Race, playerId: number | null, dt: number): void {
    const player = race.karts.find((k) => k.id === playerId);
    if (!player) {
      return;
    }
    setText(this.place, ordinal(player.place));
    this.place.className = `hud-place-num ${placeClass(player.place)}`;
    setText(this.placeOf, `/${race.karts.length}`);
    const lap = Math.min(Math.max(player.lap, 1), race.laps);
    setText(this.lap, player.finished ? t('hud.finished') : t('hud.lap', { lap, laps: race.laps }));
    const shownTime = player.finishTime ?? Math.max(0, race.time);
    setText(this.time, formatTime(shownTime));
    const last = player.lapTimes[player.lapTimes.length - 1];
    setText(this.lastLap, last !== undefined ? t('hud.lastLap', { time: formatTime(last) }) : '');

    this.rouletteClock += dt;
    const spinning = player.rouletteTimer > 0;
    const spinIcon = ITEM_ICONS[ITEM_TYPES[Math.floor(this.rouletteClock * 14) % ITEM_TYPES.length]!];
    if (player.item) {
      setText(this.itemIcon, ITEM_ICONS[player.item]);
      setText(this.itemName, itemName(player.item));
      setClass(this.itemSlot, 'hud-item ready');
    } else if (spinning) {
      setText(this.itemIcon, spinIcon);
      setText(this.itemName, '');
      setClass(this.itemSlot, 'hud-item spinning');
    } else {
      setText(this.itemIcon, '');
      setText(this.itemName, '');
      setClass(this.itemSlot, 'hud-item');
    }
    // The small slots show the items after the current one. The roulette spins in the first slot without
    // an item, slots already taken by later rolls show an egg, so a full queue never looks free.
    const taken = player.items.length + player.pendingItems.length;
    Array.from(this.itemQueue.children).forEach((node, i) => {
      const slot = node as HTMLElement;
      const position = i + 1;
      const item = player.items[position];
      const rolling = spinning && position === player.items.length;
      const reserved = !item && !rolling && position < taken;
      setText(slot, item ? ITEM_ICONS[item] : rolling ? spinIcon : reserved ? '🥚' : '');
      setClass(slot, `hud-item-small${item ? ' ready' : rolling ? ' spinning' : reserved ? ' reserved' : ''}`);
    });

    const kmh = speedKmh(player.speed);
    setText(this.speed, String(kmh));
    const ratio = Math.min(1.4, Math.abs(player.speed) / KART.maxSpeed);
    this.speedBar.style.setProperty('--fill', `${Math.round((ratio / 1.4) * 100)}`);
    this.speedBar.classList.toggle('boost', player.boosting);
    this.driftPips.forEach((pip, i) => pip.classList.toggle('on', player.drifting && player.driftTier > i));

    race.standings().forEach((kart, index) => {
      const row = this.rows.get(kart.id);
      if (!row) {
        return;
      }
      row.style.transform = `translateY(${index * 100}%)`;
      setText(row.querySelector('.pos')!, `${index + 1}`);
      row.classList.toggle('done', kart.finished);
    });

    this.drawMinimap(race, playerId);

    // Warn after a moment of driving the wrong way, a quick turn around should not flash a banner.
    this.wrongWayTime = race.isWrongWay(player) ? this.wrongWayTime + dt : 0;
    if (this.wrongWayTime > 0.8 && this.bannerTimer <= 0.1) {
      this.showBanner(t('hud.wrongWay'), 'final', 0.6);
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.banner.className = 'hud-banner';
      }
    }
    if (this.countdownTimer > 0) {
      this.countdownTimer -= dt;
      if (this.countdownTimer <= 0) {
        this.countdown.className = 'hud-countdown';
      }
    }
  }

  showBanner(text: string, kind = 'info', seconds = 2): void {
    this.banner.textContent = text;
    // Restart the CSS animation.
    this.banner.className = 'hud-banner';
    void this.banner.offsetWidth;
    this.banner.className = `hud-banner show ${kind}`;
    this.bannerTimer = seconds;
  }

  private showCountdown(text: string, go: boolean): void {
    this.countdown.textContent = text;
    this.countdown.className = 'hud-countdown';
    void this.countdown.offsetWidth;
    this.countdown.className = `hud-countdown show ${go ? 'go' : ''}`;
    this.countdownTimer = go ? 1.1 : 0.95;
  }

  onEvent(event: RaceEvent, race: Race, playerId: number | null): void {
    switch (event.type) {
      case 'countdown':
        this.showCountdown(event.value > 0 ? String(event.value) : t('hud.go'), event.value === 0);
        if (event.value === 0 && race.ultra) {
          this.showBanner(t('hud.ultraStart'), 'win', 1.6);
        }
        break;
      case 'lap':
        if (event.kartId === playerId) {
          this.showBanner(event.lap === race.laps ? t('hud.finalLap') : t('hud.lapBanner', { lap: event.lap }), event.lap === race.laps ? 'final' : 'info');
        }
        break;
      case 'finish':
        if (event.kartId === playerId) {
          this.showBanner(t('hud.finishBanner', { n: event.place }), event.place <= 3 ? 'win' : 'info', 4);
        }
        break;
      case 'hit':
        if (event.kartId === playerId) {
          this.showBanner(t('hud.hit'), 'hit', 1.2);
        }
        break;
      case 'blocked':
        if (event.kartId === playerId) {
          this.showBanner(t('hud.blocked'), 'info', 1.2);
        }
        break;
      case 'boost':
        if (event.kartId === playerId && event.source === 'start') {
          this.showBanner(t('hud.rocketStart'), 'win', 1.4);
        }
        break;
      default:
        break;
    }
  }
}
