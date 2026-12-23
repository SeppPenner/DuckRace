import { describe, expect, it } from 'vitest';
import { CHARACTERS, type CharacterId, characterById } from '../../src/core/characters';
import { LANGUAGES, characterName } from '../../src/i18n/i18n';

describe('characters', () => {
  it('has six ducks with unique ids, names and kart colours', () => {
    expect(CHARACTERS).toHaveLength(6);
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(6);
    for (const lang of LANGUAGES) {
      expect(new Set(CHARACTERS.map((c) => characterName(c.id, lang))).size).toBe(6);
    }
    expect(new Set(CHARACTERS.map((c) => c.colors.kart)).size).toBe(6);
  });

  it('looks characters up by id', () => {
    expect(characterById('kiki').colors.kart).toBe(0x00b4d8);
    expect(() => characterById('donald' as CharacterId)).toThrow();
  });
});
