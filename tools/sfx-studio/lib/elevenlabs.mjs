import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { GEN_DIR, EL_LIB_DIR, PLAN_RATES, readLedger, recordSpend, safeId } from './store.mjs';

export const CREDITS_PER_SECOND = 40;
export const AUTO_DURATION_CREDITS = 200;
export const DEFAULT_MODEL = 'eleven_text_to_sound_v3';

export function hasApiKey() {
  return Boolean(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_API_KEY.trim().length > 10);
}

export function estimateCredits(durationSeconds) {
  if (durationSeconds == null || durationSeconds === '' || Number.isNaN(Number(durationSeconds))) {
    return { credits: AUTO_DURATION_CREDITS, mode: 'auto', durationSeconds: null };
  }
  const clamped = Math.max(0.5, Math.min(30, Number(durationSeconds)));
  return {
    credits: Math.round(clamped * CREDITS_PER_SECOND),
    mode: 'fixed',
    durationSeconds: +clamped.toFixed(2),
  };
}

export function estimateBatchCost(items = [], plan = null) {
  const ledger = readLedger();
  const activePlan = plan && PLAN_RATES[plan] ? plan : ledger.plan;
  const rate = (PLAN_RATES[activePlan] || PLAN_RATES.starter).usdPerCredit;
  const breakdown = items.map((it) => {
    const est = estimateCredits(it.durationSeconds ?? it.duration);
    return {
      label: it.label || it.slotId || 'SFX clip',
      durationSeconds: est.durationSeconds,
      mode: est.mode,
      credits: est.credits,
      estimatedUsd: +(est.credits * rate).toFixed(5),
    };
  });
  const totalCredits = breakdown.reduce((s, x) => s + x.credits, 0);
  const projectedSessionCredits = ledger.sessionCredits + totalCredits;
  return {
    plan: activePlan,
    planLabel: (PLAN_RATES[activePlan] || PLAN_RATES.starter).label,
    totalCredits,
    estimatedUsd: +(totalCredits * rate).toFixed(4),
    sessionCreditsBefore: ledger.sessionCredits,
    projectedSessionCredits,
    budgetCapCredits: ledger.budgetCapCredits,
    wouldExceedCap: ledger.budgetCapCredits > 0 && projectedSessionCredits > ledger.budgetCapCredits,
    breakdown,
  };
}

// 100% read-only & 0 credits. Gracefully handles scoped API keys missing user_read.
export async function checkSubscription() {
  if (!hasApiKey()) {
    return { ok: false, status: 'no_key', message: 'ELEVENLABS_API_KEY environment variable is not set.' };
  }
  try {
    const r = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
      headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY.trim() },
    });
    const txt = await r.text();
    if (r.status === 401 && txt.includes('user_read')) {
      return {
        ok: true,
        status: 'key_ready_no_balance_scope',
        message: 'API key active! Live balance read needs the optional "user_read" key permission — tracking exact billed credits locally.',
      };
    }
    if (!r.ok) {
      return { ok: false, status: 'http_error', httpStatus: r.status, message: txt.slice(0, 200) };
    }
    const d = JSON.parse(txt);
    const used = Number(d.character_count ?? 0);
    const limit = Number(d.character_limit ?? 0);
    return {
      ok: true,
      status: 'connected',
      tier: d.tier || 'unknown',
      used,
      limit,
      remaining: Math.max(0, limit - used),
      nextResetUnix: d.next_character_count_reset_unix || null,
      message: `Connected (${d.tier || 'plan'}) · ${Math.max(0, limit - used).toLocaleString()} credits remaining.`,
    };
  } catch (err) {
    return { ok: false, status: 'network_error', message: String(err?.message || err) };
  }
}

