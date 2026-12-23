import type { Character } from '../core/characters';
import { Track, type TrackDefinition } from '../core/track';
import { cssColor } from './format';

/** Outline of a track as a small inline SVG for the track selection. */
export function trackPreviewSvg(definition: TrackDefinition): string {
  const track = new Track(definition);
  const xs = track.samples.map((s) => s.pos.x);
  const ys = track.samples.map((s) => s.pos.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const size = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY);
  const pad = size * 0.08;
  const points = track.samples
    .filter((_, i) => i % 4 === 0)
    .map((s) => `${(s.pos.x - minX + pad).toFixed(1)},${(s.pos.y - minY + pad).toFixed(1)}`)
    .join(' ');
  const view = `0 0 ${(Math.max(...xs) - minX + pad * 2).toFixed(1)} ${(Math.max(...ys) - minY + pad * 2).toFixed(1)}`;
  const start = track.samples[0]!.pos;
  return `<svg viewBox="${view}" class="track-preview" aria-hidden="true">
    <polygon points="${points}" fill="none" stroke="rgba(10,12,30,0.7)" stroke-width="${(size * 0.075).toFixed(1)}" stroke-linejoin="round"/>
    <polygon points="${points}" fill="none" stroke="#fff" stroke-width="${(size * 0.04).toFixed(1)}" stroke-linejoin="round"/>
    <circle cx="${(start.x - minX + pad).toFixed(1)}" cy="${(start.y - minY + pad).toFixed(1)}" r="${(size * 0.045).toFixed(1)}" fill="#ffd23f" stroke="#14162b" stroke-width="${(size * 0.015).toFixed(1)}"/>
  </svg>`;
}

/** A small side view of the duck in its kart, as inline SVG for the menus. */
export function duckAvatarSvg(character: Character): string {
  const c = character.colors;
  const body = cssColor(c.body);
  const head = cssColor(c.head);
  const beak = cssColor(c.beak);
  const wing = cssColor(c.wing);
  const kart = cssColor(c.kart);
  const accent = cssColor(c.accent);
  const scarf = cssColor(c.accent === 0xffffff ? c.kart : c.accent);
  return `<svg viewBox="0 0 120 100" class="duck-avatar" aria-hidden="true">
    <ellipse cx="60" cy="93" rx="46" ry="5" fill="rgba(0,0,0,0.22)"/>
    <rect x="12" y="62" width="94" height="20" rx="10" fill="${kart}"/>
    <rect x="80" y="66" width="30" height="12" rx="6" fill="${accent}"/>
    <rect x="8" y="50" width="8" height="18" rx="3" fill="${kart}"/>
    <rect x="4" y="46" width="18" height="6" rx="3" fill="${kart}"/>
    <circle cx="30" cy="84" r="10" fill="#1d1d22"/><circle cx="30" cy="84" r="4.5" fill="${accent}"/>
    <circle cx="88" cy="84" r="8.5" fill="#1d1d22"/><circle cx="88" cy="84" r="4" fill="${accent}"/>
    <path d="M26 50 L12 36 L32 45 Z" fill="${body}"/>
    <ellipse cx="50" cy="55" rx="28" ry="19" fill="${body}"/>
    <ellipse cx="46" cy="57" rx="15" ry="8" fill="${wing}" transform="rotate(-14 46 57)"/>
    <rect x="58" y="41" width="24" height="7" rx="3.5" fill="${scarf}"/>
    <path d="M61 45 L42 53 L45 45 Z" fill="${scarf}"/>
    <circle cx="72" cy="29" r="17" fill="${head}"/>
    <ellipse cx="92" cy="32" rx="12" ry="5" fill="${beak}"/>
    <ellipse cx="90" cy="36.5" rx="9" ry="3.4" fill="${beak}" opacity="0.85"/>
    <circle cx="79" cy="25" r="5" fill="#fff"/><circle cx="81" cy="25.5" r="2.6" fill="#111"/>
    <circle cx="82" cy="24.3" r="0.9" fill="#fff"/>
    <rect x="57" y="12" width="30" height="5" rx="2.5" fill="#2b2b2b"/>
    <circle cx="79" cy="14.5" r="5" fill="#7fd4ff" stroke="#2b2b2b" stroke-width="2"/>
  </svg>`;
}
