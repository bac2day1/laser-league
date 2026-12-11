// Measure an actual 4K framebuffer. A headless browser cannot verify monitor scanout or tearing.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const origin = new URL(args.find(arg => !arg.startsWith('--')) || 'http://127.0.0.1:5177').origin;
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname), 'Use a local Disc Arena server');
const uncapped = args.includes('--uncapped');
const room = args.find(arg => arg.startsWith('--room='))?.slice(7);
if (room !== undefined) assert.match(room, /^[A-Z]{4}$/, 'Supply a four-letter rehearsal room code');
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', args: uncapped ? ['--disable-frame-rate-limit'] : [] });
try {
  const page = await browser.newPage({ viewport: { width: 3840, height: 2160 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && /^(frame error|render\b|hud\b|3D view failed|Restoring arena)/.test(m.text())) errors.push(m.text()); });
  await page.route('**/*', r => /^https?:/.test(r.request().url()) && new URL(r.request().url()).origin !== origin ? r.abort() : r.continue());
  await page.addInitScript(() => localStorage.setItem('ll-gfx', 'ultra'));
  await page.goto(`${origin}/game/?view=3d${room ? '&join=' + room : ''}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__v3?.stats.ms > 0, null, { timeout: 120000 });
  if (room) await page.waitForFunction(() => window.__flow.ONLINE?.role === 'client' && !window.__flow.ONLINE.spectator && window.__flow.P.filter(p => p.human).length === 8);
  else await page.evaluate(() => window.__flow.startMatch({ teamSize: 4, skill: 2, hero: 'striker', map: 'classic' }));
  await page.waitForFunction(() => window.__flow.G.mode === 'play' && window.__v3.heroes.every(h => h.R.ready));
  const result = await page.evaluate(async () => {
    const v = window.__v3, gl = v.renderer.getContext(), debug = gl.getExtension('WEBGL_debug_renderer_info');
    const cpu = [], frame = [], gpu = [], pending = [], stalls = [];
    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), render = v.render;
    let last = 0, hidden = document.hidden;
    v.render = (...args) => {
      const now = performance.now();
      if (last) {
        frame.push(now - last);
        if (now - last > 50) stalls.push({ gapMs: Math.round(now - last), time: Math.round(now), phase: window.__flow.G.mode });
      }
      last = now; hidden ||= document.hidden;
      const q = timer && gl.createQuery();
      if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
      render(...args);
      cpu.push(v.stats.ms);
      if (q) {
        gl.endQuery(timer.TIME_ELAPSED_EXT); pending.push(q);
        if (gl.getParameter(timer.GPU_DISJOINT_EXT)) { pending.splice(0).forEach(item => gl.deleteQuery(item)); }
        while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
          const item = pending.shift(); gpu.push(gl.getQueryParameter(item, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(item);
        }
      }
    };
    try { await new Promise(resolve => setTimeout(resolve, 20000)); }
    finally { v.render = render; pending.forEach(item => gl.deleteQuery(item)); }
    const summary = samples => {
      if (!samples.length) return null;
      samples.sort((a, b) => a - b);
      const at = p => +samples[Math.ceil(samples.length * p) - 1].toFixed(2);
      return { samples: samples.length, median: at(.5), p99: at(.99), worst: at(1) };
    };
    return {
      gpu: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'not reported', hidden, quality: v.getQuality(),
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], players: v.heroes.length,
      onlinePlayers: window.__flow.ONLINE ? window.__flow.P.filter(p => p.human).length : 0,
      meanFps: +(frame.length * 1000 / frame.reduce((a, b) => a + b, 0)).toFixed(1),
      frameMs: summary(frame), rendererCpuMs: summary(cpu), rendererGpuMs: summary(gpu),
      framesOverBudget: frame.filter(ms => ms > 1000 / 144).length, framesOver50ms: frame.filter(ms => ms > 50).length,
      stalls: stalls.slice(0, 10), contextLosses: v.stats.lost || 0, renderErrors: v.stats.err || 0,
    };
  });
  console.log(JSON.stringify({ pacing: uncapped ? 'uncapped throughput (not display scanout)' : 'browser default', ...result }, null, 2));
  assert.deepEqual(errors, []);
  assert.deepEqual(result.buffer, [3840, 2160]);
  assert.equal(result.quality, 'ultra'); assert.equal(result.players, 8);
  if (room) assert.equal(result.onlinePlayers, 8);
  assert.ok(!result.hidden && result.frameMs?.samples > 1, 'No valid foreground frame sample');
  assert.equal(result.contextLosses + result.renderErrors, 0);
  if (args.includes('--gate')) assert.ok(result.frameMs.samples - result.framesOverBudget >= Math.ceil(result.frameMs.samples * .99) && !result.framesOver50ms, '144 Hz pacing gate not met');
} finally {
  await browser.close();
}
