// Animation contact sheet. Query: from=0 n=40 cols=8 t=0.35 (fraction of each clip) view=38 (deg yaw) cell=px
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const Q = new URLSearchParams(location.search);
const from = +(Q.get('from') || 0), count = +(Q.get('n') || 40), cols = +(Q.get('cols') || 8), tFrac = +(Q.get('t') || 0.35);
const yaw = +(Q.get('view') || 38) * Math.PI / 180, v = Q.get('v') || '1';
const cell = +(Q.get('cell') || Math.floor(innerWidth / cols));

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setScissorTest(true);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2f3a);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.AmbientLight(0xffffff, 0.4));

const loader = new GLTFLoader();
const load = (u) => new Promise((res, rej) => loader.load(`${u}?v=${v}`, res, undefined, rej));
const [rig, anims] = await Promise.all([load('assets/tripo/robo_rigged.glb'), load('assets/tripo/robo_anims.glb')]);
const clips = anims.animations.slice(from, from + count);
const box = new THREE.Box3().setFromObject(rig.scene);
const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
const dist = size.y * 3.2;
cam.position.set(center.x + Math.sin(yaw) * dist, center.y + size.y * 0.1, center.z + Math.cos(yaw) * dist);
cam.lookAt(center);

const actors = clips.map((clip) => {
  const m = clone(rig.scene);
  scene.add(m);
  const mixer = new THREE.AnimationMixer(m);
  mixer.clipAction(clip).play();
  mixer.setTime(clip.duration * tFrac);
  return { m, clip };
});
const labels = [];
actors.forEach((a, i) => {
  actors.forEach((b) => { b.m.visible = b === a; });
  const cx = (i % cols) * cell, cy = innerHeight - (Math.floor(i / cols) + 1) * cell;
  renderer.setViewport(cx, cy, cell, cell);
  renderer.setScissor(cx, cy, cell, cell);
  renderer.render(scene, cam);
  labels.push(`${from + i} ${a.clip.name} ${a.clip.duration.toFixed(1)}s`);
});
const div = document.createElement('div');
div.innerHTML = labels.map((l, i) => `<div style="position:absolute;left:${(i % cols) * cell + 3}px;top:${Math.floor(i / cols) * cell + 2}px;color:#9fd;font:10px monospace">${l}</div>`).join('');
document.body.appendChild(div);
document.title = `animtest ${clips.length} clips`;
