import * as THREE from 'three';
import { bearing, catchTurn, divePose, durations, pressureSide, releasePoint, useFlick } from './athlete-moves.js';

const { smoothstep, lerp } = THREE.MathUtils;
export const rallyDuration = 30;

// Court-space cuts. A route keeps running through contact, independently
// of which player owns the disc or where the camera is pointing.
const routes = [
  [[0,-3,2],[1.1,-2,1],[2.1,-2,1],[3.6,-3.6,2.7],[5.1,-1.3,.8],[6.4,-3.5,1.9],[8,-2.7,.2],[9.5,-1.1,1.5],[11.4,-3.6,.3],[13,-2.3,2.6],[14,-2.3,2.6],[16,-.9,1],[17.5,-3.8,1.7],[19.3,-1.6,.3],[21,-3.7,2.4],[23,-1,1.2],[24.6,-3.5,.3],[26.6,-2.5,2.5],[28.6,-1.4,1],[30,-3,2]],
  [[0,2.4,1],[1.3,1,2.4],[2.9,3.8,.5],[4,2,2.5],[5.6,3.4,1],[7.5,1.2,.3],[9,3.6,2.4],[10.5,2.5,.5],[12.5,.9,1.4],[14.1,3.8,2.6],[15.4,2,.65],[17.4,3.5,2.3],[18.7,1.1,1],[20.2,3.5,.4],[22,2,2.6],[23.4,3.8,1.5],[25.5,1,.5],[27,3.5,2.5],[28,1.4,2],[30,2.4,1]],
  [[0,-1.2,-2.6],[1,-1,-.5],[2.5,-3.4,-1.4],[4.3,-1.5,-.7],[6.3,-3.6,-2.5],[7.9,-1,-1.6],[9.6,-3.8,-.4],[11,-1.9,-2.4],[12.7,-3.8,-.8],[14,-1,-1.6],[15.7,-3.2,-2.6],[17.7,-1.5,-.3],[19.4,-3.6,-2.4],[21,-1.3,-1.7],[22.5,-3.6,-.5],[24.7,-1.6,-1.7],[26,-3.8,-2.3],[27.7,-1,-.5],[30,-1.2,-2.6]],
  [[0,3.5,-1.6],[1.5,1.5,-1.4],[3.1,3.2,-2.6],[5,1,-.5],[6.5,3.4,-1.6],[7.8,2.2,-2.5],[9.4,1,-.4],[11,3.6,-1.2],[12.5,1.6,-2.4],[14.3,3.5,-.4],[16,1,-1.4],[17.4,3,-2.5],[19,1.7,-.6],[20.7,3.8,-2.4],[22.2,1.2,-1.2],[24,3.6,-.6],[25.8,1.8,-2.4],[27.5,3.4,-.5],[29,1,-1.5],[30,3.5,-1.6]],
];

function position(index, time) {
  const route = routes[index];
  const next = route.findIndex(([t]) => t > time);
  const [a, x, y] = route[next - 1], [b, endX, endY] = route[next];
  const u = (time - a) / (b - a);
  // Burst into the lane, then brake before reversing off the planted foot.
  const k = u * u * u * (10 + u * (6 * u - 15));
  const speed = 30 * u * u * (1 - u) * (1 - u) / (b - a);
  return { x: lerp(x, endX, k), y: lerp(y, endY, k), vx: (endX - x) * speed, vy: (endY - y) * speed, team: index < 2 ? 0 : 1 };
}

