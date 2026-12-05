// Option 02 - Chibi Mascot: big expressive head with a glowing screen face that emotes, tiny rounded glossy-plastic body, chunky hands.
import * as THREE from 'three';
import { G, createOptionRobot } from './common.js';

export const meta = {
  id: 'opt02', name: 'Chibi Mascot',
  pitch: 'A huge head with a glowing screen face that smiles, squints and gets dizzy, on a tiny glossy-plastic body with chunky hands and feet.',
  refs: 'Astro Bot, Fall Guys, Overcooked, Rayman, designer vinyl toys',
  tris: 17000, drawCalls: 2,
  strengths: ['Face = personality: the screen shows happy, determined, dizzy and sad expressions', 'Huge round head in team colour reads from far away', 'Cute and instantly marketable (merch, icons, loading screens)', 'Round, simple shapes stay clean even with class gear'],
  risks: ['Tiny body gives short legs: running looks hoppy, not athletic', 'Very cute: may feel too soft for a laser arena', 'Face screen needs one extra draw call per robot'],
};

const B0 = (n, p, x, y, z) => [n, p, x, y, z];
const BONES = [B0('root', null, 0, 0, 0), B0('pelvis', 'root', 0, 0.2, 0), B0('spine', 'pelvis', 0, 0.24, 0), B0('chest', 'spine', 0, 0.32, 0), B0('neck', 'chest', 0, 0.46, 0), B0('head', 'neck', 0, 0.72, 0),
  B0('shoL', 'chest', 0.16, 0.38, 0), B0('shoR', 'chest', -0.16, 0.38, 0), B0('elbL', 'shoL', 0.2, 0.3, 0), B0('elbR', 'shoR', -0.2, 0.3, 0), B0('handL', 'elbL', 0.22, 0.21, 0.01), B0('handR', 'elbR', -0.22, 0.21, 0.01),
  B0('hipL', 'pelvis', 0.07, 0.2, 0), B0('hipR', 'pelvis', -0.07, 0.2, 0), B0('kneeL', 'hipL', 0.075, 0.12, 0), B0('kneeR', 'hipR', -0.075, 0.12, 0), B0('footL', 'kneeL', 0.075, 0.055, 0), B0('footR', 'kneeR', -0.075, 0.055, 0),
  B0('ant', 'head', 0.07, 0.94, -0.02)];
const HR = { cx: 0, cy: 0.72, cz: 0, rx: 0.27, ry: 0.235, rz: 0.25 };

function parts(b, ctx) {
  const P = (g, o) => b.add(g, o), pi = Math.PI, hi = ctx.lod ? 0.6 : 1, sp = (r) => G.sph(r, Math.round(32 * hi), Math.round(22 * hi));
  P(sp(1), { bone: 'head', pos: [0, HR.cy, 0], scl: [HR.rx, HR.ry, HR.rz], mat: 'paint', rough: 0.14 });
  for (const sg of [-1, 1]) { P(sp(0.065), { bone: 'head', pos: [sg * 0.265, 0.7, 0], scl: [0.55, 1.0, 1.0], mat: 'paint', k: 0.55, rough: 0.3 }); P(G.cyl(0.03, 0.03, 0.01, 20), { bone: 'head', pos: [sg * 0.283, 0.7, 0], rot: [0, 0, pi / 2], mat: 'emit' }); }
  P(G.limb(0.007, 0.006, 0.07, 10), { bone: 'ant', pos: [0.07, 0.935, -0.02], mat: 'trim' }); P(sp(0.028), { bone: 'ant', pos: [0.07, 1.012, -0.02], mat: 'emit' });
  P(G.limb(0.05, 0.055, 0.1, 18), { bone: 'neck', pos: [0, 0.44, 0], mat: 'dark' });
  P(sp(1), { bone: 'chest', pos: [0, 0.32, 0], scl: [0.15, 0.145, 0.13], mat: 'paint', rough: 0.16 });
  P(G.cyl(0.036, 0.036, 0.012, 24), { bone: 'chest', pos: [0, 0.325, 0.127], rot: [pi / 2, 0, 0], mat: 'emit' }); P(G.tor(0.044, 0.006, 28), { bone: 'chest', pos: [0, 0.325, 0.126], mat: 'trim' });
  P(sp(1), { bone: 'pelvis', pos: [0, 0.2, 0], scl: [0.115, 0.075, 0.1], mat: 'paint', rough: 0.2 });
  P(G.tor(0.12, 0.008, 40), { bone: 'spine', pos: [0, 0.235, 0], rot: [pi / 2, 0, 0], scl: [1, 0.85, 1], mat: 'trim' });
  for (const sg of [-1, 1]) {
    const S = sg > 0 ? 'L' : 'R';
    P(G.limb(0.036, 0.034, 0.075, 18), { bone: 'sho' + S, pos: [sg * 0.185, 0.36, 0], rot: [pi, 0, sg * -0.12], mat: 'paint' });
    P(sp(0.04), { bone: 'elb' + S, pos: [sg * 0.2, 0.285, 0], mat: 'dark' });
    P(G.limb(0.032, 0.03, 0.04, 16), { bone: 'elb' + S, pos: [sg * 0.205, 0.28, 0], rot: [pi, 0, 0], mat: 'paint' });
    P(G.tor(0.04, 0.007, 22), { bone: 'hand' + S, pos: [sg * 0.215, 0.245, 0], rot: [pi / 2, 0, 0], mat: 'trim' });
    P(sp(0.07), { bone: 'hand' + S, pos: [sg * 0.222, 0.19, 0.012], scl: [0.9, 1.05, 1.0], mat: 'paint', rough: 0.15 }); P(sp(0.032), { bone: 'hand' + S, pos: [sg * 0.185, 0.2, 0.05], mat: 'paint', rough: 0.15 });
    P(G.limb(0.052, 0.046, 0.05, 20), { bone: 'hip' + S, pos: [sg * 0.075, 0.185, 0], rot: [pi, 0, 0], mat: 'dark' });
    P(sp(0.05), { bone: 'knee' + S, pos: [sg * 0.075, 0.12, 0], mat: 'dark' });
    P(G.limb(0.048, 0.044, 0.04, 20), { bone: 'knee' + S, pos: [sg * 0.075, 0.115, 0], rot: [pi, 0, 0], mat: 'dark' });
    P(sp(1), { bone: 'foot' + S, pos: [sg * 0.078, 0.05, 0.03], scl: [0.075, 0.05, 0.105], mat: 'paint', rough: 0.14 }); P(G.box(0.15, 0.012, 0.22, 0.005), { bone: 'foot' + S, pos: [sg * 0.078, 0.006, 0.03], scl: [0.6, 1, 0.8], mat: 'dark' }); P(G.tor(0.052, 0.006, 24), { bone: 'foot' + S, pos: [sg * 0.078, 0.065, -0.005], rot: [pi / 2, 0, 0], mat: 'trim' });
  }
  return { unit: 0.62, head: HR, back: { bone: 'chest', y: 0.34, z: -0.13, w: 0.24 }, sho: { L: 'shoL', R: 'shoR', x: 0.18, y: 0.37, r: 0.05 }, arm: { L: 'elbL', R: 'elbR', x: 0.2, y: 0.3, len: 0.1, r: 0.036 }, chest: { bone: 'chest', y: 0.3, z: 0.125, w: 0.22 } };
}

