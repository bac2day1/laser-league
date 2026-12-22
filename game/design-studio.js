import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createHero } from '../client/kaykit3d.js';
import { makeStun } from './fx.js';
import { HEROES } from '../shared/kkroster.js';
import { portrait } from './heroview.js';
import { athletes, builds, collections, dress, dressExhibition, exhibitionTeams, fitBuild, jerseys, trialHero } from './match-kits.js';
import { levels } from './bot-play.js';
import { createCourtFinish } from './court-finishes.js';
import { bankAngle, GRIP_OFFSET, matchDisc, STUDIO_RADIUS } from './match-disc.js';
import { diveTiming, groups, isDive, isDuel, isSequence, moveDuration, sequenceFilm, sampleMove, showDive, showMove } from './move-studio.js';
import { rallyDuration, rallyFloor, sampleRally, showRally } from './rally-studio.js';
import { catchTurn, isThrow, useFlick } from './athlete-moves.js';
import { addAfterburnFrame, createWrap, paintBoard, prepareDisc } from './goalwrap.js';

const $ = id => document.getElementById(id);
const title = word => word[0].toUpperCase() + word.slice(1);
const state = { view: 'body', body: 'ace', collection: 'signal', finish: 'eclipse', team: 'cyan', hero: 'saint', cut: 'pro', jersey: 'slipstream' };
const designers = { orbit: 'Sonnet', signal: 'Opus 5.6', flight: 'Sonnet · 01', vector: 'Astra 6.3 · 01' };
const pairs = [['orbit', 'signal'], ['flight', 'vector']];
const params = new URLSearchParams(location.search);
if (Array.from($('matchCourt').options).some(o => o.value === params.get('court'))) $('matchCourt').value = params.get('court');
let difficulty = levels.find(l => l.tone === params.get('level')) || levels.find(l => l.tone === 'god');
for (const level of levels) {
  const button = document.createElement('button');
  button.value = level.tone;
  button.title = level.tip;
  button.textContent = title(level.tone);
  $('difficulty').append(button);
}
const squad = Object.values(exhibitionTeams).flat();
let selected = squad.find(p => p.name.toLowerCase() === params.get('athlete')) || exhibitionTeams.A[1];
for (const [side, players] of Object.entries(exhibitionTeams)) {
  const group = document.createElement('optgroup');
  group.label = side === 'A' ? 'Cyan' : 'Orange';
  for (const [i, p] of players.entries()) {
    group.append(new Option(`#${p.number} ${p.name} · ${i ? 'Striker' : 'Keeper'} · ${p.lefty ? 'L' : 'R'}`, p.name));
  }
  $('athlete').append(group);
  $('reference').append(group.cloneNode(true));
}
$('athlete').value = selected.name;
let reference = squad.find(p => p.name.toLowerCase() === params.get('compare'));
$('reference').value = reference?.name || '';
for (const [label, list] of Object.entries(groups)) {
  const group = document.createElement('optgroup');
  group.label = label;
  for (const [id, name] of Object.entries(list)) group.append(new Option(name, id));
  $('move').append(group);
}
const moves = Array.from($('move').options, o => o.value);
$('move').value = moves.includes(params.get('move')) ? params.get('move') : 'perfect';
for (const id of ['feed', 'aim']) if (params.has(id)) $(id).value = params.get(id);
$('lefty').checked = params.has('lefty') ? params.get('lefty') === '1' : !!selected.lefty;
$('slow').checked = params.get('slow') === '1';
const radians = id => THREE.MathUtils.degToRad($(id).valueAsNumber);
const catchHeading = () => isSequence($('move').value) || ['chain', 'counter'].includes($('move').value) ? catchTurn(radians('feed'), 1) : 0;
const preview = time => sampleMove($('move').value, time, $('lefty').checked, radians('aim'), radians('feed'));
const isRally = () => state.view === 'moves' && $('move').value === 'rally';
function directionControls(url) {
  const move = $('move').value;
  const film = sequenceFilm[move];
  $('sequenceNote').hidden = !film && !isDive(move);
  $('film').hidden = !film && move !== 'diveCatch';
  if (film) {
    $('film').href = film.url;
    $('film').textContent = film.label + ' ↗';
  } else if (move === 'diveCatch') {
    $('film').href = 'https://www.youtube.com/watch?v=yADbeUp89mI&t=15s';
    $('film').textContent = 'UFA · Layout catches · 0:15 ↗';
  }
  const throwing = isSequence(move) || isThrow(move) || move === 'fake';
  const receiving = isSequence(move) || ['catch', 'perfect', 'intercept', 'parry', 'brace', 'chain', 'counter'].includes(move);
  $('directions').hidden = !throwing && !receiving;
  $('targetAngle').hidden = !throwing;
  $('sourceAngle').hidden = !receiving;
  for (const id of ['feed', 'aim']) {
    const angle = $(id).valueAsNumber;
    $(id + 'Text').textContent = angle === 0 ? 'Straight ahead' : Math.abs(angle) === 180 ? 'Behind' : `${Math.abs(angle)}° ${angle > 0 ? 'left' : 'right'}`;
    if (angle) url.set(id, angle);
  }
  for (const id of ['lefty', 'slow']) if ($(id).checked) url.set(id, '1');
  const flick = useFlick(radians('aim') - catchHeading(), $('lefty').checked);
  $('normal').setAttribute('aria-pressed', String(!flick));
  $('flick').setAttribute('aria-pressed', String(flick));
  $('technique').textContent = flick ? 'Forehand' : 'Backhand';
}
$('previous').checked = params.get('previous') === '1';
const options = { hero: athletes, cut: Object.keys(builds), jersey: jerseys, collection: collections };
for (const [key, values] of Object.entries(options)) {
  for (const value of values) {
    const button = document.createElement('button');
    button.value = value; button.textContent = title(value);
    if (key === 'collection') {
      const by = document.createElement('small'); by.textContent = designers[value]; button.append(by);
    }
    $(key).append(button);
  }
}
let scout = HEROES.find(h => h.id === params.get('scout')) || HEROES[0];
let outfit = Number(params.get('outfit'));
if (!Number.isInteger(outfit) || outfit < 0 || outfit >= scout.skins) outfit = 0;
const outfitName = (hero, index) => hero.skinNames?.[index] || (index ? `Alternate ${index}` : 'Original');
if (params.get('gallery') === 'looks') $('gallery').value = 'looks';

