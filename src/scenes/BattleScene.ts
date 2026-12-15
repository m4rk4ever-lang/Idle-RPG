import Phaser from 'phaser';
import { B } from '../data/balance';
import { ZONES, MonsterDef } from '../data/zones';
import { BG_LAYERS, HERO_FRAMES, IMAGES, MON_FRAMES, STRIPS, bgKey, bgUrl } from '../art/manifest';
import { Combat, Enemy } from '../game/combat';
import { GameModel } from '../game/model';
import { fmt } from '../game/time';
import { play } from '../game/sfx';
import { settings } from '../game/settings';

export const VIEW_W = 720;
export const VIEW_H = 460;
const GROUND_Y = 400; // feet line
const HERO_H = 170; // on-screen hero height in px
const MON_H = 110;
const FONT = '"Arial Rounded MT Bold", "Trebuchet MS", system-ui, sans-serif';

interface EnemyView {
  e: Enemy;
  root: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
  hpBar: Phaser.GameObjects.Graphics;
  hasFrames: boolean;
  baseScale: number;
  busy: boolean; // playing attack/hit frame
}

/** Draws the Combat state. All rules live in Combat/GameModel. */
export class BattleScene extends Phaser.Scene {
  private m!: GameModel;
  private c!: Combat;
  private layers: Phaser.GameObjects.TileSprite[] = [];
  private hero!: Phaser.GameObjects.Sprite;
  private heroScale = 1;
  private heroBusy = false;
  private heroHpBar!: Phaser.GameObjects.Graphics;
  private views = new Map<number, EnemyView>();
  private walkTimer = 0;
  private scrollSmooth = 0;
  private bossUi!: Phaser.GameObjects.Container;
  private bossName!: Phaser.GameObjects.Text;
  private bossBar!: Phaser.GameObjects.Graphics;
  private bossTime!: Phaser.GameObjects.Text;
  private shownZone = -1;

  constructor() {
    super('battle');
  }

  init(data: { model: GameModel; combat: Combat }) {
    this.m = data.model;
    this.c = data.combat;
  }

  preload() {
    for (const s of STRIPS) this.load.image(s.key, s.url);
    for (const [k, url] of Object.entries(IMAGES)) this.load.image(k, url);
    for (const z of ZONES) for (const l of BG_LAYERS) this.load.image(bgKey(z.id, l), bgUrl(z.id, l));
    this.load.on('loaderror', (f: Phaser.Loader.File) => console.warn('missing art, using placeholder:', f.key));
  }

  create() {
    // cut the strips into frames 0..n-1
    for (const s of STRIPS) {
      if (!this.textures.exists(s.key)) continue;
      const tex = this.textures.get(s.key);
      const src = tex.getSourceImage() as HTMLImageElement;
      const fw = Math.floor(src.width / s.frames);
      for (let i = 0; i < s.frames; i++) tex.add(i, 0, i * fw, 0, fw, src.height);
    }
    this.makePlaceholders();

    this.buildBackground();
    this.buildHero();
    this.buildBossUi();

    const c = this.c;
    c.on('spawn', (e: Enemy) => this.addEnemy(e));
    c.on('death', (e: Enemy) => this.killEnemy(e));
    c.on('damage', (d: { enemy: Enemy; amount: number; crit: boolean; source: string }) => {
      play(d.crit ? 'crit' : 'hit');
      this.onDamage(d);
    });
    c.on('heroAttack', () => this.heroSwing());
    c.on('enemyAttack', (e: Enemy) => this.enemyAttack(e));
    c.on('skill', (id: string) => this.skillFx(id));
    c.on('heroHit', () => {
      play('hurt');
      this.heroHurt();
    });
    c.on('heroDeath', () => this.heroDeath());
    c.on('respawn', () => this.heroRespawn());
    c.on('clear', () => this.clearEnemies());
    c.on('bossStart', (def: MonsterDef) => {
      play('boss');
      this.banner(`BOSS: ${def.name}`, '#ff8fb8');
    });
    c.on('bossWin', () => this.banner('BOSS DEFEATED!', '#ffe27a'));
    c.on('bossFail', () => this.banner('The boss was too strong…', '#c9c2e6'));
    // after the "boss defeated" banner: the new dream is open, the player decides when to go
    this.m.on('zoneUnlocked', (u: { name: string; depth: number }) =>
      this.time.delayedCall(1700, () => this.banner(`${u.depth ? `Deeper Dream +${u.depth}` : u.name} unlocked!\nTap Travel when you're ready`, '#ffe27a')),
    );
    this.m.on('levelUp', (lvl: number) => {
      play('level');
      this.levelUp(lvl);
    });
    this.m.on('loot', (it: { rarity: string }) => {
      play('loot');
      this.lootPop(it.rarity);
    });
    this.m.on('lookChanged', () => this.hero.setTexture(this.heroKey(), HERO_FRAMES.idle));
  }

