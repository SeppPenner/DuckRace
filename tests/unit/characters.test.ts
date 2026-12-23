import { describe, expect, it } from 'vitest';
import { CHARACTERS, type CharacterId, characterById } from '../../src/core/characters';

describe('characters', () => {
  it('has six ducks with unique ids, names and kart colours', () => {
    expect(CHARACTERS).toHaveLength(6);
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(6);
    expect(new Set(CHARACTERS.map((c) => c.name)).size).toBe(6);
    expect(new Set(CHARACTERS.map((c) => c.colors.kart)).size).toBe(6);
  });

  it('looks characters up by id', () => {
    expect(characterById('kiki').name).toBe('Kiki');
    expect(() => characterById('donald' as CharacterId)).toThrow();
  });
});
