// Robot options gallery: one shared WebGL renderer draws every card's viewport with scissor rects (cheap); plain DOM for everything else.
import * as THREE from 'three';
import { OPTIONS } from './_registry.gen.js';
import { SKINS } from '../../shared/skins.js';
import { CLASSES } from '../../shared/classes.js';

const $ = (s) => document.querySelector(s);
const TEAMS = ['#39e6ff', '#ff3df0'];
const POSES = [['idle', 'Idle'], ['run', 'Run'], ['dash', 'Dash'], ['jet', 'Jet'], ['throw', 'Throw'], ['catch', 'Catch'], ['stun', 'Stunned'], ['celebrate', 'Celebrate'], ['lose', 'Lose']];
const ASPECTS = ['Face / eyes', 'Head shape', 'Body shape', 'Colours & materials', 'Animation feel', 'Class gear', 'Hands & feet'];
const SKIN_N = 8;
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };

const G = Object.assign({ cls: 0, skin: 0, team: 0, pose: 'idle', theme: matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark' }, load('robotOptView', {}));
let picks = load('robotOptPicks', { favs: [], mix: [] });
const opts = OPTIONS.map((m) => ({ id: m.meta.id, meta: m.meta, build: m.build })).sort((a, b) => a.id.localeCompare(b.id));
const byId = Object.fromEntries(opts.map((o) => [o.id, o]));

// ---------------------------------------------------------------- renderer + shared studio
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setClearColor(0x000000, 0); renderer.autoClear = false; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
function studioEnv() {
  const sc = new THREE.Scene(), sph = new THREE.SphereGeometry(20, 24, 16), col = [], p = sph.attributes.position, c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 20; c.setRGB(0.55 + 0.25 * y, 0.62 + 0.25 * y, 0.8 + 0.2 * y); if (y > 0.55) c.multiplyScalar(2.2); if (y < -0.2) c.setRGB(0.35, 0.38, 0.5); col.push(c.r, c.g, c.b); }
  sph.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); sc.add(new THREE.Mesh(sph, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const box = (w, h, pos, k, tint) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...pos); m.lookAt(0, 0, 0); sc.add(m); };
  box(14, 9, [-12, 8, 10], 7, 0xffffff); box(8, 12, [14, 3, 6], 5, 0xfff1dd); box(12, 4, [0, 4, -15], 5, 0xcfe0ff); box(10, 10, [0, 17, 2], 6, 0xffffff);
  const pm = new THREE.PMREMGenerator(renderer), tex = pm.fromScene(sc, 0.02).texture; pm.dispose(); return tex;
}
const ENV = studioEnv();
const floorMats = [];
function makeStage(kind) {
  const scene = new THREE.Scene(); scene.environment = ENV; scene.environmentIntensity = 0.6;
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a3048, 0.5));
  const key = new THREE.DirectionalLight(0xffffff, 1.3); key.position.set(-2, 4, 3); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdbe6ff, 0.5); fill.position.set(3, 1.5, 3); scene.add(fill);
  const rim = new THREE.DirectionalLight(TEAMS[G.team], 2.4); rim.position.set(2, 2.5, -3); scene.add(rim);
  const st = { scene, rim, key, floor: null, ring: null };
  if (kind === 'single') {
    const fm = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.5 }); floorMats.push(fm);
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.03, 48), fm); f.position.y = -0.015; scene.add(f); st.floor = f; st.fm = fm;
    const rm = new THREE.MeshBasicMaterial({ color: TEAMS[G.team], toneMapped: false }); const r = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.004, 8, 64), rm); r.rotation.x = Math.PI / 2; r.position.y = 0.002; scene.add(r); st.ring = rm;
  } else if (kind === 'lineup' || kind === 'compare') {
    const fm = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.3 }); floorMats.push(fm); const f = new THREE.Mesh(new THREE.CircleGeometry(kind === 'compare' ? 0.5 : 4, 48), fm); f.rotation.x = -Math.PI / 2; scene.add(f); st.fm = fm;
  }
  themeFloors(); return st;
}
function themeFloors() { const light = G.theme === 'light'; for (const fm of floorMats) { fm.color.set(light ? 0xcfd6e8 : 0x1b2238); } }
function gridTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#1a2036'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#2d3858'; g.lineWidth = 3; for (let i = 0; i <= 256; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const GRID = gridTexture();