function rosterGrid(onSelect) {
  const tiles = [];
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const tile = entry.target;
      observer.unobserve(tile);
      portrait(tile.value, Number(tile.dataset.look)).then(src => {
        if (src) tile.querySelector('img').src = src;
        else tile.querySelector('img').alt = 'Preview unavailable';
      });
    }
  }, { rootMargin: '180px' });
  for (const name of new Set(HEROES.map(h => h.pack))) $('pack').add(new Option(name, name));
  for (const h of HEROES) for (let index = 0; index < h.skins; index++) {
    const tile = document.createElement('button'), img = document.createElement('img'), count = document.createElement('small');
    tile.value = h.id;
    tile.dataset.look = index;
    img.alt = '';
    const name = outfitName(h, index);
    tile.append(img, h.name, count);
    $('roster').append(tile); observer.observe(tile);
    tiles.push({ tile, h, index, name, count });
    tile.onclick = () => {
      scout = h; outfit = index; onSelect();
      document.querySelector('header').scrollIntoView();
    };
  }
  const filter = () => {
    const term = $('search').value.toLowerCase().trim(), pack = $('pack').value;
    const every = $('gallery').value === 'looks' || !!term;
    const heroes = new Set();
    let looks = 0;
    for (const { tile, h, index, name, count } of tiles) {
      const match = (!pack || h.pack === pack) && `${h.name} ${name}`.toLowerCase().includes(term);
      tile.hidden = !match || (!every && index !== 0);
      if (match) { heroes.add(h); looks++; }
      count.textContent = every ? name : `${h.skins} ${h.skins === 1 ? 'look' : 'looks'}`;
      tile.setAttribute('aria-pressed', String(scout === h && (!every || index === outfit)));
    }
    $('count').textContent = looks ? `${heroes.size} ${heroes.size === 1 ? 'hero' : 'heroes'} / ${looks} ${looks === 1 ? 'look' : 'looks'}` : 'No matches';
  };
  $('search').oninput = $('pack').onchange = filter;
  $('gallery').onchange = () => onSelect('playerTools');
  $('reference').onchange = () => {
    reference = squad.find(p => p.name === $('reference').value);
    onSelect();
  };
  $('browse').onclick = () => $('scout').scrollIntoView();
  $('outfit').onchange = () => { outfit = Number($('outfit').value); onSelect(); };
  filter();
  return filter;
}
for (const key of Object.keys(state)) {
  if ([...$(key).children].some(b => b.value === params.get(key))) state[key] = params.get(key);
}
$('theme').onclick = () => {
  $('theme').textContent = document.documentElement.classList.toggle('dark') ? 'Light mode' : 'Dark mode';
};

function fail(error) {
  console.error(error);
  $('status').textContent = `Studio could not render: ${error.message}`;
  $('status').hidden = false;
}