export async function generateSoundEffect({
  text,
  durationSeconds = 1.0,
  promptInfluence = 0.5,
  loop = false,
  modelId = DEFAULT_MODEL,
  projectId = null,
  slotId = null,
  presetId = null,
  label = null,
  confirmed = false,
  allowOverCap = false,
}) {
  if (!confirmed) {
    const est = estimateCredits(durationSeconds);
    const err = new Error(`Credit spend not confirmed. This generation would cost ~${est.credits} credits. Pass confirmed=true only after user approval.`);
    err.code = 'CONFIRMATION_REQUIRED';
    err.estimate = est;
    throw err;
  }
  if (!hasApiKey()) {
    const err = new Error('ELEVENLABS_API_KEY is not set in the environment.');
    err.code = 'NO_API_KEY';
    throw err;
  }
  const prompt = String(text || '').trim();
  if (!prompt) throw new Error('Prompt text is required.');

  const est = estimateCredits(durationSeconds);
  const ledger = readLedger();
  if (!allowOverCap && ledger.budgetCapCredits > 0 && ledger.sessionCredits + est.credits > ledger.budgetCapCredits) {
    const err = new Error(`Blocked by session budget cap (${ledger.sessionCredits} + ${est.credits} > ${ledger.budgetCapCredits} credits). Raise the cap or explicitly allow over-cap.`);
    err.code = 'BUDGET_CAP_EXCEEDED';
    err.estimate = est;
    throw err;
  }

  const body = {
    text: prompt,
    prompt_influence: Math.max(0, Math.min(1, Number(promptInfluence ?? 0.5))),
    loop: Boolean(loop),
    model_id: modelId || DEFAULT_MODEL,
  };
  if (est.durationSeconds != null) body.duration_seconds = est.durationSeconds;

  const url = 'https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128';
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'xi-api-key': process.env.ELEVENLABS_API_KEY.trim(),
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const msg = await res.text().catch(() => '');
    const err = new Error(`ElevenLabs API error (${res.status}): ${msg.slice(0, 300)}`);
    err.httpStatus = res.status;
    throw err;
  }

  const billedHeader = res.headers.get('character-cost');
  const billedCredits = billedHeader && Number.isFinite(Number(billedHeader)) ? Number(billedHeader) : est.credits;
  const audioBuf = Buffer.from(await res.arrayBuffer());

  const hash = crypto.createHash('sha1').update(`${prompt}|${Date.now()}|${Math.random()}`).digest('hex').slice(0, 8);
  const baseName = `${safeId(projectId || 'sfx')}_${safeId(slotId || 'clip')}_${safeId(presetId || 'take')}_${hash}.mp3`;
  const outFull = path.join(GEN_DIR, baseName);
  const relPath = `generated/${baseName}`;
  fs.writeFileSync(outFull, audioBuf);

  const createdAt = new Date().toISOString();
  const meta = {
    id: hash,
    label: label || `${slotId || 'Custom SFX'} (${presetId || hash})`,
    file: relPath,
    url: `/library/${relPath.split('/').map(encodeURIComponent).join('/')}`,
    source: 'elevenlabs',
    prompt,
    durationSeconds: est.durationSeconds,
    promptInfluence: body.prompt_influence,
    loop: body.loop,
    modelId: body.model_id,
    estimatedCredits: est.credits,
    billedCredits,
    projectId,
    slotId,
    presetId,
    tags: [projectId, slotId, presetId, 'elevenlabs', loop ? 'loop' : 'oneshot'].filter(Boolean),
    createdAt,
  };
  fs.writeFileSync(`${outFull}.json`, JSON.stringify(meta, null, 2));

  const { ledger: updatedLedger, entry } = recordSpend({
    credits: billedCredits,
    estimatedCredits: est.credits,
    projectId,
    slotId,
    presetId,
    prompt,
    durationSeconds: est.durationSeconds,
    fileRelPath: relPath,
    modelId: body.model_id,
  });

  return { item: meta, ledger: updatedLedger, spendEntry: entry };
}

// ---------------------------------------------------------------- Existing ElevenLabs SFX Library Search (0 credits!)
// Uses ElevenLabs' public shared-sound-generations catalog without passing an API key -> guaranteed 0 credits.
const ALLOWED_AUDIO_HOSTS = new Set(['storage.googleapis.com', 'api.elevenlabs.io']);

export function isAllowedElevenLabsAudioUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' || !ALLOWED_AUDIO_HOSTS.has(u.hostname)) return false;
    if (u.hostname === 'storage.googleapis.com') return u.pathname.startsWith('/eleven-public-prod/');
    if (u.hostname === 'api.elevenlabs.io') return /^\/v1\/shared-sound-generations\/[A-Za-z0-9_-]+\/audio$/.test(u.pathname);
    return false;
  } catch {
    return false;
  }
}

