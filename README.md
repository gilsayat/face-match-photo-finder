# PhotoLab Focal Match v1.0

Offline Windows desktop facial recognition photo finder built for **Pixels Photolab**. Upload or paste (`Ctrl+V`) one reference photo, select a single face, choose any local folder on your drive (`C:`, `D:`, or USB), and recursively search all nested subfolders completely offline—with strict precision categorization (High Confidence 75+, Review Required 60–74, No Match), outlined matching faces, readable full file paths, SHA-256 embedding caching, and CSV/JSON/ZIP export.

## Export Lightweight Windows Portable `.exe` (~17 MB) via GitHub

This repository uses **Tauri v2** (with Windows 10/11's built-in **Microsoft Edge WebView2** runtime instead of bundling Chromium) to produce a single standalone portable Windows `.exe` weighing only **~16–18 MB total**—including all 6 offline facial recognition model weights embedded inside.

### How to get your `.exe`:
1. **Push to `main`** (automatic): Every push to `main` builds `PhotoLab-Focal-Match-v1.0-Portable.exe`. Open your repository's **Actions** tab, click the latest **Build Windows Portable EXE** run, and download `PhotoLab-Focal-Match-v1.0-Portable` under **Artifacts**.
2. **Manual run anytime**: In the **Actions** tab, select **Build Windows Portable EXE** → **Run workflow**.
3. **GitHub Release (optional)**: Push a version tag (`git tag v1.0.0 && git push origin v1.0.0`) to automatically attach `PhotoLab-Focal-Match-v1.0-Portable.exe` to your repository's **Releases** page.

## Build Windows Portable `.exe` Locally

Requires Node.js 22+ and Rust stable (`rustup`):

```bash
npm install --legacy-peer-deps
npm run build:exe
```

Output: `src-tauri/target/release/photolab-focal-match.exe` (rename to `PhotoLab-Focal-Match-v1.0-Portable.exe` if desired).

## Run Locally in Development

```bash
npm install --legacy-peer-deps
npm run sync-models
npm run dev
```

## Privacy & Offline Execution

All facial recognition models (`SSD MobileNet V1`, 68-point facial landmark aligner, and `ResNet-34` 128-d embeddings) are embedded directly inside the portable `.exe`. Original photographs are opened strictly read-only and never leave your Windows computer.

---
*Created by Gil Sayat*
