// Local notifications in the Android/iOS app (Capacitor). In the browser every call is a no-op.
// Kept gentle on purpose: at most three reminders, never at night, all cleared when the app opens.
import { Capacitor } from '@capacitor/core';
import { B } from '../data/balance';
import { GameModel } from './model';
import { killRate } from './offline';
import { settings } from './settings';

const QUIET_FROM = 22; // no notifications from 22:00 ...
const QUIET_UNTIL = 8; // ... until 08:00; a reminder that falls in between waits until morning
const IDS = { full: 1, moon: 2, boss: 3 };

const native = () => Capacitor.isNativePlatform();
const plugin = async () => (await import('@capacitor/local-notifications')).LocalNotifications;

/** Moves a time out of the quiet hours to the next morning. */
export function outsideQuietHours(t: number): number {
  const d = new Date(t);
  const h = d.getHours();
  if (h >= QUIET_FROM) {
    d.setDate(d.getDate() + 1);
    d.setHours(QUIET_UNTIL, 0, 0, 0);
  } else if (h < QUIET_UNTIL) d.setHours(QUIET_UNTIL, 0, 0, 0);
  return d.getTime();
}

/** Asks for permission (Android 13+ and iOS ask once). Returns whether we may notify. */
export async function askPermission(): Promise<boolean> {
  if (!native()) return false;
  try {
    const ln = await plugin();
    let p = await ln.checkPermissions();
    if (p.display === 'prompt' || p.display === 'prompt-with-rationale') p = await ln.requestPermissions();
    return p.display === 'granted';
  } catch {
    return false;
  }
}

export async function cancelAll(): Promise<void> {
  if (!native()) return;
  try {
    const ln = await plugin();
    await ln.cancel({ notifications: Object.values(IDS).map((id) => ({ id })) });
  } catch {
    // nothing scheduled or plugin unavailable
  }
}

/** What to remind the player of while the app is closed, with times. Exported for tests. */
export function plan(m: GameModel, now = Date.now()): { id: number; at: number; title: string; body: string }[] {
  const out: { id: number; at: number; title: string; body: string }[] = [];
  const cap = (B.offline.capHours + m.s.capBonusHours) * 3600_000;
  out.push({
    id: IDS.full,
    at: now + cap,
    title: 'Your dream is full',
    body: `${m.s.heroName} has filled ${B.offline.capHours + m.s.capBonusHours} hours of dreaming. Come and collect the loot!`,
  });
  // the next moon gift: the following morning (days start at 06:00), shown at 09:00
  const next = new Date(now);
  if (next.getHours() >= 6) next.setDate(next.getDate() + 1);
  next.setHours(9, 0, 0, 0);
  out.push({ id: IDS.moon, at: next.getTime(), title: 'A new moon gift', body: 'The moon left something for you tonight.' });
  // the boss: only when already on its stage, so the estimate is reliable
  if (m.onTopStage && m.onBossStage && !m.canGrindBoss && !m.s.pendingBoss) {
    const left = Math.max(0, m.stageKillsNeeded - m.s.stageKills);
    if (left > 0) {
      out.push({
        id: IDS.boss,
        at: now + Math.max(30 * 60_000, (left / killRate(m)) * 1000), // never right after leaving
        title: `${m.zone.boss.name} is waiting`,
        body: 'The boss is ready when you are. Bosses never start without you.',
      });
    }
  }
  const timed = out.map((n) => ({ ...n, at: outsideQuietHours(n.at) })).filter((n) => n.at - now < cap + 12 * 3600_000);
  // two reminders close together become one
  const full = timed.find((n) => n.id === IDS.full);
  const moon = timed.find((n) => n.id === IDS.moon);
  if (full && moon && Math.abs(moon.at - full.at) < 2 * 3600_000) {
    full.at = Math.min(full.at, moon.at);
    full.body += ' A new moon gift is waiting too.';
    return timed.filter((n) => n !== moon);
  }
  return timed;
}

/** Called when the app goes to the background. */
export async function scheduleAway(m: GameModel): Promise<void> {
  if (!native() || !settings.notifications) return;
  try {
    const ln = await plugin();
    if ((await ln.checkPermissions()).display !== 'granted') return;
    await cancelAll();
    await ln.schedule({
      notifications: plan(m).map((n) => ({
        id: n.id,
        title: n.title,
        body: n.body,
        schedule: { at: new Date(n.at), allowWhileIdle: true },
        smallIcon: 'ic_stat_moon',
      })),
    });
  } catch {
    // scheduling failed: the game works fine without reminders
  }
}
