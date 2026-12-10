// Biometric face detector + 128-D face recognition clusterer using @vladmandic/face-api inside headless Edge!
// Serves local photos + face-api model weights on a temporary localhost port, detects ALL faces with exact boxes,
// extracts 128-D descriptors, matches/clusters them into person groups, and writes biometric_faces.json!
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { chromium } from 'playwright-core';

const ROOT = 'V:/repo/laser-league';
const DESK = 'C:/Users/grtaylor/Desktop';
const RAW = path.join(ROOT, 'assets/hero-foundry/private/friends-batch-1/raw');
const NORM = path.join(ROOT, 'assets/hero-foundry/private/friends-batch-1/norm');
const MODEL_DIR = path.join(ROOT, '.dbg/face_tool/node_modules/@vladmandic/face-api/model');
const DIST_JS = path.join(ROOT, '.dbg/face_tool/node_modules/@vladmandic/face-api/dist/face-api.js');
fs.mkdirSync(NORM, { recursive: true });

const FILES = [
  'DSCN2280.JPG','DSCN2351.JPG','IMG_5769.JPG','IMG_5822.JPG','DSCF2694.JPG','IMG_1188.JPG',
  'IMG_1946.JPG','IMG_1959.JPG','IMG_7514.JPG','IMG_8324.PNG',
  'McCarty Wedding 039.JPG','McCarty Wedding 112.JPG','McCarty Wedding 124.JPG',
  'IMG_2564.HEIC','IMG_2705.HEIC','IMG_2718.HEIC','IMG_2732.HEIC','IMG_2760.HEIC','IMG_2764.HEIC','IMG_2936.HEIC','IMG_1081.HEIC','IMG_1930.HEIC'
];

// Step 1: Bake EXIF rotation & save clean <=1400px JPEGs in private/norm/ so every detector & cropper shares 1 exact coordinate space!
const metaList = [];
for (const fn of FILES) {
  const src = /\.HEIC$/i.test(fn) ? path.join(RAW, fn.replace(/\.HEIC$/i, '.jpg')) : path.join(DESK, fn);
  if (!fs.existsSync(src)) { console.log('MISSING', src); continue; }
  const outName = fn.replace(/\.[^.]+$/, '.jpg');
  const dst = path.join(NORM, outName);
  const buf = await sharp(src).rotate().resize(1400, 1400, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
  const m = await sharp(buf).metadata();
  fs.writeFileSync(dst, buf);
  metaList.push({ file: fn, norm: outName, w: m.width, h: m.height });
}
console.log('Normalized', metaList.length, 'EXIF-baked photos');

// Step 2: Tiny ephemeral HTTP server for headless Edge to run face-api.js
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end('<!doctype html><html><body><script src="/face-api.js"></script></body></html>');
  }
  if (u === '/face-api.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    return res.end(fs.readFileSync(DIST_JS));
  }
  if (u.startsWith('/model/')) {
    const fp = path.join(MODEL_DIR, u.slice(7));
    if (fs.existsSync(fp)) { res.writeHead(200); return res.end(fs.readFileSync(fp)); }
  }
  if (u.startsWith('/img/')) {
    const fp = path.join(NORM, u.slice(5));
    if (fs.existsSync(fp)) { res.writeHead(200, { 'Content-Type': 'image/jpeg' }); return res.end(fs.readFileSync(fp)); }
  }
  res.writeHead(404); res.end('404');
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;