  // ---------- setup ----------

  private heroKey() {
    return this.textures.exists(`hero_${this.m.s.look}`) ? `hero_${this.m.s.look}` : 'ph_hero';
  }

  private makePlaceholders() {
    const g = this.add.graphics();
    const mk = (key: string, w: number, h: number, draw: () => void) => {
      if (this.textures.exists(key)) return;
      g.clear();
      draw();
      g.generateTexture(key, w, h);
    };
    mk('ph_hero', 120, 170, () => {
      g.fillStyle(0xc9d2ec).fillRoundedRect(20, 60, 80, 100, 18);
      g.fillStyle(0xdde2ec).fillCircle(60, 50, 45);
    });
    for (const z of ZONES) {
      for (const d of [...z.monsters, z.boss]) {
        mk(`mon_${d.id}`, d.w, d.h, () => {
          g.fillStyle(d.color).fillRoundedRect(0, 0, d.w, d.h, Math.min(d.w, d.h) / 2.2);
          g.fillStyle(0x22143b).fillCircle(d.w * 0.25, d.h * 0.35, 4).fillCircle(d.w * 0.45, d.h * 0.35, 4);
        });
      }
      const p = z.palette;
      mk(bgKey(z.id, 'sky'), 64, 64, () => {
        g.fillGradientStyle(p.skyTop, p.skyTop, p.skyBottom, p.skyBottom, 1).fillRect(0, 0, 64, 64);
      });
      mk(bgKey(z.id, 'far'), 512, 160, () => {
        g.fillStyle(p.far);
        for (let x = 0; x <= 512; x += 128) g.fillCircle(x, 160, 90);
      });
      mk(bgKey(z.id, 'mid'), 512, 160, () => {
        g.fillStyle(p.mid);
        for (let x = 64; x <= 512; x += 128) g.fillEllipse(x, 150, 140, 70);
      });
      mk(bgKey(z.id, 'ground'), 256, 80, () => {
        g.fillStyle(p.groundEdge).fillRect(0, 0, 256, 10);
        g.fillStyle(p.ground).fillRect(0, 10, 256, 70);
      });
    }
    for (const [key, color] of Object.entries({ fx_slash: 0xbfe6ff, fx_wave: 0xc9a8ff, fx_hit: 0xffe27a, fx_crit: 0xff8fb8, fx_poof: 0xf2e6ff, fx_levelup: 0xffe27a })) {
      mk(key, 120, 120, () => g.fillStyle(color, 0.9).fillCircle(60, 60, 55));
    }
    g.destroy();
  }

  private buildBackground() {
    this.layers.forEach((l) => l.destroy());
    this.layers = [];
    const zone = this.m.zone;
    this.shownZone = this.m.s.zoneIndex;
    // layer placement: [key, y of top, height]
    const place: Record<string, [number, number]> = {
      sky: [0, 330],
      far: [150, 190],
      mid: [180, 230],
      ground: [GROUND_Y - 34, VIEW_H - GROUND_Y + 34],
    };
    BG_LAYERS.forEach((l, depth) => {
      const key = bgKey(zone.id, l);
      const [y, h] = place[l];
      const src = this.textures.get(key).getSourceImage() as HTMLImageElement;
      const ts = this.add.tileSprite(0, y, VIEW_W, h, key).setOrigin(0, 0).setDepth(-10 + depth);
      ts.tileScaleX = ts.tileScaleY = h / src.height;
      if (l === 'sky') ts.tileScaleX = ts.tileScaleY = Math.max(h / src.height, VIEW_W / src.width);
      if (l === 'far') ts.setTint(0xe6e0ff).setAlpha(0.9);
      if (l === 'mid') ts.setTint(0xf2eeff);
      this.layers.push(ts);
    });
  }

  private buildHero() {
    this.hero = this.add.sprite(B.world.heroX, GROUND_Y, this.heroKey(), HERO_FRAMES.idle).setOrigin(0.48, 1).setDepth(5);
    this.heroScale = HERO_H / this.hero.height;
    this.hero.setScale(this.heroScale);
    this.heroHpBar = this.add.graphics().setDepth(6);
  }

