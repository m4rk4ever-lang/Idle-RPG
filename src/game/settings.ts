// Device settings: kept apart from the save, so a new game or an imported save keeps them.
const KEY = 'dreamwalkers.settings.v1';

export interface Settings {
  music: number; // 0..1
  sfx: number; // 0..1
  notifications: boolean;
  reduceMotion: boolean; // no screen shake, softer effects
  batterySaver: boolean; // 30 fps
}

const DEFAULTS: Settings = { music: 0.6, sfx: 0.8, notifications: true, reduceMotion: false, batterySaver: false };

export const settings: Settings = load();

function load(): Settings {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // storage unavailable: settings last for this session only
  }
}
