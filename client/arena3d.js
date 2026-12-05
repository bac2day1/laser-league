// Arena content for one map: reflective painted floor, solid obstacles with footings, emitter hubs (spin / sweep / orbit / ring)
// and node holograms. Used by the live renderer and by thumbnails.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { floorMaps } from './atlas.js';
import { HUB_R } from '../shared/maps.js';
import { PAD_R } from '../shared/sim.js';
import { K, wx, wz, hdr, CN, BEAM_Y, VERT } from './fx3d.js';

export const tagRefl = (o) => { o.traverse((c) => c.layers.enable(2)); return o; };

const padMat = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uBase: { value: new THREE.Color() }, uColA: { value: hdr(0x2f7bff, 4.4) }, uColB: { value: hdr(0xff4a3d, 3) }, uV: { value: 0 }, uTime: { value: 0 } },
  vertexShader: VERT,
  fragmentShader: `uniform vec3 uBase,uColA,uColB; uniform float uV,uTime; varying vec2 vUv;
    void main(){ vec2 p=vUv*2.0-1.0; float r=length(p); float ang=atan(p.y,p.x)/6.2831853+0.5;
      float ring=smoothstep(0.74,0.78,r)*smoothstep(1.0,0.95,r); float ring2=smoothstep(0.55,0.57,r)*smoothstep(0.62,0.6,r)*0.5;
      float on=step(ang,abs(uV)); vec3 col=uV<0.0?uColA:uColB; float pulse=0.5+0.5*sin(uTime*3.0);
      vec3 c=uBase*(ring*0.7+ring2*0.5)+col*on*ring*1.4+uBase*smoothstep(0.55,0.0,r)*(0.05+0.03*pulse);
      float a=clamp(ring+ring2+smoothstep(0.55,0.0,r)*0.4,0.0,1.0); gl_FragColor=vec4(c,a); }`,
});

