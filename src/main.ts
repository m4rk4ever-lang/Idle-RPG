import Phaser from 'phaser';
import './style.css';
import { B } from './data/balance';
import { Combat } from './game/combat';
import { GameModel } from './game/model';
import { simulateOffline } from './game/offline';
import { clearState, loadState } from './game/save';
import { BattleScene, VIEW_H, VIEW_W } from './scenes/BattleScene';
import { Ui } from './ui/ui';

// prototype: test tools are always on; set to false for release
const debug = true;
const model = new GameModel(loadState());
const combat = new Combat(model);

model.on('zoneChanged', () => combat.reset());

let ui: Ui;

function runOffline(start: number, end: number) {
  if ((end - start) / 1000 < B.offline.minSeconds) return;
  const res = simulateOffline(model, start, end);
  combat.heroHp = model.stats.maxHp;
  combat.reset();
  model.save();
  ui.showOffline(res);
}

ui = new Ui(model, combat, {
  debug,
  simulateAway: (seconds, night) => {
    let end = Date.now();
    let start = end - seconds * 1000;
    if (night) {
      const d = new Date();
      d.setHours(7, 0, 0, 0);
      end = d.getTime();
      start = end - 8 * 3600 * 1000;
    }
    runOffline(start, end);
  },
  resetSave: () => {
    model.save = () => {}; // stop autosave from writing the old state back during reload
    clearState();
    location.reload();
  },
});

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'battle',
  width: VIEW_W,
  height: VIEW_H,
  backgroundColor: '#c8b6ff',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  render: { antialias: true },
  scene: [],
  callbacks: {
    postBoot: (game) => game.scene.add('battle', BattleScene, true, { model, combat }),
  },
});

// progress made while the app was closed
runOffline(model.s.lastSeen, Date.now());

// progress made while the app was in the background (browser pauses the game loop)
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    model.save();
  } else if (hiddenAt) {
    runOffline(hiddenAt, Date.now());
    hiddenAt = 0;
  }
});
window.addEventListener('pagehide', () => model.save());
setInterval(() => model.save(), B.autosaveSeconds * 1000);
