// Generates subject-centered, highlight-ringed per-person photo collages into
// assets/hero-foundry/private/friends-batch-1/ (always baking EXIF rotation BEFORE measuring bounds!).
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const DESK = 'C:/Users/grtaylor/Desktop';
const RAW = path.join(ROOT, 'assets', 'hero-foundry', 'private', 'friends-batch-1', 'raw');
const OUT = path.join(ROOT, 'assets', 'hero-foundry', 'private', 'friends-batch-1');
fs.mkdirSync(OUT, { recursive: true });

const srcOf = (name) => /\.HEIC$/i.test(name) ? path.join(RAW, name.replace(/\.HEIC$/i, '.jpg')) : path.join(DESK, name);

// Format: [filename, caption, fx, fy, faceR, span]
// fx, fy = subject face center in [0..1] post-EXIF-rotation coordinates
const GROUPS = {
  person_1: [
    ['IMG_1188.JPG', 'Texas St Jersey', 0.22, 0.33, 0.14, 0.62],
    ['IMG_5769.JPG', 'Grey Tee & Shades', 0.26, 0.61, 0.15, 0.62],
    ['IMG_5822.JPG', 'Hoodie & Cap', 0.18, 0.58, 0.15, 0.62],
    ['DSCN2280.JPG', 'Blue Ski Parka', 0.23, 0.33, 0.08, 0.46],
    ['IMG_2564.HEIC', 'Teal Striped Polo', 0.73, 0.37, 0.07, 0.48],
    ['IMG_2936.HEIC', 'Texas St & Cap', 0.84, 0.43, 0.055, 0.42],
    ['IMG_1946.JPG', 'Orange Beach Tee', 0.67, 0.61, 0.14, 0.62],
    ['DSCF2694.JPG', 'Blue Button-Down', 0.60, 0.33, 0.05, 0.42],
    ['McCarty Wedding 112.JPG', 'Charcoal Tux', 0.79, 0.30, 0.06, 0.42],
  ],
  person_2: [
    ['DSCN2280.JPG', 'Grey Ski & Beanie', 0.35, 0.40, 0.07, 0.42],
    ['DSCN2351.JPG', 'H2O Tee & Boots', 0.27, 0.31, 0.10, 0.58],
    ['IMG_5769.JPG', 'White Tee & Cap', 0.73, 0.53, 0.055, 0.40],
    ['IMG_5822.JPG', 'Dark Zip & Cap', 0.58, 0.51, 0.045, 0.36],
    ['IMG_2705.HEIC', 'Grey Hoodie', 0.35, 0.48, 0.045, 0.38],
    ['IMG_2732.HEIC', 'Grey Puffer & Cap', 0.45, 0.45, 0.045, 0.38],
    ['IMG_2936.HEIC', 'Blue Patterned', 0.66, 0.45, 0.05, 0.38],
    ['IMG_2564.HEIC', 'Olive Jacket & Cap', 0.22, 0.42, 0.06, 0.46],
    ['McCarty Wedding 112.JPG', 'Charcoal Tux', 0.24, 0.34, 0.06, 0.42],
  ],
  person_3: [
    ['DSCN2280.JPG', 'White/Black Camo Ski', 0.54, 0.32, 0.07, 0.46],
    ['DSCN2351.JPG', 'Camo Ski & Beanie', 0.64, 0.27, 0.10, 0.55],
    ['IMG_1946.JPG', 'Red Bazinga Tee', 0.44, 0.54, 0.11, 0.58],
    ['IMG_1959.JPG', 'Navy Henley', 0.40, 0.33, 0.09, 0.54],
    ['DSCF2694.JPG', 'Striped Tee & Jeans', 0.69, 0.35, 0.05, 0.42],
    ['IMG_2705.HEIC', 'Navy Fleece', 0.69, 0.43, 0.05, 0.38],
    ['IMG_2732.HEIC', 'Mountain Fleece', 0.29, 0.40, 0.05, 0.38],
    ['IMG_2936.HEIC', 'Sky Tee & Khakis', 0.34, 0.42, 0.05, 0.40],
    ['McCarty Wedding 124.JPG', 'Charcoal Tux', 0.60, 0.25, 0.06, 0.42],
  ],
  person_4: [
    ['IMG_5822.JPG', 'Green Plaid Flannel', 0.50, 0.47, 0.05, 0.40],
    ['DSCN2280.JPG', 'Black/Grey Ski', 0.69, 0.36, 0.07, 0.44],
    ['DSCN2351.JPG', 'Knit Beanie', 0.43, 0.23, 0.09, 0.48],
    ['IMG_5769.JPG', 'Sky Tee & Cap', 0.47, 0.46, 0.05, 0.36],
    ['IMG_1188.JPG', 'Black/Blue Zip', 0.49, 0.46, 0.13, 0.56],
    ['IMG_2705.HEIC', 'Quilted Vest', 0.84, 0.44, 0.05, 0.40],
    ['IMG_2732.HEIC', 'Dark Bomber & Cap', 0.12, 0.43, 0.05, 0.40],
    ['IMG_2764.HEIC', 'Dark Bomber & Jeans', 0.88, 0.43, 0.05, 0.40],
    ['IMG_2936.HEIC', 'Olive Henley & Cap', 0.50, 0.44, 0.05, 0.40],
  ],
  person_5: [
    ['IMG_5769.JPG', 'Safari Sunhat', 0.55, 0.52, 0.055, 0.40],
    ['IMG_5822.JPG', 'Bright Orange Shell', 0.79, 0.44, 0.05, 0.42],
    ['IMG_2718.HEIC', 'Black Bucket Hat', 0.52, 0.32, 0.10, 0.70],
    ['IMG_1081.HEIC', 'Coral Polo', 0.50, 0.32, 0.10, 0.72],
    ['IMG_2732.HEIC', 'Orange Rain Jacket', 0.66, 0.44, 0.05, 0.40],
    ['IMG_2764.HEIC', 'Orange Jacket', 0.32, 0.44, 0.05, 0.40],
    ['IMG_2705.HEIC', 'Dark Shell & Khakis', 0.51, 0.46, 0.045, 0.38],
    ['IMG_2936.HEIC', 'Grey Tee & Jeans', 0.13, 0.43, 0.05, 0.40],
    ['McCarty Wedding 039.JPG', 'Wedding Suit', 0.73, 0.34, 0.07, 0.46],
  ],
  person_6: [
    ['IMG_5769.JPG', 'Maroon V-Neck & Sling', 0.63, 0.43, 0.05, 0.38],
    ['IMG_5822.JPG', 'Grey Zip & Blue Collar', 0.66, 0.44, 0.05, 0.40],
    ['IMG_2564.HEIC', 'Slate Polo & Shades', 0.47, 0.38, 0.06, 0.46],
    ['IMG_8324.PNG', 'Warm Smile', 0.21, 0.36, 0.14, 0.58],
    ['McCarty Wedding 039.JPG', 'Groom White Bow Tie', 0.38, 0.29, 0.07, 0.46],
    ['McCarty Wedding 124.JPG', 'Groom Tux', 0.43, 0.27, 0.06, 0.44],
  ],
  person_7: [
    ['DSCF2694.JPG', 'White Tee & Bowling Shoes', 0.51, 0.33, 0.05, 0.44],
  ],
  person_8: [
    ['DSCN2280.JPG', 'Hot Pink Ski Parka', 0.80, 0.41, 0.07, 0.46],
  ],
  person_9: [
    ['IMG_1188.JPG', 'Auburn Bob & Clear Glasses', 0.76, 0.64, 0.14, 0.56],
    ['IMG_8324.PNG', 'Auburn Bob & Smile', 0.80, 0.37, 0.13, 0.58],
  ],
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rotCache = new Map();

async function getRotated(p) {
  if (!rotCache.has(p)) {
    const buf = await sharp(p).rotate().toBuffer();
    const meta = await sharp(buf).metadata();
    rotCache.set(p, { buf, w: meta.width, h: meta.height });
  }
  return rotCache.get(p);
}

const TILES_DIR = path.join(OUT, 'tiles');
fs.mkdirSync(TILES_DIR, { recursive: true });
const LIB_PATH = path.join(ROOT, 'assets', 'hero-foundry', 'library.json');
const lib = fs.existsSync(LIB_PATH) ? JSON.parse(fs.readFileSync(LIB_PATH, 'utf8')) : null;

for (const [pid, shots] of Object.entries(GROUPS)) {
  const cols = shots.length <= 2 ? shots.length : 3;
  const rows = Math.ceil(shots.length / cols);
  const T = 320;
  const tiles = [];
  const shotMeta = [];

  for (let i = 0; i < shots.length; i++) {
    const [fname, caption, fx, fy, faceR, span] = shots[i];
    const p = srcOf(fname);
    if (!fs.existsSync(p)) { console.log('MISSING', p); continue; }
    const { buf, w, h } = await getRotated(p);

    const side = Math.max(80, Math.min(w, h, Math.round(Math.max(w, h) * span)));
    const fpx = fx * w, fpy = fy * h;
    let left = Math.round(fpx - side * 0.50);
    let top = Math.round(fpy - side * 0.34);
    left = Math.max(0, Math.min(w - side, left));
    top = Math.max(0, Math.min(h - side, top));

    const cropped = await sharp(buf)
      .extract({ left, top, width: side, height: side })
      .resize(T, T)
      .jpeg({ quality: 88 })
      .toBuffer();

    const cx = Math.round(((fpx - left) / side) * T);
    const cy = Math.round(((fpy - top) / side) * T);
    const rad = Math.max(26, Math.min(72, Math.round(((faceR * w) / side) * T * 1.18)));

    const overlay = Buffer.from(`<svg width="${T}" height="${T}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${cx}" cy="${cy}" r="${rad + 3}" fill="none" stroke="rgba(0,0,0,0.68)" stroke-width="6"/>
      <circle cx="${cx}" cy="${cy}" r="${rad}" fill="none" stroke="#22d3ee" stroke-width="3.5"/>
      <circle cx="${cx}" cy="${cy}" r="${rad + 6}" fill="none" stroke="rgba(34,211,238,0.45)" stroke-width="2" stroke-dasharray="7 5"/>
      <rect x="0" y="${T - 42}" width="${T}" height="42" fill="rgba(10,16,30,0.84)"/>
      <text x="8" y="${T - 25}" font-family="Arial" font-size="12" font-weight="bold" fill="#38bdf8">${esc(fname)}</text>
      <text x="8" y="${T - 8}" font-family="Arial" font-size="13" font-weight="bold" fill="#ffffff">${esc(caption)}</text>
    </svg>`);

    const cell = await sharp(cropped).composite([{ input: overlay, left: 0, top: 0 }]).jpeg({ quality: 88 }).toBuffer();
    const tid = `${pid}_${String(i + 1).padStart(2, '0')}`;
    fs.writeFileSync(path.join(TILES_DIR, `${tid}.jpg`), cell);
    shotMeta.push({ id: tid, file: fname, caption, img: `/assets/hero-foundry/private/friends-batch-1/tiles/${tid}.jpg` });
    tiles.push({ input: cell, left: (i % cols) * T, top: Math.floor(i / cols) * T });
  }

  const dst = path.join(OUT, `${pid}_collage.jpg`);
  await sharp({ create: { width: cols * T, height: rows * T, channels: 4, background: { r: 15, g: 23, b: 42, alpha: 1 } } })
    .composite(tiles)
    .jpeg({ quality: 88 })
    .toFile(dst);
  if (lib) {
    const entry = (lib.intake || []).find((x) => x.id === pid);
    if (entry) {
      entry.shots = shotMeta;
      entry.photoCount = shotMeta.length;
    }
  }
  console.log('COLLAGE', pid, `${shotMeta.length} tiles ->`, dst);
}

if (lib) {
  lib.updatedAt = new Date().toISOString();
  fs.writeFileSync(LIB_PATH, JSON.stringify(lib, null, 2));
  console.log('UPDATED library.json with individual interactive tiles!');
}
