import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TEXTS_END, TEXTS_START, textsTable, withTexts } from '../../scripts/i18nTable';
import { CHARACTERS } from '../../src/core/characters';
import { ITEM_TYPES } from '../../src/core/items';
import { TRACKS } from '../../src/core/trackData';
import {
  LANGUAGES,
  characterName,
  characterTagline,
  detectLanguage,
  isLanguage,
  itemDescription,
  itemName,
  language,
  ordinal,
  placeholders,
  setLanguage,
  t,
  trackName,
} from '../../src/i18n/i18n';
import { STRINGS, type TextKey } from '../../src/i18n/strings';

const root = fileURLToPath(new URL('../../', import.meta.url));
const keys = Object.keys(STRINGS) as TextKey[];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : path.endsWith('.ts') ? [path] : [];
  });
}

describe('the text table', () => {
  it('has a German and an English text for every key', () => {
    for (const key of keys) {
      for (const lang of LANGUAGES) {
        const text = STRINGS[key][lang];
        expect(text.trim().length, `${key} ${lang}`).toBeGreaterThan(0);
        expect(text, `${key} ${lang}`).toBe(text.trim());
      }
    }
  });

  it('uses the same placeholders in both languages', () => {
    for (const key of keys) {
      expect(placeholders(STRINGS[key].en), key).toEqual(placeholders(STRINGS[key].de));
    }
  });

  it('writes no em or en dashes', () => {
    for (const key of keys) {
      for (const lang of LANGUAGES) {
        expect(STRINGS[key][lang], `${key} ${lang}`).not.toMatch(/[\u2013\u2014]/);
      }
    }
  });

  it('names every item, duck and track in both languages', () => {
    for (const lang of LANGUAGES) {
      for (const item of ITEM_TYPES) {
        expect(itemName(item, lang)).not.toBe('');
        expect(itemDescription(item, lang)).not.toBe('');
      }
      for (const character of CHARACTERS) {
        expect(characterName(character.id, lang)).not.toBe('');
        expect(characterTagline(character.id, lang)).not.toBe('');
      }
      for (const track of TRACKS) {
        expect(trackName(track.id, lang)).not.toBe(track.id);
      }
    }
    expect(trackName('oval')).toBe('oval');
  });

  it('uses every text somewhere in the game', () => {
    // These keys are put together from an id at runtime.
    const dynamic = ['character.', 'item.', 'track.', 'difficulty.', 'itemMode.', 'quality.', 'language.'];
    const sources = sourceFiles(join(root, 'src'))
      .filter((path) => !path.endsWith('strings.ts'))
      .map((path) => readFileSync(path, 'utf8'))
      .join('\n');
    for (const key of keys) {
      if (!dynamic.some((prefix) => key.startsWith(prefix))) {
        expect(sources.includes(`'${key}'`) || sources.includes(`"${key}"`), key).toBe(true);
      }
    }
  });

  it('keeps visible German text out of the code, it belongs into the table', () => {
    const files = [...sourceFiles(join(root, 'src')).filter((path) => !path.endsWith('strings.ts')), join(root, 'index.html')];
    // German texts of the table that differ from the English ones, as whole words.
    const german = keys
      .map((key) => STRINGS[key].de)
      .filter((text, i) => text !== STRINGS[keys[i]!].en && text.replace(/\{\w+\}/g, '').trim().length >= 4)
      .map((text) => new RegExp(`(^|[^\\p{L}])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u'));
    for (const path of files) {
      const content = readFileSync(path, 'utf8');
      expect(content, relative(root, path)).not.toMatch(/[äöüÄÖÜß]/);
      for (const pattern of german) {
        expect(content, `${relative(root, path)} ${pattern.source}`).not.toMatch(pattern);
      }
    }
  });

  it('is listed in the README, run npm run i18n:readme after a change', () => {
    const readme = readFileSync(join(root, 'README.md'), 'utf8').replace(/\r\n/g, '\n');
    expect(readme).toContain(TEXTS_START);
    expect(withTexts(readme, STRINGS)).toBe(readme);
  });

  it('builds the README table and refuses a README without markers', () => {
    const table = textsTable({ 'a.b': { de: 'Ja | Nein', en: 'Yes' } });
    expect(table.split('\n')).toEqual(['| Key | Deutsch | English |', '| --- | --- | --- |', '| `a.b` | Ja \\| Nein | Yes |']);
    expect(withTexts(`x\n${TEXTS_START}\nold\n${TEXTS_END}\ny`, { k: { de: 'D', en: 'E' } })).toBe(
      `x\n${TEXTS_START}\n| Key | Deutsch | English |\n| --- | --- | --- |\n| \`k\` | D | E |\n${TEXTS_END}\ny`,
    );
    expect(() => withTexts('no markers', {})).toThrow();
  });
});

describe('translating', () => {
  it('fills in placeholders and leaves unknown ones alone', () => {
    expect(t('hud.lap', { lap: 2, laps: 3 }, 'de')).toBe('RUNDE 2/3');
    expect(t('hud.lap', { lap: 2, laps: 3 }, 'en')).toBe('LAP 2/3');
    expect(t('hud.lap', { lap: 2 }, 'en')).toBe('LAP 2/{laps}');
  });

  it('speaks the language that was set', () => {
    const before = language();
    setLanguage('en');
    expect(t('menu.start')).toBe("Let's go!");
    setLanguage('de');
    expect(t('menu.start')).toBe("Los geht's!");
    setLanguage(before);
  });

  it('picks German for German speaking browsers and English otherwise', () => {
    expect(detectLanguage(['de-AT', 'en'])).toBe('de');
    expect(detectLanguage(['fr-FR', 'en-GB', 'de'])).toBe('en');
    expect(detectLanguage(['fr', 'it'])).toBe('en');
    expect(detectLanguage([])).toBe('en');
    expect(isLanguage('de')).toBe(true);
    expect(isLanguage('fr')).toBe(false);
    expect(isLanguage(null)).toBe(false);
  });

  it('writes places as ordinals', () => {
    expect([1, 2, 3, 6].map((n) => ordinal(n, 'de'))).toEqual(['1.', '2.', '3.', '6.']);
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map((n) => ordinal(n, 'en'))).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '23rd',
      '101st',
      '111th',
    ]);
  });
});
