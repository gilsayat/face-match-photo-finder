import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const requiredIcons = [
  'public/app-icon.png',
  'public/apple-touch-icon.png',
  'public/pwa-192x192.png',
  'public/pwa-512x512.png',
  'public/pwa-maskable-512x512.png',
  'src-tauri/icons/32x32.png',
  'src-tauri/icons/128x128.png',
  'src-tauri/icons/icon.png',
  'src-tauri/icons/icon.ico',
];

const missing = requiredIcons.filter(
  (relPath) => !fs.existsSync(path.join(rootDir, relPath))
);

if (missing.length > 0) {
  console.error('Missing required Focal Match icon assets:', missing.join(', '));
  process.exit(1);
}

console.log('Verified custom Focal Match icons in public/ and src-tauri/icons/');
