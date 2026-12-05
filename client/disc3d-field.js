// Static Disc Arena field: floor markings, stadium wall fill, capsule solids (walls, bumpers, cages, posts), nets and goal banners.
// All geometry is built centered on the field center; the owning group is positioned by DiscView. The pitch is meant to be brightly lit.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { K, TAU, CA, CB } from './fx3d.js';
import { DISC } from '../shared/disc.js';
import { toyFloorTexture } from './world3d.js';
import { WORLDS } from './worlds.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const cA = new THREE.Color(CA), cB = new THREE.Color(CB), cW = new THREE.Color(1, 1, 1);
export const GLSL_OUT = '\n#include <colorspace_fragment>\n';
export const PULSE_N = 48; // 0..31 bumpers, 32..35 posts, 36/37 goal frames (top, bottom), 38 rails and walls

export const goalGeom = (map) => {
  const w = map.w, h = map.h, line = map.goalLine || 300, hw = (map.goalW || map.goalH || 320) / 2, depth = map.goalDepth || 130;
  return { w, h, cx: w / 2, line, hw, depth, topY: line, botY: h - line };
};

// ---------------------------------------------------------------- floor
const floorCache = new Map();
export function disposeFloorCache() { for (const v of floorCache.values()) v.tex.dispose(); floorCache.clear(); }

// offsets a convex polygon inward by d (sim units)
function insetPoly(pts, d) {
  const n = pts.length, out = [];
  let cx = 0, cy = 0; for (const p of pts) { cx += p[0] / n; cy += p[1] / n; }
  const lines = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n]; let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy); dx /= l; dy /= l;
    let nx = -dy, ny = dx; if (nx * (cx - a[0]) + ny * (cy - a[1]) < 0) { nx = -nx; ny = -ny; }
    lines.push([a[0] + nx * d, a[1] + ny * d, dx, dy]);
  }
  for (let i = 0; i < n; i++) {
    const p = lines[(i + n - 1) % n], q = lines[i], den = p[2] * q[3] - p[3] * q[2];
    if (Math.abs(den) < 1e-6) { out.push([q[0], q[1]]); continue; }
    const t = ((q[0] - p[0]) * q[3] - (q[1] - p[1]) * q[2]) / den;
    out.push([p[0] + p[2] * t, p[1] + p[3] * t]);
  }
  return out;
}