// ---------------------------------------------------------------- views
const views = [];
const MATCH_CLASSES = [[0, 1, 3, 6], [0, 2, 4, 5]];
function stateFor(extra = {}) {
  const p = G.pose;
  return { pose: p, speed01: p === 'run' ? 0.8 : 0, vx: 0, vy: 0, dashing: p === 'dash', jetting: p === 'jet', stunned: p === 'stun', winding: false, charge01: 0, holding: p === 'throw' || p === 'catch', celebrate: p === 'celebrate', lose: p === 'lose', ...extra };
}
function disposeView(v) { for (const r of v.robots) { try { r.robot.dispose(); } catch { /* ignore */ } v.holder.remove(r.robot.root); } v.robots = []; }
function buildRobot(o, cls, team) { return o.build({ cls, skin: G.skin, team: TEAMS[team], quality: 2 }); }
function ensure(v) {
  const key = `${G.cls}|${G.skin}|${G.team}|${v.kind}`;
  if (v.key === key) return true;
  if (v.built >= 2) return false; v.built = (v.built || 0) + 1;
  v.key = key; disposeView(v); v.err = null;
  try {
    if (v.kind === 'single' || v.kind === 'compare') { const r = buildRobot(v.opt, G.cls, G.team); v.holder.add(r.root); v.robots.push({ robot: r }); }
    else if (v.kind === 'lineup') CLASSES.forEach((c, i) => { const r = buildRobot(v.opt, c.id, G.team); r.root.position.x = (i - 3) * 0.5; r.root.position.z = 0; v.holder.add(r.root); v.robots.push({ robot: r, i }); });
    else if (v.kind === 'match') { for (let tm = 0; tm < 2; tm++) for (let i = 0; i < 4; i++) { const r = buildRobot(v.opt, MATCH_CLASSES[tm][i], tm); const bx = (tm ? 1 : -1) * (1.2 + i * 0.75), bz = (i - 1.5) * 0.9; r.root.position.set(bx, 0, bz); v.holder.add(r.root); v.robots.push({ robot: r, tm, i, bx, bz }); } }
  } catch (e) { console.error(v.opt.id, e); v.err = String(e.message || e); }
  v.st.rim.color.set(TEAMS[G.team]); if (v.st.ring) v.st.ring.color.set(TEAMS[G.team]);
  const first = v.robots[0]; if (first && v.statEl) { v.tris = first.robot.tris; v.dc = first.robot.drawCalls; }
  return true;
}
function makeView(el, opt, kind) {
  const st = makeStage(kind), holder = new THREE.Group(); st.scene.add(holder);
  const cam = new THREE.PerspectiveCamera(kind === 'match' ? 38 : 30, 1, 0.05, 100);
  const v = { el, opt, kind, st, holder, cam, robots: [], key: '', yaw: 0.5, drag: null, hover: false, upMs: 0, drMs: 0, built: 0 };
  if (kind === 'match') { const fm = new THREE.MeshStandardMaterial({ map: GRID.clone(), roughness: 0.6, metalness: 0.2 }); fm.map.repeat.set(8, 4); fm.map.needsUpdate = true; const f = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), fm); f.rotation.x = -Math.PI / 2; f.position.y = -0.002; st.scene.add(f); for (const [x, c] of [[-4.5, TEAMS[0]], [4.5, TEAMS[1]]]) { const z = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 5), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.12, toneMapped: false })); z.rotation.x = -Math.PI / 2; z.position.set(x, 0.001, 0); st.scene.add(z); } }
  if (kind === 'single') {
    el.addEventListener('pointerdown', (e) => { v.drag = { x: e.clientX, yaw: v.yaw }; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; });
    el.addEventListener('pointermove', (e) => { if (v.drag) v.yaw = v.drag.yaw + (e.clientX - v.drag.x) * 0.012; });
    const up = () => { v.drag = null; el.style.cursor = 'grab'; }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  views.push(v); return v;
}
function frameCamera(v, w, h) {
  const a = w / h, c = v.cam; c.aspect = a; 
  if (v.kind === 'single') { const d = Math.max(2.9, 1.0 / a * 2.3); c.position.set(0, 0.62, d); c.lookAt(0, 0.5, 0); }
  else if (v.kind === 'compare') { const d = Math.max(2.9, 1.0 / a * 2.4); c.position.set(0, 0.6, d); c.lookAt(0, 0.5, 0); }
  else if (v.kind === 'lineup') { const need = 3.6 / a; const d = Math.max(3.6, need * 1.55); c.position.set(0, 0.8, d); c.lookAt(0, 0.45, 0); }
  else { // gameplay camera angle; distance so a 1.0 tall robot is ~40 px
    const tilt = 0.93, vis = h / 40, d = vis / 2 / Math.tan(THREE.MathUtils.degToRad(c.fov / 2)); c.position.set(0, d * Math.sin(tilt), d * Math.cos(tilt)); c.lookAt(0, 0, 0); }
  c.updateProjectionMatrix();
}
function updateView(v, dt, t) {
  const t0 = performance.now();
  if (v.kind === 'single') { if (!v.drag && !v.hover) v.yaw += dt * 0.5; v.holder.rotation.y = v.yaw; }
  if (v.kind === 'compare') v.holder.rotation.y = 0.35 + Math.sin(t * 0.4) * 0.3;
  const base = stateFor({ aim: Math.sin(t * 0.6) * 0.9, face: 0 });
  if (v.kind === 'match') {
    for (const r of v.robots) {
      const ph = t * 0.55 + r.i * 1.3 + r.tm * 0.7, run = (r.i + r.tm) % 3 !== 2; const dx = Math.cos(ph) * 0.9, dz = Math.sin(ph * 0.8) * 0.5;
      r.robot.root.position.set(r.bx + dx * 0.8, 0, r.bz + dz * 0.5); const vx = -Math.sin(ph) * 0.9 * 0.55 * 0.8, vz = Math.cos(ph * 0.8) * 0.5 * 0.55 * 0.8 * 0.8; const fy = Math.atan2(vx, vz);
      r.robot.update(dt, t, { pose: run ? (r.i === 1 && r.tm === 0 ? 'dash' : 'run') : 'idle', speed01: run ? 0.85 : 0, dashing: r.i === 1 && r.tm === 0 && Math.sin(t * 0.9) > 0.6, face: fy, aim: fy, vx: vx * 22, jetting: false, holding: false });
    }
  } else if (v.kind === 'lineup') for (const r of v.robots) r.robot.update(dt, t + r.i * 0.37, { ...base, face: 0 });
  else for (const r of v.robots) r.robot.update(dt, t, base);
  v.upMs += (performance.now() - t0 - v.upMs) * 0.1;
}

