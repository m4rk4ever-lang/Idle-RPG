import { B, FUSION_COUNT, FUSION_MAX, RARITY_ORDER, SlotId } from '../data/balance';
import { DREAMKNIGHT_PASSIVES, DREAMKNIGHT_SKILLS, ActiveSkillDef } from '../data/skills';
import { LAST_ZONE, MonsterDef, ZONES, ZoneDef, monsterLevel, monsterStats } from '../data/zones';
import { Emitter } from './emitter';
import { Item, discardValue, itemPower, itemStats, makeItem, nextRarity, overflowDust, upgradeCost, newId } from './items';
import { SaveState, writeState } from './save';

export interface Stats {
  maxHp: number;
  atk: number;
  interval: number;
  crit: number;
  critMult: number;
}

export interface ActiveSkill {
  def: ActiveSkillDef;
  rank: number;
  cd: number;
  mult: number;
}

export type BossKind = 'progress' | 'grind';

/** Collects what happened while the player was away (also used for boss rewards etc.). */
export interface Report {
  kills: number;
  xp: number;
  dust: number;
  levels: number;
  items: Record<string, number>;
  overflow: number;
  bossesWon: string[];
  bossFails: number;
}

export const emptyReport = (): Report => ({
  kills: 0,
  xp: 0,
  dust: 0,
  levels: 0,
  items: {},
  overflow: 0,
  bossesWon: [],
  bossFails: 0,
});

/**
 * All game rules that do not depend on rendering. The live combat and the offline
 * simulation both go through these methods, so they always give the same rewards.
 */
export class GameModel extends Emitter {
  stats!: Stats;

  constructor(public s: SaveState) {
    super();
    this.recalc();
  }

  // ---------- derived values ----------

  get zone(): ZoneDef {
    return ZONES[this.s.zoneIndex];
  }

  /** In the newest unlocked dream (and, in the last zone, the deepest unlocked Deeper Dream). */
  get atFrontier(): boolean {
    return this.s.zoneIndex === this.s.maxZone && (this.s.zoneIndex < LAST_ZONE || this.s.depth === this.s.maxDepth);
  }

  /** A newer dream is open that the player has not travelled to. */
  get newDreamWaiting(): boolean {
    return this.s.zoneIndex < this.s.maxZone || (this.s.zoneIndex === LAST_ZONE && this.s.depth < this.s.maxDepth);
  }

  get monsterLevel(): number {
    return monsterLevel(this.s.zoneIndex, this.s.depth);
  }

  get bossKillsNeeded(): number {
    return this.zone.killsForBoss;
  }

  monster(def: MonsterDef, boss: boolean) {
    return monsterStats(this.monsterLevel, def, boss);
  }

  xpToNext(level = this.s.level): number {
    return B.xp.base * Math.pow(B.xp.growth, level - 1);
  }

  rank(id: string): number {
    const skill = DREAMKNIGHT_SKILLS.find((k) => k.id === id);
    if (skill) return this.s.level >= skill.unlock ? 1 + (this.s.ranks[id] ?? 0) : 0;
    return this.s.ranks[id] ?? 0; // passives start at rank 0
  }

  get spentPoints(): number {
    return Object.values(this.s.ranks).reduce((a, b) => a + b, 0);
  }

  get skillPoints(): number {
    return this.s.level - 1 - this.spentPoints;
  }

  activeSkills(): ActiveSkill[] {
    return DREAMKNIGHT_SKILLS.filter((d) => d.implemented && this.s.level >= d.unlock)
      .slice(0, B.skills.loadoutSize)
      .map((def) => {
        const rank = this.rank(def.id);
        return {
          def,
          rank,
          cd: def.cd * Math.max(0.4, 1 - B.skills.cdReductionPerRank * (rank - 1)),
          mult: def.mult + def.multPerRank * (rank - 1),
        };
      });
  }

  equippedItem(slot: SlotId): Item | undefined {
    const id = this.s.equipped[slot];
    return id ? this.s.items.find((i) => i.id === id) : undefined;
  }

  isEquipped(it: Item): boolean {
    return this.s.equipped[it.slot] === it.id;
  }

  get bagCount(): number {
    return this.s.items.filter((i) => !this.isEquipped(i)).length;
  }

  recalc(): void {
    const h = B.hero;
    const g = Math.pow(h.growth, this.s.level - 1);
    let hp = h.hp * g;
    let atk = h.atk * g;
    let crit = h.crit;
    for (const slot of Object.keys(this.s.equipped) as SlotId[]) {
      const it = this.equippedItem(slot);
      if (!it) continue;
      const st = itemStats(it);
      hp += st.hp;
      atk += st.atk;
      crit += st.crit;
    }
    const plate = DREAMKNIGHT_PASSIVES[0];
    hp *= 1 + plate.perRank * this.rank(plate.id);
    this.stats = { maxHp: hp, atk, interval: h.interval, crit: Math.min(crit, h.maxCrit), critMult: h.critMult };
  }

