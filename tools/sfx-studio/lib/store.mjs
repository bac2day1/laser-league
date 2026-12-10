import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const STUDIO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PROJECTS_DIR = path.join(STUDIO_ROOT, 'projects');
export const DATA_DIR = path.join(STUDIO_ROOT, 'data');
export const LIB_DIR = path.join(STUDIO_ROOT, 'library');
export const GEN_DIR = path.join(LIB_DIR, 'generated');
export const IMP_DIR = path.join(LIB_DIR, 'imports');
export const EL_LIB_DIR = path.join(LIB_DIR, 'elevenlabs-lib');
export const LEDGER_FILE = path.join(DATA_DIR, 'ledger.json');

for (const d of [PROJECTS_DIR, DATA_DIR, LIB_DIR, GEN_DIR, IMP_DIR, EL_LIB_DIR]) {
  fs.mkdirSync(d, { recursive: true });
}

export const PLAN_RATES = {
  free: { label: 'Free (10k cr/mo · non-commercial)', usdPerCredit: 0, monthlyCredits: 10000 },
  starter: { label: 'Starter ($5/mo · 30k cr)', usdPerCredit: 5 / 30000, monthlyCredits: 30000 },
  creator: { label: 'Creator ($22/mo · 100k cr)', usdPerCredit: 22 / 100000, monthlyCredits: 100000 },
  pro: { label: 'Pro ($99/mo · 500k cr)', usdPerCredit: 99 / 500000, monthlyCredits: 500000 },
};

const AUDIO_EXT = /\.(mp3|wav|ogg|m4a|webm|flac)$/i;
export const safeId = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'item';

export function readLedger() {
  const def = {
    plan: 'starter',
    budgetCapCredits: 500,
    sessionCredits: 0,
    lifetimeCredits: 0,
    events: [],
  };
  try {
    if (!fs.existsSync(LEDGER_FILE)) return def;
    const raw = JSON.parse(fs.readFileSync(LEDGER_FILE, 'utf8'));
    return { ...def, ...raw, events: Array.isArray(raw.events) ? raw.events : [] };
  } catch {
    return def;
  }
}

export function writeLedger(ledger) {
  const tmp = `${LEDGER_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(ledger, null, 2));
  fs.renameSync(tmp, LEDGER_FILE);
}

export function updateLedgerSettings({ plan, budgetCapCredits, resetSession }) {
  const ledger = readLedger();
  if (plan && PLAN_RATES[plan]) ledger.plan = plan;
  if (Number.isFinite(Number(budgetCapCredits)) && Number(budgetCapCredits) >= 0) {
    ledger.budgetCapCredits = Math.round(Number(budgetCapCredits));
  }
  if (resetSession) ledger.sessionCredits = 0;
  writeLedger(ledger);
  return ledger;
}

export function recordSpend({ credits, estimatedCredits, projectId, slotId, presetId, prompt, durationSeconds, fileRelPath, modelId }) {
  const ledger = readLedger();
  const billed = Number.isFinite(Number(credits)) && Number(credits) > 0 ? Number(credits) : Number(estimatedCredits) || 0;
  const rate = (PLAN_RATES[ledger.plan] || PLAN_RATES.starter).usdPerCredit;
  const entry = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    projectId: projectId || null,
    slotId: slotId || null,
    presetId: presetId || null,
    prompt: String(prompt || '').slice(0, 2000),
    durationSeconds: durationSeconds ?? null,
    estimatedCredits: Number(estimatedCredits) || billed,
    billedCredits: billed,
    estimatedUsd: +(billed * rate).toFixed(5),
    modelId: modelId || 'eleven_text_to_sound_v3',
    file: fileRelPath || null,
  };
  ledger.sessionCredits += billed;
  ledger.lifetimeCredits += billed;
  ledger.events.unshift(entry);
  if (ledger.events.length > 500) ledger.events.length = 500;
  writeLedger(ledger);
  return { ledger, entry };
}

export function listProjects() {
  const out = [];
  for (const f of fs.readdirSync(PROJECTS_DIR).filter((n) => n.endsWith('.json')).sort()) {
    try {
      const p = JSON.parse(fs.readFileSync(path.join(PROJECTS_DIR, f), 'utf8'));
      const total = Array.isArray(p.slots) ? p.slots.length : 0;
      const approved = (p.slots || []).filter((s) => s.approved).length;
      out.push({
        id: p.id || f.replace(/\.json$/i, ''),
        name: p.name || f.replace(/\.json$/i, ''),
        vibe: p.vibe || '',
        exportDir: p.exportDir || '',
        totalSlots: total,
        approvedSlots: approved,
      });
    } catch { /* skip malformed */ }
  }
  return out;
}

export function projectPath(projectId) {
  const id = safeId(projectId);
  return path.join(PROJECTS_DIR, `${id}.json`);
}

export function loadProject(projectId) {
  const fp = projectPath(projectId);
  if (fs.existsSync(fp)) return JSON.parse(fs.readFileSync(fp, 'utf8'));
  const want = safeId(projectId);
  for (const f of fs.readdirSync(PROJECTS_DIR).filter((n) => n.endsWith('.json'))) {
    try {
      const p = JSON.parse(fs.readFileSync(path.join(PROJECTS_DIR, f), 'utf8'));
      if (safeId(p.id) === want) return p;
    } catch { /* skip */ }
  }
  return null;
}

export function saveProject(project) {
  const fp = projectPath(project.id);
  const tmp = `${fp}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(project, null, 2));
  fs.renameSync(tmp, fp);
  return project;
}

