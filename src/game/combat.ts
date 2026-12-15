import { B } from '../data/balance';
import { MonsterDef } from '../data/zones';
import { Emitter } from './emitter';
import { BossKind, GameModel } from './model';
import { dps } from './offline';

export interface Enemy {
  uid: number;
  def: MonsterDef;
  boss: boolean;
  elite: boolean;
  hp: number;
  maxHp: number;
  atk: number;
  x: number;
  atkTimer: number;
  slowUntil: number;
  moving: boolean; // walking on its own (not just carried along by the scrolling world)
}

export type Phase = 'travel' | 'fight' | 'dead';

/**
 * Live auto-battle. Pure logic: positions are numbers, the scene only draws them.
 * Events: spawn, death, damage, heroAttack, enemyAttack, skill, heroHit, heroDeath,
 * respawn, clear, bossStart, bossWin, bossFail, shield, heal, blocked, companion,
 * bossCharge, bossSlam, braced, bossEnrage.
 */
export class Combat extends Emitter {
  phase: Phase = 'travel';
  enemies: Enemy[] = [];
  heroHp: number;
  phaseTimer = B.world.travelTime;
  heroAtkTimer = 0;
  skillTimers: Record<string, number> = {};
  bossFight = false;
  bossKind: BossKind = 'progress';
  bossTimeLeft = 0;
  /** Boss slam: seconds until the next wind-up; while charging, the time left until it lands. */
  slamTimer = 0;
  charging = 0;
  braced = false;
  enraged = false;
  time = 0;
  /** True while the hero walks: between fights, and while closing in on the next enemy. */
  advancing = true;
  /** How fast the world scrolls past this frame, in px/s (the scene moves the ground at this speed). */
  scrollSpeed = 0;
  private scroll = 0;
  private pending: { t: number; fn: () => void }[] = [];
  /** Aegis of Waking: damage still absorbed before HP is lost. */
  shield = 0;
  /** Brom's Stitch Shield is up: he takes the next enemy hit. */
  guard = false;
  guardBy = '';
  private compTimers: Record<string, number> = {};
  private autoCount = 0;
  private uid = 1;

  /** On-screen width; elites are drawn bigger. */
  static width(def: MonsterDef, elite = false): number {
    return def.w * (elite ? B.stage.elite.scale : 1);
  }

  /** Where the front enemy stops: its edge just overlapping the hero's front. */
  static reach(def: MonsterDef, boss = false, elite = false): number {
    const f = def.reach ?? (boss ? B.world.bossReachFactor : B.world.reachFactor);
    return B.world.heroX + B.world.heroFront + (Combat.width(def, elite) / 2) * f;
  }

  /** Average time from a group appearing to the first blow, used by the offline simulation. */
  static approachTime(defs: MonsterDef[]): number {
    const avg = defs.reduce((a, d) => a + B.world.spawnX + d.w / 2 - Combat.reach(d), 0) / defs.length;
    return avg / (B.world.heroWalk + B.world.enemyWalk);
  }

  /** Target x for each enemy: the front one in melee reach, the rest queued behind it. */
  private slots(): number[] {
    const out: number[] = [];
    this.enemies.forEach((e, i) => {
      if (i === 0) out.push(Combat.reach(e.def, e.boss, e.elite));
      else {
        const prev = this.enemies[i - 1];
        out.push(out[i - 1] + ((Combat.width(prev.def, prev.elite) + Combat.width(e.def, e.elite)) / 2) * B.world.queueGap);
      }
    });
    return out;
  }

  private later(delay: number, fn: () => void): void {
    this.pending.push({ t: this.time + delay, fn });
  }

  private runPending(): void {
    if (!this.pending.length) return;
    const due = this.pending.filter((p) => p.t <= this.time);
    this.pending = this.pending.filter((p) => p.t > this.time);
    for (const p of due) if (this.phase === 'fight') p.fn();
  }

  constructor(private m: GameModel) {
    super();
    this.heroHp = m.stats.maxHp;
  }

  get heroX(): number {
    return B.world.heroX;
  }

  /** Drop the current fight, e.g. after travelling to another zone. */
  reset(): void {
    if (this.enemies.length) this.emit('clear');
    this.enemies = [];
    this.bossFight = false;
    this.pending = [];
    this.phase = 'travel';
    this.phaseTimer = B.world.travelTime;
  }

