import type { ItemMode } from '../core/items';

/** Best times per track, kept in local storage. */
export interface TrackRecord {
  race: number | null;
  lap: number | null;
}

export interface RecordResult {
  record: TrackRecord;
  newRace: boolean;
  newLap: boolean;
}

/** The part of Storage this module needs, so that tests can pass a plain object. */
export interface RecordStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'duckrace.records';

function readAll(storage: RecordStorage | null): Record<string, TrackRecord> {
  if (!storage) {
    return {};
  }
  try {
    const parsed = JSON.parse(storage.getItem(KEY) ?? '{}') as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, TrackRecord>) : {};
  } catch {
    return {};
  }
}

function valid(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/** Records are kept per track and item mode, an ultra race is a different sport. */
export function recordKey(trackId: string, itemMode: ItemMode): string {
  return itemMode === 'ultra' ? `${trackId}:ultra` : trackId;
}

export function recordFor(trackId: string, storage: RecordStorage | null): TrackRecord {
  const entry = readAll(storage)[trackId];
  return { race: valid(entry?.race), lap: valid(entry?.lap) };
}

/**
 * Stores a finished race if it beats the record. Only races over the full
 * distance count for the race record, `fullDistance` is false for shorter races.
 */
export function submitRecord(
  trackId: string,
  raceTime: number | null,
  lapTimes: readonly number[],
  fullDistance: boolean,
  storage: RecordStorage | null,
): RecordResult {
  const all = readAll(storage);
  const old = recordFor(trackId, storage);
  const bestLap = lapTimes.length > 0 ? Math.min(...lapTimes) : null;
  const newRace = fullDistance && raceTime !== null && raceTime > 0 && (old.race === null || raceTime < old.race);
  const newLap = bestLap !== null && bestLap > 0 && (old.lap === null || bestLap < old.lap);
  const record: TrackRecord = { race: newRace ? raceTime : old.race, lap: newLap ? bestLap : old.lap };
  if ((newRace || newLap) && storage) {
    all[trackId] = record;
    try {
      storage.setItem(KEY, JSON.stringify(all));
    } catch {
      // A storage that refuses to write must not break the results.
    }
  }
  return { record, newRace, newLap };
}

/** Wraps a storage that may be blocked or full. What it does not take is kept in memory for this visit. */
export function withVisitFallback(open: () => RecordStorage): RecordStorage {
  const visit = new Map<string, string>();
  return {
    getItem: (key) => {
      const kept = visit.get(key);
      if (kept !== undefined) {
        return kept;
      }
      try {
        return open().getItem(key);
      } catch {
        return null;
      }
    },
    setItem: (key, value) => {
      try {
        open().setItem(key, value);
        visit.delete(key);
      } catch {
        visit.set(key, value);
      }
    },
  };
}

const storage = withVisitFallback(() => window.localStorage);

/** Local storage, or a replacement for this visit if the browser blocks it. */
export function browserStorage(): RecordStorage {
  return storage;
}