// Release, arrival, receiver, technique, contact. This is choreography,
// not a second match simulation. Each catch sets up the next throw.
const plays = [
  [1.86,2.31,1,'throw','catch','Sell the fake',true],
  [2.71,3.12,0,'chain','catch','Quick return'],
  [4.53,4.94,3,'curve','intercept','Cut off the angle'],
  [6.12,6.58,2,'pass','catch','Pass in stride'],
  [7.08,7.49,3,'chain','catch','Give and go'],
  [8.95,9.43,0,'solar','perfect','High save'],
  [9.89,10.29,1,'counter','catch','Solar return'],
  [11.85,12.26,0,'pass','catch','Cross-court cut'],
  [13.77,14.26,3,'throw','diveCatch','Diving steal'],
  [15.75,16.19,2,'throw','catch','Recover and turn'],
  [17.46,17.86,3,'pass','catch','Short touch'],
  [18.28,18.71,2,'chain','catch','Redirect'],
  [20.09,20.57,1,'curve','intercept','Read the curve'],
  [21.95,22.39,0,'throw','catch','Change of pace',true],
  [23.68,24.13,3,'solar','perfect','High save'],
  [24.57,24.98,2,'counter','catch','Counterattack'],
  [26.45,26.93,3,'pass','catch','Find the opening'],
  [28.46,28.94,0,'throw','intercept','Steal and reset'],
].map(([release, arrival, to, kind, catchKind, label, fake], i, list) => {
  const from = list[(i + list.length - 1) % list.length][2];
  const start = position(from, release), end = position(to, arrival);
  const angle = Math.atan2(end.x - start.x, end.y - start.y);
  const charge = kind === 'solar' ? 1 : kind === 'throw' || kind === 'curve' ? .82 : 0;
  return { release, arrival, from, to, kind, catchKind, label, fake, start, end, angle, charge, spin: kind === 'curve' ? .8 : 0 };
});

function catchStance(play, base) {
  const angle = bearing(play.angle + Math.PI - base);
  return play.catchKind === 'diveCatch' ? angle : catchTurn(angle, 1);
}

export function sampleRally(time, lefty) {
  const t = time % rallyDuration;
  let next = plays.findIndex(play => play.release > t);
  if (next < 0) next = 0;
  const play = plays[next], last = plays[(next + plays.length - 1) % plays.length];
  const age = t - last.arrival + (t < last.release ? rallyDuration : 0);
  const until = play.release - t + (play.release <= t ? rallyDuration : 0);
  const flight = age < 0 ? 1 + age / (last.arrival - last.release) : null;
  const players = routes.map((_, i) => position(i, t));
  const holder = flight == null ? play.from : null;
  const focus = holder == null ? { x: lerp(last.start.x, last.end.x, flight), y: lerp(last.start.y, last.end.y, flight) } : players[holder];
  for (const [i, p] of players.entries()) {
    const speed = Math.hypot(p.vx, p.vy);
    const base = p.team ? 0 : Math.PI;
    const input = { ...p, alive: true, lefty: i % 2 ? !lefty : lefty, face: base, holding: holder === i,
      speed01: speed * .74 / 6 };
    p.input = input;
    if (i === play.from) {
      const source = bearing(last.angle + Math.PI - base);
      const dive = last.catchKind === 'diveCatch';
      const from = catchStance(last, base);
      const aim = bearing(play.angle - base);
      const to = aim - Math.sin(aim) * .35;
      const ready = smoothstep(age, -.36, -.02);
      const span = age + until;
      const turn = smoothstep(age, dive ? .38 : .055, Math.min(span - .045, dive ? 1 : .77));
      input.face += from * ready + bearing(to - from) * turn;
      input.aim = Math.sin(aim) * .35 * turn;
      input.incoming = Math.sin(source) * .79;
      input.flick = useFlick(aim - from, input.lefty);
      input.redirect = span < .55;
      const start = releasePoint * durations[play.kind];
      const receive = Math.min(durations[last.catchKind], span - start);
      if (age < 0) input.approach = { progress: ready, one: last.catchKind === 'intercept', high: last.catchKind === 'perfect' };
      if (dive && age > -.30 && age < .36) {
        input.flight = divePose(age < .04, (age + .30) / .34, 1 - (age - .04) / .32, true);
        input.face = base + source * ready;
      }
      if (age >= 0 && age < receive) input.move = { kind: last.catchKind, u: age / receive };
      const { charge, spin } = play;
      const load = 1 - smoothstep(until, start, start + .56);
      input.charge = charge * load;
      input.spin = spin * load;
      if (until <= start) input.move = { kind: play.kind, u: releasePoint - until / durations[play.kind], charge, spin };
      const feint = Math.min(1, span - receive - .2);
      if (play.fake && age > receive && until > feint - durations.fake) {
        input.charge = .55 * smoothstep(age, receive, span - feint);
        if (until <= feint) input.move = { kind: 'fake', u: (feint - until) / durations.fake, charge: .55 };
      }
      if (input.holding) input.pressure = pressureSide(p, players, input.face);
    } else if (i === last.from) {
      const elapsed = age + last.arrival - last.release;
      const u = releasePoint + elapsed / durations[last.kind];
      const angle = bearing(last.angle - base);
      input.face += (angle - Math.sin(angle) * .35) * (1 - smoothstep(elapsed, .24, .75));
      if (u < 1) {
        const previous = plays[(next + plays.length - 2) % plays.length];
        input.flick = useFlick(angle - catchStance(previous, base), input.lefty);
        input.aim = Math.sin(angle) * .35;
        input.move = { kind: last.kind, u, charge: last.charge, spin: last.spin };
      }
    }
    if (!input.holding) input.look = bearing(Math.atan2(focus.x - p.x, focus.y - p.y) - input.face);
  }
  return { t, players, holder, flight, last, label: flight == null ? play.label : last.label };
}

