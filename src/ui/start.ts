// Start screen, new-game flow (intro, look, name) and the settings panel.
// Art slots fall back to CSS until the Nano Banana art arrives (prompts H, I, J).
import { B } from '../data/balance';
import { GameModel } from '../game/model';
import { exportCode, importCode, writeState } from '../game/save';
import { saveSettings, settings } from '../game/settings';
import { play, unlockAudio } from '../game/sfx';
import { askPermission } from '../game/notify';

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

/** An <img> that simply disappears when its file is not there yet. */
const artImg = (src: string, cls: string) => `<img class="${cls}" src="${src}" alt="" draggable="false" data-optional>`;
function hideMissing(root: HTMLElement) {
  root.querySelectorAll<HTMLImageElement>('img[data-optional]').forEach((img) => {
    img.addEventListener('error', () => img.remove(), { once: true });
  });
}

const INTRO = [
  {
    img: 'art/ui/intro_1.webp',
    title: 'The Dreamers',
    text: 'All over the world, the Dreamers sleep: enormous ancient beings. Each of them dreams a world of its own.',
  },
  {
    img: 'art/ui/intro_2.webp',
    title: 'The Unrest',
    text: 'But something has crept into their dreams. The Unrest turns them into nightmares, one by one.',
  },
  {
    img: 'art/ui/intro_3.webp',
    title: 'You, the Dreamwalker',
    text: 'You can step into other people’s dreams. Bring them rest again. Defeated nightmares are not destroyed: they heal.',
  },
];

export interface StartHooks {
  hasSave: boolean;
  onContinue: () => void;
  onNewGame: () => void; // wipes the save and comes back to the intro
  onFinishNewGame: () => void;
  onResetSave: () => void;
}

export class StartScreen {
  constructor(private m: GameModel, private hooks: StartHooks) {}

  show(directToIntro = false) {
    const el = $('#start');
    el.hidden = false;
    if (directToIntro) return this.intro(0);
    el.innerHTML = `<div class="title-screen">
      ${artImg('art/ui/title_bg.webp', 'title-bg')}
      <div class="title-stars"></div>
      <div class="title-top">
        ${artImg('art/ui/logo.webp', 'title-logo')}
        <h1 class="title-name">Dreamwalkers</h1>
        <p class="title-sub">working title</p>
      </div>
      <div class="title-buttons">
        ${this.hooks.hasSave ? `<button class="btn wide" data-start="continue">Continue <small>${this.m.s.heroName} · Lv ${this.m.s.level}</small></button>` : ''}
        <button class="btn wide ${this.hooks.hasSave ? 'ghost' : ''}" data-start="new">New game</button>
        <button class="btn wide ghost" data-start="settings">Settings</button>
      </div>
      <p class="title-version">Prototype · ${__BUILD__}</p>
    </div>`;
    hideMissing(el);
    el.onclick = (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-start]');
      if (!b) return;
      unlockAudio();
      play('click');
      switch (b.dataset.start) {
        case 'continue':
          this.hide();
          this.hooks.onContinue();
          break;
        case 'new':
          if (!this.hooks.hasSave) return this.intro(0);
          if (!b.dataset.armed) {
            b.dataset.armed = '1';
            b.innerHTML = 'Start over? Your current dream is lost. <b>Tap again</b>';
            return;
          }
          this.hooks.onNewGame();
          break;
        case 'settings':
          openSettings(this.m, { inGame: false, onResetSave: this.hooks.onResetSave });
          break;
      }
    };
  }

  hide() {
    const el = $('#start');
    el.hidden = true;
    el.innerHTML = '';
    el.onclick = null;
  }

  private intro(i: number) {
    const el = $('#start');
    const page = INTRO[i];
    el.innerHTML = `<div class="intro">
      <div class="intro-art">${artImg(page.img, 'intro-img')}<span class="intro-num">${i + 1}/${INTRO.length}</span></div>
      <h2>${page.title}</h2>
      <p>${page.text}</p>
      <div class="row gap">
        <button class="btn ghost" data-intro="skip">Skip</button>
        <button class="btn grow" data-intro="next">${i < INTRO.length - 1 ? 'Next' : 'Begin'}</button>
      </div>
    </div>`;
    hideMissing(el);
    el.onclick = (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-intro]');
      if (!b) return;
      unlockAudio();
      play('click');
      if (b.dataset.intro === 'next' && i < INTRO.length - 1) this.intro(i + 1);
      else this.setup();
    };
  }

  private setup() {
    const el = $('#start');
    const s = this.m.s;
    const render = () => {
      el.innerHTML = `<div class="setup">
        <h2>Who walks into the dream?</h2>
        <div class="looks">
          ${(['m', 'f'] as const)
            .map(
              (l) => `<button class="look-card ${s.look === l ? 'on' : ''}" data-look="${l}" aria-label="Dreamknight ${l === 'm' ? 'male' : 'female'}">
                <span class="hero-preview" style="background-image:url(art/hero/dreamknight_${l}_strip.webp)"></span></button>`,
            )
            .join('')}
        </div>
        <label class="name-field"><span>Name</span>
          <input id="hero-name" maxlength="14" value="${escapeAttr(s.heroName)}" autocomplete="off" spellcheck="false"></label>
        <div class="card class-card"><b>Dreamknight</b><small>Sturdy melee fighter with dreamsteel sword and shield. Starweaver and Moonhunter can be chosen in a later build (from level 5).</small></div>
        <button class="btn wide" data-setup="go">Into the dream</button>
      </div>`;
    };
    render();
    el.onclick = (ev) => {
      const t = ev.target as HTMLElement;
      const look = t.closest<HTMLElement>('[data-look]');
      if (look) {
        s.heroName = ($<HTMLInputElement>('#hero-name').value.trim() || 'Dreamwalker').slice(0, 14);
        this.m.setLook(look.dataset.look as 'm' | 'f');
        play('click');
        render();
        return;
      }
      if (t.closest('[data-setup="go"]')) {
        s.heroName = ($<HTMLInputElement>('#hero-name').value.trim() || 'Dreamwalker').slice(0, 14);
        s.introDone = true;
        s.lastSeen = Date.now();
        s.hints = [];
        play('gift');
        this.hide();
        this.hooks.onFinishNewGame();
      }
    };
  }
}

