import { B, SlotId } from '../data/balance';
import { Item } from './items';

export interface SaveState {
  v: 1;
  level: number;
  xp: number;
  dust: number;
  zoneIndex: number; // where the party is now
  maxZone: number; // frontier: highest unlocked zone
  stage: number; // stage within the current dream (1..10; endless in the last dream)
  stageBest: Record<number, number>; // highest unlocked stage per dream
  stageKills: number; // kills on the frontier stage towards clearing it (or towards its boss)
  autoStage: boolean; // move on to the next stage by itself until the hero hits a wall
  wall: number; // stage the hero was pushed back from (0 = none)
  wallPower: number; // hero power at that moment; climbing again waits until clearly stronger
  grindBoss: boolean; // player chose to farm the (already beaten) boss of the current dream
  grindKills: number; // kills since the last grind boss
  look: 'm' | 'f'; // hero appearance
  heroName: string;
  introDone: boolean; // finished the new-game flow (intro, look, name)
  pendingBoss: boolean;
  items: Item[];
  collected: string[]; // collection keys (slot|zone|rarity) ever found, kept after fusing or upgrading
  equipped: Partial<Record<SlotId, string>>;
  ranks: Record<string, number>; // extra ranks bought with skill points
  lastSeen: number; // latest time ever seen: never moves backwards (clock protection)
  moon: { claims: number; lastDay: string; lastClaimAt: number }; // login rewards
  capBonusHours: number; // extra offline hours for the next absence (Extra Pillow)
  xpBoostUntil: number; // Dream Tonic: +50% XP until this time
  fragments: Record<string, number>; // companion fragments, for companions that arrive later
  hints: string[]; // tutorial tips already shown
  companions: Record<string, { level: number; xp: number }>; // companions that joined
  party: string[]; // companions in the active party (XP and combat); the rest sit on the bench
  worldVer: number; // 4 = act 2 (endless stages moved from The Nightlight to The Deep)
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
    stage: 1,
    stageBest: { 0: 1 },
    stageKills: 0,
    autoStage: true,
    wall: 0,
    wallPower: 0,
    grindBoss: false,
    grindKills: 0,
    look: 'm',
    heroName: 'Dreamwalker',
    introDone: false,
    pendingBoss: false,
    items: [],
    collected: [],
    equipped: {},
    ranks: {},
    lastSeen: now,
    moon: { claims: 0, lastDay: '', lastClaimAt: 0 },
    capBonusHours: 0,
    xpBoostUntil: 0,
    fragments: {},
    hints: [],
    companions: {},
    party: [],
    worldVer: 4,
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
    if (rest.introDone === undefined) rest.introDone = true; // saves from before the start screen are already playing
    return migrate({ ...defaultState(), ...rest, worldVer: rest.worldVer });
  } catch {
    return defaultState();
  }
}

/** Brings older saves up to date with the current world. */
function migrate(raw: SaveState & { depth?: number; maxDepth?: number; kills?: number }): SaveState {
  const s = raw;
  let maxDepth = Math.max(s.maxDepth ?? 0, s.depth ?? 0);
  if (!s.worldVer) {
    // v1: Deeper Dreams were in Peppermint Woods; whoever went deeper has beaten Queen Gumdrop
    if (maxDepth > 0) s.maxZone = Math.max(s.maxZone, 2);
    maxDepth = 0;
  }
  if (!s.worldVer || s.worldVer < 3) {
    // v2 → v3: dreams got ten stages each; Deeper Dream +N in The Nightlight became stage 10N + 1
    s.stageBest = {};
    for (let i = 0; i < s.maxZone; i++) s.stageBest[i] = 10;
    s.stageBest[s.maxZone] = s.worldVer === 2 && s.maxZone === 3 && maxDepth > 0 ? maxDepth * 10 + 1 : 1;
    s.stage = s.stageBest[s.zoneIndex] ?? 1;
    s.stageKills = 0;
    s.worldVer = 3;
  }
  if (s.worldVer < 4) {
    // v3 → v4: The Nightlight was the endless last dream; past its stage 10, Brom was beaten,
    // so the Moon Pier (act 2) opens and The Nightlight keeps its ten stages
    if ((s.stageBest[3] ?? 0) > 10) {
      s.stageBest[3] = 10;
      s.maxZone = Math.max(s.maxZone, 4);
      s.stageBest[4] = Math.max(1, s.stageBest[4] ?? 1);
      if (s.zoneIndex === 3) s.stage = Math.min(s.stage, 10);
    }
    s.worldVer = 4;
  }
  delete raw.depth;
  delete raw.maxDepth;
  delete raw.kills;
  return s;
}

/** A started game is stored on this device. */
export function hasSave(): boolean {
  try {
    const raw = localStorage.getItem(B.saveKey);
    return !!raw && JSON.parse(raw)?.introDone !== false;
  } catch {
    return false;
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

/** A text code holding the whole save, to copy somewhere safe and paste back later. */
export function exportCode(s: SaveState): string {
  const json = JSON.stringify(s);
  return 'DW1:' + btoa(unescape(encodeURIComponent(json)));
}

/** Reads a backup code; returns null when it is not a valid save. */
export function importCode(code: string): SaveState | null {
  try {
    const t = code.trim();
    if (!t.startsWith('DW1:')) return null;
    const parsed = JSON.parse(decodeURIComponent(escape(atob(t.slice(4)))));
    if (parsed?.v !== 1 || typeof parsed.level !== 'number' || !Array.isArray(parsed.items)) return null;
    return migrate({ ...defaultState(), ...parsed, worldVer: parsed.worldVer });
  } catch {
    return null;
  }
}
