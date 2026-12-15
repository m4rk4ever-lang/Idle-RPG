import { B } from '../data/balance';
import { GameModel, Report, emptyReport } from './model';
import { Combat } from './combat';
import { isSleepAbsence } from './time';

/** HP the hero gets back per second of fighting: regen, Pip, the Aegis shield. */
function sustain(m: GameModel): number {
  const st = m.stats;
  let hps = st.maxHp * B.hero.regenFight;
  for (const { sk, power } of m.partySkills()) if (sk.effect === 'heal') hps += (st.maxHp * power) / sk.cd;
  hps += st.maxHp * m.partyBonus('regen');
  for (const sk of m.activeSkills()) if (sk.def.shield) hps += (st.maxHp * sk.mult) / sk.cd;
  return hps;
}

/** Damage per second one enemy deals to the party, after Brom's bonus and his Stitch Shield. */
function incoming(m: GameModel, atk: number): number {
  let perSec = (atk / B.monster.interval) * m.damageTakenMult();
  // a guard takes one blow per cooldown
  for (const { sk } of m.partySkills()) if (sk.effect === 'guard') perSec -= (atk * m.damageTakenMult()) / sk.cd;
  return Math.max(0, perSec);
}

export interface OfflineResult {
  report: Report;
  seconds: number; // simulated (after the cap)
  awaySeconds: number; // real time away
  slept: boolean;
  capped: boolean;
  capHours: number; // limit that applied to this absence (includes an Extra Pillow)
}

/** Expected damage per second of the hero against a group of `group` enemies. */
export function dps(m: GameModel, group: number) {
  const st = m.stats;
  const critFactor = 1 + st.crit * (st.critMult - 1);
  // Vigil's Rhythm: one swing in five is a sure crit
  const autoCrit = m.rank('vigils_rhythm') > 0 ? (critFactor * 4 + st.critMult) / 5 : critFactor;
  const auto = (st.atk * autoCrit) / st.interval;
  let single = auto;
  let groupDps = auto;
  for (const { sk, power } of m.partySkills()) {
    const d = (st.atk * power * critFactor) / sk.cd;
    if (sk.effect === 'strike') {
      single += d;
      groupDps += d;
    } else if (sk.effect === 'strikeAll') {
      single += d;
      groupDps += d * group;
    }
  }
  for (const sk of m.activeSkills()) {
    if (sk.def.shield) continue;
    const d = (st.atk * sk.mult * critFactor) / sk.cd;
    single += d;
    groupDps += sk.def.aoe ? d * group : d;
  }
  return { single, groupDps };
}

/** True when the hero keeps getting knocked out here: the wall of auto-advance. */
export function hitsWall(m: GameModel): boolean {
  return fight(m).net > m.stats.maxHp;
}

/** One group fight on the current stage, on average: how long a cycle takes and the HP lost. */
function fight(m: GameModel) {
  const zone = m.zone;
  const [lo, hi] = m.group();
  const group = (lo + hi) / 2;
  // elites: a share of the monsters is tougher (rewards are rolled per kill)
  const ec = m.eliteChance();
  const e = B.stage.elite;
  const avgHp = (zone.monsters.reduce((a, d) => a + m.monster(d, false).hp, 0) / zone.monsters.length) * (1 + ec * (e.hp - 1));
  const avgAtk = (zone.monsters.reduce((a, d) => a + m.monster(d, false).atk, 0) / zone.monsters.length) * (1 + ec * (e.atk - 1));
  const { groupDps } = dps(m, group);
  const fightTime = (avgHp * group) / groupDps;
  const walkIn = Combat.approachTime(zone.monsters);
  const cycle = fightTime + walkIn + B.world.travelTime;
  const dmgTaken = incoming(m, avgAtk) * fightTime;
  const regen = sustain(m) * fightTime + m.stats.maxHp * m.passive('dreamdrinker') * group;
  const net = dmgTaken - regen;
  return { group, cycle, net };
}

/** Kills per second at the current zone, including walking and the risk of dying. */
export function killRate(m: GameModel): number {
  const { group, cycle, net } = fight(m);
  if (net > m.stats.maxHp) {
    // the hero dies regularly: only part of each group gets killed, plus respawn time
    const share = m.stats.maxHp / net;
    return (group * share) / (cycle * share + B.world.respawnTime);
  }
  return group / cycle;
}

/** How much more a boss deals than plain attacks, with its slam (braced or not) and enrage. */
export function bossSpecials(braced: boolean): number {
  const b = B.boss;
  const plain = b.slamEvery / B.monster.interval;
  const withSlam = (b.slamEvery - b.slamWindup) / B.monster.interval + b.slamMult * (braced ? b.bracedMult : 1);
  return (withSlam / plain) * (1 + b.enrageAt * (b.enrageSpeed - 1));
}

/** Would the hero beat the current zone boss within the timer? `braced`: a player who taps during slams. */
export function bossWinnable(m: GameModel, braced = false): boolean {
  const boss = m.monster(m.zone.boss, true);
  const { single } = dps(m, 1);
  const ttk = boss.hp / single;
  if (ttk > B.boss.timer) return false;
  const taken = incoming(m, boss.atk) * bossSpecials(braced) * ttk - sustain(m) * ttk;
  return taken < m.stats.maxHp;
}

/**
 * Simulates the time away in chunks with the same reward rules as live play.
 * Levels, gear drops and boss attempts all happen along the way.
 */
export function simulateOffline(m: GameModel, start: number, end: number): OfflineResult {
  const awaySeconds = Math.max(0, (end - start) / 1000);
  const capHours = B.offline.capHours + m.s.capBonusHours;
  m.s.capBonusHours = 0; // an Extra Pillow lasts for one absence
  m.rewardMult = m.offlineMult(); // Pip's bonus (Crinkle's dust bonus applies everywhere)
  const cap = capHours * 3600;
  const seconds = Math.min(awaySeconds, cap);
  const report = emptyReport();
  let left = seconds;
  let carry = 0; // fractional kills between chunks
  while (left > 0) {
    const chunk = Math.min(B.offline.chunkSeconds, left);
    m.simTime = start + (seconds - left) * 1000; // timed boosts follow the simulated clock
    left -= chunk;
    // auto-advance hits a wall: knocked out here, so step back and farm a stage lower
    if (hitsWall(m)) m.onHeroDeath();
    const rate = killRate(m);
    carry += rate * chunk;
    let kills = Math.floor(carry);
    carry -= kills;
    const zone = m.zone;
    while (kills-- > 0) {
      const def = zone.monsters[Math.floor(Math.random() * zone.monsters.length)];
      const stage = m.s.stage;
      m.onKill(def, report, Math.random() < m.eliteChance());
      if (m.s.stage !== stage) {
        left += kills / rate; // moved to another stage: the rest of this time runs at the new rate
        break;
      }
      // only bosses the player asked for: a challenge tapped before leaving, or grinding
      const kind = m.nextBoss();
      if (kind) {
        if (bossWinnable(m)) m.onBossWin(kind, report);
        else m.onBossFail(kind, report);
        left += kills / rate; // monster level may have changed: recompute the rate
        break;
      }
    }
  }
  m.simTime = null;
  m.rewardMult = 1;
  // offline drops are added silently by onKill; make sure equipped stats are current
  m.recalc();
  return {
    report,
    seconds,
    awaySeconds,
    slept: isSleepAbsence(start, end),
    capped: awaySeconds > cap,
    capHours,
  };
}
