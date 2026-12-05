// Hero portraits and the live loadout preview, drawn with the same KayKit heroes as the match (client/kaykit3d.js).
//   heroThumb(skin, team, size) -> Promise<dataURL>   cached, rendered one at a time on a private small WebGL context
//   createHeroStage(canvas)     -> { set(skin, team), resize(), dispose() }   a slowly turning, animated hero for the loadout screen
import * as THREE from 'three';
import { createHero } from './kaykit3d.js';
import { heroOfSkin, kitOfSkin } from '../shared/looks.js';

let gl = null, scene = null, cam = null, size = 0;
const cache = new Map();
let queue = Promise.resolve();

function stage(px) {
  if (!gl) {
    const c = document.createElement('canvas');
    gl = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true });
    gl.setClearColor(0x000000, 0); gl.toneMapping = THREE.NeutralToneMapping; gl.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa7b5, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-3, 6, 7); scene.add(key);
    cam = new THREE.PerspectiveCamera(24, 1, 0.1, 100);
  }
  if (size !== px) { gl.setSize(px, px, false); size = px; }
  return { gl, scene, cam };
}

// frame the hero: 'bust' = head and shoulders, 'full' = whole body
function frame(R, cam, mode) {
  const h = R.height || 10, y = mode === 'bust' ? h * 0.68 : h * 0.5, d = mode === 'bust' ? h * 1.75 : h * 2.55;
  cam.position.set(0, y + h * 0.04, d); cam.lookAt(0, y, 0);
}

const ready = (R) => new Promise((res) => R.whenReady(res));

export function heroThumb(skin, team = 0, px = 128, mode = 'bust') {
  const key = `${skin}|${team}|${px}|${mode}`;
  let p = cache.get(key);
  if (!p) {
    p = new Promise((resolve) => {
      queue = queue.then(async () => {
        try {
          const hero = heroOfSkin(skin), R = createHero({ hero, team, kit: kitOfSkin(skin), scale: 1 });
          await ready(R); await R.ready_textures; R.update(1 / 30, 0, { alive: true }); R.update(1 / 30, 0.2, { alive: true });
          const S = stage(px); S.scene.add(R.root); frame(R, S.cam, mode); S.gl.render(S.scene, S.cam);
          const url = S.gl.domElement.toDataURL('image/png'); S.scene.remove(R.root); R.dispose();
          resolve(url);
        } catch (e) { console.warn('thumb failed', e); resolve(''); }
        await new Promise((r) => setTimeout(r, 16));
      });
    });
    cache.set(key, p);
  }
  return p;
}

export function createHeroStage(canvas) {
  const g = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  g.setClearColor(0x000000, 0); g.toneMapping = THREE.NeutralToneMapping;
  const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xffffff, 0x9aa7b5, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-3, 6, 7); sc.add(key);
  const cm = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 0.5, 40), new THREE.MeshLambertMaterial({ color: 0xffffff })); disc.position.y = -0.25; sc.add(disc);
  let R = null, cur = '', t = 0, raf = 0, last = performance.now(), dead = false, forced = null;
  const api = {
    set(skin, team = 0) {
      const k = `${skin}|${team}`; if (k === cur) return; cur = k;
      const old = R; const nr = createHero({ hero: heroOfSkin(skin), team, kit: kitOfSkin(skin), scale: 1 });
      disc.material.color.setHex(team ? 0xff4a3d : 0x2f7bff);
      nr.whenReady(() => { if (dead || cur !== k) { nr.dispose(); return; } if (old) { sc.remove(old.root); old.dispose(); } R = nr; sc.add(nr.root); nr.root.rotation.y = 0.5; });
    },
    cheer(on) { forced = on; },
    resize() { const w = canvas.clientWidth || 260, h = canvas.clientHeight || 300; g.setPixelRatio(Math.min(2, devicePixelRatio || 1)); g.setSize(w, h, false); cm.aspect = w / h; cm.updateProjectionMatrix(); },
    dispose() { dead = true; cancelAnimationFrame(raf); if (R) R.dispose(); g.dispose(); },
  };
  const loop = (now) => {
    if (dead) return; raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    if (R) {
      R.root.rotation.y += dt * 0.6; R.update(dt, t, { alive: true, celebrate: forced ?? Math.floor(t / 4) % 2 === 1, speed01: 0 });
      const h = R.height || 10; cm.position.set(0, h * 0.62, h * 2.9); cm.lookAt(0, h * 0.47, 0);
    }
    g.render(sc, cm);
  };
  api.resize(); raf = requestAnimationFrame(loop);
  return api;
}
