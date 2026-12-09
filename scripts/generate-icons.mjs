import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '..', 'public');

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderFocalIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const bg = [11, 12, 14]; // #0B0C0E
  const border = [39, 44, 54]; // #272C36
  const amber = [229, 169, 60]; // #E5A93C
  const ink = [243, 244, 246]; // #F3F4F6

  const scale = maskable ? 0.72 : 0.88;
  const cx = size / 2;
  const cy = size / 2;
  const half = (size * scale) / 2;

  const setPixel = (x, y, [r, g, b], a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = (y * size + x) * 4;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = a;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      setPixel(x, y, bg, 255);
    }
  }

  const drawRect = (x0, y0, x1, y1, color) => {
    const ix0 = Math.max(0, Math.floor(x0));
    const iy0 = Math.max(0, Math.floor(y0));
    const ix1 = Math.min(size - 1, Math.ceil(x1));
    const iy1 = Math.min(size - 1, Math.ceil(y1));
    for (let y = iy0; y <= iy1; y++) {
      for (let x = ix0; x <= ix1; x++) {
        setPixel(x, y, color, 255);
      }
    }
  };

  const drawRing = (rx, ry, radius, thickness, color, minY = -Infinity, maxY = Infinity) => {
    const rOuter = radius + thickness / 2;
    const rInner = Math.max(0, radius - thickness / 2);
    const x0 = Math.max(0, Math.floor(rx - rOuter - 1));
    const x1 = Math.min(size - 1, Math.ceil(rx + rOuter + 1));
    const y0 = Math.max(0, Math.floor(Math.max(minY, ry - rOuter - 1)));
    const y1 = Math.min(size - 1, Math.ceil(Math.min(maxY, ry + rOuter + 1)));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x - rx, y - ry);
        if (d >= rInner && d <= rOuter) {
          setPixel(x, y, color, 255);
        }
      }
    }
  };

  const drawFilledCircle = (rx, ry, radius, color) => {
    const x0 = Math.max(0, Math.floor(rx - radius));
    const x1 = Math.min(size - 1, Math.ceil(rx + radius));
    const y0 = Math.max(0, Math.floor(ry - radius));
    const y1 = Math.min(size - 1, Math.ceil(ry + radius));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (Math.hypot(x - rx, y - ry) <= radius) {
          setPixel(x, y, color, 255);
        }
      }
    }
  };

  // Subtle outer frame for non-maskable icons
  if (!maskable) {
    const pad = Math.round(size * 0.045);
    const stroke = Math.max(2, Math.round(size * 0.015));
    drawRect(pad, pad, size - pad, pad + stroke, border);
    drawRect(pad, size - pad - stroke, size - pad, size - pad, border);
    drawRect(pad, pad, pad + stroke, size - pad, border);
    drawRect(size - pad - stroke, pad, size - pad, size - pad, border);
  }

  // Amber viewfinder corner brackets inside safe zone
  const left = cx - half * 0.72;
  const right = cx + half * 0.72;
  const top = cy - half * 0.72;
  const bottom = cy + half * 0.72;
  const arm = half * 0.34;
  const thick = Math.max(4, Math.round(size * 0.042 * scale));

  // Top-left
  drawRect(left, top, left + arm, top + thick, amber);
  drawRect(left, top, left + thick, top + arm, amber);
  // Top-right
  drawRect(right - arm, top, right, top + thick, amber);
  drawRect(right - thick, top, right, top + arm, amber);
  // Bottom-left
  drawRect(left, bottom - thick, left + arm, bottom, amber);
  drawRect(left, bottom - arm, left + thick, bottom, amber);
  // Bottom-right
  drawRect(right - arm, bottom - thick, right, bottom, amber);
  drawRect(right - thick, bottom - arm, right, bottom, amber);

  // Portrait focal ring + shoulders arc
  const ringThick = Math.max(4, Math.round(size * 0.036 * scale));
  drawRing(cx, cy - half * 0.1, half * 0.25, ringThick, ink);
  drawRing(cx, cy + half * 0.56, half * 0.44, ringThick, ink, cy + half * 0.14, bottom - thick * 0.6);
  drawFilledCircle(cx, cy - half * 0.1, Math.max(3, Math.round(size * 0.025 * scale)), amber);

  return encodePNG(size, size, buf);
}

function encodeICO(pngBuffers) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, data } of pngBuffers) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size; // 0 means 256px in ICO spec
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0; // color palette
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // color planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += data.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngBuffers.map((p) => p.data)]);
}

const tauriIconsDir = path.resolve(__dirname, '..', 'src-tauri', 'icons');
fs.mkdirSync(publicDir, { recursive: true });
fs.mkdirSync(tauriIconsDir, { recursive: true });

const png32 = renderFocalIcon(32, false);
const png64 = renderFocalIcon(64, false);
const png128 = renderFocalIcon(128, false);
const png180 = renderFocalIcon(180, false);
const png192 = renderFocalIcon(192, false);
const png256 = renderFocalIcon(256, false);
const png512 = renderFocalIcon(512, false);
const pngMaskable512 = renderFocalIcon(512, true);

fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), png192);
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), png512);
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), pngMaskable512);
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), png180);

const icoBuffer = encodeICO([
  { size: 256, data: png256 },
  { size: 64, data: png64 },
  { size: 32, data: png32 },
]);
fs.writeFileSync(path.join(tauriIconsDir, 'icon.ico'), icoBuffer);
fs.writeFileSync(path.join(tauriIconsDir, 'icon.png'), png512);
fs.writeFileSync(path.join(tauriIconsDir, '128x128.png'), png128);
fs.writeFileSync(path.join(tauriIconsDir, '32x32.png'), png32);

console.log('Generated PWA PNG icons in public/ and Tauri Windows icons in src-tauri/icons/');