  private heal(amount: number, source: string): void {
    const max = this.m.stats.maxHp;
    const real = Math.min(amount, max - this.heroHp);
    if (real <= 0) return;
    this.heroHp += real;
    this.emit('heal', { amount: real, source });
  }

  /** Companion timer: true when the skill fires now. */
  private ready(key: string, cd: number, dt: number): boolean {
    if (this.compTimers[key] === undefined) this.compTimers[key] = cd * 0.5;
    this.compTimers[key] -= dt;
    if (this.compTimers[key] > 0) return false;
    this.compTimers[key] = cd;
    return true;
  }

  /** Companions act during fights, each skill on its own timer. */
  private companions(dt: number, inRange: boolean): void {
    const m = this.m;
    const st = m.stats;
    const regen = m.partyBonus('regen');
    if (regen > 0) this.heroHp = Math.min(st.maxHp, this.heroHp + st.maxHp * regen * dt);
    for (const { id, k, sk, power } of m.partySkills()) {
      const key = `${id}${k}`;
      switch (sk.effect) {
        case 'heal':
          if (this.heroHp < st.maxHp && this.ready(key, sk.cd, dt)) {
            this.emit('companion', { id, skill: k, effect: sk.effect });
            this.heal(st.maxHp * power, id);
          }
          break;
        case 'slow':
          if (inRange && this.enemies.length && this.ready(key, sk.cd, dt)) {
            this.emit('companion', { id, skill: k, effect: sk.effect });
            for (const e of this.enemies) e.slowUntil = Math.max(e.slowUntil, this.time + (sk.seconds ?? 3));
          }
          break;
        case 'strike':
          if (inRange && this.ready(key, sk.cd, dt)) {
            this.emit('companion', { id, skill: k, effect: sk.effect });
            this.later(0.15, () => this.enemies[0] && this.hit(this.enemies[0], st.atk * power, id));
          }
          break;
        case 'strikeAll':
          if (inRange && this.enemies.length && this.ready(key, sk.cd, dt)) {
            this.emit('companion', { id, skill: k, effect: sk.effect });
            this.later(0.25, () => {
              for (const e of [...this.enemies]) this.hit(e, st.atk * power, id);
            });
          }
          break;
        case 'guard':
          if (!this.guard && inRange && this.ready(key, sk.cd, dt)) {
            this.guard = true;
            this.guardBy = id;
            this.emit('companion', { id, skill: k, effect: sk.effect });
          }
          break;
      }
    }
  }