export function createProject({ id, name, vibe, exportDir, cloneFrom }) {
  const cleanId = safeId(id || name);
  const fp = projectPath(cleanId);
  if (fs.existsSync(fp)) throw new Error(`Project "${cleanId}" already exists.`);
  let base = null;
  if (cloneFrom) base = loadProject(cloneFrom);
  const proj = base ? {
    ...base,
    id: cleanId,
    name: name || cleanId,
    vibe: vibe || base.vibe || 'Custom Game Audio',
    exportDir: exportDir || `../../assets/audio/sfx-${cleanId}`,
    slots: (base.slots || []).map((s) => ({ ...s, approved: null, candidates: [], mix: s.mix || null })),
  } : {
    id: cleanId,
    name: name || cleanId,
    vibe: vibe || 'Crisp Tactile Game Audio',
    description: 'Custom SFX shopping list created in Sound Studio.',
    exportDir: exportDir || `../../assets/audio/sfx-${cleanId}`,
    categories: [
      { id: 'core', label: 'Core Action' },
      { id: 'combat', label: 'Combat & Hits' },
      { id: 'world', label: 'World & Events' },
      { id: 'ui', label: 'UI & Feedback' },
    ],
    slots: [
      {
        id: 'primary_action',
        name: 'Primary Action',
        category: 'core',
        priority: 'P1',
        gameKey: 'action',
        why: 'The sound players trigger most often — defines the feel of the entire game.',
        combineWith: 'Keep crisp and punchy under 0.8s so rapid triggers never muddy the mix.',
        recommendedDuration: 0.7,
        loop: false,
        presets: [
          { id: 'take-a', label: 'Crisp & Punchy', style: 'Clean tactile impact with tight low end', prompt: 'Crisp punchy modern game action sound effect, clean transient, studio mastered, dry, no music', duration: 0.7, influence: 0.5 },
          { id: 'take-b', label: 'Heavy & Physical', style: 'Weighted mechanical snap with subtle bass thump', prompt: 'Weighted physical mechanical release with tight sub bass punch, clean game foley, dry, no music', duration: 0.8, influence: 0.5 },
          { id: 'take-c', label: 'Sleek Sci-Fi', style: 'Bright futuristic energy snap', prompt: 'Sleek futuristic energy pulse snap, crisp clean sci-fi sport sound design, dry, no music', duration: 0.7, influence: 0.5 },
        ],
        candidates: [],
        approved: null,
      },
    ],
  };
  return saveProject(proj);
}

function probeWavDuration(buf) {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF') return null;
  const byteRate = buf.readUInt32LE(28);
  let off = 12;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const sz = buf.readUInt32LE(off + 4);
    if (id === 'data' && byteRate > 0) return +(sz / byteRate).toFixed(2);
    off += 8 + sz + (sz % 2);
  }
  return null;
}