// ---------------------------------------------------------------- DOM: toolbar, compare strip, cards
function chips(host, items, get, set, cls = '') { host.innerHTML = ''; for (const [val, label] of items) { const b = document.createElement('button'); b.className = 'chip ' + cls + (String(get()) === String(val) ? ' on' : ''); b.textContent = label; b.onclick = () => { set(val); renderToolbar(); }; if (cls === 'team') b.classList.add('team' + val); host.appendChild(b); } }
function renderToolbar() {
  chips($('#clsChips'), CLASSES.map((c) => [c.id, c.name]), () => G.cls, (v) => { G.cls = v; persist(); });
  chips($('#skinChips'), SKINS.slice(0, SKIN_N).map((s) => [s.id, s.name]), () => G.skin, (v) => { G.skin = v; persist(); });
  chips($('#teamChips'), [[0, 'Cyan'], [1, 'Magenta']], () => G.team, (v) => { G.team = v; persist(); }, 'team');
  chips($('#poseChips'), POSES, () => G.pose, (v) => { G.pose = v; persist(); });
}
const persist = () => save('robotOptView', { cls: G.cls, skin: G.skin, team: G.team, pose: G.pose, theme: G.theme });
function setTheme() { document.documentElement.dataset.theme = G.theme; themeFloors(); persist(); }
$('#themeBtn').onclick = () => { G.theme = G.theme === 'dark' ? 'light' : 'dark'; setTheme(); };

