import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' || window.location.protocol === 'http:')
) {
  const isCapacitorNative = Boolean(
    (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
  );

  if (import.meta.env.PROD && !isCapacitorNative) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js')
        .then((registration) => registration.update().catch(() => undefined))
        .catch(() => {
          // Ignore service worker registration errors in unsupported contexts
        });
    });
  } else {
    // Unregister any stale SW and purge legacy app-shell caches in dev / Capacitor native
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
      .catch(() => undefined);

    if ('caches' in window) {
      window.caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => key.startsWith('fait2spee-app-'))
              .map((key) => window.caches.delete(key)),
          ),
        )
        .catch(() => undefined);
    }
  }
}
