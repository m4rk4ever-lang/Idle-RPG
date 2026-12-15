// Companions: healed nightmares that join the party. Each has 2 fixed skills and 1 fixed bonus.
// Everything here is data: combat, the offline simulation and the Party tab read these effects.
// Skill power grows with the companion's own level (it earns XP only while in the party).

export type CompanionRole = 'Healer' | 'Tank' | 'Support' | 'Summoner' | 'Rogue';

export type SkillEffect =
  | 'heal' // heals the hero for power × max HP
  | 'slow' // every enemy moves and attacks slower for `seconds`
  | 'strike' // hits the front enemy for power × hero attack
  | 'strikeAll' // hits every enemy for power × hero attack
  | 'guard'; // takes the next enemy blow instead of the hero

export interface CompanionSkill {
  name: string;
  desc: string;
  cd: number; // seconds between uses
  effect: SkillEffect;
  base?: number; // power at level 1
  perLevel?: number;
  max?: number;
  seconds?: number; // for slow
}

export type BonusKind =
  | 'offline' // × Dreamdust and XP while away
  | 'damageTaken' // × damage the party takes
  | 'dust' // × Dreamdust from every kill
  | 'regen'; // share of max HP healed per second during fights

export interface CompanionDef {
  id: string;
  name: string;
  title: string;
  role: CompanionRole;
  color: number; // placeholder colour until the art arrives
  flies: boolean; // floats above the party instead of walking behind the hero
  size: number; // on-screen height in px
  opensSlot: boolean; // joining opens a party slot (Pip, Brom, Moira)
  joinText: string;
  how: string; // where the player gets it, shown while still locked
  skills: [CompanionSkill, CompanionSkill];
  bonus: string;
  bonusKind: BonusKind;
  bonusValue: number;
}

export const COMPANIONS: CompanionDef[] = [
  {
    id: 'pip',
    name: 'Pip',
    title: 'the Nightlight',
    role: 'Healer',
    color: 0xffe9a3,
    flies: true,
    size: 46,
    opensSlot: true,
    joinText: 'Pip was stuck in Queen Gumdrop’s sugar. Free again, the little nightlight floats along with you.',
    how: 'Beat Queen Gumdrop in Peppermint Woods',
    skills: [
      { name: 'Soft Glow', desc: 'Heals the hero.', cd: 6, effect: 'heal', base: 0.06, perLevel: 0.002, max: 0.15 },
      { name: 'Lullaby', desc: 'Makes every enemy drowsy: they move and attack slower.', cd: 14, effect: 'slow', seconds: 4 },
    ],
    bonus: '+10% Dreamdust and XP while you are away',
    bonusKind: 'offline',
    bonusValue: 1.1,
  },
  {
    id: 'brom',
    name: 'Brom',
    title: 'the Unstitched Bear',
    role: 'Tank',
    color: 0xb58463,
    flies: false,
    size: 118,
    opensSlot: true,
    joinText: 'The nightmare is gone. Brom is just a big, worn teddy bear again, and he wants to protect you.',
    how: 'Beat Brom in The Nightlight',
    skills: [
      { name: 'Paw Swipe', desc: 'Swipes at the front enemy.', cd: 1.8, effect: 'strike', base: 0.3, perLevel: 0.01, max: 0.9 },
      { name: 'Stitch Shield', desc: 'Throws himself in front of the next enemy hit.', cd: 9, effect: 'guard' },
    ],
    bonus: 'The party takes 15% less damage',
    bonusKind: 'damageTaken',
    bonusValue: 0.85,
  },
  {
    id: 'crinkle',
    name: 'Captain Crinkle',
    title: 'the Paper Boat',
    role: 'Rogue',
    color: 0xf4efe0,
    flies: false,
    size: 92,
    opensSlot: false,
    joinText: 'Unfolded and smoothed out, the little paper captain salutes you. “Crew of one, reporting for duty!”',
    how: 'Beat Captain Crinkle on the Moon Pier',
    skills: [
      { name: 'Paper Cut', desc: 'Quick little cuts at the front enemy.', cd: 0.9, effect: 'strike', base: 0.15, perLevel: 0.006, max: 0.5 },
      { name: 'Origami Volley', desc: 'A flurry of paper cranes hits every enemy.', cd: 8, effect: 'strikeAll', base: 0.5, perLevel: 0.02, max: 1.5 },
    ],
    bonus: '+15% Dreamdust from every kill',
    bonusKind: 'dust',
    bonusValue: 1.15,
  },
  {
    id: 'moira',
    name: 'Moira',
    title: 'the Moon-Swallower',
    role: 'Healer',
    color: 0x7f8fe0,
    flies: true,
    size: 70,
    opensSlot: true,
    joinText: 'Moira lets the moon go. The great whale hums softly, and the sea of stars lights up again.',
    how: 'Beat Moira, the act boss of The Deep',
    skills: [
      { name: 'Moonsong', desc: 'A deep song that heals the hero.', cd: 10, effect: 'heal', base: 0.1, perLevel: 0.002, max: 0.22 },
      { name: 'Tidal Gulp', desc: 'A wave of starlit water hits every enemy.', cd: 12, effect: 'strikeAll', base: 0.8, perLevel: 0.02, max: 2 },
    ],
    bonus: 'The party heals 3% of max HP every 10 seconds',
    bonusKind: 'regen',
    bonusValue: 0.003,
  },
];

export const companionDef = (id: string) => COMPANIONS.find((c) => c.id === id);

/** Total companions planned in the design (the rest arrive with later acts). */
export const COMPANIONS_PLANNED = 14;
export const MAX_PARTY = 3;
