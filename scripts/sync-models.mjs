import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const sourceDir = path.join(rootDir, 'node_modules', '@vladmandic', 'face-api', 'model');
const targetDir = path.join(rootDir, 'public', 'models');

const REQUIRED_MODEL_FILES = [
  'ssd_mobilenetv1_model.bin',
  'ssd_mobilenetv1_model-weights_manifest.json',
  'face_landmark_68_model.bin',
  'face_landmark_68_model-weights_manifest.json',
  'face_recognition_model.bin',
  'face_recognition_model-weights_manifest.json',
];

if (!fs.existsSync(sourceDir)) {
  console.error('Model source directory not found. Run npm install first.');
  process.exit(1);
}

fs.mkdirSync(targetDir, { recursive: true });

for (const filename of REQUIRED_MODEL_FILES) {
  const src = path.join(sourceDir, filename);
  const dst = path.join(targetDir, filename);
  if (!fs.existsSync(src)) {
    console.error(`Missing required model weight file: ${src}`);
    process.exit(1);
  }
  fs.copyFileSync(src, dst);
}

console.log(`Synced ${REQUIRED_MODEL_FILES.length} offline facial recognition model files to public/models/`);
