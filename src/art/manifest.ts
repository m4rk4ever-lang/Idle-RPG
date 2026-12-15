// The art contract: every texture the game uses, by key. Replace a file in public/art with
// new art of the same name and the game picks it up without code changes.

export interface StripDef {
  key: string;
  url: string;
  frames: number;
}

export const STRIPS: StripDef[] = [
  { key: 'hero_m', url: 'art/hero/dreamknight_m_strip.png', frames: 6 },
  { key: 'hero_f', url: 'art/hero/dreamknight_f_strip.png', frames: 6 },
  { key: 'mon_fluffball', url: 'art/monsters/fluffball_strip.png', frames: 4 },
  { key: 'mon_sock_puppet', url: 'art/monsters/sock_puppet_strip.png', frames: 4 },
  { key: 'mon_gummy_bear', url: 'art/monsters/gummy_bear_strip.png', frames: 4 },
  { key: 'mon_grand_fluff', url: 'art/monsters/grand_fluff_strip.png', frames: 4 },
];

export const IMAGES: Record<string, string> = {
  mon_licorice_snake: 'art/monsters/licorice_snake.png',
  mon_queen_gumdrop: 'art/monsters/queen_gumdrop.png',
  fx_slash: 'art/fx/slash.png',
  fx_wave: 'art/fx/wave.png',
  fx_hit: 'art/fx/hit.png',
  fx_crit: 'art/fx/crit.png',
  fx_poof: 'art/fx/poof.png',
  fx_levelup: 'art/fx/levelup.png',
};

export const BG_LAYERS = ['sky', 'far', 'mid', 'ground'] as const;
export const bgKey = (zoneId: string, layer: string) => `bg_${zoneId}_${layer}`;
export const bgUrl = (zoneId: string, layer: string) => `art/bg/${zoneId}_${layer}.png`;

/** Hero frame order in the strip. Monsters use idle, move, attack, hit. */
export const HERO_FRAMES = { idle: 0, walk1: 1, walk2: 2, windup: 3, swing: 4, hit: 5 };
export const MON_FRAMES = { idle: 0, move: 1, attack: 2, hit: 3 };

/** UI images are plain <img> tags in the HTML layer. */
export const UI_ICONS = {
  dreamdust: 'art/ui/dreamdust.png',
  xp: 'art/ui/xp.png',
  boss: 'art/ui/boss.png',
  dreamsteel_strike: 'art/ui/skill_dreamsteel_strike.png',
  somnic_wave: 'art/ui/skill_somnic_wave.png',
  moonforged_plate: 'art/ui/passive_moonforged_plate.png',
  weapon: 'art/icons/weapon.png',
  helm: 'art/icons/helm.png',
  armor: 'art/icons/armor.png',
  boots: 'art/icons/boots.png',
  charm: 'art/icons/charm.png',
};