export function floorMaterial(map, refl) {
  const maps = floorMaps(map);
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; return t; };
  const color = tex(maps.color, true);
  const m = new THREE.MeshStandardMaterial({ map: color, emissiveMap: color, emissive: 0xffffff, emissiveIntensity: 0.26, bumpMap: tex(maps.bump, false), bumpScale: 1.4, roughnessMap: tex(maps.rough, false), roughness: 1, metalness: 0.2, envMapIntensity: 1.1 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRefl = refl.tex; sh.uniforms.uRM = refl.matrix; sh.uniforms.uReflK = refl.k;
    sh.vertexShader = 'uniform mat4 uRM; varying vec4 vRu;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRu = uRM * modelMatrix * vec4(position, 1.0);');
    sh.fragmentShader = 'uniform sampler2D uRefl; uniform float uReflK; varying vec4 vRu;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (uReflK > 0.001) {
        vec2 ruv = vRu.xy / vRu.w + normal.xy * 0.012; float bl = 0.003 + roughnessFactor * 0.01;
        vec3 rc = texture2D(uRefl, ruv).rgb * 0.4 + texture2D(uRefl, ruv + vec2(bl, 0.0)).rgb * 0.15 + texture2D(uRefl, ruv - vec2(bl, 0.0)).rgb * 0.15 + texture2D(uRefl, ruv + vec2(0.0, bl)).rgb * 0.15 + texture2D(uRefl, ruv - vec2(0.0, bl)).rgb * 0.15;
        float fr = 0.35 + 0.65 * pow(max(1.0 - abs(dot(normal, normalize(vViewPosition))), 0.0), 2.0);
        totalEmissiveRadiance += rc * uReflK * clamp(1.2 - roughnessFactor * 1.1, 0.1, 1.0) * fr;
      }`);
  };
  m.customProgramCacheKey = () => 'floorRefl';
  return m;
}

export function buildArena(map, G, res, refl, { lights = true } = {}) {
  const A = { hubs: [], pads: [], walls: [] };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry((map.w || 1600) * K, (map.h || 900) * K), floorMaterial(map, refl));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.renderOrder = 1; G.add(floor); A.floor = floor;
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a3454, roughness: 0.4, metalness: 0.85, envMapIntensity: 1.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x151a2c, roughness: 0.55, metalness: 0.7, envMapIntensity: 1.4 });
  const hazard = new THREE.MeshStandardMaterial({ color: 0xb58a1c, roughness: 0.6, metalness: 0.35 });
  const trimMat = () => new THREE.MeshBasicMaterial({ color: hdr(map.theme.accent, 2.2), toneMapped: false });
  // solids
  for (const w of map.walls || []) {
    const g = new THREE.Group(); g.position.set(wx(w.x), 0, wz(w.y)); G.add(g);
    if (w.t === 'c') {
      const r = w.r * K;
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.2, r * 1.28, 0.5, 32), hazard); foot.position.y = 0.25;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.08, 3.3, 32), metal); body.position.y = 2.1;
      const band = new THREE.Mesh(new THREE.TorusGeometry(r * 1.01, 0.1, 8, 40), trimMat()); band.rotation.x = Math.PI / 2; band.position.y = 1.2;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.06, r, 0.35, 32), dark); cap.position.y = 3.9;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.0, 0.08, 8, 40), new THREE.MeshBasicMaterial({ color: hdr(0x9ec0ff, 3), toneMapped: false })); ring.rotation.x = Math.PI / 2; ring.position.y = 4.1;
      g.add(foot, body, band, cap, ring);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.18, 6), dark); bolt.position.set(Math.cos(a) * r * 1.22, 0.55, Math.sin(a) * r * 1.22); g.add(bolt); }
      body.castShadow = true;
    } else {
      const bw = w.w * K, bd = w.h * K;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(bw + 1.0, 0.5, bd + 1.0), hazard); foot.position.y = 0.25;
      const body = new THREE.Mesh(new THREE.BoxGeometry(bw, 3.4, bd), metal); body.position.y = 2.2; body.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.2, 0.3, bd + 0.2), dark); cap.position.y = 4.05;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.24, 0.1, bd + 0.24), trimMat()); trim.position.y = 3.85;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.06, 0.16, bd + 0.06), trimMat()); stripe.position.y = 1.3;
      g.add(foot, body, cap, trim, stripe);
    }
    tagRefl(g); A.walls.push(g);
  }
  // emitter hubs
  let nLights = 0;
  (map.emitters || []).forEach((e, i) => {
    const g = new THREE.Group(); g.position.set(wx(e.x), 0, wz(e.y)); G.add(g);
    const tint = []; // materials recoloured by beam colour
    const mkTint = (m = 3) => { const mt = new THREE.MeshBasicMaterial({ color: hdr(CN, m), toneMapped: false }); tint.push([mt, m]); return mt; };
    const H = { kind: e.kind, g, tint, e, i };
    if (e.kind === 'spin' || e.kind === 'ring') {
      const r = HUB_R * K;
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(r * 2.0, r * 2.15, 0.35, 32), hazard); foot.position.y = 0.17;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.55, r * 1.85, 1.2, 28), metal); base.position.y = 0.95; base.castShadow = base.receiveShadow = true;
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r * 1.1, e.kind === 'ring' ? 5.4 : 2.4, 20), metal); tower.position.y = e.kind === 'ring' ? 3.9 : 2.4; tower.castShadow = true;
      const collar = new THREE.Mesh(new THREE.TorusGeometry(r * 1.2, 0.18, 10, 40), mkTint(3)); collar.rotation.x = Math.PI / 2; collar.position.y = BEAM_Y;
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 16), mkTint(5)); core.position.y = e.kind === 'ring' ? 5.3 : BEAM_Y;
      const glowRing = new THREE.Mesh(new THREE.RingGeometry(r * 2.1, r * 2.35, 40), mkTint(1.8)); glowRing.rotation.x = -Math.PI / 2; glowRing.position.y = 0.4;
      const conduit = new THREE.Mesh(new THREE.TorusGeometry(r * 1.62, 0.07, 6, 40), mkTint(2)); conduit.rotation.x = Math.PI / 2; conduit.position.y = 1.2;
      for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2, c = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.9, 0.24), dark); c.position.set(Math.cos(a) * r * 1.9, 0.6, Math.sin(a) * r * 1.9); g.add(c); }
      g.add(foot, base, tower, collar, core, glowRing, conduit);
      // machined mounts: four struts carry the collar, a gimbal of two crossed rings spins round the lens, an eyelid ring frames it
      const cy = e.kind === 'ring' ? 5.3 : BEAM_Y;
      for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + 0.78, st = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, BEAM_Y - 1.4, 8), dark); st.position.set(Math.cos(a) * r * 1.2, 1.4 + (BEAM_Y - 1.4) / 2, Math.sin(a) * r * 1.2); g.add(st); }
      const gimbal = new THREE.Group(); gimbal.userData.dyn = true; gimbal.position.y = cy; const steel = new THREE.MeshStandardMaterial({ color: 0x8e9bb8, roughness: 0.3, metalness: 0.95, envMapIntensity: 2 });
      const gA = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.07, 8, 32), steel), gB = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.06, 8, 32), steel); gB.rotation.x = Math.PI / 2; gimbal.add(gA, gB);
      const lid = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.1, 8, 24), dark); lid.rotation.x = Math.PI / 2; lid.position.y = 0.2; gimbal.add(lid); g.add(gimbal); H.gimbal = gimbal;
      H.collar = collar; H.core = core;
      if (e.kind === 'ring') { const crown = new THREE.Mesh(new THREE.TorusGeometry(r * 1.1, 0.12, 8, 30), mkTint(3)); crown.rotation.x = Math.PI / 2; crown.position.y = 4.2; g.add(crown); H.crown = crown; }
      if (lights && nLights < 3) { const light = new THREE.PointLight(CN, 700, 70, 2); light.position.y = 3.4; g.add(light); H.light = light; nLights++; }
    } else if (e.kind === 'orbit' || e.kind === 'lissa') {
      // a hovering drone pod rides the beam centre
      g.position.set(0, 0, 0);
      let orbit;
      if (e.kind === 'orbit') orbit = new THREE.Mesh(new THREE.RingGeometry(e.R * K - 0.12, e.R * K + 0.12, 80), mkTint(0.9));
      else { // figure-eight track the node swoops along
        const pts = []; for (let k = 0; k <= 160; k++) { const s = (k / 160) * Math.PI * 2; pts.push(new THREE.Vector3(wx(e.x) + e.ax * K * Math.sin(s), 0.1, wz(e.y) + e.ay * K * Math.sin(2 * s))); }
        orbit = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: hdr(0xffe14a, 1.0), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); tint.push([orbit.material, 1.0]);
      }
      if (e.kind === 'orbit') { orbit.rotation.x = -Math.PI / 2; orbit.position.set(wx(e.x), 0.1, wz(e.y)); }
      g.add(orbit);
      const pod = new THREE.Group(); pod.userData.dyn = true;
      const hull = new THREE.Mesh(new THREE.SphereGeometry(1.15, 18, 12), metal); hull.scale.y = 0.7;
      const band = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.12, 8, 24), mkTint(3)); band.rotation.x = Math.PI / 2;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), mkTint(5));
      const prop = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.06, 6, 28), mkTint(1.6)); prop.rotation.x = Math.PI / 2; prop.position.y = 0.35;
      pod.add(hull, band, eye, prop); pod.position.y = BEAM_Y; g.add(pod);
      const spot = new THREE.Mesh(new THREE.RingGeometry(1.2, 2.0, 24), mkTint(1.4)); spot.rotation.x = -Math.PI / 2; spot.position.y = 0.11; g.add(spot);
      H.pod = pod; H.core = eye; H.collar = band; H.spot = spot; H.prop = prop;
    } else if (e.kind === 'burst') {
      // turret: a barrel that swings toward the next shot, with a charge-up glow
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 0.5, 20), hazard); foot.position.y = 0.25;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, 1.6, 20), metal); base.position.y = 1.1; base.castShadow = true;
      const head = new THREE.Group(); head.position.y = 2.4; head.userData.dyn = true;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), metal); dome.scale.y = 0.8;
      const barrel = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.9, 0.9), dark); barrel.position.x = 2.6;
      const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 1.1), mkTint(2.2)); muzzle.position.x = 4.7;
      const charge = new THREE.Sprite(new THREE.SpriteMaterial({ map: res.glowTex, color: hdr(0xff6a3a, 3), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true })); charge.position.x = 4.9; charge.scale.setScalar(0.1);
      head.add(dome, barrel, muzzle, charge);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.12, 6, 28), mkTint(2)); ring.rotation.x = Math.PI / 2; ring.position.y = 1.3;
      g.add(foot, base, head, ring);
      H.head = head; H.charge = charge; H.muzzle = muzzle; H.core = muzzle; H.collar = ring;
      if (lights && nLights < 3) { const light = new THREE.PointLight(0xff6a3a, 0, 40, 2); light.position.y = 4; g.add(light); H.light = light; nLights++; }
    } else { // sweep: a carriage on a floor rail with end stops
      g.position.set(0, 0, 0);
      const ax = e.ax * K, az = e.ay * K, L = Math.hypot(ax, az), ang = Math.atan2(az, ax);
      const rail = new THREE.Group(); rail.position.set(wx(e.x), 0.05, wz(e.y)); rail.rotation.y = -ang;
      for (const s of [-1, 1]) { const stop = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 2.4), metal); stop.position.set(s * (L + 1.2), 0.7, 0); const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 1.6), mkTint(2.2)); lamp.position.set(s * (L + 0.55), 1.0, 0); rail.add(stop, lamp); }
      for (const z of [-1.0, 1.0]) { const lr = new THREE.Mesh(new THREE.BoxGeometry(2 * L + 2.4, 0.1, 0.12), mkTint(1.0)); lr.position.set(0, 0.08, z); rail.add(lr); }
      g.add(rail);
      const pod = new THREE.Group(); pod.userData.dyn = true;
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 2.2), metal), eye = new THREE.Mesh(new THREE.SphereGeometry(0.6, 14, 10), mkTint(5)), band = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.2, 2.3), mkTint(3));
      body.position.y = 0.6; band.position.y = 1.0; eye.position.y = BEAM_Y;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 1.0, 10), dark); post.position.y = 1.3;
      pod.add(body, band, post, eye); g.add(pod);
      H.pod = pod; H.core = eye; H.collar = band;
    }
    if (e.appear) { // dormant until `appear` seconds into the round: a hologram counts down to power-up
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const cx = cv.getContext('2d'), tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
      const holo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, color: hdr(0xffffff, 1.6) }));
      holo.scale.set(9, 4.5, 1); holo.position.set(e.kind === 'orbit' || e.kind === 'lissa' || e.kind === 'sweep' ? wx(e.x) : 0, 8, e.kind === 'orbit' || e.kind === 'lissa' || e.kind === 'sweep' ? wz(e.y) : 0);
      g.add(holo); H.holo = holo; H.holoCtx = cx; H.holoTex = tx; H.holoLast = -1;
      H.setCount = (s) => { if (s === H.holoLast) return; H.holoLast = s; cx.clearRect(0, 0, 256, 128); cx.fillStyle = 'rgba(80,200,255,.18)'; cx.fillRect(4, 4, 248, 120); cx.strokeStyle = '#7fe0ff'; cx.lineWidth = 3; cx.strokeRect(4, 4, 248, 120); cx.fillStyle = '#9fe8ff'; cx.font = '800 26px Segoe UI, sans-serif'; cx.textAlign = 'center'; cx.fillText('POWER UP IN', 128, 44); cx.font = '900 56px Segoe UI, sans-serif'; cx.fillText(`${s}s`, 128, 102); tx.needsUpdate = true; };
    }
    tagRefl(g); A.hubs.push(H);
  });
  // nodes: pop-up objectives with a light column, a floating crystal and filaments to the lasers they recolour
  (map.pads || []).forEach((p) => {
    const g = new THREE.Group(); g.userData.dyn = true; g.position.set(wx(p.x), 0, wz(p.y)); G.add(g);
    const mat = padMat();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(PAD_R * K * 2.8, PAD_R * K * 2.8), mat); m.rotation.x = -Math.PI / 2; m.position.y = 0.06; m.renderOrder = 3;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(PAD_R * K * 0.65, PAD_R * K * 0.65, 14, 24, 1, true), new THREE.MeshBasicMaterial({ color: hdr(0xbfd4ff, 1.2), transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); col.position.y = 7;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1.5, 0), new THREE.MeshBasicMaterial({ color: hdr(0xffffff, 2.2), toneMapped: false })); gem.position.y = 3.2;
    const cage = new THREE.Mesh(new THREE.OctahedronGeometry(2.3, 0), new THREE.MeshBasicMaterial({ color: hdr(0xffffff, 1.4), wireframe: true, transparent: true, opacity: 0.6, toneMapped: false })); cage.position.y = 3.2;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: res.glowTex, color: hdr(0xbfd4ff, 1.2), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); halo.scale.setScalar(9); halo.position.y = 3.2;
    const emit = new THREE.Group(); const plat = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 3.2, 0.7, 28), metal), platRing = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.1, 8, 36), new THREE.MeshBasicMaterial({ color: hdr(0xbfd4ff, 2), toneMapped: false })), stem = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 0.5, 20), dark); platRing.rotation.x = Math.PI / 2; platRing.position.y = 0.72; stem.position.y = 0.25; plat.position.y = 0.35; emit.add(stem); plat.castShadow = true; emit.add(plat, platRing);
    const lines = p.link.map((ei) => {
      const e = map.emitters[ei];
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(wx(e.x) - wx(p.x), 0.5, wz(e.y) - wz(p.y))]);
      const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      g.add(l); return l;
    });
    g.add(m, col, gem, cage, halo, emit); g.visible = false; tagRefl(g);
    A.pads.push({ g, m, mat, col, gem, cage, halo, plat, platRing, lines, on: false, t: 0, link: p.link });
  });
  // floor tracks that make the beams' reach readable: spin range circles, ring-wave start/end circles
  A.props = [];
  const trackMat = () => new THREE.MeshBasicMaterial({ color: hdr(0x9ec0ff, 1.4), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const circle = (x, y, r, w = 0.12) => { const m = new THREE.Mesh(new THREE.RingGeometry(r - w, r + w, 96), trackMat()); m.rotation.x = -Math.PI / 2; m.position.set(wx(x), 0.065, wz(y)); m.renderOrder = 2; G.add(m); return m; };
  for (const e of map.emitters || []) {
    if (e.kind === 'spin') circle(e.x, e.y, e.len * K * 0.1 * 10);
    if (e.kind === 'ring') { circle(e.x, e.y, e.r0 * K * 1); circle(e.x, e.y, e.r1 * K * 1, 0.2); }
  }
  const ctr = (e) => new THREE.Vector3(wx(e.x), 0, wz(e.y));
  if (map.id === 'pulse') {
    const e = (map.emitters || []).find((q) => q.kind === 'ring');
    if (e) {
      const c = ctr(e), g = new THREE.Group(); g.position.copy(c);
      const pit = new THREE.Mesh(new THREE.CircleGeometry(6.2, 40), new THREE.MeshBasicMaterial({ color: 0x020307 })); pit.rotation.x = -Math.PI / 2; pit.position.y = 0.075;
      const lip = new THREE.Mesh(new THREE.TorusGeometry(6.3, 0.22, 8, 48), new THREE.MeshBasicMaterial({ color: hdr(map.theme.accent, 2.4), toneMapped: false })); lip.rotation.x = Math.PI / 2; lip.position.y = 0.2;
      const coils = new THREE.Group(); coils.userData.dyn = true;
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, cg = new THREE.Group(); cg.position.set(Math.cos(a) * 4.6, 0, Math.sin(a) * 4.6); const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 2.8, 10), metal); post.position.y = 1.4; const tip = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), new THREE.MeshBasicMaterial({ color: hdr(map.theme.accent2, 3.2), toneMapped: false })); tip.position.y = 3.1; cg.add(post, tip); coils.add(cg); }
      g.add(pit, lip, coils); G.add(g); tagRefl(g);
      A.props.push({ update: (t) => { coils.rotation.y = -t * 0.9; } });
    }
  } else if (map.id === 'twin') {
    for (const e of map.emitters || []) {
      if (e.kind !== 'spin' || e.arms < 3) continue;
      const g = new THREE.Group(); g.position.copy(ctr(e));
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 9, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide })); tube.position.y = 5.6;
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 8.4, 12), mkRing(map.theme.accent)); core.position.y = 5.6;
      const rings = [0, 1, 2].map((i) => { const r = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.1, 6, 28), mkRing(i % 2 ? map.theme.accent2 : map.theme.accent)); r.rotation.x = Math.PI / 2; r.position.y = 2 + i * 3.2; return r; });
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.4, 24), dark); cap.position.y = 10.2;
      g.add(tube, core, cap, ...rings); G.add(g); tagRefl(g);
      A.props.push({ update: (t) => rings.forEach((r, i) => { r.position.y = 2 + ((i * 3.2 + t * 1.6) % 9.6) * 0.9; }) });
    }
  }
  bakeStatic(G, new Set([metal, dark, hazard]));
  return A;
}

// Merge every static mesh that shares one of the given material instances into a single mesh per material (draw-call budget: the hub/wall/footing
// parts all share metal, dark and hazard). Anything under an animated group (userData.dyn) is left alone.
function bakeStatic(G, mats) {
  G.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(G.matrixWorld).invert(), rel = new THREE.Matrix4(), by = new Map(), gone = [];
  const dyn = (o) => { for (let p = o.parent; p && p !== G; p = p.parent) if (p.userData.dyn) return true; return false; };
  G.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !mats.has(o.material) || !o.geometry.attributes.position || dyn(o)) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld));
    const e = by.get(o.material) || by.set(o.material, { geos: [], cast: false }).get(o.material); e.geos.push(g); e.cast ||= o.castShadow; gone.push(o);
  });
  for (const [mat, e] of by) { const m = new THREE.Mesh(mergeGeometries(e.geos), mat); m.castShadow = e.cast; m.receiveShadow = true; m.layers.enable(2); m.matrixAutoUpdate = false; G.add(m); }
  for (const o of gone) { o.parent.remove(o); o.geometry.dispose(); }
}
function mkRing(c) { return new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2.4), toneMapped: false }); }
const _unused = null;
