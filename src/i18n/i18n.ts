import type { CharacterId } from '../core/characters';
import type { ItemType } from '../core/items';
import { STRINGS, type TextKey } from './strings';

export type Language = 'de' | 'en';

export const LANGUAGES: readonly Language[] = ['de', 'en'];

export type { TextKey };

let current: Language = 'de';

export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.includes(value as Language);
}

/** The language the game currently speaks. */
export function language(): Language {
  return current;
}

export function setLanguage(next: Language): void {
  current = next;
}

/** German for German speaking browsers, English for everyone else. */
export function detectLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLanguage(base)) {
      return base;
    }
  }
  return 'en';
}

/** Placeholders like `{time}` in a text. */
export function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
}

/** The text for `key` in the current language, with `{name}` placeholders filled from `values`. */
export function t(key: TextKey, values: Readonly<Record<string, string | number>> = {}, lang: Language = current): string {
  const text: string = STRINGS[key][lang];
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}

/** A place as an ordinal: "3." in German, "3rd" in English. */
export function ordinal(place: number, lang: Language = current): string {
  if (lang === 'de') {
    return `${place}.`;
  }
  const lastTwo = place % 100;
  if (lastTwo >= 11 && lastTwo <= 13) {
    return `${place}th`;
  }
  return `${place}${ENGLISH_SUFFIX[place % 10] ?? 'th'}`;
}

const ENGLISH_SUFFIX: Readonly<Record<number, string>> = { 1: 'st', 2: 'nd', 3: 'rd' };

export function characterName(id: CharacterId, lang: Language = current): string {
  return t(`character.${id}.name`, {}, lang);
}

export function characterTagline(id: CharacterId, lang: Language = current): string {
  return t(`character.${id}.tagline`, {}, lang);
}

export function itemName(item: ItemType, lang: Language = current): string {
  return t(`item.${item}.name`, {}, lang);
}

export function itemDescription(item: ItemType, lang: Language = current): string {
  return t(`item.${item}.description`, {}, lang);
}

/** The name of a track, its id for a track without a translation (like the test tracks). */
export function trackName(id: string, lang: Language = current): string {
  const key = `track.${id}`;
  return key in STRINGS ? t(key as TextKey, {}, lang) : id;
}
