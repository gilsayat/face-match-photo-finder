# PhotoLab Focal Match v1.0

Offline desktop facial recognition photo finder built for **Pixels Photolab**. Drop a reference photo, pick which detected face(s) to track, and select any folder to recursively scan all nested subfolders completely offline—with live 40%–100% accuracy tuning, thumbnail and list views, full-resolution lightbox previews, path copying, and ZIP export.

## Export Windows Portable `.exe` via GitHub (Recommended)

This repository includes a ready-to-run GitHub Actions workflow (`.github/workflows/build-portable-exe.yml`) configured for **maximum compression**, **single-locale stripping**, and **zero bundled `node_modules`** to keep the portable `.exe` as compact as possible.

1. Push this repository to GitHub.
2. Open the **Actions** tab in your GitHub repository.
3. Click **Build Windows Portable EXE** → **Run workflow**.
4. Download `PhotoLab-Focal-Match-v1.0-Portable.exe` from the completed run's **Artifacts** (or push a version tag like `git tag v1.0.0 && git push origin v1.0.0` to publish it automatically under **Releases**).

## Build Windows Portable `.exe` Locally

```bash
npm install
npm install --no-save electron electron-builder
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

All neural models (`SSD MobileNet V1`, 68-point facial landmark geometry validation, and `ResNet-34` 128-d face embeddings) are bundled locally inside the app. Photos and face descriptors never leave your machine.

---
*Created by Gil Sayat*