const browser = await chromium.launch({ headless: true, channel: 'msedge' });
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${port}/`);
await page.evaluate(async () => {
  await faceapi.nets.ssdMobilenetv1.loadFromUri('/model');
  await faceapi.nets.faceLandmark68Net.loadFromUri('/model');
  await faceapi.nets.faceRecognitionNet.loadFromUri('/model');
});

const allDetections = [];
for (const item of metaList) {
  const dets = await page.evaluate(async (url) => {
    const img = new Image();
    img.src = url;
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
    const opts = new faceapi.SsdMobilenetv1Options({ minConfidence: 0.42 });
    const res = await faceapi.detectAllFaces(img, opts).withFaceLandmarks().withFaceDescriptors();
    return res.map((d) => ({
      score: +d.detection.score.toFixed(3),
      x: Math.round(d.detection.box.x),
      y: Math.round(d.detection.box.y),
      w: Math.round(d.detection.box.width),
      h: Math.round(d.detection.box.height),
      desc: Array.from(d.descriptor),
    }));
  }, `/img/${encodeURIComponent(item.norm)}`);
  // Filter tiny background spectators (< 3.5% of image width) and sort left-to-right
  const kept = dets.filter((d) => d.w / item.w >= 0.032).sort((a, b) => a.x - b.x);
  console.log(`${item.file.padEnd(26)} ${item.w}x${item.h}  faces=${kept.length}`);
  allDetections.push({ ...item, faces: kept });
}

await browser.close();
srv.close();

// Step 3: Biometric clustering seeded from the 6 verified ground-truth photos we actually saw!
const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); };

// Ground-truth anchor indices (left-to-right sorted faces in photos we directly inspected!)
const ANCHORS = {
  'DSCN2280.JPG': ['person_1', 'person_2', 'person_3', 'person_4', 'person_8'],
  'DSCN2351.JPG': ['person_2', 'person_4', 'person_3'],
  'IMG_5769.JPG': ['person_1', 'person_4', 'person_5', 'person_6', 'person_2'],
  'IMG_5822.JPG': ['person_1', 'person_4', 'person_2', 'person_6', 'person_5'],
  'DSCF2694.JPG': ['person_7', 'person_1', 'person_3'],
  'IMG_1188.JPG': ['person_1', 'person_4', 'person_9'],
};

const clusters = new Map(); // pid -> [desc, ...]
const assigned = []; // { pid, file, norm, imgW, imgH, box, score, dist, method }

// Pass 1: Seed ground-truth anchors where face count matches exactly
for (const photo of allDetections) {
  const anc = ANCHORS[photo.file];
  if (anc && photo.faces.length === anc.length) {
    photo.faces.forEach((f, i) => {
      const pid = anc[i];
      if (!clusters.has(pid)) clusters.set(pid, []);
      clusters.get(pid).push(f.desc);
      f._pid = pid;
      f._dist = 0;
      f._method = 'anchor';
    });
  }
}

// Pass 2: Match every remaining face to closest biometric cluster (distance < 0.56); otherwise form new clusters!
let nextNew = 10;
const unmatched = [];
for (const photo of allDetections) {
  for (const f of photo.faces) {
    if (f._pid) continue;
    let bestPid = null, bestD = 999;
    for (const [pid, descs] of clusters.entries()) {
      // Average of top-2 closest descriptors in cluster (handles glasses/beards/age!)
      const ds = descs.map((d) => dist(f.desc, d)).sort((a, b) => a - b);
      const score = ds.length >= 2 ? (ds[0] * 0.65 + ds[1] * 0.35) : ds[0];
      if (score < bestD) { bestD = score; bestPid = pid; }
    }
    if (bestD < 0.58) {
      f._pid = bestPid;
      f._dist = +bestD.toFixed(3);
      f._method = 'biometric';
      if (bestD < 0.46) clusters.get(bestPid).push(f.desc); // strengthen confident prototypes
    } else {
      unmatched.push({ photo, f, bestPid, bestD: +bestD.toFixed(3) });
    }
  }
}

// Pass 3: Cluster remaining unmatched faces among themselves (threshold 0.54)
for (const u of unmatched) {
  let matchedNew = null, bestD = 999;
  for (const [pid, descs] of clusters.entries()) {
    if (!pid.startsWith('person_1') || pid === 'person_1') continue; // only new >= 10
    const d0 = Math.min(...descs.map((d) => dist(u.f.desc, d)));
    if (d0 < bestD) { bestD = d0; matchedNew = pid; }
  }
  if (bestD < 0.54) {
    u.f._pid = matchedNew;
    u.f._dist = +bestD.toFixed(3);
    u.f._method = 'new_cluster';
    clusters.get(matchedNew).push(u.f.desc);
  } else {
    const pid = `person_${nextNew++}`;
    clusters.set(pid, [u.f.desc]);
    u.f._pid = pid;
    u.f._dist = u.bestD;
    u.f._method = 'new_person';
  }
}

const out = allDetections.map((p) => ({
  file: p.file, norm: p.norm, w: p.w, h: p.h,
  faces: p.faces.map(({ desc, ...rest }) => rest),
}));
const outPath = path.join(ROOT, 'assets/hero-foundry/private/friends-batch-1/biometric_faces.json');
fs.writeFileSync(outPath, JSON.stringify(out, null, 2));

// Summary per person
const byP = {};
for (const p of out) for (const f of p.faces) { (byP[f._pid] ||= []).push(`${p.file}(${f._method}:${f._dist})`); }
console.log('\n=== BIOMETRIC GROUPING SUMMARY ===');
for (const pid of Object.keys(byP).sort((a, b) => Number(a.split('_')[1]) - Number(b.split('_')[1]))) {
  console.log(`${pid.padEnd(10)} (${String(byP[pid].length).padStart(2)} faces): ${byP[pid].join(', ')}`);
}
