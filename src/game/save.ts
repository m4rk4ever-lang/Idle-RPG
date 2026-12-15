import { B, SlotId } from '../data/balance';
import { Item } from './items';

export interface SaveState {
  v: 1;
  level: number;
  xp: number;
  dust: number;
  zoneIndex: number; // where the party is now
  maxZone: number; // frontier: highest unlocked zone
  depth: number; // chosen "Deeper Dream" in the last zone
  maxDepth: number; // deepest Deeper Dream unlocked
  kills: number; // kills towards the frontier boss
  grindBoss: boolean; // player chose to farm the (already beaten) boss of the current dream
  grindKills: number; // kills since the last grind boss
  look: 'm' | 'f'; // hero appearance
  pendingBoss: boolean;
  items: Item[];
  collected: string[]; // collection keys (slot|zone|rarity) ever found, kept after fusing or upgrading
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
    maxDepth: 0,
    kills: 0,
    grindBoss: false,
    grindKills: 0,
    look: 'm',
    pendingBoss: false,
    items: [],
    collected: [],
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
    const { autoAdvance: _old, ...rest } = parsed; // bosses are always manual now
    const s = { ...defaultState(), ...rest };
    s.maxDepth = Math.max(s.maxDepth, s.depth);
    return s;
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
