// Laser League — Disc Arena: Account control center.
// Guest cookie profiles, one-tap Guest -> Passkey "heal-up", passkey / password sign-in, mandatory passkey onboarding for
// invited members, and the Administrator console (live telemetry, invites, roster, arena controls, audit log).
// Everything lives inside the Settings card (GAME / ACCOUNT / ADMIN tabs) plus a Home account pill, in-app dialogs and toasts.
// Server contract: server/auth.mjs. WebAuthn flow mirrors yosemite/public/auth-ui.js (native navigator.credentials + base64url).
import { XP_PER_TIER, MAX_TIER } from './records.js';

const SYNC_DELAY = 700;
const POLL_MS = 15000;
const TABS = ['game', 'account', 'admin'];

const svg = (d) => `<svg class="ai" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  game: svg('<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4M15.5 12h.01M18 14h.01"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  userPlus: svg('<circle cx="10" cy="8" r="4"/><path d="M2.5 21a7.5 7.5 0 0 1 15 0M19 8v6M16 11h6"/>'),
  users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>'),
  shield: svg('<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>'),
  crown: svg('<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>'),
  key: svg('<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3M17 6l3 3M14.5 8.5l2.5 2.5"/>'),
  finger: svg('<path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .131-5.354 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/>'),
  laptop: svg('<rect x="4" y="4" width="16" height="11" rx="2"/><path d="M2 19h20"/>'),
  phone: svg('<rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 18h2"/>'),
  lock: svg('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  logout: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>'),
  signin: svg('<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  trash: svg('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>'),
  copy: svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>'),
  dice: svg('<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"/>'),
  refresh: svg('<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>'),
  check: svg('<path d="m5 12 5 5 9-10"/>'),
  x: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  alert: svg('<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>'),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  pencil: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'),
  live: svg('<circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>'),
  trophy: svg('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3a3 3 0 0 1-3 4M7 5H4a3 3 0 0 0 3 4"/>'),
  door: svg('<path d="M3 21h18M6 21V4h9l3 3v14"/><path d="M12 12h.01"/>'),
  list: svg('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>'),
  power: svg('<path d="M12 3v9"/><path d="M6.4 6.4a8 8 0 1 0 11.2 0"/>'),
  cloud: svg('<path d="M3 3l18 18"/><path d="M7 18h10a4 4 0 0 0 1.6-7.67A6 6 0 0 0 8.3 8"/><path d="M5.2 10.3A4 4 0 0 0 7 18"/>'),
  spark: svg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>'),
};

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC_MAP[c]);
const fmt = (n) => (Number(n) || 0).toLocaleString();
const passTier = (xp) => Math.min(MAX_TIER, 1 + Math.floor((Number(xp) || 0) / XP_PER_TIER));
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

function monogram(name) {
  const w = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  return (w.length > 1 ? w[0][0] + w[1][0] : w[0][0]).toUpperCase();
}

function ago(iso) {
  const t = iso ? new Date(iso).getTime() : 0;
  if (!t) return 'never';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60); if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24); if (d < 7) return `${d}d ago`;
  return dateShort(iso);
}
const dateShort = (iso) => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'; };
const stamp = (iso) => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(d.getTime()) ? d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—'; };

function detectDevice() {
  const ua = navigator.userAgent || '';
  const plat = navigator.userAgentData?.platform || navigator.platform || '';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua) || (/Mac/i.test(plat) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Android Phone' : 'Android Tablet';
  if (/CrOS/i.test(ua)) return 'Chromebook';
  if (/Win/i.test(plat) || /Windows/i.test(ua)) return 'Windows PC';
  if (/Mac/i.test(plat) || /Macintosh/i.test(ua)) return 'Mac';
  if (/Linux/i.test(plat)) return 'Linux PC';
  return 'This Device';
}
const deviceIcon = (label) => (/phone|iphone|android|pixel|galaxy|mobile|ipad|tablet/i.test(label) ? I.phone : /key|yubi|titan|fido|usb|nfc|token/i.test(label) ? I.key : I.laptop);

const PW_A = ['neon', 'solar', 'plasma', 'laser', 'photon', 'quantum', 'hyper', 'turbo', 'cosmic', 'nova', 'prism', 'ultra', 'vector', 'pulse', 'cyber', 'flash'];
const PW_B = ['comet', 'vortex', 'striker', 'disc', 'orbit', 'flare', 'rally', 'blitz', 'spark', 'bolt', 'meteor', 'shield', 'surge', 'dash', 'circuit', 'rocket'];
function genTempPassword() {
  const r = new Uint32Array(3);
  crypto.getRandomValues(r);
  return `${PW_A[r[0] % PW_A.length]}-${PW_B[r[1] % PW_B.length]}-${1000 + (r[2] % 9000)}`;
}

function b64uToBuf(b64u) {
  const pad = '='.repeat((4 - (b64u.length % 4)) % 4);
  const bin = atob((b64u + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}
function bufToB64u(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

class ApiError extends Error {
  constructor(message, status = 0, data = null) { super(message); this.status = status; this.data = data; }
}
async function api(url, { method = 'GET', body, keepalive = false } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      keepalive,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("Can't reach the arena server right now. Check your connection and try again.", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error || `Something went wrong (error ${res.status}). Please try again.`, res.status, data);
  if (!data || typeof data !== 'object') throw new ApiError('The arena server sent an unexpected reply.', res.status);
  return data;
}

const isEmbeddedElectron = () => /\bElectron\b/i.test(navigator.userAgent || '');
function passkeyBlocker() {
  if (!window.isSecureContext) return `Passkeys need a secure connection, and this page is open over plain http (<b>${esc(location.host)}</b>). Open the arena at <b>https://</b> or <b>http://localhost</b> to use Face ID, Touch ID, Windows Hello, or a security key. Password sign-in still works here.`;
  if (!window.PublicKeyCredential || !navigator.credentials?.create || !navigator.credentials?.get) return "This browser doesn't support passkeys. Try the latest Chrome, Edge, Safari, or Firefox.";
  if (isEmbeddedElectron()) return `VS Code's built-in browser can't open the Windows Hello passkey prompt. Open <b>${esc(location.href)}</b> in <b>Edge</b> or <b>Chrome</b> to add or sign in with a passkey — your backup password works right here.`;
  return '';
}
// one-line pane variant of passkeyBlocker() — the full sentence stays in the tooltip, enrollment modal and thrown errors
function passkeyBlockerShort() {
  if (!window.isSecureContext) return 'Passkeys need https:// or localhost · password sign-in still works';
  if (!window.PublicKeyCredential || !navigator.credentials?.create || !navigator.credentials?.get) return "This browser doesn't support passkeys";
  if (isEmbeddedElectron()) return 'Open in Edge or Chrome to use passkeys · password works here';
  return '';
}
function friendlyWebAuthnError(err, elapsedMs = 9999) {
  const n = err?.name;
  if (n === 'NotAllowedError' && (isEmbeddedElectron() || elapsedMs < 400)) {
    return 'This browser blocked the Windows Hello passkey prompt. Open the arena in Edge or Chrome to add your passkey.';
  }
  if (n === 'NotAllowedError' || n === 'AbortError') return 'The passkey prompt was closed or timed out. Nothing changed — try again whenever you’re ready.';
  if (n === 'InvalidStateError') return 'This device already has a passkey for this account. Try another device or a security key.';
  if (n === 'SecurityError') return 'Passkeys need a secure connection. Open the arena over https:// or on localhost.';
  if (n === 'NotSupportedError') return "This device can't create that kind of passkey. Try Chrome, Edge, or Safari.";
  return err?.message || 'Something went wrong with the passkey. Please try again.';
}
async function createCredential(options) {
  const blocked = passkeyBlocker();
  if (blocked) throw new Error(blocked.replace(/<[^>]+>/g, ''));
  const publicKey = {
    ...options,
    challenge: b64uToBuf(options.challenge),
    user: { ...options.user, id: b64uToBuf(options.user.id) },
    excludeCredentials: (options.excludeCredentials || []).map((c) => ({ ...c, id: b64uToBuf(c.id) })),
  };
  let cred;
  const t0 = performance.now();
  try { cred = await navigator.credentials.create({ publicKey }); } catch (e) { throw new Error(friendlyWebAuthnError(e, performance.now() - t0)); }
  if (!cred) throw new Error('Passkey setup was cancelled.');
  return {
    id: cred.id,
    rawId: bufToB64u(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bufToB64u(cred.response.clientDataJSON),
      attestationObject: bufToB64u(cred.response.attestationObject),
      transports: cred.response.getTransports ? cred.response.getTransports() : [],
    },
    clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
  };
}
async function getCredential(options) {
  const blocked = passkeyBlocker();
  if (blocked) throw new Error(blocked.replace(/<[^>]+>/g, ''));
  const publicKey = {
    ...options,
    challenge: b64uToBuf(options.challenge),
    allowCredentials: (options.allowCredentials || []).map((c) => ({ ...c, id: b64uToBuf(c.id) })),
  };
  let cred;
  const t0 = performance.now();
  try { cred = await navigator.credentials.get({ publicKey }); } catch (e) { throw new Error(friendlyWebAuthnError(e, performance.now() - t0)); }
  if (!cred) throw new Error('Passkey sign-in was cancelled.');
  return {
    id: cred.id,
    rawId: bufToB64u(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bufToB64u(cred.response.clientDataJSON),
      authenticatorData: bufToB64u(cred.response.authenticatorData),
      signature: bufToB64u(cred.response.signature),
      userHandle: cred.response.userHandle ? bufToB64u(cred.response.userHandle) : null,
    },
    clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
  };
}