  // ---------- rewards ----------

  gainXp(amount: number, report?: Report): void {
    this.s.xp += amount;
    if (report) report.xp += amount;
    let leveled = false;
    while (this.s.xp >= this.xpToNext()) {
      this.s.xp -= this.xpToNext();
      this.s.level++;
      leveled = true;
      if (report) report.levels++;
      this.emit('levelUp', this.s.level);
    }
    if (leveled) {
      this.recalc();
      this.emit('changed');
    }
  }

  addDust(amount: number, report?: Report): void {
    this.s.dust += amount;
    if (report) report.dust += amount;
  }

  addItem(it: Item, report?: Report): void {
    if (this.bagCount >= B.gear.inventoryCap) {
      const d = overflowDust(it);
      this.addDust(d, report);
      if (report) report.overflow++;
      this.emit('bagFull', d);
      return;
    }
    this.s.items.push(it);
    if (report) report.items[it.rarity] = (report.items[it.rarity] ?? 0) + 1;
    this.emit('loot', it);
    this.emit('changed');
  }

  /** A normal monster died. Returns the dropped item, if any. */
  onKill(def: MonsterDef, report?: Report): Item | null {
    const m = this.monster(def, false);
    this.s.totals.kills++;
    if (this.atFrontier) this.s.kills = Math.min(this.bossKillsNeeded, this.s.kills + 1);
    if (this.s.grindBoss) this.s.grindKills++;
    this.gainXp(m.xp, report);
    this.addDust(m.dust, report);
    if (report) report.kills++;
    if (Math.random() < B.gear.dropChance) {
      const it = makeItem(this.monsterLevel, this.s.zoneIndex, false);
      this.addItem(it, report);
      return it;
    }
    return null;
  }

  /** Ready for the boss that opens the next dream: the player still has to challenge it. */
  get bossReady(): boolean {
    return this.atFrontier && this.s.kills >= this.bossKillsNeeded;
  }

  /** The boss of this dream has been beaten before, so it may be farmed. */
  get canGrindBoss(): boolean {
    return !this.atFrontier;
  }

  /**
   * Which boss fight comes next, if any. Bosses only ever appear because the player asked:
   * a challenge they tapped ('progress'), or grinding they switched on ('grind').
   */
  nextBoss(): BossKind | null {
    if (this.s.pendingBoss && this.bossReady) return 'progress';
    if (this.s.grindBoss && this.canGrindBoss && this.s.grindKills >= B.boss.grindKills) return 'grind';
    return null;
  }

  onBossWin(kind: BossKind, report?: Report): void {
    const boss = this.zone.boss;
    const m = this.monster(boss, true);
    this.gainXp(m.xp, report);
    this.addDust(m.dust, report);
    for (let i = 0; i < B.boss.drops; i++) this.addItem(makeItem(this.monsterLevel, this.s.zoneIndex, true), report);
    this.s.totals.bosses++;
    if (report) report.bossesWon.push(boss.name);
    if (kind === 'grind') {
      this.s.grindKills = 0;
      this.emit('changed');
      return;
    }
    this.s.kills = 0;
    this.s.pendingBoss = false;
    if (this.s.zoneIndex < LAST_ZONE) {
      // the next dream opens, but the player travels there themselves
      this.s.maxZone = Math.max(this.s.maxZone, this.s.zoneIndex + 1);
      this.emit('zoneUnlocked', { name: ZONES[this.s.maxZone].name, depth: 0 });
    } else {
      // a deeper dream opens; the player chooses when to go down
      this.s.maxDepth = Math.max(this.s.maxDepth, this.s.depth + 1);
      this.emit('zoneUnlocked', { name: ZONES[LAST_ZONE].name, depth: this.s.maxDepth });
    }
    this.emit('changed');
  }

  onBossFail(kind: BossKind, report?: Report): void {
    // a failed challenge keeps the kills: the player may try again whenever they like
    if (kind === 'grind') this.s.grindKills = 0;
    this.s.pendingBoss = false;
    if (report) report.bossFails++;
    this.emit('changed');
  }

  // ---------- player actions ----------

  travel(zoneIndex: number): void {
    if (zoneIndex < 0 || zoneIndex > this.s.maxZone || zoneIndex === this.s.zoneIndex) return;
    this.s.zoneIndex = zoneIndex;
    this.s.pendingBoss = false;
    this.s.grindKills = 0;
    this.emit('zoneChanged');
    this.emit('changed');
  }

  /** Pick a Deeper Dream in the last zone (0 = the dream itself). */
  setDepth(depth: number): void {
    if (this.s.zoneIndex !== LAST_ZONE) return;
    const d = Math.max(0, Math.min(this.s.maxDepth, depth));
    if (d === this.s.depth) return;
    this.s.depth = d;
    this.s.pendingBoss = false;
    this.s.grindKills = 0;
    this.emit('zoneChanged');
    this.emit('changed');
  }

