import { B, SlotId } from '../data/balance';
import { Item } from './items';

export interface SaveState {
  v: 1;
  level: number;
  xp: number;
  dust: number;
  zoneIndex: number; // where the party is now
  maxZone: number; // frontier: highest unlocked zone
  depth: number; // "Deeper Dream" count in the last zone
  kills: number; // kills towards the frontier boss
  autoAdvance: boolean;
  look: 'm' | 'f'; // hero appearance
  pendingBoss: boolean;
  items: Item[];
  equipped: Partial<Record<SlotId, string>>;
  ranks: Record<string, number>; // extra ranks bought with skill points
  lastSeen: number;
  created: number;
  totals: { kills: number; bosses: number };
}

export function defaultState(): SaveState {
  const now = Date.now();
  return {
    v: 1,
    level: 1,
    xp: 0,
    dust: 0,
    zoneIndex: 0,
    maxZone: 0,
    depth: 0,
    kills: 0,
    autoAdvance: true,
    look: 'm',
    pendingBoss: false,
    items: [],
    equipped: {},
    ranks: {},
    lastSeen: now,
    created: now,
    totals: { kills: 0, bosses: 0 },
  };
}

export function loadState(): SaveState {
  try {
    const raw = localStorage.getItem(B.saveKey);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    if (parsed?.v !== 1) return defaultState();
    return { ...defaultState(), ...parsed };
  } catch {
    return defaultState();
  }
}

export function writeState(s: SaveState): void {
  try {
    localStorage.setItem(B.saveKey, JSON.stringify(s));
  } catch {
    // storage full or unavailable: the game keeps running, progress is just not stored
  }
}

export function clearState(): void {
  try {
    localStorage.removeItem(B.saveKey);
  } catch {
    // storage unavailable: nothing to clear
  }
}