async function openStudio() {
  const canvas = document.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, .05, 100);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false; controls.minDistance = 2; controls.maxDistance = 34;
  controls.maxPolarAngle = Math.PI * .49;
  const pm = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
  scene.environment = pm.fromScene(room, .045).texture;
  scene.environmentIntensity = .32;
  pm.dispose(); room.dispose();
  const backdrop = document.createElement('canvas'); backdrop.width = 4; backdrop.height = 512;
  const ctx = backdrop.getContext('2d'), sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#091223'); sky.addColorStop(.56, '#3a5269'); sky.addColorStop(1, '#0e182b');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, 4, 512);
  scene.background = new THREE.CanvasTexture(backdrop);
  scene.background.colorSpace = THREE.SRGBColorSpace;
  scene.fog = new THREE.FogExp2('#334761', .027);
  scene.add(new THREE.HemisphereLight(0xf1f6ff, 0xb1bde0, 1));
  const key = new THREE.DirectionalLight(0xfff1df, 2.1);
  key.position.set(5, 10, 7); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 10, bottom: -9 });
  key.shadow.normalBias = .008;
  const rim = new THREE.DirectionalLight(0xa5deff, 2.5); rim.position.set(-4, 6, -4);
  scene.add(key, rim);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120),
    new THREE.MeshStandardMaterial({ color: '#1f2e43', metalness: .33, roughness: .45 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  const glow = new THREE.PointLight(0x19e3ff, 12, 7); glow.position.set(-2, 1.7, -2.5);
  const arena = new THREE.Group(), players = new THREE.Group();
  const stun = makeStun('stars', 0);
  stun.group.scale.setScalar(.56);
  stun.group.visible = false;
  players.add(stun.group);
  const practiceFloor = rallyFloor();
  arena.add(practiceFloor);
  scene.add(floor, glow, arena, players);
  const rimMaterial = new THREE.MeshBasicMaterial({ toneMapped: false });
  const disc = matchDisc(scene.environment, rimMaterial, STUDIO_RADIUS);
  const discs = [disc, disc.clone()];
  players.add(...discs);
  const [image] = await Promise.all([prepareDisc(), document.fonts.load('700 40px Rajdhani')]);
  const goal = new THREE.Group(), board = document.createElement('canvas');
  board.width = 1024; board.height = 212;
  paintBoard(board, 3, 2, '1:47', 'afterburn');
  const score = new THREE.CanvasTexture(board); score.colorSpace = THREE.SRGBColorSpace;
  const wrap = createWrap('afterburn', scene.environment, state.team, image);
  const goalLamp = new THREE.MeshBasicMaterial({ toneMapped: false });
  addAfterburnFrame(goal, wrap, new THREE.MeshBasicMaterial({ map: score }), goalLamp, 2.75, -4.3);
  arena.add(goal);

  let finish, equipment, viewpoint = 'detail', angle = 'front', yaw = 0, running = false, paused = false;
  let models = [], generation = 0, solo = false, windup = false;
  let playhead = 0, rally = false, dive = false, duel = false, scrub = false;
  function buildCourt() {
    if (equipment) {
      equipment.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } });
      arena.remove(equipment); finish.dispose();
    }
    const cyan = state.team === 'cyan', team = cyan ? 'b' : 'o';
    glow.color.set(cyan ? '#19e3ff' : '#ff8a1f'); goalLamp.color.copy(glow.color);
    wrap.setTeam(state.team);
    finish = createCourtFinish(state.finish, scene.environment);
    equipment = new THREE.Group();
    const offset = rally ? 6.85 : 4.8;
    for (const x of [-offset, offset]) {
      const p = finish.pylon([{ w: 2.35, d: 2.35, cx: x, cz: 0, y: .2, h: 2.3, top: .86, rot: -.24 }], team);
      equipment.add(p);
    }
    const wall = finish.boards([[-14, -18], [14, -18], [22, -10], [22, 10], [14, 18], [-14, 18], [-22, 10], [-22, -10]]);
    if (cyan) wall.rotation.y = Math.PI;
    wall.position.z = 11.5;
    equipment.add(wall); arena.add(equipment);
  }

  const shots = {
    detail: [-4.8, 1.1, 0, 3.7, 2.65, 6.15],
    rail: [-8, .52, -6.5, 3.7, 1.02, 3.8],
    wide: [0, 2.15, -2, 2.8, 6, 17],
    above: [-4.8, 1.35, 0, .01, 5.9, 1.6],
  };
  function frame() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    const court = state.view === 'court';
    const library = state.view === 'moves';
    if (rally) {
      controls.enabled = true;
      controls.target.set(0, 1.05, 0);
      const distance = Math.max(1, 1.51 / camera.aspect);
      camera.position.set(0, 7.7 * distance, 10.6 * distance);
      controls.update();
      return;
    }
    if (dive) {
      controls.enabled = false;
      controls.target.set(0, .99, 0);
      camera.position.set(0, duel ? 3.3 : 2.1, Math.max(5.9, 7.45 / camera.aspect));
      controls.update();
      return;
    }
    const longArc = library && $('move').value === 'boomerang';
    const highArc = library && ['spinAir', 'flip', 'bootStall'].includes($('move').value);
    const [x, y, z, dx, dy, dz] = court ? shots[viewpoint] : [0, highArc ? 1.52 : library ? 1.25 : 1.06, 0, 0, .64, longArc ? 7.8 : highArc ? 6.9 : solo ? 5.1 : 5.9];
    const playerWidth = longArc ? 1.82 : solo || library ? .8 : ['collection', 'roster', 'body'].includes(state.view) ? 1.13 : state.view === 'cut' ? 2.27 : 1.8;
    const space = Math.max(1, (court ? (viewpoint === 'wide' ? 1.45 : .95) : playerWidth) / camera.aspect);
    controls.target.set(x, y, z);
    camera.position.set(x + dx * space, y + dy * space, z + dz * space);
    controls.enabled = court; controls.update();
    if (court) renderer.render(scene, camera);
  }
  new ResizeObserver(frame).observe(canvas);

  function loadLineup() {
    const token = ++generation;
    if (rally) { scrub = true; disc.userData.launch = null; }
    else if (state.view === 'moves') scrub = true;
    for (const { R } of models) R.dispose();
    models = [];
    $('labels').replaceChildren();
    if (state.view === 'court') { $('status').hidden = true; return; }
    $('status').hidden = false;
    const library = state.view === 'moves';
    const compare = library ? 'body' : state.view === 'team' ? 'hero' : state.view;
    const blue = state.team === 'cyan';
    rimMaterial.color.set(blue ? '#19e3ff' : '#ff8a1f');
    const round = pairs.find(p => p.includes(state.collection));
    const pair = $('previous').checked ? [pairs[1][round.indexOf(state.collection)], pairs[0][round.indexOf(state.collection)]] : round;
    const choices = compare === 'collection' ? pair : compare === 'roster' ? ['stock', 'trial'] : compare === 'body' ? ['pro', 'ace'] : options[compare];
    const lineup = rally ? Array(4).fill('ace') : duel ? ['ace', 'ace'] : library ? ['ace'] : solo ? [state[compare]] : choices;
    $('labels').hidden = solo || library;
    lineup.forEach((value, i) => {
      const pick = { ...state, [compare]: value };
      if (compare === 'body') Object.assign(pick, { hero: value === 'ace' ? 'ace' : 'saint', collection: 'signal', cut: 'pro' });
      const label = document.createElement('span');
      const stock = compare === 'roster' && value === 'stock';
      const comparing = compare === 'roster' && !stock && reference;
      if (comparing) pick.hero = 'ace';
      label.textContent = compare === 'collection' ? `${title(value)} · ${designers[value].split(' · ')[0]}`
        : compare === 'body' ? (value === 'ace' ? 'Quaternius · Ace' : 'KayKit · Pro')
        : compare === 'roster' ? (stock ? scout.name : comparing ? `${reference.name} #${reference.number}` : `${title(state.hero)} · ${title(state.cut)}`) : title(value);
      label.classList.toggle('sel', value === state[compare]);
      $('labels').append(label);
      const opponent = (rally && i >= 2) || (duel && i === 1);
      const team = opponent ? Number(blue) : Number(!blue);
      const player = !library ? comparing : rally ? [exhibitionTeams.A[1], exhibitionTeams.A[2], exhibitionTeams.B[2], exhibitionTeams.B[1]][i]
        : opponent ? (exhibitionTeams.A.includes(selected) ? exhibitionTeams.B[1] : exhibitionTeams.A[2]) : selected;
      const R = createHero(stock ? { hero: scout.id, kit: outfit, team: -1, scale: 1 }
        : { hero: trialHero(pick.hero, player), team, scale: 1 });
      models.push({ R, cut: pick.cut, stock });
      players.add(R.root); R.root.position.x = (i - (lineup.length - 1) / 2) * (lineup.length === 4 ? 1.9 : 2.1);
      R.whenReady(() => {
        if (token !== generation) return;
        if (!R.ready) { fail(new Error(`Unable to load ${R.hero.name}`)); return; }
        if (stock) {
          R.root.scale.setScalar(2.1 / R.height);
          $('measure').textContent = `${R.bones.hips.position.y > .75 ? 'Heavy' : 'Standard'} frame · ${R.mesh.skeleton.bones.length} joints · ${scout.pack}`;
        } else if (player) {
          const kit = opponent ? (pick.jersey === 'relay' ? 'slipstream' : 'relay') : pick.jersey;
          dressExhibition(R, kit, player);
          R.root.scale.setScalar(player.height / R.height);
        } else dress(R, pick.jersey, pick.collection, pick.cut);
        if (compare === 'body' && !library) R.root.scale.setScalar(2.1 / R.height);
        R.update(.1, 0, rally ? sampleRally(playhead, $('lefty').checked).players[i].input : library ? preview(0).input : pose());
        if (!stock) fitBuild(R, pick.cut);
        R.root.rotation.y = yaw;
        if (models.length === lineup.length && models.every(m => m.R.ready)) $('status').hidden = true;
      });
    });
  }

  function mark(id, values) {
    for (const button of $(id).children) button.setAttribute('aria-pressed', String(values.includes(button.value)));
  }
  function pose() {
    return { alive: true, speed01: running ? .74 : 0, vy: running ? 5 : 0, cadence: 1.3, holding: windup, charge: windup ? .88 : 0 };
  }
  function refresh(changed) {
    const court = state.view === 'court';
    const scouting = state.view === 'roster';
    const library = state.view === 'moves';
    const human = state.view === 'body' || library;
    const nextDuel = library && isDuel($('move').value);
    const swapLineup = rally !== isRally() || duel !== nextDuel;
    const nextDive = library && isDive($('move').value);
    if (nextDive && !dive && angle === 'front') angle = 'side';
    if (nextDive && angle === 'side') yaw = ($('lefty').checked ? -1 : 1) * (nextDuel ? -1.23 : Math.PI / 2);
    if (!nextDive && dive && angle === 'side') yaw = Math.PI / 2;
    dive = nextDive;
    duel = nextDuel;
    stun.group.visible = false;
    $('divePlays').hidden = !dive;
    mark('divePlays', [$('move').value]);
    rally = isRally();
    $('athleteChoice').hidden = rally;
    const sequence = library && isSequence($('move').value);
    $('rallyTools').hidden = !library;
    $('moments').hidden = !sequence && !dive;
    $('meet').textContent = dive ? 'Launch' : 'Catch';
    $('set').textContent = dive ? 'Contact' : 'Gather';
    $('send').textContent = dive ? 'Recover' : 'Release';
    $('rallyHint').hidden = !rally;
    $('timelineLabel').textContent = rally ? 'Rally' : 'Timeline';
    $('rallyTime').max = ((rally ? rallyDuration : moveDuration($('move').value)) - .001).toFixed(3);
    $('rallyStart').hidden = rally;
    $('moveHint').hidden = rally || dive;
    for (const button of $('playerTools').querySelectorAll('button:not([value="freeze"])')) button.hidden = rally;
    if (!human) windup = false;
    $('pilot').hidden = state.view !== 'body';
    $('moves').hidden = !library;
    document.querySelector('aside').classList.toggle('human', human);
    $('playerTools').querySelector('[value="run"]').hidden = human;
    mark('action', [windup ? 'windup' : running ? 'run' : 'idle']);
    $('comparison').hidden = state.view !== 'collection' || solo;
    document.querySelector('aside').classList.toggle('scouting', scouting);
    $('scout').hidden = $('scoutInfo').hidden = !scouting;
    $('playerTools').querySelector('[value="solo"]').hidden = scouting || library;
    if (scouting) {
      document.querySelector('aside .athlete').hidden = !!reference;
      document.querySelector('aside .build').hidden = !!reference;
      $('scoutName').textContent = scout.name;
      $('outfit').replaceChildren(...Array.from({ length: scout.skins }, (_, i) =>
        new Option(`${i + 1} / ${scout.skins} · ${outfitName(scout, i)}`, i)));
      $('outfit').value = outfit;
      filterRoster();
    } else {
      document.querySelector('aside .athlete').hidden = false;
      document.querySelector('aside .build').hidden = false;
    }
    arena.visible = court || rally; players.visible = !court;
    goal.visible = !rally;
    practiceFloor.visible = rally;
    floor.position.y = rally ? -.01 : 0;
    $('courtTools').hidden = !court; $('playerTools').hidden = court;
    for (const [id, value] of Object.entries(state)) mark(id, [value]);
    mark('courtTools', [viewpoint]);
    mark('playerTools', [angle, running && 'run', paused && 'freeze', solo && 'solo']);
    const names = Object.fromEntries(Object.entries(state).map(([k, v]) => [k, title(v)]));
    $('choice').textContent = human || (scouting && reference) ? `Signal / ${names.jersey}` : `${names.collection} / ${names.cut} / ${names.jersey}`;
    $('sub').textContent = scouting ? 'Roster / uniform trial' : court ? `${names.team} end  /  drag to orbit` : `${names.team}  /  ${state.view === 'team' ? names.cut : names.hero}`;
    if (human) $('sub').textContent = `${names.team} / Signal 07`;
    $('title').textContent = human ? (solo ? (state.body === 'ace' ? 'Ace / Quaternius' : 'Saint / KayKit Pro') : 'KayKit Pro vs Quaternius') : !court && solo ? `${names.hero} / ${names.collection} / ${names.jersey}` : {
      collection: `${names.jersey} / ${names.cut}`,
      roster: `${scout.name} vs ${reference?.name || names.hero}`,
      court: state.finish === 'eclipse' ? 'Eclipse  /  Smoke + graphite' : 'Daybreak  /  Satin + ceramic',
      cut: `${names.collection} / ${names.jersey}`, jersey: `${names.collection} / ${names.cut}`, team: `${names.collection} / ${names.jersey}`,
    }[state.view];
    $('caption').textContent = {
      moves: 'Angles are relative to the athlete. Aim toward the throwing side for a flick, or across the body for a backhand. Try a pass from behind in Receive.',
      body: 'Saint uses the 23-joint KayKit frame. Ace uses the 65-joint Quaternius Superhero frame. Try the same throw in training, then use Back to swap athletes.',
      collection: $('previous').checked ? 'First pass on the left, new design on the right. Same player, cut, team and pose. Gold marks the kit you will take into training.' : pairs[0].includes(state.collection)
        ? 'Round 2 / Orbit by Sonnet and Signal by Opus 5.6. Switch to Flight or Vector for the first round. Select Jerseys to compare all three colorways.'
        : 'Round 1 / Flight by Sonnet and Vector by Astra 6.3. Select Orbit or Signal for the new pair.',
      roster: 'Compare any outfit on the left with a match athlete or uniform trial on the right. Use Run to check their silhouettes in motion.',
      court: 'Follow the recessed sweep around the pylon and along the boards. No new logos. Drag to orbit, scroll to zoom, or choose a camera.',
      cut: 'Pro replaces the segmented arm pieces, tapers the waist and changes the head-to-body ratio. All four use the same animation. Gold marks your pick.',
      jersey: 'Relay leads with team color. Apogee has a pearl body and colored shoulders. Slipstream keeps the center dark. Turn them around to compare the numbers.',
      team: 'Saint, Sparkles and Paradochs wear one kit. Check how the team reads as a group in motion.',
    }[state.view];
    const url = new URLSearchParams(state);
    url.set('level', difficulty.tone);
    url.set('court', $('matchCourt').value);
    mark('difficulty', [difficulty.tone]);
    url.set('athlete', selected.name.toLowerCase());
    if (library) {
      url.set('move', $('move').value);
      directionControls(url);
      if (selected.lefty && !$('lefty').checked) url.set('lefty', '0');
      $('title').textContent = $('move').selectedOptions[0].text;
      $('sub').textContent = `${selected.name} #${selected.number}  /  ${$('move').selectedIndex + 1} of ${moves.length}`;
      if (dive) {
        if (duel) $('sub').textContent = 'Vyro contact play';
        $('caption').textContent = duel
          ? 'Vyro contact play, not an Ultimate move. Both hits stun the opponent. A strip gives the diver possession immediately.'
          : 'Watch the last running step, the leading hand and the slide. A successful diving catch keeps possession.';
      }
      if (rally) {
        $('sub').textContent = '2 v 2  /  Motion study';
        $('caption').textContent = 'A choreographed rally with four Ace athletes. Watch the feet through the cuts, then follow the disc from the catch to the next release.';
      }
    }
    if ($('previous').checked) url.set('previous', '1');
    if (scouting) {
      url.set('scout', scout.id); url.set('outfit', outfit);
      if (reference) url.set('compare', reference.name.toLowerCase());
      if ($('gallery').value === 'looks') url.set('gallery', 'looks');
    }
    history.replaceState(null, '', '?' + url);
    const practice = library ? 'ace' : human ? (state.body === 'ace' ? 'ace' : 'saint') : state.hero;
    const launch = `/game/?view=3d&finish=${state.finish}&cut=${human ? 'pro' : state.cut}&jersey=${state.jersey}&collection=${human ? 'signal' : state.collection}&practice=${practice}`;
    $('launch').href = library && !rally ? launch + '&athlete=' + selected.name.toLowerCase() : launch;
    $('launch').textContent = library && !rally ? `Train as ${selected.name} #${selected.number} ↗` : 'Try in training ↗';
    $('exhibition').hidden = practice !== 'ace';
    const match = `&level=${difficulty.tone}&court=${$('matchCourt').value}`;
    $('watchMatch').href = launch + '&match=watch' + match;
    $('playMatch').href = launch + '&match=play' + match;
    if (!changed || swapLineup || changed === 'finish' || changed === 'team') buildCourt();
    if (!changed || changed === 'view' || changed === 'courtTools' || changed === 'solo' || changed === 'move') frame();
    else if (court) renderer.render(scene, camera);
    if (swapLineup || !changed || !['finish', 'courtTools', 'playerTools', 'move'].includes(changed)) loadLineup();
  }
  for (const id of [...Object.keys(state), 'courtTools', 'playerTools', 'action']) {
    $(id).onclick = e => {
      const action = e.target.closest('button')?.value;
      if (!action) return;
      if (id === 'action') {
        running = action === 'run'; windup = action === 'windup';
        paused = false; $('playerTools').querySelector('[value="freeze"]').textContent = 'Pause';
        refresh('playerTools'); return;
      } else if (id === 'courtTools') viewpoint = action;
      else if (id === 'playerTools') {
        if (action === 'run') running = !running;
        else if (action === 'freeze') { paused = !paused; e.target.textContent = paused ? 'Resume' : 'Pause'; }
        else if (action === 'solo') { solo = !solo; e.target.textContent = solo ? 'Compare' : 'Solo'; refresh('solo'); return; }
        else {
          angle = action;
          if (angle !== 'spin') yaw = { front: 0, back: Math.PI, turn: -.72, side: Math.PI / 2 }[angle];
        }
      } else {
        const previous = state.view;
        state[id] = action;
        if (id === 'view' && solo) { solo = false; $('playerTools').querySelector('[value="solo"]').textContent = 'Solo'; }
        if (id === 'view' && action === 'moves') { playhead = 0; windup = false; }
        if (id === 'finish' && previous !== 'body' && previous !== 'moves') state.view = 'court';
        if (options[id] && previous === 'court') state.view = id === 'hero' ? 'team' : id;
        if (previous !== state.view && id !== 'view') { refresh(); return; }
      }
      refresh(id);
    };
  }
  function replay(offset = 0) {
    const select = $('move');
    select.selectedIndex = (select.selectedIndex + offset + moves.length) % moves.length;
    playhead = 0; paused = false;
    scrub = true;
    disc.userData.flight = null;
    $('playerTools').querySelector('[value="freeze"]').textContent = 'Pause';
    refresh('move');
  }
  $('move').onchange = $('lefty').onchange = $('replay').onclick = () => replay();
  $('athlete').onchange = () => {
    selected = squad.find(p => p.name === $('athlete').value);
    $('lefty').checked = !!selected.lefty;
    state.team = exhibitionTeams.A.includes(selected) ? 'cyan' : 'orange';
    playhead = 0;
    paused = false;
    $('playerTools').querySelector('[value="freeze"]').textContent = 'Pause';
    refresh('team');
  };
  $('difficulty').onclick = event => {
    const level = levels.find(l => l.tone === event.target.closest('button')?.value);
    if (!level) return;
    difficulty = level;
    refresh('playerTools');
  };
  $('rallyStart').onclick = () => { $('move').value = 'rally'; replay(); };
  $('divePlays').onclick = event => {
    const button = event.target.closest('button');
    if (button) { $('move').value = button.value; replay(); }
  };
  function seek(time) {
    playhead = time;
    $('rallyTime').value = time;
    paused = scrub = true;
    disc.userData.launch = null;
    disc.userData.flight = null;
    const freeze = $('playerTools').querySelector('[value="freeze"]');
    freeze.textContent = 'Resume';
    freeze.setAttribute('aria-pressed', 'true');
  }
  $('rallyTime').oninput = () => seek($('rallyTime').valueAsNumber);
  function stepFrame(direction) {
    const duration = rally ? rallyDuration : moveDuration($('move').value);
    seek(THREE.MathUtils.euclideanModulo(playhead + direction / 60, duration));
  }
  $('frameBack').onclick = () => stepFrame(-1);
  $('frameNext').onclick = () => stepFrame(1);
  $('meet').onclick = () => seek(dive ? diveTiming.launch : .82);
  $('set').onclick = () => seek(dive ? diveTiming.contact : 1.08);
  $('send').onclick = () => seek(dive ? diveTiming.land + .34 : sequenceFilm[$('move').value].release);
  $('slow').onchange = () => refresh('playerTools');
  $('matchCourt').onchange = () => refresh('playerTools');
  function setThrow(degrees) {
    $('aim').value = THREE.MathUtils.euclideanModulo(THREE.MathUtils.radToDeg(catchHeading()) + degrees + 180, 360) - 180;
    replay();
  }
  $('normal').onclick = () => setThrow(0);
  $('flick').onclick = () => setThrow($('lefty').checked ? 55 : -55);
  for (const button of $('sourceAngle').querySelectorAll('button')) {
    button.onclick = () => { $('feed').value = button.dataset.feed; replay(); };
  }
  for (const id of ['feed', 'aim']) {
    $(id).oninput = () => directionControls(new URLSearchParams());
    $(id).onchange = () => replay();
  }
  $('nextMove').onclick = () => replay(1);
  $('prevMove').onclick = () => replay(-1);
  $('previous').onchange = () => refresh('previous');
  const filterRoster = rosterGrid((change = 'scout') => refresh(change));
  refresh();
  controls.addEventListener('change', () => { if (state.view === 'court') renderer.render(scene, camera); });
  let last = 0, t = 0;
  function render(now) {
    const library = state.view === 'moves';
    const dt = Math.min(rally ? .25 : .05, (now - last) / 1000) * (library && $('slow').checked ? .5 : 1); last = now;
    if (!paused) t += dt;
    if (dive) {
      if (models.length && models.every(m => m.R.ready)) {
        if (angle === 'spin' && !paused) yaw += dt * .9;
        const previous = playhead % diveTiming.duration;
        if (!paused) playhead += dt;
        const time = playhead % diveTiming.duration;
        const sample = preview(time);
        // Reconstruct the carrier's exact release transform on a seek.
        if (scrub) {
          const base = Math.min(time, diveTiming.contact);
          for (let frame = -24; base + frame / 60 < time; frame++) {
            showDive(models, disc, preview(Math.max(0, base + frame / 60)), yaw, 1 / 60);
          }
        }
        if (sample.name === 'strip' && !scrub && time >= diveTiming.contact && previous < diveTiming.contact) {
          showDive(models, disc, preview(diveTiming.contact - .001), yaw, .001);
        }
        showDive(models, disc, sample, yaw, scrub ? 1 / 60 : paused ? 0 : dt);
        stun.group.visible = !!sample.opponent?.stunned;
        if (stun.group.visible) {
          models[1].R.rig.getObjectByName('Head').getWorldPosition(stun.group.position);
          stun.group.position.y += .34;
          stun.update(sample.after);
        }
        scrub = false;
        discs[1].visible = false;
        rimMaterial.color.set((state.team === 'cyan') !== !!sample.opponent?.holding ? '#19e3ff' : '#ff8a1f');
        $('rallyTime').value = time;
        $('rallyClock').value = `${time.toFixed(2)} / ${diveTiming.duration} s`;
        if ($('beat').textContent !== sample.beat) $('beat').textContent = sample.beat;
        renderer.render(scene, camera);
      }
    } else if (rally) {
      if (models.length === 4 && models.every(m => m.R.ready)) {
        if (!paused) playhead += dt;
        // Rebuild a scrubbed pass from before its release rather than
        // attaching its launch point to a follow-through several frames later.
        const elapsed = scrub ? .65 : paused ? 0 : dt;
        const steps = Math.max(1, Math.ceil(elapsed * 60));
        let sample;
        for (let i = steps - 1; i >= 0; i--) {
          sample = sampleRally(playhead + rallyDuration - i * elapsed / steps, $('lefty').checked);
          showRally(models, disc, sample, elapsed / steps);
        }
        scrub = false;
        discs[1].visible = false;
        const team = sample.players[sample.holder ?? sample.last.from].team;
        rimMaterial.color.set((state.team === 'cyan') !== !!team ? '#19e3ff' : '#ff8a1f');
        $('rallyTime').value = sample.t;
        $('rallyClock').value = `${sample.t.toFixed(1)} / ${rallyDuration} s`;
        if ($('title').textContent !== sample.label) $('title').textContent = sample.label;
        renderer.render(scene, camera);
      }
    } else if (players.visible) {
      if (angle === 'spin' && !paused) yaw += dt * .9;
      if (library && !paused && models[0]?.R.ready) playhead += dt;
      const sample = library && preview(playhead);
      if (library) {
        const duration = moveDuration(sample.name);
        $('rallyTime').value = playhead % duration;
        $('rallyClock').value = `${(playhead % duration).toFixed(2)} / ${duration.toFixed(2)} s`;
        if (sample.beat && $('beat').textContent !== sample.beat) $('beat').textContent = sample.beat;
      }
      const input = library ? sample.input : pose();
      for (let i = 0; i < discs.length; i++) discs[i].visible = windup && !!models[i]?.R.ready;
      for (const [i, { R, cut, stock }] of models.entries()) {
        if (!R.ready) continue;
        if (scrub && library) {
          for (let frame = 40; frame >= 0; frame--) {
            const pose = preview(Math.max(0, playhead - frame / 60));
            R.update(1 / 60, playhead, pose.input);
            showMove(R, discs[i], pose, yaw);
          }
          scrub = false;
        } else if (!paused) {
          R.update(dt, t, input);
          if (!stock) fitBuild(R, cut);
        }
        R.root.rotation.y = yaw;
        if (library) {
          showMove(R, discs[i], sample, yaw);
          rimMaterial.color.set(input.freeSolar || sample.name === 'counter' || (sample.name === 'solar' && (input.charge > .88 || sample.away))
            ? '#ffab24' : state.team === 'cyan' ? '#19e3ff' : '#ff8a1f');
          continue;
        }
        if (windup) {
          const prop = discs[i];
          if (R.discSocket?.visible) {
            R.discSocket.getWorldPosition(prop.position);
            R.discSocket.getWorldQuaternion(prop.quaternion);
          } else {
            R.hands.r.getWorldPosition(prop.position);
            prop.position.x += Math.sin(yaw) * GRIP_OFFSET;
            prop.position.z += Math.cos(yaw) * GRIP_OFFSET;
            prop.rotation.set(0, yaw, bankAngle(input.charge), 'YXZ');
          }
          prop.scale.setScalar(1);
        }
      }
      renderer.render(scene, camera);
    }
    requestAnimationFrame(render);
  }
  requestAnimationFrame(render);
}
openStudio().catch(fail);
