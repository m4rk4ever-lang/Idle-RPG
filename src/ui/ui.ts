import { B, FUSION_COUNT, RARITIES, RARITY_ORDER, SLOTS, SlotId, slotDef } from '../data/balance';
import { DREAMKNIGHT_PASSIVES, DREAMKNIGHT_SKILLS } from '../data/skills';
import { LAST_ZONE, STAGES, ZONES, blockBossStage, monsterLevel } from '../data/zones';
import { ART_PENDING, UI_ICONS, bgKey } from '../art/manifest';
import { Combat } from '../game/combat';
import { Item, collectKey, itemName, itemPower, itemStats, nextRarity, qty, upgradeCost } from '../game/items';
import { GameModel } from '../game/model';
import { OfflineResult } from '../game/offline';
import { fmt, formatDuration } from '../game/time';
import { MOON_DAYS, claimMoon, isBlueMoonNext, moonReady, todayIndex } from '../game/moon';
import { play } from '../game/sfx';
import { openSettings } from './start';
import { COMPANIONS, COMPANIONS_PLANNED, CompanionDef, CompanionSkill } from '../data/companions';

const LOCK_IMG = '<img class="lock-img" src="art/ui/menu/lock.webp" alt="locked" draggable="false">';

type Tab = 'hero' | 'gear' | 'party' | 'dreams';
type GearCat = 'weapon' | 'armour' | 'charm' | 'material';
const CATS: { id: GearCat; name: string; slots: SlotId[] }[] = [
  { id: 'weapon', name: 'Weapons', slots: ['weapon'] },
  { id: 'armour', name: 'Armour', slots: ['helm', 'armor', 'boots'] },
  { id: 'charm', name: 'Charms', slots: ['charm'] },
  { id: 'material', name: 'Materials', slots: [] },
];

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const icon = (src: string, cls = 'ico') => `<img class="${cls}" src="${src}" alt="" draggable="false">`;
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

export interface UiHooks {
  debug: boolean;
  simulateAway: (seconds: number, night: boolean) => void;
  resetSave: () => void;
}

export class Ui {
  private tab: Tab = 'hero';
  private selected: string | null = null;
  private cat: GearCat = 'weapon';
  private piece: SlotId = 'helm'; // which armour piece the Armour category shows
  private cell: string | null = null;
  private fuseArmed = 0; // time of the first tap on "Fuse all"; a second tap within 4 s fuses // open collection entry (slot|zone|rarity)
  private dirty = true;
  private lastHtml = '';
  private lastSheet = '';
  private pointerDown = false;