function walkAudio(dir, baseRel, sourceType, acc) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dir, ent.name);
    const rel = `${baseRel}/${ent.name}`;
    if (ent.isDirectory()) {
      walkAudio(full, rel, sourceType, acc);
    } else if (AUDIO_EXT.test(ent.name)) {
      const stat = fs.statSync(full);
      const sidecarPath = `${full}.json`;
      let meta = {};
      if (fs.existsSync(sidecarPath)) {
        try { meta = JSON.parse(fs.readFileSync(sidecarPath, 'utf8')); } catch { /* ignore */ }
      }
      let duration = meta.durationSeconds || null;
      if (!duration && /\.wav$/i.test(ent.name)) {
        try { duration = probeWavDuration(fs.readFileSync(full)); } catch { /* ignore */ }
      }
      const id = meta.id || crypto.createHash('sha1').update(rel).digest('hex').slice(0, 12);
      const cleanName = meta.label || ent.name.replace(AUDIO_EXT, '').replace(/[_-]+/g, ' ');
      const tags = Array.isArray(meta.tags) ? meta.tags : rel.toLowerCase().split(/[\/_.\-\s]+/).filter((w) => w.length > 2 && !['mp3', 'wav', 'ogg', 'generated', 'imports'].includes(w));
      acc.push({
        id,
        name: cleanName,
        file: rel,
        url: `/library/${rel.split('/').map(encodeURIComponent).join('/')}`,
        source: meta.source || sourceType,
        sizeBytes: stat.size,
        duration,
        credits: meta.billedCredits ?? meta.credits ?? 0,
        prompt: meta.prompt || '',
        slotHint: meta.slotId || null,
        projectHint: meta.projectId || null,
        tags: [...new Set(tags)],
        createdAt: meta.createdAt || stat.mtime.toISOString(),
      });
    }
  }
}

export function scanLibrary({ query = '', source = 'all' } = {}) {
  const items = [];
  if (source === 'all' || source === 'elevenlabs-library') walkAudio(EL_LIB_DIR, 'elevenlabs-lib', 'elevenlabs-library', items);
  if (source === 'all' || source === 'generated') walkAudio(GEN_DIR, 'generated', 'elevenlabs', items);
  if (source === 'all' || source === 'imports') walkAudio(IMP_DIR, 'imports', 'import', items);
  items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const q = String(query || '').trim().toLowerCase();
  if (!q) return items;
  const terms = q.split(/\s+/).filter(Boolean);
  return items.filter((it) => {
    const hay = `${it.name} ${it.file} ${it.prompt} ${it.tags.join(' ')} ${it.slotHint || ''}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

export function resolveLibraryFile(relPath) {
  const norm = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const full = path.resolve(LIB_DIR, norm);
  if (!full.startsWith(LIB_DIR + path.sep)) return null;
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  return full;
}

export function exportApprovedProject(projectId) {
  const proj = loadProject(projectId);
  if (!proj) throw new Error(`Project "${projectId}" not found.`);
  const outDir = path.resolve(STUDIO_ROOT, proj.exportDir || `../../assets/audio/sfx-${proj.id}`);
  fs.mkdirSync(outDir, { recursive: true });
  const manifest = {
    project: proj.id,
    name: proj.name,
    vibe: proj.vibe,
    exportedAt: new Date().toISOString(),
    sounds: {},
  };
  let exportedCount = 0;
  for (const slot of proj.slots || []) {
    if (!slot.approved) continue;
    const key = slot.gameKey || slot.id;
    if (slot.approved.type === 'combo' && Array.isArray(slot.approved.layers)) {
      const layers = [];
      for (let i = 0; i < slot.approved.layers.length; i++) {
        const lay = slot.approved.layers[i];
        const srcFull = resolveLibraryFile(lay.file);
        if (!srcFull) continue;
        const ext = path.extname(srcFull) || '.mp3';
        const outName = `${safeId(key)}_layer${i + 1}${ext}`;
        fs.copyFileSync(srcFull, path.join(outDir, outName));
        layers.push({
          file: outName,
          gain: Number(lay.gain ?? 1),
          delayMs: Number(lay.delayMs ?? 0),
          pitchSemitones: Number(lay.pitchSemitones ?? 0),
        });
      }
      if (layers.length) {
        manifest.sounds[key] = { slotId: slot.id, name: slot.name, type: 'combo', loop: !!slot.loop, layers };
        exportedCount++;
      }
    } else if (slot.approved.file) {
      const srcFull = resolveLibraryFile(slot.approved.file);
      if (!srcFull) continue;
      const ext = path.extname(srcFull) || '.mp3';
      const outName = `${safeId(key)}${ext}`;
      fs.copyFileSync(srcFull, path.join(outDir, outName));
      manifest.sounds[key] = {
        slotId: slot.id,
        name: slot.name,
        type: 'single',
        file: outName,
        gain: Number(slot.approved.gain ?? 1),
        loop: !!slot.loop,
      };
      exportedCount++;
    }
  }
  const manifestPath = path.join(outDir, 'sfx-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return { outDir, manifestPath, exportedCount, totalSlots: (proj.slots || []).length };
}
