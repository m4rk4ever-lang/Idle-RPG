import { B } from '../data/balance';
import { MonsterDef } from '../data/zones';
import { Emitter } from './emitter';
import { GameModel } from './model';

export interface Enemy {
  uid: number;
  def: MonsterDef;
  boss: boolean;
  hp: number;
  maxHp: number;
  atk: number;
  x: number;
  atkTimer: number;
  slowUntil: number;
}

export type Phase = 'travel' | 'fight' | 'dead';

/**
 * Live auto-battle. Pure logic: positions are numbers, the scene only draws them.
 * Events: spawn, death, damage, heroAttack, enemyAttack, skill, heroHit, heroDeath,
 * respawn, clear, bossStart, bossWin, bossFail.
 */
export class Combat extends Emitter {
  phase: Phase = 'travel';
  enemies: Enemy[] = [];
  heroHp: number;
  phaseTimer = B.world.travelTime;
  heroAtkTimer = 0;
  skillTimers: Record<string, number> = {};
  bossFight = false;
  bossTimeLeft = 0;
  time = 0;
  private uid = 1;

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
    this.phase = 'travel';
    this.phaseTimer = B.world.travelTime;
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
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.spawn();
      return;
    }

    // ---- fight ----
    this.heroHp = Math.min(st.maxHp, this.heroHp + st.maxHp * B.hero.regenFight * dt);
    const w = B.world;
    this.enemies.forEach((e, i) => {
      const target = this.heroX + w.meleeReach + i * w.enemySpacing + (e.boss ? 40 : 0);
      const speed = w.walkSpeed * (this.time < e.slowUntil ? w.slowFactor : 1);
      if (e.x > target) e.x = Math.max(target, e.x - speed * dt);
    });

    const front = this.enemies[0];
    const inRange = !!front && front.x <= this.heroX + w.meleeReach + (front.boss ? 40 : 0) + 0.5;

    if (inRange) {
      this.heroAtkTimer -= dt;
      if (this.heroAtkTimer <= 0) {
        this.heroAtkTimer = st.interval;
        this.emit('heroAttack');
        this.hit(front, st.atk, 'attack');
      }

      for (const sk of this.m.activeSkills()) {
        if (this.skillTimers[sk.def.id] > 0 || !this.enemies.length) continue;
        this.skillTimers[sk.def.id] = sk.cd;
        this.emit('skill', sk.def.id);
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
      if (attacker && this.phase === 'fight') {
        const slow = this.time < attacker.slowUntil ? w.slowFactor : 1;
        attacker.atkTimer -= dt * slow;
        if (attacker.atkTimer <= 0) {
          attacker.atkTimer = B.monster.interval;
          this.emit('enemyAttack', attacker);
          this.heroHp -= attacker.atk;
          this.emit('heroHit', attacker.atk);
          if (this.heroHp <= 0) this.heroDie();
        }
      }
    }

    if (this.bossFight && this.phase === 'fight') {
      this.bossTimeLeft -= dt;
      if (this.bossTimeLeft <= 0) this.endBoss(false);
    }

    if (this.phase === 'fight' && this.enemies.length === 0) {
      this.phase = 'travel';
      this.phaseTimer = B.world.travelTime;
    }
  }

  private spawn(): void {
    const zone = this.m.zone;
    this.phase = 'fight';
    this.heroAtkTimer = 0.2;
    if (this.m.shouldFightBoss()) {
      const m = this.m.monster(zone.boss, true);
      this.bossFight = true;
      this.bossTimeLeft = B.boss.timer;
      this.addEnemy(zone.boss, true, m.hp, m.atk, 0);
      this.emit('bossStart', zone.boss);
      return;
    }
    const [lo, hi] = zone.group;
    const n = lo + Math.floor(Math.random() * (hi - lo + 1));
    for (let i = 0; i < n; i++) {
      const def = zone.monsters[Math.floor(Math.random() * zone.monsters.length)];
      const m = this.m.monster(def, false);
      this.addEnemy(def, false, m.hp, m.atk, i * 110);
    }
  }

  private addEnemy(def: MonsterDef, boss: boolean, hp: number, atk: number, offset: number): void {
    const e: Enemy = {
      uid: this.uid++,
      def,
      boss,
      hp,
      maxHp: hp,
      atk,
      x: B.world.spawnX + offset,
      atkTimer: B.monster.interval * 0.6,
      slowUntil: 0,
    };
    this.enemies.push(e);
    this.emit('spawn', e);
  }

  private hit(e: Enemy, base: number, source: string): void {
    if (!this.enemies.includes(e)) return;
    const st = this.m.stats;
    const crit = Math.random() < st.crit;
    const dmg = base * (crit ? st.critMult : 1) * (0.92 + Math.random() * 0.16);
    e.hp -= dmg;
    this.emit('damage', { enemy: e, amount: dmg, crit, source });
    if (e.hp <= 0) this.kill(e);
  }

  private kill(e: Enemy): void {
    this.enemies = this.enemies.filter((x) => x !== e);
    this.emit('death', e);
    if (e.boss) {
      this.endBoss(true);
    } else {
      this.m.onKill(e.def);
    }
  }

  private endBoss(won: boolean): void {
    this.bossFight = false;
    if (won) {
      this.m.onBossWin();
      this.emit('bossWin');
    } else {
      this.m.onBossFail();
      this.emit('bossFail');
      if (this.enemies.length) this.emit('clear');
      this.enemies = [];
      this.phase = 'travel';
      this.phaseTimer = B.world.travelTime;
    }
  }

  private heroDie(): void {
    this.phase = 'dead';
    this.phaseTimer = B.world.respawnTime;
    this.emit('heroDeath');
    const wasBoss = this.bossFight;
    if (this.enemies.length) this.emit('clear');
    this.enemies = [];
    if (wasBoss) {
      this.bossFight = false;
      this.m.onBossFail();
      this.emit('bossFail');
    }
  }
}
