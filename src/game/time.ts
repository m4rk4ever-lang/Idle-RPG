import { B } from '../data/balance';

const HOUR = 3600_000;

/**
 * Hours of the absence [start, end] that fall inside the local night window
 * (00:00–06:00 by default), summed over every night the absence covers.
 */
export function nightOverlapHours(start: number, end: number): number {
  if (end <= start) return 0;
  const { nightStartHour, nightEndHour } = B.offline;
  let total = 0;
  const d = new Date(start);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - 1);
  while (d.getTime() < end) {
    const ns = new Date(d);
    ns.setHours(nightStartHour, 0, 0, 0);
    const ne = new Date(d);
    ne.setHours(nightEndHour, 0, 0, 0);
    const overlap = Math.min(end, ne.getTime()) - Math.max(start, ns.getTime());
    if (overlap > 0) total += overlap;
    d.setDate(d.getDate() + 1);
  }
  return total / HOUR;
}

export function isSleepAbsence(start: number, end: number): boolean {
  return nightOverlapHours(start, end) >= B.offline.nightMinOverlapHours;
}

export function formatDuration(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

export function fmt(n: number): string {
  if (!isFinite(n)) return '∞';
  if (Math.abs(n) < 1000) return Math.abs(n) < 10 && n % 1 !== 0 ? n.toFixed(1) : Math.floor(n).toString();
  let i = 0;
  while (Math.abs(n) >= 1000 && i < SUFFIXES.length - 1) {
    n /= 1000;
    i++;
  }
  return `${n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0)}${SUFFIXES[i]}`;
}