  constructor(private m: GameModel, private c: Combat, private hooks: UiHooks) {
    document.querySelectorAll<HTMLButtonElement>('#tabs button').forEach((b) =>
      b.addEventListener('click', () => {
        this.tab = b.dataset.tab as Tab;
        document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('active', x === b));
        this.dirty = true;
        this.render();
      }),
    );
    const panel = $('#panel');
    panel.addEventListener('pointerdown', () => (this.pointerDown = true));
    window.addEventListener('pointerup', () => setTimeout(() => (this.pointerDown = false), 50));
    panel.addEventListener('click', (ev) => this.onClick(ev));
    $('#sheet').addEventListener('click', (ev) => this.onClick(ev));
    $('#hud-moon').addEventListener('click', () => this.showMoon());
    $('#hud-settings').addEventListener('click', () => openSettings(m, { inGame: true, onResetSave: hooks.resetSave }));
    $('#toast').addEventListener('click', () => this.nextHint());
    $('#hud-action').addEventListener('click', (ev) => {
      const act = (ev.currentTarget as HTMLElement).dataset.act;
      if (act === 'boss') m.challengeBoss();
      else if (act === 'frontier') m.goToFrontier();
      this.hud();
      this.dirty = true;
      this.render(true);
    });
    m.on('changed', () => (this.dirty = true));
    setInterval(() => this.hud(), 150);
    setInterval(() => this.render(), 400);
    this.hud();
    this.render();
  }

  // ---------- HUD ----------

  private hud() {
    const s = this.m.s;
    const need = this.m.xpToNext();
    $('#hud-level').textContent = `Lv ${s.level}`;
    $('#hud-xp').style.width = `${Math.min(100, (s.xp / need) * 100)}%`;
    $('#hud-dust').textContent = fmt(s.dust);
    const zone = this.m.zone;
    const endless = s.stage > STAGES || s.zoneIndex === LAST_ZONE;
    $('#hud-zone').textContent = `${zone.name} · ${endless ? `Stage ${s.stage}` : `${s.stage}/${STAGES}`}`;
    const m = this.m;
    const left = Math.max(0, m.stageKillsNeeded - s.stageKills);
    let status: string;
    let action: 'boss' | 'frontier' | null = null;
    if (this.c.bossFight) status = `⚔️ ${this.c.bossKind === 'grind' ? 'Boss grind' : 'Boss fight'} · ${Math.ceil(this.c.bossTimeLeft)}s`;
    else if (s.pendingBoss) status = 'Boss on its way…';
    else if (m.bossReady) {
      status = 'Boss ready';
      action = 'boss';
    } else if (m.newDreamWaiting && m.onTopStage && m.onBossStage && m.canGrindBoss) {
      status = s.grindBoss ? 'Grinding the boss' : 'New dream open';
      action = 'frontier';
    } else if (m.onTopStage) status = m.onBossStage ? `Boss in ${left} kills` : `Next stage in ${left}`;
    else if (s.wall && s.autoStage) status = `Too strong ahead · farming`;
    else if (m.newDreamWaiting) {
      status = 'New dream open';
      action = 'frontier';
    } else status = s.autoStage ? 'Climbing…' : 'Farming';
    $('#hud-status').textContent = status;
    $('#hud-moon').hidden = !moonReady(this.m) || !$('#modal').hidden;
    this.checkHints();
    const btn = $<HTMLButtonElement>('#hud-action');
    const label = action === 'boss' ? 'Challenge!' : action === 'frontier' ? 'Travel →' : '';
    btn.hidden = !action;
    if (btn.textContent !== label) btn.textContent = label;
    btn.dataset.act = action ?? '';
    const prog = m.onTopStage ? Math.min(1, s.stageKills / m.stageKillsNeeded) : 1;
    $('#hud-boss').style.width = `${prog * 100}%`;
    const sp = this.m.skillPoints;
    const badge = $('#tab-hero-badge');
    badge.textContent = sp > 0 ? String(sp) : '';
    badge.hidden = sp <= 0;
  }

  // ---------- panels ----------

  render(force = false) {
    if (!force && (!this.dirty || this.pointerDown)) return;
    this.dirty = false;
    const panel = $('#panel');
    this.renderSheet();
    const html = this.tab === 'hero' ? this.heroTab() : this.tab === 'gear' ? this.gearTab() : this.tab === 'party' ? this.partyTab() : this.dreamsTab();
    if (!force && html === this.lastHtml) return; // nothing visible changed: skip the DOM rebuild
    this.lastHtml = html;
    const scroll = panel.scrollTop;
    panel.innerHTML = html;
    panel.scrollTop = scroll;
  }

  private heroTab(): string {
    const m = this.m;
    const st = m.stats;
    const look = m.s.look;
    const skills = DREAMKNIGHT_SKILLS.map((d) => {
      const unlocked = m.s.level >= d.unlock;
      const rank = m.rank(d.id);
      const iconSrc = (UI_ICONS as Record<string, string>)[d.id];
      if (!d.implemented || !unlocked) {
        return `<div class="card skill locked">
          <div class="skill-ico">${iconSrc ? icon(iconSrc) : LOCK_IMG}</div>
          <div class="grow"><b>${d.name}</b><small>${d.desc}</small>
          <small class="muted">${!d.implemented ? `Unlocks at level ${d.unlock} · coming in a later build` : `Unlocks at level ${d.unlock}`}</small></div></div>`;
      }
      const sk = m.activeSkills().find((a) => a.def.id === d.id)!;
      return `<div class="card skill">
        <div class="skill-ico">${iconSrc ? icon(iconSrc) : ''}</div>
        <div class="grow"><b>${d.name}</b> <span class="pill">Rank ${rank}</span>
          <small>${d.desc}</small>
          <small class="muted">${d.shield ? `shield of ${pct(sk.mult).replace('.0', '')} max HP` : `${pct(sk.mult).replace('.0', '')} damage`} · every ${sk.cd.toFixed(1)}s${d.aoe ? ' · hits all' : ''}</small></div>
        <button class="btn small" data-act="rank" data-id="${d.id}" ${m.skillPoints > 0 && rank < B.skills.maxRank ? '' : 'disabled'}>+</button></div>`;
    }).join('');
    const passives = DREAMKNIGHT_PASSIVES.map((p) => {
      const rank = m.rank(p.id);
      const iconSrc = (UI_ICONS as Record<string, string>)[p.id];
      if (!p.implemented) {
        return `<div class="card skill locked"><div class="skill-ico">${LOCK_IMG}</div>
          <div class="grow"><b>${p.name}</b><small>${p.desc}</small><small class="muted">Coming in a later build</small></div></div>`;
      }
      return `<div class="card skill"><div class="skill-ico">${iconSrc ? icon(iconSrc) : ''}</div>
        <div class="grow"><b>${p.name}</b> <span class="pill">Rank ${rank}</span><small>${p.desc}</small></div>
        <button class="btn small" data-act="rank" data-id="${p.id}" ${m.skillPoints > 0 && rank < B.skills.maxRank ? '' : 'disabled'}>+</button></div>`;
    }).join('');
    return `
      <section class="card stats">
        <div class="row between"><h2>Dreamknight · Lv ${m.s.level}</h2>
          <div class="seg"><button data-act="look" data-look="m" class="${look === 'm' ? 'on' : ''}">♂</button><button data-act="look" data-look="f" class="${look === 'f' ? 'on' : ''}">♀</button></div></div>
        <div class="statgrid">
          <div><span>HP</span><b>${fmt(st.maxHp)}</b></div>
          <div><span>Attack</span><b>${fmt(st.atk)}</b></div>
          <div><span>Speed</span><b>${(1 / st.interval).toFixed(2)}/s</b></div>
          <div><span>Crit</span><b>${pct(st.crit)}</b></div>
        </div>
        <div class="xpline">XP ${fmt(m.s.xp)} / ${fmt(m.xpToNext())}</div>
      </section>
      <div class="row between section-title"><h3>Skills <small>(auto-cast)</small></h3>
        <div class="row gap"><span class="pill gold">${m.skillPoints} skill point${m.skillPoints === 1 ? '' : 's'}</span>
        <button class="btn small ghost" data-act="respec" ${m.spentPoints ? '' : 'disabled'}>Respec (free)</button></div></div>
      ${skills}
      <h3 class="section-title">Passives</h3>
      ${passives}`;
  }

  private itemTile(it: Item | undefined, slot: SlotId, extra = ''): string {
    const s = slotDef(slot);
    const ic = (UI_ICONS as Record<string, string>)[slot];
    if (!it) return `<button class="tile empty" data-act="noop" ${extra}>${ic ? icon(ic, 'tile-ico faded') : s.icon}<span class="tile-up">${s.name}</span></button>`;
    const color = RARITIES[it.rarity].color;
    const sel = this.selected === it.id ? ' sel' : '';
    const eq = this.m.isEquipped(it) ? '<span class="eq">E</span>' : '';
    const better = !this.m.isEquipped(it) && this.isUpgrade(it) ? '<span class="better">▲</span>' : '';
    const count = qty(it) > 1 ? `<span class="qty">×${qty(it)}</span>` : '';
    return `<button class="tile r-${it.rarity}${sel}" style="--r:${color}" data-act="select" data-id="${it.id}" ${extra}>
      ${ic ? icon(ic, 'tile-ico') : s.icon}<span class="tile-lvl">${it.ilvl}</span><span class="tile-up">${it.up ? '+' + it.up : ''}</span>${eq}${better}${count}</button>`;
  }

  private isUpgrade(it: Item): boolean {
    const cur = this.m.equippedItem(it.slot);
    return !cur || itemPower(it) > itemPower(cur);
  }

  private gearTab(): string {
    const m = this.m;
    const equipped = SLOTS.map((sl) => this.itemTile(m.equippedItem(sl.id), sl.id)).join('');
    const openZones = ZONES.filter((_, i) => i <= m.s.maxZone);
    const found = (slots: SlotId[]) => {
      let n = 0;
      for (const sl of slots) for (let z = 0; z < openZones.length; z++) for (const r of RARITY_ORDER) if (m.isCollected(collectKey({ slot: sl, zone: z, rarity: r }))) n++;
      return `${n}/${slots.length * openZones.length * RARITY_ORDER.length}`;
    };
    const chips = CATS.map(
      (c) => `<button class="chip ${this.cat === c.id ? 'on' : ''}" data-act="cat" data-cat="${c.id}">${c.name}${c.slots.length ? ` <small>${found(c.slots)}</small>` : ''}</button>`,
    ).join('');

    let body: string;
    if (this.cat === 'material') {
      body = `<div class="card mats">
        <div class="row gap">${icon('art/icons/sugar_crystal.webp', 'mat-ico')}${icon('art/icons/star_shard.webp', 'mat-ico')}</div>
        <p class="muted">Materials (Sugar Crystals, Star Shards…) get the same collection grid once gathering and the Forge arrive.</p></div>`;
    } else {
      const slot: SlotId = this.cat === 'armour' ? this.piece : this.cat === 'weapon' ? 'weapon' : 'charm';
      const pieces =
        this.cat === 'armour'
          ? `<div class="subtabs">${(['helm', 'armor', 'boots'] as SlotId[])
              .map((p) => `<button class="subtab ${this.piece === p ? 'on' : ''}" data-act="piece" data-slot="${p}">${slotDef(p).noun}</button>`)
              .join('')}</div>`
          : '';
      const head = RARITY_ORDER.map((r) => `<div class="coll-head" style="--r:${RARITIES[r].color}">${RARITIES[r].name}</div>`).join('');
      const rows = ZONES.map((z, zi) => {
        const open = zi <= m.s.maxZone;
        const label = open ? `<b>${z.itemPrefix}</b><small>${z.name}</small>` : `<b>???</b><small>${z.name}</small>`;
        return `<div class="coll-label">${label}</div>${RARITY_ORDER.map((r) => this.collCell(slot, zi, r, open)).join('')}`;
      }).join('');
      const later = `<div class="coll-label"><b>???</b><small>More dreams soon</small></div>${RARITY_ORDER.map(() => `<div class="cell locked">${LOCK_IMG}</div>`).join('')}`;
      body = `${pieces}<div class="coll">${'<div class="coll-corner">Dream</div>' + head + rows + later}</div>
        <div class="legend"><span><i class="lg owned"></i>Found</span><span><i class="lg seen"></i>Found before</span><span><i class="lg missing"></i>Not found yet</span></div>`;
    }
    const full = m.bagCount >= B.gear.inventoryCap;
    return `
      <h3 class="section-title">Equipped</h3>
      <div class="tiles eqrow">${equipped}</div>
      <div class="row between section-title"><h3>Collection</h3><span class="row gap">${this.fuseAllButton()}<span class="${full ? 'full' : 'muted'}">Bag ${m.bagCount}/${B.gear.inventoryCap}</span></span></div>
      ${full ? '<p class="warn">Bag full: new kinds of items turn into Dreamdust. Fuse to make room (copies of an item you already have still stack).</p>' : ''}
      <div class="chips">${chips}</div>
      ${body}
      <p class="muted hint">Every item has its own spot: one row per dream, one column per tier. Tap a spot to see what you own there, or where to find it. ×N = copies, E = worn, ▲ = stronger than what you wear.</p>`;
  }

  /** Fuse every spare set of three in one go; a second tap confirms. Worn items are never used. */
  private fuseAllButton(): string {
    const n = this.m.fusableSets();
    if (!n) return '';
    const armed = Date.now() - this.fuseArmed < 4000;
    return `<button class="btn small ${armed ? 'danger' : ''}" data-act="fuseall">${armed ? `Fuse ${n} set${n === 1 ? '' : 's'}? Tap again` : `Fuse all (${n})`}</button>`;
  }

  private collCell(slot: SlotId, zone: number, rarity: string, open: boolean): string {
    if (!open) return `<div class="cell locked">${LOCK_IMG}</div>`;
    const m = this.m;
    const k = collectKey({ slot, zone, rarity: rarity as Item['rarity'] });
    const items = m.itemsOf(k);
    const total = items.reduce((a, i) => a + qty(i), 0);
    const worn = items.some((i) => m.isEquipped(i));
    const better = items.some((i) => !m.isEquipped(i) && this.isUpgrade(i));
    const state = total ? 'owned' : m.isCollected(k) ? 'seen' : 'missing';
    const hint = state === 'missing' ? (rarity === 'lucid' ? 'Fuse' : rarity === 'nightmare' ? 'Forge' : '') : '';
    const ic = (UI_ICONS as Record<string, string>)[slot];
    const name = `${RARITIES[rarity as Item['rarity']].name} ${ZONES[zone].itemPrefix} ${slotDef(slot).noun}`;
    return `<button class="cell r-${rarity} ${state}${this.cell === k ? ' sel' : ''}" style="--r:${RARITIES[rarity as Item['rarity']].color}" data-act="cell" data-key="${k}" aria-label="${name}">
      ${ic ? icon(ic, 'cell-ico') : ''}${total > 1 ? `<span class="qty">×${total}</span>` : ''}${worn ? '<span class="eq">E</span>' : ''}${better ? '<span class="better">▲</span>' : ''}${hint ? `<span class="cell-hint">${hint}</span>` : ''}</button>`;
  }

  /** The open collection spot slides up from the bottom, right where you tapped. */
  private renderSheet() {
    const sheet = $('#sheet');
    const html = this.tab === 'gear' && this.cell ? this.cellSheet(this.cell) : '';
    if (!html) {
      sheet.hidden = true;
      sheet.innerHTML = '';
      return;
    }
    if (html === this.lastSheet && !sheet.hidden) return;
    const opening = sheet.hidden;
    this.lastSheet = html;
    sheet.innerHTML = `<div class="sheet-bg" data-act="close"></div><div class="sheet-body${opening ? ' opening' : ''}">${html}</div>`;
    sheet.hidden = false;
  }

  private cellSheet(k: string): string {
    const m = this.m;
    const [slot, zs, rarity] = k.split('|') as [SlotId, string, Item['rarity']];
    const zone = Number(zs);
    const z = ZONES[zone];
    const r = RARITIES[rarity];
    const noun = slotDef(slot).noun;
    const items = m.itemsOf(k);
    const total = items.reduce((a, i) => a + qty(i), 0);
    let status: string;
    if (total) status = `${total} owned${items.some((i) => m.isEquipped(i)) ? ' · wearing 1' : ''}`;
    else if (rarity === 'lucid') status = `Not in your bag. Fuse 3 Epic ${z.itemPrefix} ${noun}s to make one.`;
    else if (rarity === 'nightmare') status = 'Only made at the Forge (arrives in a later build).';
    else status = `${m.isCollected(k) ? 'Found before, none in your bag now. ' : 'Not found yet. '}Drops in ${z.name}${rarity === 'epic' ? ', mostly from the boss' : ''}.`;
    let body = '';
    if (items.length) {
      const sel = items.find((i) => i.id === this.selected) ?? items[0];
      this.selected = sel.id;
      const pills =
        items.length > 1
          ? `<div class="entries">${items
              .map((i) => `<button class="entry ${i.id === sel.id ? 'on' : ''}" data-act="select" data-id="${i.id}">ilvl ${i.ilvl}${i.up ? ` +${i.up}` : ''}${qty(i) > 1 ? ` ×${qty(i)}` : ''}${m.isEquipped(i) ? ' · E' : ''}</button>`)
              .join('')}</div>`
          : '';
      body = pills + this.itemBody(sel);
    }
    const ic = (UI_ICONS as Record<string, string>)[slot];
    return `<section class="card detail" style="--r:${r.color}">
      <div class="row between"><span class="row gap">${ic ? icon(ic, `sheet-ico ${total ? '' : 'faded'}`) : ''}<b class="rname">${r.name} ${z.itemPrefix} ${noun}</b></span>
        <button class="icon-btn" data-act="close" title="Close">✕</button></div>
      <div class="muted small">${status}</div>
      ${body}
    </section>`;
  }

  private itemBody(it: Item): string {
    const m = this.m;
    const r = RARITIES[it.rarity];
    const st = itemStats(it);
    const cur = m.equippedItem(it.slot);
    const cs = cur && cur.id !== it.id ? itemStats(cur) : null;
    const line = (label: string, v: number, cv: number | undefined, f: (n: number) => string) => {
      if (!v && !cv) return '';
      const diff = cv === undefined ? '' : v > cv ? `<span class="up">▲ ${f(v - cv)}</span>` : v < cv ? `<span class="down">▼ ${f(cv - v)}</span>` : '';
      return `<div class="row between"><span>${label}</span><span><b>${f(v)}</b> ${diff}</span></div>`;
    };
    const cost = upgradeCost(it);
    const cap = m.upgradeCap();
    const canUp = it.up < cap && m.s.dust >= cost;
    const next = nextRarity(it.rarity);
    const partners = m.fusionUnits(it);
    const fusable = m.canFuse(it);
    const fuseLabel = next && RARITY_ORDER.indexOf(next) <= RARITY_ORDER.indexOf('lucid') ? `Fuse → ${RARITIES[next].name} (${Math.min(partners, FUSION_COUNT)}/${FUSION_COUNT})` : 'Cannot fuse higher';
    return `<div class="item-body">
      <div class="muted small">Item level ${it.ilvl} · upgrade +${it.up}${qty(it) > 1 ? ` · ×${qty(it)} of this one` : ''}${m.isEquipped(it) ? ' · worn' : cur ? ` · compared with your ${r.name === RARITIES[cur.rarity].name ? '' : RARITIES[cur.rarity].name + ' '}${itemName(cur)}` : ''}</div>
      ${line('Attack', st.atk, cs?.atk, fmt)}${line('HP', st.hp, cs?.hp, fmt)}${line('Crit', st.crit, cs?.crit, pct)}
      <div class="row gap wrap actions">
        ${m.isEquipped(it) ? '<span class="pill">Equipped</span>' : `<button class="btn" data-act="equip" data-id="${it.id}">Equip</button>`}
        <button class="btn" data-act="upgrade" data-id="${it.id}" ${canUp ? '' : 'disabled'}>Upgrade ${icon(UI_ICONS.dreamdust, 'ico-s')} ${fmt(cost)}</button>
        <button class="btn" data-act="fuse" data-id="${it.id}" ${fusable ? '' : 'disabled'}>${fuseLabel}</button>
      </div>
      <small class="muted">Upgrade limit: +${cap} (2× hero level). Fusion keeps the highest upgrade level.</small>
    </div>`;
  }

  private partyTab(): string {
    const m = this.m;
    const slots = m.partySlots;
    const used = m.s.party.length;
    const card = (d: CompanionDef) => {
      const iconSrc = (UI_ICONS as Record<string, string>)[d.id];
      const portrait = `<div class="portrait" style="--c:#${d.color.toString(16).padStart(6, '0')}">${iconSrc ? icon(iconSrc) : `<span>${d.name[0]}</span>`}</div>`;
      if (!m.hasCompanion(d.id)) {
        return `<div class="card companion locked">${portrait}
          <div class="grow"><b>${d.name}, ${d.title}</b> <span class="pill">${d.role}</span>
          <small class="muted">🔒 ${d.how}</small></div></div>`;
      }
      const c = m.s.companions[d.id];
      const inP = m.inParty(d.id);
      const power = (k: CompanionSkill) => {
        const p = pct(m.skillPower(d.id, k)).replace('.0', '');
        return k.effect === 'heal' ? ` · heals ${p} max HP` : k.effect === 'strike' || k.effect === 'strikeAll' ? ` · ${p} of your attack` : '';
      };
      return `<div class="card companion ${inP ? 'in' : ''}">${portrait}
        <div class="grow"><b>${d.name}, ${d.title}</b> <span class="pill">${d.role}</span> <span class="pill">Lv ${c.level}</span>
          <div class="bar xp small-bar"><div style="width:${c.level >= m.s.level ? 100 : Math.min(100, (c.xp / m.xpToNext(c.level)) * 100)}%"></div></div>
          <ul class="comp-skills">${d.skills.map((k) => `<li><b>${k.name}</b> · ${k.desc} <span class="muted">(every ${k.cd}s${power(k)})</span></li>`).join('')}
          <li class="bonus">★ ${d.bonus}</li></ul>
          <small class="muted">${inP ? 'In the party: fights and earns XP with you' : 'On the bench: no XP, does not fight'}${c.level >= m.s.level ? ' · level capped at your hero level' : ''}</small>
        </div>
        <button class="btn small ${inP ? 'ghost' : ''}" data-act="party" data-id="${d.id}" ${!inP && used >= slots ? 'disabled' : ''}>${inP ? 'Bench' : 'Join'}</button></div>`;
    };
    const slotDots = [0, 1, 2]
      .map((i) => `<span class="slot-dot ${i < used ? 'on' : i < slots ? 'open' : ''}">${i < slots ? (i < used ? '●' : '○') : '🔒'}</span>`)
      .join('');
    return `
      <section class="card">
        <div class="row between"><h2>Party</h2><div class="row gap">${slotDots}</div></div>
        <small class="muted">Your hero plus up to 3 companions. Healed nightmares join you; each one opens a party slot. Companions fight on their own and grow with you.</small>
      </section>
      ${COMPANIONS.map(card).join('')}
      <p class="muted hint">${COMPANIONS_PLANNED - COMPANIONS.length} more companions arrive with the next acts. Party slots open with Pip, Brom and Moira; whoever is on the bench will later go gathering. Gear for companions comes with the Forge.</p>`;
  }

  /** A dream as a picture card: its own scenery, its boss standing in it, progress along the bottom. */
  private zoneCard(i: number): string {
    const m = this.m;
    const s = m.s;
    const z = ZONES[i];
    const locked = i > s.maxZone;
    const here = i === s.zoneIndex;
    const best = m.best(i);
    const cleared = i < s.maxZone || best > STAGES;
    const lo = monsterLevel(i, 1);
    const hi = monsterLevel(i, STAGES);
    const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
    const p = z.palette;
    const hasArt = !ART_PENDING.has(bgKey(z.id, 'sky'));
    const scene = hasArt
      ? `background-image:url(art/ui/zones/${z.id}.webp)`
      : `background-image:radial-gradient(1.5px 1.5px at 18% 22%, #fff, transparent), radial-gradient(2px 2px at 62% 14%, #fff, transparent),
          radial-gradient(1.5px 1.5px at 80% 38%, #fff8d0, transparent), radial-gradient(1.5px 1.5px at 40% 40%, #fff, transparent),
          radial-gradient(ellipse 60% 30% at 30% 82%, ${hex(p.mid)}, transparent), radial-gradient(ellipse 50% 26% at 78% 86%, ${hex(p.far)}, transparent),
          linear-gradient(${hex(p.skyTop)}, ${hex(p.skyBottom)} 72%, ${hex(p.ground)} 72%)`;
    const portrait = (id: string, cls: string) =>
      ART_PENDING.has(`mon_${id}`) ? '' : `<img class="${cls}" src="art/ui/portraits/${id}.webp" alt="" draggable="false">`;
    const done = locked ? 0 : cleared ? STAGES : Math.min(best - 1, STAGES);
    const segs = Array.from({ length: STAGES }, (_, k) => `<i class="${k < done ? 'on' : ''}${!locked && k === Math.min(best, STAGES) - 1 && !cleared ? ' now' : ''}"></i>`).join('');
    const corner = locked
      ? ''
      : here
        ? '<span class="zc-chip here">You are here</span>'
        : `<span class="zc-chip go">${cleared ? '✓ ' : '<b>New!</b> '}Travel ›</span>`;
    const prog = locked ? '' : i === LAST_ZONE && best > STAGES ? ` · stage ${best}` : cleared ? ' · cleared' : ` · stage ${Math.min(best, STAGES)}/${STAGES}`;
    const prev = ZONES[i - 1]?.boss.name ?? '';
    return `<button class="zone-card ${locked ? 'locked' : ''} ${here ? 'here' : ''}" ${locked || here ? 'disabled' : `data-act="travel" data-zone="${i}"`}>
      <span class="zc-scene${hasArt ? '' : ' no-art'}" style="${scene}"></span>${hasArt ? '' : '<span class="zc-soon">Art coming</span>'}
      <span class="zc-mons">${z.monsters.map((d) => portrait(d.id, 'zc-mon')).join('')}</span>
      ${portrait(z.boss.id, 'zc-boss')}
      <span class="zc-shade"></span>
      <span class="zc-act">Act ${z.act}${z.actBoss ? ' · finale' : ''}</span>
      ${corner}
      <span class="zc-text"><b>${z.name}</b><small>Lv ${lo}–${hi}${i === LAST_ZONE ? '+' : ''}${prog}</small>
        <small class="zc-boss-name">${locked ? `${LOCK_IMG} Defeat ${prev}` : `${z.actBoss ? 'Act boss' : 'Boss'}: ${z.boss.name}`}</small></span>
      <span class="zc-bar">${segs}</span>
    </button>`;
  }

  private dreamsTab(): string {
    const m = this.m;
    const s = m.s;
    const cards = ZONES.map((z, i) => this.zoneCard(i)).join('');

    // stage picker for the current dream: one pip per stage of the current block of ten
    const best = m.best();
    const block = blockBossStage(s.stage) - STAGES;
    const pips = Array.from({ length: STAGES }, (_, k) => {
      const st = block + k + 1;
      const cls = st === s.stage ? 'here' : st < best ? 'done' : st === best ? 'open' : 'locked';
      const label = st % STAGES === 0 ? '👑' : String(st);
      return `<button class="pip ${cls}" data-act="stage" data-d="${st}" ${st > best ? 'disabled' : ''}>${label}</button>`;
    }).join('');
    const ec = m.eliteChance();
    const [g0, g1] = m.group();
    const stageCard = `<section class="card stage-card">
      <div class="row between"><b>${m.zone.name} · Stage ${s.stage}</b><span class="pill">monster level ${m.monsterLevel}</span></div>
      <div class="pips">${pips}</div>
      <small class="muted">Groups of ${g0}–${g1}${ec ? ` · ${Math.round(ec * 100)}% Elites (stronger, triple loot)` : ' · Elites from stage ' + B.stage.eliteFrom}</small>
      <div class="row between stage-nav">
        <button class="btn small ghost" data-act="stage" data-d="${s.stage - 1}" ${s.stage <= 1 ? 'disabled' : ''}>− Easier</button>
        <label class="row gap auto"><input type="checkbox" data-act="auto" ${s.autoStage ? 'checked' : ''}><span>Auto-advance</span></label>
        <button class="btn small ghost" data-act="stage" data-d="${s.stage + 1}" ${s.stage >= best ? 'disabled' : ''}>Harder +</button>
      </div>
      <small class="muted">${
        s.wall && s.autoStage
          ? `Stage ${s.wall} knocked you out: farming here until you are stronger, then it tries again.`
          : s.autoStage
            ? 'Clears a stage and walks on by itself, also while you are away. Bosses always wait for you.'
            : 'Auto-advance is off: you stay on this stage.'
      }</small>
    </section>`;

    const boss = m.zone.boss;
    let bossCard: string;
    if (m.canGrindBoss) {
      bossCard = `<b>${boss.name} · ✓ beaten</b>
        <small>${m.newDreamWaiting ? 'A newer dream is open: travel there when you like.' : ''}</small>
        <label class="row between toggle"><span><b>Grind this boss</b><small>It comes back every ${B.boss.grindKills} kills, also while you are away, for extra loot. Never moves you on.</small></span>
          <input type="checkbox" data-act="grind" ${s.grindBoss ? 'checked' : ''}></label>`;
    } else {
      const bossStage = blockBossStage(s.stage);
      const onIt = m.onBossStage && m.onTopStage;
      const left = Math.max(0, m.stageKillsNeeded - s.stageKills);
      const opens = s.zoneIndex < LAST_ZONE && bossStage === STAGES ? 'the next dream' : `stage ${bossStage + 1}`;
      bossCard = `<b>${boss.name}</b> <span class="pill">stage ${bossStage}</span>
        <small>${
          !onIt
            ? `Waits on stage ${bossStage}. Reach it first.`
            : left
              ? `Defeat ${left} more monsters here, then challenge the boss when you feel ready.`
              : `Ready when you are. Win to open ${opens}.`
        }</small>
        ${s.pendingBoss ? '<p class="muted">The boss appears after the current fight.</p>' : `<button class="btn wide" data-act="boss" ${m.bossReady ? '' : 'disabled'}>Challenge the boss</button>`}`;
    }
    const debug = this.hooks.debug
      ? `<h3 class="section-title">Test tools <small>(prototype only)</small></h3><div class="row gap wrap">
        <button class="btn small ghost" data-act="dbg-away" data-sec="3600">Away 1h</button>
        <button class="btn small ghost" data-act="dbg-night">Night 23:00→07:00</button>
        <button class="btn small ghost" data-act="dbg-dust">+10K dust</button>
        <button class="btn small ghost" data-act="dbg-reset">Reset save</button></div>`
      : '';
    return `
      ${stageCard}
      <section class="card boss-card">${bossCard}</section>
      <h3 class="section-title">Choose your dream</h3>
      ${cards}
      <p class="muted hint">Every dream has ${STAGES} stages with a boss on the last. The last dream goes on forever: a boss every ${STAGES} stages.</p>
      ${debug}`;
  }

  private onClick(ev: Event) {
    const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!el) return;
    const m = this.m;
    const id = el.dataset.id ?? '';
    switch (el.dataset.act) {
      case 'party':
        m.setInParty(id, !m.inParty(id));
        break;
      case 'rank':
        m.addRank(id);
        break;
      case 'respec':
        m.respec();
        break;
      case 'look':
        m.setLook(el.dataset.look as 'm' | 'f');
        break;
      case 'select': {
        const it = m.s.items.find((i) => i.id === id);
        if (it) {
          this.cell = collectKey(it);
          this.selected = it.id;
        }
        break;
      }
      case 'cell':
        this.cell = el.dataset.key ?? null;
        this.selected = null;
        break;
      case 'piece':
        this.piece = el.dataset.slot as SlotId;
        this.cell = null;
        break;
      case 'close':
        this.cell = null;
        this.selected = null;
        break;
      case 'cat':
        this.cat = el.dataset.cat as GearCat;
        this.cell = null;
        this.selected = null;
        break;
      case 'equip': {
        const slot = m.s.items.find((i) => i.id === id)?.slot;
        m.equip(id);
        // equipping from a stack wears a single copy with its own id: keep showing that one
        if (slot) this.selected = m.s.equipped[slot] ?? null;
        break;
      }
      case 'upgrade':
        this.selected = m.upgrade(id)?.id ?? this.selected;
        break;
      case 'fuseall': {
        if (Date.now() - this.fuseArmed > 4000) {
          this.fuseArmed = Date.now();
          setTimeout(() => {
            this.dirty = true;
            this.render(); // drop back to the normal label if not confirmed
          }, 4100);
          break;
        }
        this.fuseArmed = 0;
        const made = m.fuseAll();
        const parts = RARITY_ORDER.filter((r) => made[r]).map((r) => `${made[r]}× ${RARITIES[r].name}`);
        if (parts.length) {
          play('gift');
          this.toast(`Fused into ${parts.join(', ')}. Worn items were left alone.`, '✨');
        }
        this.cell = null;
        this.selected = null;
        break;
      }
      case 'fuse': {
        const res = m.fuse(id);
        if (res) {
          // the new item lives one tier up: follow it there
          this.cell = collectKey(res);
          this.selected = res.id;
        }
        break;
      }
      case 'travel':
        m.travel(Number(el.dataset.zone));
        break;
      case 'grind':
        m.setGrindBoss((el as HTMLInputElement).checked);
        break;
      case 'stage':
        m.setStage(Number(el.dataset.d));
        break;
      case 'auto':
        m.setAutoStage((el as HTMLInputElement).checked);
        break;
      case 'boss':
        m.challengeBoss();
        break;
      case 'dbg-away':
        this.hooks.simulateAway(Number(el.dataset.sec), false);
        break;
      case 'dbg-night':
        this.hooks.simulateAway(8 * 3600, true);
        break;
      case 'dbg-dust':
        m.addDust(10000);
        break;
      case 'dbg-reset':
        if (el.dataset.armed) this.hooks.resetSave();
        el.dataset.armed = '1';
        el.textContent = 'Tap again to reset';
        return;
      default:
        return;
    }
    this.dirty = true;
    this.render(true);
  }

  // ---------- welcome back ----------

  private countList(names: string[]): string {
    const counts = new Map<string, number>();
    names.forEach((n) => counts.set(n, (counts.get(n) ?? 0) + 1));
    return [...counts].map(([n, c]) => (c > 1 ? `${n} ×${c}` : n)).join(', ');
  }

  // ---------- tutorial tips: each shown once per save, one at a time ----------

  private hintQueue: string[] = [];
  private hintTimer = 0;

  private checkHints() {
    const m = this.m;
    const want: [string, boolean, string][] = [
      ['welcome', true, 'Your Dreamknight fights on their own. Check in now and then: the dream goes on while you are away.'],
      ['first_item', m.s.items.length > 0, 'You found gear! Open Gear to see it and put it on.'],
      ['skill_point', m.skillPoints > 0, 'You have a skill point. Spend it in Hero to make a skill stronger.'],
      ['boss_ready', m.bossReady, 'The boss is ready. Tap “Challenge!” when you feel strong enough.'],
      ['brace', m.bossReady, 'Boss tip: when a boss glows red and winds up, tap the fight to brace. A braced slam barely hurts.'],
      ['fusion', m.s.items.some((i) => !m.isEquipped(i) && m.canFuse(i)), 'Three of a kind! In Gear you can fuse them into one item of a higher tier.'],
      ['pip', m.hasCompanion('pip'), 'Pip joined your party! The little nightlight heals you in fights. Meet Pip in the Party tab.'],
      ['brom', m.hasCompanion('brom'), 'Brom is healed and joins as your tank: he swipes, guards and softens every blow. See Party.'],
      ['stages', m.s.stage > 1, 'Stage cleared! Monsters get a little stronger every stage. In Dreams you can go back to an easier stage any time.'],
      ['elite', m.s.stage >= B.stage.eliteFrom, 'Elites appear from here on: bigger, glowing, tougher, and they drop triple loot.'],
      ['new_dream', m.newDreamWaiting, 'A new dream is open. Tap “Travel →” whenever you are ready.'],
    ];
    for (const [id, ok, text] of want) {
      if (ok && !m.s.hints.includes(id) && !this.hintQueue.includes(text)) {
        m.s.hints.push(id);
        this.hintQueue.push(text);
      }
    }
    if (!this.hintTimer && this.hintQueue.length && $('#modal').hidden) this.nextHint();
  }

  /** Show a message right away, before any waiting tips. */
  private toast(text: string, ico = '💡') {
    this.hintQueue.unshift(`${ico}\u0000${text}`);
    this.nextHint();
  }

  private nextHint() {
    const t = $('#toast');
    clearTimeout(this.hintTimer);
    this.hintTimer = 0;
    const text = this.hintQueue.shift();
    if (!text) {
      t.hidden = true;
      return;
    }
    const [ico, msg] = text.includes('\u0000') ? text.split('\u0000') : ['💡', text];
    t.innerHTML = `<span class="toast-ico">${ico}</span><span>${msg}</span>`;
    t.hidden = false;
    this.hintTimer = window.setTimeout(() => this.nextHint(), 6500);
  }

  // ---------- Moon Cycle (login gifts) ----------

  private moonRow(): string {
    const m = this.m;
    const today = todayIndex(m);
    return `<div class="moon-row">${MOON_DAYS.map(
      (d, i) => `<div class="moon-day ${i < today ? 'done' : i === today ? 'today' : ''}" title="${d.phase}: ${d.gift}"><span>${d.icon}</span><small>${i + 1}</small></div>`,
    ).join('')}</div>`;
  }

  private moonSection(): string {
    const m = this.m;
    const d = MOON_DAYS[todayIndex(m)];
    const fullMoons = Math.floor(m.s.moon.claims / 7) % 4;
    return `<div class="moon-gift">
      <div class="moon-title">${d.icon} <b>Moon gift · ${d.phase}</b></div>
      ${this.moonRow()}
      <p class="moon-what">Today: <b>${d.gift}</b>${isBlueMoonNext(m) ? ' + <b>Blue Moon: a Lucid item</b>' : ''}</p>
      <small class="muted">Full moons this month: ${fullMoons}/4 · missing a day never resets the cycle</small>
    </div>`;
  }

  /** Claims today's gift and shows what it gave. */
  private claimAndShow(): string {
    const gift = claimMoon(this.m);
    if (!gift) return '';
    play('gift');
    this.dirty = true;
    return `<div class="moon-got">${gift.lines.map((l) => `<div>✨ ${l}</div>`).join('')}</div>`;
  }

  showMoon() {
    if (!moonReady(this.m)) return;
    const modal = $('#modal');
    modal.innerHTML = `<div class="sheet night">${this.moonSection()}<button class="btn wide" id="moon-claim">Claim</button></div>`;
    modal.hidden = false;
    $('#moon-claim').addEventListener('click', () => {
      const got = this.claimAndShow();
      modal.innerHTML = `<div class="sheet night"><div class="moon-title"><img class="moon-ico" src="art/ui/menu/moon_gift.webp" alt=""><b>The moon left you…</b></div>${got}${this.moonRow()}<button class="btn wide" id="moon-ok">Lovely</button></div>`;
      $('#moon-ok').addEventListener('click', () => (modal.hidden = true));
    });
  }

  showOffline(res: OfflineResult) {
    const r = res.report;
    const title = res.slept ? 'While you slept…' : 'While you were away…';
    const items = RARITY_ORDER.filter((k) => r.items[k])
      .map((k) => `<span class="pill" style="--r:${RARITIES[k].color}">${r.items[k]}× ${RARITIES[k].name}</span>`)
      .join(' ');
    const modal = $('#modal');
    modal.innerHTML = `<div class="sheet ${res.slept ? 'night' : ''}">
      <img class="welcome-art" src="art/ui/welcome_back.webp" alt="" draggable="false">
      <h2 class="banner">${title}</h2>
      <p class="muted">${formatDuration(res.awaySeconds)} away${res.capped ? ` · progress is kept for up to ${res.capHours}h` : ''}</p>
      <div class="rewards">
        <div><span>Monsters</span><b>${fmt(r.kills)}</b></div>
        <div><span>XP</span><b>${fmt(r.xp)}</b></div>
        <div><span>${icon(UI_ICONS.dreamdust, 'ico-s')} Dreamdust</span><b>${fmt(r.dust)}</b></div>
        ${r.levels ? `<div><span>Levels</span><b>+${r.levels}</b></div>` : ''}
      </div>
      ${items ? `<p>Gear found: ${items}</p>` : ''}
      ${r.overflow ? `<p class="muted">${r.overflow} items turned into Dreamdust (bag full).</p>` : ''}
      ${r.bossesWon.length ? `<p>Bosses defeated: <b>${this.countList(r.bossesWon)}</b></p>` : ''}
      ${r.bossFails && !r.bossesWon.length ? `<p class="muted">The boss was too strong this time (${r.bossFails} tries).</p>` : ''}
      ${moonReady(this.m) ? this.moonSection() : ''}
      <button class="btn wide" id="collect">${moonReady(this.m) ? 'Collect all' : 'Collect'}</button></div>`;
    modal.hidden = false;
    $('#collect').addEventListener('click', () => {
      this.dirty = true;
      if (!moonReady(this.m)) {
        modal.hidden = true;
        return;
      }
      const got = this.claimAndShow();
      modal.innerHTML = `<div class="sheet night"><div class="moon-title"><img class="moon-ico" src="art/ui/menu/moon_gift.webp" alt=""><b>The moon left you…</b></div>${got}${this.moonRow()}<button class="btn wide" id="moon-ok">Lovely</button></div>`;
      $('#moon-ok').addEventListener('click', () => (modal.hidden = true));
    });
  }
}