function escapeAttr(v: string): string {
  return v.replace(/[&"<>]/g, (c) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c]!);
}

/** Settings: sound, notifications, motion, battery, save backup and reset. */
export function openSettings(m: GameModel, opts: { inGame: boolean; onResetSave: () => void }) {
  const el = $('#settings');
  const render = (msg = '') => {
    el.innerHTML = `<div class="sheet settings">
      <div class="row between"><h2>Settings</h2><button class="icon-btn art" data-set="close" aria-label="Close"><img src="art/ui/menu/close.webp" alt=""></button></div>
      <label class="set-row"><span class="set-ico"><img src="art/ui/menu/music.webp" alt=""></span><span><b>Music</b><small>Music arrives with the sound update</small></span>
        <input type="range" min="0" max="100" value="${Math.round(settings.music * 100)}" data-set="music"></label>
      <label class="set-row"><span class="set-ico"><img src="art/ui/menu/sound.webp" alt=""></span><span><b>Sound effects</b></span>
        <input type="range" min="0" max="100" value="${Math.round(settings.sfx * 100)}" data-set="sfx"></label>
      <label class="set-row"><span class="set-ico"><img src="art/ui/menu/notifications.webp" alt=""></span><span><b>Notifications</b><small>Dream full, moon gift, boss ready. Never between 22:00 and 08:00 (app only)</small></span>
        <input type="checkbox" data-set="notifications" ${settings.notifications ? 'checked' : ''}></label>
      <label class="set-row"><span><b>Reduce motion</b><small>No screen shake</small></span>
        <input type="checkbox" data-set="reduceMotion" ${settings.reduceMotion ? 'checked' : ''}></label>
      <label class="set-row"><span><b>Battery saver</b><small>30 frames per second (after a restart)</small></span>
        <input type="checkbox" data-set="batterySaver" ${settings.batterySaver ? 'checked' : ''}></label>
      <h3 class="section-title with-ico"><img src="art/ui/menu/backup.webp" alt="">Backup</h3>
      <p class="muted small">Your dream is saved on this device only. Copy the backup code somewhere safe to move it to another device or restore it later.</p>
      <div class="row gap wrap"><button class="btn small" data-set="export">Show backup code</button>
        <button class="btn small ghost" data-set="import">Load a backup code</button></div>
      <textarea id="backup" rows="3" placeholder="DW1:…" spellcheck="false" hidden></textarea>
      ${msg ? `<p class="small set-msg">${msg}</p>` : ''}
      ${opts.inGame ? '<button class="btn small ghost danger-text" data-set="reset">Reset save</button>' : ''}
      <p class="muted small">Prototype build ${__BUILD__} · offline progress up to ${B.offline.capHours}h</p>
    </div>`;
  };
  render();
  el.hidden = false;
  el.oninput = (ev) => {
    const t = ev.target as HTMLInputElement;
    const k = t.dataset.set;
    if (k === 'music' || k === 'sfx') settings[k] = Number(t.value) / 100;
    else if (k === 'notifications' || k === 'reduceMotion' || k === 'batterySaver') settings[k] = t.checked;
    else return;
    saveSettings();
    if (k === 'notifications' && settings.notifications) void askPermission();
    if (k === 'sfx') play('click');
  };
  el.onclick = (ev) => {
    const t = ev.target as HTMLElement;
    if (t === el) return close();
    const b = t.closest<HTMLElement>('[data-set]');
    if (!b || b.tagName === 'INPUT') return;
    const area = $<HTMLTextAreaElement>('#backup');
    switch (b.dataset.set) {
      case 'close':
        close();
        break;
      case 'export': {
        m.save();
        area.hidden = false;
        area.value = exportCode(m.s);
        area.select();
        navigator.clipboard?.writeText(area.value).then(
          () => (b.textContent = 'Copied!'),
          () => (b.textContent = 'Select and copy the code'),
        );
        break;
      }
      case 'import': {
        if (area.hidden) {
          area.hidden = false;
          area.value = '';
          area.focus();
          b.textContent = 'Load this code';
          return;
        }
        const s = importCode(area.value);
        if (!s) {
          render('That is not a valid backup code.');
          return;
        }
        if (!b.dataset.armed) {
          b.dataset.armed = '1';
          b.textContent = `Replace your dream with this one (Lv ${s.level})? Tap again`;
          return;
        }
        m.save = () => {}; // keep autosave from writing the old dream back
        writeState(s);
        location.reload();
        break;
      }
      case 'reset':
        if (!b.dataset.armed) {
          b.dataset.armed = '1';
          b.textContent = 'Really start over? Tap again';
          return;
        }
        opts.onResetSave();
        break;
    }
  };
  function close() {
    el.hidden = true;
    el.innerHTML = '';
  }
}