function floorTexture(map) {
  const key = `v5:${map.id}:${map.w}x${map.h}`;
  let hit = floorCache.get(key); if (hit) return hit;
  const { w, h, cx, line, hw, depth } = goalGeom(map), pad = 70, H = 2048, s = H / (h + 2 * pad), W = Math.round((w + 2 * pad) * s);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const X = (x) => (x + pad) * s, Y = (y) => (y + pad) * s;
  const C0 = '90,238,255', C1 = '255,110,245', CW = '240,246,255';
  const lineG = (col, lw, a, path) => { for (const [m, al] of [[4, 0.09], [2, 0.2], [1, 1]]) { g.strokeStyle = `rgba(${col},${al * a})`; g.lineWidth = Math.max(4, Math.max(lw, 7) * s * m); g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); path(); g.stroke(); } };
  const outline = map.outline || [[0, 0], [w, 0], [w, h], [0, h]];
  g.save(); g.beginPath(); outline.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.closePath(); g.clip();
  // court-style team zones (light tint): team 1 magenta top, team 0 cyan bottom
  for (const t of [1, 0]) {
    const y0 = t === 1 ? 0 : h, y1 = t === 1 ? 800 : h - 800, col = t === 0 ? C0 : C1;
    const gr = g.createLinearGradient(0, Y(y0), 0, Y(y1)); gr.addColorStop(0, `rgba(${col},0.34)`); gr.addColorStop(0.55, `rgba(${col},0.16)`); gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr; g.fillRect(X(0), Math.min(Y(y0), Y(y1)), w * s, Math.abs(Y(y1) - Y(y0)));
  }
  // light court panel in the middle band
  const mg = g.createLinearGradient(0, Y(h * 0.3), 0, Y(h * 0.7)); mg.addColorStop(0, 'rgba(220,235,255,0)'); mg.addColorStop(0.5, 'rgba(220,235,255,0.10)'); mg.addColorStop(1, 'rgba(220,235,255,0)');
  g.fillStyle = mg; g.fillRect(X(0), Y(h * 0.3), w * s, h * 0.4 * s);
  // hash lines and sideline ticks
  g.lineWidth = Math.max(4, 9 * s);
  for (let y = 200; y < h; y += 200) { g.strokeStyle = 'rgba(200,220,255,0.09)'; g.beginPath(); g.moveTo(X(0), Y(y)); g.lineTo(X(w), Y(y)); g.stroke(); }
  for (let x = 300; x < w; x += 300) { g.strokeStyle = 'rgba(200,220,255,0.05)'; g.beginPath(); g.moveTo(X(x), Y(0)); g.lineTo(X(x), Y(h)); g.stroke(); }
  g.strokeStyle = 'rgba(230,240,255,0.45)'; g.lineWidth = Math.max(4, 9 * s);
  for (let y = 100; y < h; y += 100) { const L = y % 500 === 0 ? 50 : 24; g.beginPath(); g.moveTo(X(0), Y(y)); g.lineTo(X(L), Y(y)); g.moveTo(X(w), Y(y)); g.lineTo(X(w - L), Y(y)); g.stroke(); }
  g.restore();
  // wing tunnels (disc1): darker lane between the long rails and the side wall, with directional chevrons
  {
    const rails = (map.solids || []).filter((s) => s.kind === 'bumper' && Math.abs(s.x1 - s.x2) < 1 && Math.abs(s.y1 - s.y2) >= 300);
    for (const left of [true, false]) {
      const rs = rails.filter((s) => (s.x1 < cx) === left); if (!rs.length) continue;
      const y0 = Math.min(...rs.map((s) => Math.min(s.y1, s.y2))), y1 = Math.max(...rs.map((s) => Math.max(s.y1, s.y2))), rx = rs[0].x1;
      const xa = left ? 0 : rx, xb = left ? rx : w;
      g.save(); g.beginPath(); outline.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.closePath(); g.clip();
      const lg = g.createLinearGradient(X(xa), 0, X(xb), 0); lg.addColorStop(left ? 0 : 1, 'rgba(6,14,40,0.55)'); lg.addColorStop(left ? 1 : 0, 'rgba(6,14,40,0.3)');
      g.fillStyle = lg; g.fillRect(X(xa), Y(y0), (xb - xa) * s, (y1 - y0) * s);
      for (const dxk of [-70, 70]) { g.strokeStyle = 'rgba(190,225,255,0.3)'; g.lineWidth = Math.max(4, 9 * s); g.setLineDash([60 * s, 34 * s]); g.beginPath(); g.moveTo(X((xa + xb) / 2 + dxk), Y(y0 + 30)); g.lineTo(X((xa + xb) / 2 + dxk), Y(y1 - 30)); g.stroke(); g.setLineDash([]); }
      for (let y = y0 + 60; y < y1 - 40; y += 110) {
        const up = y < h / 2, col = up ? '255,150,250' : '120,236,255', ccx = (xa + xb) / 2, dir = up ? -1 : 1;
        g.strokeStyle = `rgba(${col},0.42)`; g.lineWidth = Math.max(4, 11 * s); g.lineCap = 'round'; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(X(ccx - 60), Y(y - dir * 30)); g.lineTo(X(ccx), Y(y + dir * 24)); g.lineTo(X(ccx + 60), Y(y - dir * 30)); g.stroke();
      }
      g.restore();
    }
  }
  const ins = insetPoly(outline, 34), bg = g.createLinearGradient(0, Y(0), 0, Y(h));
  bg.addColorStop(0, `rgba(${C1},0.8)`); bg.addColorStop(0.42, 'rgba(235,242,255,0.65)'); bg.addColorStop(0.58, 'rgba(235,242,255,0.65)'); bg.addColorStop(1, `rgba(${C0},0.8)`);
  g.strokeStyle = bg; g.lineWidth = Math.max(4, 9 * s); g.beginPath(); ins.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.closePath(); g.stroke();
  // center line, circles, face-off spots
  const cy = h / 2;
  lineG(CW, 8, 0.95, () => { g.moveTo(X(40), Y(cy)); g.lineTo(X(w - 40), Y(cy)); });
  lineG(C1, 7, 0.95, () => g.arc(X(cx), Y(cy), 260 * s, Math.PI, TAU));
  lineG(C0, 7, 0.95, () => g.arc(X(cx), Y(cy), 260 * s, 0, Math.PI));
  g.fillStyle = 'rgba(255,110,245,0.12)'; g.beginPath(); g.arc(X(cx), Y(cy), 255 * s, Math.PI, TAU); g.fill(); g.fillStyle = 'rgba(90,238,255,0.12)'; g.beginPath(); g.arc(X(cx), Y(cy), 255 * s, 0, Math.PI); g.fill();
  lineG(CW, 3, 0.55, () => g.arc(X(cx), Y(cy), 295 * s, 0, TAU));
  g.fillStyle = 'rgba(235,245,255,0.12)'; g.beginPath(); g.arc(X(cx), Y(cy), 260 * s, 0, TAU); g.fill();
  lineG(CW, 9, 1, () => g.arc(X(cx), Y(cy), 14 * s, 0, TAU));
  for (const fx of [0.27, 0.73]) for (const fy of [0.3, 0.7]) { const col = fy < 0.5 ? C1 : C0; lineG(col, 5, 0.75, () => g.arc(X(w * fx), Y(h * fy), 70 * s, 0, TAU)); lineG(col, 8, 0.9, () => g.arc(X(w * fx), Y(h * fy), 6 * s, 0, TAU)); }
  // goals: crease in front of the line, goal line, cage floor
  for (const top of [true, false]) {
    const gy = top ? line : h - line, sg = top ? 1 : -1, col = top ? C1 : C0, rad = DISC.CREASE_R || 300, back = gy - sg * depth, bub = map.bubble || 900;
    // 3-point bubble: tinted area, glowing arc with tick marks, small label (clipped to the field in front of the goal line)
    g.save(); g.beginPath(); outline.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.closePath(); g.clip();
    g.beginPath(); g.rect(0, top ? Y(gy) : 0, W, top ? H : Y(gy)); g.clip();
    g.fillStyle = `rgba(${col},0.07)`; g.beginPath(); g.arc(X(cx), Y(gy), bub * s, 0, TAU); g.fill();
    lineG(CW, 7, 0.9, () => g.arc(X(cx), Y(gy), bub * s, 0, TAU));
    g.strokeStyle = 'rgba(235,242,255,0.5)'; g.lineWidth = Math.max(4, 9 * s);
    for (let a = 0; a < 360; a += 4) { const r0 = a % 20 === 0 ? 70 : 38, an = a * Math.PI / 180, c = Math.cos(an), sn = Math.sin(an); g.beginPath(); g.moveTo(X(cx + c * bub), Y(gy + sn * bub)); g.lineTo(X(cx + c * (bub - r0)), Y(gy + sn * (bub - r0))); g.stroke(); }
    g.fillStyle = 'rgba(240,246,255,0.7)'; g.font = `800 ${Math.round(30 * s)}px system-ui, Segoe UI, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('3 PT', X(cx + 70), Y(gy + sg * (bub - 40)));
    g.restore();
    // crease: painted zone in the defending team's colour
    g.save(); g.beginPath(); outline.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])))); g.closePath(); g.clip();
    g.fillStyle = `rgba(${col},0.26)`; g.beginPath(); g.arc(X(cx), Y(gy), rad * s, 0, TAU); g.fill();
    g.restore();
    lineG(col, 8, 1, () => g.arc(X(cx), Y(gy), rad * s, top ? 0 : Math.PI, top ? Math.PI : TAU, false));
    g.setLineDash([22 * s, 26 * s]);
    lineG(col, 4, 0.6, () => g.arc(X(cx), Y(gy), (rad + 60) * s, top ? 0 : Math.PI, top ? Math.PI : TAU, false));
    g.setLineDash([]);
    lineG(col, 10, 1, () => { g.moveTo(X(30), Y(gy)); g.lineTo(X(cx - hw), Y(gy)); g.moveTo(X(cx + hw), Y(gy)); g.lineTo(X(w - 30), Y(gy)); });
    lineG(CW, 7, 1, () => { g.moveTo(X(cx - hw), Y(gy)); g.lineTo(X(cx + hw), Y(gy)); });
    g.fillStyle = `rgba(${col},0.10)`; g.fillRect(X(40), Math.min(Y(gy), Y(top ? 0 : h)), (w - 80) * s, Math.abs(Y(gy) - Y(top ? 0 : h)));
    const pg = g.createLinearGradient(0, Y(gy), 0, Y(back)); pg.addColorStop(0, `rgba(${col},0.5)`); pg.addColorStop(1, `rgba(${col},0.22)`);
    g.fillStyle = pg; g.fillRect(X(cx - hw), Math.min(Y(gy), Y(back)), 2 * hw * s, depth * s);
    g.save(); g.beginPath(); g.rect(X(cx - hw), Math.min(Y(gy), Y(back)), 2 * hw * s, depth * s); g.clip();
    g.strokeStyle = `rgba(${col},0.3)`; g.lineWidth = Math.max(4, 9 * s);
    for (let k = -depth * 2; k < 2 * hw + depth * 2; k += 34) { g.beginPath(); g.moveTo(X(cx - hw + k), Y(gy)); g.lineTo(X(cx - hw + k + depth * sg), Y(back)); g.stroke(); }
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  hit = { tex, pad };
  floorCache.set(key, hit);
  if (floorCache.size > 3) { const k0 = floorCache.keys().next().value; floorCache.get(k0).tex.dispose(); floorCache.delete(k0); }
  return hit;
}

function bannerTexture(col, name) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  const css = `#${col.getHexString()}`;
  
  g.strokeStyle = css; g.lineWidth = 6; g.strokeRect(8, 14, 496, 100);
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; g.strokeRect(18, 24, 476, 80);
  g.fillStyle = css; g.font = '900 70px "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '900 64px "Arial Black", Impact, sans-serif'; g.fillText(name, 256, 52); g.font = '800 28px system-ui, sans-serif'; g.fillText('GOAL', 256, 100);
  g.fillStyle = css; for (let i = 0; i < 3; i++) { g.globalAlpha = 0.35 + i * 0.3; for (const sx of [1, -1]) { g.beginPath(); const x = 256 + sx * (160 + i * 26); g.moveTo(x, 44); g.lineTo(x + 18, 68); g.lineTo(x, 92); g.lineTo(x - 2, 92); g.lineTo(x + 16, 68); g.lineTo(x - 2, 44); g.fill(); } }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}

