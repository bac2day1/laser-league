import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const origin = new URL(args.find(arg => !arg.startsWith('--')) || 'http://127.0.0.1:5177').origin;
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname), 'Use a local Disc Arena server');
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => {
    if (msg.type() === 'error' && /^(frame error|render\b|hud\b|3D view failed)/.test(msg.text())) errors.push(msg.text());
  });
  await page.goto(`${origin}/game/?view=3d`);
  await page.locator('#ll-boot').waitFor({ state: 'hidden', timeout: 50000 });
  await page.locator('.home').getByRole('button', { name: /athlete studio/i }).click();
  const studio = page.locator('.athlete-creator');
  await studio.getByRole('button', { name: 'Jet', exact: true }).click();
  await studio.getByRole('button', { name: /^jerseys$/i }).click();
  await page.waitForFunction(() => {
    const prints = [...document.querySelectorAll('.ac-content img[data-look]')];
    return prints.length === 18 && prints.every(img => img.naturalWidth > 0);
  });
  const shirt = studio.getByRole('button', { name: 'Orbit Relay' });
  await shirt.click();
  const equipped = () => page.evaluate(() => JSON.parse(localStorage.getItem('ll-fe1')).hero);
  const look = await equipped();
  assert.equal(look, await shirt.locator('img').getAttribute('data-look'), 'Photo matches the saved shirt');
  await studio.getByRole('button', { name: /heirloom hanami/i }).click();
  assert.equal(await equipped(), look, 'Locked jerseys must preview without equipping');
  assert.match(await studio.locator('.ac-status').textContent(), /tier 23/i);
  await page.locator('[data-act=done]').click();
  await page.locator('.home').getByRole('button', { name: /battle pass/i }).click();
  await page.getByRole('button', { name: /Preview Longwei/ }).click();
  assert.equal(await studio.locator('[data-star=star-longwei]').getAttribute('aria-pressed'), 'true');
  assert.equal(await equipped(), look, 'Pass previews must not replace the personal build');
  await studio.locator('[data-mode=build]').click();
  await studio.locator('[data-section=hair]').click();
  await studio.locator('[data-part=cut][data-choice="8"]').click();
  assert.equal(await equipped(), look, 'Locked hairstyles are preview only');
  await studio.locator('[data-section=gear]').click();
  await page.waitForFunction(() => [...document.querySelectorAll('[data-part=gear] img')].every(i => i.naturalWidth > 0));
  await page.goto(`${origin}/game/design-studio.html?view=moves&move=rally`);
  await page.getByRole('group', { name: 'Bot difficulty' }).getByRole('button', { name: 'God' }).click();
  await page.getByLabel('Live 4v4 / Court').selectOption('ricochet');
  await page.getByRole('link', { name: 'Watch 4v4' }).click();
  await page.waitForFunction(() => window.__flow?.G?.mode === 'play' && window.__flow.G.exhibition
    && window.__v3.heroes.length === 8 && window.__v3.heroes.every(h => h.R.ready && h.R.discSocket));
  const state = await page.evaluateHandle(() => ({
    game: window.__flow.G, player: window.__flow.ME(), records: localStorage.getItem('ll-rec1'),
  }));
  const humans = () => page.evaluate(() => window.__flow.P.filter(p => p.human).length);
  assert.equal(await humans(), 0);
  const allElite = () => page.evaluate(() => window.__flow.P.every(p => p.god));
  assert.ok(await allElite());
  assert.equal(await page.evaluate(() => window.__flow.MAP), 'ricochet');
  const palettes = await page.evaluate(() => {
    const players = new Set();
    const perPlayer = window.__v3.heroes.map(h => {
      const parts = new Set();
      h.R.rig.traverse(node => {
        if (node.isSkinnedMesh) { parts.add(node.skeleton); players.add(node.skeleton); }
      });
      return parts.size;
    });
    return { count: players.size, perPlayer };
  });
  assert.equal(palettes.count, 8, 'Each athlete animates independently');
  assert.ok(palettes.perPlayer.every(n => n === 1), 'All garments share their wearer’s pose');
  const measureStrides = id => page.evaluate(id => {
    const { R, height } = window.__v3.heroes.find(h => h.R.hero.id === id);
    const head = R.rig.getObjectByName('Head'), hip = R.rig.getObjectByName('pelvis');
    const point = R.root.position.clone(), origin = point.clone(), dt = 1 / 120, measurements = [];
    for (const holding of [false, true]) for (const lefty of [false, true]) {
      let low = Infinity, high = -Infinity, aboveHip = 0, wrongSide = 0;
      let front = -Infinity, back = Infinity, jump = 0;
      const side = lefty ? 'l' : 'r';
      const thumb = R.rig.getObjectByName(`thumb_03_${side}`);
      const fingers = ['index', 'middle', 'ring', 'pinky'].map(digit => R.rig.getObjectByName(`${digit}_03_${side}`));
      const local = point.clone();
      let gripErrors = 0;
      const last = point.clone();
      const toe = lefty ? R.bones.toeL : R.bones.toeR;
      const strikes = [];
      let swingFoot = false, lastToe, drift = 0, travel = 0;
      const vy = holding ? window.__game.lab.SP.capHold : window.__game.lab.SP.cap;
      for (let i = 0; i < 360; i++) {
        const t = i * dt;
        R.root.position.set(0, 0, vy * t);
        R.root.rotation.set(0, 0, 0);
        R.update(dt, t, { x: 0, y: vy * t, vx: 0, vy, face: 0, speed01: 1, alive: true,
          lefty, holding, flick: i % 90 > 45, charge: 0, arenaScale: height / 2.1 });
        R.ground();
        if (i < 120) continue;
        toe.getWorldPosition(point);
        if (point.y > .11 * R.root.scale.x) swingFoot = true;
        if (point.y < .05 * R.root.scale.x) {
          if (swingFoot) strikes.push(t);
          swingFoot = false;
          if (lastToe != null) {
            drift += Math.abs(point.z - lastToe);
            travel += vy * dt;
          }
          lastToe = point.z;
        } else lastToe = null;
        const y = head.getWorldPosition(point).y;
        low = Math.min(low, y);
        high = Math.max(high, y);
        if (holding) {
          const pelvis = hip.getWorldPosition(point).y;
          R.discSocket.getWorldPosition(point);
          if (!R.discSocket.visible || point.y > pelvis + .1 * height) aboveHip++;
          const depth = bone => R.discSocket.worldToLocal(bone.getWorldPosition(local)).y;
          if (depth(thumb) < .015 || fingers.some(finger => depth(finger) > -.015)) gripErrors++;
          point.sub(R.root.getWorldPosition(origin));
          if (point.x * (lefty ? 1 : -1) < .12 * height) wrongSide++;
          front = Math.max(front, point.z);
          back = Math.min(back, point.z);
          if (i > 120) jump = Math.max(jump, point.distanceTo(last));
          last.copy(point);
        }
      }
      const steps = (strikes.length - 1) * 120 / (strikes.at(-1) - strikes[0]);
      measurements.push({ id, lefty, steps, slip: drift / travel, bob: (high - low) / height, aboveHip, wrongSide, holding, gripErrors, swing: (front - back) / height, jump: jump / height });
    }
    return measurements;
  }, id);
  const strides = [...await measureStrides('ace'), ...await measureStrides('jet')];
  for (const { id, lefty, steps, slip, bob, aboveHip, wrongSide, holding, gripErrors, swing, jump } of strides) {
    assert.ok(steps > 135 && steps < 195, `${id} sprint: ${steps} steps/minute`);
    assert.ok(slip < .18, `${id} support shoe drifted ${(slip * 100).toFixed(1)}% of travel`);
    assert.ok(bob < .035, `${id} head bob: ${(bob * 100).toFixed(1)}% of height`);
    assert.equal(aboveHip, 0, 'Uncharged carrier should keep the disc low');
    assert.equal(wrongSide, 0, 'Carry outside the throwing-side thigh');
    if (holding) {
      assert.equal(gripErrors, 0, `${id} ${lefty ? 'left' : 'right'}: thumb and fingertips must stay on opposite faces while aiming on the run`);
      assert.ok(swing > .2 && swing < .55, `Rim must swing with the stride: ${swing}`);
      assert.ok(jump < .06, `Changing aim should not snap the rim across the hand: ${jump}`);
    }
  }
  console.log('Sprint:', strides.map(({ id, lefty, holding, steps, slip }) =>
    `${id} ${lefty ? 'L' : 'R'} ${holding ? 'carry' : 'free'} ${Math.round(steps)} spm, ${(slip * 100).toFixed(1)}% slip`).join('; '));
  await page.getByTitle('Half speed').click();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  const snapshot = () => page.evaluate(() => [window.__flow.G.clock, window.__flow.G.score, window.__game.disc.x, window.__game.disc.y,
    ...window.__flow.P.map(p => [p.x, p.y, p.stun])]);
  const frozen = await snapshot();
  await page.getByLabel('Follow in replay').selectOption('2');
  await page.getByRole('button', { name: 'Previous frame' }).click();
  await page.getByRole('button', { name: 'Next frame' }).click();
  assert.deepEqual(await snapshot(), frozen, 'Review must not run the bots or edit the live game');
  await page.getByRole('button', { name: 'Back to live' }).click();
  await page.waitForFunction(t => window.__flow.G.clock > t, frozen[0]);
  await page.getByRole('button', { name: 'Wide', exact: true }).click();
  assert.deepEqual(await page.evaluate(() => [window.__flow.G.halfSpeed, window.__v3.view]), [true, 1]);
  await page.getByRole('button', { name: 'Play as #7' }).click();
  assert.deepEqual(await page.evaluate(() => [window.__flow.G.halfSpeed, window.__v3.view]), [false, 0]);
  assert.equal(await humans(), 1);
  await page.keyboard.down('w');
  await page.waitForFunction(() => window.__flow.ME().iny < 0);
  await page.keyboard.up('w');
  await page.getByRole('button', { name: 'Watch 4v4' }).click();
  assert.equal(await humans(), 0);
  assert.ok(await allElite(), 'Handing control back must restore the selected bot tier');
  assert.ok(await page.evaluate(s => s.game === window.__flow.G && s.player === window.__flow.ME(), state));

  // Exercise the normal end-of-goal transition without waiting for a bot to score.
  await page.evaluate(() => {
    const { G, CFG } = window.__flow;
    G.score.A = CFG.target;
    G.mode = 'goal';
    G.t = 0;
  });
  const again = page.getByRole('button', { name: 'Rematch' });
  await again.waitFor();
  assert.ok(await page.evaluate(s => localStorage.getItem('ll-rec1') === s.records, state));
  await again.click();
  await page.waitForFunction(s => window.__flow.G !== s.game && window.__flow.G.exhibition, state);
  assert.ok(await allElite(), 'Rematch must preserve the chosen difficulty');
  assert.equal(await humans(), 0);
  assert.deepEqual(await page.evaluate(() => window.__flow.G.score), { A: 0, B: 0 });
  if (args.includes('--full')) {
    // Follow an untouched rematch on the real animation clock. The smoke
    // test above deliberately skips the rest of its game to reach rematch.
    const report = await page.evaluate(async () => {
      const { __flow: flow, __v3: view, __game: game } = window;
      const start = performance.now(), moves = new Set();
      let frames = 0, missing = 0, lastHolder, since = 0, longest = 0;
      const sample = view.camera.position.clone();
      while (flow.G.mode !== 'final') {
        await new Promise(resolve => requestAnimationFrame(resolve));
        if (performance.now() - start > 600000) throw Error('Exhibition did not reach the target within ten minutes');
        if (flow.G.mode !== 'play') continue;
        frames++;
        const { holder } = game.disc;
        if (holder !== lastHolder) {
          lastHolder = holder;
          since = flow.G.clock;
        }
        if (holder) longest = Math.max(longest, flow.G.clock - since);
        for (const { p, R, move, idleTrk, crown, pillar } of view.heroes) {
          if (move) moves.add(move.kind);
          if (!R.ready || !R.discSocket) throw Error(`Missing rig: ${p.callsign}`);
          if ((crown.visible && pillar.visible) !== (holder === p)) throw Error(`Carrier light mismatch: ${p.callsign}`);
          if (holder === p && !idleTrk && !R.discSocket.visible) missing++;
          for (const point of [R.hands.l, R.hands.r, R.bones.footL, R.bones.footR, R.discSocket]) {
            if (!Number.isFinite(point.getWorldPosition(sample).lengthSq())) throw Error(`Invalid pose: ${p.callsign}`);
          }
        }
      }
      return { frames, moves: [...moves], missing, longest: +longest.toFixed(2),
        score: flow.G.score, target: flow.CFG.target, passes: flow.MT.pass, saves: flow.MT.save };
    });
    console.log('Full exhibition:', report);
    assert.ok(report.frames > 0 && Math.max(report.score.A, report.score.B) >= report.target);
    assert.equal(report.missing, 0, 'Carrier lost its disc attachment');
  }
  assert.deepEqual(errors, []);
  console.log('4v4 exhibition: spectator, takeover, handback, records and rematch passed');
} finally {
  await browser.close();
}
