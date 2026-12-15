import Phaser from 'phaser';
import './style.css';
import { B } from './data/balance';
import { Combat } from './game/combat';
import { GameModel } from './game/model';
import { moonReady } from './game/moon';
import { simulateOffline } from './game/offline';
import { clearState, hasSave, loadState } from './game/save';
import { settings } from './game/settings';
import { askPermission, cancelAll, scheduleAway } from './game/notify';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { BattleScene, VIEW_H, VIEW_W } from './scenes/BattleScene';
import { StartScreen } from './ui/start';
import { Ui } from './ui/ui';

// prototype: test tools are always on; set to false for release
const debug = true;
const NEW_GAME_FLAG = 'dreamwalkers.newgame';

const model = new GameModel(loadState());
const combat = new Combat(model);
model.on('zoneChanged', () => combat.reset());

let ui: Ui;
let started = false;

function runOffline(start: number, end: number): boolean {
  if ((end - start) / 1000 < B.offline.minSeconds) return false;
  const res = simulateOffline(model, start, end);
  combat.heroHp = model.stats.maxHp;
  combat.reset();
  model.save();
  ui.showOffline(res);
  return true;
}

function resetSave() {
  model.save = () => {}; // stop autosave from writing the old state back during reload
  clearState();
  location.reload();
}

/** Start the battle and the clocks. Runs once, after Continue or after a new game. */
function startGame() {
  if (started) return;
  started = true;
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
    resetSave,
  });

  new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'battle',
    width: VIEW_W,
    height: VIEW_H,
    backgroundColor: '#c8b6ff',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: true },
    fps: settings.batterySaver ? { target: 30, limit: 30 } : undefined,
    scene: [],
    callbacks: {
      postBoot: (game) => game.scene.add('battle', BattleScene, true, { model, combat }),
    },
  });

  // progress made while the app was closed; the moon gift rides along in that screen
  if (!runOffline(model.s.lastSeen, Date.now()) && moonReady(model)) ui.showMoon();
  model.save();

  // progress made while the app was in the background (browser pauses the game loop)
  // reminders are only scheduled while the app is closed; opening it clears them
  void cancelAll();
  if (settings.notifications) void askPermission();
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      model.save();
      void scheduleAway(model);
    } else if (hiddenAt) {
      void cancelAll();
      if (!runOffline(hiddenAt, Date.now()) && moonReady(model)) ui.showMoon();
      hiddenAt = 0;
    }
  });
  window.addEventListener('pagehide', () => model.save());
  if (Capacitor.isNativePlatform()) {
    // the app can be swiped away without a visibility change: save and schedule on pause too
    void App.addListener('pause', () => {
      model.save();
      void scheduleAway(model);
    });
  }
  setInterval(() => model.save(), B.autosaveSeconds * 1000);
}

const directToIntro = sessionStorage.getItem(NEW_GAME_FLAG) === '1';
sessionStorage.removeItem(NEW_GAME_FLAG);

new StartScreen(model, {
  hasSave: hasSave(),
  onContinue: startGame,
  onNewGame: () => {
    sessionStorage.setItem(NEW_GAME_FLAG, '1');
    resetSave();
  },
  onFinishNewGame: startGame,
  onResetSave: resetSave,
}).show(directToIntro);