// ---------------------------------------------------------------- shaders
const SOLID_VS = `attribute vec3 aCol3; attribute vec3 aCenter; attribute float aId; attribute float aEm; uniform float uPulse[${PULSE_N}]; varying vec3 vC;
void main(){
  float f=uPulse[int(aId+0.5)];
  vec3 p=aCenter+(position-aCenter)*vec3(1.0+f*0.12,1.0+f*0.05,1.0+f*0.12);
  vec3 n=normalize(normal);
  float sh=0.62+0.5*clamp(dot(n,normalize(vec3(-0.35,0.85,0.4)))*0.5+0.5,0.0,1.0);
  vec3 c=mix(aCol3*sh,aCol3*(1.0+f*1.6),aEm); c+=vec3(f*0.3)*(1.0-aEm*0.4);
  vC=c; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);
}`;
const SOLID_FS = `varying vec3 vC; void main(){ gl_FragColor=vec4(vC,1.0); ${GLSL_OUT} }`;
const NET_VS = `attribute vec3 aCol3; attribute float aSide; uniform float uTime; uniform vec4 uImp[3]; uniform float uAmp[3]; uniform float uFlash[2];
varying vec2 vUv; varying vec3 vC; varying float vGlow; varying float vFlash;
void main(){
  vUv=uv; vC=aCol3; vFlash=aSide<0.5?uFlash[0]:uFlash[1]; vec3 p=position; float glow=0.0; float disp=0.0;
  for(int i=0;i<3;i++){ float age=uTime-uImp[i].w; if(age<0.0||age>2.6) continue; float d=distance(position,uImp[i].xyz);
    disp+=sin(d*1.15-age*16.0)*exp(-d*0.16)*exp(-age*2.2)*uAmp[i]; glow+=exp(-d*d*0.06)*exp(-age*3.2)*uAmp[i]; }
  p+=normal*disp*1.3; vGlow=glow; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);
}`;
const NET_FS = `varying vec2 vUv; varying vec3 vC; varying float vGlow; varying float vFlash;
void main(){
  vec2 q=vec2(vUv.x+vUv.y,vUv.x-vUv.y)*0.8; vec2 f=abs(fract(q)-0.5); float fw=fwidth(q.x)+fwidth(q.y); float ln=smoothstep(0.41-fw,0.49,max(f.x,f.y));
  float lum=ln*(0.8+vFlash*0.9+vGlow*1.4)+0.1+vGlow*0.25+vFlash*0.12;
  gl_FragColor=vec4(vC*(1.5+vGlow*2.0+vFlash*2.0),min(1.0,lum)); ${GLSL_OUT}
}`;

// faceted crystals / nuggets: flat shaded faces (darker glassy), glowing edges from barycentric coordinates; instanced
const CRYS_VS = `attribute vec3 aBary; attribute float aPid; uniform float uPulse[${PULSE_N}]; varying vec3 vB; varying vec3 vN; varying float vF;
void main(){ vB=aBary; float f=uPulse[int(aPid+0.5)]; vF=f; mat4 m=modelMatrix*instanceMatrix; vN=normalize(mat3(m)*normal);
  gl_Position=projectionMatrix*viewMatrix*m*vec4(position*(1.0+f*0.14),1.0); }`;
