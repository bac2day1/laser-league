// Laser arena layer: runs the real match rules (rules/sim.js + tiered bots) and draws them in the Twilight venue with the KayKit heroes.
// Sim space is 1600x900; the venue court is 48x27 world units, so one sim unit = K world units.
import * as THREE from 'three';
import { Game, PHASE, EV, PICKUP, POWER_NAMES, TICK, DT, PAD_R, SPEED, DASH_CD, RUNNER_DASH_CD, COUNT_TICKS, insetAt, lethalTo, computeBeams } from './rules/sim.js';
import { Bot, TIERS } from './rules/bots.js';
import { CLASSES } from './rules/classes.js';
import { W as SW, H as SH, HUB_R, MAPS } from './rules/maps.js';

export const K = 0.03;
export const LASER_MAPS = MAPS.filter((m) => m.kind !== 'disc' && !m.id.startsWith('disc'));
export const TIER_NAMES = TIERS.map((t) => t.name);
export const CLASS_LIST = CLASSES;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wx = (x) => (x - SW / 2) * K, wz = (y) => (y - SH / 2) * K;
const $ = (s) => document.querySelector(s);
const PK_COL = { 0: 0x19e3ff, 1: 0xffd23f, 2: 0xff3df0, 8: 0x5a8bff, 9: 0x9fd8ff, 10: 0x7dff9a, 11: 0xffb13f, 12: 0xff4f6d, 13: 0xffffff, 14: 0xb6ff3f };
const HOT = new THREE.Color(1.7, 0.32, 0.28);
const PRIORITY = [5, 3, 1, 4, 2, 6, 0]; // thief, shock, smash, snipe, ghost, blade, runner: a team gets a spread, not four of a kind

const canvasTex = (w, h, draw, repeat = false) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = THREE.RepeatWrapping; return t;
};
const TEX = {
  soft: canvasTex(8, 64, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }),
  curtain: canvasTex(8, 64, (g, w, h) => { const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }),
  chev: canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(4, 6); g.lineTo(24, 6); g.lineTo(58, h / 2); g.lineTo(24, h - 6); g.lineTo(4, h - 6); g.lineTo(38, h / 2); g.closePath(); g.fill(); }, true),
};
const addMat = (map) => new THREE.MeshBasicMaterial({ map, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });

export function createLaserLayer(ctx) {
  const { scene, NEON, neonBase, heroes, stone, input, teamNames } = ctx;
  const root = new THREE.Group(); root.visible = false; scene.add(root);
  const mapGroup = new THREE.Group(); root.add(mapGroup);
  let game = null, opts = null, acc = 0, seq = 0, clock = 0, builtMap = null, hubs = [], pads = [], walls = [];
  const preview = [];
  const teamCol = (t) => (t ? neonBase.b : neonBase.a);

  // ---------------------------------------------------------------- beams (pooled): bright core + floor ribbon + light curtain
  const coreGeo = new THREE.BoxGeometry(1, 1, 1);
  const beamPool = [];
  const makeBeam = () => {
    const g = new THREE.Group(), core = new THREE.Mesh(coreGeo, NEON.a), ribMat = addMat(TEX.soft), curMat = addMat(TEX.curtain);
    const rib = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ribMat); rib.rotation.x = -Math.PI / 2; rib.position.y = 0.05;
    const cur = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), curMat); cur.position.y = 0.7;
    g.add(core, rib, cur); g.frustumCulled = false; root.add(g);
    return { g, core, rib, cur, ribMat, curMat, uv: rib.geometry.attributes.uv };
  };
  const drawBeam = (B, b, lethal, t, calm) => {
    const x1 = wx(b.x1), z1 = wz(b.y1), x2 = wx(b.x2), z2 = wz(b.y2), len = Math.hypot(x2 - x1, z2 - z1);
    if (len < 0.08) { B.g.visible = false; return; }
    B.g.visible = true; B.g.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2); B.g.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    const c = b.c, off = c === 3 || calm;
    const add = c === 0 ? NEON.aAdd.color : c === 1 ? NEON.bAdd.color : c === 2 ? HOT : NEON.accAdd.color;
    B.core.material = c === 0 ? NEON.a : c === 1 ? NEON.b : c === 2 ? NEON.white : NEON.acc;
    const w = off ? 0.07 : lethal ? 0.24 : 0.13;
    B.core.scale.set(len, w, w); B.core.position.y = 0.55;
    B.ribMat.color.copy(add); B.curMat.color.copy(add);
    B.curMat.opacity = off ? 0 : lethal ? 0.6 : 0.2; B.curMat.visible = !off;
    B.cur.scale.set(len, lethal ? 1.5 : 0.9, 1);
    B.ribMat.opacity = off ? 0.35 : lethal ? 0.95 : 0.5;
    B.rib.scale.set(len + 0.3, off ? 0.5 : lethal ? 1.7 : 1.1, 1);
    const chev = lethal && !off; // lethal beams carry moving arrows, so danger never depends on colour alone
    if (B.ribMat.map !== (chev ? TEX.chev : TEX.soft)) B.ribMat.map = chev ? TEX.chev : TEX.soft;
    const u0 = chev ? -t * 0.9 : 0, u1 = chev ? u0 + len / 1.2 : 1; B.uv.setX(0, u0); B.uv.setX(2, u0); B.uv.setX(1, u1); B.uv.setX(3, u1); B.uv.needsUpdate = true;
  };

  // ---------------------------------------------------------------- map furniture: walls, emitter hubs, node pads
  const block = (w, d, h) => {
    const s = new THREE.Shape(); s.moveTo(-w / 2, -d / 2); s.lineTo(w / 2, -d / 2); s.lineTo(w / 2, d / 2); s.lineTo(-w / 2, d / 2); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 2 }); g.rotateX(-Math.PI / 2); return g;
  };
  const puck = (r, h) => {
    const s = new THREE.Shape(); s.absarc(0, 0, r, 0, Math.PI * 2);
    const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 2, curveSegments: 28 }); g.rotateX(-Math.PI / 2); return g;
  };
  const flatRing = (r0, r1, mat, y = 0.045) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48), mat); m.rotation.x = -Math.PI / 2; m.position.y = y; return m; };
  const gemGeo = new THREE.OctahedronGeometry(0.42, 0);
  const OFF = new THREE.MeshBasicMaterial({ color: 0x7d78b8, toneMapped: false });
  let linkLines = null, linkPairs = [];

  const buildMap = (map) => {
    for (const c of [...mapGroup.children]) { mapGroup.remove(c); c.traverse((o) => { if (o.isMesh || o.isLineSegments) { if (!o.geometry.userData.shared) o.geometry.dispose(); } }); }
    hubs = []; pads = []; walls = []; linkPairs = [];
    for (const w of map.walls || []) {
      const m = w.t === 'c' ? new THREE.Mesh(puck(w.r * K, 1.3), stone) : new THREE.Mesh(block(w.w * K, w.h * K, 1.3), stone);
      m.position.set(wx(w.x), 0, wz(w.y)); m.castShadow = m.receiveShadow = true; mapGroup.add(m);
      const cap = w.t === 'c' ? flatRing(w.r * K * 0.55, w.r * K * 0.8, NEON.acc, 1.46) : new THREE.Mesh(new THREE.BoxGeometry(w.w * K * 0.7, 0.05, w.h * K * 0.7), NEON.acc);
      if (w.t !== 'c') cap.position.y = 1.5; cap.position.x = m.position.x; cap.position.z = m.position.z; if (w.t === 'c') cap.position.y = 1.5; mapGroup.add(cap);
    }
    map.emitters.forEach((e, i) => {
      const g = new THREE.Group(), base = new THREE.Mesh(puck(HUB_R * K * 0.85, 0.5), stone); base.castShadow = true;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), NEON.white); orb.position.y = 1.0;
      const ring = flatRing(HUB_R * K * 1.1, HUB_R * K * 1.5, NEON.aAdd), halo = flatRing(0.1, HUB_R * K * 1.5, NEON.aGlow, 0.04);
      g.add(base, orb, ring, halo); g.position.set(wx(e.x), 0, wz(e.y)); mapGroup.add(g);
      hubs.push({ g, orb, ring, halo, e, pulse: 0, fixed: e.kind === 'spin' || e.kind === 'burst' || e.kind === 'ring', lastC: -1 });
    });
    map.pads.forEach((p, i) => {
      const g = new THREE.Group(), r = PAD_R * K;
      const ringM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const ring = flatRing(r * 0.86, r, ringM), fillM = ringM.clone(), fill = new THREE.Mesh(new THREE.CircleGeometry(r * 0.84, 40), fillM); fill.rotation.x = -Math.PI / 2; fill.position.y = 0.04; fillM.opacity = 0.55;
      const base = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color: 0x120c38, transparent: true, opacity: 0.55, depthWrite: false })); base.rotation.x = -Math.PI / 2; base.position.y = 0.03;
      const gem = new THREE.Mesh(gemGeo, NEON.white); gem.position.y = 1.2;
      const pillarM = addMat(TEX.curtain), pl = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.6), pillarM), pl2 = pl.clone(); pl.position.y = pl2.position.y = 1.3; pl2.rotation.y = Math.PI / 2;
      g.add(base, fill, ring, gem, pl, pl2); g.position.set(wx(p.x), 0, wz(p.y)); g.scale.setScalar(0.001); g.visible = false; mapGroup.add(g);
      pads.push({ g, ring, ringM, fill, fillM, gem, pillarM, s: 0 });
      for (const ei of p.link) linkPairs.push([i, ei]);
    });
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(1, linkPairs.length) * 6), 3));
    linkLines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); linkLines.frustumCulled = false; mapGroup.add(linkLines);
    builtMap = map.id;
  };

  // ---------------------------------------------------------------- pickups, shards, pulses, squeeze walls
  const markers = [];
  for (let i = 0; i < 14; i++) {
    const g = new THREE.Group(), gem = new THREE.Mesh(gemGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })), ringM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const ring = flatRing(0.7, 0.95, ringM), pillarM = addMat(TEX.curtain), pillar = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 2.4), pillarM), pillar2 = pillar.clone(); pillar.position.y = pillar2.position.y = 1.2; pillar2.rotation.y = Math.PI / 2;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 40), ringM.clone()); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.05;
    g.add(gem, ring, pillar, pillar2, disc); g.visible = false; root.add(g); markers.push({ g, gem, ring, ringM, pillar, pillar2, pillarM, disc });
  }
  const SN = 220, sh = { x: new Float32Array(SN), y: new Float32Array(SN), z: new Float32Array(SN), vx: new Float32Array(SN), vy: new Float32Array(SN), vz: new Float32Array(SN), r: new Float32Array(SN), sp: new Float32Array(SN), life: new Float32Array(SN) };
  const shards = new THREE.InstancedMesh(new THREE.BoxGeometry(0.17, 0.17, 0.17), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), SN); shards.frustumCulled = false; root.add(shards);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < SN; i++) { shards.setMatrixAt(i, ZERO); shards.setColorAt(i, _c.set(0)); }
  let shHead = 0;
  const burst = (x, z, color, n, speed, up = 6) => {
    for (let k = 0; k < n; k++) {
      const i = shHead++ % SN, a = Math.random() * Math.PI * 2, s = speed * (0.35 + Math.random() * 0.8);
      sh.x[i] = x; sh.y[i] = 0.6; sh.z[i] = z; sh.vx[i] = Math.cos(a) * s; sh.vz[i] = Math.sin(a) * s; sh.vy[i] = up * (0.5 + Math.random()); sh.r[i] = Math.random() * 6; sh.sp[i] = (Math.random() - 0.5) * 16; sh.life[i] = 0.9 + Math.random() * 0.8;
      shards.setColorAt(i, _c.copy(color).multiplyScalar(2.2));
    }
    shards.instanceColor.needsUpdate = true;
  };
  const stepShards = (dt) => {
    let live = false;
    for (let i = 0; i < SN; i++) {
      if (sh.life[i] <= 0) continue;
      live = true; sh.life[i] -= dt; sh.vy[i] -= 26 * dt;
      sh.x[i] += sh.vx[i] * dt; sh.y[i] += sh.vy[i] * dt; sh.z[i] += sh.vz[i] * dt; sh.r[i] += sh.sp[i] * dt;
      if (sh.y[i] < 0.1) { sh.y[i] = 0.1; sh.vy[i] = Math.abs(sh.vy[i]) * 0.45; sh.vx[i] *= 0.72; sh.vz[i] *= 0.72; if (sh.vy[i] < 1.2) sh.vy[i] = 0; }
      if (sh.life[i] <= 0) { shards.setMatrixAt(i, ZERO); continue; }
      const k = Math.min(1, sh.life[i] * 3);
      _q.setFromEuler(_e.set(sh.r[i], sh.r[i] * 0.7, 0)); shards.setMatrixAt(i, _m.compose(_p.set(sh.x[i], sh.y[i], sh.z[i]), _q, _s.setScalar(k)));
    }
    if (live) shards.instanceMatrix.needsUpdate = true;
  };
  const pulses = [];
  for (let i = 0; i < 20; i++) { const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 56), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.y = 0.06; m.visible = false; root.add(m); pulses.push({ m, t: 1, size: 3 }); }
  let pHead = 0;
  const pulse = (x, z, color, size = 3) => { const p = pulses[pHead++ % pulses.length]; p.t = 0; p.size = size; p.m.position.x = x; p.m.position.z = z; p.m.material.color.copy(color).multiplyScalar(1.6); p.m.visible = true; };
  const stepPulses = (dt) => { for (const p of pulses) { if (p.t >= 1) continue; p.t += dt * 1.8; p.m.scale.setScalar(0.2 + p.t * p.size); p.m.material.opacity = Math.max(0, 0.95 * (1 - p.t)); if (p.t >= 1) p.m.visible = false; } };
  const squeeze = [0, 1, 2, 3].map(() => { const g = new THREE.Group(), c = new THREE.Mesh(coreGeo, NEON.white), cm = addMat(TEX.curtain); cm.color.copy(HOT); const cur = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), cm); cur.position.y = 1; g.add(c, cur); g.visible = false; root.add(g); return { g, c, cur, cm }; });

  // ---------------------------------------------------------------- bubbles + name tags per hero
  const bubbles = [], tags = [];
  const makeTag = (text, color) => {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d');
    g.fillStyle = 'rgba(14,10,44,0.82)'; g.strokeStyle = '#' + color.getHexString(); g.lineWidth = 5; g.beginPath(); g.roundRect(4, 6, 248, 52, 26); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.font = '600 32px Fredoka, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 34);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false })); sp.scale.set(2.5, 0.62, 1); sp.renderOrder = 10; return sp;
  };
  for (let i = 0; i < heroes.length; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.95, 24, 16), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    b.visible = false; root.add(b); bubbles.push(b);
  }
  const buildTags = () => {
    for (const t of tags) { root.remove(t); t.material.map.dispose(); t.material.dispose(); } tags.length = 0;
    heroes.forEach((H, i) => { const p = game.players[i], c = CLASSES[p.cls]; const sp = makeTag(i === 0 ? `YOU · ${c.name}` : c.name, teamCol(p.team)); root.add(sp); tags.push(sp); });
  };

  // ---------------------------------------------------------------- HUD
  const hud = { el: $('#hud'), a: $('#sc-a'), b: $('#sc-b'), round: $('#sc-round'), clock: $('#sc-clock'), bn: $('#banner'), bnM: $('#bn-main'), bnS: $('#bn-sub'), cls: $('#ab-cls'), name: $('#ab-name'), bar: $('#ab-bar'), dash: $('#ab-dash'), abil: $('#abil'), pipsA: $('#pips-a'), pipsB: $('#pips-b') };
  const cache = {};
  const setText = (key, el, v) => { if (cache[key] !== v) { cache[key] = v; el.textContent = v; } };
  let evBanner = null;
  const showBanner = (main, sub, color, secs) => { evBanner = { main, sub, color, until: clock + secs }; };
  const buildPips = () => { for (const [el, n] of [[hud.pipsA, 0], [hud.pipsB, 1]]) { el.innerHTML = ''; game.players.filter((p) => p.team === n).forEach((p) => { const s = document.createElement('i'); s.dataset.id = p.id; el.appendChild(s); }); } };
  const updateHud = () => {
    const p = game.players[0], c = CLASSES[p.cls], inRound = game.phase === PHASE.ROUND;
    setText('a', hud.a, String(game.score[0])); setText('b', hud.b, String(game.score[1])); setText('r', hud.round, `ROUND ${game.round}`);
    const left = Math.max(0, (game.otTicks - game.roundTicks) / TICK);
    setText('clock', hud.clock, game.phase === PHASE.COUNT ? 'GET READY' : game.overtime ? 'SUDDEN DEATH' : `${Math.ceil(left)}s to sudden death`);
    hud.clock.classList.toggle('hot', game.overtime || (inRound && left < 10));
    for (const s of [...hud.pipsA.children, ...hud.pipsB.children]) s.classList.toggle('dead', !game.players[+s.dataset.id].alive);
    setText('cls', hud.cls, c.name); setText('an', hud.name, c.ability ? `${c.ability} · ${c.blurb}` : c.blurb);
    hud.abil.style.setProperty('--cls', c.color);
    const ab = c.cd ? 1 - p.abCd / Math.max(c.cd, 0.01) : 1, dd = 1 - p.dashCd / (p.cls === 0 ? RUNNER_DASH_CD : DASH_CD);
    hud.bar.style.width = `${clamp(ab, 0, 1) * 100}%`; hud.bar.classList.toggle('ready', ab >= 0.999); hud.dash.style.width = `${clamp(dd, 0, 1) * 100}%`; hud.dash.classList.toggle('ready', dd >= 0.999);
    let main = '', sub = '', col = '';
    if (game.phase === PHASE.COUNT) { main = String(Math.max(1, Math.ceil((COUNT_TICKS - (game.tick - game.phaseTick)) / TICK))); sub = `Round ${game.round}: grab nodes, steer lasers to your colour`; }
    else if (evBanner && clock < evBanner.until) { main = evBanner.main; sub = evBanner.sub; col = evBanner.color; }
    if (main) { setText('bm', hud.bnM, main); setText('bs', hud.bnS, sub); hud.bn.style.setProperty('--bn', col || '#fff'); hud.bn.classList.add('on'); } else hud.bn.classList.remove('on');
  };

  // ---------------------------------------------------------------- events -> effects and banners
  const names = () => teamNames();
  const onEvent = (ev) => {
    const x = wx(ev.x), z = wz(ev.y);
    switch (ev.type) {
      case EV.KILL: { const p = game.players[ev.a]; burst(x, z, teamCol(p.team), 22, 7.5); pulse(x, z, _c.set(0xffffff), 3.2); break; }
      case EV.CAPTURE: burst(x, z, teamCol(ev.b), 14, 5); pulse(x, z, teamCol(ev.b), 4.2); { const hubsFor = game.map.pads[ev.a]?.link || []; for (const hi of hubsFor) if (hubs[hi]) hubs[hi].pulse = 1; } break;
      case EV.REVIVE: burst(x, z, teamCol(game.players[ev.a].team), 18, 6, 9); pulse(x, z, _c.set(0x9dffb0), 4); break;
      case EV.STUN: burst(x, z, _c.set(0xffe14a), 9, 4.5); break;
      case EV.SHIELD: pulse(x, z, _c.set(0x9fe8ff), 3); break;
      case EV.ABILITY: { const c = CLASSES[ev.b]; pulse(x, z, new THREE.Color(c.color), ev.b === 3 ? 5 : 3); break; }
      case EV.DASH: pulse(x, z, teamCol(game.players[ev.a].team), 1.7); break;
      case EV.HACK: pulse(x, z, teamCol(game.players[ev.a].team), 4); if (hubs[ev.b]) hubs[ev.b].pulse = 1; break;
      case EV.WARP: pulse(x, z, _c.set(0x5ee7ff), ev.b === 2 ? 3.4 : 2); break;
      case EV.PICKUP: burst(x, z, new THREE.Color(PK_COL[ev.b] ?? 0xffffff), 10, 4.5); pulse(x, z, new THREE.Color(PK_COL[ev.b] ?? 0xffffff), 3); if (game.players[ev.a].id === 0) showBanner(POWER_NAMES[ev.b] || 'Power-up', '', '#ffd23f', 1.2); break;
      case EV.NODE: pulse(x, z, neonBase.acc, 2.6); break;
      case EV.PRISM: pulse(x, z, neonBase.acc, 14); showBanner('SWITCH!', 'Every laser flips team', '#ff3df0', 1.4); break;
      case EV.STRIKE: if (ev.b === 1) { burst(x, z, HOT, 26, 9, 8); pulse(x, z, HOT, 6); } break;
      case EV.OVERTIME: showBanner('SUDDEN DEATH', 'Every laser is deadly and the walls close in', '#ff5a4a', 2.4); break;
      case EV.ROUND_START: showBanner('GO!', '', '#58cc02', 0.8); break;
      case EV.ROUND_END: { const n = names(); showBanner(ev.a === 2 ? 'DRAW' : `${n[ev.a].name} wins the round`, `${game.score[0]} : ${game.score[1]}`, ev.a === 2 ? '#fff' : n[ev.a].color, 3); break; }
      case EV.MATCH_END: { const n = names(); showBanner(`${n[ev.a].name} wins the match!`, 'New match starting…', n[ev.a].color, 9); break; }
      default: break;
    }
  };

  // ---------------------------------------------------------------- match setup
  const newMatch = () => {
    const mapId = opts.mapId;
    game = new Game({ mapId, seed: (Math.random() * 1e9) | 0, winRounds: 3, mode: 'classic' });
    const mine = [opts.cls, ...PRIORITY.filter((c) => c !== opts.cls)].slice(0, 4), infos = [];
    for (const team of [0, 1]) mine.forEach((cls, i) => infos.push({ team, name: team === 0 && i === 0 ? 'You' : `Bot ${infos.length}`, bot: team === 0 && i === 0 ? null : new Bot(opts.tier), cls }));
    game.setupMatch(infos);
    if (builtMap !== mapId) buildMap(game.map);
    heroes.forEach((H, i) => { H.R.root.visible = true; H.R.setGhost?.(false); H._ghost = false; });
    buildPips(); document.fonts.load('600 32px Fredoka').then(() => { if (game) buildTags(); });
    evBanner = null; acc = 0;
  };

  // ---------------------------------------------------------------- per frame drawing
  const render = (dt, t) => {
    const humanTeam = game.players[0].team, calm = game.phase === PHASE.COUNT;
    let beams = game.beams;
    if (calm) { computeBeams(game.map, 0, game.emColor, preview); beams = preview; }
    while (beamPool.length < beams.length) beamPool.push(makeBeam());
    for (let i = 0; i < beamPool.length; i++) { if (i < beams.length) drawBeam(beamPool[i], beams[i], !calm && lethalTo(beams[i].c, humanTeam), t, calm); else beamPool[i].g.visible = false; }
    // hubs follow their emitter and take the colour of whoever owns it
    for (let i = 0; i < hubs.length; i++) {
      const h = hubs[i], c = game.emColor[i];
      if (!h.fixed) { const b = beams.find((q) => q.e === i); if (b) h.g.position.set(wx((b.x1 + b.x2) / 2), 0, wz((b.y1 + b.y2) / 2)); }
      h.orb.material = c === 0 ? NEON.a : c === 1 ? NEON.b : c === 2 ? NEON.white : OFF;
      h.ring.material = c === 0 ? NEON.aAdd : c === 1 ? NEON.bAdd : c === 2 ? NEON.accAdd : NEON.aGlow;
      h.halo.material = c === 0 ? NEON.aGlow : c === 1 ? NEON.bGlow : NEON.aGlow;
      h.pulse = Math.max(0, h.pulse - dt * 2.5); const k = 1 + h.pulse * 0.6 + Math.sin(t * 3 + i) * 0.04; h.orb.scale.setScalar(k * (h.e.appear && game.roundTicks * DT < h.e.appear ? 0.5 : 1)); h.orb.position.y = 1.0 + h.pulse * 0.25;
    }
    // nodes pop in and out
    const lp = linkLines.geometry.attributes.position; let lc = 0;
    for (let i = 0; i < pads.length; i++) {
      const P = pads[i], on = !!game.nodeOn[i] && !calm; P.s += ((on ? 1 : 0) - P.s) * Math.min(1, dt * 10); P.g.visible = P.s > 0.02; P.g.scale.setScalar(Math.max(0.001, P.s));
      if (!P.g.visible) continue;
      const prog = game.nodeProg[i], team = game.nodeTeam[i], col = prog > 0 && team >= 0 ? teamCol(team) : neonBase.acc;
      P.ringM.color.copy(col).multiplyScalar(1.4); P.fillM.color.copy(col).multiplyScalar(1.2); P.fill.scale.setScalar(Math.max(0.001, prog)); P.pillarM.color.copy(col).multiplyScalar(1.3);
      P.gem.material = prog > 0 ? (team === 0 ? NEON.a : NEON.b) : NEON.white; P.gem.position.y = 1.2 + Math.sin(t * 2.4 + i) * 0.15; P.gem.rotation.y = t * 1.8; P.ring.rotation.z = t * 0.5;
    }
    for (const [pi, ei] of linkPairs) { if (!(pads[pi].s > 0.5)) continue; const g = pads[pi].g.position, h = hubs[ei].g.position; lp.setXYZ(lc * 2, g.x, 0.1, g.z); lp.setXYZ(lc * 2 + 1, h.x, 0.1, h.z); lc++; }
    lp.needsUpdate = true; linkLines.geometry.setDrawRange(0, lc * 2); linkLines.material.color.copy(neonBase.acc).multiplyScalar(1.3);
    // pickups
    let mi = 0;
    for (const k of game.pickups) {
      if (mi >= markers.length) break; const M = markers[mi++], x = wx(k.x), z = wz(k.y); M.g.visible = true; M.g.position.set(x, 0, z);
      const power = k.kind < 3 || k.kind >= 8, revive = k.kind === 3 || k.kind === 4, beacon = k.kind === 5 || k.kind === 6, strike = k.kind === 7;
      M.gem.visible = power || revive; M.ring.visible = !strike; M.pillar.visible = M.pillar2.visible = revive; M.disc.visible = strike;
      const col = power ? _c.set(PK_COL[k.kind] ?? 0xffffff) : strike ? HOT : teamCol(k.team);
      M.gem.material.color.copy(col).multiplyScalar(2); M.ringM.color.copy(col).multiplyScalar(1.5); M.pillarM.color.copy(col).multiplyScalar(1.4);
      M.gem.position.y = 1.0 + Math.sin(t * 3 + k.id) * 0.18; M.gem.rotation.y = t * 2; M.gem.scale.setScalar(revive ? 0.8 + 0.2 * Math.sin(t * 8) : 1);
      M.ring.rotation.z = t; M.ring.scale.setScalar(beacon ? 0.8 : revive ? 1.3 : 1);
      if (strike) { const u = 1 - k.life / 78; M.disc.material.color.copy(HOT); M.disc.material.opacity = 0.18 + 0.4 * u; M.disc.scale.setScalar(2.55); M.ring.visible = true; M.ring.scale.setScalar(2.6 * (0.55 + 0.45 * u)); }
    }
    for (; mi < markers.length; mi++) markers[mi].g.visible = false;
    // squeeze walls
    const inset = insetAt(game.roundTicks, game.otTicks) * K, live = game.phase === PHASE.ROUND && inset > 0;
    const edges = [[-SW / 2 * K + inset, 0, 0.3, SH * K, 0], [SW / 2 * K - inset, 0, 0.3, SH * K, 0], [0, -SH / 2 * K + inset, SW * K, 0.3, 0], [0, SH / 2 * K - inset, SW * K, 0.3, 0]];
    squeeze.forEach((S, i) => { S.g.visible = live; if (!live) return; const [x, z, w, d] = edges[i]; S.g.position.set(x, 0, z); S.c.scale.set(w, 0.3, d); S.c.position.y = 0.55; S.cur.scale.set(w > d ? w : d, 1.8, 1); S.cur.rotation.y = w > d ? 0 : Math.PI / 2; });
    // heroes
    for (let i = 0; i < heroes.length; i++) {
      const H = heroes[i], p = game.players[i], R = H.R;
      H.p.set(wx(p.x), 0, wz(p.y)); H.v.set(p.vx * K, 0, p.vy * K); R.root.position.copy(H.p);
      H.face = Math.atan2(Math.cos(p.face), Math.sin(p.face));
      let dy = H.face - R.root.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); R.root.rotation.y += dy * Math.min(1, dt * 14);
      const sp = H.v.length();
      R.update(dt, t, { vx: H.v.x, vy: H.v.z, face: R.root.rotation.y, speed01: clamp(sp / (SPEED * K), 0, 1.3) * 0.74, alive: p.alive, dashing: p.dashT > 0, stunned: p.stun > 0 });
      const gh = p.ghost > 0; if (gh !== H._ghost) { H._ghost = gh; R.setGhost?.(gh); }
      if (R.aura) { R.aura.visible = p.alive; R.aura.scale.setScalar(1 + Math.sin(t * 4 + i) * 0.05 + (p.dashT > 0 ? 0.6 : 0)); }
      const bub = bubbles[i], prot = p.alive && (p.shield || p.grace > 0); bub.visible = prot; if (prot) { bub.position.set(H.p.x, 1.4, H.p.z); bub.material.opacity = p.shield ? 0.26 : 0.12 + 0.12 * Math.sin(t * 30); }
      const tg = tags[i]; if (tg) { tg.visible = R.root.visible && p.alive; tg.position.set(H.p.x, 3.9, H.p.z); }
    }
    stepShards(dt); stepPulses(dt); updateHud();
  };

  return {
    get active() { return !!game && root.visible; },
    get game() { return game; },
    start(o) { opts = { mapId: 'core', tier: 1, cls: 1, ...o }; hud.el.style.display = ''; root.visible = true; newMatch(); },
    stop() { root.visible = false; hud.el.style.display = 'none'; game = null; for (const H of heroes) { H.R.setGhost?.(false); H._ghost = false; H.R.root.visible = true; } },
    step(dt, t) {
      if (!game) return;
      clock += dt; acc = Math.min(acc + dt, 0.1);
      for (let n = 0; acc >= DT && n < 4; n++) {
        acc -= DT;
        const i = input(), ax = Math.round(clamp(i.mx, -1, 1) * 127), ay = Math.round(clamp(i.mz, -1, 1) * 127);
        game.queueInput(0, (seq = (seq + 1) & 0xffff), ax, ay, (i.dash ? 1 : 0) | (i.ab ? 2 : 0));
        game.step();
        for (const ev of game.events) onEvent(ev);
        if (game.phase === PHASE.LOBBY) { newMatch(); break; }
      }
      render(dt, t);
    },
  };
}
