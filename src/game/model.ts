import { B, FUSION_COUNT, FUSION_MAX, RARITY_ORDER, RarityId, SlotId } from '../data/balance';
import { DREAMKNIGHT_PASSIVES, DREAMKNIGHT_SKILLS, ActiveSkillDef } from '../data/skills';
import { BonusKind, COMPANIONS, CompanionSkill, MAX_PARTY, companionDef } from '../data/companions';
import { LAST_ZONE, MonsterDef, STAGES, ZONES, ZoneDef, blockBossStage, eliteChance, isBossStage, monsterLevel, monsterStats, stageGroup } from '../data/zones';
import { Emitter } from './emitter';
import { Item, collectKey, itemStats, makeItem, nextRarity, overflowDust, upgradeCost, newId, qty, stackKey } from './items';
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
    this.normalizeBag(); // older saves kept every duplicate as its own item
    for (const it of this.s.items) this.collect(it); // older saves had no collection yet
    // companions rescued by bosses that were beaten before companions existed
    ZONES.forEach((z, i) => {
      if (z.rescues && (i < this.s.maxZone || this.best(i) > STAGES)) this.joinCompanion(z.rescues, true);
    });
    this.recalc();
  }

  // ---------- derived values ----------

  get zone(): ZoneDef {
    return ZONES[this.s.zoneIndex];
  }

  /** Highest unlocked stage of a dream (0 = not open). */
  best(zoneIndex = this.s.zoneIndex): number {
    return zoneIndex > this.s.maxZone ? 0 : Math.max(1, this.s.stageBest[zoneIndex] ?? 1);
  }

  /** On the highest unlocked stage of the newest dream: kills here push the story on. */
  get atFrontier(): boolean {
    return this.s.zoneIndex === this.s.maxZone && this.s.stage === this.best();
  }

  /** A newer dream is open that the player has not travelled to. */
  get newDreamWaiting(): boolean {
    return this.s.zoneIndex < this.s.maxZone;
  }

  get monsterLevel(): number {
    return monsterLevel(this.s.zoneIndex, this.s.stage);
  }

  /** Kills needed to clear the current stage (or, on a boss stage, before the boss shows up). */
  get stageKillsNeeded(): number {
    return this.zone.stageKills;
  }

  get onBossStage(): boolean {
    return isBossStage(this.s.stage);
  }

  /** Kill progress counts on the highest unlocked stage of any dream. */
  get onTopStage(): boolean {
    return this.s.stage === this.best();
  }

  group(): [number, number] {
    return stageGroup(this.zone, this.s.stage);
  }

  eliteChance(): number {
    return eliteChance(this.s.stage);
  }

  monster(def: MonsterDef, boss: boolean, elite = false) {
    return monsterStats(this.monsterLevel, def, boss, elite);
  }

  /** One number for "how strong is the hero", used to decide when to climb past a wall. */
  power(): number {
    return this.stats.atk * this.stats.maxHp;
  }

  private canClimbTo(stage: number): boolean {
    if (!this.s.wall || stage < this.s.wall) return true;
    return this.power() >= this.s.wallPower * B.stage.wallRetryPower;
  }

  /** The hero was knocked out on a normal stage: with auto on, drop back and farm one lower. */
  onHeroDeath(): void {
    if (!this.s.autoStage || this.s.stage <= 1 || this.s.pendingBoss) return;
    this.s.wall = this.s.stage;
    this.s.wallPower = this.power();
    this.s.stage--;
    this.emit('stageChanged', { stage: this.s.stage, why: 'wall' });
    this.emit('changed');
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

  /** Bag slots in use: a stack of identical items takes one slot. */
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
    const critMult = h.critMult + this.passive('vigils_rhythm');
    this.stats = { maxHp: hp, atk, interval: h.interval, crit: Math.min(crit, h.maxCrit), critMult };
  }

  /** Total effect of a passive (perRank × rank), 0 when it has no ranks. */
  passive(id: string): number {
    const p = DREAMKNIGHT_PASSIVES.find((x) => x.id === id);
    return p && p.implemented ? p.perRank * this.rank(id) : 0;
  }

  // ---------- companions ----------

  hasCompanion(id: string): boolean {
    return !!this.s.companions[id];
  }

  inParty(id: string): boolean {
    return this.s.party.includes(id);
  }

  /** Slots open with certain companions (Pip, Brom, Moira); others can wait on the bench. */
  get partySlots(): number {
    return Math.min(MAX_PARTY, Object.keys(this.s.companions).filter((id) => companionDef(id)?.opensSlot).length);
  }

  companionLevel(id: string): number {
    return this.s.companions[id]?.level ?? 0;
  }

  joinCompanion(id: string, silent = false): void {
    if (this.hasCompanion(id) || !companionDef(id)) return;
    this.s.companions[id] = { level: 1, xp: 0 };
    if (this.s.party.length < this.partySlots) this.s.party.push(id);
    if (!silent) this.emit('companionJoined', id);
    this.emit('changed');
  }

  setInParty(id: string, on: boolean): void {
    if (!this.hasCompanion(id)) return;
    if (!on) this.s.party = this.s.party.filter((p) => p !== id);
    else if (!this.inParty(id) && this.s.party.length < this.partySlots) this.s.party.push(id);
    this.emit('changed');
  }

  /** Strength of a companion skill at the companion's level (share of hero attack or max HP). */
  skillPower(id: string, sk: CompanionSkill): number {
    const l = this.companionLevel(id);
    if (!l || sk.base === undefined) return 0;
    return Math.min(sk.max ?? Infinity, sk.base + (sk.perLevel ?? 0) * (l - 1));
  }

  /** Every skill of every companion in the party. */
  partySkills(): { id: string; k: number; sk: CompanionSkill; power: number }[] {
    const out: { id: string; k: number; sk: CompanionSkill; power: number }[] = [];
    for (const id of this.s.party) {
      const d = companionDef(id);
      if (!d) continue;
      d.skills.forEach((sk, k) => out.push({ id, k, sk, power: this.skillPower(id, sk) }));
    }
    return out;
  }

  /** Combined fixed bonus of this kind from the party (multipliers multiply, regen adds up). */
  partyBonus(kind: BonusKind): number {
    let v = kind === 'regen' ? 0 : 1;
    for (const id of this.s.party) {
      const d = companionDef(id);
      if (d?.bonusKind !== kind) continue;
      v = kind === 'regen' ? v + d.bonusValue : v * d.bonusValue;
    }
    return v;
  }

  damageTakenMult(): number {
    return this.partyBonus('damageTaken');
  }

  offlineMult(): number {
    return this.partyBonus('offline');
  }

  private companionXp(amount: number): void {
    for (const id of this.s.party) {
      const c = this.s.companions[id];
      if (!c || c.level >= this.s.level) continue; // companions never outgrow the hero
      c.xp += amount;
      while (c.level < this.s.level && c.xp >= this.xpToNext(c.level)) {
        c.xp -= this.xpToNext(c.level);
        c.level++;
        this.emit('companionLevel', { id, level: c.level });
      }
      if (c.level >= this.s.level) c.xp = 0;
    }
  }

  get companions() {
    return COMPANIONS;
  }

  // ---------- rewards ----------

  /** Time used for timed boosts; the offline simulation moves it through the absence. */
  simTime: number | null = null;
  clock(): number {
    return this.simTime ?? Date.now();
  }

  xpMult(): number {
    return this.clock() < this.s.xpBoostUntil ? 1.5 : 1;
  }

  /** Reward multiplier for kills; the offline simulation raises it for Pip's bonus. */
  rewardMult = 1;

  gainXp(amount: number, report?: Report): void {
    amount *= this.xpMult();
    this.companionXp(amount);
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

  /** Remember that this kind of item has been found (the collection never forgets). */
  collect(it: Item): void {
    const k = collectKey(it);
    if (!this.s.collected.includes(k)) this.s.collected.push(k);
  }

  isCollected(k: string): boolean {
    return this.s.collected.includes(k);
  }

  /** All owned items of one collection entry: the worn one first, then by item level. */
  itemsOf(k: string): Item[] {
    return this.s.items
      .filter((i) => collectKey(i) === k)
      .sort((a, b) => Number(this.isEquipped(b)) - Number(this.isEquipped(a)) || b.ilvl - a.ilvl); // stable otherwise: upgrading never reshuffles the list
  }

  addItem(it: Item, report?: Report): void {
    this.collect(it);
    const stack = this.s.items.find((o) => !this.isEquipped(o) && stackKey(o) === stackKey(it));
    if (stack) {
      stack.n = qty(stack) + 1;
      if (report) report.items[it.rarity] = (report.items[it.rarity] ?? 0) + 1;
      this.emit('loot', it);
      this.emit('changed');
      return;
    }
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
  onKill(def: MonsterDef, report?: Report, elite = false): Item | null {
    const m = this.monster(def, false, elite);
    this.s.totals.kills++;
    if (this.s.grindBoss) this.s.grindKills++;
    this.gainXp(m.xp * this.rewardMult, report);
    this.addDust(m.dust * this.rewardMult * this.partyBonus('dust'), report);
    if (report) report.kills++;
    this.stageProgress();
    const chance = B.gear.dropChance * (elite ? B.stage.elite.drop : 1);
    if (Math.random() < chance) {
      const it = makeItem(this.monsterLevel, this.s.zoneIndex, false);
      this.addItem(it, report);
      return it;
    }
    return null;
  }

  /** Kills on the top stage clear it; with auto on the hero walks on (and back up after a wall). */
  private stageProgress(): void {
    const s = this.s;
    if (this.onTopStage) {
      s.stageKills = Math.min(this.stageKillsNeeded, s.stageKills + 1);
      if (!this.onBossStage && s.stageKills >= this.stageKillsNeeded) {
        s.stageBest[s.zoneIndex] = s.stage + 1;
        s.stageKills = 0;
        this.emit('stageCleared', s.stage);
      }
    }
    if (s.autoStage && s.stage < this.best() && this.canClimbTo(s.stage + 1)) {
      s.stage++;
      if (s.wall && s.stage >= s.wall) s.wall = 0;
      this.emit('stageChanged', { stage: s.stage, why: 'auto' });
      this.emit('changed');
    }
  }

  /** Ready for the boss that closes this block of stages: the player still has to challenge it. */
  get bossReady(): boolean {
    return this.onTopStage && this.onBossStage && !this.canGrindBoss && this.s.stageKills >= this.stageKillsNeeded;
  }

  /** The boss of this block of stages has been beaten before, so it may be farmed. */
  get canGrindBoss(): boolean {
    return this.best() > blockBossStage(this.s.stage) || this.s.zoneIndex < this.s.maxZone;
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
    this.addDust(m.dust * this.partyBonus('dust'), report);
    for (let i = 0; i < B.boss.drops; i++) this.addItem(makeItem(this.monsterLevel, this.s.zoneIndex, true), report);
    this.s.totals.bosses++;
    if (report) report.bossesWon.push(boss.name);
    if (kind === 'grind') {
      this.s.grindKills = 0;
      this.emit('changed');
      return;
    }
    this.s.stageKills = 0;
    this.s.pendingBoss = false;
    const first = this.s.stage === STAGES;
    if (first && this.zone.rescues) this.joinCompanion(this.zone.rescues);
    if (first && this.s.zoneIndex < LAST_ZONE) {
      // the next dream opens, but the player travels there themselves
      this.s.maxZone = Math.max(this.s.maxZone, this.s.zoneIndex + 1);
      this.s.stageBest[this.s.maxZone] = Math.max(1, this.s.stageBest[this.s.maxZone] ?? 1);
      this.emit('zoneUnlocked', { name: ZONES[this.s.maxZone].name, stage: 0 });
    } else {
      // the last dream goes on: ten more stages open up
      this.s.stageBest[this.s.zoneIndex] = this.s.stage + 1;
      this.emit('zoneUnlocked', { name: this.zone.name, stage: this.s.stage + 1 });
      if (this.s.autoStage) {
        this.s.stage++;
        this.emit('stageChanged', { stage: this.s.stage, why: 'auto' });
      }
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

  /** Travel to a dream; you arrive on its highest unlocked stage. */
  travel(zoneIndex: number): void {
    if (zoneIndex < 0 || zoneIndex > this.s.maxZone || zoneIndex === this.s.zoneIndex) return;
    this.s.zoneIndex = zoneIndex;
    this.s.stage = this.best(zoneIndex);
    this.s.stageKills = 0;
    this.s.wall = 0;
    this.s.pendingBoss = false;
    this.s.grindKills = 0;
    this.emit('zoneChanged');
    this.emit('changed');
  }

  /** Pick a stage yourself. Going down to farm switches auto-advance off, or it would climb back. */
  setStage(stage: number): void {
    const st = Math.max(1, Math.min(this.best(), stage));
    if (st === this.s.stage) return;
    if (st < this.s.stage) this.s.autoStage = false;
    this.s.stage = st;
    this.s.wall = 0;
    this.s.pendingBoss = false;
    this.s.grindKills = 0;
    this.emit('zoneChanged');
    this.emit('changed');
  }

  setAutoStage(on: boolean): void {
    this.s.autoStage = on;
    this.s.wall = 0;
    this.emit('changed');
  }

  /** Go to the newest dream, on its highest unlocked stage. */
  goToFrontier(): void {
    if (this.s.zoneIndex !== this.s.maxZone) this.travel(this.s.maxZone);
    else this.setStage(this.best());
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

  // ---------- inventory: identical spare items share one stack ----------

  /** Pull a single item off a stack so it can be worn, upgraded or fused on its own. */
  private takeOne(it: Item): Item {
    if (qty(it) <= 1) return it;
    it.n = qty(it) - 1;
    const one: Item = { ...it, id: newId(), n: 1 };
    this.s.items.push(one);
    return one;
  }

  /**
   * Merge identical spare items into stacks (equipped items always stand alone).
   * `apart`: an item that was just upgraded stays its own entry, so the player keeps looking at it.
   */
  normalizeBag(apart?: Item): void {
    const stacks = new Map<string, Item>();
    const out: Item[] = [];
    for (const it of this.s.items) {
      if (this.isEquipped(it)) {
        if (qty(it) > 1) {
          // never wear a stack: keep one on, put the rest back in the bag
          out.push({ ...it, id: newId(), n: qty(it) - 1 });
          it.n = 1;
        }
        out.push(it);
        continue;
      }
      if (it === apart) {
        out.push(it);
        continue;
      }
      const k = stackKey(it);
      const st = stacks.get(k);
      if (st) st.n = qty(st) + qty(it);
      else {
        stacks.set(k, it);
        out.push(it);
      }
    }
    // second pass: the split-off rest of a worn stack may match another stack
    this.s.items = out;
    const key = (i: Item) => (this.isEquipped(i) || i === apart ? i.id : stackKey(i));
    if (out.length !== new Set(out.map(key)).size) this.normalizeBag(apart);
  }

  equip(id: string): void {
    const found = this.s.items.find((i) => i.id === id);
    if (!found) return;
    const it = this.takeOne(found);
    this.s.equipped[it.slot] = it.id;
    this.normalizeBag(); // the item taken off joins its stack again
    this.recalc();
    this.emit('changed');
  }

  upgradeCap(): number {
    return B.gear.softCapMult * this.s.level;
  }

  /** Upgrades one item (taken off its stack if needed) and returns it. */
  upgrade(id: string): Item | null {
    const found = this.s.items.find((i) => i.id === id);
    if (!found || found.up >= this.upgradeCap()) return null;
    const cost = upgradeCost(found);
    if (this.s.dust < cost) return null;
    this.s.dust -= cost;
    const it = this.takeOne(found);
    it.up++;
    this.normalizeBag(it); // the upgraded copy stays on its own instead of joining another stack
    this.recalc();
    this.emit('changed');
    return it;
  }

  /** Spare items of the same slot and rarity that can be fused with this one. */
  fusionPartners(it: Item): Item[] {
    return this.s.items
      .filter((o) => o.id !== it.id && o.slot === it.slot && o.rarity === it.rarity && !this.isEquipped(o))
      .sort((a, b) => a.up - b.up || a.ilvl - b.ilvl);
  }

  /** How many items (counting stacks) could go into a fusion with this one, itself included. */
  fusionUnits(it: Item): number {
    return qty(it) + this.fusionPartners(it).reduce((a, o) => a + qty(o), 0);
  }

  canFuse(it: Item): boolean {
    const next = nextRarity(it.rarity);
    if (!next || RARITY_ORDER.indexOf(next) > RARITY_ORDER.indexOf(FUSION_MAX)) return false;
    return this.fusionUnits(it) >= FUSION_COUNT;
  }

  fuse(id: string): Item | null {
    const it = this.s.items.find((i) => i.id === id);
    if (!it || !this.canFuse(it)) return null;
    // use this item (or stack) first, then the weakest partners
    let need = FUSION_COUNT;
    const used: Item[] = [];
    for (const src of [it, ...this.fusionPartners(it)]) {
      if (need <= 0) break;
      const take = Math.min(qty(src), need);
      need -= take;
      used.push(src);
      src.n = qty(src) - take;
    }
    const result: Item = {
      id: newId(),
      slot: it.slot,
      rarity: nextRarity(it.rarity)!,
      ilvl: Math.max(...used.map((u) => u.ilvl)),
      up: Math.max(...used.map((u) => u.up)),
      zone: Math.max(...used.map((u) => u.zone)),
    };
    const wasEquipped = this.isEquipped(it);
    this.s.items = this.s.items.filter((i) => qty(i) > 0);
    this.s.items.push(result);
    this.collect(result);
    if (wasEquipped) this.s.equipped[it.slot] = result.id;
    this.normalizeBag();
    this.recalc();
    this.emit('changed');
    return result;
  }

  /** How many fusions "Fuse all" would start with (spare items only; results may fuse on). */
  fusableSets(): number {
    const units = new Map<string, number>();
    for (const it of this.s.items) {
      if (this.isEquipped(it)) continue;
      const next = nextRarity(it.rarity);
      if (!next || RARITY_ORDER.indexOf(next) > RARITY_ORDER.indexOf(FUSION_MAX)) continue;
      const k = `${it.slot}|${it.rarity}`;
      units.set(k, (units.get(k) ?? 0) + qty(it));
    }
    let n = 0;
    for (const u of units.values()) n += Math.floor(u / FUSION_COUNT);
    return n;
  }

  /**
   * Fuses every spare item that can be fused, lowest tier first, so new Rares can go on to
   * become Epics in the same go. Worn items are never touched. Returns what was made.
   */
  fuseAll(): Partial<Record<RarityId, number>> {
    const made: Partial<Record<RarityId, number>> = {};
    for (let guard = 0; guard < 10000; guard++) {
      const it = this.s.items
        .filter((i) => !this.isEquipped(i) && this.canFuse(i))
        .sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity))[0];
      if (!it) break;
      const res = this.fuse(it.id);
      if (!res) break;
      made[res.rarity] = (made[res.rarity] ?? 0) + 1;
    }
    return made;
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
    // never move backwards: turning the clock back cannot create offline time or gifts
    this.s.lastSeen = Math.max(this.s.lastSeen, Date.now());
    writeState(this.s);
  }
}
