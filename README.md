# PhotoLab Focal Match v1.0

Offline Windows desktop facial recognition photo finder built for **Pixels Photolab**. Upload one reference photo, select a single face, choose any local folder on your drive (`C:`, `D:`, or USB), and recursively search all nested subfolders completely offline—with strict precision categorization (High Confidence 75+, Review Required 60–74, No Match), outlined matching faces, readable full file paths, SHA-256 embedding caching, and CSV/JSON/ZIP export.

## Export Windows Portable `.exe` via GitHub (Automatic)

This repository includes `.github/workflows/build-portable-exe.yml`, configured for a single smallest-size Windows x64 portable executable (`PhotoLab-Focal-Match-v1.0-Portable.exe`) with **maximum compression**, **en-US locale stripping**, **native Windows `.ico` icon**, and **zero bundled `node_modules`**.

### How to get your `.exe`:
1. **Push to `main`** (automatic): Every push to `main` automatically builds the `.exe`. Open your repository's **Actions** tab, click the latest **Build Windows Portable EXE** run, and download `PhotoLab-Focal-Match-v1.0-Portable` under **Artifacts**.
2. **Manual run anytime**: In the **Actions** tab, select **Build Windows Portable EXE** → **Run workflow**.
3. **GitHub Release (optional)**: Push a version tag (`git tag v1.0.0 && git push origin v1.0.0`) to automatically attach `PhotoLab-Focal-Match-v1.0-Portable.exe` to your repository's **Releases** page.

## Build Windows Portable `.exe` Locally

```bash
npm install
npm install --save-dev electron@35 electron-builder@25
npm run build:exe
```

Output: `release/PhotoLab-Focal-Match-v1.0-Portable.exe`

## Run Locally in Development

```bash
npm install
npm run sync-models
npm run dev
```

## Privacy & Offline Execution

All facial recognition models (`SSD MobileNet V1`, 68-point facial landmark aligner, and `ResNet-34` 128-d embeddings) are bundled locally inside the portable `.exe`. Original photographs are opened strictly read-only and never leave your Windows computer.

---
*Created by Gil Sayat*