const rim = new THREE.Vector3(), plane = new THREE.Quaternion();
export function rallyFloor() {
  const canvas = document.createElement('canvas');
  canvas.width = 1536; canvas.height = 1024;
  const g = canvas.getContext('2d');
  g.fillStyle = '#22354c';
  g.fillRect(0, 0, 1536, 1024);
  for (let i = 0; i < 16; i++) {
    g.fillStyle = i % 2 ? '#ffffff06' : '#00000006';
    g.fillRect(i * 96, 0, 96, 1024);
  }
  g.strokeStyle = '#8292a6'; g.lineWidth = 4;
  g.beginPath(); g.roundRect(64, 64, 1408, 896, 68); g.stroke();
  g.fillStyle = '#6c7d93'; g.fillRect(64, 510, 1408, 4);
  for (let x = 128; x < 1536; x += 128) {
    for (const y of [64, 940]) g.fillRect(x, y, 4, 20);
  }
  for (const y of [86, 930]) {
    for (let x = 530; x < 1000; x += 17) {
      g.fillRect(x, y, 7, 8);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 8),
    new THREE.MeshStandardMaterial({ map, roughness: .52, metalness: .18 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  return floor;
}

export function showRally(models, disc, sample, dt) {
  const { players, last, flight, holder, t } = sample;
  for (const [i, { R }] of models.entries()) {
    const { x, y, input } = players[i], { face, flight: dive } = input;
    const pitch = dive?.pitch || 0, tip = Math.sin(pitch);
    R.root.rotation.set(pitch, face, 0, 'YXZ');
    R.root.position.set(x - Math.sin(face) * tip, dive?.lift || 0, y - Math.cos(face) * tip);
    if (dt) R.update(dt, t, input);
    R.ground();
  }
  disc.visible = true;
  disc.scale.setScalar(1);
  const socket = models[holder ?? last.from].R.discSocket;
  if (holder != null) {
    disc.userData.launch = null;
    socket.getWorldPosition(disc.position);
    socket.getWorldQuaternion(disc.quaternion);
    return;
  }
  if (disc.userData.launch?.play !== last) {
    disc.userData.launch = { play: last, start: socket.getWorldPosition(new THREE.Vector3()), flick: players[last.from].input.flick };
  }
  const target = models[last.to].R.discSocket;
  const start = disc.userData.launch.start;
  rim.set(last.end.x - Math.sin(last.angle) * .5, last.catchKind === 'perfect' ? 1.65 : 1.4, last.end.y - Math.cos(last.angle) * .5);
  const settle = smoothstep(flight, .55, 1);
  if (target.visible) rim.lerp(target.getWorldPosition(disc.position), settle);
  disc.position.lerpVectors(start, rim, flight);
  const arc = 4 * flight * (1 - flight);
  disc.position.y += arc * .1;
  if (last.kind === 'curve') {
    disc.position.x += Math.cos(last.angle) * arc * .68;
    disc.position.z -= Math.sin(last.angle) * arc * .68;
  }
  disc.quaternion.identity();
  if (target.visible) disc.quaternion.slerp(target.getWorldQuaternion(plane), settle);
  const thrower = players[last.from].input;
  disc.rotateY(flight * Math.PI * 6 * (thrower.lefty !== disc.userData.launch.flick ? -1 : 1));
}
