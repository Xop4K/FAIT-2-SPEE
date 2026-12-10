import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fait2spee.app',
  appName: 'FAIT 2 SPEE',
  webDir: 'dist',
  backgroundColor: '#0B0B0F',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#0B0B0F',
  },
};

export default config;