  private buildBossUi() {
    this.bossName = this.add.text(VIEW_W / 2, 16, '', { fontFamily: FONT, fontSize: '22px', color: '#ffffff', stroke: '#312a5c', strokeThickness: 5 }).setOrigin(0.5, 0);
    this.bossBar = this.add.graphics();
    this.bossTime = this.add.text(VIEW_W / 2, 74, '', { fontFamily: FONT, fontSize: '18px', color: '#ffe27a', stroke: '#312a5c', strokeThickness: 4 }).setOrigin(0.5, 0);
    this.bossUi = this.add.container(0, 0, [this.bossBar, this.bossName, this.bossTime]).setDepth(20).setVisible(false);
  }

  // ---------- enemies ----------

  private addEnemy(e: Enemy) {
    const key = `mon_${e.def.id}`;
    const tex = this.textures.get(key);
    const hasFrames = tex.frameTotal > 2; // __BASE + frames
    const sprite = this.add.image(0, 0, key, hasFrames ? MON_FRAMES.idle : undefined).setOrigin(0.5, 1);
    const targetH = e.def.h;
    const baseScale = targetH / sprite.height;
    sprite.setScale(baseScale);
    const hpBar = this.add.graphics();
    const shadow = this.add.ellipse(0, -2, sprite.displayWidth * 0.55, 14, 0x312a5c, 0.22);
    const root = this.add.container(e.x, GROUND_Y, [shadow, sprite, hpBar]).setDepth(4);
    this.views.set(e.uid, { e, root, sprite, hpBar, hasFrames, baseScale, busy: false });
    root.setAlpha(0);
    this.tweens.add({ targets: root, alpha: 1, duration: 250 });
  }

  private setMonFrame(v: EnemyView, frame: number) {
    if (v.hasFrames) v.sprite.setFrame(frame);
  }

  private enemyAttack(e: Enemy) {
    const v = this.views.get(e.uid);
    if (!v) return;
    this.tweens.killTweensOf(v.sprite);
    v.sprite.x = 0;
    v.busy = true;
    this.setMonFrame(v, MON_FRAMES.attack);
    this.tweens.add({
      targets: v.sprite,
      x: -28,
      duration: 110,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => {
        v.busy = false;
        this.setMonFrame(v, MON_FRAMES.idle);
      },
    });
  }

  private onDamage(d: { enemy: Enemy; amount: number; crit: boolean; source: string }) {
    const v = this.views.get(d.enemy.uid);
    const x = v ? v.root.x : d.enemy.x;
    const h = v ? v.sprite.displayHeight : MON_H;
    this.floatText(x + Phaser.Math.Between(-14, 14), GROUND_Y - h - 6, fmt(d.amount), d.crit ? '#ffd23f' : '#ffffff', d.crit ? 34 : 24);
    this.fx(d.crit ? 'fx_crit' : 'fx_hit', x - 10, GROUND_Y - h * 0.5, d.crit ? 0.42 : 0.28);
    if (v) {
      v.sprite.setTintFill(0xffffff);
      this.time.delayedCall(70, () => v.sprite.clearTint());
      if (!v.busy) {
        v.busy = true;
        this.setMonFrame(v, MON_FRAMES.hit);
        this.tweens.add({ targets: v.sprite, x: 10, duration: 70, yoyo: true, onComplete: () => { v.busy = false; this.setMonFrame(v, MON_FRAMES.idle); } });
      }
    }
  }

  private killEnemy(e: Enemy) {
    const v = this.views.get(e.uid);
    if (!v) return;
    this.views.delete(e.uid);
    this.setMonFrame(v, MON_FRAMES.hit);
    v.hpBar.clear();
    this.fx('fx_poof', v.root.x, GROUND_Y - v.sprite.displayHeight * 0.45, e.boss ? 0.9 : 0.5, 500);
    this.tweens.add({
      targets: v.root,
      alpha: 0,
      scaleX: 1.2,
      scaleY: 0.4,
      duration: 260,
      onComplete: () => v.root.destroy(),
    });
  }

  private clearEnemies() {
    for (const v of this.views.values()) {
      this.tweens.add({ targets: v.root, alpha: 0, duration: 300, onComplete: () => v.root.destroy() });
    }
    this.views.clear();
  }

  // ---------- hero ----------

