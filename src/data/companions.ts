// Companions: healed nightmares that join the party. Each has 2 fixed skills and 1 fixed bonus.
// Power scales with the companion's own level (it earns XP only while in the party).

export type CompanionRole = 'Healer' | 'Tank' | 'Support' | 'Summoner' | 'Rogue';

export interface CompanionSkill {
  name: string;
  desc: string;
  cd: number; // seconds between uses
}

export interface CompanionDef {
  id: 'pip' | 'brom';
  name: string;
  title: string;
  role: CompanionRole;
  color: number; // placeholder colour until the art arrives (prompts O and P)
  joinText: string; // shown when the companion joins
  how: string; // where the player gets it, shown while still locked
  skills: [CompanionSkill, CompanionSkill];
  bonus: string;
}

export const COMPANIONS: CompanionDef[] = [
  {
    id: 'pip',
    name: 'Pip',
    title: 'the Nightlight',
    role: 'Healer',
    color: 0xffe9a3,
    joinText: 'Pip was stuck in Queen Gumdrop’s sugar. Free again, the little nightlight floats along with you.',
    how: 'Beat Queen Gumdrop in Peppermint Woods',
    skills: [
      { name: 'Soft Glow', desc: 'Heals the hero for a share of max HP.', cd: 6 },
      { name: 'Lullaby', desc: 'Makes every enemy drowsy: they move and attack slower.', cd: 14 },
    ],
    bonus: '+10% Dreamdust and XP while you are away',
  },
  {
    id: 'brom',
    name: 'Brom',
    title: 'the Unstitched Bear',
    role: 'Tank',
    color: 0xb58463,
    joinText: 'The nightmare is gone. Brom is just a big, worn teddy bear again, and he wants to protect you.',
    how: 'Beat Brom, the act boss of The Nightlight',
    skills: [
      { name: 'Paw Swipe', desc: 'Swipes at the front enemy.', cd: 1.8 },
      { name: 'Stitch Shield', desc: 'Throws himself in front of the next enemy hit.', cd: 9 },
    ],
    bonus: 'The party takes 15% less damage',
  },
];

export const companionDef = (id: string) => COMPANIONS.find((c) => c.id === id);

/** Party slots open with the companions themselves: slot 1 with Pip, slot 2 with Brom. */
export const COMPANION_TUNING = {
  pipHealBase: 0.06, // share of hero max HP per Soft Glow
  pipHealPerLevel: 0.002,
  pipHealMax: 0.15,
  lullabySeconds: 4,
  bromAtkBase: 0.3, // share of hero attack per Paw Swipe
  bromAtkPerLevel: 0.01,
  bromAtkMax: 0.9,
  bromDamageTaken: 0.85,
  pipOfflineBonus: 1.1,
};
