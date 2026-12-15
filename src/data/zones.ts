import { B } from './balance';

export type Shape = 'blob' | 'tall' | 'long';

export interface MonsterDef {
  id: string;
  name: string;
  hp: number; // multiplier on the zone's base monster hp
  atk: number;
  color: number;
  w: number; // visible on-screen width in px (placeholder size, melee reach, spacing)
  h: number; // on-screen height in px
  shape: Shape;
  reach?: number; // own reach factor, overrides the default (see B.world.reachFactor)
}

export interface ZoneDef {
  id: string;
  act: number;
  actName: string;
  name: string;
  level: number; // monster level
  killsForBoss: number;
  group: [number, number];
  monsters: MonsterDef[];
  boss: MonsterDef;
  itemPrefix: string;
  actBoss?: boolean; // the boss that ends the act
  rescues?: string; // companion id that joins the party the first time this boss is beaten
  palette: {
    skyTop: number;
    skyBottom: number;
    far: number;
    mid: number;
    ground: number;
    groundEdge: number;
  };
}

export const ZONES: ZoneDef[] = [
  {
    id: 'pillow_fields',
    act: 1,
    actName: "The Child's Dream",
    name: 'Pillow Fields',
    level: 1,
    killsForBoss: 50,
    group: [1, 2],
    monsters: [
      { id: 'fluffball', name: 'Fluffball', hp: 1, atk: 1, color: 0xf4ecff, w: 132, h: 125, shape: 'blob' },
      { id: 'sock_puppet', name: 'Sock Puppet', hp: 1.25, atk: 0.85, color: 0xff9ec4, w: 100, h: 145, shape: 'tall' },
    ],
    boss: { id: 'grand_fluff', name: 'The Grand Fluff', hp: 1, atk: 1, color: 0xbdb6d6, w: 236, h: 255, shape: 'blob' },
    itemPrefix: 'Pillowsteel',
    palette: {
      skyTop: 0xffd6ec,
      skyBottom: 0xc8b6ff,
      far: 0xe7d4ff,
      mid: 0xf7c5dd,
      ground: 0xf0d0ff,
      groundEdge: 0xd9a8f0,
    },
  },
  {
    id: 'peppermint_woods',
    act: 1,
    actName: "The Child's Dream",
    name: 'Peppermint Woods',
    level: 8,
    killsForBoss: 80,
    group: [1, 3],
    monsters: [
      { id: 'gummy_bear', name: 'Gummy Bear', hp: 1.1, atk: 1, color: 0x7fe3a0, w: 86, h: 145, shape: 'blob' },
      { id: 'licorice_snake', name: 'Licorice Snake', hp: 0.9, atk: 1.25, color: 0x4a3550, w: 120, h: 110, shape: 'long' },
    ],
    boss: { id: 'queen_gumdrop', name: 'Queen Gumdrop', hp: 1, atk: 1, color: 0xff6fae, w: 210, h: 250, shape: 'tall', reach: 1.2 },
    itemPrefix: 'Peppermint',
    rescues: 'pip', // Queen Gumdrop had Pip stuck in her sugar
    palette: {
      skyTop: 0xd8fff0,
      skyBottom: 0xffd1e0,
      far: 0xb8f0d8,
      mid: 0xff9db8,
      ground: 0xc9f5e0,
      groundEdge: 0x8fdcb8,
    },
  },
  {
    id: 'toy_attic',
    act: 1,
    actName: "The Child's Dream",
    name: 'Toy Attic',
    level: 18,
    killsForBoss: 150,
    group: [2, 3],
    monsters: [
      { id: 'tin_soldier', name: 'Tin Soldier', hp: 1.2, atk: 0.9, color: 0x9fb4d8, w: 80, h: 150, shape: 'tall' },
      { id: 'windup_mouse', name: 'Wind-up Mouse', hp: 0.8, atk: 1.2, color: 0xc8b8a8, w: 110, h: 90, shape: 'long' },
    ],
    boss: { id: 'general_tinbucket', name: 'General Tinbucket', hp: 1, atk: 1, color: 0x7f95c8, w: 190, h: 260, shape: 'tall' },
    itemPrefix: 'Tinplate',
    palette: {
      skyTop: 0xf3d9b8,
      skyBottom: 0xc9a98f,
      far: 0xe0c3a4,
      mid: 0xb88f75,
      ground: 0xd9b48f,
      groundEdge: 0xa97f5f,
    },
  },
  {
    id: 'the_nightlight',
    act: 1,
    actName: "The Child's Dream",
    name: 'The Nightlight',
    level: 28,
    killsForBoss: 200,
    group: [2, 4],
    monsters: [
      { id: 'shadow_hand', name: 'Shadow Hand', hp: 0.85, atk: 1.25, color: 0x3a3160, w: 90, h: 130, shape: 'tall' },
      { id: 'closet_monster', name: 'Closet Monster', hp: 1.35, atk: 1, color: 0x5b4a8a, w: 130, h: 160, shape: 'blob' },
    ],
    boss: { id: 'brom', name: 'Brom, the Unstitched Bear', hp: 1.3, atk: 1, color: 0x9a6b4f, w: 230, h: 260, shape: 'blob' },
    itemPrefix: 'Nightlight',
    actBoss: true,
    rescues: 'brom', // healed, the bear joins as the party's tank
    palette: {
      skyTop: 0x2a2450,
      skyBottom: 0x5a4d8f,
      far: 0x40386e,
      mid: 0x4d4380,
      ground: 0x6a5c9e,
      groundEdge: 0xffd98a,
    },
  },
];

export const LAST_ZONE = ZONES.length - 1;

export function monsterLevel(zoneIndex: number, depth: number): number {
  const extra = zoneIndex === LAST_ZONE ? depth * B.world.depthLevelStep : 0;
  return ZONES[zoneIndex].level + extra;
}

export interface MonsterStats {
  hp: number;
  atk: number;
  xp: number;
  dust: number;
}

export function monsterStats(level: number, def: MonsterDef, boss: boolean): MonsterStats {
  const m = B.monster;
  const L = level - 1;
  let hp = m.hp * Math.pow(m.hpGrowth, L) * def.hp;
  let atk = m.atk * Math.pow(m.atkGrowth, L) * def.atk;
  let xp = m.xp * Math.pow(m.xpGrowth, L);
  let dust = m.dust * Math.pow(m.dustGrowth, L);
  if (boss) {
    hp *= B.boss.hpMult;
    atk *= B.boss.atkMult;
    xp *= B.boss.xpMult;
    dust *= B.boss.dustMult;
  }
  return { hp, atk, xp, dust };
}
