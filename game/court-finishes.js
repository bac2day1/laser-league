import * as THREE from 'three';

const inks = {
  b: ['#19e3ff', '#065b79', '#009cbf'],
  o: ['#ff8a1f', '#9b3816', '#ea531c'],
  m: ['#ac97ff', '#504289', '#7560d6'],
};

// The bevels, shadow gaps and light recess follow one continuous cut around the shell.
// Each row is [height, inset, finish of the strip above it].
function profile(cut, h) {
  return [
    [0, .065, 'joint'], [.045, .016, 'joint'], [.085, .016, 'metal'],
    [.1, .025, 'joint'], [.115, .055, 'joint'], [.15, .055, 'light'],
    [.17, .055, 'joint'], [.2, .052, 'metal'], [.235, .005, 'paint'],
    [cut - .075, .005, 'paint'], [cut - .041, .013, 'metal'], [cut - .03, .044, 'joint'],
    [cut - .019, .06, 'light'], [cut + .019, .06, 'joint'], [cut + .031, .045, 'metal'],
    [cut + .047, .012, 'shell'], [cut + .09, 0, 'shell'], [h - .107, 0, 'shell'], [h - .065, .012, 'metal'],
    [h - .035, .044, 'joint'], [h - .032, .061, 'joint'], [h - .045, .074, 'shell'],
    [h - .012, .105, 'shell'], [h, .145, 'lid'],
  ];
}

function weave() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#cecece'; g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) for (let x = 0; x < 64; x += 8) {
    const cross = (x + y) % 16;
    g.fillStyle = cross ? '#dedede' : '#ffffff';
    for (let i = 0; i < 8; i += 2) g.fillRect(x + (cross ? 0 : i), y + (cross ? i : 0), cross ? 8 : 1, cross ? 1 : 8);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4;
  return tex;
}

function vents() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  const lacquer = g.createLinearGradient(0, 0, 0, 512);
  for (const [t, shade] of [[0, '#858585'], [.1, '#fcfcfc'], [.67, '#dadada'], [.97, '#969696'], [1, '#616161']]) lacquer.addColorStop(t, shade);
  g.fillStyle = lacquer; g.fillRect(0, 0, 512, 512);
  // A recessed, tapered bank of flutes under the impact edge.
  for (let i = 0; i < 23; i++) {
    const length = 320 * (1 - i / 24) ** 1.6;
    const x = 48 + i * 16;
    g.lineWidth = 6; g.lineCap = 'round';
    for (const [dy, color] of [[3, '#ffffff'], [0, '#535353']]) {
      g.strokeStyle = color; g.beginPath();
      g.moveTo(x, 468 + dy); g.lineTo(x + .28 * length, 468 - length + dy); g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c); tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = 8;
  return tex;
}

function capArt(day, ink, paint) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 512;
  const g = canvas.getContext('2d');
  g.fillStyle = day ? '#ebece7' : '#243448'; g.fillRect(0, 0, 512, 512);
  g.beginPath(); g.moveTo(-5, 392); g.bezierCurveTo(135, 372, 360, 119, 518, 115);
  g.lineTo(518, 520); g.lineTo(-5, 520); g.closePath();
  const lacquer = g.createLinearGradient(0, 445, 490, 244);
  lacquer.addColorStop(0, paint); lacquer.addColorStop(1, ink);
  g.fillStyle = lacquer; g.fill();
  g.strokeStyle = '#101926'; g.lineWidth = 12; g.stroke();
  g.strokeStyle = day ? '#c6d0d9' : ink; g.lineWidth = 3; g.stroke();
  g.clip();
  for (let i = 0; i < 28; i++) {
    g.beginPath(); g.ellipse(610, 574, 450 + i * 8, 300 + i * 8, -.45, 0, Math.PI * 2);
    g.strokeStyle = '#0d1b352e'; g.lineWidth = 2; g.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas); tex.anisotropy = 8; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Batch by finish instead of making a mesh per bevel or panel.
function shellBuilder(envMap, day, fabric, cap) {
  const surfaces = new Map();
  function strip(name, a, b) {
    if (!surfaces.has(name)) surfaces.set(name, { pos: [], uv: [], color: [], index: [] });
    const { pos, uv, color, index } = surfaces.get(name);
    const first = pos.length / 3;
    for (let i = 0; i < a.length; i++) {
      for (const p of [a[i], b[i]]) {
        pos.push(p.x, p.y, p.z); uv.push(p.u, p.v); color.push(p.color.r, p.color.g, p.color.b);
      }
      if (i) {
        const n = first + i * 2;
        index.push(n - 2, n - 1, n, n, n - 1, n + 1);
      }
    }
  }
  function finish() {
    const group = new THREE.Group();
    const recipes = {
      joint: { color: 0x101723, roughness: .67 },
      shell: { color: day ? 0xf8f6ec : 0x314159, metalness: day ? .18 : .58, roughness: day ? .33 : .43, map: fabric.weave },
      metal: { color: 0xdbe7ef, metalness: .83, roughness: .21 },
      paint: { metalness: .28, roughness: .26, vertexColors: true, map: fabric.vents, bumpMap: fabric.vents, bumpScale: .009 },
      lid: { map: cap, metalness: .27, roughness: .32 },
    };
    for (const [name, data] of surfaces) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(data.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3));
      geo.setIndex(data.index); geo.computeVertexNormals();
      const mat = name === 'light' ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
        : new THREE.MeshStandardMaterial({ envMap, envMapIntensity: .85, ...recipes[name] });
      mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = mesh.receiveShadow = name !== 'light';
      group.add(mesh);
    }
    return group;
  }
  return { strip, finish };
}