const cmpHost = $('#compare');
for (const o of opts) {
  const tile = document.createElement('div'); tile.className = 'tile'; tile.innerHTML = `<div class="view"></div><div class="nm">${o.meta.name}<span>${o.id.replace('opt', '#')}</span></div>`; cmpHost.appendChild(tile);
  makeView(tile.firstChild, o, 'compare');
}
const grid = $('#grid'), cards = {};
for (const o of opts) {
  const m = o.meta, el = document.createElement('article'); el.className = 'card'; el.id = o.id;
  el.innerHTML = `<h3>${m.name}<small>${o.id.replace('opt', 'Option ')}</small></h3><p class="pitch">${m.pitch}</p><p class="refs">Like: ${m.refs}</p>
    <div class="tabs"><button class="chip on" data-tab="single">Turntable</button><button class="chip" data-tab="lineup">All 7 classes</button><button class="chip" data-tab="match">Real match size</button></div>
    <div class="vwrap"><div class="view single"></div></div>
    <div class="stats"><span>Triangles <b data-s="tris">-</b></span><span>Draw calls <b data-s="dc">-</b></span><span>Update <b data-s="up">-</b></span><span>Draw <b data-s="dr">-</b></span></div>
    <div class="lists"><div class="s"><h4>Why you might pick it</h4><ul>${m.strengths.map((s) => `<li>${s}</li>`).join('')}</ul></div><div class="r"><h4>Watch out for</h4><ul>${m.risks.map((s) => `<li>${s}</li>`).join('')}</ul></div></div>
    <div class="actions"><button class="btn pick">Star this one</button></div>
    <details class="mix"><summary>Mix with another option...</summary><div class="mixrow"><span>Take the</span><select class="aspect">${ASPECTS.map((a) => `<option>${a}</option>`).join('')}</select><span>from</span><select class="other">${opts.filter((x) => x.id !== o.id).map((x) => `<option value="${x.id}">${x.meta.name}</option>`).join('')}</select><button class="btn addmix">Add idea</button></div></details>`;
  grid.appendChild(el); cards[o.id] = el;
  const vw = { v: makeView(el.querySelector('.view'), o, 'single'), tab: 'single' };
  el._vw = vw;
  el.querySelectorAll('.tabs .chip').forEach((b) => { b.onclick = () => {
    el.querySelectorAll('.tabs .chip').forEach((x) => x.classList.toggle('on', x === b));
    const idx = views.indexOf(vw.v); disposeView(vw.v); views.splice(idx, 1); const wrap = el.querySelector('.vwrap'); wrap.innerHTML = `<div class="view ${b.dataset.tab}"></div>`; vw.v = makeView(wrap.firstChild, o, b.dataset.tab); vw.tab = b.dataset.tab; el._vw = vw;
  }; });
  el.querySelector('.pick').onclick = () => { const i = picks.favs.indexOf(o.id); if (i >= 0) picks.favs.splice(i, 1); else picks.favs.push(o.id); save('robotOptPicks', picks); renderSummary(); };
  el.querySelector('.addmix').onclick = () => { picks.mix.push({ base: o.id, other: el.querySelector('.other').value, aspect: el.querySelector('.aspect').value }); save('robotOptPicks', picks); renderSummary(); el.querySelector('details').open = false; };
}
function renderSummary() {
  for (const o of opts) { const on = picks.favs.includes(o.id), el = cards[o.id]; el.classList.toggle('picked', on); const b = el.querySelector('.pick'); b.classList.toggle('on', on); b.textContent = on ? 'Starred - your favourite' : 'Star this one'; }
  const lines = [];
  if (picks.favs.length) lines.push('Favourites (in the order you starred them):', ...picks.favs.map((id, i) => `  ${i + 1}. ${byId[id].meta.name} (${id.replace('opt', 'option ')})`));
  if (picks.mix.length) lines.push('', 'Mix ideas:', ...picks.mix.map((m) => `  - ${byId[m.base].meta.name}, but with the ${m.aspect.toLowerCase()} of ${byId[m.other].meta.name}`));
  const txt = lines.join('\n');
  $('#sumText').value = txt || ''; const body = $('#sumBody');
  if (!txt) { body.className = 'empty'; body.textContent = 'Nothing picked yet. Star the options you like and add mix ideas.'; }
  else { body.className = ''; body.innerHTML = '<ul>' + [...picks.favs.map((id) => `<li><b>${byId[id].meta.name}</b> - starred</li>`), ...picks.mix.map((m, i) => `<li>${byId[m.base].meta.name} + ${m.aspect.toLowerCase()} of ${byId[m.other].meta.name} <button class="btn" data-rm="${i}" style="padding:1px 8px">remove</button></li>`)].join('') + '</ul>'; body.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => { picks.mix.splice(+b.dataset.rm, 1); save('robotOptPicks', picks); renderSummary(); }; }); }
}
$('#copyBtn').onclick = async () => { try { await navigator.clipboard.writeText($('#sumText').value); $('#copied').textContent = 'Copied!'; } catch { $('#sumText').select(); document.execCommand('copy'); $('#copied').textContent = 'Copied!'; } setTimeout(() => { $('#copied').textContent = ''; }, 1800); };
$('#clearBtn').onclick = () => { picks = { favs: [], mix: [] }; save('robotOptPicks', picks); renderSummary(); };

