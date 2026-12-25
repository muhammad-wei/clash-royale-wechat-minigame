/**
 * Device-local provincial contribution board.
 *
 * This is intentionally labelled as a LOCAL SIMULATION. localStorage cannot
 * synchronize scores between different devices, so the displayed rival
 * entries are seeded ghost scores, not real province-wide player rankings.
 * A real shared leaderboard later needs a small serverless aggregation API.
 */

import type { KeyValueStorage } from './AdManager';

export interface ProvincialBoardEntry {
  id: string;
  label: string;
  points: number;
  isLocalPlayer: boolean;
}

export interface ProvincialBoardSnapshot {
  provinceId: string;
  day: string;
  mode: 'local-simulation';
  disclaimer: string;
  entries: readonly ProvincialBoardEntry[];
}

const STORAGE_PREFIX = 'lane-strategy:province-points:';

function hash(input: string): number {
  let value = 0;
  for (let index = 0; index < input.length; index++) {
    value = (value * 31 + input.charCodeAt(index)) >>> 0;
  }
  return value;
}

function dayKey(date = new Date()): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export class ProvinceLeaderboard {
  constructor(private readonly storage: KeyValueStorage | null) {}

  addContribution(provinceId: string, points: number, date = new Date()): number {
    const safePoints = Math.max(0, Math.floor(points));
    const key = this.storageKey(provinceId, dayKey(date));
    const next = this.readNumber(key) + safePoints;
    try {
      this.storage?.setItem(key, String(next));
    } catch {
      // Local leaderboard is optional and must never block the battle loop.
    }
    return next;
  }

  getSnapshot(provinceId: string, date = new Date()): ProvincialBoardSnapshot {
    const day = dayKey(date);
    const localPoints = this.readNumber(this.storageKey(provinceId, day));
    const seed = hash(`${provinceId}|${day}`);
    const rivals: ProvincialBoardEntry[] = [
      { id: 'ghost-one', label: 'Rival Ghost A', points: 80 + (seed % 150), isLocalPlayer: false },
      { id: 'ghost-two', label: 'Rival Ghost B', points: 60 + ((seed >>> 4) % 120), isLocalPlayer: false },
      { id: 'ghost-three', label: 'Rival Ghost C', points: 40 + ((seed >>> 8) % 100), isLocalPlayer: false },
    ];
    const entries = [
      ...rivals,
      { id: 'local-player', label: 'Your device', points: localPoints, isLocalPlayer: true },
    ].sort((a, b) => b.points - a.points);

    return {
      provinceId,
      day,
      mode: 'local-simulation',
      disclaimer: 'Local simulation only. Scores are stored on this device and are not shared with other players.',
      entries,
    };
  }

  private storageKey(provinceId: string, day: string): string {
    return `${STORAGE_PREFIX}${encodeURIComponent(provinceId)}:${day}`;
  }

  private readNumber(key: string): number {
    try {
      const raw = this.storage?.getItem(key);
      const value = Number(raw ?? 0);
      return Number.isFinite(value) ? Math.max(0, value) : 0;
    } catch {
      return 0;
    }
  }
}
