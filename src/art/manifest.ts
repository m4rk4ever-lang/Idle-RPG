// The art contract: every texture the game uses, by key. Replace a file in public/art with
// new art of the same name and the game picks it up without code changes.

export interface StripDef {
  key: string;
  url: string;
  frames: number;
}

export const STRIPS: StripDef[] = [
  { key: 'hero_m', url: 'art/hero/dreamknight_m_strip.webp', frames: 6 },
  { key: 'hero_f', url: 'art/hero/dreamknight_f_strip.webp', frames: 6 },
  { key: 'mon_fluffball', url: 'art/monsters/fluffball_strip.webp', frames: 4 },
  { key: 'mon_sock_puppet', url: 'art/monsters/sock_puppet_strip.webp', frames: 4 },
  { key: 'mon_gummy_bear', url: 'art/monsters/gummy_bear_strip.webp', frames: 4 },
  { key: 'mon_grand_fluff', url: 'art/monsters/grand_fluff_strip.webp', frames: 4 },
  { key: 'mon_licorice_snake', url: 'art/monsters/licorice_snake_strip.webp', frames: 4 },
  { key: 'mon_tin_soldier', url: 'art/monsters/tin_soldier_strip.webp', frames: 4 },
  { key: 'mon_windup_mouse', url: 'art/monsters/windup_mouse_strip.webp', frames: 4 },
  { key: 'mon_general_tinbucket', url: 'art/monsters/general_tinbucket_strip.webp', frames: 4 },
];

export const IMAGES: Record<string, string> = {
  mon_queen_gumdrop: 'art/monsters/queen_gumdrop.webp',
  // act 1, zone 4 (art prompt P); placeholders are drawn until these exist
  mon_shadow_hand: 'art/monsters/shadow_hand.webp',
  mon_closet_monster: 'art/monsters/closet_monster.webp',
  mon_brom: 'art/monsters/brom_boss.webp',
  // companions, side view facing right (art prompts Q and R)
  comp_pip: 'art/companions/pip.webp',
  comp_brom: 'art/companions/brom.webp',
  comp_crinkle: 'art/companions/crinkle.webp',
  comp_moira: 'art/companions/moira.webp',
  fx_slash: 'art/fx/slash.webp',
  fx_wave: 'art/fx/wave.webp',
  fx_hit: 'art/fx/hit.webp',
  fx_crit: 'art/fx/crit.webp',
  fx_poof: 'art/fx/poof.webp',
  fx_levelup: 'art/fx/levelup.webp',
};

/**
 * Art that is planned but not delivered yet: not requested from the server (no 404s);
 * the scene draws a placeholder instead. Remove a key here once its file is in public/art.
 */
export const ART_PENDING = new Set<string>([
  'mon_shadow_hand',
  'mon_closet_monster',
  'mon_brom',
  'comp_pip',
  'comp_brom',
  'comp_crinkle',
  'comp_moira',
  ...['lantern_fish', 'mist_crab', 'captain_crinkle', 'drift_jelly', 'comet_eel', 'sea_moon', 'ghost_gull', 'anchor_lobster', 'old_rust', 'blind_glowfish', 'hush_ray', 'moira'].map((m) => `mon_${m}`),
  ...['the_nightlight', 'moon_pier', 'star_sea', 'wreck_garden', 'the_deep'].flatMap((z) => ['sky', 'far', 'mid', 'ground'].map((l) => `bg_${z}_${l}`)),
]);

export const BG_LAYERS = ['sky', 'far', 'mid', 'ground'] as const;
export const bgKey = (zoneId: string, layer: string) => `bg_${zoneId}_${layer}`;
export const bgUrl = (zoneId: string, layer: string) => `art/bg/${zoneId}_${layer}.webp`;

/** Hero frame order in the strip. Monsters use idle, move, attack, hit. */
export const HERO_FRAMES = { idle: 0, walk1: 1, walk2: 2, windup: 3, swing: 4, hit: 5 };
export const MON_FRAMES = { idle: 0, move: 1, attack: 2, hit: 3 };

/** UI images are plain <img> tags in the HTML layer. */
export const UI_ICONS = {
  dreamdust: 'art/ui/dreamdust.webp',
  xp: 'art/ui/xp.webp',
  boss: 'art/ui/boss.webp',
  dreamsteel_strike: 'art/ui/skill_dreamsteel_strike.webp',
  somnic_wave: 'art/ui/skill_somnic_wave.webp',
  moonforged_plate: 'art/ui/passive_moonforged_plate.webp',
  weapon: 'art/icons/weapon.webp',
  helm: 'art/icons/helm.webp',
  armor: 'art/icons/armor.webp',
  boots: 'art/icons/boots.webp',
  charm: 'art/icons/charm.webp',
  // add when the art arrives (prompts S and U): skill_aegis_of_waking, passive_vigils_rhythm,
  // passive_dreamdrinker, companions/pip_portrait, companions/brom_portrait
};