  /** An enemy blow lands: Brom's guard, then the Aegis shield, then HP. */
  private heroTakes(atk: number): void {
    if (this.guard) {
      this.guard = false;
      this.emit('blocked', this.guardBy);
      return;
    }
    let dmg = atk * this.m.damageTakenMult();
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg -= absorbed;
      if (dmg <= 0) {
        this.emit('blocked', 'aegis');
        return;
      }
    }
    this.heroHp -= dmg;
    this.emit('heroHit', dmg);
    if (this.heroHp <= 0) this.heroDie();
  }

  update(dt: number): void {
    this.time += dt;
    const st = this.m.stats;
    if (this.heroHp > st.maxHp) this.heroHp = st.maxHp;

    // skill cooldowns tick always, but only fire in melee range
    for (const sk of this.m.activeSkills()) {
      if (this.skillTimers[sk.def.id] === undefined) this.skillTimers[sk.def.id] = sk.cd * 0.5;
      this.skillTimers[sk.def.id] = Math.max(0, this.skillTimers[sk.def.id] - dt);
    }

    if (this.phase === 'dead') {
      this.advancing = false;
      this.scrollSpeed = 0;
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.heroHp = st.maxHp;
        this.phase = 'travel';
        this.phaseTimer = B.world.travelTime;
        this.emit('respawn');
      }
      return;
    }

    if (this.phase === 'travel') {
      this.heroHp = Math.min(st.maxHp, this.heroHp + st.maxHp * B.hero.healTravel * dt);
      this.advancing = true;
      this.scrollSpeed = B.world.heroWalk;
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.spawn();
      return;
    }

    // ---- fight ----
    this.heroHp = Math.min(st.maxHp, this.heroHp + st.maxHp * B.hero.regenFight * dt);
    const w = B.world;
    this.runPending();
    if (this.phase !== 'fight') return;

    // The hero walks (the world scrolls) until the front enemy is in reach; enemies also
    // walk towards their place in the queue. Nobody overshoots their spot.
    const slots = this.slots();
    const front = this.enemies[0];
    const frontGap = front ? front.x - slots[0] : 0;
    this.scroll = frontGap > 0.5 ? Math.min(w.heroWalk * dt, frontGap) : 0;
    this.advancing = this.scroll > 0;
    this.enemies.forEach((e, i) => {
      e.x -= this.scroll;
      const speed = w.enemyWalk * (this.time < e.slowUntil ? w.slowFactor : 1);
      const step = Math.min(speed * dt, Math.max(0, e.x - slots[i]));
      e.x -= step;
      e.moving = step > 0.01;
    });
    this.scrollSpeed = dt > 0 ? this.scroll / dt : 0;

    const inRange = !!front && front.x - slots[0] <= 0.5;

    if (inRange) {
      this.heroAtkTimer -= dt;
      if (this.heroAtkTimer <= 0) {
        this.heroAtkTimer = st.interval;
        this.emit('heroAttack');
        // Vigil's Rhythm: every 5th swing is a guaranteed critical hit
        this.autoCount++;
        const sure = this.m.rank('vigils_rhythm') > 0 && this.autoCount % 5 === 0;
        // damage lands when the sword does, on whoever is in front by then
        this.later(w.hitDelay, () => this.enemies[0] && this.hit(this.enemies[0], st.atk, 'attack', sure));
      }

      for (const sk of this.m.activeSkills()) {
        if (this.skillTimers[sk.def.id] > 0 || !this.enemies.length) continue;
        this.skillTimers[sk.def.id] = sk.cd;
        this.emit('skill', sk.def.id);
        if (sk.def.shield) {
          this.shield = st.maxHp * sk.mult;
          this.emit('shield', this.shield);
          continue;
        }
        const dmg = st.atk * sk.mult;
        if (sk.def.aoe) {
          for (const e of [...this.enemies]) {
            e.slowUntil = this.time + w.slowDuration;
            this.hit(e, dmg, sk.def.id);
          }
        } else if (this.enemies[0]) {
          this.hit(this.enemies[0], dmg, sk.def.id);
        }
      }

      const attacker = this.enemies[0];
      if (attacker?.boss && this.phase === 'fight') this.bossMoves(attacker, dt);
      if (attacker && this.phase === 'fight' && !(attacker.boss && this.charging > 0)) {
        const slow = this.time < attacker.slowUntil ? w.slowFactor : 1;
        attacker.atkTimer -= dt * slow * (attacker.boss && this.enraged ? B.boss.enrageSpeed : 1);
        if (attacker.atkTimer <= 0) {
          attacker.atkTimer = B.monster.interval;
          this.emit('enemyAttack', attacker);
          this.later(w.enemyHitDelay, () => {
            if (this.enemies.includes(attacker)) this.heroTakes(attacker.atk);
          });
        }
      }
    }
    if (this.phase === 'fight') this.companions(dt, inRange);

    if (this.bossFight && this.phase === 'fight') {
      this.bossTimeLeft -= dt;
      if (this.bossTimeLeft <= 0) this.endBoss(false);
    }

    if (this.phase === 'fight' && this.enemies.length === 0) {
      this.pending = [];
      this.phase = 'travel';
      this.phaseTimer = B.world.travelTime;
    }
  }

  private spawn(): void {
    const zone = this.m.zone;
    this.phase = 'fight';
    this.heroAtkTimer = 0.2;
    const kind = this.m.nextBoss();
    if (kind) {
      this.bossKind = kind;
      const m = this.m.monster(zone.boss, true);
      this.bossFight = true;
      this.bossTimeLeft = B.boss.timer;
      this.slamTimer = B.boss.slamFirst;
      this.charging = 0;
      this.braced = false;
      this.enraged = false;
      const hp = Math.max(m.hp, dps(this.m, 1).single * B.boss.minFight);
      this.addEnemy(zone.boss, true, hp, m.atk, B.world.spawnX + zone.boss.w / 2, false);
      this.emit('bossStart', zone.boss);
      return;
    }
    const [lo, hi] = this.m.group();
    const n = lo + Math.floor(Math.random() * (hi - lo + 1));
    // line them up just off screen, a little further apart than their queue spots
    let x = B.world.spawnX;
    let prevW = 0;
    for (let i = 0; i < n; i++) {
      const def = zone.monsters[Math.floor(Math.random() * zone.monsters.length)];
      const elite = Math.random() < this.m.eliteChance();
      const m = this.m.monster(def, false, elite);
      const w = Combat.width(def, elite);
      x += i === 0 ? w / 2 : (prevW + w) / 2 + 30;
      prevW = w;
      this.addEnemy(def, false, m.hp, m.atk, x, elite);
    }
  }

  private addEnemy(def: MonsterDef, boss: boolean, hp: number, atk: number, x: number, elite: boolean): void {
    const e: Enemy = {
      uid: this.uid++,
      def,
      boss,
      elite,
      hp,
      maxHp: hp,
      atk,
      x,
      atkTimer: B.monster.interval * 0.6,
      slowUntil: 0,
      moving: true,
    };
    this.enemies.push(e);
    this.emit('spawn', e);
  }

  private hit(e: Enemy, base: number, source: string, sureCrit = false): void {
    if (!this.enemies.includes(e)) return;
    const st = this.m.stats;
    const crit = sureCrit || Math.random() < st.crit;
    const dmg = base * (crit ? st.critMult : 1) * (0.92 + Math.random() * 0.16);
    e.hp -= dmg;
    this.emit('damage', { enemy: e, amount: dmg, crit, source });
    if (e.hp <= 0) this.kill(e);
  }

  private kill(e: Enemy): void {
    this.enemies = this.enemies.filter((x) => x !== e);
    this.emit('death', e);
    const drink = this.m.passive('dreamdrinker');
    if (drink > 0) this.heal(this.m.stats.maxHp * drink, 'dreamdrinker');
    if (e.boss) {
      this.endBoss(true);
    } else {
      this.m.onKill(e.def, undefined, e.elite);
    }
  }

  /** Boss specials: the telegraphed slam and the enrage at low HP. */
  private bossMoves(boss: Enemy, dt: number): void {
    const bb = B.boss;
    if (!this.enraged && boss.hp / boss.maxHp <= bb.enrageAt) {
      this.enraged = true;
      this.emit('bossEnrage', boss);
    }
    if (this.charging > 0) {
      this.charging -= dt;
      if (this.charging <= 0) {
        this.charging = 0;
        this.slamTimer = bb.slamEvery;
        const braced = this.braced;
        this.emit('bossSlam', { enemy: boss, braced });
        this.later(B.world.enemyHitDelay, () => {
          if (this.enemies.includes(boss)) this.heroTakes(Math.max(boss.atk * bb.slamMult, this.m.stats.maxHp * bb.slamFloor) * (braced ? bb.bracedMult : 1));
        });
      }
      return;
    }
    this.slamTimer -= dt;
    if (this.slamTimer <= 0) {
      this.charging = bb.slamWindup;
      this.braced = false;
      this.emit('bossCharge', boss);
    }
  }

  /** The player tapped during a boss wind-up. Returns true if that braced the hero. */
  brace(): boolean {
    if (!this.bossFight || this.charging <= 0 || this.braced || this.phase !== 'fight') return false;
    this.braced = true;
    this.emit('braced');
    return true;
  }

  private endBoss(won: boolean): void {
    this.bossFight = false;
    this.charging = 0;
    if (won) {
      this.m.onBossWin(this.bossKind);
      this.emit('bossWin');
    } else {
      this.m.onBossFail(this.bossKind);
      this.emit('bossFail');
      if (this.enemies.length) this.emit('clear');
      this.enemies = [];
      this.phase = 'travel';
      this.phaseTimer = B.world.travelTime;
    }
  }

  private heroDie(): void {
    this.phase = 'dead';
    this.shield = 0;
    this.guard = false;
    this.pending = [];
    this.phaseTimer = B.world.respawnTime;
    this.emit('heroDeath');
    const wasBoss = this.bossFight;
    this.charging = 0;
    if (this.enemies.length) this.emit('clear');
    this.enemies = [];
    if (wasBoss) {
      this.bossFight = false;
      this.m.onBossFail(this.bossKind);
      this.emit('bossFail');
    } else {
      this.m.onHeroDeath(); // auto-advance: drop back a stage and farm there
    }
  }
}
