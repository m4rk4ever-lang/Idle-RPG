export interface ActiveSkillDef {
  id: string;
  name: string;
  unlock: number; // hero level
  cd: number; // seconds
  mult: number; // damage multiplier on attack
  multPerRank: number;
  aoe: boolean;
  shield?: boolean; // mult is a share of max HP that becomes a damage shield, not damage
  desc: string;
  implemented: boolean; // false = shown in the pool, arrives in a later build
}

export interface PassiveDef {
  id: string;
  name: string;
  desc: string;
  perRank: number;
  implemented: boolean;
}

export const DREAMKNIGHT_SKILLS: ActiveSkillDef[] = [
  {
    id: 'dreamsteel_strike',
    name: 'Dreamsteel Strike',
    unlock: 1,
    cd: 6,
    mult: 2.5,
    multPerRank: 0.3,
    aoe: false,
    desc: 'A heavy blow with a blade of forged dreamsteel.',
    implemented: true,
  },
  {
    id: 'somnic_wave',
    name: 'Somnic Wave',
    unlock: 5,
    cd: 10,
    mult: 1.5,
    multPerRank: 0.2,
    aoe: true,
    desc: 'A crescent shockwave that hits every enemy and slows them.',
    implemented: true,
  },
  {
    id: 'aegis_of_waking',
    name: 'Aegis of Waking',
    unlock: 10,
    cd: 14,
    mult: 0.15,
    multPerRank: 0.01,
    aoe: false,
    shield: true,
    desc: 'A shield of light that absorbs damage.',
    implemented: true,
  },
  { id: 'oath_of_the_watch', name: 'Oath of the Watch', unlock: 15, cd: 0, mult: 0, multPerRank: 0, aoe: false, desc: 'Draws all attention and takes less damage.', implemented: false },
  { id: 'starfall_charge', name: 'Starfall Charge', unlock: 22, cd: 0, mult: 0, multPerRank: 0, aoe: true, desc: 'Charges like a falling star through a line of enemies.', implemented: false },
  { id: 'nocturne_hymn', name: 'Nocturne Hymn', unlock: 30, cd: 0, mult: 0, multPerRank: 0, aoe: false, desc: 'A battle hymn that heals the party over time.', implemented: false },
  { id: 'phantom_legion', name: 'Phantom Legion', unlock: 40, cd: 0, mult: 0, multPerRank: 0, aoe: true, desc: 'Phantom knights from forgotten dreams join the fight.', implemented: false },
  { id: 'eclipse_verdict', name: 'Eclipse Verdict', unlock: 50, cd: 0, mult: 0, multPerRank: 0, aoe: true, desc: 'The screen goes dark, then one devastating strike.', implemented: false },
];

export const DREAMKNIGHT_PASSIVES: PassiveDef[] = [
  { id: 'moonforged_plate', name: 'Moonforged Plate', desc: '+5% max HP per rank.', perRank: 0.05, implemented: true },
  { id: 'vigils_rhythm', name: "Vigil's Rhythm", desc: 'Every 5th attack is a critical hit. +5% critical damage per rank.', perRank: 0.05, implemented: true },
  { id: 'dreamdrinker', name: 'Dreamdrinker', desc: 'Heal 1% of max HP per rank on every kill.', perRank: 0.01, implemented: true },
];
