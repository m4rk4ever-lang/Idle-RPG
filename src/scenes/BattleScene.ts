import Phaser from 'phaser';
import { B } from '../data/balance';
import { ZONES, MonsterDef } from '../data/zones';
import { ART_PENDING, BG_LAYERS, HERO_FRAMES, IMAGES, MON_FRAMES, STRIPS, bgKey, bgUrl } from '../art/manifest';
import { Combat, Enemy } from '../game/combat';
import { GameModel } from '../game/model';
import { fmt } from '../game/time';
import { play } from '../game/sfx';
import { settings } from '../game/settings';
import { COMPANIONS, companionDef } from '../data/companions';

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
  arrived?: boolean; // bosses: stomped down at their spot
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
  private comps = new Map<string, Phaser.GameObjects.Image>();
  private shownParty = '';
  private compBusy = new Set<string>();
  private aegis!: Phaser.GameObjects.Ellipse;
  // boss show
  private dim!: Phaser.GameObjects.Rectangle;
  private warn!: Phaser.GameObjects.Graphics;
  private braceHint!: Phaser.GameObjects.Text;
  private enrageTag!: Phaser.GameObjects.Text;
  private ghostFrac = 1; // trailing white part of the boss bar
  private hitStop = 0; // seconds of near-freeze after a big hit
  private slowMo = 0; // seconds of slow motion after a boss falls

  constructor() {
    super('battle');
  }

  init(data: { model: GameModel; combat: Combat }) {
    this.m = data.model;
    this.c = data.combat;
  }

  preload() {
    const load = (key: string, url: string) => !ART_PENDING.has(key) && this.load.image(key, url);
    for (const s of STRIPS) load(s.key, s.url);
    for (const [k, url] of Object.entries(IMAGES)) load(k, url);
    for (const z of ZONES) for (const l of BG_LAYERS) load(bgKey(z.id, l), bgUrl(z.id, l));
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
    c.on('companion', (d: { id: string; skill: number; effect: string }) => this.companionAct(d));
    c.on('heal', (d: { amount: number; source: string }) => {
      if (d.amount >= this.m.stats.maxHp * 0.02) this.floatText(B.world.heroX - 30, GROUND_Y - HERO_H - 4, `+${fmt(d.amount)}`, '#8ff0b4', 22);
    });
    c.on('blocked', (by: string) => {
      this.floatText(B.world.heroX + 30, GROUND_Y - HERO_H + 10, by && by !== 'aegis' ? `${companionDef(by)?.name ?? ''} blocks!` : 'Absorbed', '#bfe6ff', 20);
      this.comps.get(by)?.clearTint();
    });
    c.on('shield', () => this.fx('fx_wave', B.world.heroX, GROUND_Y - HERO_H / 2, 0.5, 400));
    this.m.on('companionJoined', (id: string) => {
      const def = companionDef(id)!;
      play('gift');
      this.time.delayedCall(3600, () => this.banner(`${def.name} joins your party!`, '#ffe9a3'));
    });
    c.on('respawn', () => this.heroRespawn());
    c.on('clear', () => this.clearEnemies());
    c.on('bossStart', (def: MonsterDef) => this.bossIntro(def));
    c.on('bossCharge', (e: Enemy) => this.bossCharge(e));
    c.on('braced', () => this.braced());
    c.on('bossSlam', (d: { enemy: Enemy; braced: boolean }) => this.bossSlam(d.enemy, d.braced));
    c.on('bossEnrage', (e: Enemy) => this.bossEnrage(e));
    c.on('bossWin', () => this.bossVictory());
    this.input.on('pointerdown', () => this.c.brace());
    c.on('bossFail', () => this.banner('The boss was too strong…', '#c9c2e6'));
    // after the "boss defeated" banner: the new dream is open, the player decides when to go
    this.m.on('zoneUnlocked', (u: { name: string; stage: number }) =>
      this.time.delayedCall(1700, () =>
        this.banner(u.stage ? `Stage ${u.stage} open!` : `${u.name} unlocked!\nTap Travel when you're ready`, '#ffe27a'),
      ),
    );
    this.m.on('stageChanged', (d: { stage: number; why: string }) => {
      if (d.why === 'wall') this.time.delayedCall(900, () => this.banner(`Too strong!\nBack to stage ${d.stage}`, '#c9c2e6'));
      else this.stageBanner(`Stage ${d.stage}`);
    });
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
          g.lineStyle(4, 0x312a5c, 0.55);
          if (d.shape === 'tall') g.fillStyle(d.color).fillRoundedRect(3, 3, d.w - 6, d.h - 6, d.w / 3).strokeRoundedRect(3, 3, d.w - 6, d.h - 6, d.w / 3);
          else g.fillStyle(d.color).fillEllipse(d.w / 2, d.h / 2, d.w - 6, d.h - 6).strokeEllipse(d.w / 2, d.h / 2, d.w - 6, d.h - 6);
          const eyeY = d.shape === 'tall' ? d.h * 0.25 : d.h * 0.4;
          g.fillStyle(0xffffff).fillCircle(d.w * 0.28, eyeY, 7).fillCircle(d.w * 0.48, eyeY, 7);
          g.fillStyle(0x22143b).fillCircle(d.w * 0.26, eyeY, 4).fillCircle(d.w * 0.46, eyeY, 4);
        });
      }
      const p = z.palette;
      mk(bgKey(z.id, 'sky'), 128, 128, () => {
        // gradient as bands: generateTexture draws through the canvas renderer, which has no gradients
        const a = Phaser.Display.Color.IntegerToColor(p.skyTop);
        const b = Phaser.Display.Color.IntegerToColor(p.skyBottom);
        for (let i = 0; i < 32; i++) {
          const c = Phaser.Display.Color.Interpolate.ColorWithColor(a, b, 31, i);
          g.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b)).fillRect(0, i * 4, 128, 4);
        }
        if ((a.red + a.green + a.blue) / 3 < 90) {
          // a night sky gets a few stars
          for (const [x, y, r] of [[14, 12, 1.5], [52, 30, 1], [90, 8, 2], [110, 44, 1], [34, 58, 1], [76, 70, 1.5]]) g.fillStyle(0xfff6d8, 0.9).fillCircle(x, y, r);
        }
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
    // companions face right, towards the enemies
    mk('comp_pip', 64, 64, () => {
      g.fillStyle(0xfff3c4, 0.35).fillCircle(32, 32, 31);
      g.fillStyle(0xffe27a).fillCircle(32, 32, 21);
      g.fillStyle(0x312a5c).fillCircle(37, 29, 3).fillCircle(46, 29, 3);
    });
    mk('comp_crinkle', 100, 100, () => {
      // a paper boat with a little captain's hat
      g.lineStyle(3, 0x312a5c, 0.55);
      g.fillStyle(0xf4efe0).fillTriangle(6, 62, 94, 62, 72, 92).fillTriangle(6, 62, 28, 92, 72, 92);
      g.strokeTriangle(6, 62, 94, 62, 50, 92);
      g.fillStyle(0xfffaf0).fillTriangle(50, 8, 50, 60, 88, 60).strokeTriangle(50, 8, 50, 60, 88, 60);
      g.fillStyle(0x312a5c).fillCircle(66, 44, 3).fillCircle(76, 44, 3);
      g.fillStyle(0x3d5a99).fillTriangle(40, 12, 62, 12, 51, 0);
    });
    mk('comp_moira', 140, 80, () => {
      // a round whale with a moon-glow belly, facing right
      g.lineStyle(3, 0x312a5c, 0.55);
      g.fillStyle(0x7f8fe0).fillTriangle(4, 22, 4, 62, 34, 42);
      g.fillStyle(0x7f8fe0).fillEllipse(80, 42, 110, 66).strokeEllipse(80, 42, 110, 66);
      g.fillStyle(0xfff3c4).fillEllipse(88, 56, 60, 22);
      g.fillStyle(0x312a5c).fillCircle(112, 32, 4);
    });
    mk('comp_brom', 110, 120, () => {
      g.lineStyle(4, 0x312a5c, 0.55);
      g.fillStyle(0xb58463).fillCircle(30, 22, 15).fillCircle(78, 22, 15);
      g.fillStyle(0xb58463).fillEllipse(55, 82, 96, 72).strokeEllipse(55, 82, 96, 72);
      g.fillStyle(0xb58463).fillCircle(56, 45, 34).strokeCircle(56, 45, 34);
      g.fillStyle(0xe9c9a8).fillEllipse(70, 54, 30, 22);
      g.fillStyle(0x312a5c).fillCircle(62, 38, 4).fillCircle(80, 38, 4).fillCircle(78, 50, 4);
      g.lineStyle(2, 0x6b4a3a).lineBetween(40, 70, 52, 78).lineBetween(46, 66, 46, 82);
    });
    for (const d of COMPANIONS) {
      // any other companion: a simple coloured shape until its art arrives
      mk(`comp_${d.id}`, 80, 80, () => {
        g.fillStyle(d.color).fillCircle(40, 40, 36);
        g.fillStyle(0x312a5c).fillCircle(50, 34, 4).fillCircle(64, 34, 4);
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
    this.aegis = this.add.ellipse(B.world.heroX, GROUND_Y - HERO_H / 2, 170, 200, 0xbfe6ff, 0.18).setStrokeStyle(3, 0xbfe6ff, 0.8).setDepth(6).setVisible(false);
  }

  // ---------- companions ----------

  /** Where each party member walks: ground members queue behind the hero, flyers float above. */
  private compPos(id: string): { x: number; y: number; h: number; flies: boolean } {
    const d = companionDef(id)!;
    const same = this.m.s.party.filter((p) => companionDef(p)?.flies === d.flies);
    const i = Math.max(0, same.indexOf(id));
    const hx = B.world.heroX;
    return d.flies
      ? { x: hx - 110 + i * 70, y: GROUND_Y - 165 - i * 70, h: d.size, flies: true }
      : { x: hx - 95 - i * 75, y: GROUND_Y, h: d.size, flies: false };
  }

  /** Keep the companion sprites in step with the party. */
  private syncCompanions() {
    const party = this.m.s.party.join(',');
    if (party === this.shownParty) return;
    this.shownParty = party;
    for (const [id, img] of this.comps) {
      if (!this.m.inParty(id)) {
        img.destroy();
        this.comps.delete(id);
      }
    }
    for (const id of this.m.s.party) {
      const pos = this.compPos(id);
      let img = this.comps.get(id);
      if (!img) {
        img = this.add.image(pos.x, pos.y, `comp_${id}`).setOrigin(0.5, pos.flies ? 0.5 : 1).setDepth(pos.flies ? 7 : 4);
        img.setScale(pos.h / img.height);
        img.setData('scale', img.scaleX);
        img.setAlpha(0);
        this.tweens.add({ targets: img, alpha: 1, duration: 300 });
        this.comps.set(id, img);
      }
      img.x = pos.x;
    }
  }

  private companionAct(d: { id: string; skill: number; effect: string }) {
    const img = this.comps.get(d.id);
    if (!img) return;
    const pos = this.compPos(d.id);
    const def = companionDef(d.id)!;
    const name = def.skills[d.skill].name;
    switch (d.effect) {
      case 'heal':
        this.fx('fx_levelup', B.world.heroX, GROUND_Y - 80, 0.4, 500);
        this.tweens.add({ targets: img, scale: img.getData('scale') * 1.25, duration: 160, yoyo: true });
        break;
      case 'slow':
        for (const e of this.c.enemies) this.floatText(e.x, GROUND_Y - e.def.h - 20, '♪ zz', '#cfc8ff', 22, 900);
        this.floatText(pos.x, pos.y - pos.h, name, '#ffe9a3', 18, 900);
        break;
      case 'strike':
        if (this.compBusy.has(d.id)) return;
        this.compBusy.add(d.id);
        this.tweens.add({ targets: img, x: pos.x + (pos.flies ? 25 : 46), duration: 140, yoyo: true, ease: 'Quad.easeOut', onComplete: () => this.compBusy.delete(d.id) });
        break;
      case 'strikeAll': {
        this.floatText(pos.x, pos.y - pos.h, name, '#bfe6ff', 18, 900);
        const w = this.add.image(pos.x + 40, GROUND_Y - 80, 'fx_wave').setDepth(8).setScale(0.4).setTint(def.color);
        this.tweens.add({ targets: w, x: VIEW_W + 120, duration: 520, ease: 'Quad.easeIn', onComplete: () => w.destroy() });
        break;
      }
      case 'guard':
        this.floatText(pos.x, GROUND_Y - pos.h - 20, name, '#ffe27a', 18, 900);
        img.setTint(0xfff0b0);
        break;
    }
  }

  private buildBossUi() {
    this.bossName = this.add.text(VIEW_W / 2, 16, '', { fontFamily: FONT, fontSize: '22px', color: '#ffffff', stroke: '#312a5c', strokeThickness: 5 }).setOrigin(0.5, 0);
    this.bossBar = this.add.graphics();
    this.bossTime = this.add.text(VIEW_W / 2, 74, '', { fontFamily: FONT, fontSize: '18px', color: '#ffe27a', stroke: '#312a5c', strokeThickness: 4 }).setOrigin(0.5, 0);
    this.enrageTag = this.add
      .text(VIEW_W - 108, 40, 'ENRAGED', { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#ff4d6d', stroke: '#312a5c', strokeThickness: 4 })
      .setOrigin(0, 0.5)
      .setVisible(false);
    this.tweens.add({ targets: this.enrageTag, alpha: 0.4, duration: 300, yoyo: true, repeat: -1 });
    this.bossUi = this.add.container(0, 0, [this.bossBar, this.bossName, this.bossTime, this.enrageTag]).setDepth(20).setVisible(false);
    this.dim = this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x1a1033, 0).setOrigin(0).setDepth(3);
    this.warn = this.add.graphics().setDepth(4);
    this.braceHint = this.add
      .text(B.world.heroX, GROUND_Y - HERO_H - 46, 'TAP to brace!', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#ffe27a', stroke: '#312a5c', strokeThickness: 6 })
      .setOrigin(0.5)
      .setDepth(25)
      .setVisible(false);
    this.tweens.add({ targets: this.braceHint, scale: 1.12, duration: 220, yoyo: true, repeat: -1 });
  }

  // ---------- enemies ----------

  private addEnemy(e: Enemy) {
    const key = `mon_${e.def.id}`;
    const tex = this.textures.get(key);
    const hasFrames = tex.frameTotal > 2; // __BASE + frames
    const sprite = this.add.image(0, 0, key, hasFrames ? MON_FRAMES.idle : undefined).setOrigin(0.5, 1);
    const targetH = e.def.h * (e.elite ? B.stage.elite.scale : 1);
    const baseScale = targetH / sprite.height;
    sprite.setScale(baseScale);
    const hpBar = this.add.graphics();
    const shadow = this.add.ellipse(0, -2, sprite.displayWidth * 0.55, 14, 0x312a5c, 0.22);
    const parts: Phaser.GameObjects.GameObject[] = [shadow];
    if (e.elite) {
      // elites: a golden glow behind them and a little crown label
      const glow = this.add.ellipse(0, -targetH / 2, sprite.displayWidth * 1.15, targetH * 1.1, 0xffd454, 0.28);
      this.tweens.add({ targets: glow, alpha: 0.12, duration: 600, yoyo: true, repeat: -1 });
      const tag = this.add
        .text(0, -targetH - 30, '★ ELITE', { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#ffe27a', stroke: '#312a5c', strokeThickness: 4 })
        .setOrigin(0.5, 1);
      parts.push(glow, sprite, hpBar, tag);
    } else parts.push(sprite, hpBar);
    const root = this.add.container(e.x, GROUND_Y, parts).setDepth(4);
    this.views.set(e.uid, { e, root, sprite, hpBar, hasFrames, baseScale, busy: false });
    root.setAlpha(0);
    this.tweens.add({ targets: root, alpha: 1, duration: 250 });
  }

  private setMonFrame(v: EnemyView, frame: number) {
    if (v.hasFrames) v.sprite.setFrame(frame);
  }

  /** Attack: lean back in the attack pose, lunge at the hero, hold it a moment, step back. */
  private enemyAttack(e: Enemy) {
    const v = this.views.get(e.uid);
    if (!v) return;
    this.tweens.killTweensOf(v.sprite);
    v.sprite.x = 0;
    v.busy = true;
    this.setMonFrame(v, MON_FRAMES.attack);
    const reach = e.boss ? 46 : 30;
    this.tweens.chain({
      targets: v.sprite,
      tweens: [
        { x: 8, duration: 110, ease: 'Sine.easeOut' }, // wind-up
        { x: -reach, duration: 90, ease: 'Quad.easeIn' }, // the blow lands here (Combat.enemyHitDelay)
        { x: -reach, duration: 140 }, // hold the pose so it reads
        { x: 0, duration: 160, ease: 'Sine.easeInOut' },
      ],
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
    this.fx(d.crit ? 'fx_crit' : 'fx_hit', x - 10, GROUND_Y - h * 0.5, (d.crit ? 0.42 : 0.28) * (d.enemy.boss ? 1.5 : 1));
    if (d.enemy.boss && d.crit && !settings.reduceMotion) {
      this.hitStop = 0.07;
      this.cameras.main.shake(90, 0.004);
    }
    if (v) {
      // bosses get hit all the time: only crits flash them white, and briefly
      if (!d.enemy.boss || d.crit) {
        v.sprite.setTintFill(0xffffff);
        this.time.delayedCall(d.enemy.boss ? 45 : 70, () => this.restoreTint(v));
      }
      if (!v.busy) {
        // flinch: the hit pose, pushed back a little, held long enough to see
        v.busy = true;
        this.setMonFrame(v, MON_FRAMES.hit);
        this.tweens.chain({
          targets: v.sprite,
          tweens: [
            { x: 14, duration: 70, ease: 'Quad.easeOut' },
            { x: 14, duration: 110 },
            { x: 0, duration: 120, ease: 'Sine.easeInOut' },
          ],
          onComplete: () => {
            v.busy = false;
            this.setMonFrame(v, MON_FRAMES.idle);
          },
        });
      }
    }
  }

  private killEnemy(e: Enemy) {
    const v = this.views.get(e.uid);
    if (!v) return;
    this.views.delete(e.uid);
    this.setMonFrame(v, MON_FRAMES.hit);
    v.hpBar.clear();
    if (e.boss) return this.bossDeath(v);
    this.fx('fx_poof', v.root.x, GROUND_Y - v.sprite.displayHeight * 0.45, 0.5, 500);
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

  // ---------- boss show ----------

  private shake(ms: number, power: number) {
    if (!settings.reduceMotion) this.cameras.main.shake(ms, power);
  }

  /** The screen darkens, a name card slides in. The boss walks in and stomps down at its spot. */
  private bossIntro(def: MonsterDef) {
    play('boss');
    this.tweens.killTweensOf(this.dim);
    this.tweens.chain({ targets: this.dim, tweens: [{ fillAlpha: 0.45, duration: 300 }, { fillAlpha: 0.45, duration: 1300 }, { fillAlpha: 0, duration: 600 }] });
    const small = this.add.text(-300, VIEW_H * 0.36, 'BOSS', { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: '#ff8fb8', stroke: '#312a5c', strokeThickness: 5 }).setOrigin(0.5);
    const big = this.add
      .text(VIEW_W + 300, VIEW_H * 0.36 + 34, def.name, { fontFamily: FONT, fontSize: '36px', fontStyle: 'bold', color: '#ffffff', stroke: '#312a5c', strokeThickness: 8, align: 'center', wordWrap: { width: VIEW_W - 60 } })
      .setOrigin(0.5);
    const card = [small, big];
    card.forEach((t) => t.setDepth(31));
    this.tweens.add({ targets: card, x: VIEW_W / 2, duration: 380, ease: 'Back.easeOut' });
    this.tweens.add({ targets: card, alpha: 0, delay: 1700, duration: 400, onComplete: () => card.forEach((t) => t.destroy()) });
  }

  /** A see-through colour wash over the fight that fades out. */
  private screenFlash(color: number, alpha: number, ms: number) {
    if (settings.reduceMotion) return;
    const r = this.add.rectangle(0, 0, VIEW_W, VIEW_H, color, alpha).setOrigin(0).setDepth(29);
    this.tweens.add({ targets: r, alpha: 0, duration: ms, ease: 'Quad.easeOut', onComplete: () => r.destroy() });
  }

  /** Back to the boss's state colour after a white hit flash. */
  private restoreTint(v: EnemyView) {
    v.sprite.clearTint();
    if (!v.e.boss) return;
    if (this.c.charging > 0) v.sprite.setTint(0xff8f8f);
    else if (this.c.enraged) v.sprite.setTint(0xffb3b3);
  }

  private bossStomp(v: EnemyView) {
    v.arrived = true;
    play('stomp');
    this.tweens.chain({
      targets: v.root,
      tweens: [
        { y: GROUND_Y - 36, duration: 170, ease: 'Quad.easeOut' },
        { y: GROUND_Y, duration: 130, ease: 'Quad.easeIn' },
      ],
      onComplete: () => {
        this.shake(220, 0.012);
        this.fx('fx_poof', v.root.x - 50, GROUND_Y - 20, 0.5, 450);
        this.fx('fx_poof', v.root.x + 50, GROUND_Y - 20, 0.5, 450);
      },
    });
  }

  /** Wind-up: the boss glows red and rears back; a warning grows under the hero. */
  private bossCharge(e: Enemy) {
    play('charge');
    const v = this.views.get(e.uid);
    if (v) {
      this.tweens.killTweensOf(v.sprite);
      v.busy = true;
      v.sprite.x = 0;
      this.setMonFrame(v, MON_FRAMES.attack);
      v.sprite.setTint(0xff8f8f);
      this.tweens.add({ targets: v.sprite, x: 26, duration: B.boss.slamWindup * 1000, ease: 'Sine.easeIn' });
    }
    this.braceHint.setVisible(true).setText('TAP to brace!').setColor('#ffe27a');
  }

  private drawWarning(boss: Enemy) {
    this.warn.clear();
    if (this.c.charging <= 0) return;
    const p = 1 - this.c.charging / B.boss.slamWindup; // 0 → 1 while charging
    const x = B.world.heroX;
    const color = this.c.braced ? 0x8fd0ff : 0xff4d6d;
    this.warn.fillStyle(color, 0.18 + p * 0.25).fillEllipse(x, GROUND_Y - 4, 80 + 120 * p, 18 + 16 * p);
    this.warn.lineStyle(4, color, 0.9).strokeEllipse(x, GROUND_Y - 4, 200, 34);
    const v = this.views.get(boss.uid);
    if (v && !this.c.braced) v.sprite.setAlpha(0.75 + Math.sin(this.time.now / 60) * 0.25);
  }

  private braced() {
    play('brace');
    this.braceHint.setText('Braced!').setColor('#bfe6ff');
    this.aegis.setVisible(true).setAlpha(0.9);
    this.hero.setTint(0xcfe8ff);
  }

  private bossSlam(e: Enemy, braced: boolean) {
    play('slam');
    this.braceHint.setVisible(false);
    this.hero.clearTint();
    const v = this.views.get(e.uid);
    if (v) {
      v.sprite.setAlpha(1);
      v.sprite.clearTint();
      if (this.c.enraged) v.sprite.setTint(0xffb3b3);
      this.tweens.chain({
        targets: v.sprite,
        tweens: [
          { x: -70, duration: 90, ease: 'Quad.easeIn' },
          { x: -70, duration: 220 },
          { x: 0, duration: 220, ease: 'Sine.easeInOut' },
        ],
        onComplete: () => {
          v.busy = false;
          this.setMonFrame(v, MON_FRAMES.idle);
        },
      });
    }
    this.time.delayedCall(B.world.enemyHitDelay * 1000, () => {
      this.fx('fx_hit', B.world.heroX + 10, GROUND_Y - HERO_H * 0.5, braced ? 0.5 : 0.85, 380);
      if (braced) {
        this.shake(120, 0.005);
        this.floatText(B.world.heroX, GROUND_Y - HERO_H - 20, 'Blocked!', '#bfe6ff', 26);
      } else {
        this.shake(320, 0.018);
        this.screenFlash(0xff4d6d, 0.28, 260);
        this.floatText(B.world.heroX, GROUND_Y - HERO_H - 20, 'SLAM!', '#ff6f91', 34);
      }
    });
  }

  private bossEnrage(e: Enemy) {
    play('boss');
    const v = this.views.get(e.uid);
    if (v) {
      v.sprite.setTint(0xffb3b3);
      this.tweens.add({ targets: v.root, scaleX: 1.08, scaleY: 1.08, duration: 160, yoyo: true, repeat: 1 });
    }
    this.shake(260, 0.01);
    this.banner(`${e.def.name.split(',')[0]} is ENRAGED!`, '#ff6f91');
  }

  /** Slow motion, flashes, the boss bursts into stars. */
  private bossDeath(v: EnemyView) {
    this.slowMo = 0.9;
    this.warn.clear();
    this.braceHint.setVisible(false);
    this.hero.clearTint();
    const x = v.root.x;
    const y = GROUND_Y - v.sprite.displayHeight * 0.5;
    v.sprite.setTintFill(0xffffff);
    this.tweens.add({ targets: v.root, x: x + 6, duration: 40, yoyo: true, repeat: 7 });
    this.time.delayedCall(320, () => {
      this.shake(400, 0.014);
      this.screenFlash(0xfff6dc, 0.55, 420);
      [-60, 0, 60].forEach((dx, i) => this.time.delayedCall(i * 70, () => this.fx('fx_poof', x + dx, y + (i % 2) * 40, 0.9, 700)));
      const colors = [0xffe27a, 0xffffff, 0xb57bff, 0x8fd0ff, 0xff8fb8];
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const star = this.add.star(x, y, 5, 5, 11, colors[i % colors.length]).setDepth(9);
        const d = Phaser.Math.Between(110, 210);
        this.tweens.add({ targets: star, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.7, angle: 200, alpha: 0, scale: 0.4, duration: 900, ease: 'Cubic.easeOut', onComplete: () => star.destroy() });
      }
      this.tweens.add({ targets: v.root, alpha: 0, scaleX: 1.3, scaleY: 0.2, duration: 300, onComplete: () => v.root.destroy() });
    });
  }

  private bossVictory() {
    this.time.delayedCall(450, () => {
      play('victory');
      this.banner('VICTORY!', '#ffe27a');
      this.hero.setFrame(HERO_FRAMES.swing);
      this.tweens.add({ targets: this.hero, y: GROUND_Y - 40, duration: 220, yoyo: true, ease: 'Quad.easeOut' });
    });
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

  /** Small, quick notice in the top corner that does not cover the fight. */
  private stageBanner(text: string) {
    const t = this.add
      .text(VIEW_W - 20, 20, text, { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: '#ffffff', stroke: '#312a5c', strokeThickness: 6 })
      .setOrigin(1, 0)
      .setDepth(30)
      .setAlpha(0);
    this.tweens.add({ targets: t, alpha: 1, y: 30, duration: 200 });
    this.tweens.add({ targets: t, alpha: 0, delay: 1300, duration: 400, onComplete: () => t.destroy() });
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
    let dt = Math.min(deltaMs / 1000, 0.1);
    if (this.hitStop > 0) {
      this.hitStop -= dt;
      dt *= 0.08;
    } else if (this.slowMo > 0) {
      this.slowMo -= dt;
      dt *= 0.3;
    }
    this.tweens.timeScale = this.slowMo > 0 ? 0.35 : 1;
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

    // companions follow the hero: walkers bob while walking, flyers float
    this.syncCompanions();
    for (const [id, img] of this.comps) {
      const pos = this.compPos(id);
      if (pos.flies) img.y = pos.y + Math.sin(this.time.now / 420 + pos.x) * 8;
      else img.y = pos.y - (walking ? Math.abs(Math.sin(((this.walkTimer + pos.x / 300) * Math.PI) / 0.26)) * 5 : 0);
    }
    const bracing = this.c.braced && this.c.charging > 0;
    this.aegis.setVisible((this.c.shield > 0 || bracing) && this.c.phase !== 'dead');
    if (this.c.shield > 0) this.aegis.setAlpha(0.6 + Math.sin(this.time.now / 200) * 0.2);

    // hero hp bar
    const st = this.m.stats;
    this.heroHpBar.clear();
    this.drawBar(this.heroHpBar, B.world.heroX - 45, GROUND_Y + 12, 90, 9, Math.max(0, this.c.heroHp / st.maxHp), 0xff6f91);

    // enemies follow their logical position; walking = a two-pose step cycle with a bob per step
    const STEP = 0.17;
    for (const v of this.views.values()) {
      const e = v.e;
      v.root.x = e.x;
      const moving = e.moving;
      const t = this.time.now / 1000 / STEP + e.uid * 0.37; // each monster on its own beat
      if (!v.busy) this.setMonFrame(v, moving ? (Math.floor(t) % 2 === 0 ? MON_FRAMES.move : MON_FRAMES.idle) : MON_FRAMES.idle);
      const hop = moving ? Math.sin((t % 1) * Math.PI) : 0;
      v.sprite.y = -hop * (v.hasFrames ? 6 : 9); // single images hop a bit more to compensate
      const squash = moving ? 1 - hop * 0.06 : 1 + Math.sin(this.time.now / 260 + e.uid) * 0.02;
      v.sprite.setScale(v.baseScale * (2 - squash), v.baseScale * squash);
      v.hpBar.clear();
      if (!e.boss) this.drawBar(v.hpBar, -32, 8, 64, 7, Math.max(0, e.hp / e.maxHp), 0xff6f91);
      else if (!v.arrived && !moving && this.c.phase === 'fight') this.bossStomp(v);
    }

    // boss ui
    const boss = this.c.bossFight ? this.c.enemies.find((e) => e.boss) : undefined;
    this.bossUi.setVisible(!!boss);
    if (!boss) {
      this.warn.clear();
      this.braceHint.setVisible(false);
      this.ghostFrac = 1;
    }
    if (boss) {
      this.bossName.setText(boss.def.name);
      this.bossBar.clear();
      const frac = Math.max(0, boss.hp / boss.maxHp);
      this.ghostFrac = Math.max(frac, this.ghostFrac - dt * 0.35); // the white chunk drains after the hit
      const bx = 110, bw = VIEW_W - 220;
      this.drawBar(this.bossBar, bx, 50, bw, 16, this.ghostFrac, 0xffffff);
      if (frac > 0) this.bossBar.fillStyle(this.c.enraged ? 0xff4d6d : 0xb57bff).fillRoundedRect(bx, 50, Math.max(16, bw * frac), 16, 8);
      // enrage mark at 30 %
      this.bossBar.fillStyle(0x312a5c, 0.9).fillRect(bx + bw * B.boss.enrageAt - 1, 47, 3, 22);
      this.enrageTag.setVisible(this.c.enraged);
      this.drawWarning(boss);
      this.bossTime.setText(`${Math.ceil(this.c.bossTimeLeft)}s`);
      this.bossTime.setColor(this.c.bossTimeLeft < 8 ? '#ff6f91' : '#ffe27a');
    }
  }
}
