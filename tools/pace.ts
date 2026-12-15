// Pacing simulation: a realistic player who checks in a few times a day.
// Run: npx tsx tools/pace.ts [days] [checkins]
//   checkins: comma-separated local times, default "8:00,12:30,18:00,22:30" (4 per day)
// Each check-in: collect offline progress (8h cap), claim the moon gift, equip/upgrade/fuse,
// spend skill points, put every companion in the party, travel on, challenge a ready boss,
// then play a few minutes live before leaving again.
import { SLOTS } from '../src/data/balance';
import { DREAMKNIGHT_PASSIVES, DREAMKNIGHT_SKILLS } from '../src/data/skills';
import { ZONES } from '../src/data/zones';
import { GameModel } from '../src/game/model';
import { itemPower } from '../src/game/items';
import { defaultState } from '../src/game/save';
import { simulateOffline } from '../src/game/offline';
import { claimMoon } from '../src/game/moon';

// optional fixed random seed: SEED=3 npx tsx tools/pace.ts
if (process.env.SEED) {
  let a = Number(process.env.SEED) >>> 0;
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const days = Number(process.argv[2] ?? 7);
const times = (process.argv[3] ?? '8:00,12:30,18:00,22:30').split(',').map((t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
});
const SESSION_MIN = 3; // minutes of live play per check-in

const day0 = new Date(2027, 0, 4, 0, 0, 0).getTime(); // a Monday, local midnight
const s = defaultState();
s.created = s.lastSeen = day0 + times[0] * 60e3 - 60e3;
s.moon.lastClaimAt = 0;
const m = new GameModel(s);

function manage() {
  for (const slot of SLOTS) {
    const best = m.s.items.filter((i) => i.slot === slot.id).sort((a, b) => itemPower(b) - itemPower(a))[0];
    if (best && !m.isEquipped(best)) m.equip(best.id);
  }
  for (const it of [...m.s.items]) if (m.s.items.includes(it) && !m.isEquipped(it) && m.canFuse(it)) m.fuse(it.id);
  for (let guard = 0; guard < 2000; guard++) {
    const eq = SLOTS.map((sl) => m.equippedItem(sl.id)).filter(Boolean) as { id: string; up: number }[];
    if (!eq.length) break;
    eq.sort((a, b) => a.up - b.up);
    if (!m.upgrade(eq[0].id)) break;
  }
  const pool = [...DREAMKNIGHT_SKILLS.filter((d) => d.implemented && m.s.level >= d.unlock).map((d) => d.id), ...DREAMKNIGHT_PASSIVES.filter((p) => p.implemented).map((p) => p.id)];
  for (let i = 0; m.skillPoints > 0 && i < 500; i++) m.addRank(pool[i % pool.length]);
  for (const id of Object.keys(m.s.companions)) m.setInParty(id, true);
  if (m.newDreamWaiting) m.goToFrontier();
  if (m.bossReady) m.challengeBoss();
}

const events: string[] = [];
const firstWin = new Map<string, number>();
m.on('zoneUnlocked', (u: { name: string; stage: number }) => {
  const label = u.stage ? `${u.name} stage ${u.stage}` : u.name;
  if (!firstWin.has(label)) firstWin.set(label, clock);
});
m.on('companionJoined', (id: string) => events.push(`${stamp(clock)}  ${id} joins`));

let clock = s.lastSeen;
const stamp = (t: number) => {
  const d = Math.floor((t - day0) / 864e5) + 1;
  const dt = new Date(t);
  return `day ${d} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
};

let bossFails = 0;
for (let d = 0; d < days; d++) {
  for (const tm of times) {
    const now = day0 + d * 864e5 + tm * 60e3;
    const r = simulateOffline(m, m.s.lastSeen, now);
    bossFails += r.report.bossFails;
    clock = now;
    claimMoon(m, now);
    manage();
    // a few minutes of live play, in 1-minute steps so a boss can be fought and followed up
    for (let i = 0; i < SESSION_MIN; i++) {
      const t0 = now + i * 60e3;
      const rr = simulateOffline(m, t0, t0 + 60e3);
      bossFails += rr.report.bossFails;
      clock = t0 + 60e3;
      manage();
    }
    m.s.lastSeen = clock;
  }
  events.push(`  end of day ${d + 1}: lv ${m.s.level}, ${ZONES[m.s.zoneIndex].name} stage ${m.s.stage}, atk ${Math.round(m.stats.atk)}, boss fails so far ${bossFails}`);
}

console.log(`Check-ins per day: ${times.length} (${process.argv[3] ?? 'default'}), ${SESSION_MIN} min live each\n`);
const wins = [...firstWin.entries()].map(([k, t]) => `${stamp(t)}  open: ${k}`);
console.log([...wins, ...events].sort((a, b) => a.trim().localeCompare(b.trim(), 'en', { numeric: true })).join('\n'));