// ---- the screen face: a canvas drawn procedurally, bent over the front of the head ----
const FW = 320, FH = 200;
function makeFace(team) {
  const cv = document.createElement('canvas'); cv.width = FW; cv.height = FH; const g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(0.36, 0.225, 24, 16), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), k = 1 - (x / HR.rx) ** 2 - (y / HR.ry) ** 2; p.setZ(i, HR.rz * Math.sqrt(Math.max(0.02, k)) + 0.0035); p.setY(i, y + HR.cy); } geo.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5, toneMapped: false }), mesh = new THREE.Mesh(geo, mat);
  const col = new THREE.Color(team).lerp(new THREE.Color(0xffffff), 0.25).getStyle(), glow = new THREE.Color(team).getStyle();
  const draw = (e) => {
    g.clearRect(0, 0, FW, FH); g.fillStyle = '#060c18'; rr(g, 4, 4, FW - 8, FH - 8, 56); g.fill(); g.strokeStyle = '#1b2a44'; g.lineWidth = 5; g.stroke();
    g.save(); g.shadowColor = glow; g.shadowBlur = 22; g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 15; g.lineCap = 'round';
    const lx = FW / 2 - 64 + e.lx * 14, rx = FW / 2 + 64 + e.lx * 14, ey = 84 + e.ly * 8, eh = 56 * e.open, ew = 30 * e.wide;
    const eye = (cx, side) => {
      if (e.kind === 'happy') { g.beginPath(); g.arc(cx, ey + 14, 28, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
      else if (e.kind === 'stun') { g.lineWidth = 7; g.beginPath(); for (let a = 0; a < 18; a += 0.3) { const r = 2 + a * 1.4, t = a + e.spin * (side ? 1 : -1); (a ? g.lineTo : g.moveTo).call(g, cx + Math.cos(t) * r, ey + Math.sin(t) * r); } g.stroke(); }
      else if (e.kind === 'det') { g.save(); g.translate(cx, ey); g.rotate(side * 0.28); rr(g, -ew, -eh / 2 * 0.8, ew * 2, eh * 0.8, 12); g.fill(); g.restore(); }
      else if (e.kind === 'sad') { g.save(); g.translate(cx, ey + 6); g.rotate(-side * 0.25); rr(g, -ew, -eh / 2 * 0.7, ew * 2, eh * 0.7, 14); g.fill(); g.restore(); }
      else if (e.kind === 'focus') { rr(g, cx - ew, ey - 5, ew * 2, 12 + eh * 0.16, 6); g.fill(); }
      else { rr(g, cx - ew, ey - eh / 2, ew * 2, Math.max(6, eh), Math.min(ew, Math.max(3, eh / 2))); g.fill(); }
    };
    eye(lx, 1); eye(rx, -1);
    g.lineWidth = 11; const my = 150, mw = e.mw;
    g.beginPath();
    if (e.kind === 'happy') { g.fillStyle = col; g.moveTo(FW / 2 - 38, my - 6); g.quadraticCurveTo(FW / 2, my + 56, FW / 2 + 38, my - 6); g.closePath(); g.fill(); }
    else if (e.kind === 'sad') { g.arc(FW / 2, my + 28, 30, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
    else if (e.kind === 'stun') { g.lineWidth = 8; g.moveTo(FW / 2 - 34, my); for (let i = 1; i <= 6; i++) g.lineTo(FW / 2 - 34 + i * 11.3, my + (i % 2 ? -8 : 8)); g.stroke(); }
    else if (e.kind === 'wide') { g.arc(FW / 2, my + 4, 13, 0, 7); g.stroke(); }
    else if (e.kind === 'focus' || e.kind === 'det') { g.moveTo(FW / 2 - 24, my + 2); g.lineTo(FW / 2 + 24, my + 2); g.stroke(); }
    else { g.arc(FW / 2, my - 22, 36 * mw, Math.PI * 0.25, Math.PI * 0.75); g.stroke(); }
    g.restore();
    g.globalAlpha = 0.28; g.fillStyle = glow; g.beginPath(); g.ellipse(52, 138, 22, 10, 0, 0, 7); g.ellipse(FW - 52, 138, 22, 10, 0, 0, 7); g.fill(); g.globalAlpha = 1;
    tex.needsUpdate = true;
  };
  return { mesh, draw, tex };
}
function rr(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

const def = { bones: BONES, parts, style: { stride: 0.62, arm: 1.0, bounce: 0.09, lean: 0.16, knee: 1.0, sway: 0.16, armOut: 0.18, squash: 0.2, unit: 0.62 }, paintL: 0.5,
  extra(dt, t, st, D, B, ctx) {
    const V = D.v, E = ctx.E || (ctx.E = { bl: 0, nb: 1.5, key: '', lx: 0, ly: 0, last: 0, hl: 0 });
    E.nb -= dt; if (E.nb <= 0 && E.bl <= 0) { E.bl = 0.13; E.nb = 2 + ((Math.sin(t * 91.7) * 43758.5453) % 1 + 1) % 1 * 3; } const blink = E.bl > 0 ? Math.sin((1 - E.bl / 0.13) * Math.PI) : 0; if (E.bl > 0) E.bl -= dt;
    let kind = 'neutral', wide = 1, mw = 1; if (V.cel > 0.4) kind = 'happy'; else if (V.stun > 0.4) kind = 'stun'; else if (V.lose > 0.4) kind = 'sad'; else if (V.dash > 0.4 || V.run > 0.5) kind = 'det'; else if (V.charge > 0.2 || V.thr > 0.3) kind = 'focus'; else if (V.jet > 0.4 || V.cat > 0.4) kind = 'wide';
    const rel = st.aim !== undefined && st.face !== undefined ? Math.atan2(Math.sin(st.aim - st.face), Math.cos(st.aim - st.face)) : Math.sin(t * 0.5) * 0.6, lx = Math.round(Math.max(-1, Math.min(1, rel)) * 3) / 3, ly = Math.round(Math.sin(t * 0.37) * 2) / 2;
    const open = kind === 'neutral' ? 1 - blink * 0.9 : 1 - blink * 0.5, spin = Math.round(t * 5) / 5, key = [kind, open.toFixed(1), lx, ly, kind === 'stun' ? spin : 0].join('|');
    if (key !== E.key) { E.key = key; ctx.face.draw({ kind, open, lx, ly, wide, mw, spin }); }
    E.hl += (B.spine.rotation.x - E.hl) * Math.min(1, dt * 6); B.head.rotation.x += -(B.spine.rotation.x - E.hl) * 0.9; B.head.rotation.z += 0.06 * Math.sin(t * 1.3) * (1 - V.run) + 0.12 * Math.sin(t * 5.5) * V.cel;
    B.ant.rotation.z = -B.head.rotation.z * 1.5 + Math.sin(t * 3) * 0.12 * (0.3 + V.run); B.ant.rotation.x = Math.sin(t * 2.2 + 1) * 0.12 * (0.3 + V.run) - V.dash * 0.4;
    B.root.scale.y *= 1 + 0.04 * Math.cos(D.phase * 2) * V.run;
  } };
export function build(o) {
  const team = typeof o.team === 'string' ? o.team : '#39e6ff', face = makeFace(team);
  const res = createOptionRobot(o, { ...def, extra: (dt, t, st, D, B, ctx) => { ctx.face = face; def.extra(dt, t, st, D, B, ctx); } });
  face.mesh.position.set(0, -HR.cy, 0); res.bones.head.add(face.mesh); face.draw({ kind: 'neutral', open: 1, lx: 0, ly: 0, wide: 1, mw: 1, spin: 0 });
  res.drawCalls = 2; const dispose = res.dispose; res.dispose = () => { face.tex.dispose(); face.mesh.geometry.dispose(); face.mesh.material.dispose(); dispose(); };
  return res;
}
