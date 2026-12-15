import type { CapacitorConfig } from '@capacitor/cli';

// App id is a placeholder until the game has its final name (it cannot change after a store release).
const config: CapacitorConfig = {
  appId: 'app.dreamwalkers.idle',
  appName: 'Dreamwalkers',
  webDir: 'dist',
  android: { backgroundColor: '#22143b' },
  plugins: {
    LocalNotifications: { iconColor: '#a59ff6' },
  },
};

export default config;
