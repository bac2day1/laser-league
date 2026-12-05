import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
const q = new URLSearchParams(location.search);
const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(innerWidth, innerHeight); document.body.style.margin = 0; document.body.appendChild(r.domElement);
r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
const s = new THREE.Scene(); s.background = new THREE.Color(0x2a2f3a);
const c = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.01, 100);
s.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.8)); const d = new THREE.DirectionalLight(0xffffff, 2.4); d.position.set(2, 3, 4); s.add(d);
const tl = new THREE.TextureLoader(); const tex = (f, srgb) => { const t = tl.load('cute/cute_robot_3d_model_' + f); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; return t; };
const mat = new THREE.MeshStandardMaterial({ map: tex('basecolor.jpg', true), normalMap: tex('normal.jpg'), roughnessMap: tex('roughness.png'), metalnessMap: tex('metallic.png'), roughness: 1, metalness: 1 });
new OBJLoader().load('cute/cute_robot_3d_model.obj', (o) => {
  o.traverse((m) => { if (m.isMesh) m.material = mat; });
  const b = new THREE.Box3().setFromObject(o); const ct = b.getCenter(new THREE.Vector3()); o.position.sub(ct); s.add(o);
  c.position.set(0, 0.05, 2.6); const oc = new OrbitControls(c, r.domElement); o.rotation.y = Number(q.get('yaw') || 0);
  document.title = 'cute ok';
  r.setAnimationLoop(() => { oc.update(); r.render(s, c); });
});
