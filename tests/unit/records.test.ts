import { describe, expect, it } from 'vitest';
import { type RecordStorage, recordFor, submitRecord, withVisitFallback } from '../../src/ui/records';

function memory(initial: Record<string, string> = {}): RecordStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('records', () => {
  it('starts without records', () => {
    expect(recordFor('pond-park', memory())).toEqual({ race: null, lap: null });
    expect(recordFor('pond-park', null)).toEqual({ race: null, lap: null });
  });

  it('stores the first race and only better ones afterwards', () => {
    const storage = memory();
    expect(submitRecord('pond-park', 120, [42, 39, 39.5], true, storage)).toEqual({
      record: { race: 120, lap: 39 },
      newRace: true,
      newLap: true,
    });
    expect(submitRecord('pond-park', 125, [38, 44, 43], true, storage)).toEqual({
      record: { race: 120, lap: 38 },
      newRace: false,
      newLap: true,
    });
    expect(submitRecord('pond-park', 130, [45, 46, 47], true, storage)).toMatchObject({ newRace: false, newLap: false });
    expect(recordFor('pond-park', storage)).toEqual({ race: 120, lap: 38 });
    expect(recordFor('mill-sunset', storage)).toEqual({ race: null, lap: null });
  });

  it('counts only full distance races for the race record', () => {
    const storage = memory();
    const result = submitRecord('pond-park', 40, [40], false, storage);
    expect(result.newRace).toBe(false);
    expect(result.newLap).toBe(true);
    expect(recordFor('pond-park', storage).race).toBeNull();
  });

  it('ignores races without a finish time and broken storage content', () => {
    const storage = memory({ 'duckrace.records': 'not json' });
    expect(recordFor('pond-park', storage)).toEqual({ race: null, lap: null });
    expect(submitRecord('pond-park', null, [], true, storage)).toMatchObject({ newRace: false, newLap: false });
    const odd = memory({ 'duckrace.records': JSON.stringify({ 'pond-park': { race: -3, lap: 'x' } }) });
    expect(recordFor('pond-park', odd)).toEqual({ race: null, lap: null });
  });

  it('keeps records for the visit when the storage is blocked or full', () => {
    const blocked = withVisitFallback(() => {
      throw new Error('blocked');
    });
    const full = withVisitFallback(() => ({
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    }));
    for (const storage of [blocked, full]) {
      expect(submitRecord('pond-park', 100, [33], true, storage)).toMatchObject({ newRace: true, newLap: true });
      expect(submitRecord('pond-park', 120, [40], true, storage)).toMatchObject({ newRace: false, newLap: false });
      expect(recordFor('pond-park', storage)).toEqual({ race: 100, lap: 33 });
    }
  });

  it('uses the real storage when it works', () => {
    const real = memory();
    submitRecord('pond-park', 100, [33], true, withVisitFallback(() => real));
    expect(recordFor('pond-park', real)).toEqual({ race: 100, lap: 33 });
  });

  it('survives storage that refuses to write', () => {
    const storage: RecordStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(submitRecord('pond-park', 100, [33], true, storage)).toMatchObject({ newRace: true, newLap: true });
  });
});
