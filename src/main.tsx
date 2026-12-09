import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register offline Service Worker only in web/PWA mode.
// Skip and clean up any stale SW inside Tauri/Electron desktop runtimes so nothing
// intercepts local bundled model fetches on tauri.localhost or file://.
if (typeof window !== 'undefined') {
  const isTauri =
    '__TAURI__' in window ||
    '__TAURI_INTERNALS__' in window ||
    window.location.hostname === 'tauri.localhost';
  const isFileProtocol = window.location.protocol === 'file:';

  if (isTauri || isFileProtocol) {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          for (const reg of regs) {
            void reg.unregister();
          }
        })
        .catch(() => {
          // Ignore SW cleanup errors in desktop webviews
        });
    }
  } else {
    registerSW({immediate: true});
  }
}

createRoot(document.getElementById('root')!).render(<App />);