const CRYS_FS = `uniform vec3 uEdge; uniform vec3 uGlass; uniform float uAlpha; varying vec3 vB; varying vec3 vN; varying float vF;
void main(){
  float l=0.5+0.5*clamp(dot(normalize(vN),normalize(vec3(-0.35,0.8,0.45)))*0.5+0.5,0.0,1.0);
  float e=min(min(vB.x,vB.y),vB.z); float w=fwidth(e)*1.7+0.0001; float edge=1.0-smoothstep(0.0,w,e);
  vec3 c=uGlass*l*(1.0+vF*1.2)+uEdge*edge*(2.8+vF*3.0);
  gl_FragColor=vec4(c,mix(uAlpha,1.0,edge)); ${GLSL_OUT}
}`;
// translucent energy fields: goal diamond field and goal barriers (violet), scanline shimmer, ripple when hit
const ENG_VS = `attribute vec3 aCol3; attribute float aKind; attribute float aSide; varying vec3 vP; varying vec3 vC; varying float vK; varying float vS; varying vec2 vUv;
void main(){ vUv=uv; vC=aCol3; vK=aKind; vS=aSide; vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const ENG_FS = `uniform float uTime; uniform vec4 uHit[3]; uniform float uFlash[2]; varying vec3 vP; varying vec3 vC; varying float vK; varying float vS; varying vec2 vUv;
void main(){
  float scan=0.5+0.5*sin(vP.y*2.2-uTime*0.7+vP.x*0.12+vP.z*0.12);
  float shim=0.5+0.5*sin(vUv.x*1.3+uTime*0.8)*sin(vUv.y*2.1-uTime*0.6);
  float rip=0.0; for(int i=0;i<3;i++){ float age=uTime-uHit[i].z; if(age<0.0||age>2.2) continue; float d=distance(vP.xz,uHit[i].xy)+abs(vP.y-2.5)*0.6; rip+=max(0.0,sin(d*1.2-age*13.0))*exp(-d*0.14)*exp(-age*2.6)*uHit[i].w; }
  float fl=vS<0.5?uFlash[0]:uFlash[1];
  vec3 col=vK>0.5?mix(vec3(0.62,0.46,1.0),vec3(1.0),0.3):vC;
  float edgeV=smoothstep(0.0,0.5,vUv.y)*(1.0-smoothstep(0.0,0.5,5.5-vUv.y));
  float lum=(vK>0.5?0.1+scan*0.07+shim*0.05:0.07+scan*0.05+shim*0.04)+rip*0.5+fl*0.5;
  gl_FragColor=vec4(col*(1.3+rip*1.5+fl*2.0),min(0.85,lum)); ${GLSL_OUT}
}`;

// non-indexed octahedron / cube geometry with barycentric edge coordinates (cube diagonals suppressed)
function crystalGeo(kind) {
  let g;
  if (kind === 'cube') {
    g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(); const n = g.attributes.position.count, b = new Float32Array(n * 3);
    for (let t = 0; t < n / 3; t++) { const o = t * 9, odd = t & 1; const v = odd ? [[1, 1, 0], [0, 1, 0], [0, 1, 1]] : [[1, 0, 0], [1, 1, 0], [1, 0, 1]]; for (let k = 0; k < 3; k++) { b[o + k * 3] = v[k][0]; b[o + k * 3 + 1] = v[k][1]; b[o + k * 3 + 2] = v[k][2]; } }
    g.setAttribute('aBary', new THREE.BufferAttribute(b, 3));
  } else {
    g = new THREE.OctahedronGeometry(1, 0); if (g.index) g = g.toNonIndexed(); const n = g.attributes.position.count, b = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) b[i * 3 + (i % 3)] = 1;
    g.setAttribute('aBary', new THREE.BufferAttribute(b, 3));
  }
  g.deleteAttribute('uv'); return g;
}

// ---------------------------------------------------------------- build
// Returns { floor, solids, nets, banners, pulse, uniforms, pids, dispose }. `pids[i]` = pulse id of map.solids[i] (or -1).
export function buildStatic(map, group, themed = false) {
  const gg = goalGeom(map), W = map.w * K, H = map.h * K, cx = map.w / 2, cy = map.h / 2;
  const lx = (x) => (x - cx) * K, lz = (y) => (y - cy) * K;
  const th = map.theme || {}, acc = new THREE.Color(th.accent || '#4fd8ff'), acc2 = new THREE.Color(th.accent2 || '#ff4fa8');
  const st = { pulse: new Float32Array(PULSE_N), uniforms: {}, geos: [], mats: [], tex: [], pids: [], banners: [] };
  const ft = themed ? toyFloorTexture(map, WORLDS[map.theme.world]) : floorTexture(map);
  const fg = new THREE.PlaneGeometry(W + 2 * ft.pad * K, H + 2 * ft.pad * K); fg.rotateX(-Math.PI / 2);
  const fm = new THREE.MeshBasicMaterial({ map: ft.tex, transparent: true, depthWrite: false, toneMapped: false, color: themed ? new THREE.Color(1, 1, 1) : new THREE.Color(1.15, 1.15, 1.15) });
  if (themed) st.tex.push(ft.tex);
  const floor = new THREE.Mesh(fg, fm); floor.position.y = 0.06; floor.renderOrder = 2; floor.frustumCulled = false; group.add(floor); st.floor = floor; st.geos.push(fg); st.mats.push(fm);

  const parts = [], tmp = new THREE.Color();
  const part = (geo, col, id, em, fn = null, ccx = 0, ccy = 0, ccz = 0) => {
    geo.deleteAttribute('uv');
    const n = geo.attributes.position.count, c = new Float32Array(n * 3), ce = new Float32Array(n * 3), ids = new Float32Array(n).fill(id), ems = new Float32Array(n).fill(em), p = geo.attributes.position.array;
    for (let i = 0; i < n; i++) { const cc = fn ? fn(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) : col; c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b; ce[i * 3] = ccx; ce[i * 3 + 1] = ccy; ce[i * 3 + 2] = ccz; }
    geo.setAttribute('aCol3', new THREE.BufferAttribute(c, 3)); geo.setAttribute('aCenter', new THREE.BufferAttribute(ce, 3)); geo.setAttribute('aId', new THREE.BufferAttribute(ids, 1)); geo.setAttribute('aEm', new THREE.BufferAttribute(ems, 1));
    parts.push(geo);
  };
  // lit, court-style materials (clearly readable under the stadium lights)
  const body = new THREE.Color(0x5b6a98), bodyB = new THREE.Color(0x7d8cb8), stadium = new THREE.Color(0x3a4468), wallBody = new THREE.Color(0x66759f);
  // gradient along the long axis: magenta (team 1) top, cyan (team 0) bottom, white mid
  const railCol = (z, mul = 2.2) => { const t = clamp(z / H + 0.5, 0, 1); if (t < 0.5) tmp.copy(cB).lerp(cW, smooth(0.3, 0.5, t)); else tmp.copy(cW).lerp(cA, smooth(0.5, 0.7, t)); return tmp.clone().multiplyScalar(mul); };

  // oriented box along segment p1..p2 (local units)
  const seg = (x1, z1, x2, z2, sy, sz, y, segLen = 8) => {
    const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
    const g = new THREE.BoxGeometry(Math.max(L, 0.01), sy, sz, Math.max(1, Math.ceil(L / segLen)), 1, 1);
    g.rotateY(-a); g.translate((x1 + x2) / 2, y, (z1 + z2) / 2); return g;
  };
  const cyl = (r, hgt, x, y, z, seg2 = 18) => { const g = new THREE.CylinderGeometry(r, r * 1.04, hgt, seg2); g.translate(x, y, z); return g; };
  const tor = (r, tube, x, y, z) => { const g = new THREE.TorusGeometry(r, tube, 6, 24); g.rotateX(Math.PI / 2); g.translate(x, y, z); return g; };

  let bi = 0, pi = 0; const crystals = [], barriers = [];
  for (const s of map.solids || []) {
    if (s.kind === 'gate') { st.pids.push(-1); continue; }
    const x1 = lx(s.x1), z1 = lz(s.y1), x2 = lx(s.x2), z2 = lz(s.y2), rw = s.r * K, L = Math.hypot(x2 - x1, z2 - z1), mx = (x1 + x2) / 2, mz = (z1 + z2) / 2, pillar = L < 0.01;
    let nx = 0, nz = 0; if (!pillar) { nx = -(z2 - z1) / L; nz = (x2 - x1) / L; if (nx * -mx + nz * -mz < 0) { nx = -nx; nz = -nz; } }
    if (s.kind === 'wall') {
      const Hh = 2.4, off = rw * 0.55, off2 = rw + 0.03;
      part(seg(x1, z1, x2, z2, Hh, rw * 2, Hh / 2), wallBody, 38, 0);
      part(cyl(rw, Hh, x1, Hh / 2, z1), wallBody, 38, 0);
      part(seg(x1 + nx * off, z1 + nz * off, x2 + nx * off, z2 + nz * off, 0.3, 0.6, Hh + 0.1), null, 38, 1, (x, y, z) => railCol(z));
      part(seg(x1 + nx * off2, z1 + nz * off2, x2 + nx * off2, z2 + nz * off2, 0.14, 0.1, 0.5), null, 38, 1, (x, y, z) => railCol(z, 1.6));
      // arena panelling: mid trim line + vertical seams every ~12 units with a team-tinted glow
      part(seg(x1 + nx * off2, z1 + nz * off2, x2 + nx * off2, z2 + nz * off2, 0.1, 0.08, 1.45), null, 38, 1, (x, y, z) => railCol(z, 0.7));
      const ang = Math.atan2(z2 - z1, x2 - x1), nSeam = Math.floor(L / 12);
      for (let k = 1; k <= nSeam; k++) {
        const t = k / (nSeam + 1), px = x1 + (x2 - x1) * t + nx * off2, pz = z1 + (z2 - z1) * t + nz * off2;
        const sm = new THREE.BoxGeometry(0.16, Hh - 0.6, 0.1); sm.rotateY(-ang); sm.translate(px, Hh / 2 + 0.15, pz);
        part(sm, null, 38, 1, (x, y, z) => railCol(z, (k & 3) === 0 ? 1.8 : 0.45));
      }
      st.pids.push(38);
    } else if (s.kind === 'post') {
      const id = 32 + (pi++ & 3), top = z1 < 0, col = top ? cB : cA;
      part(cyl(rw * 0.85, 4.2, x1, 2.1, z1), bodyB, id, 0, null, x1, 2.1, z1);
      for (const yy of [0.5, 3.5]) part(tor(rw * 1.05, 0.2, x1, yy, z1), col.clone().multiplyScalar(2.6), id, 1, null, x1, yy, z1);
      const orb = new THREE.SphereGeometry(rw * 0.8, 14, 10); orb.translate(x1, 4.7, z1); part(orb, col.clone().multiplyScalar(3), id, 1, null, x1, 4.7, z1);
      st.pids.push(id);
    } else if (s.kind === 'cage') {
      const top = mz < 0, col = top ? cB : cA, gid = top ? 36 : 37, hot = col.clone().multiplyScalar(2.4);
      part(seg(x1, z1, x2, z2, 1.0, rw * 2, 0.5), bodyB, gid, 0);
      part(seg(x1, z1, x2, z2, 0.22, 0.5, 1.05), hot, gid, 1);
      part(seg(x1, z1, x2, z2, 0.3, 0.4, 6.5), hot, gid, 1);
      for (const [px, pz] of [[x1, z1], [x2, z2]]) part(cyl(0.3, 6.5, px, 3.25, pz, 8), hot, gid, 1);
      st.pids.push(gid);
    } else if (s.kind === 'barrier') { // goal barrier: translucent energy field in a frame (disc only), built below
      barriers.push([x1, z1, x2, z2, rw]);
      const ang = Math.atan2(z2 - z1, x2 - x1), vc = new THREE.Color(0.7, 0.55, 1.0).multiplyScalar(2.3);
      for (const [px, pz] of [[x1, z1], [x2, z2]]) { part(cyl(0.45, 6, px, 3, pz, 6), vc, 38, 1); part(cyl(0.8, 0.5, px, 0.25, pz, 6), bodyB, 38, 0); }
      part(seg(x1, z1, x2, z2, 0.22, 0.4, 5.9, 6), vc, 38, 1); part(seg(x1, z1, x2, z2, 0.22, 0.4, 0.5, 6), vc, 38, 1);
      void ang; st.pids.push(-1);
    } else { // bumper
      const id = bi++ & 31, pin = (s.e || 0) >= 1, Hh = 3.0, rim = acc.clone().multiplyScalar(pin ? 3 : 2), base = acc2.clone().multiplyScalar(pin ? 2.2 : 1.5);
      if (pillar && pin) { // glowing bumper pod: dark base, bright emissive band, domed glowing cap, pulse ring on hit
        const Hp = 2.6;
        part(cyl(rw, Hp, mx, Hp / 2, mz, 28), body, id, 0, null, mx, Hp / 2, mz);
        part(tor(rw * 1.0, 0.3, mx, 1.5, mz), rim, id, 1, null, mx, 1.5, mz);
        part(tor(rw * 1.06, 0.18, mx, 0.28, mz), base, id, 1, null, mx, 0.3, mz);
        const dome = new THREE.SphereGeometry(rw * 0.82, 20, 8, 0, TAU, 0, Math.PI / 2); dome.translate(mx, Hp, mz); part(dome, rim.clone().multiplyScalar(0.55), id, 1, null, mx, Hp, mz);
        part(tor(rw * 0.55, 0.14, mx, Hp + rw * 0.58, mz), cW.clone().multiplyScalar(2.2), id, 1, null, mx, Hp, mz);
      } else if (pillar) { // crystal island: faceted floating octahedron over a hex plinth whose footprint matches the collision radius
        part(cyl(rw, 0.9, mx, 0.45, mz, 6), body, id, 0, null, mx, 0.45, mz);
        part(tor(rw * 0.98, 0.14, mx, 0.95, mz), base, id, 1, null, mx, 0.9, mz);
        part(cyl(rw * 0.45, 0.5, mx, 1.15, mz, 6), bodyB, id, 0, null, mx, 1.1, mz);
        crystals.push([mx, mz, rw, id, pin]);
      } else { // faceted prism rail with chevron light strips
        const ex = -(z2 - z1) / L, ez = (x2 - x1) / L, ux = (x2 - x1) / L, uz = (z2 - z1) / L;
        part(seg(x1, z1, x2, z2, 2.0, rw * 2, 1.0), body, id, 0, null, mx, 1.0, mz);
        part(seg(x1, z1, x2, z2, 1.1, rw * 1.1, 2.55), bodyB, id, 0, null, mx, 2.5, mz);
        for (const [px, pz] of [[x1, z1], [x2, z2]]) { part(cyl(rw, 2.0, px, 1.0, pz, 6), body, id, 0, null, mx, 1.0, mz); part(cyl(rw * 0.6, 1.1, px, 2.55, pz, 6), bodyB, id, 0, null, mx, 2.5, mz); part(tor(rw * 0.62, 0.14, px, 3.15, pz), rim, id, 1, null, mx, 3.1, mz); }
        for (const sd of [-1, 1]) {
          const a = rw * 0.58 * sd, b = (rw + 0.04) * sd;
          part(seg(x1 + ex * a, z1 + ez * a, x2 + ex * a, z2 + ez * a, 0.22, 0.22, 3.15, 6), rim, id, 1, null, mx, 3.1, mz);
          part(seg(x1 + ex * b, z1 + ez * b, x2 + ex * b, z2 + ez * b, 0.14, 0.2, 0.35, 6), base, id, 1, null, mx, 0.3, mz);
          // chevron/dash light strip on the face
          part(seg(x1 + ex * b, z1 + ez * b, x2 + ex * b, z2 + ez * b, 0.4, 0.06, 1.3, 1.1), null, id, 1, (x, y, z) => { const t = (((x - x1) * ux + (z - z1) * uz) / 2.2); return rim.clone().multiplyScalar((Math.floor(t) & 1) ? 0.9 : 0.12); }, mx, 1.3, mz);
        }
      }
      st.pids.push(id);
    }
  }
  // goals: diamond ring over the mouth, no wall behind the cage (physical cage is unchanged)
  const diamondShapes = [];
  for (const top of [true, false]) {
    const gl = top ? gg.topY : gg.botY, z = lz(gl), col = top ? cB : cA, gid = top ? 36 : 37, hot = col.clone().multiplyScalar(2.4), hwk = gg.hw * K, dz = top ? -1 : 1;
    const corners = [[-hwk - 0.5, 4.7], [0, 11], [hwk + 0.5, 4.7], [0, 0.5]];
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const bg = new THREE.BoxGeometry(len, 0.45, 0.45); bg.rotateZ(ang); bg.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z); part(bg, hot, gid, 1);
    }
    for (const c of corners) { const bg = new THREE.OctahedronGeometry(0.7, 0); bg.translate(c[0], c[1], z); part(bg, col.clone().multiplyScalar(3), gid, 1); }
    diamondShapes.push({ corners, z, top });
  }
  // stadium wall filling the area outside the chamfered outline (inside a frame around the field)
  if (map.outline) {
    const m = 12, sh = new THREE.Shape();
    sh.moveTo(-W / 2 - m, H / 2 + m); sh.lineTo(W / 2 + m, H / 2 + m); sh.lineTo(W / 2 + m, -H / 2 - m); sh.lineTo(-W / 2 - m, -H / 2 - m); sh.closePath();
    const hole = new THREE.Path(); map.outline.forEach((p, i) => (i ? hole.lineTo(lx(p[0]), -lz(p[1])) : hole.moveTo(lx(p[0]), -lz(p[1])))); hole.closePath(); sh.holes.push(hole);
    const eg = new THREE.ExtrudeGeometry(sh, { depth: 2.4, bevelEnabled: false }); eg.rotateX(-Math.PI / 2); // (x,y,z) -> (x,z,-y): shape y holds -z
    part(eg, stadium, 38, 0);
  }
  const sg = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)), false);
  parts.forEach((p) => p.dispose());
  const sm = new THREE.ShaderMaterial({ vertexShader: SOLID_VS, fragmentShader: SOLID_FS, uniforms: { uPulse: { value: st.pulse } } });
  const solids = new THREE.Mesh(sg, sm); solids.frustumCulled = false; group.add(solids); st.solids = solids; st.geos.push(sg); st.mats.push(sm);

  // crystal islands (instanced, decor motion only: collision is unchanged) and floating nugget cubes
  const octG = crystalGeo('oct'), cubeG = crystalGeo('cube'), nCr = crystals.length;
  const mkInst = (geo, n, mat, pid) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); const a = new Float32Array(Math.max(1, n)).fill(pid); geo.setAttribute('aPid', new THREE.InstancedBufferAttribute(a, 1)); m.count = n; return m; };
  const crMat = new THREE.ShaderMaterial({ vertexShader: CRYS_VS, fragmentShader: CRYS_FS, uniforms: { uPulse: { value: st.pulse }, uEdge: { value: acc.clone() }, uGlass: { value: acc.clone().multiplyScalar(0.2).add(new THREE.Color(0.04, 0.07, 0.16)) }, uAlpha: { value: 1 } } });
  const crMesh = mkInst(octG, nCr, crMat, 0); crMesh.renderOrder = 3;
  if (nCr) { const a = crMesh.geometry.attributes.aPid.array; crystals.forEach((c, i) => { a[i] = c[3]; }); }
  group.add(crMesh);
  const nugs = []; // [x, y, z, size, phase]
  for (const top of [true, false]) {
    const zl = lz(top ? gg.topY : gg.botY), dz = top ? -1 : 1, hwk = gg.hw * K;
    for (let k = 0; k < 8; k++) { const sx = k < 4 ? -1 : 1, j = k % 4; nugs.push([sx * (hwk + 5 + j * 4.5), 2.2 + (j % 2) * 1.6 + j * 0.5, zl - dz * (3 + j * 3.5), 0.95 + (j % 3) * 0.2, k * 1.3 + (top ? 0 : 2)]); }
  }
  for (const s of map.solids || []) {
    if (s.kind !== 'bumper' || Math.abs(s.x1 - s.x2) > 1 || Math.abs(s.y1 - s.y2) < 300) continue;
    const xin = (s.x1 < cx ? 1 : -1) * (s.r * K + 3.2);
    for (let k = 0; k < 4; k++) { const t = 0.15 + k * 0.23; nugs.push([lx(s.x1) + xin, 5 + (k & 1) * 0.8, lz(s.y1 + (s.y2 - s.y1) * t), 0.9 + (k % 2) * 0.25, k * 0.9 + s.y1 * 0.01]); }
  }
  if (nugs.length > 56) nugs.length = 56;
  const ngMat = new THREE.ShaderMaterial({ vertexShader: CRYS_VS, fragmentShader: CRYS_FS, transparent: true, depthWrite: false, uniforms: { uPulse: { value: st.pulse }, uEdge: { value: new THREE.Color(0.75, 0.95, 1).multiplyScalar(0.9) }, uGlass: { value: new THREE.Color(0.35, 0.55, 0.85) }, uAlpha: { value: 0.28 } } });
  const ngMesh = mkInst(cubeG, nugs.length, ngMat, 38); ngMesh.renderOrder = 6; group.add(ngMesh);

  // energy fields: goal diamonds (team tint) + goal barriers (violet)
  const engParts = [];
  const addEng = (geo, kind, side, col, uvFn) => {
    const n = geo.attributes.position.count, p = geo.attributes.position.array, uv = geo.attributes.uv.array, c = new Float32Array(n * 3), kd = new Float32Array(n).fill(kind), sd = new Float32Array(n).fill(side);
    for (let i = 0; i < n; i++) { if (uvFn) uvFn(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], uv, i * 2); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    geo.setAttribute('aCol3', new THREE.BufferAttribute(c, 3)); geo.setAttribute('aKind', new THREE.BufferAttribute(kd, 1)); geo.setAttribute('aSide', new THREE.BufferAttribute(sd, 1)); engParts.push(geo);
  };
  for (const d of diamondShapes) {
    const sh = new THREE.Shape(); d.corners.forEach((c, i) => { const px = c[0] * 0.93, py = 4.7 + (c[1] - 4.7) * 0.93; i ? sh.lineTo(px, py) : sh.moveTo(px, py); }); sh.closePath();
    const g = new THREE.ShapeGeometry(sh); g.translate(0, 0, d.z); addEng(g, 0, d.top ? 0 : 1, d.top ? cB : cA, null);
  }
  for (const [x1, z1, x2, z2] of barriers) {
    const L = Math.hypot(x2 - x1, z2 - z1), g = new THREE.PlaneGeometry(Math.max(L, 0.5), 5.4, 1, 1); g.rotateY(-Math.atan2(z2 - z1, x2 - x1)); g.translate((x1 + x2) / 2, 3.2, (z1 + z2) / 2);
    addEng(g, 1, 0, cW, (x, y, z, uv, i) => { uv[i] = x + z; uv[i + 1] = y; });
  }
  st.eng = { uTime: { value: 0 }, uHit: { value: [new THREE.Vector4(0, 0, -9, 0), new THREE.Vector4(0, 0, -9, 0), new THREE.Vector4(0, 0, -9, 0)] }, uFlash: { value: [0, 0] } };
  let engMesh = null, engGeo = null, engMat = null;
  if (engParts.length) {
    engGeo = mergeGeometries(engParts, false); engParts.forEach((p) => p.dispose());
    engMat = new THREE.ShaderMaterial({ vertexShader: ENG_VS, fragmentShader: ENG_FS, uniforms: st.eng, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    engMesh = new THREE.Mesh(engGeo, engMat); engMesh.frustumCulled = false; engMesh.renderOrder = 5; group.add(engMesh); st.geos.push(engGeo); st.mats.push(engMat);
  }
  st.hitI = 0;
  st.barrierHit = (x, z, amp, t) => { const h = st.eng.uHit.value[st.hitI]; st.hitI = (st.hitI + 1) % 3; h.set(x, z, t, amp); };
  const MA = new Float32Array(1);
  void MA;
  // idle motion for the decor (matrices only; no allocations)
  st.update = (t) => {
    st.eng.uTime.value = t;
    const ca = crMesh.instanceMatrix.array;
    for (let i = 0; i < nCr; i++) {
      const c = crystals[i], ph = c[0] * 0.013 + c[1] * 0.007, th = t * 0.35 + ph, cs = Math.cos(th), sn = Math.sin(th), R = c[2] * 0.92, sy = 2.4 + c[2] * 0.35, y = 3.7 + Math.sin(t * 1.1 + ph) * 0.25, o = i * 16;
      ca[o] = cs * R; ca[o + 1] = 0; ca[o + 2] = -sn * R; ca[o + 3] = 0; ca[o + 4] = 0; ca[o + 5] = sy; ca[o + 6] = 0; ca[o + 7] = 0; ca[o + 8] = sn * R; ca[o + 9] = 0; ca[o + 10] = cs * R; ca[o + 11] = 0; ca[o + 12] = c[0]; ca[o + 13] = y; ca[o + 14] = c[1]; ca[o + 15] = 1;
    }
    crMesh.instanceMatrix.needsUpdate = true;
    const na = ngMesh.instanceMatrix.array;
    for (let i = 0; i < nugs.length; i++) {
      const n = nugs[i], th = t * 0.5 + n[4], cs = Math.cos(th), sn = Math.sin(th), S = n[3], o = i * 16, y = n[1] + Math.sin(t * 0.9 + n[4] * 1.7) * 0.35;
      na[o] = cs * S; na[o + 1] = 0; na[o + 2] = -sn * S; na[o + 3] = 0; na[o + 4] = 0; na[o + 5] = S; na[o + 6] = 0; na[o + 7] = 0; na[o + 8] = sn * S; na[o + 9] = 0; na[o + 10] = cs * S; na[o + 11] = 0; na[o + 12] = n[0]; na[o + 13] = y; na[o + 14] = n[2]; na[o + 15] = 1;
    }
    ngMesh.instanceMatrix.needsUpdate = true;
  };
  st.update(0);
  st.geos.push(octG, cubeG); st.mats.push(crMat, ngMat);

  // nets (back + two sides + roof) for each cage; side 0 = top goal (team 1 magenta), 1 = bottom goal (team 0 cyan)
  const netParts = [], NH = 6.5, hwk = gg.hw * K, dk = gg.depth * K;
  const addPlane = (geo, side, col, uvFn) => {
    const n = geo.attributes.position.count, p = geo.attributes.position.array, uv = geo.attributes.uv.array, c = new Float32Array(n * 3), sd = new Float32Array(n).fill(side);
    for (let i = 0; i < n; i++) { uvFn(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], uv, i * 2); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    geo.setAttribute('aCol3', new THREE.BufferAttribute(c, 3)); geo.setAttribute('aSide', new THREE.BufferAttribute(sd, 1)); netParts.push(geo);
  };
  const uvWall = (x, y, z, uv, i) => { uv[i] = x + z; uv[i + 1] = y; };
  for (const top of [true, false]) {
    const side = top ? 0 : 1, col = top ? cB : cA, zl = lz(top ? gg.topY : gg.botY), dz = top ? -1 : 1;
    const back = new THREE.PlaneGeometry(2 * hwk, NH, Math.max(2, Math.round(2 * hwk)), 6); back.translate(0, NH / 2, zl + dz * dk); addPlane(back, side, col, uvWall);
    for (const sx of [-1, 1]) { const sp = new THREE.PlaneGeometry(dk, NH, Math.max(2, Math.round(dk)), 6); sp.rotateY(Math.PI / 2); sp.translate(sx * hwk, NH / 2, zl + dz * dk / 2); addPlane(sp, side, col, uvWall); }
    const roof = new THREE.PlaneGeometry(2 * hwk, dk, Math.max(2, Math.round(2 * hwk)), Math.max(2, Math.round(dk))); roof.rotateX(-Math.PI / 2); roof.translate(0, NH, zl + dz * dk / 2); addPlane(roof, side, col, (x, y, z, uv, i) => { uv[i] = x; uv[i + 1] = z; });
  }
  const ng = mergeGeometries(netParts, false); netParts.forEach((p) => p.dispose());
  st.uniforms = { uTime: { value: 0 }, uImp: { value: [new THREE.Vector4(0, 0, 0, -9), new THREE.Vector4(0, 0, 0, -9), new THREE.Vector4(0, 0, 0, -9)] }, uAmp: { value: [0, 0, 0] }, uFlash: { value: [0, 0] } };
  const nm = new THREE.ShaderMaterial({ vertexShader: NET_VS, fragmentShader: NET_FS, uniforms: st.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const nets = new THREE.Mesh(ng, nm); nets.frustumCulled = false; nets.renderOrder = 4; group.add(nets); st.nets = nets; st.geos.push(ng); st.mats.push(nm);

  // hologram banners (top, bottom), facing the camera
  for (const top of [true, false]) {
    const tex = bannerTexture(top ? cB : cA, top ? 'MAGENTA' : 'CYAN'), bg = new THREE.PlaneGeometry(26, 6.5);
    const bm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, color: new THREE.Color(1.4, 1.4, 1.4) });
    const bn = new THREE.Mesh(bg, bm); bn.position.set(0, 15.5, lz(top ? gg.topY : gg.botY)); bn.renderOrder = 5; bn.frustumCulled = false; group.add(bn);
    st.banners.push(bn); st.geos.push(bg); st.mats.push(bm); st.tex.push(tex);
  }
  if (themed) for (const m of [solids, crMesh, ngMesh, nets, ...(engMesh ? [engMesh] : []), ...st.banners]) m.visible = false; // the KayKit world (client/world3d.js) replaces the neon set
  st.dispose = () => {
    for (const m of [floor, solids, nets, crMesh, ngMesh, ...(engMesh ? [engMesh] : []), ...st.banners]) group.remove(m);
    st.geos.forEach((g) => g.dispose()); st.mats.forEach((m) => m.dispose()); st.tex.forEach((t) => t.dispose());
  };
  return st;
}