async function copyText(text) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch { /* fall back below */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.append(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

function isBlankProfile(p) {
  if (!p || typeof p !== 'object') return true;
  const hasSettings = p.settings && Object.keys(p.settings).length > 0;
  const hasLoadout = p.loadout && (p.loadout.hero || Object.keys(p.loadout.kits || {}).length > 0);
  return !p.records && !hasSettings && !hasLoadout;
}
const localAhead = (l = {}, s = {}) => (Number(l?.matches) || 0) > (Number(s?.matches) || 0) || (Number(l?.xp) || 0) > (Number(s?.xp) || 0);
const val = (form, name) => (form.querySelector(`[name="${name}"]`)?.value ?? '').trim();

function injectCss() {
  if (document.querySelector('link[data-acc], link[href$="account.css"]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./account.css', import.meta.url).href;
  l.dataset.acc = '1';
  document.head.appendChild(l);
}

export function createAccountController(opts = {}) {
  const setOv = opts.setOv || document.querySelector('.setov');
  injectCss();

  const state = {
    mode: 'guest', authenticated: false, initialized: false, hasPasskeys: false, member: null, guestId: null, profile: {},
    mustEnrollPasskey: false, minPasswordLength: 12, booted: false, offline: false, serverUnlocks: false,
  };
  const ui = {
    tab: 'game', tabRequested: false, editingName: false, roster: null, rosterAt: 0, pollT: 0, secret: null,
    addingKey: false, pwOpen: false, guestMode: null, inviteOpen: false,
    invite: { name: '', role: 'Member', password: genTempPassword(), requirePasskey: false },
  };
  const resetDrawers = () => { ui.editingName = false; ui.addingKey = false; ui.pwOpen = false; };
  const pills = new Set();
  let card = null, tabsEl = null, bodyEl = null;
  const panes = {};
  let applying = false, dirty = false, syncT = 0, syncFails = 0;
  let layer = null, toastHost = null, enrollEl = null;
  let ovVisible = setOv ? !setOv.hidden : false;

  const isAdmin = () => !!(state.authenticated && state.member?.role === 'Administrator' && !state.mustEnrollPasskey);
  const snapshot = () => ({
    mode: state.mode, authenticated: state.authenticated, initialized: state.initialized, hasPasskeys: state.hasPasskeys,
    member: state.member, guestId: state.guestId, profile: state.profile, mustEnrollPasskey: state.mustEnrollPasskey,
    offline: state.offline, booted: state.booted, serverUnlocks: state.serverUnlocks,
  });
  const notify = () => { try { opts.onIdentityChange?.(snapshot()); } catch (e) { console.warn('[account] onIdentityChange failed', e); } };
  const collect = () => { try { return opts.collectProfile?.() || null; } catch (e) { console.warn('[account] collectProfile failed', e); return null; } };
  const apply = (p) => {
    if (!p) return;
    applying = true;
    try { opts.applyProfile?.(p); } catch (e) { console.warn('[account] applyProfile failed', e); } finally { applying = false; }
  };
  const callsign = () => (state.authenticated && state.member?.name) || collect()?.name || state.profile?.name || 'Player';
  const localRecords = () => collect()?.records || state.profile?.records || {};

  // ───────────────────────── toasts & in-app dialogs ─────────────────────────
  function ensureLayer() {
    if (layer?.isConnected) return layer;
    layer = document.createElement('div');
    layer.className = 'acx ac-layer';
    layer.addEventListener('keydown', (e) => e.stopPropagation());
    layer.addEventListener('keyup', (e) => e.stopPropagation());
    document.body.append(layer);
    return layer;
  }
  function toast(message, kind = 'ok', ms = 3600) {
    ensureLayer();
    if (!toastHost?.isConnected) { toastHost = document.createElement('div'); toastHost.className = 'ac-toasts'; toastHost.setAttribute('aria-live', 'polite'); layer.append(toastHost); }
    const icon = { ok: I.check, info: I.spark, warn: I.alert, err: I.x }[kind] || I.info;
    const t = document.createElement('div');
    t.className = `ac-toast ${kind}`;
    t.setAttribute('role', kind === 'err' ? 'alert' : 'status');
    t.innerHTML = `<span class="ac-tico">${icon}</span><span class="ac-ttxt">${esc(message)}</span>`;
    toastHost.append(t);
    while (toastHost.children.length > 4) toastHost.firstElementChild.remove();
    requestAnimationFrame(() => t.classList.add('in'));
    const kill = () => { t.classList.remove('in'); t.classList.add('out'); setTimeout(() => t.remove(), 260); };
    const timer = setTimeout(kill, kind === 'err' ? Math.max(ms, 5200) : ms);
    t.onclick = () => { clearTimeout(timer); kill(); };
  }

  function trapTab(e, root) {
    if (e.key !== 'Tab') return;
    const f = [...root.querySelectorAll('button:not([disabled]):not([hidden]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  // dialog({ tone, icon, title, message(html), confirmText, cancelText|null, input: { label, value, minLength, generate, type } }) -> true | string | null
  function dialog({ tone = 'cyan', icon = I.info, title = '', message = '', confirmText = 'CONFIRM', cancelText = 'CANCEL', input = null } = {}) {
    return new Promise((resolve) => {
      ensureLayer();
      const prevFocus = document.activeElement;
      const scrim = document.createElement('div');
      scrim.className = 'ac-scrim';
      const tid = 'acd-' + Math.random().toString(36).slice(2, 8);
      scrim.innerHTML = `<div class="ac-dlg ${tone}" role="${cancelText ? 'alertdialog' : 'dialog'}" aria-modal="true" aria-labelledby="${tid}">
        <div class="ac-dlg-h"><span class="ac-ico ${tone}">${icon}</span><div class="ac-dlg-t" id="${tid}">${esc(title)}</div></div>
        ${message ? `<div class="ac-dlg-m">${message}</div>` : ''}
        ${input ? `<label class="ac-field"><span class="ac-lab">${esc(input.label || '')}</span><div class="ac-inrow"><input class="ac-in${input.mono ? ' mono' : ''}" type="${input.type || 'text'}" value="${esc(input.value || '')}" spellcheck="false" autocomplete="off" maxlength="128">${input.generate ? `<button type="button" class="ac-btn sm" data-dlg="gen">${I.dice}NEW</button>` : ''}</div></label><div class="ac-err" role="alert"></div>` : ''}
        <div class="ac-dlg-b">${cancelText ? `<button type="button" class="ac-btn ghost" data-dlg="cancel">${esc(cancelText)}</button>` : ''}<button type="button" class="ac-btn ${tone === 'danger' ? 'danger solid' : tone}" data-dlg="ok">${esc(confirmText)}</button></div>
      </div>`;
      layer.append(scrim);
      const dlg = scrim.querySelector('.ac-dlg');
      const inp = scrim.querySelector('input');
      const err = scrim.querySelector('.ac-err');
      requestAnimationFrame(() => scrim.classList.add('in'));
      (inp || scrim.querySelector('[data-dlg="ok"]')).focus();
      if (inp) inp.select();
      let done = false;
      const close = (v) => {
        if (done) return; done = true;
        scrim.classList.remove('in'); scrim.classList.add('out');
        setTimeout(() => scrim.remove(), 200);
        try { prevFocus?.focus?.(); } catch { /* ignore */ }
        resolve(v);
      };
      const ok = () => {
        if (!inp) return close(true);
        const v = inp.value.trim();
        if (input.minLength && v.length < input.minLength) { err.textContent = `Use at least ${input.minLength} characters.`; inp.focus(); dlg.classList.remove('shake'); void dlg.offsetWidth; dlg.classList.add('shake'); return; }
        close(v);
      };
      scrim.addEventListener('click', (e) => {
        if (e.target === scrim) return cancelText ? close(null) : undefined;
        const a = e.target.closest('[data-dlg]')?.dataset.dlg;
        if (a === 'ok') ok();
        else if (a === 'cancel') close(null);
        else if (a === 'gen' && inp) { inp.value = genTempPassword(); err.textContent = ''; inp.focus(); inp.select(); }
      });
      scrim.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); close(cancelText ? null : true); } else if (e.key === 'Enter' && e.target === inp) { e.preventDefault(); ok(); } else trapTab(e, dlg);
      });
    });
  }
  const confirmDlg = async (o) => (await dialog(o)) === true;
  const notice = (o) => dialog({ cancelText: null, confirmText: 'GOT IT', ...o });

  async function busy(btn, label, fn) {
    if (!btn) return fn();
    if (btn.dataset.busy) return undefined;
    const prev = btn.innerHTML;
    btn.dataset.busy = '1'; btn.disabled = true;
    const iconOnly = btn.classList.contains('ac-iconbtn') || btn.classList.contains('mini');
    btn.innerHTML = `<span class="ac-spin" aria-hidden="true"></span>${iconOnly ? '' : esc(label)}`;
    try { return await fn(); } finally {
      if (btn.isConnected) { btn.disabled = false; delete btn.dataset.busy; btn.innerHTML = prev; }
    }
  }
  const setErr = (form, msg) => { const e = form?.querySelector('.ac-err'); if (e) e.innerHTML = msg ? `${I.alert}<span>${esc(msg)}</span>` : ''; };

  // ───────────────────────── status, hydration & profile sync ─────────────────────────
  async function hydrateProfile(profile, { reconcile = false } = {}) {
    const local = collect();
    try {
      if (isBlankProfile(profile) && local) {
        const push = { ...local };
        if (state.member?.name) push.name = state.member.name;
        const r = await api('/api/account/profile', { method: 'PUT', body: { profile: push } });
        state.profile = r.profile || push;
        if (push.name !== local.name) apply(state.profile);
        dirty = false;
        return;
      }
      if (reconcile && local && localAhead(local.records, profile?.records)) {
        const r = await api('/api/account/profile', { method: 'PUT', body: { profile: { records: local.records } } });
        if (r.profile) profile = r.profile;
      }
    } catch (e) { console.warn('[account] profile reconcile failed', e); }
    state.profile = profile || {};
    apply(state.profile);
    dirty = false;
  }

  let unlockVersion = 0, checkingUnlocks = false, unlockCheckFailed = false;
  function applyServerUnlocks(enabled) {
    unlockVersion++;
    if (state.serverUnlocks === enabled) return;
    state.serverUnlocks = enabled;
    updateAdminData();
    notify();
  }
  async function checkServerUnlocks() {
    if (checkingUnlocks || document.hidden || !state.booted) return;
    checkingUnlocks = true;
    const version = unlockVersion;
    try {
      const { serverUnlocks } = await api('/api/account/server-unlocks');
      if (typeof serverUnlocks !== 'boolean') throw new ApiError('Missing server unlock status.');
      unlockCheckFailed = false;
      if (version === unlockVersion) applyServerUnlocks(serverUnlocks);
    } catch (e) {
      if (!unlockCheckFailed) console.warn('[account] could not refresh temporary unlocks', e);
      unlockCheckFailed = true;
    } finally { checkingUnlocks = false; }
  }
  async function refreshStatus({ hydrate = false, reconcile = false } = {}) {
    const s = await api('/api/auth/status');
    if (typeof s.authenticated !== 'boolean') throw new ApiError('Account services are unavailable.');
    const prevId = state.member?.id || null;
    Object.assign(state, {
      mode: s.mode || (s.authenticated ? 'member' : 'guest'),
      authenticated: s.authenticated,
      serverUnlocks: s.serverUnlocks === true,
      initialized: !!s.initialized,
      canSetUp: !!s.canSetUp,
      hasPasskeys: !!s.hasPasskeys,
      member: s.member || null,
      guestId: s.guestId || null,
      mustEnrollPasskey: !!s.mustEnrollPasskey,
      minPasswordLength: s.minPasswordLength || 12,
      profile: s.profile || {},
      offline: false,
      booted: true,
    });
    unlockVersion++;
    if ((state.member?.id || null) !== prevId) { ui.roster = null; ui.secret = null; ui.inviteOpen = false; ui.guestMode = null; resetDrawers(); if (panes.admin) delete panes.admin.dataset.built; }
    if (hydrate) await hydrateProfile(state.profile, { reconcile });
    afterStateChange();
    return s;
  }

  function afterStateChange() {
    if (!isAdmin()) stopPoll();
    paintTabs();
    if (ui.tab === 'admin' && !isAdmin()) selectTab('account');
    else if (ui.tab === 'account') renderAccount();
    else if (ui.tab === 'admin') renderAdmin();
    updatePills();
    notify();
    if (state.authenticated && state.mustEnrollPasskey) openEnrollment(); else closeEnrollment();
  }

  async function boot() {
    buildSettings();
    try {
      await refreshStatus({ hydrate: true, reconcile: true });
    } catch (e) {
      console.warn('[account] status unavailable — staying local', e);
      state.offline = true; state.booted = true;
      afterStateChange();
    }
    if (dirty) syncProfile();
    return snapshot();
  }

  function syncProfile() {
    if (applying) return;
    dirty = true;
    updatePills();
    if (!state.booted || state.offline) return;
    clearTimeout(syncT);
    syncT = setTimeout(() => pushProfile(), SYNC_DELAY);
  }
  async function pushProfile({ keepalive = false } = {}) {
    clearTimeout(syncT); syncT = 0;
    if (!dirty || state.offline || !state.booted) return;
    const p = collect();
    if (!p) return;
    dirty = false;
    try {
      const r = await api('/api/account/profile', { method: 'PUT', body: { profile: p }, keepalive });
      if (r.profile) state.profile = r.profile;
      syncFails = 0;
      refreshSummary();
    } catch (e) {
      dirty = true;
      if (!keepalive && ++syncFails <= 5) syncT = setTimeout(() => pushProfile(), 4000 * syncFails);
      console.warn('[account] profile sync failed', e);
    }
  }
  const flushProfile = () => (dirty ? pushProfile({ keepalive: true }) : Promise.resolve());
  addEventListener('pagehide', () => { flushProfile(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushProfile(); else checkServerUnlocks(); });
  setInterval(checkServerUnlocks, 5000);

  // ───────────────────────── auth flows ─────────────────────────
  async function healUp({ name, label, claimAdmin = false }) {
    const { ceremonyId, options } = await api('/api/auth/heal/options', { method: 'POST', body: { name } });
    const response = await createCredential(options);
    const r = await api('/api/auth/heal/verify', { method: 'POST', body: { ceremonyId, response, label, claimAdmin, profile: { ...(collect() || {}), name } } });
    dirty = false;
    apply(r.profile);
    await refreshStatus();
    toast(`You're all set, ${r.member?.name || name}! Your progress is now saved to your passkey account.`, 'ok', 5000);
    return r;
  }

  async function claimAdmin({ name, password, confirmPassword }) {
    const r = await api('/api/auth/setup', { method: 'POST', body: { name, password, confirmPassword, profile: { ...(collect() || {}), name } } });
    dirty = false;
    apply(r.profile);
    await refreshStatus();
    toast(`Welcome, ${r.member?.name || name} — you now run this arena.`, 'ok', 5000);
    if (passkeyBlocker()) return;
    const yes = await confirmDlg({
      tone: 'gold', icon: I.finger, title: 'Add a passkey now?',
      message: `<p>Sign in next time with one tap using Face ID, Touch ID, Windows Hello, or a security key.</p><p class="ac-fine">Your backup password stays active too, so you can never lock yourself out.</p>`,
      confirmText: 'ADD PASSKEY', cancelText: 'MAYBE LATER',
    });
    if (yes) {
      try { await addPasskey(detectDevice()); } catch (e) { toast(e.message, 'err'); }
    }
  }

  async function signInPasskey() {
    const { ceremonyId, options } = await api('/api/auth/login/passkey/options', { method: 'POST', body: {} });
    const response = await getCredential(options);
    const r = await api('/api/auth/login/passkey/verify', { method: 'POST', body: { ceremonyId, response } });
    await finishSignIn(r);
  }
  async function signInPassword(password) {
    const r = await api('/api/auth/login/password', { method: 'POST', body: { password } });
    await finishSignIn(r);
  }
  async function finishSignIn(r) {
    await pushProfile();
    await refreshStatus({ hydrate: true, reconcile: false });
    if (r.mustEnrollPasskey) toast('Signed in! One last step — create your passkey.', 'info', 4800);
    else toast(`Welcome back, ${r.member?.name || 'player'}!`, 'ok');
  }

  async function signOut() {
    await pushProfile();
    await api('/api/auth/logout', { method: 'POST', body: {} });
    ui.secret = null; ui.roster = null;
    await refreshStatus({ hydrate: true, reconcile: false });
    toast("Signed out. You're playing as a guest on this device.", 'info');
  }

  async function addPasskey(label) {
    const wasPending = state.mustEnrollPasskey;
    const { ceremonyId, options } = await api('/api/auth/passkey/register/options', { method: 'POST', body: {} });
    const response = await createCredential(options);
    const r = await api('/api/auth/passkey/register/verify', { method: 'POST', body: { ceremonyId, response, label } });
    if (r.member) state.member = r.member;
    state.mustEnrollPasskey = !!r.member?.passwordResetRequired;
    state.hasPasskeys = true;
    ui.addingKey = false;
    afterStateChange();
    if (wasPending) toast("Passkey created — you're in! Your one-time password has been retired.", 'ok', 5000);
    else if (r.retiredPassword) toast('Passkey added. Password sign-in is now off — your passkeys are your keys.', 'ok', 5000);
    else toast(`Passkey added — you can now sign in with "${label || 'this device'}".`, 'ok');
    return r;
  }

  // ───────────────────────── mandatory passkey onboarding ─────────────────────────
  function openEnrollment() {
    if (enrollEl || !state.authenticated || !state.mustEnrollPasskey) return;
    ensureLayer();
    const blocked = passkeyBlocker();
    const name = state.member?.name || 'player';
    enrollEl = document.createElement('div');
    enrollEl.className = 'ac-scrim enroll';
    enrollEl.innerHTML = `<div class="ac-dlg enroll cyan" role="dialog" aria-modal="true" aria-labelledby="ac-enroll-t">
      <div class="ac-emblem">${I.finger}<i></i><i></i></div>
      <div class="ac-kicker">FINISH YOUR ACCOUNT SETUP</div>
      <div class="ac-dlg-t big" id="ac-enroll-t">One last step, ${esc(name)}</div>
      <div class="ac-dlg-m"><p>Your admin invited you with a one-time password. Create a passkey on this device and you'll sign in with <b>Face ID, Touch ID, Windows Hello, or a security key</b> from now on.</p><p class="ac-fine">Your one-time password retires automatically once your passkey is ready.</p></div>
      <div class="ac-steps"><span class="done">${I.check}Signed in</span><span class="cur">${I.finger}Create passkey</span><span>${I.trophy}Play</span></div>
      ${blocked ? `<div class="ac-note warn">${I.alert}<div>${blocked}</div></div>` : ''}
      <form class="ac-form" data-form="enroll" novalidate>
        <label class="ac-field"><span class="ac-lab">NAME THIS DEVICE</span><input class="ac-in" name="label" maxlength="60" value="${esc(detectDevice())}" placeholder="e.g. Windows PC" autocomplete="off"></label>
        <div class="ac-err" role="alert"></div>
        <button type="submit" class="ac-btn pri block xl"${blocked ? ' disabled' : ''}>${I.finger}CREATE PASSKEY</button>
      </form>
      <button type="button" class="ac-link" data-en="out">${I.logout}Not now — sign out</button>
    </div>`;
    layer.append(enrollEl);
    requestAnimationFrame(() => enrollEl?.classList.add('in'));
    const dlg = enrollEl.querySelector('.ac-dlg');
    setTimeout(() => enrollEl?.querySelector('button[type=submit]:not([disabled])')?.focus(), 60);
    const form = enrollEl.querySelector('form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      setErr(form, '');
      const btn = form.querySelector('[type=submit]');
      try { await busy(btn, 'WAITING FOR YOUR DEVICE…', () => addPasskey(val(form, 'label') || detectDevice())); } catch (err) { setErr(form, err.message); }
    });
    enrollEl.querySelector('[data-en="out"]').onclick = async (e) => {
      try { await busy(e.currentTarget, 'SIGNING OUT…', signOut); } catch (err) { setErr(form, err.message); }
    };
    enrollEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); dlg.classList.remove('shake'); void dlg.offsetWidth; dlg.classList.add('shake'); } else trapTab(e, dlg);
    });
  }
  function closeEnrollment() {
    if (!enrollEl) return;
    const el = enrollEl; enrollEl = null;
    el.classList.remove('in'); el.classList.add('out');
    setTimeout(() => el.remove(), 240);
  }

  // ───────────────────────── settings card: tabs & panes ─────────────────────────
  function buildSettings() {
    if (card) return;
    const c = setOv?.querySelector('.setcard');
    if (!c) return;
    card = c;
    card.classList.add('acx');
    const head = card.querySelector('.sethead');
    const footer = card.querySelector('.setbtns');
    tabsEl = document.createElement('div');
    tabsEl.className = 'set-tabs';
    tabsEl.setAttribute('role', 'tablist');
    tabsEl.setAttribute('aria-label', 'Settings sections');
    tabsEl.innerHTML = '<i class="set-tab-ink" aria-hidden="true"></i>'
      + `<button type="button" class="set-tab" role="tab" data-tab="game" id="set-tab-game" aria-controls="set-pane-game">${I.game}<span>GAME</span></button>`
      + `<button type="button" class="set-tab" role="tab" data-tab="account" id="set-tab-account" aria-controls="set-pane-account">${I.user}<span>ACCOUNT</span><i class="tab-dot" hidden></i></button>`
      + `<button type="button" class="set-tab" role="tab" data-tab="admin" id="set-tab-admin" aria-controls="set-pane-admin" hidden>${I.crown}<span>ADMIN</span></button>`;
    bodyEl = document.createElement('div');
    bodyEl.className = 'set-body';
    for (const t of TABS) {
      const p = document.createElement('div');
      p.className = 'set-pane';
      p.dataset.tab = t;
      p.id = `set-pane-${t}`;
      p.setAttribute('role', 'tabpanel');
      p.setAttribute('aria-labelledby', `set-tab-${t}`);
      panes[t] = p;
      bodyEl.append(p);
    }
    for (const row of [...card.querySelectorAll(':scope > .setrow, :scope > .setsec')]) panes.game.append(row);
    if (head) head.after(tabsEl); else card.prepend(tabsEl);
    if (footer) card.insertBefore(bodyEl, footer); else card.append(bodyEl);

    tabsEl.addEventListener('click', (e) => { const t = e.target.closest('.set-tab'); if (t) { selectTab(t.dataset.tab); ui.tabRequested = false; } });
    tabsEl.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const vis = visibleTabs(), i = vis.indexOf(ui.tab);
      const next = vis[(i + (e.key === 'ArrowRight' ? 1 : -1) + vis.length) % vis.length];
      selectTab(next);
      tabsEl.querySelector(`[data-tab="${next}"]`)?.focus();
    });
    bodyEl.addEventListener('click', onPaneClick);
    bodyEl.addEventListener('submit', onPaneSubmit);
    bodyEl.addEventListener('input', onPaneInput);
    selectTab(ui.tab);
  }

  const visibleTabs = () => (isAdmin() ? TABS : TABS.slice(0, 2));
  function paintTabs() {
    if (!tabsEl) return;
    const vis = visibleTabs();
    tabsEl.querySelector('[data-tab="admin"]').hidden = !isAdmin();
    const dot = tabsEl.querySelector('.tab-dot');
    dot.hidden = !(state.booted && !state.offline && (!state.authenticated || state.mustEnrollPasskey));
    tabsEl.style.setProperty('--n', vis.length);
    tabsEl.style.setProperty('--i', Math.max(0, vis.indexOf(ui.tab)));
    tabsEl.dataset.on = ui.tab;
    tabsEl.querySelectorAll('.set-tab').forEach((b) => {
      const on = b.dataset.tab === ui.tab;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    for (const [k, p] of Object.entries(panes)) { p.classList.toggle('is-on', k === ui.tab); p.hidden = k !== ui.tab; }
    card?.classList.toggle('acc-wide', ui.tab !== 'game');
  }

  function selectTab(name) {
    if (name === 'admin' && !isAdmin()) name = 'account';
    if (!TABS.includes(name)) name = 'game';
    const changed = ui.tab !== name;
    ui.tab = name;
    if (!card) return;
    paintTabs();
    if (changed) bodyEl.scrollTop = 0;
    if (name === 'account') renderAccount();
    if (name === 'admin') { renderAdmin(); loadRoster({ quiet: true }); startPoll(); } else stopPoll();
  }
  function setTab(name) { buildSettings(); ui.tabRequested = true; selectTab(name); }
  function onSettingsOpen(initialTab) { buildSettings(); ui.tabRequested = true; selectTab(initialTab || 'game'); if (state.offline) retryBoot(true); }
  function openTab(tab) {
    buildSettings();
    if (opts.openSettings) opts.openSettings(tab); else if (setOv) setOv.hidden = false;
    setTab(tab);
  }
  const retryBoot = (quiet) => refreshStatus({ hydrate: true, reconcile: true }).then(() => { if (!quiet) toast('Reconnected to the arena server.', 'ok'); }).catch((e) => { if (!quiet) toast(e.message, 'err'); });

  if (setOv) {
    new MutationObserver(() => {
      const vis = !setOv.hidden;
      if (vis === ovVisible) return;
      ovVisible = vis;
      if (vis) {
        buildSettings();
        if (!ui.tabRequested) selectTab('game');
        else if (ui.tab === 'account') renderAccount();
        ui.tabRequested = false;
        if (state.offline) retryBoot(true);
      } else {
        stopPoll();
        ui.tabRequested = false;
        resetDrawers();
      }
    }).observe(setOv, { attributes: true, attributeFilter: ['hidden'] });
  }

  // ───────────────────────── ACCOUNT pane ─────────────────────────
  // Same rhythm as Settings → GAME: tracked micro-header + hairline, then one dark-glass group of hairline-divided rows.
  const secHead = (title, { aside = '', act = '' } = {}) => `<div class="ac-sh"><span class="ac-sht">${title}</span>${aside}<i class="ac-shr" aria-hidden="true"></i>${act}</div>`;
  const hint = (html) => `<div class="ac-hint1">${html}</div>`;
  const stat = (lab, v, key) => `<div class="ac-stat"><span>${lab}</span><b data-stat="${key}">${v}</b></div>`;
  function statStrip(withXp = false) {
    const r = localRecords();
    return `<div class="ac-line ac-stats">${stat('MATCHES', fmt(r.matches), 'matches')}${stat('WINS', fmt(r.wins), 'wins')}${stat('PASS TIER', `${passTier(r.xp)}<em>/${MAX_TIER}</em>`, 'tier')}${withXp ? stat('CAREER XP', fmt(r.xp), 'xp') : ''}</div>`;
  }
  function refreshSummary() {
    const el = panes.account;
    if (!el || ui.tab !== 'account') return;
    const r = localRecords();
    const set = (k, html) => { const n = el.querySelector(`[data-stat="${k}"]`); if (n) n.innerHTML = html; };
    set('matches', fmt(r.matches)); set('wins', fmt(r.wins)); set('tier', `${passTier(r.xp)}<em>/${MAX_TIER}</em>`); set('xp', fmt(r.xp));
  }
  const blockerNote = () => {
    const b = passkeyBlocker();
    if (!b) return '';
    const copyBtn = isEmbeddedElectron()
      ? `<button type="button" class="ac-btn xs" data-ac="copy" data-copy="${esc(location.href)}">${I.copy}COPY LINK</button>`
      : '';
    return `<div class="ac-note warn" title="${esc(b.replace(/<[^>]+>/g, ''))}">${I.alert}<span>${esc(passkeyBlockerShort())}</span>${copyBtn}</div>`;
  };
  let avatarUrl = '';
  const avatarHtml = (cls, name) => avatarUrl
    ? `<span class="ac-av ${cls} has-img"><img class="ac-av-img" src="${esc(avatarUrl)}" alt=""></span>`
    : `<span class="ac-av ${cls}">${esc(monogram(name))}</span>`;
  function setAvatar(url) {
    const next = typeof url === 'string' ? url : '';
    if (next === avatarUrl) return;
    avatarUrl = next;
    updatePills();
    if (ui.tab === 'account' && setOv && !setOv.hidden && !ui.editingName && !ui.addingKey && !ui.pwOpen) renderAccount();
  }
  const roleBadge = (role) => (role === 'Administrator' ? `<span class="ac-badge adm">${I.crown}ADMIN</span>` : `<span class="ac-badge mem">${I.key}MEMBER</span>`);
  const avClass = (role) => (role === 'Administrator' ? 'adm' : role === 'Member' ? 'mem' : 'guest');

  function authSummary(m) {
    const n = m?.passkeyCount ?? m?.passkeys?.length ?? 0;
    const parts = [];
    if (n) parts.push(`${n} passkey${n === 1 ? '' : 's'}`);
    if (m?.passwordEnabled) parts.push(m.passwordResetRequired ? 'one-time password' : 'backup password');
    return cap(parts.length ? parts.join(' + ') : 'no sign-in method');
  }

  function renderAccount() {
    const el = panes.account;
    if (!el) return;
    if (!state.booted) el.innerHTML = `<section class="ac-sec">${secHead('ACCOUNT')}<div class="ac-grp ac-skelwrap"><div class="ac-skel"></div><div class="ac-skel short"></div><div class="ac-skel"></div></div></section>`;
    else if (state.offline) el.innerHTML = offlineView();
    else if (state.authenticated) el.innerHTML = memberView();
    else el.innerHTML = guestView();
  }

  function offlineView() {
    return `<section class="ac-sec">${secHead('OFFLINE')}
      <div class="ac-grp">
        <div class="ac-line ac-id"><span class="ac-kico mut">${I.cloud}</span><div class="ac-idtxt"><span class="ac-lt">Playing offline</span>${hint('Progress kept on this device · syncs when you reconnect')}</div><button type="button" class="ac-btn xs" data-ac="retry">${I.refresh}TRY AGAIN</button></div>
        ${statStrip()}
      </div>
    </section>`;
  }

  const fieldS = (label, inputHtml, cls = '') => `<label class="ac-f${cls ? ` ${cls}` : ''}"><span>${label}</span>${inputHtml}</label>`;
  function healForm(hidden) {
    const blocked = !!passkeyBlocker();
    return `<form class="ac-line ac-form" data-form="heal" data-claim="0" data-gpanel="save" novalidate${hidden ? ' hidden' : ''}>
      <div class="ac-row">
        ${fieldS('DISPLAY NAME', `<input class="ac-in sm" name="name" maxlength="24" value="${esc(callsign())}" autocomplete="nickname" spellcheck="false">`, 'grow')}
        ${fieldS('DEVICE', `<input class="ac-in sm" name="label" maxlength="60" value="${esc(detectDevice())}" placeholder="${esc(detectDevice())}" autocomplete="off">`, 'grow')}
        <button type="submit" class="ac-btn sm pri"${blocked ? ' disabled' : ''}>${I.finger}SAVE WITH PASSKEY</button>
      </div>
      <div class="ac-err" role="alert"></div>
      ${hint(`${I.check}Keeps 100% progress · Face ID · Touch ID · Windows Hello · security key`)}
    </form>`;
  }

  function guestView() {
    const name = callsign();
    const init = state.initialized;
    const modes = init ? [['save', I.finger, 'SAVE WITH PASSKEY', 'cyan'], ['signin', I.signin, 'SIGN IN', 'vio']] : [['claim', I.crown, 'CLAIM ADMIN', 'gold'], ['save', I.finger, 'SAVE WITH PASSKEY', 'cyan']];
    const mode = modes.some(([k]) => k === ui.guestMode) ? ui.guestMode : modes[0][0];
    const seg = `<div class="ac-line"><div class="ac-seg2" role="group" aria-label="Save or sign in">${modes.map(([k, ico, lab, tone]) => `<button type="button" class="ac-seg2b ${tone}${k === mode ? ' is-on' : ''}" data-ac="guest-mode" data-mode="${k}" aria-pressed="${k === mode}">${ico}${lab}</button>`).join('')}</div></div>`;
    let html = `<section class="ac-sec" data-sec="guest">${secHead('GUEST PROFILE')}
      <div class="ac-grp guest">
        <div class="ac-line ac-id">
          ${avatarHtml('guest', name)}
          <div class="ac-idtxt"><div class="ac-idline"><span class="ac-idname">${esc(name)}</span><span class="ac-badge guest">${I.user}GUEST</span></div>${hint('Saved in this browser · Add a passkey to sync across devices')}</div>
        </div>
        ${statStrip()}
      </div>
    </section>${blockerNote()}`;

    if (!init) {
      if (state.booted && !state.canSetUp) return html + `<section class="ac-sec">${secHead('WAITING FOR HOST')}<div class="ac-grp">${hint('The host sets up the first account on the server PC. You can still play as a guest.')}</div></section>`;
      const min = state.minPasswordLength;
      html += `<section class="ac-sec" data-sec="setup">${secHead('FIRST-TIME SETUP', { aside: '<span class="ac-badge gold">NO OWNER YET</span>' })}
        <div class="ac-grp">
          ${seg}
          <form class="ac-line ac-form" data-form="setup" data-gpanel="claim" novalidate${mode === 'claim' ? '' : ' hidden'}>
            <div class="ac-row">
              ${fieldS('DISPLAY NAME', `<input class="ac-in sm" name="name" maxlength="24" value="${esc(name)}" autocomplete="nickname" spellcheck="false">`, 'grow')}
              ${fieldS('BACKUP PASSWORD', `<input class="ac-in sm" type="password" name="password" maxlength="128" autocomplete="new-password" placeholder="${min}+ characters">`, 'grow')}
              ${fieldS('CONFIRM', `<input class="ac-in sm" type="password" name="confirm" maxlength="128" autocomplete="new-password" placeholder="Type it again">`, 'grow')}
            </div>
            <div class="ac-row mid">
              <div class="ac-checks" data-pwcheck><span data-ck="len">${I.check}${min}+ characters</span><span data-ck="match">${I.check}Passwords match</span></div>
              <button type="submit" class="ac-btn sm gold">${I.crown}CLAIM ADMIN</button>
            </div>
            <div class="ac-err" role="alert"></div>
            ${hint(`${I.lock}Run this arena · progress comes with you · password stays as backup`)}
          </form>
          ${healForm(mode !== 'save')}
        </div>
      </section>`;
      return html;
    }

    const blocked = !!passkeyBlocker();
    html += `<section class="ac-sec" data-sec="signin">${secHead('SAVE OR SIGN IN')}
      <div class="ac-grp">
        ${seg}
        ${healForm(mode !== 'save')}
        <div class="ac-line ac-form" data-gpanel="signin"${mode === 'signin' ? '' : ' hidden'}>
          <div class="ac-row">
            ${state.hasPasskeys ? `<button type="button" class="ac-btn sm emer" data-ac="login-passkey"${blocked ? ' disabled' : ''}>${I.finger}USE PASSKEY</button><span class="ac-orx">OR</span>` : ''}
            <form class="ac-inform" data-form="login-pw" novalidate>
              <input class="ac-in sm" type="password" name="password" maxlength="128" autocomplete="current-password" placeholder="Admin password or invite code" aria-label="Admin password or one-time invite code">
              <button type="submit" class="ac-btn sm vio">${I.signin}SIGN IN</button>
              <div class="ac-err" role="alert"></div>
            </form>
          </div>
          ${hint(`${I.info}Loads that account here · this guest profile stays saved in this browser`)}
        </div>
      </div>
    </section>`;
    return html;
  }

  function securityRows(m, admin) {
    let lab = 'Password sign-in', pill = ['mut', 'OFF'], sub = 'Members sign in with passkeys only', btn = '';
    if (m.passwordResetRequired && m.passwordEnabled) {
      lab = 'One-time password'; pill = ['pend', 'TEMPORARY']; sub = 'Retires when you create your passkey';
      btn = `<button type="button" class="ac-btn xs gold" data-ac="finish-enroll">${I.finger}FINISH SETUP</button>`;
    } else if (admin) {
      lab = 'Backup password';
      pill = m.passwordEnabled ? ['ok', 'ACTIVE'] : ['off', 'OFF'];
      sub = m.passwordEnabled ? 'Admin emergency sign-in' : 'Passkey-only sign-in';
      btn = `<button type="button" class="ac-btn xs ${ui.pwOpen ? 'ghost' : 'vio'}" data-ac="pw-toggle" aria-expanded="${ui.pwOpen}">${I.lock}${m.passwordEnabled ? 'CHANGE PASSWORD' : 'SET PASSWORD'}</button>`;
    }
    const min = state.minPasswordLength;
    const form = admin && ui.pwOpen && !m.passwordResetRequired
      ? `<form class="ac-line ac-form" data-form="self-pw" novalidate>
          <div class="ac-row">
            ${fieldS('NEW PASSWORD', `<input class="ac-in sm" type="password" name="password" maxlength="128" autocomplete="new-password" placeholder="${min}+ characters">`, 'grow')}
            ${fieldS('CONFIRM', `<input class="ac-in sm" type="password" name="confirm" maxlength="128" autocomplete="new-password" placeholder="Type it again">`, 'grow')}
            <button type="submit" class="ac-btn sm vio">${I.check}SAVE</button>
          </div>
          <div class="ac-err" role="alert"></div>
          ${hint(`${I.info}${min}+ characters · signs you out everywhere, including here`)}
        </form>`
      : '';
    return `<div class="ac-line ac-key"><span class="ac-kico vio">${I.lock}</span><div class="ac-ktxt"><b>${lab}<span class="ac-badge ${pill[0]}">${pill[1]}</span></b><small>${sub}</small></div>${btn}</div>${form}`;
  }

  function memberView() {
    const m = state.member || {};
    const admin = m.role === 'Administrator';
    const keys = m.passkeys || [];
    const atMaxKeys = keys.length >= 2;
    const blocked = !!passkeyBlocker();
    const idMain = ui.editingName
      ? `<form class="ac-rename" data-form="rename" novalidate><input class="ac-in sm" name="name" maxlength="24" value="${esc(m.name)}" aria-label="Callsign" spellcheck="false"><button type="submit" class="ac-btn xs emer">${I.check}SAVE</button><button type="button" class="ac-btn xs ghost" data-ac="rename-cancel">CANCEL</button><div class="ac-err" role="alert"></div></form>`
      : `<div class="ac-idtxt"><div class="ac-idline"><span class="ac-idname">${esc(m.name)}</span>${roleBadge(m.role)}</div>${hint(`${I.shield}${esc(authSummary(m))} · Since ${esc(dateShort(m.createdAt))}`)}</div>
        <div class="ac-acts"><button type="button" class="ac-btn xs" data-ac="rename">${I.pencil}RENAME</button><button type="button" class="ac-btn xs ghost" data-ac="logout">${I.logout}SIGN OUT</button></div>`;
    const keyRows = keys.length
      ? keys.map((k) => `<div class="ac-line ac-key"><span class="ac-kico">${deviceIcon(k.label)}</span><div class="ac-ktxt"><b>${esc(k.label)}</b><small>${k.lastUsedAt ? `Used ${esc(ago(k.lastUsedAt))}` : 'Never used'} · Added ${esc(dateShort(k.createdAt))}</small></div><button type="button" class="ac-iconbtn danger" data-ac="rm-key" data-id="${esc(k.id)}" data-label="${esc(k.label)}" title="Remove ${esc(k.label)}" aria-label="Remove passkey ${esc(k.label)}">${I.trash}</button></div>`).join('')
      : `<div class="ac-line ac-empty">${I.finger}<span>No passkeys yet · add one for one-tap sign-in</span></div>`;
    const addRow = ui.addingKey && !atMaxKeys
      ? `<form class="ac-line ac-form" data-form="add-key" novalidate>
          <div class="ac-row">
            <span class="ac-kico add">${I.plus}</span>
            <input class="ac-in sm" name="label" maxlength="60" value="${esc(detectDevice())}" placeholder="Device name, e.g. Work Laptop" aria-label="New passkey device name" autocomplete="off">
            <button type="submit" class="ac-btn sm emer"${blocked ? ' disabled' : ''}>${I.finger}CREATE</button>
            <button type="button" class="ac-iconbtn" data-ac="add-key-toggle" title="Cancel" aria-label="Cancel adding a passkey">${I.x}</button>
          </div>
          <div class="ac-err" role="alert"></div>
        </form>`
      : '';
    const addTitle = atMaxKeys ? '2 of 2 passkeys active — remove one to add another' : blocked ? passkeyBlockerShort() : 'Add a passkey for this device';
    const addBtn = `<button type="button" class="ac-btn xs ${ui.addingKey ? 'ghost' : 'cyan'}" data-ac="add-key-toggle" aria-expanded="${ui.addingKey && !atMaxKeys}" title="${esc(addTitle)}"${atMaxKeys || blocked ? ' disabled' : ''}>${I.plus}ADD PASSKEY</button>`;
    return `<section class="ac-sec" data-sec="profile">${secHead('PROFILE')}
      <div class="ac-grp ${admin ? 'gold' : 'hero'}">
        <div class="ac-line ac-id">${avatarHtml(avClass(m.role), m.name)}${idMain}</div>
        ${statStrip(true)}
      </div>
    </section>
    ${state.mustEnrollPasskey ? `<div class="ac-note warn">${I.alert}<span><b>Finish setup</b> · create a passkey to retire your one-time password</span><button type="button" class="ac-btn xs gold" data-ac="finish-enroll">FINISH SETUP</button></div>` : ''}
    ${blockerNote()}
    <section class="ac-sec" data-sec="passkeys">${secHead('PASSKEYS', { aside: `<em class="ac-shn">${keys.length}/2</em>`, act: addBtn })}
      <div class="ac-grp">${keyRows}${addRow}</div>
      ${hint(atMaxKeys ? '2 of 2 devices active · remove one to swap devices' : 'Up to 2 devices · Face ID · Touch ID · Windows Hello · security key')}
    </section>
    <section class="ac-sec" data-sec="security">${secHead('SECURITY')}
      <div class="ac-grp">${securityRows(m, admin)}</div>
    </section>`;
  }

  // ───────────────────────── ADMIN pane ─────────────────────────
  const aHost = (k) => panes.admin?.querySelector(`[data-host="${k}"]`);
  function renderAdmin() {
    const el = panes.admin;
    if (!el) return;
    if (!isAdmin()) { el.innerHTML = ''; delete el.dataset.built; return; }
    if (el.dataset.built !== state.member.id) {
      el.dataset.built = state.member.id;
      const inv = ui.invite;
      el.innerHTML = `<section class="ac-sec" data-sec="overview">${secHead('OVERVIEW', {
        aside: '<span class="adm-live"><i></i>LIVE</span><em class="ac-shn" data-upd>Loading…</em>',
        act: `<button type="button" class="ac-iconbtn" data-ac="adm-refresh" title="Refresh" aria-label="Refresh">${I.refresh}</button>`,
      })}
        <div data-host="tiles"></div>
      </section>
      <section class="ac-sec" data-sec="members">${secHead('MEMBERS', {
        aside: '<em class="ac-shn" data-count="roster">—</em>',
        act: `<button type="button" class="ac-btn xs cyan" data-ac="inv-toggle" aria-expanded="false">${I.userPlus}INVITE MEMBER</button>`,
      })}
        <div data-host="secret"></div>
        <div class="ac-grp adm-invite" data-invite hidden>
          <form class="ac-line ac-form" data-form="invite" novalidate>
            <div class="ac-row">
              ${fieldS('PLAYER NAME', `<input class="ac-in sm" name="name" maxlength="24" value="${esc(inv.name)}" placeholder="e.g. Nova Striker" autocomplete="off" spellcheck="false">`, 'grow')}
              <div class="ac-f"><span>ROLE</span><div class="ac-seg" role="radiogroup" aria-label="Role">
                <button type="button" role="radio" class="ac-segb" data-ac="inv-role" data-role="Member">${I.key}MEMBER</button>
                <button type="button" role="radio" class="ac-segb gold" data-ac="inv-role" data-role="Administrator">${I.crown}ADMIN</button>
              </div></div>
            </div>
            <div class="ac-row">
              <div class="ac-f grow"><span>ONE-TIME PASSWORD</span><div class="ac-inrow"><input class="ac-in sm mono" name="password" maxlength="128" value="${esc(inv.password)}" spellcheck="false" autocomplete="off" aria-label="One-time password"><button type="button" class="ac-iconbtn" data-ac="inv-gen" title="Generate a new password" aria-label="Generate a new password">${I.dice}</button><button type="button" class="ac-iconbtn" data-ac="inv-copy" title="Copy password" aria-label="Copy password">${I.copy}</button></div></div>
              <button type="submit" class="ac-btn sm emer">${I.userPlus}CREATE ACCOUNT</button>
            </div>
            <label class="ac-toggle" data-adminonly><input type="checkbox" name="requirePasskey"${inv.requirePasskey ? ' checked' : ''}><i></i><span>Require a passkey on first sign-in (password then retires)</span></label>
            <div class="ac-hint1" data-rolehint></div>
            <div class="ac-err" role="alert"></div>
          </form>
        </div>
        <div class="ac-grp adm-roster" data-host="roster"></div>
      </section>
      <section class="ac-sec" data-sec="arena">${secHead('ARENA CONTROLS', { aside: '<em class="ac-shn" data-host="rooms"></em>' })}
        <div class="ac-grp"><div class="ac-line"><div class="ac-idtxt"><b>Unlock everything for everyone</b>${hint('Includes guests and new arrivals. Ends when switched off or the server restarts. Earned rewards stay yours.')}</div>
          <button type="button" class="ac-btn sm gold" data-ac="arena-unlocks" aria-label="Unlock everything for everyone"></button></div></div>
        <div class="ac-grp"><div class="ac-line adm-ctl">
          <button type="button" class="ac-btn sm danger" data-ac="arena-boards" title="Reset every Skill Arcade high score to the default board">${I.trophy}RESET LEADERBOARDS</button>
          <button type="button" class="ac-btn sm danger" data-ac="arena-rooms" title="End every online lobby and match in progress">${I.door}CLOSE ALL LAN ROOMS</button>
        </div></div>
      </section>
      <section class="ac-sec" data-sec="log">${secHead('RECENT ACTIVITY', { aside: '<em class="ac-shn" data-count="log">—</em>' })}
        <div class="ac-grp adm-logwrap" data-host="log"></div>
      </section>`;
      paintInviteRole();
      paintInvite();
    }
    updateAdminData();
  }

  function paintInvite() {
    const wrap = panes.admin?.querySelector('[data-invite]');
    const btn = panes.admin?.querySelector('[data-ac="inv-toggle"]');
    if (!wrap || !btn) return;
    wrap.hidden = !ui.inviteOpen;
    btn.setAttribute('aria-expanded', String(ui.inviteOpen));
    btn.classList.toggle('ghost', ui.inviteOpen);
    btn.classList.toggle('cyan', !ui.inviteOpen);
    btn.innerHTML = ui.inviteOpen ? `${I.x}CLOSE` : `${I.userPlus}INVITE MEMBER`;
  }

  function paintInviteRole() {
    const f = panes.admin?.querySelector('[data-form="invite"]');
    if (!f) return;
    const role = ui.invite.role;
    f.querySelectorAll('[data-ac="inv-role"]').forEach((b) => { const on = b.dataset.role === role; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on)); });
    f.querySelector('[data-adminonly]').hidden = role !== 'Administrator';
    f.querySelector('[data-rolehint]').innerHTML = role === 'Administrator'
      ? `${I.crown}Works as their backup password alongside any passkeys`
      : `${I.key}One sign-in with this code, then they must create a passkey`;
  }

  const skel = (n) => `<div class="ac-skelwrap">${'<div class="ac-skel tall"></div>'.repeat(n)}</div>`;
  function updateAdminData() {
    const el = panes.admin;
    if (!el?.dataset.built) return;
    const r = ui.roster;
    const unlockBtn = el.querySelector('[data-ac="arena-unlocks"]');
    unlockBtn.setAttribute('aria-pressed', String(state.serverUnlocks));
    if (!unlockBtn.dataset.busy) unlockBtn.textContent = state.serverUnlocks ? 'ON' : 'OFF';
    const s = r?.stats || {};
    const tile = (cls, icon, lab, v, sub) => `<div class="adm-tile ${cls}"><span class="adm-tlab">${icon}${lab}</span><b>${v}</b><small>${sub}</small></div>`;
    aHost('tiles').innerHTML = `<div class="adm-tiles">
      ${tile('cyan', I.users, 'ACCOUNTS', r ? fmt(s.totalMembers) : '—', r ? `${fmt(s.activeMembers)} active` : '')}
      ${tile('emer', I.finger, 'PASSKEYS', r ? fmt(s.totalPasskeys) : '—', r ? 'devices' : '')}
      ${tile('org', I.user, 'GUESTS', r ? fmt(s.activeGuests) : '—', r ? 'profiles' : '')}
      ${tile('vio', I.live, 'LIVE ROOMS', r ? fmt(s.liveRooms) : '—', r ? `${fmt(s.wsClients)} online · ${fmt(s.mgPlayers)} arcade` : '')}
    </div>`;
    aHost('secret').innerHTML = ui.secret ? secretHtml(ui.secret) : '';
    aHost('roster').innerHTML = r ? rosterHtml(r.members || []) : skel(3);
    aHost('log').innerHTML = r ? logHtml(r.audit || []) : skel(4);
    const rooms = aHost('rooms');
    if (rooms) rooms.textContent = r ? `${fmt(s.liveRooms)} ROOM${s.liveRooms === 1 ? '' : 'S'} OPEN` : '';
    const upd = el.querySelector('[data-upd]');
    if (upd) upd.textContent = r ? `Updated ${ago(new Date(ui.rosterAt).toISOString())}` : 'Loading…';
    const rc = el.querySelector('[data-count="roster"]'); if (rc) rc.textContent = r ? String((r.members || []).length) : '—';
    const lc = el.querySelector('[data-count="log"]'); if (lc) lc.textContent = r ? String((r.audit || []).length) : '—';
  }

  function secretHtml(sec) {
    return `<div class="ac-secret">
      <span class="ac-kico emer">${I.check}</span>
      <div class="ac-sectxt"><b>${esc(sec.title)}</b><small>${esc(sec.note)}</small></div>
      <button type="button" class="ac-iconbtn" data-ac="secret-x" title="Dismiss" aria-label="Dismiss">${I.x}</button>
      <div class="ac-code"><code>${esc(sec.password)}</code><button type="button" class="ac-btn xs" data-ac="copy" data-copy="${esc(sec.password)}">${I.copy}COPY PASSWORD</button><button type="button" class="ac-btn xs emer" data-ac="copy-invite">${I.copy}COPY INVITE</button></div>
    </div>`;
  }
  const inviteMessage = (sec) => `Hey ${sec.name}! You're invited to Laser League — Disc Arena.\n\n1. Open ${location.origin}${location.pathname}\n2. Go to Settings → Account → Sign In\n3. Enter this one-time password: ${sec.password}\n${sec.role === 'Administrator' && !sec.requirePasskey ? '' : '4. Create your passkey (Face ID, Touch ID, Windows Hello, or a security key) and you’re in!\n'}`;

  function rosterHtml(members) {
    if (!members.length) return `<div class="ac-line ac-empty">${I.users}<span>No accounts yet · invite your first player</span></div>`;
    const me = state.member?.id;
    const sorted = [...members].sort((a, b) => (b.id === me) - (a.id === me) || (b.role === 'Administrator') - (a.role === 'Administrator') || String(a.name).localeCompare(String(b.name)));
    return sorted.map((m) => {
      const self = m.id === me;
      const isMem = m.role !== 'Administrator';
      const st = m.stats;
      const career = st ? `${fmt(st.wins)}W–${fmt(Math.max(0, (st.matches || 0) - (st.wins || 0)))}L · ${fmt(st.xp)} XP` : 'No matches yet';
      const id = esc(m.id), nm = esc(m.name);
      const granted = Boolean(m.allUnlocksGranted);
      const keysN = m.passkeyCount ?? m.passkeys?.length ?? 0;
      const act = (ac, cls, label, tip, extra = '') => `<button type="button" class="ac-btn mini ${cls}" data-ac="${ac}" data-id="${id}"${extra} title="${tip}" aria-label="${tip} — ${nm}">${label}</button>`;
      const acts = [
        act('m-unlocks', granted ? 'gold is-on' : 'tint cyan', 'UNLOCKS', granted ? 'All unlocks ON — tap to revoke' : 'Grant all unlocks', ` data-granted="${granted ? 0 : 1}" aria-pressed="${granted}"`),
        self ? '' : act('m-role', isMem ? 'tint gold' : '', isMem ? 'ADMIN' : 'MEMBER', isMem ? 'Make admin' : 'Make member', ` data-role="${isMem ? 'Administrator' : 'Member'}"`),
        act('m-reset', 'vio', 'RESET', isMem ? 'Reset sign-in' : 'Change password'),
        self ? '' : act('m-active', `tint ${m.active ? 'org' : 'emer'}`, m.active ? 'DISABLE' : 'ENABLE', m.active ? 'Disable account' : 'Enable account', ` data-active="${m.active ? 0 : 1}"`),
        self ? '' : act('m-del', 'danger', 'REMOVE', 'Remove account'),
      ];
      return `<div class="ac-line adm-mem${m.active ? '' : ' off'}${self ? ' me' : ''}">
        <span class="ac-av sm ${avClass(m.role)}">${esc(monogram(m.name))}</span>
        <div class="adm-mtxt">
          <div class="adm-mline"><b title="${nm}">${nm}</b>${self ? '<em class="ac-you">YOU</em>' : ''}${isMem ? '<span class="ac-badge mem">MEMBER</span>' : '<span class="ac-badge adm">ADMIN</span>'}<span class="ac-badge key" title="${esc(authSummary(m))}">${I.key}${keysN}</span>${m.active ? '' : '<span class="ac-badge off">OFF</span>'}${m.passwordResetRequired ? '<span class="ac-badge pend" title="Passkey pending">PENDING</span>' : ''}</div>
          <div class="adm-mmeta" title="${esc(authSummary(m))} · ${career}">${m.lastSignInAt ? `Seen ${esc(ago(m.lastSignInAt))}` : 'Never signed in'} · ${career}</div>
        </div>
        <div class="adm-acts">${acts.join('')}</div>
      </div>`;
    }).join('');
  }

  const AUDIT = {
    'first-admin-created': ['ADMIN CLAIMED', 'gold'], 'guest-healed-up': ['HEALED UP', 'emer'], 'signed-in': ['SIGN IN', 'cyan'],
    'sign-in-failed': ['FAILED SIGN-IN', 'red'], 'signed-out': ['SIGN OUT', 'mut'], 'profile-updated': ['PROFILE', 'cyan'],
    'passkey-added': ['PASSKEY ADDED', 'emer'], 'passkey-removed': ['PASSKEY REMOVED', 'org'], 'member-added': ['MEMBER ADDED', 'emer'],
    'password-changed': ['PASSWORD', 'vio'], 'role-changed': ['ROLE CHANGE', 'gold'], 'member-enabled': ['ENABLED', 'emer'],
    'member-disabled': ['DISABLED', 'red'], 'member-removed': ['REMOVED', 'red'], 'arena-boards-reset': ['BOARDS RESET', 'org'],
    'arena-rooms-closed': ['ROOMS CLOSED', 'org'], 'unlocks-granted': ['ALL UNLOCKS ON', 'gold'], 'unlocks-revoked': ['UNLOCKS REVOKED', 'mut'],
  };
  function logHtml(audit) {
    if (!audit.length) return `<div class="ac-line ac-empty">${I.list}<span>Nothing logged yet</span></div>`;
    return `<div class="adm-log">${audit.map((a) => {
      const [lab, cls] = AUDIT[a.action] || [String(a.action || 'EVENT').replace(/-/g, ' ').toUpperCase(), 'mut'];
      return `<div class="adm-ev"><span class="adm-evt ${cls}">${esc(lab)}</span><div class="adm-evx" title="${esc(a.actorName)}${a.detail ? ` · ${esc(a.detail)}` : ''}"><b>${esc(a.actorName)}</b>${a.detail ? `<span>${esc(a.detail)}</span>` : ''}</div><time datetime="${esc(a.timestamp)}" title="${esc(stamp(a.timestamp))}">${esc(ago(a.timestamp))}</time></div>`;
    }).join('')}</div>`;
  }

  function setRoster(r) {
    if (!r) return;
    ui.roster = { members: r.members || ui.roster?.members || [], audit: r.audit || ui.roster?.audit || [], stats: r.stats || ui.roster?.stats || {}, minPasswordLength: r.minPasswordLength || state.minPasswordLength };
    ui.rosterAt = Date.now();
    const meRow = ui.roster.members.find((m) => m.id === state.member?.id);
    if (meRow) state.member = { ...state.member, ...meRow };
    if (typeof r.serverUnlocks === 'boolean') applyServerUnlocks(r.serverUnlocks);
    updateAdminData();
  }
  async function loadRoster({ quiet = false } = {}) {
    if (!isAdmin()) return;
    try { setRoster(await api('/api/auth/roster')); } catch (e) { await adminFailed(e, quiet); }
  }
  async function adminFailed(e, quiet = false) {
    if (e.status === 401 || e.status === 403) { await refreshStatus().catch(() => {}); if (!quiet) toast('Your admin access changed — refreshed your account.', 'warn'); return; }
    if (!quiet) toast(e.message, 'err');
  }
  function startPoll() {
    stopPoll();
    ui.pollT = setInterval(() => {
      if (!setOv || setOv.hidden || ui.tab !== 'admin' || !isAdmin()) return stopPoll();
      loadRoster({ quiet: true });
    }, POLL_MS);
  }
  function stopPoll() { if (ui.pollT) { clearInterval(ui.pollT); ui.pollT = 0; } }

  async function adminAction(btn, label, fn, okMsg) {
    try {
      const r = await busy(btn, label, fn);
      if (r) setRoster(r);
      if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg, 'ok');
      return r;
    } catch (e) { await adminFailed(e); return null; }
  }
  const memberById = (id) => ui.roster?.members?.find((m) => m.id === id);

  // ───────────────────────── pane events ─────────────────────────
  function onPaneInput(e) {
    const f = e.target.closest('form');
    if (!f) return;
    if (f.dataset.form === 'setup') {
      const pw = f.querySelector('[name="password"]').value, cf = f.querySelector('[name="confirm"]').value;
      f.querySelector('[data-ck="len"]').classList.toggle('ok', pw.length >= state.minPasswordLength);
      f.querySelector('[data-ck="match"]').classList.toggle('ok', pw.length > 0 && pw === cf);
    } else if (f.dataset.form === 'invite') {
      if (e.target.name === 'name') ui.invite.name = e.target.value;
      else if (e.target.name === 'password') ui.invite.password = e.target.value;
      else if (e.target.name === 'requirePasskey') ui.invite.requirePasskey = e.target.checked;
    }
    if (f.querySelector('.ac-err')?.textContent) setErr(f, '');
  }

  async function onPaneSubmit(e) {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    setErr(f, '');
    const btn = f.querySelector('[type="submit"]');
    const kind = f.dataset.form;
    try {
      if (kind === 'setup') {
        const name = val(f, 'name');
        const password = f.querySelector('[name="password"]').value, confirmPassword = f.querySelector('[name="confirm"]').value;
        if (name.length < 2) throw new Error('Pick a display name with at least 2 characters.');
        if (password.length < state.minPasswordLength) throw new Error(`Your backup password needs at least ${state.minPasswordLength} characters.`);
        if (password !== confirmPassword) throw new Error("Those two passwords don't match yet.");
        await busy(btn, 'CLAIMING ARENA…', () => claimAdmin({ name, password, confirmPassword }));
      } else if (kind === 'heal') {
        const name = val(f, 'name');
        if (name.length < 2) throw new Error('Pick a display name with at least 2 characters.');
        if (f.dataset.claim !== '1' && !state.initialized) {
          const go = await confirmDlg({
            tone: 'org', icon: I.alert, title: 'Skip claiming admin?',
            message: `<p>Nobody has claimed this arena yet. If you're the host, claim admin first — once a player account exists, admin can't be claimed from here.</p><p class="ac-fine">Just here to play? Go right ahead.</p>`,
            confirmText: 'UPGRADE AS PLAYER', cancelText: 'GO BACK',
          });
          if (!go) return;
        }
        await busy(btn, 'WAITING FOR YOUR DEVICE…', () => healUp({ name, label: val(f, 'label') || detectDevice() }));
      } else if (kind === 'login-pw') {
        const pw = f.querySelector('[name="password"]').value;
        if (!pw) throw new Error('Enter your password or one-time invite code.');
        await busy(btn, 'SIGNING IN…', () => signInPassword(pw));
      } else if (kind === 'rename') {
        const name = val(f, 'name');
        if (name.length < 2) throw new Error('Callsigns need at least 2 characters.');
        await busy(btn, 'SAVING…', async () => {
          await pushProfile();
          const r = await api('/api/auth/me', { method: 'PUT', body: { name } });
          state.member = r.member || state.member;
          if (r.profile) { state.profile = r.profile; apply(r.profile); }
          ui.editingName = false;
          afterStateChange();
          toast(`Callsign updated to ${state.member.name}.`, 'ok');
        });
      } else if (kind === 'add-key') {
        await busy(btn, 'WAITING…', () => addPasskey(val(f, 'label') || detectDevice()));
      } else if (kind === 'self-pw') {
        const password = f.querySelector('[name="password"]').value, confirmPassword = f.querySelector('[name="confirm"]').value;
        if (password.length < state.minPasswordLength) throw new Error(`Use at least ${state.minPasswordLength} characters.`);
        if (password !== confirmPassword) throw new Error("Those two passwords don't match yet.");
        const yes = await confirmDlg({ tone: 'vio', icon: I.lock, title: 'Save new backup password?', message: '<p>You\'ll be signed out on every device — <b>including this one</b> — and sign in again with the new password.</p>', confirmText: 'SAVE PASSWORD' });
        if (!yes) return;
        const id = state.member?.id;
        await busy(btn, 'SAVING…', async () => {
          await pushProfile();
          await api(`/api/auth/members/${encodeURIComponent(id)}/reset-password`, { method: 'POST', body: { password, confirmPassword } });
        });
        ui.pwOpen = false;
        await refreshStatus({ hydrate: true }).catch(() => {});
        toast('Password saved. Sign in again with your new password.', 'info', 5200);
      } else if (kind === 'invite') {
        const name = val(f, 'name'), password = val(f, 'password'), role = ui.invite.role;
        const requirePasskey = role === 'Member' || !!f.querySelector('[name="requirePasskey"]')?.checked;
        if (name.length < 2) throw new Error('Give the new player a name with at least 2 characters.');
        if (password.length < state.minPasswordLength) throw new Error(`The one-time password needs at least ${state.minPasswordLength} characters — tap GENERATE for a fresh one.`);
        const r = await busy(btn, 'CREATING…', () => api('/api/auth/members', { method: 'POST', body: { name, role, password, confirmPassword: password, requirePasskey } }));
        if (!r) return;
        const display = r.member?.name || name;
        ui.secret = {
          title: `${display} is ready to play`, name: display, password, role, requirePasskey,
          note: role === 'Member' || requirePasskey ? 'One-time code · they sign in once, then create a passkey' : 'Share privately · they can add passkeys after signing in',
        };
        ui.invite = { name: '', role, password: genTempPassword(), requirePasskey: false };
        f.querySelector('[name="name"]').value = '';
        f.querySelector('[name="password"]').value = ui.invite.password;
        const rp = f.querySelector('[name="requirePasskey"]'); if (rp) rp.checked = false;
        ui.inviteOpen = false; paintInvite();
        setRoster(r);
        toast(`Account created for ${display}.`, 'ok');
        aHost('secret')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    } catch (err) {
      if (kind === 'invite' && (err.status === 401 || err.status === 403)) await adminFailed(err);
      if (f.isConnected) setErr(f, err.message); else toast(err.message, 'err');
    }
  }

  async function onPaneClick(e) {
    const b = e.target.closest('[data-ac]');
    if (!b || !bodyEl.contains(b) || b.disabled) return;
    const a = b.dataset.ac, id = b.dataset.id;
    try {
      switch (a) {
        case 'retry': await busy(b, 'CONNECTING…', () => retryBoot(false)); break;
        case 'login-passkey': await busy(b, 'WAITING FOR YOUR DEVICE…', signInPasskey); break;
        case 'logout': await busy(b, 'SIGNING OUT…', signOut); break;
        case 'rename': ui.editingName = true; renderAccount(); panes.account.querySelector('[data-form="rename"] input')?.select(); break;
        case 'rename-cancel': ui.editingName = false; renderAccount(); break;
        case 'add-key-toggle':
          ui.addingKey = !ui.addingKey; renderAccount();
          if (ui.addingKey) panes.account.querySelector('[data-form="add-key"] input')?.select();
          else panes.account.querySelector('[data-ac="add-key-toggle"]')?.focus();
          break;
        case 'pw-toggle':
          ui.pwOpen = !ui.pwOpen; renderAccount();
          if (ui.pwOpen) panes.account.querySelector('[data-form="self-pw"] input')?.focus();
          else panes.account.querySelector('[data-ac="pw-toggle"]')?.focus();
          break;
        case 'guest-mode': {
          const mode = b.dataset.mode;
          ui.guestMode = mode;
          const sec = b.closest('.ac-sec');
          sec?.querySelectorAll('[data-ac="guest-mode"]').forEach((x) => { const on = x.dataset.mode === mode; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', String(on)); });
          sec?.querySelectorAll('[data-gpanel]').forEach((p) => { p.hidden = p.dataset.gpanel !== mode; });
          break;
        }
        case 'inv-toggle':
          ui.inviteOpen = !ui.inviteOpen; paintInvite();
          if (ui.inviteOpen) panes.admin.querySelector('[data-form="invite"] [name="name"]')?.focus();
          break;
        case 'goto-admin': setTab('admin'); break;
        case 'finish-enroll': closeEnrollment(); openEnrollment(); break;
        case 'rm-key': {
          const keys = state.member?.passkeys || [];
          const last = keys.length === 1 && !state.member?.passwordEnabled;
          if (last) {
            await notice({ tone: 'org', icon: I.alert, title: "That's your only way in", message: `<p>"${esc(b.dataset.label)}" is the only way to sign in to this account. Add another passkey first, then you can remove this one.</p>` });
            break;
          }
          const yes = await confirmDlg({ tone: 'danger', icon: I.trash, title: 'Remove this passkey?', message: `<p><b>${esc(b.dataset.label)}</b> won't be able to sign in to your account anymore. You can always add it again later.</p>`, confirmText: 'REMOVE PASSKEY' });
          if (!yes) break;
          const r = await busy(b, 'REMOVING…', () => api(`/api/auth/passkey/${encodeURIComponent(id)}`, { method: 'DELETE' }));
          if (r?.member) state.member = r.member;
          afterStateChange();
          toast(`Removed "${b.dataset.label}".`, 'ok');
          break;
        }
        case 'adm-refresh': await busy(b, '', () => loadRoster()); break;
        case 'arena-unlocks': {
          const enabled = !state.serverUnlocks;
          await adminAction(b, 'SAVING…', () => api('/api/admin/arena/server-unlocks', { method: 'POST', body: { enabled } }),
            enabled ? 'Everything is unlocked for this server session.' : 'Server unlocks ended. Personal rewards are unchanged.');
          break;
        }
        case 'inv-role': ui.invite.role = b.dataset.role === 'Administrator' ? 'Administrator' : 'Member'; paintInviteRole(); break;
        case 'inv-gen': {
          const inp = b.closest('form').querySelector('[name="password"]');
          ui.invite.password = inp.value = genTempPassword();
          inp.classList.remove('flash'); void inp.offsetWidth; inp.classList.add('flash');
          break;
        }
        case 'inv-copy': {
          const pw = b.closest('form').querySelector('[name="password"]').value.trim();
          if (!pw) { toast('Generate a password first.', 'warn'); break; }
          const ok = await copyText(pw);
          toast(ok ? 'Password copied to clipboard.' : "Couldn't copy — select the password and copy it manually.", ok ? 'ok' : 'warn');
          break;
        }
        case 'copy': {
          const ok = await copyText(b.dataset.copy || '');
          toast(ok ? 'Copied to clipboard.' : "Couldn't copy — select it and copy it manually.", ok ? 'ok' : 'warn');
          break;
        }
        case 'copy-invite': {
          if (!ui.secret) break;
          const ok = await copyText(inviteMessage(ui.secret));
          toast(ok ? 'Invite message copied — paste it to your player.' : "Couldn't copy the invite message.", ok ? 'ok' : 'warn');
          break;
        }
        case 'secret-x': ui.secret = null; updateAdminData(); break;
        case 'm-reset': {
          const m = memberById(id); if (!m) break;
          const self = m.id === state.member?.id;
          const isMem = m.role !== 'Administrator';
          const pw = await dialog({
            tone: 'vio', icon: I.lock,
            title: isMem ? `Reset sign-in for ${m.name}?` : `Change password for ${m.name}`,
            message: isMem
              ? `<p>This clears <b>${esc(m.name)}</b>'s passkeys and signs them out everywhere. Share the new one-time password — they'll use it once, then create a fresh passkey.</p>`
              : `<p>Set a new backup password for <b>${esc(m.name)}</b>. They'll be signed out on every device${self ? ' — <b>including you, right here</b>' : ''} and use this password next time.</p>`,
            input: { label: isMem ? 'NEW ONE-TIME PASSWORD' : 'NEW PASSWORD', value: genTempPassword(), minLength: state.minPasswordLength, generate: true, mono: true },
            confirmText: isMem ? 'RESET SIGN-IN' : 'CHANGE PASSWORD',
          });
          if (!pw) break;
          const r = await adminAction(b, 'SAVING…', () => api(`/api/auth/members/${encodeURIComponent(id)}/reset-password`, { method: 'POST', body: { password: pw, confirmPassword: pw } }));
          if (!r) break;
          if (self) {
            await refreshStatus({ hydrate: true }).catch(() => {});
            toast('Password changed. Sign in again with your new password.', 'info', 5200);
            break;
          }
          ui.secret = { title: isMem ? `${m.name}'s sign-in was reset` : `New password for ${m.name}`, name: m.name, password: pw, role: m.role, requirePasskey: isMem, note: isMem ? 'One-time code · they sign in once, then create a new passkey' : 'Share this password privately' };
          updateAdminData();
          toast(isMem ? `${m.name} can now sign in with the new one-time password.` : `Password updated for ${m.name}.`, 'ok');
          break;
        }
        case 'm-unlocks': {
          const m = memberById(id); if (!m) break;
          const next = b.dataset.granted === '1';
          const self = id === state.member?.id;
          const r = await adminAction(b, 'SAVING…', () => api(`/api/auth/members/${encodeURIComponent(id)}/unlocks`, { method: 'POST', body: { granted: next } }), `${next ? 'Granted all unlocks to' : 'Revoked all unlocks from'} ${m.name}.`);
          if (r && self) await refreshStatus({ hydrate: true }).catch(() => {});
          break;
        }
        case 'm-role': {
          const m = memberById(id); if (!m) break;
          const toAdmin = b.dataset.role === 'Administrator';
          const yes = await confirmDlg({
            tone: toAdmin ? 'gold' : 'cyan', icon: toAdmin ? I.crown : I.user,
            title: toAdmin ? `Make ${m.name} an admin?` : `Make ${m.name} a member?`,
            message: toAdmin ? `<p>Admins can invite and remove players, reset sign-ins and use the arena controls.</p>` : `<p><b>${esc(m.name)}</b> will lose access to the admin console.</p>`,
            confirmText: toAdmin ? 'MAKE ADMIN' : 'MAKE MEMBER',
          });
          if (!yes) break;
          await adminAction(b, 'SAVING…', () => api(`/api/auth/members/${encodeURIComponent(id)}/role`, { method: 'POST', body: { role: b.dataset.role } }), `${m.name} is now ${toAdmin ? 'an Administrator' : 'a Member'}.`);
          break;
        }
        case 'm-active': {
          const m = memberById(id); if (!m) break;
          const enable = b.dataset.active === '1';
          if (!enable) {
            const yes = await confirmDlg({ tone: 'org', icon: I.power, title: `Disable ${m.name}?`, message: `<p>They'll be signed out everywhere and can't sign in until you enable them again. Their progress is kept safe.</p>`, confirmText: 'DISABLE ACCOUNT' });
            if (!yes) break;
          }
          await adminAction(b, enable ? 'ENABLING…' : 'DISABLING…', () => api(`/api/auth/members/${encodeURIComponent(id)}/active`, { method: 'POST', body: { active: enable } }), `${m.name} is ${enable ? 'enabled' : 'disabled'}.`);
          break;
        }
        case 'm-del': {
          const m = memberById(id); if (!m) break;
          const yes = await confirmDlg({ tone: 'danger', icon: I.trash, title: `Remove ${m.name}?`, message: `<p>This permanently deletes <b>${esc(m.name)}</b>'s account, passkeys and saved progress. This can't be undone.</p>`, confirmText: 'REMOVE ACCOUNT' });
          if (!yes) break;
          await adminAction(b, 'REMOVING…', () => api(`/api/auth/members/${encodeURIComponent(id)}`, { method: 'DELETE' }), `${m.name} was removed.`);
          break;
        }
        case 'arena-boards': {
          const yes = await confirmDlg({ tone: 'danger', icon: I.trophy, title: 'Reset arcade leaderboards?', message: '<p>Every Skill Arcade high score goes back to the default board for everyone. This can\'t be undone.</p>', confirmText: 'RESET LEADERBOARDS' });
          if (!yes) break;
          await adminAction(b, 'RESETTING…', () => api('/api/admin/arena/reset-boards', { method: 'POST', body: {} }), 'Arcade leaderboards reset.');
          break;
        }
        case 'arena-rooms': {
          const n = ui.roster?.stats?.liveRooms;
          const yes = await confirmDlg({ tone: 'danger', icon: I.door, title: 'Close all LAN rooms?', message: `<p>${Number.isFinite(n) ? `<b>${n} room${n === 1 ? '' : 's'}</b> will close. ` : ''}Every online lobby and match in progress ends, and players return to the menu.</p>`, confirmText: 'CLOSE ROOMS' });
          if (!yes) break;
          await adminAction(b, 'CLOSING…', () => api('/api/admin/arena/close-rooms', { method: 'POST', body: {} }), (r) => `Closed ${r?.closed ?? 0} LAN room${r?.closed === 1 ? '' : 's'}.`);
          break;
        }
        default: break;
      }
    } catch (err) {
      const f = b.closest('form');
      if (f && f.isConnected) setErr(f, err.message); else toast(err.message, 'err');
    }
  }

  // ───────────────────────── Home account pill ─────────────────────────
  function pillView() {
    const name = callsign();
    if (!state.booted) return { kind: 'load', name, chip: `<span class="ac-pchip load"><span class="ac-spin"></span></span>`, title: 'Loading your account…' };
    if (state.offline) return { kind: 'guest', name, chip: `<span class="ac-pchip mut">LOCAL</span>`, title: 'Offline — progress saved on this device' };
    if (!state.authenticated) return { kind: 'guest', name, chip: `<span class="ac-pchip guest">GUEST</span><span class="ac-save">SAVE</span>`, title: 'Guest profile — tap to save your progress with a passkey' };
    if (state.mustEnrollPasskey) return { kind: avClass(state.member?.role), name, chip: `<span class="ac-pchip org">${I.alert}SETUP</span>`, title: 'Finish setting up your passkey' };
    if (state.member?.role === 'Administrator') return { kind: 'adm', name, chip: '', title: 'Account & arena settings' };
    return { kind: 'mem', name, chip: '', title: 'Account settings' };
  }
  function updatePills() {
    if (!pills.size) return;
    const v = pillView();
    for (const w of pills) {
      if (!w.isConnected) { pills.delete(w); continue; }
      const p = w.querySelector('.ac-pill');
      p.className = `ac-pill ${v.kind}`;
      p.title = v.title;
      p.setAttribute('aria-label', `${v.name} — ${v.title}`);
      w.querySelector('.ac-pname').textContent = v.name;
      w.querySelector('.ac-pchips').innerHTML = v.chip;
    }
  }
  function mountHomePill(container) {
    if (!container) return null;
    const w = document.createElement('div');
    w.className = 'acx ac-pillwrap';
    w.innerHTML = `<button type="button" class="ac-pill"><span class="ac-pico">${I.user}</span><span class="ac-pname"></span><span class="ac-pchips"></span></button>`;
    w.querySelector('.ac-pill').addEventListener('click', () => openTab('account'));
    container.append(w);
    pills.add(w);
    updatePills();
    return w;
  }

  buildSettings();

  return {
    boot,
    syncProfile,
    flushProfile,
    refresh: (o) => refreshStatus(o),
    setTab,
    setAvatar,
    onSettingsOpen,
    mountHomePill,
    openEnrollment,
    toast,
    confirm: confirmDlg,
    openAccount: () => openTab('account'),
    isSignedIn: () => Boolean(state.authenticated && state.member),
    getState: snapshot,
    get state() { return snapshot(); },
  };
}