export async function searchSharedLibrary({ query, maxDuration = 8, limit = 12 } = {}) {
  const q = String(query || '').trim();
  if (!q) return { query: '', items: [], creditsSpent: 0 };
  const pageSize = Math.min(48, Math.max(24, Number(limit || 12) * 3));
  const url = `https://api.elevenlabs.io/v1/shared-sound-generations?search=${encodeURIComponent(q)}&page_size=${pageSize}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`ElevenLabs library search failed (HTTP ${res.status})`);
  const data = await res.json();
  const raw = Array.isArray(data.shared_sound_generations) ? data.shared_sound_generations : [];
  const terms = q.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const maxDur = Number(maxDuration) || 0;

  const scored = raw.map((it) => {
    const text = String(it.text || '').replace(/\s+/g, ' ').trim();
    const displayName = it.display_name || (text.length > 64 ? `${text.slice(0, 61).trim()}...` : text) || it.generation_id;
    const rawDur = Number(it.audio_duration_seconds);
    const dur = Number.isFinite(rawDur) && rawDur > 0.05 ? rawDur : null;
    const purchased = Number(it.purchased_count || 0);
    const likes = Number(it.like_count || 0);
    const featured = Boolean(it.featured);
    const hay = `${displayName} ${text} ${it.category || ''}`.toLowerCase();

    // Pre-rank on server before browser WebAudio QA measures real duration, silence, levels & envelope
    let score = Math.log10(purchased + 1) * 24 + Math.log10(likes + 1) * 12 + (featured ? 16 : 0);
    for (const t of terms) if (hay.includes(t)) score += 10;
    if (/\b(pack|compilation|collection|sequence|35 seconds|30 seconds|multiple|timeline)\b/i.test(text)) score -= 45;
    if (/\b(voice|narrator|speaking|dialogue|music|song|orchestra|commentary)\b/i.test(text) && !/\b(crowd|cheer|horn|fanfare|no commentary|no music)\b/i.test(text)) score -= 22;
    if (dur != null && maxDur > 0) {
      if (dur <= maxDur) score += 16;
      else if (dur > maxDur * 2.2) score -= 40;
      else score -= 12;
    }

    const previewUrl = it.preview_url && isAllowedElevenLabsAudioUrl(it.preview_url)
      ? it.preview_url
      : `https://api.elevenlabs.io/v1/shared-sound-generations/${encodeURIComponent(it.generation_id)}/audio`;

    return {
      generationId: it.generation_id,
      title: displayName,
      description: text.slice(0, 260),
      fullPrompt: text,
      modelId: it.model_id || DEFAULT_MODEL,
      loop: it.labels?.loop === true || it.labels?.loop === 'true',
      durationSeconds: dur,
      purchasedCount: purchased,
      likeCount: likes,
      featured,
      category: it.category || '',
      previewUrl,
      proxyUrl: `/api/elevenlabs/library-preview?url=${encodeURIComponent(previewUrl)}`,
      qualityScore: Math.round(score),
      credits: 0,
    };
  });

  scored.sort((a, b) => b.qualityScore - a.qualityScore);
  return { query: q, items: scored.slice(0, Math.max(1, Math.min(20, Number(limit) || 12))), creditsSpent: 0 };
}

export async function saveSharedLibrarySound({
  generationId,
  previewUrl,
  title,
  description = '',
  durationSeconds = null,
  purchasedCount = 0,
  category = '',
  projectId = null,
  slotId = null,
}) {
  const audioUrl = previewUrl && isAllowedElevenLabsAudioUrl(previewUrl)
    ? previewUrl
    : `https://api.elevenlabs.io/v1/shared-sound-generations/${encodeURIComponent(generationId)}/audio`;
  if (!isAllowedElevenLabsAudioUrl(audioUrl)) throw new Error('Invalid ElevenLabs library audio URL.');

  const res = await fetch(audioUrl);
  if (!res.ok) throw new Error(`Failed to download library audio (HTTP ${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  const ext = ctype.includes('opus') || ctype.includes('ogg') ? '.ogg' : '.mp3';

  const cleanGen = safeId(generationId || crypto.createHash('sha1').update(buf).digest('hex').slice(0, 10));
  const baseName = `${safeId(slotId || 'el')}_${cleanGen}${ext}`;
  const outFull = path.join(EL_LIB_DIR, baseName);
  const relPath = `elevenlabs-lib/${baseName}`;
  fs.writeFileSync(outFull, buf);

  const createdAt = new Date().toISOString();
  const meta = {
    id: cleanGen,
    generationId,
    label: title || `ElevenLabs Library (${cleanGen})`,
    file: relPath,
    url: `/library/${relPath.split('/').map(encodeURIComponent).join('/')}`,
    source: 'elevenlabs-library',
    prompt: description,
    durationSeconds: durationSeconds ?? null,
    purchasedCount: Number(purchasedCount || 0),
    category,
    credits: 0,
    projectId,
    slotId,
    tags: [projectId, slotId, category, 'elevenlabs-library', 'free-existing'].filter(Boolean),
    createdAt,
  };
  fs.writeFileSync(`${outFull}.json`, JSON.stringify(meta, null, 2));
  return meta;
}
