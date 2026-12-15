import { B, FUSION_COUNT, RARITIES, RARITY_ORDER, SLOTS, SlotId, slotDef } from '../data/balance';
import { DREAMKNIGHT_PASSIVES, DREAMKNIGHT_SKILLS } from '../data/skills';
import { LAST_ZONE, ZONES, monsterLevel } from '../data/zones';
import { UI_ICONS } from '../art/manifest';
import { Combat } from '../game/combat';
import { Item, discardValue, itemName, itemPower, itemStats, nextRarity, upgradeCost } from '../game/items';
import { GameModel } from '../game/model';
import { OfflineResult } from '../game/offline';
import { fmt, formatDuration } from '../game/time';

type Tab = 'hero' | 'gear' | 'dreams';
type GearCat = 'all' | 'weapon' | 'armour' | 'charm' | 'material';
const CATS: { id: GearCat; name: string }[] = [
  { id: 'all', name: 'All' },
  { id: 'weapon', name: 'Weapons' },
  { id: 'armour', name: 'Armour' },
  { id: 'charm', name: 'Charms' },
  { id: 'material', name: 'Materials' },
];
const CAT_OF: Record<SlotId, GearCat> = { weapon: 'weapon', helm: 'armour', armor: 'armour', boots: 'armour', charm: 'charm' };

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
  private cat: GearCat = 'all';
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
    const depth = s.zoneIndex === LAST_ZONE && s.depth > 0 ? ` +${s.depth}` : '';
    $('#hud-zone').textContent = `${zone.name}${depth}`;
    let status: string;
    let action: 'boss' | 'frontier' | null = null;
    if (this.c.bossFight) status = `⚔️ ${this.c.bossKind === 'grind' ? 'Boss grind' : 'Boss fight'} · ${Math.ceil(this.c.bossTimeLeft)}s`;
    else if (s.pendingBoss) status = 'Boss on its way…';
    else if (this.m.atFrontier && this.m.bossReady) {
      status = 'Boss ready';
      action = 'boss';
    } else if (this.m.atFrontier) status = `Boss in ${this.m.bossKillsNeeded - s.kills} kills`;
    else if (this.m.newDreamWaiting) {
      status = s.grindBoss ? 'Grinding the boss' : 'New dream open';
      action = 'frontier';
    } else status = 'Farming a cleared dream';
    $('#hud-status').textContent = status;
    const btn = $<HTMLButtonElement>('#hud-action');
    const label = action === 'boss' ? 'Challenge!' : action === 'frontier' ? 'Travel →' : '';
    btn.hidden = !action;
    if (btn.textContent !== label) btn.textContent = label;
    btn.dataset.act = action ?? '';
    const prog = this.m.atFrontier ? Math.min(1, s.kills / this.m.bossKillsNeeded) : 1;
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
    const html = this.tab === 'hero' ? this.heroTab() : this.tab === 'gear' ? this.gearTab() : this.dreamsTab();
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
          <div class="skill-ico">${iconSrc ? icon(iconSrc) : '<span class="lock">🔒</span>'}</div>
          <div class="grow"><b>${d.name}</b><small>${d.desc}</small>
          <small class="muted">${!d.implemented ? `Unlocks at level ${d.unlock} · coming in a later build` : `Unlocks at level ${d.unlock}`}</small></div></div>`;
      }
      const sk = m.activeSkills().find((a) => a.def.id === d.id)!;
      return `<div class="card skill">
        <div class="skill-ico">${iconSrc ? icon(iconSrc) : ''}</div>
        <div class="grow"><b>${d.name}</b> <span class="pill">Rank ${rank}</span>
          <small>${d.desc}</small>
          <small class="muted">${pct(sk.mult).replace('.0', '')} damage · every ${sk.cd.toFixed(1)}s${d.aoe ? ' · hits all' : ''}</small></div>
        <button class="btn small" data-act="rank" data-id="${d.id}" ${m.skillPoints > 0 && rank < B.skills.maxRank ? '' : 'disabled'}>+</button></div>`;
    }).join('');
    const passives = DREAMKNIGHT_PASSIVES.map((p) => {
      const rank = m.rank(p.id);
      const iconSrc = (UI_ICONS as Record<string, string>)[p.id];
      if (!p.implemented) {
        return `<div class="card skill locked"><div class="skill-ico"><span class="lock">🔒</span></div>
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
    const lock = it.locked ? '<span class="lk">🔒</span>' : '';
    return `<button class="tile${sel}" style="--r:${color}" data-act="select" data-id="${it.id}" ${extra}>
      ${ic ? icon(ic, 'tile-ico') : s.icon}<span class="tile-lvl">${it.ilvl}</span><span class="tile-up">${it.up ? '+' + it.up : ''}</span>${eq}${better}${lock}</button>`;
  }

  private isUpgrade(it: Item): boolean {
    const cur = this.m.equippedItem(it.slot);
    return !cur || itemPower(it) > itemPower(cur);
  }

  private gearTab(): string {
    const m = this.m;
    const equipped = SLOTS.map((s) => this.itemTile(m.equippedItem(s.id), s.id)).join('');
    const spare = m.s.items.filter((i) => !m.isEquipped(i));
    const count = (c: GearCat) => (c === 'all' ? spare.length : spare.filter((i) => CAT_OF[i.slot] === c).length);
    const chips = CATS.map(
      (c) => `<button class="chip ${this.cat === c.id ? 'on' : ''}" data-act="cat" data-cat="${c.id}">${c.name}${c.id !== 'material' ? ` <small>${count(c.id)}</small>` : ''}</button>`,
    ).join('');

    let body: string;
    if (this.cat === 'material') {
      body = `<div class="card mats">
        <div class="row gap">${icon('art/icons/sugar_crystal.png', 'mat-ico')}${icon('art/icons/star_shard.png', 'mat-ico')}</div>
        <p class="muted">Materials for the forge (Sugar Crystals, Star Shards…) arrive with gathering and crafting in a later build.</p></div>`;
    } else {
      const bag = spare
        .filter((i) => this.cat === 'all' || CAT_OF[i.slot] === this.cat)
        .sort(
          (a, b) =>
            SLOTS.findIndex((s) => s.id === a.slot) - SLOTS.findIndex((s) => s.id === b.slot) ||
            itemPower(b) - itemPower(a) ||
            RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity),
        );
      body = bag.length
        ? `<div class="tiles">${bag.map((it) => this.itemTile(it, it.slot)).join('')}</div>`
        : '<p class="muted">Nothing here yet. Monsters drop gear now and then; bosses always drop 2.</p>';
    }
    const junk = m.cleanupCandidates();
    const junkDust = junk.reduce((a, it) => a + discardValue(it), 0);
    const full = m.bagCount >= B.gear.inventoryCap;
    return `
      <h3 class="section-title">Equipped</h3>
      <div class="tiles eqrow">${equipped}</div>
      <div class="row between section-title"><h3>Bag <span class="${full ? 'full' : 'muted'}">${m.bagCount}/${B.gear.inventoryCap}</span></h3>
        <button class="btn small ghost" data-act="cleanup" ${junk.length ? '' : 'disabled'}>Clean up${junk.length ? ` (${junk.length})` : ''}</button></div>
      ${full ? '<p class="warn">Bag full: new drops turn into Dreamdust. Fuse, discard or clean up to make room.</p>' : ''}
      <div class="chips">${chips}</div>
      ${body}
      <p class="muted hint">Tap an item to compare, equip, upgrade, fuse or discard. ▲ = stronger than what you wear. Clean up throws away weaker, unlocked items you cannot fuse (≈${fmt(junkDust)} dust).</p>`;
  }

  /** Item details slide up from the bottom, so they show right where you tapped. */
  private renderSheet() {
    const sheet = $('#sheet');
    const it = this.tab === 'gear' && this.selected ? this.m.s.items.find((i) => i.id === this.selected) : undefined;
    if (!it) {
      sheet.hidden = true;
      sheet.innerHTML = '';
      return;
    }
    const html = this.itemDetail(it);
    if (html === this.lastSheet && !sheet.hidden) return; // keeps a pending "tap again" intact
    const opening = sheet.hidden;
    this.lastSheet = html;
    sheet.innerHTML = `<div class="sheet-bg" data-act="close"></div><div class="sheet-body${opening ? ' opening' : ''}">${html}</div>`;
    sheet.hidden = false;
  }

  private itemDetail(it: Item): string {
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
    const partners = m.fusionPartners(it).length + 1;
    const fusable = m.canFuse(it);
    const fuseLabel = next && RARITY_ORDER.indexOf(next) <= RARITY_ORDER.indexOf('lucid') ? `Fuse → ${RARITIES[next].name} (${Math.min(partners, FUSION_COUNT)}/${FUSION_COUNT})` : 'Cannot fuse higher';
    return `<section class="card detail" style="--r:${r.color}">
      <div class="row between"><b class="rname">${r.name} ${itemName(it)}</b>
        <span class="row gap"><button class="icon-btn" data-act="lock" data-id="${it.id}" title="Lock">${it.locked ? '🔒' : '🔓'}</button>
        <button class="icon-btn" data-act="close" title="Close">✕</button></span></div>
      <div class="muted small">${slotDef(it.slot).name} · item level ${it.ilvl} · upgrade +${it.up}${it.locked ? ' · locked' : ''}</div>
      ${line('Attack', st.atk, cs?.atk, fmt)}${line('HP', st.hp, cs?.hp, fmt)}${line('Crit', st.crit, cs?.crit, pct)}
      <div class="row gap wrap actions">
        ${m.isEquipped(it) ? '<span class="pill">Equipped</span>' : `<button class="btn" data-act="equip" data-id="${it.id}">Equip</button>`}
        <button class="btn" data-act="upgrade" data-id="${it.id}" ${canUp ? '' : 'disabled'}>Upgrade ${icon(UI_ICONS.dreamdust, 'ico-s')} ${fmt(cost)}</button>
        <button class="btn" data-act="fuse" data-id="${it.id}" ${fusable ? '' : 'disabled'}>${fuseLabel}</button>
        ${m.isEquipped(it) || it.locked ? '' : `<button class="btn danger" data-act="discard" data-id="${it.id}">Discard +${fmt(discardValue(it))} ${icon(UI_ICONS.dreamdust, 'ico-s')}</button>`}
      </div>
      <small class="muted">Upgrade limit: +${cap} (2× hero level). Fusion keeps the highest upgrade level.</small>
    </section>`;
  }

  private dreamsTab(): string {
    const m = this.m;
    const s = m.s;
    const cards = ZONES.map((z, i) => {
      const locked = i > s.maxZone;
      const here = i === s.zoneIndex;
      const isLast = i === LAST_ZONE;
      const cleared = i < s.maxZone || (isLast && s.maxDepth > 0);
      const lvl = monsterLevel(i, isLast && here ? s.depth : 0);
      const status = locked ? '🔒 Defeat the previous boss' : here ? 'You are here' : cleared ? '✓ Cleared' : 'New!';
      const depthPicker =
        isLast && here && s.maxDepth > 0
          ? `<div class="row between depth"><span><b>Deeper Dream</b><small>${s.depth ? `+${s.depth}` : 'surface'} of +${s.maxDepth} unlocked</small></span>
             <span class="row gap"><button class="btn small ghost" data-act="depth" data-d="${s.depth - 1}" ${s.depth <= 0 ? 'disabled' : ''}>−</button>
             <button class="btn small ghost" data-act="depth" data-d="${s.depth + 1}" ${s.depth >= s.maxDepth ? 'disabled' : ''}>+</button></span></div>`
          : '';
      return `<div class="card zone ${locked ? 'locked' : ''} ${here ? 'here' : ''}">
        <div class="grow"><b>${z.name}</b><small>Act ${z.act} · ${z.actName} · monster level ${lvl}</small>
        <small class="muted">Boss: ${z.boss.name} ${status ? '· ' + status : ''}</small>${depthPicker}</div>
        ${!locked && !here ? `<button class="btn small" data-act="travel" data-zone="${i}">Travel</button>` : ''}</div>`;
    }).join('');

    const boss = m.zone.boss;
    let bossCard: string;
    if (m.atFrontier) {
      const left = Math.max(0, m.bossKillsNeeded - s.kills);
      bossCard = `<b>${boss.name}</b>
        <small>${left ? `Defeat ${left} more monsters here, then challenge the boss when you feel ready.` : 'Ready when you are. Win to open the next dream.'}</small>
        ${s.pendingBoss ? '<p class="muted">The boss appears after the current fight.</p>' : `<button class="btn wide" data-act="boss" ${left ? 'disabled' : ''}>Challenge the boss</button>`}`;
    } else {
      bossCard = `<b>${boss.name} · ✓ beaten</b>
        <small>${m.newDreamWaiting ? 'A newer dream is open: travel there when you like.' : ''}</small>
        <label class="row between toggle"><span><b>Grind this boss</b><small>It comes back every ${B.boss.grindKills} kills, also while you are away, for extra loot. Never moves you on.</small></span>
          <input type="checkbox" data-act="grind" ${s.grindBoss ? 'checked' : ''}></label>`;
    }
    const debug = this.hooks.debug
      ? `<h3 class="section-title">Test tools <small>(prototype only)</small></h3><div class="row gap wrap">
        <button class="btn small ghost" data-act="dbg-away" data-sec="3600">Away 1h</button>
        <button class="btn small ghost" data-act="dbg-night">Night 23:00→07:00</button>
        <button class="btn small ghost" data-act="dbg-dust">+10K dust</button>
        <button class="btn small ghost" data-act="dbg-reset">Reset save</button></div>`
      : '';
    return `
      <section class="card boss-card">${bossCard}</section>
      <h3 class="section-title">Choose your dream · Act 1 · The Child's Dream</h3>
      ${cards}
      <p class="muted hint">More dreams arrive in the next build. Each boss win in Peppermint Woods opens a <b>Deeper Dream</b>: stronger monsters, better loot. You choose when to go deeper.</p>
      ${debug}`;
  }

  private onClick(ev: Event) {
    const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!el) return;
    const m = this.m;
    const id = el.dataset.id ?? '';
    switch (el.dataset.act) {
      case 'rank':
        m.addRank(id);
        break;
      case 'respec':
        m.respec();
        break;
      case 'look':
        m.setLook(el.dataset.look as 'm' | 'f');
        break;
      case 'select':
        this.selected = this.selected === id ? null : id;
        break;
      case 'close':
        this.selected = null;
        break;
      case 'cat':
        this.cat = el.dataset.cat as GearCat;
        this.selected = null;
        break;
      case 'lock':
        m.toggleLock(id);
        break;
      case 'discard':
        if (!el.dataset.armed) {
          el.dataset.armed = '1';
          el.textContent = 'Tap again to discard';
          return;
        }
        m.discard(id);
        this.selected = null;
        break;
      case 'cleanup':
        if (!el.dataset.armed) {
          el.dataset.armed = '1';
          el.textContent = `Discard ${m.cleanupCandidates().length}? Tap again`;
          return;
        }
        m.cleanup();
        break;
      case 'equip':
        m.equip(id);
        break;
      case 'upgrade':
        m.upgrade(id);
        break;
      case 'fuse': {
        const res = m.fuse(id);
        if (res) this.selected = res.id;
        break;
      }
      case 'travel':
        m.travel(Number(el.dataset.zone));
        break;
      case 'grind':
        m.setGrindBoss((el as HTMLInputElement).checked);
        break;
      case 'depth':
        m.setDepth(Number(el.dataset.d));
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

  showOffline(res: OfflineResult) {
    const r = res.report;
    const title = res.slept ? 'While you slept…' : 'While you were away…';
    const items = RARITY_ORDER.filter((k) => r.items[k])
      .map((k) => `<span class="pill" style="--r:${RARITIES[k].color}">${r.items[k]}× ${RARITIES[k].name}</span>`)
      .join(' ');
    const modal = $('#modal');
    modal.innerHTML = `<div class="sheet ${res.slept ? 'night' : ''}">
      <div class="moon">${res.slept ? '🌙' : '✨'}</div>
      <h2>${title}</h2>
      <p class="muted">${formatDuration(res.awaySeconds)} away${res.capped ? ` · progress is kept for up to ${B.offline.capHours}h` : ''}</p>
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
      <button class="btn wide" id="collect">Collect</button></div>`;
    modal.hidden = false;
    $('#collect').addEventListener('click', () => {
      modal.hidden = true;
      this.dirty = true;
    });
  }
}
