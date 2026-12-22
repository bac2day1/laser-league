import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { matchDisc } from './match-disc.js';
import { shareAthleteSkeleton } from './quaternius.js';

const seconds = 5, sampleRate = 60;

function poseNodes(root) {
  const nodes = [root];
  root.traverse(node => {
    if (node !== root && (node.isBone || node.isGroup)) nodes.push(node);
  });
  return nodes;
}

// Keep only recent poses, locally, for the eight-player spectator trial.
// A separate set of skeletons lets the producer orbit a frozen play without
// rewinding simulation, advancing clips or firing a second set of events.
export function createPlayReview(host, renderer) {
  const overlay = document.createElement('div');
  overlay.className = 'play-review';
  overlay.hidden = true;
  overlay.innerHTML = `<div class="review-orbit"></div>
    <div class="review-bar"><b>PLAY REVIEW</b><select aria-label="Follow in replay"></select>
      <button type="button">Back to live</button></div>
    <div class="review-bar review-timeline">
      <input type="range" aria-label="Review time" min="0" step="1">
      <button type="button" aria-label="Previous frame">&#9664;</button>
      <button type="button">Pause</button>
      <button type="button" aria-label="Next frame">&#9654;</button>
      <output></output><small>½ speed · Drag to orbit · Scroll to zoom</small>
    </div>`;
  host.append(overlay);
  const [exit, back, play, next] = overlay.querySelectorAll('button');
  const follow = overlay.querySelector('select'), slider = overlay.querySelector('input');
  const clock = overlay.querySelector('output');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x132437);
  scene.fog = new THREE.FogExp2(0x132437, .023);
  const camera = new THREE.PerspectiveCamera(38, 1, .1, 160);
  const controls = new OrbitControls(camera, overlay.querySelector('.review-orbit'));
  controls.enablePan = false;
  controls.minDistance = 4;
  controls.maxDistance = 54;
  controls.maxPolarAngle = Math.PI * .49;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshStandardMaterial({ color: 0x263d56 }));
  floor.rotation.x = -Math.PI / 2;
  const grid = new THREE.GridHelper(100, 50, 0x7890a4, 0x384e63);
  grid.position.y = .006;
  const key = new THREE.DirectionalLight(0xfff2de, 2.7);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, far: 56 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = .025;
  floor.receiveShadow = true;
  const rim = new THREE.MeshBasicMaterial({ toneMapped: false });
  const disc = matchDisc(null, rim);
  scene.add(floor, grid, key, key.target, new THREE.HemisphereLight(0xe0efff, 0x8196af, 1.9), disc);
  const target = new THREE.Vector3(), point = new THREE.Vector3(), orientation = new THREE.Quaternion();
  let players = [], copies = [], frames = [], lastMode, index = 0, playing = false, previousTime, time;

  function reset() {
    for (const { group } of copies) {
      scene.remove(group);
      group.traverse(node => { if (node.isSkinnedMesh) node.skeleton.dispose(); });
    }
    players = []; copies = []; frames = [];
    overlay.hidden = true;
    follow.replaceChildren();
  }

  function capture(game, heroes, tilt, color) {
    if (!game.exhibition || game.mode === 'final') {
      if (players.length) reset();
      return;
    }
    if (lastMode !== game.mode && game.mode === 'count') frames = [];
    lastMode = game.mode;
    if (game.mode !== 'play' || heroes.length !== 8 || !heroes.every(h => h.R.ready && h.R.discSocket)) return;
    if (players[0]?.hero !== heroes[0]) {
      reset();
      players = heroes.map(hero => ({ hero, nodes: poseNodes(hero.R.root) }));
    }
    const last = frames.at(-1);
    if (last && game.clock - last.time < 1 / sampleRate - .0001) return;
    const frame = frames.length >= seconds * sampleRate || (last && game.clock - frames[0].time > seconds)
      ? frames.shift() : {
        position: new THREE.Vector3(), rotation: new THREE.Quaternion(), color: new THREE.Color(),
        poses: players.map(({ nodes }) => new Float32Array(3 + 7 * nodes.length)),
      };
    while (frames.length && game.clock - frames[0].time > seconds) frames.shift();
    frame.time = game.clock;
    tilt.getWorldPosition(frame.position);
    tilt.getWorldQuaternion(frame.rotation);
    frame.color.copy(color);
    players.forEach(({ hero, nodes }, i) => {
      const data = frame.poses[i];
      hero.g.position.toArray(data);
      nodes.forEach((node, j) => {
        node.position.toArray(data, 3 + j * 7);
        node.quaternion.toArray(data, 6 + j * 7);
      });
    });
    frames.push(frame);
  }

  function pause() {
    playing = false;
    play.textContent = 'Play';
  }
  function seek(i) {
    index = Math.min(frames.length - 1, Math.max(0, i));
    time = frames[index].time;
    pause();
  }
  function resume() {
    if (index === frames.length - 1) seek(0);
    previousTime = performance.now();
    playing = true;
    play.textContent = 'Pause';
  }
  function open() {
    if (frames.length < 2) return;
    if (!copies.length) {
      follow.add(new Option('Follow disc', '-1'));
      copies = players.map(({ hero }, i) => {
        const group = new THREE.Group(), root = clone(hero.R.root);
        shareAthleteSkeleton(root);
        root.traverse(node => { if (node.isSkinnedMesh) node.castShadow = true; });
        group.add(root, hero.shadow.clone());
        scene.add(group);
        follow.add(new Option(hero.p.callsign, String(i)));
        return { group, nodes: poseNodes(root) };
      });
    }
    slider.max = frames.length - 1;
    overlay.hidden = false;
    camera.position.set(11, 5.5, 4);
    controls.target.set(0, 0, 0);
    seek(0);
    resume();
    slider.focus();
  }
  function draw(now) {
    if (playing) {
      time += Math.max(0, now - previousTime) / 2000;
      previousTime = now;
      while (index < frames.length - 1 && frames[index + 1].time <= time) index++;
      if (index === frames.length - 1) pause();
    }
    const frame = frames[index], after = frames[index + 1] || frame;
    const u = playing ? (time - frame.time) / (after.time - frame.time) : 0;
    copies.forEach(({ group, nodes }, i) => {
      const data = frame.poses[i], end = after.poses[i];
      group.position.fromArray(data).lerp(point.fromArray(end), u);
      nodes.forEach((node, j) => {
        const k = 3 + j * 7;
        node.position.fromArray(data, k).lerp(point.fromArray(end, k), u);
        node.quaternion.fromArray(data, k + 3).slerp(orientation.fromArray(end, k + 3), u);
      });
    });
    disc.position.lerpVectors(frame.position, after.position, u);
    disc.quaternion.slerpQuaternions(frame.rotation, after.rotation, u);
    rim.color.copy(frame.color);
    const who = Number(follow.value);
    target.copy(who < 0 ? disc.position : copies[who].group.position);
    target.y = 1.6;
    key.position.set(9, 20, 7).add(target);
    key.target.position.copy(target);
    renderer.shadowMap.needsUpdate = true;
    camera.position.sub(controls.target).add(target);
    controls.target.copy(target);
    const aspect = host.clientWidth / Math.max(host.clientHeight, 1);
    if (camera.aspect !== aspect) { camera.aspect = aspect; camera.updateProjectionMatrix(); }
    controls.update();
    renderer.info.reset();
    renderer.render(scene, camera);
    if (slider.valueAsNumber !== index) slider.value = index;
    clock.value = `${(frame.time - frames.at(-1).time).toFixed(2)} s`;
  }
  exit.onclick = () => { overlay.hidden = true; host.querySelector('#game').focus(); };
  back.onclick = () => seek(index - 1);
  next.onclick = () => seek(index + 1);
  play.onclick = () => playing ? pause() : resume();
  slider.oninput = () => seek(slider.valueAsNumber);
  return { capture, open, draw, reset, get active() { return !overlay.hidden; }, get ready() { return frames.length >= 2; } };
}
