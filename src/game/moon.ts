// The Moon Cycle: daily login gifts. Seven phases from new moon to full moon; every fourth
// full moon is a Blue Moon. Missing a day never resets anything: the cycle waits for you.
import { RarityId } from '../data/balance';
import { ZONES } from '../data/zones';
import { Item, makeItem } from './items';
import { GameModel } from './model';
import { killRate } from './offline';

export interface MoonDay {
  phase: string;
  icon: string; // placeholder until the Moon Cycle icons (art prompt W) arrive
  gift: string;
}

export const MOON_DAYS: MoonDay[] = [
  { phase: 'New Moon', icon: '🌑', gift: 'Dreamdust (30 min)' },
  { phase: 'Waxing Crescent', icon: '🌒', gift: 'Extra Pillow: +1h offline' },
  { phase: 'First Quarter', icon: '🌓', gift: 'Materials' },
  { phase: 'Waxing Gibbous', icon: '🌔', gift: 'A Rare item' },
  { phase: 'Bright Gibbous', icon: '🌖', gift: 'Dreamdust (60 min)' },
  { phase: 'Dream Tonic', icon: '🌗', gift: '+50% XP for 2h' },
  { phase: 'Full Moon', icon: '🌕', gift: 'An Epic item + companion fragments' },
];

export const RARE_COMPANIONS = ['Lumen', 'Grumble', 'Dustin'];
const DAY_START_HOUR = 6; // a new gift appears when the night window ends

/** The local calendar day a moment belongs to, where days start at 06:00. */
export function moonDay(t: number): string {
  const d = new Date(t - DAY_START_HOUR * 3600_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** A gift is waiting: a later day than the last claim, and the clock has not been turned back. */
export function moonReady(m: GameModel, now = Date.now()): boolean {
  const mo = m.s.moon;
  return now >= mo.lastClaimAt && moonDay(now) > mo.lastDay;
}

export const todayIndex = (m: GameModel) => m.s.moon.claims % 7;
export const isBlueMoonNext = (m: GameModel) => (m.s.moon.claims + 1) % 28 === 0;

/** Dreamdust worth this many minutes of farming where the player is now. */
function dustForMinutes(m: GameModel, minutes: number): number {
  const z = m.zone;
  const avg = z.monsters.reduce((a, d) => a + m.monster(d, false).dust, 0) / z.monsters.length;
  return Math.ceil(killRate(m) * avg * 60 * minutes);
}

export interface MoonGift {
  lines: string[];
  items: Item[];
}

/** Hands out today's gift and moves the cycle on. */
export function claimMoon(m: GameModel, now = Date.now()): MoonGift | null {
  if (!moonReady(m, now)) return null;
  const idx = todayIndex(m);
  const blue = isBlueMoonNext(m);
  const lines: string[] = [];
  const items: Item[] = [];
  const give = (rarity: RarityId) => {
    const it = makeItem(m.monsterLevel, m.s.zoneIndex, true, rarity);
    m.addItem(it);
    items.push(it);
    lines.push(`A ${rarity[0].toUpperCase() + rarity.slice(1)} ${ZONES[it.zone].itemPrefix} item`);
  };
  const dust = (min: number) => {
    const d = dustForMinutes(m, min);
    m.addDust(d);
    lines.push(`${d.toLocaleString('en')} Dreamdust`);
  };
  switch (idx) {
    case 0:
      dust(30);
      break;
    case 1:
      m.s.capBonusHours += 1;
      lines.push('Extra Pillow: your next absence counts up to 1 hour longer');
      break;
    case 2:
      // materials arrive with gathering and the Forge; until then the gift is Dreamdust
      dust(45);
      break;
    case 3:
      give('rare');
      break;
    case 4:
      dust(60);
      break;
    case 5:
      m.s.xpBoostUntil = Math.max(m.s.xpBoostUntil, now) + 2 * 3600_000;
      lines.push('Dream Tonic: +50% XP for 2 hours (also while away)');
      break;
    case 6: {
      give('epic');
      const who = RARE_COMPANIONS[Math.floor(Math.random() * RARE_COMPANIONS.length)];
      m.s.fragments[who] = (m.s.fragments[who] ?? 0) + 3;
      lines.push(`3 fragments of ${who} (companions arrive in a later build)`);
      break;
    }
  }
  if (blue) {
    give('lucid');
    lines.push('Blue Moon! A month of moons: a Lucid item');
  }
  m.s.moon = { claims: m.s.moon.claims + 1, lastDay: moonDay(now), lastClaimAt: now };
  m.emit('changed');
  return { lines, items };
}