  /** Go to the newest dream: the next zone, or the deepest unlocked Deeper Dream. */
  goToFrontier(): void {
    if (this.s.zoneIndex !== this.s.maxZone) this.travel(this.s.maxZone);
    if (this.s.zoneIndex === LAST_ZONE) this.setDepth(this.s.maxDepth);
  }

  setGrindBoss(on: boolean): void {
    this.s.grindBoss = on;
    this.s.grindKills = 0;
    this.emit('changed');
  }

  challengeBoss(): void {
    if (this.bossReady) {
      this.s.pendingBoss = true;
      this.emit('changed');
    }
  }

  setLook(look: 'm' | 'f'): void {
    this.s.look = look;
    this.emit('lookChanged');
    this.emit('changed');
  }

  equip(id: string): void {
    const it = this.s.items.find((i) => i.id === id);
    if (!it) return;
    this.s.equipped[it.slot] = it.id;
    this.recalc();
    this.emit('changed');
  }

  upgradeCap(): number {
    return B.gear.softCapMult * this.s.level;
  }

  upgrade(id: string): boolean {
    const it = this.s.items.find((i) => i.id === id);
    if (!it || it.up >= this.upgradeCap()) return false;
    const cost = upgradeCost(it);
    if (this.s.dust < cost) return false;
    this.s.dust -= cost;
    it.up++;
    this.recalc();
    this.emit('changed');
    return true;
  }

  /** Other unequipped items that could be fused together with this one. */
  /** Throw an item away for a little Dreamdust. Equipped and locked items are safe. */
  discard(id: string): number {
    const it = this.s.items.find((i) => i.id === id);
    if (!it || it.locked || this.isEquipped(it)) return 0;
    const d = discardValue(it);
    this.s.items = this.s.items.filter((i) => i !== it);
    this.addDust(d);
    this.emit('changed');
    return d;
  }

  toggleLock(id: string): void {
    const it = this.s.items.find((i) => i.id === id);
    if (!it) return;
    it.locked = !it.locked;
    this.emit('changed');
  }

  /**
   * What "Clean up" would throw away: unlocked spare items weaker than what is worn in
   * their slot, except those that can still be fused (3 of a kind).
   */
  cleanupCandidates(): Item[] {
    return this.s.items.filter((it) => {
      if (it.locked || this.isEquipped(it)) return false;
      const cur = this.equippedItem(it.slot);
      if (!cur || itemPower(it) >= itemPower(cur)) return false;
      return !this.canFuse(it);
    });
  }

  cleanup(): { count: number; dust: number } {
    const list = this.cleanupCandidates();
    let dust = 0;
    for (const it of list) dust += this.discard(it.id);
    return { count: list.length, dust };
  }

  fusionPartners(it: Item): Item[] {
    return this.s.items
      .filter((o) => o.id !== it.id && o.slot === it.slot && o.rarity === it.rarity && !this.isEquipped(o) && !o.locked)
      .sort((a, b) => a.up - b.up || a.ilvl - b.ilvl);
  }

  canFuse(it: Item): boolean {
    const next = nextRarity(it.rarity);
    if (!next || RARITY_ORDER.indexOf(next) > RARITY_ORDER.indexOf(FUSION_MAX)) return false;
    return this.fusionPartners(it).length >= FUSION_COUNT - 1;
  }

  fuse(id: string): Item | null {
    const it = this.s.items.find((i) => i.id === id);
    if (!it || !this.canFuse(it)) return null;
    const used = [it, ...this.fusionPartners(it).slice(0, FUSION_COUNT - 1)];
    const result: Item = {
      id: newId(),
      slot: it.slot,
      rarity: nextRarity(it.rarity)!,
      ilvl: Math.max(...used.map((u) => u.ilvl)),
      up: Math.max(...used.map((u) => u.up)),
      zone: Math.max(...used.map((u) => u.zone)),
    };
    const wasEquipped = this.isEquipped(it);
    const usedIds = new Set(used.map((u) => u.id));
    this.s.items = this.s.items.filter((i) => !usedIds.has(i.id));
    this.s.items.push(result);
    if (wasEquipped) this.s.equipped[it.slot] = result.id;
    this.recalc();
    this.emit('changed');
    return result;
  }

  addRank(id: string): void {
    if (this.skillPoints <= 0) return;
    const skill = DREAMKNIGHT_SKILLS.find((k) => k.id === id);
    if (skill && (!skill.implemented || this.s.level < skill.unlock)) return;
    const passive = DREAMKNIGHT_PASSIVES.find((p) => p.id === id);
    if (passive && !passive.implemented) return;
    if (!skill && !passive) return;
    const current = this.s.ranks[id] ?? 0;
    if (current + (skill ? 1 : 0) >= B.skills.maxRank) return;
    this.s.ranks[id] = current + 1;
    this.recalc();
    this.emit('changed');
  }

  respec(): void {
    this.s.ranks = {};
    this.recalc();
    this.emit('changed');
  }

  save(): void {
    this.s.lastSeen = Date.now();
    writeState(this.s);
  }
}
