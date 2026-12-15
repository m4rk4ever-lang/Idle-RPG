// All tuning knobs live here. Numbers are a starting point, to be tuned with play-testing.

export const B = {
  saveKey: 'dreamwalkers.save.v1',
  autosaveSeconds: 10,

  offline: {
    capHours: 8,
    minSeconds: 60, // shorter absences are not reported
    nightStartHour: 0,
    nightEndHour: 6,
    nightMinOverlapHours: 3,
    chunkSeconds: 60,
  },

  hero: {
    hp: 120,
    atk: 12,
    interval: 0.9, // seconds between auto-attacks
    crit: 0.05,
    critMult: 2,
    growth: 1.09, // per level, for hp and atk
    regenFight: 0.01, // fraction of max hp per second while fighting
    healTravel: 0.35, // fraction of max hp per second between fights
    maxCrit: 0.6,
  },

  xp: { base: 20, growth: 1.18 },

  monster: {
    hp: 28,
    atk: 5,
    hpGrowth: 1.18,
    atkGrowth: 1.16,
    interval: 1.4,
    xp: 5,
    xpGrowth: 1.14,
    dust: 3,
    dustGrowth: 1.13,
  },

  boss: {
    hpMult: 18, atkMult: 2.2, xpMult: 15, dustMult: 20, timer: 30, grindKills: 10, drops: 2,
    // signature slam: the boss winds up (visible), then hits hard. Tapping during the
    // wind-up braces the hero. Braced, a fight is about as hard as before the slam existed;
    // ignored, it costs ~25 % more HP. Offline grinding assumes nobody taps.
    slamFirst: 4, slamEvery: 7, slamWindup: 1.3, slamMult: 1.8, bracedMult: 0.25,
    enrageAt: 0.3, enrageSpeed: 1.3, // below 30 % HP the boss attacks 30 % faster
    // live fights last at least this long, even when the hero is far stronger (the boss
    // grows to match): a boss should be a show, not a one-hit. Never decides win or loss.
    minFight: 14,
    slamFloor: 0.18, // an unbraced slam takes at least this share of max HP
  },

  world: {
    heroX: 210, // the hero stays at this screen x; walking scrolls the world instead
    heroFront: 55, // px from heroX to the hero's front, where sword hits land
    reachFactor: 0.8, // enemy centre = hero front + half its width × this (1 = edges just touch)
    bossReachFactor: 1.05, // big bosses stand a little apart so they don't cover the hero
    queueGap: 0.8, // waiting enemies stand this share of their widths apart (overlap a bit)
    spawnX: 780, // just off the right edge of the 720px view
    heroWalk: 200, // px/s the world scrolls while the hero walks
    enemyWalk: 60, // px/s enemies walk towards the hero on their own
    travelTime: 1.0, // walking with nothing on screen after a fight, before the next group appears
    hitDelay: 0.11, // s between the start of a swing and its damage (matches the windup frame)
    enemyHitDelay: 0.2, // wind-up + lunge of the enemy attack animation
    respawnTime: 3,
    slowFactor: 0.6,
    slowDuration: 3,
  },

  stage: {
    perZone: 10, // stage 10 of each zone is the boss stage
    endlessLevels: 1, // last zone: monster levels per stage (it goes on forever, a boss every 10 stages)
    eliteFrom: 4, // elites start appearing at this stage
    eliteBase: 0.04, // chance per monster at eliteFrom
    elitePerStage: 0.02,
    eliteMax: 0.25,
    elite: { hp: 3, atk: 1.5, reward: 3, drop: 3, scale: 1.22 },
    groupEvery: 4, // one more monster in the largest groups every this many stages
    maxGroup: 5,
    wallRetryPower: 1.1, // after being pushed back, climb again once 10% stronger
  },

  gear: {
    dropChance: 0.05,
    inventoryCap: 40,
    ilvlGrowth: 1.15,
    upgradeCostBase: 15,
    upgradeCostGrowth: 1.2,
    upgradeCostIlvlGrowth: 1.13,
    softCapMult: 2, // item upgrade level max = 2x hero level
    overflowDustPerIlvl: 4,
  },

  skills: { maxRank: 20, cdReductionPerRank: 0.02, loadoutSize: 4 },
};

export type RarityId = 'common' | 'rare' | 'epic' | 'lucid' | 'nightmare';
export const RARITY_ORDER: RarityId[] = ['common', 'rare', 'epic', 'lucid', 'nightmare'];

export interface RarityDef {
  name: string;
  color: string;
  mult: number; // base stat multiplier
  growth: number; // compounding stat growth per upgrade level
  drop: number; // weight for normal drops
  bossDrop: number; // weight for boss drops
}

export const RARITIES: Record<RarityId, RarityDef> = {
  common: { name: 'Common', color: '#b8b8c8', mult: 1, growth: 0.01, drop: 80, bossDrop: 40 },
  rare: { name: 'Rare', color: '#5fd37a', mult: 1.6, growth: 0.015, drop: 17, bossDrop: 45 },
  epic: { name: 'Epic', color: '#5aa8ff', mult: 2.5, growth: 0.02, drop: 3, bossDrop: 15 },
  lucid: { name: 'Lucid', color: '#b57bff', mult: 4, growth: 0.03, drop: 0, bossDrop: 0 },
  nightmare: { name: 'Nightmare', color: '#ff4d6d', mult: 6.5, growth: 0.04, drop: 0, bossDrop: 0 },
};

/** Dream Fusion goes up to and including this rarity; Nightmare is smith-only. */
export const FUSION_MAX: RarityId = 'lucid';
export const FUSION_COUNT = 3;

export type SlotId = 'weapon' | 'helm' | 'armor' | 'boots' | 'charm';

export interface SlotDef {
  id: SlotId;
  name: string;
  noun: string;
  icon: string;
  atk: number;
  hp: number;
  crit: number;
}

export const SLOTS: SlotDef[] = [
  { id: 'weapon', name: 'Weapon', noun: 'Sword', icon: '🗡️', atk: 4, hp: 0, crit: 0 },
  { id: 'helm', name: 'Helm', noun: 'Helm', icon: '⛑️', atk: 0, hp: 25, crit: 0 },
  { id: 'armor', name: 'Armor', noun: 'Plate', icon: '🛡️', atk: 0, hp: 40, crit: 0 },
  { id: 'boots', name: 'Boots', noun: 'Greaves', icon: '🥾', atk: 1.5, hp: 10, crit: 0 },
  { id: 'charm', name: 'Charm', noun: 'Charm', icon: '🔮', atk: 1, hp: 0, crit: 0.012 },
];

export const slotDef = (id: SlotId): SlotDef => SLOTS.find((s) => s.id === id)!;