  private heroSwing() {
    if (this.heroBusy || this.c.phase !== 'fight') return;
    this.heroBusy = true;
    this.hero.setFrame(HERO_FRAMES.windup);
    this.time.delayedCall(110, () => {
      this.hero.setFrame(HERO_FRAMES.swing);
      this.tweens.add({ targets: this.hero, x: B.world.heroX + 16, duration: 80, yoyo: true });
    });
    this.time.delayedCall(330, () => {
      this.heroBusy = false;
      if (this.c.phase === 'fight') this.hero.setFrame(HERO_FRAMES.idle);
    });
  }

  private heroHurt() {
    this.hero.setTint(0xffc4cc);
    this.time.delayedCall(90, () => this.hero.clearTint());
    if (!this.heroBusy) {
      this.hero.setFrame(HERO_FRAMES.hit);
      this.time.delayedCall(180, () => !this.heroBusy && this.c.phase === 'fight' && this.hero.setFrame(HERO_FRAMES.idle));
    }
  }

  private heroDeath() {
    this.hero.setFrame(HERO_FRAMES.hit);
    this.tweens.add({ targets: this.hero, alpha: 0.25, angle: -12, duration: 400 });
    this.banner('Knocked out… dreaming again soon', '#c9c2e6');
  }

  private heroRespawn() {
    this.hero.setAngle(0);
    this.tweens.add({ targets: this.hero, alpha: 1, duration: 300 });
  }

  private skillFx(id: string) {
    const front = this.c.enemies[0];
    const fx = front ? front.x : B.world.heroX + 120;
    if (id === 'dreamsteel_strike') {
      this.hero.setFrame(HERO_FRAMES.swing);
      this.fx('fx_slash', fx - 20, GROUND_Y - 110, 0.55, 380);
      if (!settings.reduceMotion) this.cameras.main.shake(120, 0.006);
    } else if (id === 'somnic_wave') {
      const img = this.add.image(B.world.heroX + 40, GROUND_Y - 80, 'fx_wave').setDepth(8).setScale(0.5);
      this.tweens.add({ targets: img, x: VIEW_W + 120, duration: 520, ease: 'Quad.easeIn', onComplete: () => img.destroy() });
      this.tweens.add({ targets: img, alpha: 0.2, delay: 300, duration: 220 });
    }
  }

  private levelUp(lvl: number) {
    this.fx('fx_levelup', B.world.heroX, GROUND_Y - 90, 0.75, 900);
    this.floatText(B.world.heroX, GROUND_Y - HERO_H - 30, `LEVEL ${lvl}!`, '#ffe27a', 30, 1300);
  }

  private lootPop(rarity: string) {
    const colors: Record<string, number> = { common: 0xb8b8c8, rare: 0x5fd37a, epic: 0x5aa8ff, lucid: 0xb57bff, nightmare: 0xff4d6d };
    const x = this.c.enemies[0]?.x ?? B.world.heroX + 140;
    const gem = this.add.star(x, GROUND_Y - 60, 5, 7, 15, colors[rarity] ?? 0xffffff).setStrokeStyle(3, 0x312a5c).setDepth(9);
    this.tweens.add({ targets: gem, y: GROUND_Y - 150, duration: 350, ease: 'Quad.easeOut' });
    this.tweens.add({ targets: gem, x: VIEW_W - 40, y: 20, scale: 0.5, delay: 450, duration: 500, ease: 'Quad.easeIn', onComplete: () => gem.destroy() });
  }

  // ---------- helpers ----------

  private fx(key: string, x: number, y: number, scale: number, life = 260) {
    const img = this.add.image(x, y, key).setDepth(9).setScale(scale * 0.7).setAlpha(0.95);
    this.tweens.add({ targets: img, scale, alpha: 0, duration: life, ease: 'Quad.easeOut', onComplete: () => img.destroy() });
  }

