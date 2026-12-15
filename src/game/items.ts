import { B, RARITIES, RARITY_ORDER, RarityId, SLOTS, SlotId, slotDef } from '../data/balance';
import { ZONES } from '../data/zones';

export interface Item {
  id: string;
  slot: SlotId;
  rarity: RarityId;
  ilvl: number; // monster level it dropped at
  up: number; // upgrade level, no hard cap
  zone: number;
  n?: number; // how many identical copies this stack holds (default 1)
}

export interface ItemStats {
  atk: number;
  hp: number;
  crit: number;
}

export const newId = (): string => Math.random().toString(36).slice(2, 10);

export function rollRarity(boss: boolean): RarityId {
  const weights = RARITY_ORDER.map((r) => (boss ? RARITIES[r].bossDrop : RARITIES[r].drop));
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  for (let i = 0; i < RARITY_ORDER.length; i++) {
    roll -= weights[i];
    if (roll < 0) return RARITY_ORDER[i];
  }
  return 'common';
}

export function makeItem(ilvl: number, zone: number, boss: boolean, rarity?: RarityId): Item {
  const slot = SLOTS[Math.floor(Math.random() * SLOTS.length)].id;
  return { id: newId(), slot, rarity: rarity ?? rollRarity(boss), ilvl, up: 0, zone };
}

export function itemStats(it: Item): ItemStats {
  const s = slotDef(it.slot);
  const r = RARITIES[it.rarity];
  const scale = Math.pow(B.gear.ilvlGrowth, it.ilvl - 1) * r.mult * Math.pow(1 + r.growth, it.up);
  return {
    atk: s.atk * scale,
    hp: s.hp * scale,
    // crit does not scale with item level, only with rarity and upgrades
    crit: s.crit * r.mult * Math.pow(1 + r.growth, it.up),
  };
}

/** Single number to compare items of the same slot. */
export function itemPower(it: Item): number {
  const st = itemStats(it);
  return st.atk + st.hp * 0.15 + st.crit * 400;
}

export function itemName(it: Item): string {
  const prefix = ZONES[it.zone]?.itemPrefix ?? 'Dream';
  return `${prefix} ${slotDef(it.slot).noun}`;
}

export function upgradeCost(it: Item): number {
  const g = B.gear;
  return Math.ceil(g.upgradeCostBase * Math.pow(g.upgradeCostIlvlGrowth, it.ilvl - 1) * Math.pow(g.upgradeCostGrowth, it.up));
}

export function overflowDust(it: Item): number {
  return Math.ceil(B.gear.overflowDustPerIlvl * Math.pow(B.gear.ilvlGrowth, it.ilvl - 1) * RARITIES[it.rarity].mult);
}

export const qty = (it: Item): number => it.n ?? 1;

/** Items with the same key are identical and stack in the bag. */
/** One entry in the collection: an item kind from one dream at one rarity. */
export const collectKey = (it: Pick<Item, 'slot' | 'zone' | 'rarity'>): string => `${it.slot}|${it.zone}|${it.rarity}`;

export const stackKey = (it: Item): string => `${it.slot}|${it.rarity}|${it.ilvl}|${it.zone}|${it.up}`;

export function nextRarity(r: RarityId): RarityId | null {
  const i = RARITY_ORDER.indexOf(r);
  return i < RARITY_ORDER.length - 1 ? RARITY_ORDER[i + 1] : null;
}
