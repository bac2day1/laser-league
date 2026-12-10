// Standalone, self-contained Sound Studio Server (zero npm dependencies!)
// Run anywhere: node --use-system-ca tools/sfx-studio/server.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  STUDIO_ROOT, IMP_DIR, PLAN_RATES,
  listProjects, loadProject, saveProject, createProject,
  readLedger, updateLedgerSettings, scanLibrary, resolveLibraryFile,
  exportApprovedProject, safeId,
} from './lib/store.mjs';
import {
  hasApiKey, estimateBatchCost, checkSubscription, generateSoundEffect,
  searchSharedLibrary, saveSharedLibrarySound, isAllowedElevenLabsAudioUrl,
} from './lib/elevenlabs.mjs';

const PORT = Number(process.env.SFX_PORT || process.argv.find((a) => a.startsWith('--port='))?.split('=')[1]) || 5188;
const UI_DIR = path.join(STUDIO_ROOT, 'ui');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.webm': 'audio/webm',
  '.flac': 'audio/flac',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function readBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) { req.destroy(); reject(new Error('Payload too large')); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req, 4 * 1024 * 1024);
  if (!buf.length) return {};
  return JSON.parse(buf.toString('utf8'));
}

function serveFile(req, res, fullPath) {
  const ext = path.extname(fullPath).toLowerCase();
  const ctype = MIME[ext] || 'application/octet-stream';
  const stat = fs.statSync(fullPath);
  const range = req.headers.range;
  if (range && /^bytes=\d*-\d*$/.test(range)) {
    const [sStr, eStr] = range.replace('bytes=', '').split('-');
    const start = sStr ? parseInt(sStr, 10) : 0;
    const end = eStr ? Math.min(parseInt(eStr, 10), stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Type': ctype,
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(fullPath, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, {
    'Content-Type': ctype,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(fullPath).pipe(res);
}

let subCache = { at: 0, data: null };
async function getSubCached(force = false) {
  if (!force && subCache.data && Date.now() - subCache.at < 60000) return subCache.data;
  subCache = { at: Date.now(), data: await checkSubscription() };
  return subCache.data;
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url || '/', `http://localhost:${PORT}`);
    const p = decodeURIComponent(u.pathname);

    // ---------------------------------------------------------------- UI & static
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
      return serveFile(req, res, path.join(UI_DIR, 'index.html'));
    }
    if (req.method === 'GET' && p.startsWith('/library/')) {
      const rel = p.slice('/library/'.length);
      const full = resolveLibraryFile(rel);
      if (!full) return sendJson(res, 404, { error: 'Audio file not found' });
      return serveFile(req, res, full);
    }

    // ---------------------------------------------------------------- Projects API
    if (req.method === 'GET' && p === '/api/projects') {
      return sendJson(res, 200, { projects: listProjects() });
    }
    if (req.method === 'POST' && p === '/api/projects') {
      const b = await readJson(req);
      const proj = createProject({ id: b.id, name: b.name, vibe: b.vibe, exportDir: b.exportDir, cloneFrom: b.cloneFrom });
      return sendJson(res, 201, { project: proj });
    }

    const projMatch = p.match(/^\/api\/project\/([^/]+)(?:\/([^/]+))?$/);
    if (projMatch) {
      const projId = projMatch[1];
      const action = projMatch[2] || '';
      const proj = loadProject(projId);
      if (!proj) return sendJson(res, 404, { error: `Project "${projId}" not found` });

      if (req.method === 'GET' && !action) {
        return sendJson(res, 200, { project: proj });
      }
      if (req.method === 'POST' && action === 'slot') {
        const b = await readJson(req);
        const sid = safeId(b.id || b.name);
        if (proj.slots.some((s) => s.id === sid)) return sendJson(res, 409, { error: `Slot "${sid}" already exists` });
        const slot = {
          id: sid,
          name: String(b.name || sid).slice(0, 80),
          category: b.category || proj.categories?.[0]?.id || 'core',
          priority: ['P1', 'P2', 'P3'].includes(b.priority) ? b.priority : 'P2',
          gameKey: safeId(b.gameKey || sid),
          why: String(b.why || 'Custom sound effect added to shopping list.').slice(0, 300),
          combineWith: String(b.combineWith || 'Stands alone or combine in the 3-Layer Mixer.').slice(0, 300),
          recommendedDuration: Math.max(0.5, Math.min(30, Number(b.recommendedDuration) || 0.8)),
          loop: Boolean(b.loop),
          presets: Array.isArray(b.presets) && b.presets.length ? b.presets : [
            { id: 'take-a', label: 'A · Primary Direction', style: 'Clean studio sound design', prompt: String(b.prompt || `${b.name}, crisp clean modern game sound effect, studio mastered, dry, no music`), duration: Number(b.recommendedDuration) || 0.8, influence: 0.55 },
          ],
          candidates: [],
          approved: null,
        };
        proj.slots.push(slot);
        saveProject(proj);
        return sendJson(res, 201, { slot, project: proj });
      }
      if (req.method === 'POST' && action === 'approve') {
        const b = await readJson(req);
        const slot = proj.slots.find((s) => s.id === b.slotId);
        if (!slot) return sendJson(res, 404, { error: 'Slot not found' });
        if (b.clear) {
          slot.approved = null;
        } else if (b.type === 'combo' && Array.isArray(b.layers) && b.layers.length) {
          slot.approved = {
            type: 'combo',
            label: b.label || 'Layered Combo',
            layers: b.layers.slice(0, 3).map((l) => ({
              file: l.file,
              url: l.url || `/library/${String(l.file).split('/').map(encodeURIComponent).join('/')}`,
              label: l.label || path.basename(l.file || ''),
              gain: Number(l.gain ?? 1),
              delayMs: Number(l.delayMs ?? 0),
              pitchSemitones: Number(l.pitchSemitones ?? 0),
            })),
            approvedAt: new Date().toISOString(),
          };
        } else {
          const cand = slot.candidates.find((c) => c.id === b.candidateId || c.file === b.file);
          if (!cand && !b.file) return sendJson(res, 400, { error: 'Candidate or file required' });
          slot.approved = {
            type: 'single',
            candidateId: cand?.id || b.candidateId || null,
            file: cand?.file || b.file,
            url: cand?.url || `/library/${String(b.file).split('/').map(encodeURIComponent).join('/')}`,
            label: cand?.label || b.label || path.basename(b.file || ''),
            gain: Number(b.gain ?? 1),
            approvedAt: new Date().toISOString(),
          };
        }
        saveProject(proj);
        return sendJson(res, 200, { slot, project: proj });
      }
      if (req.method === 'POST' && action === 'favorite') {
        const b = await readJson(req);
        const slot = proj.slots.find((s) => s.id === b.slotId);
        const cand = slot?.candidates.find((c) => c.id === b.candidateId);
        if (!cand) return sendJson(res, 404, { error: 'Candidate not found' });
        cand.favorite = !cand.favorite;
        saveProject(proj);
        return sendJson(res, 200, { candidate: cand, slot });
      }
      if (req.method === 'POST' && action === 'assign') {
        const b = await readJson(req);
        const slot = proj.slots.find((s) => s.id === b.slotId);
        if (!slot) return sendJson(res, 404, { error: 'Slot not found' });
        const full = resolveLibraryFile(b.file);
        if (!full) return sendJson(res, 404, { error: 'Library file not found' });
        if (!slot.candidates.some((c) => c.file === b.file)) {
          slot.candidates.push({
            id: b.id || crypto.createHash('sha1').update(`${slot.id}|${b.file}`).digest('hex').slice(0, 10),
            label: b.label || path.basename(b.file).replace(/\.[^.]+$/, ''),
            file: b.file,
            url: `/library/${String(b.file).split('/').map(encodeURIComponent).join('/')}`,
            source: b.source || (String(b.file).startsWith('generated/') ? 'elevenlabs' : 'import'),
            duration: b.duration ?? null,
            credits: Number(b.credits || 0),
            prompt: b.prompt || '',
            favorite: false,
            addedAt: new Date().toISOString(),
          });
          saveProject(proj);
        }
        return sendJson(res, 200, { slot });
      }
      if (req.method === 'POST' && action === 'remove-candidate') {
        const b = await readJson(req);
        const slot = proj.slots.find((s) => s.id === b.slotId);
        if (!slot) return sendJson(res, 404, { error: 'Slot not found' });
        slot.candidates = slot.candidates.filter((c) => c.id !== b.candidateId);
        if (slot.approved?.candidateId === b.candidateId) slot.approved = null;
        saveProject(proj);
        return sendJson(res, 200, { slot });
      }
      if (req.method === 'POST' && action === 'mix') {
        const b = await readJson(req);
        const slot = proj.slots.find((s) => s.id === b.slotId);
        if (!slot) return sendJson(res, 404, { error: 'Slot not found' });
        slot.mix = Array.isArray(b.layers) ? b.layers.slice(0, 3) : [];
        saveProject(proj);
        return sendJson(res, 200, { slot });
      }
      if (req.method === 'POST' && action === 'export') {
        const result = exportApprovedProject(proj.id);
        return sendJson(res, 200, { ok: true, ...result });
      }
      if (req.method === 'POST' && action === 'autofill-existing') {
        const b = await readJson(req);
        const targetSlots = b.slotId
          ? proj.slots.filter((s) => s.id === b.slotId)
          : proj.slots.filter((s) => (!b.priority || s.priority === b.priority) && (s.candidates?.length || 0) < (Number(b.perSlot) || 3));
        const perSlot = Math.max(1, Math.min(5, Number(b.perSlot) || 3));
        let added = 0;
        for (const slot of targetSlots) {
          const q = slot.searchQuery || `${slot.name.replace(/[()\/·]/g, ' ')} game sound effect`;
          const found = await searchSharedLibrary({ query: q, maxDuration: (slot.recommendedDuration || 1.5) * 2.5, limit: perSlot + 3 });
          for (const it of found.items.slice(0, perSlot)) {
            if (slot.candidates.some((c) => c.generationId === it.generationId || c.id === it.generationId)) continue;
            try {
              const saved = await saveSharedLibrarySound({
                generationId: it.generationId,
                previewUrl: it.previewUrl,
                title: it.title,
                description: it.description,
                durationSeconds: it.durationSeconds,
                purchasedCount: it.purchasedCount,
                category: it.category,
                projectId: proj.id,
                slotId: slot.id,
              });
              slot.candidates.push({
                id: saved.id,
                generationId: saved.generationId,
                label: saved.label,
                file: saved.file,
                url: saved.url,
                source: 'elevenlabs-library',
                duration: saved.durationSeconds,
                purchasedCount: saved.purchasedCount,
                credits: 0,
                prompt: saved.prompt,
                favorite: false,
                addedAt: saved.createdAt,
              });
              added++;
            } catch { /* skip broken preview */ }
          }
        }
        saveProject(proj);
        return sendJson(res, 200, { ok: true, added, slotsProcessed: targetSlots.length, creditsSpent: 0, project: proj });
      }
    }

    // ---------------------------------------------------------------- Existing ElevenLabs Library Search & Preview (0 credits!)
    if (req.method === 'GET' && p === '/api/elevenlabs/library-search') {
      const q = u.searchParams.get('q') || '';
      const maxDur = Number(u.searchParams.get('maxDuration') || 8);
      const limit = Number(u.searchParams.get('limit') || 8);
      const out = await searchSharedLibrary({ query: q, maxDuration: maxDur, limit });
      return sendJson(res, 200, out);
    }
    if (req.method === 'GET' && p === '/api/elevenlabs/library-preview') {
      const rawUrl = u.searchParams.get('url') || '';
      if (!isAllowedElevenLabsAudioUrl(rawUrl)) return sendJson(res, 400, { error: 'Disallowed audio URL' });
      const upstream = await fetch(rawUrl);
      if (!upstream.ok) return sendJson(res, upstream.status, { error: 'Upstream preview failed' });
      const buf = Buffer.from(await upstream.arrayBuffer());
      const ct = upstream.headers.get('content-type') || '';
      const outType = ct.includes('audio/') ? ct : (rawUrl.endsWith('.mp3') ? 'audio/mpeg' : 'audio/ogg');
      res.writeHead(200, { 'Content-Type': outType, 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=3600' });
      res.end(buf);
      return;
    }
    if (req.method === 'POST' && p === '/api/elevenlabs/library-save') {
      const b = await readJson(req);
      const saved = await saveSharedLibrarySound({
        generationId: b.generationId,
        previewUrl: b.previewUrl,
        title: b.title,
        description: b.description,
        durationSeconds: b.durationSeconds,
        purchasedCount: b.purchasedCount,
        category: b.category,
        projectId: b.projectId || null,
        slotId: b.slotId || null,
      });
      let slot = null;
      if (b.projectId && b.slotId) {
        const proj = loadProject(b.projectId);
        slot = proj?.slots.find((s) => s.id === b.slotId);
        if (slot && !slot.candidates.some((c) => c.file === saved.file || c.generationId === saved.generationId)) {
          slot.candidates.unshift({
            id: saved.id,
            generationId: saved.generationId,
            label: saved.label,
            file: saved.file,
            url: saved.url,
            source: 'elevenlabs-library',
            duration: saved.durationSeconds,
            purchasedCount: saved.purchasedCount,
            credits: 0,
            prompt: saved.prompt,
            favorite: false,
            addedAt: saved.createdAt,
          });
          saveProject(proj);
        }
      }
      return sendJson(res, 201, { item: saved, slot, creditsSpent: 0 });
    }

    // ---------------------------------------------------------------- Library API (0 credits)
    if (req.method === 'GET' && p === '/api/library') {
      const q = u.searchParams.get('q') || '';
      const src = u.searchParams.get('source') || 'all';
      return sendJson(res, 200, { items: scanLibrary({ query: q, source: src }), importDir: IMP_DIR });
    }
    if (req.method === 'POST' && p === '/api/library/upload') {
      const b = await readJson(req);
      const rawName = String(b.filename || 'imported.wav');
      const ext = (rawName.match(/\.(mp3|wav|ogg|m4a|webm|flac)$/i)?.[0] || '.wav').toLowerCase();
      const base = safeId(rawName.replace(/\.[^.]+$/, ''));
      const dataUrl = String(b.dataBase64 || '');
      const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      if (!b64) return sendJson(res, 400, { error: 'Missing file data' });
      const buf = Buffer.from(b64, 'base64');
      if (buf.length > 18 * 1024 * 1024) return sendJson(res, 413, { error: 'Audio file exceeds 18MB limit' });
      const unique = `${base}_${crypto.createHash('sha1').update(buf).digest('hex').slice(0, 6)}${ext}`;
      const full = path.join(IMP_DIR, unique);
      fs.writeFileSync(full, buf);
      const rel = `imports/${unique}`;
      const meta = {
        id: crypto.createHash('sha1').update(rel).digest('hex').slice(0, 12),
        label: b.label || rawName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '),
        file: rel,
        url: `/library/${rel.split('/').map(encodeURIComponent).join('/')}`,
        source: 'import',
        credits: 0,
        tags: Array.isArray(b.tags) ? b.tags : ['import'],
        createdAt: new Date().toISOString(),
      };
      fs.writeFileSync(`${full}.json`, JSON.stringify(meta, null, 2));
      return sendJson(res, 201, { item: meta });
    }

    // ---------------------------------------------------------------- Credits & ElevenLabs (Strictly Guarded!)
    if (req.method === 'GET' && p === '/api/credits') {
      const force = u.searchParams.get('refresh') === '1';
      const ledger = readLedger();
      const sub = await getSubCached(force);
      const rate = (PLAN_RATES[ledger.plan] || PLAN_RATES.starter).usdPerCredit;
      return sendJson(res, 200, {
        hasApiKey: hasApiKey(),
        subscription: sub,
        plans: PLAN_RATES,
        ledger: {
          ...ledger,
          sessionUsd: +(ledger.sessionCredits * rate).toFixed(4),
          lifetimeUsd: +(ledger.lifetimeCredits * rate).toFixed(4),
        },
      });
    }
    if (req.method === 'POST' && p === '/api/credits/settings') {
      const b = await readJson(req);
      const ledger = updateLedgerSettings({
        plan: b.plan,
        budgetCapCredits: b.budgetCapCredits,
        resetSession: Boolean(b.resetSession),
      });
      return sendJson(res, 200, { ledger });
    }
    if (req.method === 'POST' && p === '/api/elevenlabs/estimate') {
      const b = await readJson(req);
      const items = Array.isArray(b.items) ? b.items : [{ label: b.label || 'SFX clip', durationSeconds: b.durationSeconds }];
      return sendJson(res, 200, estimateBatchCost(items, b.plan));
    }
    if (req.method === 'POST' && p === '/api/elevenlabs/generate') {
      const b = await readJson(req);
      const items = Array.isArray(b.items) && b.items.length ? b.items : [b];
      if (!b.confirmed) {
        return sendJson(res, 400, {
          error: 'Explicit confirmation required before spending ElevenLabs credits.',
          code: 'CONFIRMATION_REQUIRED',
          estimate: estimateBatchCost(items),
        });
      }
      const proj = b.projectId ? loadProject(b.projectId) : null;
      const slot = proj && b.slotId ? proj.slots.find((s) => s.id === b.slotId) : null;
      const created = [];
      let latestLedger = readLedger();
      for (const it of items) {
        const resGen = await generateSoundEffect({
          text: it.text || it.prompt,
          durationSeconds: it.durationSeconds ?? it.duration,
          promptInfluence: it.promptInfluence ?? it.influence ?? 0.55,
          loop: Boolean(it.loop ?? slot?.loop),
          modelId: it.modelId || b.modelId,
          projectId: b.projectId || null,
          slotId: b.slotId || null,
          presetId: it.presetId || it.id || null,
          label: it.label || null,
          confirmed: true,
          allowOverCap: Boolean(b.allowOverCap),
        });
        latestLedger = resGen.ledger;
        created.push(resGen.item);
        if (slot) {
          slot.candidates.unshift({
            id: resGen.item.id,
            label: resGen.item.label,
            file: resGen.item.file,
            url: resGen.item.url,
            source: 'elevenlabs',
            duration: resGen.item.durationSeconds,
            credits: resGen.item.billedCredits,
            prompt: resGen.item.prompt,
            favorite: false,
            addedAt: resGen.item.createdAt,
          });
        }
      }
      if (proj && slot) saveProject(proj);
      return sendJson(res, 201, { items: created, slot, ledger: latestLedger });
    }

    return sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    const code = err?.code === 'CONFIRMATION_REQUIRED' || err?.code === 'BUDGET_CAP_EXCEEDED' ? 400 : (err?.httpStatus || 500);
    return sendJson(res, code, { error: String(err?.message || err), code: err?.code || 'ERROR', estimate: err?.estimate });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Sound Studio running at http://localhost:${PORT}/`);
  console.log(`Projects: ${listProjects().map((p) => p.id).join(', ')}`);
  console.log(`ElevenLabs API key: ${hasApiKey() ? 'SET (credit guard active)' : 'NOT SET (offline/import mode)'}`);
});