  private floatText(x: number, y: number, text: string, color: string, size: number, life = 800) {
    const t = this.add
      .text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color, stroke: '#312a5c', strokeThickness: 5 })
      .setOrigin(0.5)
      .setDepth(15);
    this.tweens.add({ targets: t, y: y - 50, alpha: 0, duration: life, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }

  private banner(text: string, color: string) {
    const t = this.add
      .text(VIEW_W / 2, VIEW_H * 0.42, text, { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color, stroke: '#312a5c', strokeThickness: 7, align: 'center', wordWrap: { width: VIEW_W - 60 } })
      .setOrigin(0.5)
      .setDepth(30)
      .setScale(0.6)
      .setAlpha(0);
    this.tweens.add({ targets: t, scale: 1, alpha: 1, duration: 220, ease: 'Back.easeOut' });
    this.tweens.add({ targets: t, alpha: 0, delay: 1400, duration: 400, onComplete: () => t.destroy() });
  }

  private drawBar(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, frac: number, color: number) {
    g.fillStyle(0x312a5c, 0.85).fillRoundedRect(x - 2, y - 2, w + 4, h + 4, (h + 4) / 2);
    g.fillStyle(0xffffff, 0.25).fillRoundedRect(x, y, w, h, h / 2);
    if (frac > 0) g.fillStyle(color).fillRoundedRect(x, y, Math.max(h, w * frac), h, h / 2);
  }

  // ---------- frame loop ----------

  update(_t: number, deltaMs: number) {
    const dt = Math.min(deltaMs / 1000, 0.1);
    this.c.update(dt);

    if (this.shownZone !== this.m.s.zoneIndex) this.buildBackground();

    // parallax: the ground moves exactly as fast as the world scrolls, so feet don't slide
    const walking = this.c.phase !== 'dead' && this.c.advancing;
    this.scrollSmooth += ((walking ? this.c.scrollSpeed : 0) - this.scrollSmooth) * Math.min(1, dt * 14);
    const speed = this.scrollSmooth + 6; // + a slow dreamy drift
    const factors = [0.05, 0.25, 0.5, 1];
    this.layers.forEach((l, i) => (l.tilePositionX += ((i === 3 ? this.scrollSmooth : speed) * factors[i] * dt) / l.tileScaleX));

    // hero walk cycle: contact, passing, contact, passing; one bob per step
    if (walking && !this.heroBusy) {
      this.walkTimer += dt;
      const STEP = 0.13;
      const n = Math.floor(this.walkTimer / STEP);
      const cycle = [HERO_FRAMES.walk1, HERO_FRAMES.idle, HERO_FRAMES.walk2, HERO_FRAMES.idle];
      this.hero.setFrame(cycle[n % 4]);
      const f = (this.walkTimer % STEP) / STEP;
      this.hero.y = GROUND_Y - Math.sin(f * Math.PI) * 5;
    } else if (this.c.phase !== 'dead') {
      this.hero.y = GROUND_Y;
      const fr = Number(this.hero.frame.name);
      if (!this.heroBusy && (fr === HERO_FRAMES.walk1 || fr === HERO_FRAMES.walk2)) this.hero.setFrame(HERO_FRAMES.idle);
    }
    // idle breathing
    const breathe = this.c.phase === 'fight' && !this.heroBusy ? Math.sin(this.time.now / 300) * 0.012 : 0;
    this.hero.setScale(this.heroScale * (1 - breathe * 0.5), this.heroScale * (1 + breathe));

    // hero hp bar
    const st = this.m.stats;
    this.heroHpBar.clear();
    this.drawBar(this.heroHpBar, B.world.heroX - 45, GROUND_Y + 12, 90, 9, Math.max(0, this.c.heroHp / st.maxHp), 0xff6f91);

    // enemies follow their logical position, hop while walking on their own
    for (const v of this.views.values()) {
      const e = v.e;
      v.root.x = e.x;
      const moving = e.moving;
      if (!v.busy) this.setMonFrame(v, moving ? MON_FRAMES.move : MON_FRAMES.idle);
      const hop = moving ? Math.abs(Math.sin(this.time.now / 140 + e.uid)) : 0;
      v.sprite.y = -hop * 8;
      const squash = moving ? 1 - hop * 0.06 : 1 + Math.sin(this.time.now / 260 + e.uid) * 0.02;
      v.sprite.setScale(v.baseScale * (2 - squash), v.baseScale * squash);
      v.hpBar.clear();
      if (!e.boss) this.drawBar(v.hpBar, -32, 8, 64, 7, Math.max(0, e.hp / e.maxHp), 0xff6f91);
    }

    // boss ui
    const boss = this.c.bossFight ? this.c.enemies.find((e) => e.boss) : undefined;
    this.bossUi.setVisible(!!boss);
    if (boss) {
      this.bossName.setText(boss.def.name);
      this.bossBar.clear();
      this.drawBar(this.bossBar, 110, 50, VIEW_W - 220, 16, Math.max(0, boss.hp / boss.maxHp), 0xb57bff);
      this.bossTime.setText(`${Math.ceil(this.c.bossTimeLeft)}s`);
      this.bossTime.setColor(this.c.bossTimeLeft < 8 ? '#ff6f91' : '#ffe27a');
    }
  }
}