// ---------------------------------------------------------------- frame loop
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now; const t = now / 1000;
  const W = innerWidth, H = innerHeight, dpr = Math.min(devicePixelRatio || 1, 1.5);
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); }
  const top = $('#toolbar').getBoundingClientRect().bottom;
  renderer.setScissorTest(false); renderer.clear(true, true, true);
  for (const v of views) {
    const r = v.el.getBoundingClientRect(); if (r.width < 4 || r.bottom < top || r.top > H) continue;
    if (!ensure(v)) continue;
    const t0 = performance.now(); updateView(v, dt, t);
    v.st.rim.color.set(TEAMS[G.team]); if (v.st.ring) v.st.ring.color.set(TEAMS[G.team]);
    frameCamera(v, r.width, r.height);
    const cy = Math.max(r.top, top), cb = Math.min(r.bottom, H); if (cb - cy < 2) continue;
    renderer.setViewport(r.left, H - r.bottom, r.width, r.height); renderer.setScissor(r.left, H - cb, r.width, cb - cy); renderer.setScissorTest(true);
    const t1 = performance.now(); renderer.clearDepth(); renderer.render(v.st.scene, v.cam); v.drMs += (performance.now() - t1 - v.drMs) * 0.1;
    { const c = v.el.closest('.card'); if (c && c._vw && c._vw.v === v) { const s = (k, val) => { const e = c.querySelector(`[data-s="${k}"]`); if (e) e.textContent = val; }; const rb = v.robots[0]; if (rb) { s('tris', rb.robot.tris ? Math.round(rb.robot.tris * (v.robots.length > 1 ? 1 : 1)).toLocaleString() : (v.opt.meta.tris || '-')); s('dc', (rb.robot.drawCalls ?? v.opt.meta.drawCalls) + (v.robots.length > 1 ? ' each' : '')); } s('up', v.upMs.toFixed(2) + ' ms' + (v.robots.length > 1 ? ` (${v.robots.length} robots)` : '')); s('dr', v.drMs.toFixed(2) + ' ms'); } }
    if (v.err) { if (!v.el.querySelector('.err')) { const e = document.createElement('div'); e.className = 'err'; e.textContent = 'This option failed to build: ' + v.err; v.el.appendChild(e); } }
  }
  for (const v of views) v.built = 0;
}
// stats for non-single tabs update the same card: tris/draw calls come from the single-view robot when present, otherwise from meta
renderToolbar(); setTheme(); renderSummary(); requestAnimationFrame(frame);
addEventListener('resize', () => { /* canvas resized in frame */ });
window.__gallery = { G, views, opts };
