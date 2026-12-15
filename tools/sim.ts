// Balance simulation: plays the offline model for a fresh save and prints milestones.
// Run: npx tsx tools/sim.ts [hours]
// Assumes a check-in every 10 minutes: equip the best gear, challenge the boss when ready, travel on.
import { SLOTS } from '../src/data/balance';
import { GameModel, emptyReport } from '../src/game/model';
import { itemPower } from '../src/game/items';
import { defaultState } from '../src/game/save';
import { killRate, bossWinnable, hitsWall } from '../src/game/offline';
import { ZONES } from '../src/data/zones';

const hours = Number(process.argv[2] ?? 24);
const m = new GameModel(defaultState());
const report = emptyReport();
let t = 0;
let carry = 0;
const milestones: string[] = [];
let lastZone = -1;
let lastStage = -1;
const step = 10; // seconds

function equipBest() {
  for (const s of SLOTS) {
    const best = m.s.items.filter((i) => i.slot === s.id).sort((a, b) => itemPower(b) - itemPower(a))[0];
    if (best) m.equip(best.id);
    // spend dust on the weapon first, then armor
  }
  for (let guard = 0; guard < 500; guard++) {
    const eq = SLOTS.map((s) => m.equippedItem(s.id)).filter(Boolean) as any[];
    if (!eq.length) break;
    eq.sort((a, b) => a.up - b.up);
    if (!m.upgrade(eq[0].id)) break;
  }
  // keep the bag small: fuse whatever can be fused
  for (const it of [...m.s.items]) if (m.s.items.includes(it) && m.canFuse(it)) m.fuse(it.id);
}

const fmtT = (s: number) => `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
while (t < hours * 3600) {
  carry += killRate(m) * step;
  let k = Math.floor(carry);
  carry -= k;
  while (k-- > 0) {
    const z = m.zone;
    if (hitsWall(m)) m.onHeroDeath();
    m.onKill(z.monsters[Math.floor(Math.random() * z.monsters.length)], report, Math.random() < m.eliteChance());
    const kind = m.nextBoss();
    if (kind) {
      if (bossWinnable(m)) m.onBossWin(kind, report);
      else m.onBossFail(kind, report);
      break;
    }
  }
  t += step;
  if (t % 600 === 0) {
    equipBest();
    if (m.newDreamWaiting) m.goToFrontier();
    if (m.bossReady && bossWinnable(m, true)) m.challengeBoss();
  }
  if (m.s.zoneIndex !== lastZone || (m.s.stage !== lastStage && m.s.stage % 5 === 1)) {
    milestones.push(`${fmtT(t)}  lv ${m.s.level}  ${ZONES[m.s.zoneIndex].name} stage ${m.s.stage}`);
    lastZone = m.s.zoneIndex;
    lastStage = m.s.stage;
  }
  if (t % (hours * 3600 / 8) === 0) milestones.push(`   ${fmtT(t)} status: lv ${m.s.level}, kills ${report.kills}, boss fails ${report.bossFails}, atk ${m.stats.atk.toFixed(0)}, hp ${m.stats.maxHp.toFixed(0)}`);
}
console.log(milestones.join('\n'));
