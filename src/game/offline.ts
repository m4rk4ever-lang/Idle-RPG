import { B } from '../data/balance';
import { GameModel, Report, emptyReport } from './model';
import { Combat } from './combat';
import { isSleepAbsence } from './time';

export interface OfflineResult {
  report: Report;
  seconds: number; // simulated (after the cap)
  awaySeconds: number; // real time away
  slept: boolean;
  capped: boolean;
  capHours: number; // limit that applied to this absence (includes an Extra Pillow)
}

/** Expected damage per second of the hero against a group of `group` enemies. */
function dps(m: GameModel, group: number) {
  const st = m.stats;
  const critFactor = 1 + st.crit * (st.critMult - 1);
  const auto = (st.atk * critFactor) / st.interval;
  let single = auto;
  let groupDps = auto;
  for (const sk of m.activeSkills()) {
    const d = (st.atk * sk.mult * critFactor) / sk.cd;
    single += d;
    groupDps += sk.def.aoe ? d * group : d;
  }
  return { single, groupDps };
}

/** Kills per second at the current zone, including walking and the risk of dying. */
export function killRate(m: GameModel): number {
  const zone = m.zone;
  const group = (zone.group[0] + zone.group[1]) / 2;
  const avgHp = zone.monsters.reduce((a, d) => a + m.monster(d, false).hp, 0) / zone.monsters.length;
  const avgAtk = zone.monsters.reduce((a, d) => a + m.monster(d, false).atk, 0) / zone.monsters.length;
  const { groupDps } = dps(m, group);
  const fightTime = (avgHp * group) / groupDps;
  const walkIn = Combat.approachTime(zone.monsters);
  let cycle = fightTime + walkIn + B.world.travelTime;
  const dmgTaken = (avgAtk / B.monster.interval) * fightTime;
  const regen = m.stats.maxHp * B.hero.regenFight * fightTime;
  const net = dmgTaken - regen;
  if (net > m.stats.maxHp) {
    // the hero dies regularly: only part of each group gets killed, plus respawn time
    const share = m.stats.maxHp / net;
    return (group * share) / (cycle * share + B.world.respawnTime);
  }
  return group / cycle;
}

/** Would the hero beat the current zone boss within the timer? */
export function bossWinnable(m: GameModel): boolean {
  const boss = m.monster(m.zone.boss, true);
  const { single } = dps(m, 1);
  const ttk = boss.hp / single;
  if (ttk > B.boss.timer) return false;
  const taken = (boss.atk / B.monster.interval) * ttk - m.stats.maxHp * B.hero.regenFight * ttk;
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
  const cap = capHours * 3600;
  const seconds = Math.min(awaySeconds, cap);
  const report = emptyReport();
  let left = seconds;
  let carry = 0; // fractional kills between chunks
  while (left > 0) {
    const chunk = Math.min(B.offline.chunkSeconds, left);
    m.simTime = start + (seconds - left) * 1000; // timed boosts follow the simulated clock
    left -= chunk;
    carry += killRate(m) * chunk;
    let kills = Math.floor(carry);
    carry -= kills;
    const zone = m.zone;
    while (kills-- > 0) {
      const def = zone.monsters[Math.floor(Math.random() * zone.monsters.length)];
      m.onKill(def, report);
      // only bosses the player asked for: a challenge tapped before leaving, or grinding
      const kind = m.nextBoss();
      if (kind) {
        if (bossWinnable(m)) m.onBossWin(kind, report);
        else m.onBossFail(kind, report);
        break; // monster level may have changed: recompute the rate next chunk
      }
    }
  }
  m.simTime = null;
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