export function createCourtFinish(id, envMap) {
  const day = id === 'daybreak', fabric = { weave: weave(), vents: vents() }, caps = new Map();
  const palette = {};
  for (const [key, colors] of Object.entries(inks)) {
    palette[key] = { light: new THREE.Color(colors[0]), paint: new THREE.Color(colors[day ? 2 : 1]) };
  }
  function pylon(tiers, team) {
    const colors = palette[team];
    if (!caps.has(team)) caps.set(team, capArt(day, inks[team][0], inks[team][day ? 2 : 1]));
    const batch = shellBuilder(envMap, day, fabric, caps.get(team));
    for (const t of tiers) {
      const rows = [], cos = Math.cos(t.rot), sin = Math.sin(t.rot);
      const radius = Math.min(.26, t.w * .22, t.d * .22), steps = 16;
      const h = t.h + (t === tiers[0] ? t.y : 0), bottom = t.y + t.h - h;
      for (let i = 0; i <= steps * 4; i++) {
        const side = Math.floor(i / steps) % 4, k = i % steps;
        const angle = (side + Math.min(1, k / 5)) * Math.PI / 2;
        const u = Math.max(0, (k - 5) / (steps - 5));
        const dx = [1 - u * 2, -1, -1 + u * 2, 1][side];
        const dz = [1, 1 - u * 2, -1, -1 + u * 2][side];
        const arc = k < 5 ? k / 5 * .19 : .19 + u * .81;
        const phase = (side + arc) * Math.PI / 2;
        const cut = .535 + .18 * Math.cos(phase + 1.02) + .038 * Math.sin(phase * 2);
        profile(cut * h, h).forEach(([y, inset, name], j) => {
          const taper = 1 + (t.top - 1) * y / h;
          const x = dx * (t.w * taper / 2 - radius) + Math.cos(angle) * (radius - inset);
          const z = dz * (t.d * taper / 2 - radius) + Math.sin(angle) * (radius - inset);
          if (!rows[j]) rows.push({ name, points: [] });
          const painted = name === 'paint' || rows[j - 1]?.name === 'paint';
          rows[j].points.push({
            x: t.cx + cos * x + sin * z, y: bottom + y, z: t.cz - sin * x + cos * z,
            u: name === 'lid' ? .5 + x / (t.w * t.top - .29) : painted ? side + arc : (side + arc) * 11,
            v: name === 'lid' ? .5 - z / (t.d * t.top - .29) : painted ? (y - .235) / (cut * h - .276) : y * 11,
            color: colors[name] || colors[rows[j - 1]?.name] || colors.paint,
          });
        });
      }
      for (let j = 1; j < rows.length; j++) batch.strip(rows[j - 1].name, rows[j - 1].points, rows[j].points);
      const rim = rows.at(-1).points;
      batch.strip('lid', rim, rim.map(() => ({ x: t.cx, y: bottom + h, z: t.cz, u: .5, v: .5, color: colors.paint })));
    }
    return batch.finish();
  }

  function boards(points) {
    const batch = shellBuilder(envMap, day, fabric);
    const lengths = points.map(([x, z], i) => {
      const [x1, z1] = points[(i + 1) % points.length];
      return Math.hypot(x1 - x, z1 - z);
    });
    const total = lengths.reduce((a, b) => a + b, 0), waves = Math.max(1, Math.round(total / 16));
    let start = 0;
    points.forEach(([x, z], i) => {
      const [x1, z1] = points[(i + 1) % points.length], len = lengths[i];
      if (!len) return;
      const nx = (z1 - z) / len, nz = (x - x1) / len;
      const inward = nx * x + nz * z > 0 ? -1 : 1;
      const n = Math.max(1, Math.ceil(len * 2)), rows = [];
      for (let k = 0; k <= n; k++) {
        const dist = start + len * k / n, phase = dist / total * waves * 2 * Math.PI;
        const px = x + (x1 - x) * k / n, pz = z + (z1 - z) * k / n;
        const side = palette[pz < 0 ? 'o' : 'b'];
        const cut = .44 + .16 * Math.sin(phase) + .045 * Math.sin(2 * phase);
        const h = 1.01 + .038 * Math.sin(phase);
        const section = [[0, .015, 'joint'], [.09, .015, 'metal'], [.12, .046, 'paint'],
          [cut - .025, .046, 'joint'], [cut - .012, .022, 'light'], [cut + .012, .022, 'metal'],
          [cut + .03, .052, 'shell'], [h - .085, .052, 'metal'], [h - .055, .063, 'joint'],
          [h - .033, .063, 'light'], [h, .063, 'metal'], [h, -.075, 'joint']];
        section.forEach(([y, depth, name], j) => {
          if (!rows[j]) rows.push({ name, points: [] });
          const key = name === 'light' || section[j - 1]?.[2] === 'light' ? 'light' : 'paint';
          const color = palette.m[key].clone().lerp(side[key], Math.min(1, Math.abs(pz) / 9));
          const painted = name === 'paint' || section[j - 1]?.[2] === 'paint';
          rows[j].points.push({ x: px + nx * inward * depth, y, z: pz + nz * inward * depth,
            u: painted ? dist / 3.6 : dist * 6, v: painted ? (y - .12) / (cut - .145) : y * 6, color });
        });
      }
      for (let j = 1; j < rows.length; j++) batch.strip(rows[j - 1].name, rows[j - 1].points, rows[j].points);
      start += len;
    });
    return batch.finish();
  }
  return { pylon, boards, dispose() { fabric.weave.dispose(); fabric.vents.dispose(); for (const texture of caps.values()) texture.dispose(); } };
}
