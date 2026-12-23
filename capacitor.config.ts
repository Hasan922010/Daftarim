import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'uz.daftarim.app',
  appName: 'Daftarim',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
