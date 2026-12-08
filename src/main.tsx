import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register offline Service Worker for PWA caching (skipped gracefully in Electron file:// mode)
if (typeof window !== 'undefined' && window.location.protocol !== 'file:') {
  registerSW({immediate: true});
}

createRoot(document.getElementById('root')!).render(<App />);
