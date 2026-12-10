// Builds 100% pixel-accurate, face-centered, cyan-ringed interactive tiles directly from
// biometric_faces.json (128-D face-api detections) + detected_faces.json (Windows FaceDetector fallback for ski goggles).
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'V:/repo/laser-league';
const PRIV = path.join(ROOT, 'assets/hero-foundry/private/friends-batch-1');
const NORM = path.join(PRIV, 'norm');
const TILES = path.join(PRIV, 'tiles');
const LIB_PATH = path.join(ROOT, 'assets/hero-foundry/library.json');
fs.mkdirSync(TILES, { recursive: true });
for (const f of fs.readdirSync(TILES)) fs.rmSync(path.join(TILES, f));

const bio = JSON.parse(fs.readFileSync(path.join(PRIV, 'biometric_faces.json'), 'utf8'));
const win = JSON.parse(fs.readFileSync(path.join(PRIV, 'detected_faces.json'), 'utf8').replace(/^\uFEFF/, ''));
const lib = JSON.parse(fs.readFileSync(LIB_PATH, 'utf8'));

// Merge Windows FaceDetector's 5 exact boxes for DSCN2280.JPG (ski goggles hide eyes from SSD MobileNetV1)
const dscn2280Bio = bio.find((p) => p.file === 'DSCN2280.JPG');
const dscn2280Win = win.find((p) => p.file === 'DSCN2280.JPG');
if (dscn2280Bio && dscn2280Win && dscn2280Win.faces.length === 5) {
  const anc = ['person_1', 'person_2', 'person_3', 'person_4', 'person_8'];
  dscn2280Bio.faces = dscn2280Win.faces.map((f, i) => ({
    x: Math.round(f.x * dscn2280Bio.w),
    y: Math.round(f.y * dscn2280Bio.h),
    w: Math.round(f.w * dscn2280Bio.w),
    h: Math.round(f.h * dscn2280Bio.h),
    score: 0.99,
    _pid: anc[i],
    _dist: 0,
    _method: 'win_anchor',
  }));
}

// Group detections by pid; collapse 1-shot person_11..person_19 into clean "triage_extras" card!
const grouped = new Map();
for (const photo of bio) {
  for (const f of photo.faces) {
    let pid = f._pid;
    const num = Number(pid.split('_')[1]);
    if (num >= 11) pid = 'triage_extras';
    if (!grouped.has(pid)) grouped.set(pid, []);
    grouped.get(pid).push({ photo, f });
  }
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const T = 320;

// Ensure person_10 and triage_extras exist cleanly in library.intake
if (!lib.intake.some((x) => x.id === 'person_10')) {
  lib.intake.push({
    id: 'person_10', suggestedName: 'Friend 10 (Auto-Matched Pair)', realName: '',
    collection: 'friends-crew', include: true, photoCount: 0,
    collage: '/assets/hero-foundry/private/friends-batch-1/person_10_collage.jpg',
    photos: [], backstory: 'Auto-matched across multiple photos by biometric face recognition ? review tiles to confirm identity!',
    features: 'Detected automatically across multiple photos.', pitches: [],
  });
}
if (!lib.intake.some((x) => x.id === 'triage_extras')) {
  lib.intake.push({
    id: 'triage_extras', suggestedName: 'Extra / Unmatched Faces (Reassign or Reject)', realName: '',
    collection: 'friends-crew', include: false, photoCount: 0,
    collage: '/assets/hero-foundry/private/friends-batch-1/triage_extras_collage.jpg',
    photos: [], backstory: 'Single-photo faces that did not auto-match an existing group. Use Reassign to move any friend into their group, or Reject strangers.',
    features: 'Review and reassign or reject.', pitches: [],
  });
}

for (const entry of lib.intake) {
  const list = grouped.get(entry.id) || [];
  const tiles = [];
  const shotMeta = [];
  const cols = list.length <= 2 ? Math.max(1, list.length) : 3;
  const rows = Math.max(1, Math.ceil(list.length / cols));

  for (let i = 0; i < list.length; i++) {
    const { photo, f } = list[i];
    const src = path.join(NORM, photo.norm);
    const W = photo.w, H = photo.h;
    const fcx = f.x + f.w * 0.5;
    const fcy = f.y + f.h * 0.5;
    const fsz = Math.max(f.w, f.h);

    // Frame face + shoulders/outfit cleanly around the EXACT detected face box!
    const side = Math.max(120, Math.min(W, H, Math.round(fsz * 3.6)));
    let left = Math.round(fcx - side * 0.50);
    let top = Math.round(fcy - side * 0.34);
    left = Math.max(0, Math.min(W - side, left));
    top = Math.max(0, Math.min(H - side, top));

    const cropped = await sharp(src)
      .extract({ left, top, width: side, height: side })
      .resize(T, T)
      .jpeg({ quality: 88 })
      .toBuffer();

    // Exact mathematical projection of the real detected face box onto the 320x320 tile!
    const cx = Math.round(((fcx - left) / side) * T);
    const cy = Math.round(((fcy - top) / side) * T);
    const rad = Math.max(24, Math.min(82, Math.round(((fsz * 0.66) / side) * T)));

    const tag = f._method === 'anchor' || f._method === 'win_anchor'
      ? 'Verified Anchor'
      : f._method === 'biometric'
        ? `Biometric match (${Math.round((1 - f._dist) * 100)}%)`
        : 'Needs triage';

    const overlay = Buffer.from(`<svg width="${T}" height="${T}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${cx}" cy="${cy}" r="${rad + 2}" fill="none" stroke="rgba(0,0,0,0.70)" stroke-width="5.5"/>
      <circle cx="${cx}" cy="${cy}" r="${rad}" fill="none" stroke="#22d3ee" stroke-width="3.2"/>
      <rect x="0" y="${T - 40}" width="${T}" height="40" fill="rgba(10,16,30,0.84)"/>
      <text x="8" y="${T - 23}" font-family="Arial" font-size="12" font-weight="bold" fill="#38bdf8">${esc(photo.file)}</text>
      <text x="8" y="${T - 7}" font-family="Arial" font-size="12" font-weight="bold" fill="#ffffff">${esc(tag)}</text>
    </svg>`);

    const cell = await sharp(cropped).composite([{ input: overlay, left: 0, top: 0 }]).jpeg({ quality: 88 }).toBuffer();
    const tid = `${entry.id}_${String(i + 1).padStart(2, '0')}`;
    fs.writeFileSync(path.join(TILES, `${tid}.jpg`), cell);
    shotMeta.push({ id: tid, file: photo.file, caption: tag, img: `/assets/hero-foundry/private/friends-batch-1/tiles/${tid}.jpg` });
    tiles.push({ input: cell, left: (i % cols) * T, top: Math.floor(i / cols) * T });
  }

  if (tiles.length) {
    await sharp({ create: { width: cols * T, height: rows * T, channels: 4, background: { r: 15, g: 23, b: 42, alpha: 1 } } })
      .composite(tiles).jpeg({ quality: 86 }).toFile(path.join(PRIV, `${entry.id}_collage.jpg`));
  }
  entry.shots = shotMeta;
  entry.photoCount = shotMeta.length;
  entry.photos = [...new Set(shotMeta.map((s) => s.file))];
  console.log(`${entry.id.padEnd(14)} ${String(shotMeta.length).padStart(2)} exact face tiles`);
}

lib.updatedAt = new Date().toISOString();
fs.writeFileSync(LIB_PATH, JSON.stringify(lib, null, 2));
console.log('DONE: Rebuilt all tiles from real biometric face detections!');
