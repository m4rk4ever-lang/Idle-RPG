// Placeholder sound effects, synthesised with Web Audio until real sounds arrive.
// Replace a sound by adding a file and playing it here; callers only use play('name').
import { settings } from './settings';

type Sfx = 'hit' | 'crit' | 'loot' | 'level' | 'boss' | 'click' | 'gift' | 'hurt' | 'charge' | 'slam' | 'brace' | 'stomp' | 'victory';

let ctx: AudioContext | null = null;

/** Browsers only allow sound after a tap: call this from the first tap. */
export function unlockAudio(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null; // no Web Audio: the game stays silent
  }
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0) {
  if (!ctx || settings.sfx <= 0) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol * settings.sfx, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

let last = 0;
export function play(name: Sfx): void {
  if (!ctx || settings.sfx <= 0) return;
  // hits can come many per second: keep them from piling up
  const now = performance.now();
  if (!['level', 'gift', 'boss', 'charge', 'slam', 'brace', 'stomp', 'victory'].includes(name) && now - last < 60) return;
  last = now;
  switch (name) {
    case 'hit':
      tone(220, 0.08, 'triangle', 0.12, 120);
      break;
    case 'hurt':
      tone(160, 0.1, 'sawtooth', 0.05, 90);
      break;
    case 'crit':
      tone(520, 0.12, 'square', 0.07, 260);
      tone(780, 0.1, 'triangle', 0.08, undefined, 0.03);
      break;
    case 'loot':
      tone(880, 0.09, 'sine', 0.1);
      tone(1320, 0.12, 'sine', 0.08, undefined, 0.07);
      break;
    case 'level':
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'triangle', 0.09, undefined, i * 0.08));
      break;
    case 'boss':
      tone(110, 0.5, 'sawtooth', 0.06, 70);
      tone(165, 0.5, 'triangle', 0.06, 110, 0.05);
      break;
    case 'gift':
      [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.2, 'sine', 0.08, undefined, i * 0.06));
      break;
    case 'charge':
      tone(140, 1.2, 'sawtooth', 0.04, 420);
      break;
    case 'slam':
      tone(90, 0.35, 'square', 0.09, 40);
      tone(60, 0.5, 'sine', 0.12, 30, 0.02);
      break;
    case 'brace':
      tone(1046, 0.18, 'triangle', 0.09);
      tone(1568, 0.22, 'sine', 0.06, undefined, 0.04);
      break;
    case 'stomp':
      tone(70, 0.3, 'sine', 0.14, 40);
      break;
    case 'victory':
      [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i < 5 ? 0.14 : 0.5, 'triangle', 0.09, undefined, i * 0.11));
      break;
    case 'click':
      tone(660, 0.04, 'sine', 0.06);
      break;
  }
}
