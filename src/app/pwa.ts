import { Capacitor } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';

export function registerPwa() {
  if (typeof window === 'undefined') return;
  if (Capacitor.isNativePlatform()) return;
  registerSW({
    immediate: true,
    onOfflineReady() {
      // Offline cache is ready; no blocking UI needed.
    },
  });
}
