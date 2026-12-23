// Vyro Disc League Account, Guest Cookie, WebAuthn Passkey & Admin System
// Follows the Yosemite auth architecture (scrypt backup/temp passwords, @simplewebauthn/server passkeys,
// HttpOnly SameSite=Lax sessions, mandatory passkey onboarding for invited members, full admin roster & audit log),
// extended with seamless Guest Cookie persistence and one-tap Guest -> Passkey Account "heal-up".
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { decodeLook } from '../game/athlete-profile.js';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';

const SESSION_COOKIE = 'll_session';
const GUEST_COOKIE = 'll_guest';
const MAX_PASSKEYS = 2;
const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const GUEST_TTL_MS = 180 * 24 * 60 * 60 * 1000; // 180 days
const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_CHALLENGES = 500;
const MAX_SESSIONS_PER_MEMBER = 10;
const MAX_RATE_KEYS = 2000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;
const MAX_SIGNUPS_PER_WINDOW = 30;
const MAX_BODY_BYTES = 128 * 1024;
// TRUST_PROXY=1 trusts a loopback proxy; TRUST_PROXY=private also trusts private-network peers (a reverse proxy on another host or Docker bridge)
const TRUST_PROXY_MODE = process.env.TRUST_PROXY || '0';
const TRUST_PROXY = TRUST_PROXY_MODE === '1' || TRUST_PROXY_MODE === 'private';
const SETUP_FROM_LAN = process.env.LL_SETUP_FROM_LAN === '1';
const isPrivateAddr = (addr) => {
  const ip = String(addr || '').replace(/^::ffff:/, '');
  if (ip === '127.0.0.1' || ip === '::1' || ip.startsWith('10.') || ip.startsWith('192.168.')) return true;
  const m = /^172\.(\d+)\./.exec(ip);
  return Boolean(m && Number(m[1]) >= 16 && Number(m[1]) <= 31);
};
const PUBLIC_ORIGIN = (process.env.PUBLIC_ORIGIN || '').trim().replace(/\/+$/, '');
const ENV_RP_ID = (process.env.WEBAUTHN_RP_ID || '').trim().toLowerCase();
const REQUIRE_UV = process.env.WEBAUTHN_UV === 'required';
const UV_PREF = REQUIRE_UV ? 'required' : 'preferred';

const scryptAsync = (password, salt, keylen) =>
  new Promise((resolve, reject) => crypto.scrypt(password, salt, keylen, (err, key) => (err ? reject(err) : resolve(key))));

export function createAuthSystem({ dataDir, arenaAdmin = {} }) {
  const AUTH_FILE = path.join(dataDir, 'auth.json');
  const pendingChallenges = new Map();
  const failedAttempts = new Map();
  let cachedStore = null;
  let serverUnlocks = false;
  let reportedStoreFailure = false;
  let lastFailedAuditAt = 0;

  const ensureDir = () => fs.mkdirSync(dataDir, { recursive: true });
  const emptyStore = () => ({ members: [], guests: {}, sessions: [], audit: [] });
  const localSetup = (req) => {
    if (['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'cf-connecting-ip'].some((k) => k in req.headers)) return false;
    // LL_SETUP_FROM_LAN lets a container's admin be claimed from the home network (its loopback is unreachable); proxied/public requests still carry forwarding headers
    if (SETUP_FROM_LAN) return isPrivateAddr(req.socket?.remoteAddress);
    return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket?.remoteAddress)
      && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host || '');
  };
  const setupHint = 'Open localhost on the server PC to set up the first account before inviting friends.';

  function loadStore() {
    if (cachedStore) return cachedStore;
    ensureDir();
    try {
      const raw = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
      if (!Array.isArray(raw?.members) || raw.members.some(m => !m || typeof m.id !== 'string')
          || (raw.sessions !== undefined && (!Array.isArray(raw.sessions) || raw.sessions.some(s => !s || typeof s.tokenHash !== 'string')))
          || (raw.guests !== undefined && (!raw.guests || typeof raw.guests !== 'object' || Array.isArray(raw.guests)))
          || (raw.audit !== undefined && !Array.isArray(raw.audit))) throw new Error('Invalid account store structure');
      cachedStore = {
        members: Array.isArray(raw.members) ? raw.members : [],
        guests: raw.guests && typeof raw.guests === 'object' && !Array.isArray(raw.guests) ? raw.guests : {},
        sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
        audit: Array.isArray(raw.audit) ? raw.audit : [],
      };
      return cachedStore;
    } catch (err) {
      if (err.code === 'ENOENT') return (cachedStore = emptyStore());
      if (!reportedStoreFailure) {
        reportedStoreFailure = true;
        console.error('Account store unreadable or malformed. Original left untouched; restore a known-good backup.');
      }
      const e = new Error('Account store is temporarily unavailable.');
      e.status = 503;
      throw e;
    }
  }

  function saveStore(store) {
    ensureDir();
    const now = Date.now();
    store.sessions = store.sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
    store.audit = store.audit.slice(0, 200);
    // Prune stale guests (> 180 days) and cap guest count
    const gEntries = Object.entries(store.guests || {})
      .filter(([, g]) => g && now - new Date(g.lastSeenAt || g.createdAt || 0).getTime() < GUEST_TTL_MS)
      .sort((a, b) => new Date(b[1].lastSeenAt || 0).getTime() - new Date(a[1].lastSeenAt || 0).getTime())
      .slice(0, 2000);
    store.guests = Object.fromEntries(gEntries);
    const tmp = `${AUTH_FILE}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    const payload = JSON.stringify(store, null, 2);
    try {
      fs.writeFileSync(tmp, payload, 'utf8');
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          fs.renameSync(tmp, AUTH_FILE);
          cachedStore = store;
          return;
        } catch (err) {
          if (attempt === 3 || (err?.code !== 'EPERM' && err?.code !== 'EBUSY')) throw err;
        }
      }
    } catch (err) {
      cachedStore = null;
      try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch { /* ignore */ }
      throw err;
    }
  }

  async function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = (await scryptAsync(password, salt, 64)).toString('hex');
    return `scrypt$${salt}$${derived}`;
  }

  async function verifyPassword(password, storedHash) {
    if (!storedHash || !password) return false;
    const parts = String(storedHash).split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, hex] = parts;
    const derived = await scryptAsync(password, salt, 64);
    const expected = Buffer.from(hex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

  function parseCookies(req) {
    const header = req.headers?.cookie || '';
    const out = {};
    for (const part of header.split(';')) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k) {
        try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
      }
    }
    return out;
  }

  function appendSetCookie(res, cookieStr) {
    const prev = res.getHeader('Set-Cookie');
    if (!prev) res.setHeader('Set-Cookie', [cookieStr]);
    else if (Array.isArray(prev)) res.setHeader('Set-Cookie', [...prev, cookieStr]);
    else res.setHeader('Set-Cookie', [String(prev), cookieStr]);
  }

  function isTrustedProxy(req) {
    if (!TRUST_PROXY) return false;
    const addr = String(req.socket?.remoteAddress || '');
    if (TRUST_PROXY_MODE === 'private') return isPrivateAddr(addr);
    return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
  }

  function getOriginAndRpId(req) {
    // Direct LAN visits (no proxy headers) use their own http address so the origin check and non-Secure cookies work there too
    if (PUBLIC_ORIGIN && !(SETUP_FROM_LAN && localSetup(req))) {
      try {
        const u = new URL(PUBLIC_ORIGIN);
        return { origin: u.origin, rpID: ENV_RP_ID || u.hostname.toLowerCase(), isHttps: u.protocol === 'https:' };
      } catch { /* fall through */ }
    }
    const trust = isTrustedProxy(req);
    const rawProto = trust && req.headers['x-forwarded-proto']
      ? String(req.headers['x-forwarded-proto']).split(',')[0].trim().toLowerCase()
      : (req.socket?.encrypted ? 'https' : 'http');
    const proto = rawProto === 'https' ? 'https' : 'http';
    const rawHost = (trust && req.headers['x-forwarded-host']
      ? String(req.headers['x-forwarded-host'])
      : String(req.headers.host || 'localhost:5177')).split(',')[0].trim();
    try {
      const u = new URL(`${proto}://${rawHost}`);
      const rpID = ENV_RP_ID || u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
      return { origin: u.origin, rpID, isHttps: proto === 'https' };
    } catch {
      return { origin: `${proto}://localhost:5177`, rpID: ENV_RP_ID || 'localhost', isHttps: proto === 'https' };
    }
  }

  // Behind a trusted proxy use the right-most X-Forwarded-For hop (appended by the proxy itself);
  // the left-most entries are client-supplied and must never be used as a rate-limit key.
  function getClientKey(req) {
    if (isTrustedProxy(req)) {
      const hops = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
      if (hops.length) return hops[hops.length - 1];
    }
    return req.socket?.remoteAddress || 'local';
  }

  const signupHits = new Map();
  function allowSignupAttempt(clientKey) {
    const now = Date.now();
    if (signupHits.size >= MAX_RATE_KEYS) signupHits.clear();
    const list = (signupHits.get(clientKey) || []).filter((t) => now - t < RATE_WINDOW_MS);
    if (list.length >= MAX_SIGNUPS_PER_WINDOW) { signupHits.set(clientKey, list); return false; }
    list.push(now);
    signupHits.set(clientKey, list);
    return true;
  }

  function checkRateLimit(clientKey) {
    const now = Date.now();
    const list = (failedAttempts.get(clientKey) || []).filter((t) => now - t < RATE_WINDOW_MS);
    if (list.length) failedAttempts.set(clientKey, list);
    else failedAttempts.delete(clientKey);
    return list.length < MAX_FAILED_ATTEMPTS;
  }

  function recordFailure(clientKey) {
    const now = Date.now();
    if (failedAttempts.size >= MAX_RATE_KEYS && !failedAttempts.has(clientKey)) {
      for (const [k, arr] of failedAttempts.entries()) {
        const kept = arr.filter((t) => now - t < RATE_WINDOW_MS);
        if (!kept.length) failedAttempts.delete(k);
        else failedAttempts.set(k, kept);
        if (failedAttempts.size < MAX_RATE_KEYS) break;
      }
      if (failedAttempts.size >= MAX_RATE_KEYS) {
        const first = failedAttempts.keys().next().value;
        if (first !== undefined) failedAttempts.delete(first);
      }
    }
    const list = (failedAttempts.get(clientKey) || []).filter((t) => now - t < RATE_WINDOW_MS);
    list.push(now);
    failedAttempts.set(clientKey, list);
  }

  function recordAudit(store, action, actorName, detail = '') {
    if (action === 'sign-in-failed') {
      const now = Date.now();
      // Throttle failed sign-in audit entries so brute-force traffic cannot wipe admin security history
      if (now - lastFailedAuditAt < 3000) return false;
      lastFailedAuditAt = now;
    }
    store.audit.unshift({
      id: 'aud-' + crypto.randomBytes(4).toString('hex'),
      timestamp: new Date().toISOString(),
      action,
      actorName: actorName || 'System',
      detail: String(detail || '').slice(0, 200),
    });
    return true;
  }

  function cleanName(raw) {
    const name = String(raw || '').replace(/[<>"'`]/g, '').trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 32) throw new Error('Display name must be 2–32 characters.');
    return name;
  }

  async function validateNewPassword(password, confirm, store, ignoreMemberId = null) {
    const pw = String(password || '');
    const cf = String(confirm ?? password ?? '');
    if (pw.length < MIN_PASSWORD_LENGTH) throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    if (pw.length > MAX_PASSWORD_LENGTH) throw new Error('Password is too long.');
    if (pw !== cf) throw new Error('The two passwords do not match.');
    for (const m of store.members) {
      if (m.id === ignoreMemberId) continue;
      if (m.passwordEnabled && m.passwordHash && await verifyPassword(pw, m.passwordHash)) {
        throw new Error('That password is already used by another account. Pick a unique password.');
      }
    }
    return pw;
  }

  function createSession(store, member, req, res) {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const now = Date.now();
    const expiresAt = new Date(now + SESSION_TTL_MS).toISOString();
    // Enforce per-member session cap (keep most recent MAX_SESSIONS_PER_MEMBER - 1)
    const mine = store.sessions.filter((s) => s.memberId === member.id && new Date(s.expiresAt).getTime() > now);
    if (mine.length >= MAX_SESSIONS_PER_MEMBER) {
      const drop = new Set(mine.slice(0, mine.length - (MAX_SESSIONS_PER_MEMBER - 1)).map((s) => s.tokenHash));
      store.sessions = store.sessions.filter((s) => !drop.has(s.tokenHash));
    }
    store.sessions.push({
      tokenHash: hashToken(rawToken),
      memberId: member.id,
      createdAt: new Date(now).toISOString(),
      expiresAt,
    });
    member.lastSignInAt = new Date(now).toISOString();
    const { isHttps } = getOriginAndRpId(req);
    const parts = [
      `${SESSION_COOKIE}=${encodeURIComponent(rawToken)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    ];
    if (isHttps) parts.push('Secure');
    appendSetCookie(res, parts.join('; '));
    return rawToken;
  }

  function clearSessionCookie(req, res) {
    const { isHttps } = getOriginAndRpId(req);
    const parts = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
    if (isHttps) parts.push('Secure');
    appendSetCookie(res, parts.join('; '));
  }

  function ensureGuestCookie(store, req, res, { persist = false } = {}) {
    const cookies = parseCookies(req);
    const cookieGid = cookies[GUEST_COOKIE];
    const validFmt = typeof cookieGid === 'string' && /^gst-[a-f0-9]{16,32}$/.test(cookieGid);
    // Only reuse a cookie ID that already exists in our store (or if valid & transient on read); mint fresh if unknown on persist
    let gid = validFmt && store.guests[cookieGid] ? cookieGid : null;
    if (!gid) {
      gid = validFmt && !persist ? cookieGid : ('gst-' + crypto.randomBytes(12).toString('hex'));
      const { isHttps } = getOriginAndRpId(req);
      const parts = [
        `${GUEST_COOKIE}=${encodeURIComponent(gid)}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        `Max-Age=${Math.floor(GUEST_TTL_MS / 1000)}`,
      ];
      if (isHttps) parts.push('Secure');
      appendSetCookie(res, parts.join('; '));
    }
    const nowIso = new Date().toISOString();
    if (store.guests[gid]) {
      store.guests[gid].lastSeenAt = nowIso;
      return store.guests[gid];
    }
    if (!persist) {
      return { id: gid, createdAt: nowIso, lastSeenAt: nowIso, profile: {} };
    }
    store.guests[gid] = { id: gid, createdAt: nowIso, lastSeenAt: nowIso, profile: {} };
    return store.guests[gid];
  }

  function revokeMemberSessions(store, memberId) {
    store.sessions = store.sessions.filter((s) => s.memberId !== memberId);
  }

  function getAuth(req, store = null) {
    const s = store || loadStore();
    const cookies = parseCookies(req);
    const token = cookies[SESSION_COOKIE];
    if (!token) return null;
    const th = hashToken(token);
    const now = Date.now();
    const session = s.sessions.find((sess) => sess.tokenHash === th && new Date(sess.expiresAt).getTime() > now);
    if (!session) return null;
    const member = s.members.find((m) => m.id === session.memberId && m.active);
    if (!member) return null;
    return { member, session, store: s };
  }

  function sanitizeProfile(raw, { allowFreePlay = false } = {}) {
    if (!raw || typeof raw !== 'object') return {};
    const out = {};
    if (typeof raw.name === 'string') {
      const nm = raw.name.trim().replace(/[^\w .\-!?]/g, '').slice(0, 24);
      if (nm) out.name = nm;
    }
    if (raw.settings && typeof raw.settings === 'object') {
      const s = raw.settings;
      out.settings = {};
      if (s.audio && typeof s.audio === 'object') {
        out.settings.audio = {
          sfxOn: Boolean(s.audio.sfxOn ?? true),
          sfxVol: Math.max(0, Math.min(1, Number(s.audio.sfxVol ?? 0.2) || 0)),
          sfxTouched: Boolean(s.audio.sfxTouched),
          musOn: Boolean(s.audio.musOn ?? true),
          musVol: Math.max(0, Math.min(1, Number(s.audio.musVol ?? 0.2) || 0)),
          volTouched: Boolean(s.audio.volTouched),
        };
      }
      if (['comp', 'high', 'ultra'].includes(s.gfx)) out.settings.gfx = s.gfx;
      if (['matte', 'satin', 'glass'].includes(s.floor)) out.settings.floor = s.floor;
      if (['compact', 'bar', 'min'].includes(s.hud)) out.settings.hud = s.hud;
      if (['dots', 'brackets', 'rail'].includes(s.aim)) out.settings.aim = s.aim;
      if (typeof s.gpSwap === 'boolean') out.settings.gpSwap = s.gpSwap;
    }
    if (raw.loadout && typeof raw.loadout === 'object') {
      const l = raw.loadout;
      out.loadout = {
        hero: typeof l.hero === 'string' ? l.hero.slice(0, 48) : undefined,
        customLook: decodeLook(l.customLook) ? l.customLook : undefined,
        kits: l.kits && typeof l.kits === 'object' ? Object.fromEntries(Object.entries(l.kits).slice(0, 90).map(([k, v]) => [String(k).slice(0, 48), Math.max(0, Math.min(12, Number(v) | 0))])) : undefined,
        trail: typeof l.trail === 'string' ? l.trail.slice(0, 24) : undefined,
        stunfx: typeof l.stunfx === 'string' ? l.stunfx.slice(0, 24) : undefined,
        charm: typeof l.charm === 'string' ? l.charm.slice(0, 24) : undefined,
        title: typeof l.title === 'string' ? l.title.slice(0, 24) : undefined,
        map: typeof l.map === 'string' ? l.map.slice(0, 24) : undefined,
        target: [10, 20, 30].includes(Number(l.target)) ? Number(l.target) : undefined,
        skill: [-0.35, 0, 0.5, 1, 2].includes(Number(l.skill)) ? Number(l.skill) : undefined,
      };
    }
    if (raw.records && typeof raw.records === 'object') {
      const r = raw.records;
      const num = (v, max = 1e7) => Math.max(0, Math.min(max, Number(v) || 0));
      const strArr = (arr, maxLen = 50, maxStr = 32) => Array.isArray(arr)
        ? [...new Set(arr.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, maxStr)))].slice(0, maxLen)
        : [];
      const countMap = (obj, maxEntries = 90, maxKey = 48) => obj && typeof obj === 'object' && !Array.isArray(obj)
        ? Object.fromEntries(Object.entries(obj).slice(0, maxEntries).map(([k, v]) => [String(k).slice(0, maxKey), num(v, 1e5)]))
        : {};
      out.records = {
        matches: num(r.matches, 1e6),
        wins: num(r.wins, 1e6),
        streak: num(r.streak, 1e5),
        bestStreak: num(r.bestStreak, 1e5),
        xp: num(r.xp, 1e7),
        bestPts: num(r.bestPts, 999),
        longestGoal: +num(r.longestGoal, 200).toFixed(1),
        fastestShot: Math.round(num(r.fastestShot, 200)),
        bestStuns: num(r.bestStuns, 999),
        bestPasses: num(r.bestPasses, 999),
        bestLongs: num(r.bestLongs, 999),
        totPts: num(r.totPts, 1e7),
        totPasses: num(r.totPasses, 1e7),
        totStuns: num(r.totStuns, 1e7),
        totLongs: num(r.totLongs, 1e7),
        labBest9: num(r.labBest9, 1e6),
        labGolds: num(r.labGolds, 1e5),
        labDroneCombo: num(r.labDroneCombo, 1e4),
        mapCounts: countMap(r.mapCounts, 24, 32),
        heroCounts: countMap(r.heroCounts, 90, 48),
        mapsPlayed: strArr(r.mapsPlayed, 24, 24),
        badges: strArr(r.badges, 40, 32),
        freePlay: Boolean(allowFreePlay),
        history: Array.isArray(r.history) ? r.history.slice(0, 30).map((h) => ({
          at: num(h?.at, 1e14),
          won: Boolean(h?.won),
          scoreA: num(h?.scoreA, 999),
          scoreB: num(h?.scoreB, 999),
          map: String(h?.map || 'CLASSIC').slice(0, 24),
          lvl: String(h?.lvl || 'PRO').slice(0, 24),
          hero: String(h?.hero || '').slice(0, 40),
          passes: num(h?.passes, 999),
          stuns: num(h?.stuns, 999),
          fastest: num(h?.fastest, 200),
          longest: +num(h?.longest, 200).toFixed(1),
        })) : [],
      };
    }
    return out;
  }

  function mergeProfiles(base = {}, incoming = {}, { allowFreePlay = false } = {}) {
    const a = sanitizeProfile(base, { allowFreePlay }), b = sanitizeProfile(incoming, { allowFreePlay });
    const out = {
      name: b.name || a.name,
      settings: { ...(a.settings || {}), ...(b.settings || {}) },
      loadout: {
        ...(a.loadout || {}),
        ...(b.loadout || {}),
        kits: { ...(a.loadout?.kits || {}), ...(b.loadout?.kits || {}) },
      },
    };
    if (a.records || b.records) {
      const ra = a.records || {}, rb = b.records || {};
      const badges = [...new Set([...(ra.badges || []), ...(rb.badges || [])])];
      const mapsPlayed = [...new Set([...(ra.mapsPlayed || []), ...(rb.mapsPlayed || [])])];
      const histMap = new Map();
      for (const h of [...(rb.history || []), ...(ra.history || [])]) {
        const key = `${h.at || 0}|${h.scoreA}-${h.scoreB}|${h.map}`;
        if (!histMap.has(key)) histMap.set(key, h);
      }
      const history = [...histMap.values()].sort((x, y) => (y.at || 0) - (x.at || 0)).slice(0, 30);
      const mergeCountMap = (m1 = {}, m2 = {}) => {
        const res = { ...m1 };
        for (const [k, v] of Object.entries(m2)) res[k] = Math.max(res[k] || 0, v || 0);
        return res;
      };
      out.records = {
        matches: Math.max(ra.matches || 0, rb.matches || 0),
        wins: Math.max(ra.wins || 0, rb.wins || 0),
        streak: (rb.matches || 0) >= (ra.matches || 0) ? (rb.streak || 0) : (ra.streak || 0),
        bestStreak: Math.max(ra.bestStreak || 0, rb.bestStreak || 0),
        xp: Math.max(ra.xp || 0, rb.xp || 0),
        bestPts: Math.max(ra.bestPts || 0, rb.bestPts || 0),
        longestGoal: Math.max(ra.longestGoal || 0, rb.longestGoal || 0),
        fastestShot: Math.max(ra.fastestShot || 0, rb.fastestShot || 0),
        bestStuns: Math.max(ra.bestStuns || 0, rb.bestStuns || 0),
        bestPasses: Math.max(ra.bestPasses || 0, rb.bestPasses || 0),
        bestLongs: Math.max(ra.bestLongs || 0, rb.bestLongs || 0),
        totPts: Math.max(ra.totPts || 0, rb.totPts || 0),
        totPasses: Math.max(ra.totPasses || 0, rb.totPasses || 0),
        totStuns: Math.max(ra.totStuns || 0, rb.totStuns || 0),
        totLongs: Math.max(ra.totLongs || 0, rb.totLongs || 0),
        labBest9: Math.max(ra.labBest9 || 0, rb.labBest9 || 0),
        labGolds: Math.max(ra.labGolds || 0, rb.labGolds || 0),
        labDroneCombo: Math.max(ra.labDroneCombo || 0, rb.labDroneCombo || 0),
        mapCounts: mergeCountMap(ra.mapCounts, rb.mapCounts),
        heroCounts: mergeCountMap(ra.heroCounts, rb.heroCounts),
        mapsPlayed,
        badges,
        freePlay: Boolean(allowFreePlay),
        history,
      };
    }
    return out;
  }

  function sanitizeMember(m) {
    return {
      id: m.id,
      name: m.name,
      role: m.role,
      active: m.active,
      passwordEnabled: Boolean(m.passwordEnabled && m.passwordHash),
      passwordResetRequired: Boolean(m.passwordResetRequired),
      passkeyCount: (m.passkeys || []).length,
      passkeys: (m.passkeys || []).map((p) => ({
        id: p.id,
        label: p.label,
        createdAt: p.createdAt,
        lastUsedAt: p.lastUsedAt || null,
      })),
      createdAt: m.createdAt,
      lastSignInAt: m.lastSignInAt || null,
      healedFromGuest: Boolean(m.healedFromGuest),
      allUnlocksGranted: Boolean(m.allUnlocksGranted),
      stats: m.profile?.records ? {
        matches: m.profile.records.matches || 0,
        wins: m.profile.records.wins || 0,
        xp: m.profile.records.xp || 0,
      } : null,
    };
  }

  function pruneChallenges() {
    const now = Date.now();
    for (const [k, v] of pendingChallenges.entries()) {
      if (v.expiresAt <= now) pendingChallenges.delete(k);
    }
    while (pendingChallenges.size >= MAX_CHALLENGES) {
      const oldest = pendingChallenges.keys().next().value;
      if (oldest === undefined) break;
      pendingChallenges.delete(oldest);
    }
  }

  function sendJson(res, status, obj) {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(JSON.stringify(obj));
    return true;
  }

  function checkCsrf(req) {
    const sfs = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    if (sfs && sfs !== 'same-origin' && sfs !== 'none') return false;
    const reqOrigin = req.headers.origin;
    if (reqOrigin) {
      const { origin } = getOriginAndRpId(req);
      if (reqOrigin !== origin) return false;
    }
    const len = Number(req.headers['content-length'] || 0);
    if (len > 0 || req.headers['transfer-encoding']) {
      const ct = String(req.headers['content-type'] || '').toLowerCase();
      if (!ct.startsWith('application/json')) return false;
    }
    return true;
  }

  function readJsonBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) { reject(new Error('Request body too large.')); req.destroy(); return; }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (!chunks.length) return resolve({});
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { reject(new Error('Invalid JSON payload.')); }
      });
      req.on('error', reject);
    });
  }

  function buildRosterPayload(store) {
    const live = typeof arenaAdmin.getStats === 'function' ? arenaAdmin.getStats() : {};
    return {
      members: store.members.map(sanitizeMember),
      serverUnlocks,
      audit: store.audit.slice(0, 50),
      minPasswordLength: MIN_PASSWORD_LENGTH,
      stats: {
        totalMembers: store.members.length,
        activeMembers: store.members.filter((m) => m.active).length,
        totalPasskeys: store.members.reduce((sum, m) => sum + (m.passkeys?.length || 0), 0),
        activeGuests: Object.keys(store.guests || {}).length,
        ...live,
      },
    };
  }

  async function handle(req, res, url) {
    const p = url.pathname;
    if (!p.startsWith('/api/auth') && !p.startsWith('/api/account') && !p.startsWith('/api/admin')) {
      return false;
    }
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD' && !checkCsrf(req)) {
      return sendJson(res, 403, { error: 'Cross-origin request blocked.' });
    }

    try {
      if (p === '/api/account/server-unlocks' && method === 'GET') {
        return sendJson(res, 200, { serverUnlocks });
      }
      // ---- GET /api/auth/status (boot & guest cookie init — read-only, never writes disk for empty guests)
      if (p === '/api/auth/status' && method === 'GET') {
        const store = loadStore();
        const initialized = store.members.length > 0;
        const hasPasskeys = store.members.some((m) => m.active && (m.passkeys || []).length > 0);
        const auth = initialized ? getAuth(req, store) : null;
        if (auth) {
          return sendJson(res, 200, {
            initialized,
            hasPasskeys,
            authenticated: true,
            serverUnlocks,
            mode: 'member',
            mustEnrollPasskey: Boolean(auth.member.passwordResetRequired),
            member: sanitizeMember(auth.member),
            profile: sanitizeProfile(auth.member.profile || {}, { allowFreePlay: Boolean(auth.member.allUnlocksGranted) }),
            minPasswordLength: MIN_PASSWORD_LENGTH,
          });
        }
        const guest = ensureGuestCookie(store, req, res, { persist: false });
        return sendJson(res, 200, {
          initialized,
          hasPasskeys,
          authenticated: false,
          serverUnlocks,
          canSetUp: !initialized && localSetup(req),
          mode: 'guest',
          mustEnrollPasskey: false,
          member: null,
          guestId: guest.id,
          profile: guest.profile || {},
          minPasswordLength: MIN_PASSWORD_LENGTH,
        });
      }

      // ---- GET /api/account/profile & PUT /api/account/profile (Guest OR Member!)
      if (p === '/api/account/profile') {
        if (method === 'GET') {
          const store = loadStore();
          const auth = getAuth(req, store);
          if (auth) {
            const allowFreePlay = Boolean(auth.member.allUnlocksGranted);
            const prof = sanitizeProfile(auth.member.profile || {}, { allowFreePlay });
            return sendJson(res, 200, { mode: 'member', profile: prof });
          }
          const guest = ensureGuestCookie(store, req, res, { persist: false });
          return sendJson(res, 200, { mode: 'guest', guestId: guest.id, profile: sanitizeProfile(guest.profile || {}, { allowFreePlay: false }) });
        }
        if (method === 'PUT') {
          const body = await readJsonBody(req);
          const store = loadStore();
          const auth = getAuth(req, store);
          if (auth) {
            if (auth.member.passwordResetRequired) return sendJson(res, 403, { error: 'Finish setting up your passkey first.' });
            const allowFreePlay = Boolean(auth.member.allUnlocksGranted);
            auth.member.profile = mergeProfiles(auth.member.profile, body?.profile || body, { allowFreePlay });
            saveStore(store);
            return sendJson(res, 200, { ok: true, mode: 'member', profile: auth.member.profile });
          }
          const guest = ensureGuestCookie(store, req, res, { persist: true });
          guest.profile = mergeProfiles(guest.profile, body?.profile || body, { allowFreePlay: false });
          saveStore(store);
          return sendJson(res, 200, { ok: true, mode: 'guest', guestId: guest.id, profile: guest.profile });
        }
      }

      // ---- POST /api/auth/setup (first-time Administrator claim; merges guest profile!)
      if (p === '/api/auth/setup' && method === 'POST') {
        if (!localSetup(req)) return sendJson(res, 403, { error: setupHint });
        const body = await readJsonBody(req);
        const store = loadStore();
        if (store.members.length > 0) return sendJson(res, 409, { error: 'An administrator account already exists.' });
        const name = cleanName(body?.name);
        const password = await validateNewPassword(body?.password, body?.confirmPassword, store);
        const pwHash = await hashPassword(password);
        if (store.members.length > 0) return sendJson(res, 409, { error: 'An account was created while setup was in progress.' });
        const cookies = parseCookies(req);
        const guest = cookies[GUEST_COOKIE] ? store.guests[cookies[GUEST_COOKIE]] : null;
        const mergedProfile = mergeProfiles(guest?.profile || {}, body?.profile || { name });
        mergedProfile.name = name;
        const member = {
          id: 'usr-' + crypto.randomBytes(6).toString('hex'),
          name,
          role: 'Administrator',
          active: true,
          passwordHash: pwHash,
          passwordEnabled: true,
          passwordResetRequired: false,
          passkeys: [],
          healedFromGuest: Boolean(guest),
          profile: mergedProfile,
          createdAt: new Date().toISOString(),
          lastSignInAt: null,
        };
        store.members.push(member);
        if (guest) delete store.guests[guest.id];
        createSession(store, member, req, res);
        recordAudit(store, 'first-admin-created', member.name, 'Initial administrator claimed & guest progress merged');
        saveStore(store);
        return sendJson(res, 201, { member: sanitizeMember(member), profile: member.profile });
      }

      // ---- POST /api/auth/heal/options (One-tap Guest -> Passkey Member heal-up, step 1)
      if (p === '/api/auth/heal/options' && method === 'POST') {
        const body = await readJsonBody(req);
        const store = loadStore();
        if (!store.members.length && !localSetup(req)) return sendJson(res, 403, { error: setupHint });
        if (getAuth(req, store)) return sendJson(res, 409, { error: 'You are already signed in.' });
        if (!allowSignupAttempt(getClientKey(req))) return sendJson(res, 429, { error: 'Too many account attempts. Wait 15 minutes.' });
        pruneChallenges();
        const name = cleanName(body?.name);
        const guest = ensureGuestCookie(store, req, res, { persist: true });
        saveStore(store);
        const tempUserId = 'usr-' + crypto.randomBytes(6).toString('hex');
        const { origin, rpID } = getOriginAndRpId(req);
        const options = await generateRegistrationOptions({
          rpName: 'Vyro Disc League',
          rpID,
          userID: Buffer.from(tempUserId, 'utf8'),
          userName: name,
          userDisplayName: name,
          attestationType: 'none',
          authenticatorSelection: {
            residentKey: 'required',
            requireResidentKey: true,
            userVerification: UV_PREF,
          },
        });
        const ceremonyId = crypto.randomBytes(16).toString('hex');
        pendingChallenges.set(ceremonyId, {
          challenge: options.challenge,
          type: 'heal',
          tempUserId,
          guestId: guest.id,
          name,
          rpID,
          origin,
          expiresAt: Date.now() + CHALLENGE_TTL_MS,
        });
        return sendJson(res, 200, { ceremonyId, options });
      }

      // ---- POST /api/auth/heal/verify (One-tap Guest -> Passkey Member heal-up, step 2)
      if (p === '/api/auth/heal/verify' && method === 'POST') {
        pruneChallenges();
        const body = await readJsonBody(req);
        const { ceremonyId, response, label, profile } = body || {};
        const pending = pendingChallenges.get(ceremonyId);
        if (!pending || pending.type !== 'heal') {
          return sendJson(res, 400, { error: 'Passkey setup timed out. Please try again.' });
        }
        pendingChallenges.delete(ceremonyId);
        const verification = await verifyRegistrationResponse({
          response,
          expectedChallenge: pending.challenge,
          expectedOrigin: pending.origin,
          expectedRPID: pending.rpID,
          requireUserVerification: REQUIRE_UV,
        });
        if (!verification.verified || !verification.registrationInfo) {
          return sendJson(res, 400, { error: 'Could not verify your passkey. Please try again.' });
        }
        const { credential } = verification.registrationInfo;
        const store = loadStore();
        if (!store.members.length && !localSetup(req)) return sendJson(res, 403, { error: setupHint });
        const duplicate = store.members.some((m) => (m.passkeys || []).some((k) => k.id === credential.id));
        if (duplicate) return sendJson(res, 409, { error: 'That passkey is already linked to an account. Try Sign In instead.' });

        const guest = store.guests[pending.guestId] || null;
        const mergedProfile = mergeProfiles(guest?.profile || {}, profile || {});
        mergedProfile.name = pending.name;
        const isFirstAdmin = store.members.length === 0 && Boolean(body?.claimAdmin);
        const keyLabel = String(label || '').trim().slice(0, 60) || 'My Device Passkey';
        const member = {
          id: pending.tempUserId,
          name: pending.name,
          role: isFirstAdmin ? 'Administrator' : 'Member',
          active: true,
          passwordHash: null,
          passwordEnabled: false,
          passwordResetRequired: false,
          healedFromGuest: true,
          passkeys: [{
            id: credential.id,
            publicKey: Buffer.from(credential.publicKey).toString('base64url'),
            counter: credential.counter || 0,
            transports: credential.transports || [],
            label: keyLabel,
            createdAt: new Date().toISOString(),
            lastUsedAt: new Date().toISOString(),
          }],
          profile: mergedProfile,
          createdAt: new Date().toISOString(),
          lastSignInAt: null,
        };
        store.members.push(member);
        if (guest) delete store.guests[guest.id];
        createSession(store, member, req, res);
        recordAudit(store, 'guest-healed-up', member.name, `Guest upgraded to ${member.role} with passkey "${keyLabel}"`);
        saveStore(store);
        return sendJson(res, 201, { ok: true, member: sanitizeMember(member), profile: member.profile });
      }

      // ---- POST /api/auth/login/password (Yosemite unique password-only sign-in)
      if (p === '/api/auth/login/password' && method === 'POST') {
        const clientKey = getClientKey(req);
        if (!checkRateLimit(clientKey)) return sendJson(res, 429, { error: 'Too many failed sign-in attempts. Wait 15 minutes.' });
        const body = await readJsonBody(req);
        const password = String(body?.password || '');
        if (!password || password.length > MAX_PASSWORD_LENGTH) return sendJson(res, 400, { error: 'Enter your password.' });

        const store = loadStore();
        const candidates = store.members.filter((m) => m.active && m.passwordEnabled && m.passwordHash);
        const matches = [];
        for (const m of candidates) {
          if (await verifyPassword(password, m.passwordHash)) matches.push(m);
        }
        if (matches.length !== 1) {
          recordFailure(clientKey);
          if (recordAudit(store, 'sign-in-failed', 'Unknown', 'Password rejected')) saveStore(store);
          return sendJson(res, 401, { error: 'That password was not accepted.' });
        }
        const member = matches[0];
        const allowFreePlay = Boolean(member.allUnlocksGranted);
        if (body?.profile) member.profile = mergeProfiles(member.profile, body.profile, { allowFreePlay });
        else member.profile = sanitizeProfile(member.profile || {}, { allowFreePlay });
        createSession(store, member, req, res);
        recordAudit(
          store,
          'signed-in',
          member.name,
          member.passwordResetRequired ? 'Signed in with one-time temp password (passkey required)' : 'Signed in with backup password'
        );
        saveStore(store);
        return sendJson(res, 200, {
          member: sanitizeMember(member),
          profile: member.profile || {},
          mustEnrollPasskey: Boolean(member.passwordResetRequired),
        });
      }

      // ---- POST /api/auth/login/passkey/options
      if (p === '/api/auth/login/passkey/options' && method === 'POST') {
        pruneChallenges();
        const { origin, rpID } = getOriginAndRpId(req);
        const options = await generateAuthenticationOptions({ rpID, userVerification: UV_PREF });
        const ceremonyId = crypto.randomBytes(16).toString('hex');
        pendingChallenges.set(ceremonyId, {
          challenge: options.challenge,
          type: 'authentication',
          rpID,
          origin,
          expiresAt: Date.now() + CHALLENGE_TTL_MS,
        });
        return sendJson(res, 200, { ceremonyId, options });
      }

      // ---- POST /api/auth/login/passkey/verify
      if (p === '/api/auth/login/passkey/verify' && method === 'POST') {
        const clientKey = getClientKey(req);
        if (!checkRateLimit(clientKey)) return sendJson(res, 429, { error: 'Too many failed sign-in attempts. Wait 15 minutes.' });
        pruneChallenges();
        const body = await readJsonBody(req);
        const { ceremonyId, response } = body || {};
        const pending = pendingChallenges.get(ceremonyId);
        if (!pending || pending.type !== 'authentication') {
          return sendJson(res, 400, { error: 'Passkey sign-in timed out. Please try again.' });
        }
        pendingChallenges.delete(ceremonyId);

        const store = loadStore();
        const credId = response?.id;
        let matchedMember = null, matchedKey = null;
        for (const m of store.members) {
          if (!m.active) continue;
          const pk = (m.passkeys || []).find((k) => k.id === credId);
          if (pk) { matchedMember = m; matchedKey = pk; break; }
        }
        if (!matchedMember || !matchedKey) {
          recordFailure(clientKey);
          if (recordAudit(store, 'sign-in-failed', 'Unknown', 'Passkey not recognized')) saveStore(store);
          return sendJson(res, 401, { error: 'That passkey was not recognized.' });
        }
        try {
          const verification = await verifyAuthenticationResponse({
            response,
            expectedChallenge: pending.challenge,
            expectedOrigin: pending.origin,
            expectedRPID: pending.rpID,
            credential: {
              id: matchedKey.id,
              publicKey: Buffer.from(matchedKey.publicKey, 'base64url'),
              counter: matchedKey.counter || 0,
              transports: matchedKey.transports || [],
            },
            requireUserVerification: REQUIRE_UV,
          });
          if (!verification.verified) throw new Error('Verification failed');
          matchedKey.counter = verification.authenticationInfo.newCounter;
          matchedKey.lastUsedAt = new Date().toISOString();
          const allowFreePlay = Boolean(matchedMember.allUnlocksGranted);
          if (body?.profile) matchedMember.profile = mergeProfiles(matchedMember.profile, body.profile, { allowFreePlay });
          else matchedMember.profile = sanitizeProfile(matchedMember.profile || {}, { allowFreePlay });
          createSession(store, matchedMember, req, res);
          recordAudit(store, 'signed-in', matchedMember.name, `Signed in with passkey (${matchedKey.label})`);
          saveStore(store);
          return sendJson(res, 200, {
            member: sanitizeMember(matchedMember),
            profile: matchedMember.profile || {},
            mustEnrollPasskey: Boolean(matchedMember.passwordResetRequired),
          });
        } catch {
          recordFailure(clientKey);
          if (recordAudit(store, 'sign-in-failed', matchedMember.name, 'Passkey verification failed')) saveStore(store);
          return sendJson(res, 401, { error: 'That passkey was not accepted.' });
        }
      }

      // ---- POST /api/auth/logout
      if (p === '/api/auth/logout' && method === 'POST') {
        const store = loadStore();
        const cookies = parseCookies(req);
        const token = cookies[SESSION_COOKIE];
        let loggedOutId = null;
        if (token) {
          const th = hashToken(token);
          const auth = getAuth(req, store);
          store.sessions = store.sessions.filter((s) => s.tokenHash !== th);
          if (auth) {
            loggedOutId = auth.member.id;
            recordAudit(store, 'signed-out', auth.member.name);
            saveStore(store);
          }
        }
        clearSessionCookie(req, res);
        if (loggedOutId) arenaAdmin.onRevokeMember?.(loggedOutId);
        const guest = ensureGuestCookie(store, req, res, { persist: false });
        return sendJson(res, 200, { ok: true, mode: 'guest', guestId: guest.id });
      }

      // ---- PUT /api/auth/me (update own display name)
      if (p === '/api/auth/me' && method === 'PUT') {
        const body = await readJsonBody(req);
        const auth = getAuth(req);
        if (!auth) return sendJson(res, 401, { error: 'Sign in first.' });
        if (auth.member.passwordResetRequired) return sendJson(res, 403, { error: 'Finish setting up your passkey first.' });
        const name = cleanName(body?.name);
        const member = auth.store.members.find((m) => m.id === auth.member.id);
        member.name = name;
        member.profile = { ...(member.profile || {}), name };
        recordAudit(auth.store, 'profile-updated', member.name, 'Updated display name');
        saveStore(auth.store);
        return sendJson(res, 200, { member: sanitizeMember(member), profile: member.profile });
      }

      // ---- POST /api/auth/passkey/register/options
      if (p === '/api/auth/passkey/register/options' && method === 'POST') {
        const auth = getAuth(req);
        if (!auth) return sendJson(res, 401, { error: 'Sign in first to register a passkey.' });
        if ((auth.member.passkeys || []).length >= MAX_PASSKEYS) {
          return sendJson(res, 409, { error: `You can have at most ${MAX_PASSKEYS} passkeys. Remove one before adding another.` });
        }
        pruneChallenges();
        const { origin, rpID } = getOriginAndRpId(req);
        const member = auth.member;
        const options = await generateRegistrationOptions({
          rpName: 'Vyro Disc League',
          rpID,
          userID: Buffer.from(member.id, 'utf8'),
          userName: member.name,
          userDisplayName: member.name,
          attestationType: 'none',
          authenticatorSelection: {
            residentKey: 'required',
            requireResidentKey: true,
            userVerification: UV_PREF,
          },
          excludeCredentials: (member.passkeys || []).map((k) => ({ id: k.id, transports: k.transports || [] })),
        });
        const ceremonyId = crypto.randomBytes(16).toString('hex');
        pendingChallenges.set(ceremonyId, {
          challenge: options.challenge,
          type: 'registration',
          memberId: member.id,
          rpID,
          origin,
          expiresAt: Date.now() + CHALLENGE_TTL_MS,
        });
        return sendJson(res, 200, { ceremonyId, options });
      }

      // ---- POST /api/auth/passkey/register/verify
      if (p === '/api/auth/passkey/register/verify' && method === 'POST') {
        const auth = getAuth(req);
        if (!auth) return sendJson(res, 401, { error: 'Sign in first to register a passkey.' });
        pruneChallenges();
        const body = await readJsonBody(req);
        const { ceremonyId, response, label } = body || {};
        const pending = pendingChallenges.get(ceremonyId);
        if (!pending || pending.type !== 'registration' || pending.memberId !== auth.member.id) {
          return sendJson(res, 400, { error: 'Passkey setup timed out. Please start again.' });
        }
        pendingChallenges.delete(ceremonyId);
        const verification = await verifyRegistrationResponse({
          response,
          expectedChallenge: pending.challenge,
          expectedOrigin: pending.origin,
          expectedRPID: pending.rpID,
          requireUserVerification: REQUIRE_UV,
        });
        if (!verification.verified || !verification.registrationInfo) {
          return sendJson(res, 400, { error: 'Could not verify passkey.' });
        }
        const { credential } = verification.registrationInfo;
        const store = auth.store;
        const member = store.members.find((m) => m.id === auth.member.id);
        if (!member) return sendJson(res, 404, { error: 'Account not found.' });
        if ((member.passkeys || []).length >= MAX_PASSKEYS) {
          return sendJson(res, 409, { error: `You can have at most ${MAX_PASSKEYS} passkeys. Remove one before adding another.` });
        }
        const duplicate = store.members.some((m) => (m.passkeys || []).some((k) => k.id === credential.id));
        if (duplicate) return sendJson(res, 409, { error: 'That passkey is already registered.' });

        const keyLabel = String(label || '').trim().slice(0, 60) || `Passkey ${(member.passkeys || []).length + 1}`;
        member.passkeys = member.passkeys || [];
        member.passkeys.push({
          id: credential.id,
          publicKey: Buffer.from(credential.publicKey).toString('base64url'),
          counter: credential.counter || 0,
          transports: credential.transports || [],
          label: keyLabel,
          createdAt: new Date().toISOString(),
          lastUsedAt: null,
        });
        const retiredPassword = member.role !== 'Administrator' || member.passwordResetRequired;
        if (retiredPassword) {
          member.passwordHash = null;
          member.passwordEnabled = false;
          member.passwordResetRequired = false;
        }
        recordAudit(
          store,
          'passkey-added',
          member.name,
          retiredPassword
            ? `Passkey "${keyLabel}" added; temporary password retired`
            : `Passkey "${keyLabel}" added; admin backup password kept`
        );
        saveStore(store);
        return sendJson(res, 200, { ok: true, retiredPassword, member: sanitizeMember(member) });
      }

      // ---- DELETE /api/auth/passkey/:credentialId
      const pkMatch = /^\/api\/auth\/passkey\/([^/]+)$/.exec(p);
      if (pkMatch && method === 'DELETE') {
        const auth = getAuth(req);
        if (!auth) return sendJson(res, 401, { error: 'Sign in first.' });
        if (auth.member.passwordResetRequired) return sendJson(res, 403, { error: 'Finish setting up your passkey first.' });
        const credId = decodeURIComponent(pkMatch[1]);
        const store = auth.store;
        const member = store.members.find((m) => m.id === auth.member.id);
        const existing = (member.passkeys || []).find((k) => k.id === credId);
        if (!existing) return sendJson(res, 404, { error: 'Passkey not found.' });
        const remainingKeys = member.passkeys.length - 1;
        if (remainingKeys === 0 && !(member.passwordEnabled && member.passwordHash)) {
          return sendJson(res, 409, { error: 'That is your only way to sign in. Add another passkey first.' });
        }
        member.passkeys = member.passkeys.filter((k) => k.id !== credId);
        recordAudit(store, 'passkey-removed', member.name, `Removed passkey "${existing.label}"`);
        saveStore(store);
        return sendJson(res, 200, { member: sanitizeMember(member) });
      }

      // ---- ADMIN ONLY ROUTES BELOW ----
      const auth = getAuth(req);
      if (!auth || auth.member.passwordResetRequired || auth.member.role !== 'Administrator') {
        return sendJson(res, 403, { error: 'Administrator access required.' });
      }
      const store = auth.store;

      // GET /api/auth/roster
      if (p === '/api/auth/roster' && method === 'GET') {
        return sendJson(res, 200, buildRosterPayload(store));
      }

      // POST /api/auth/members (create invited Member or Admin)
      if (p === '/api/auth/members' && method === 'POST') {
        const body = await readJsonBody(req);
        const name = cleanName(body?.name);
        const role = body?.role === 'Administrator' ? 'Administrator' : 'Member';
        const password = await validateNewPassword(body?.password, body?.confirmPassword, store);
        const pwHash = await hashPassword(password);
        const requirePasskey = role === 'Member' ? true : Boolean(body?.requirePasskey);
        const member = {
          id: 'usr-' + crypto.randomBytes(6).toString('hex'),
          name,
          role,
          active: true,
          passwordHash: pwHash,
          passwordEnabled: true,
          passwordResetRequired: requirePasskey,
          passkeys: [],
          profile: { name },
          createdAt: new Date().toISOString(),
          lastSignInAt: null,
        };
        store.members.push(member);
        recordAudit(
          store,
          'member-added',
          auth.member.name,
          `Added ${member.name} (${member.role}${requirePasskey ? ', one-time temp password → passkey' : ''})`
        );
        saveStore(store);
        return sendJson(res, 201, { member: sanitizeMember(member), ...buildRosterPayload(store) });
      }

      // POST /api/auth/members/:id/reset-password
      const resetMatch = /^\/api\/auth\/members\/([^/]+)\/reset-password$/.exec(p);
      if (resetMatch && method === 'POST') {
        const body = await readJsonBody(req);
        const target = store.members.find((m) => m.id === decodeURIComponent(resetMatch[1]));
        if (!target) return sendJson(res, 404, { error: 'Account not found.' });
        const password = await validateNewPassword(body?.password, body?.confirmPassword, store, target.id);
        target.passwordHash = await hashPassword(password);
        target.passwordEnabled = true;
        if (target.role === 'Member' || body?.requirePasskey) {
          target.passkeys = [];
          target.passwordResetRequired = true;
        }
        revokeMemberSessions(store, target.id);
        arenaAdmin.onRevokeMember?.(target.id);
        recordAudit(
          store,
          'password-changed',
          auth.member.name,
          target.passwordResetRequired
            ? `Reset ${target.name} with one-time temp password (old passkeys cleared)`
            : `Updated backup password for ${target.name}`
        );
        saveStore(store);
        return sendJson(res, 200, buildRosterPayload(store));
      }

      // POST /api/auth/members/:id/unlocks — Admin-only per-user All Unlocks grant (works on any user including self!)
      const unlocksMatch = /^\/api\/auth\/members\/([^/]+)\/unlocks$/.exec(p);
      if (unlocksMatch && method === 'POST') {
        const target = store.members.find((m) => m.id === decodeURIComponent(unlocksMatch[1]));
        if (!target) return sendJson(res, 404, { error: 'Account not found.' });
        const body = await readJsonBody(req);
        const granted = Boolean(body?.granted);
        target.allUnlocksGranted = granted;
        target.profile = sanitizeProfile(target.profile || {}, { allowFreePlay: granted });
        if (!target.profile.records) target.profile.records = { freePlay: granted };
        else target.profile.records.freePlay = granted;
        recordAudit(store, granted ? 'unlocks-granted' : 'unlocks-revoked', auth.member.name, `${granted ? 'Granted' : 'Revoked'} All Unlocks for ${target.name}`);
        saveStore(store);
        return sendJson(res, 200, buildRosterPayload(store));
      }

      // POST /api/auth/members/:id/role
      const roleMatch = /^\/api\/auth\/members\/([^/]+)\/role$/.exec(p);
      if (roleMatch && method === 'POST') {
        const target = store.members.find((m) => m.id === decodeURIComponent(roleMatch[1]));
        if (!target) return sendJson(res, 404, { error: 'Account not found.' });
        const body = await readJsonBody(req);
        const nextRole = body?.role === 'Administrator' ? 'Administrator' : 'Member';
        if (target.role === 'Administrator' && nextRole !== 'Administrator') {
          const otherAdmins = store.members.filter((m) => m.id !== target.id && m.role === 'Administrator' && m.active);
          if (otherAdmins.length === 0) return sendJson(res, 409, { error: 'You cannot demote the last active Administrator.' });
        }
        target.role = nextRole;
        if (nextRole !== 'Administrator') {
          target.allUnlocksGranted = false;
          if (target.profile?.records) target.profile.records.freePlay = false;
          if (target.passwordEnabled) {
            if ((target.passkeys || []).length > 0) {
              target.passwordHash = null;
              target.passwordEnabled = false;
              target.passwordResetRequired = false;
            } else {
              target.passwordResetRequired = true;
            }
          }
          arenaAdmin.onRevokeMember?.(target.id);
        }
        recordAudit(store, 'role-changed', auth.member.name, `${target.name} → ${nextRole}`);
        saveStore(store);
        return sendJson(res, 200, buildRosterPayload(store));
      }

      // POST /api/auth/members/:id/active
      const actMatch = /^\/api\/auth\/members\/([^/]+)\/active$/.exec(p);
      if (actMatch && method === 'POST') {
        const body = await readJsonBody(req);
        const target = store.members.find((m) => m.id === decodeURIComponent(actMatch[1]));
        if (!target) return sendJson(res, 404, { error: 'Account not found.' });
        const nextActive = Boolean(body?.active);
        if (!nextActive && target.role === 'Administrator') {
          const otherAdmins = store.members.filter((m) => m.id !== target.id && m.role === 'Administrator' && m.active);
          if (otherAdmins.length === 0) return sendJson(res, 409, { error: 'You cannot disable the last active Administrator.' });
        }
        target.active = nextActive;
        if (!nextActive) {
          revokeMemberSessions(store, target.id);
          arenaAdmin.onRevokeMember?.(target.id);
        }
        recordAudit(store, nextActive ? 'member-enabled' : 'member-disabled', auth.member.name, target.name);
        saveStore(store);
        return sendJson(res, 200, buildRosterPayload(store));
      }

      // DELETE /api/auth/members/:id
      const delMatch = /^\/api\/auth\/members\/([^/]+)$/.exec(p);
      if (delMatch && method === 'DELETE') {
        const target = store.members.find((m) => m.id === decodeURIComponent(delMatch[1]));
        if (!target) return sendJson(res, 404, { error: 'Account not found.' });
        if (target.role === 'Administrator') {
          const otherAdmins = store.members.filter((m) => m.id !== target.id && m.role === 'Administrator' && m.active);
          if (otherAdmins.length === 0) return sendJson(res, 409, { error: 'You cannot remove the last active Administrator.' });
        }
        store.members = store.members.filter((m) => m.id !== target.id);
        revokeMemberSessions(store, target.id);
        arenaAdmin.onRevokeMember?.(target.id);
        recordAudit(store, 'member-removed', auth.member.name, target.name);
        saveStore(store);
        return sendJson(res, 200, buildRosterPayload(store));
      }

      if (p === '/api/admin/arena/server-unlocks' && method === 'POST') {
        const body = await readJsonBody(req);
        if (typeof body?.enabled !== 'boolean') return sendJson(res, 400, { error: 'Set enabled to true or false.' });
        if (serverUnlocks !== body.enabled) {
          recordAudit(store, 'arena-unlocks', auth.member.name, body.enabled ? 'Enabled temporary unlocks for everyone' : 'Ended temporary server unlocks');
          saveStore(store);
          serverUnlocks = body.enabled;
        }
        return sendJson(res, 200, buildRosterPayload(store));
      }

      // POST /api/admin/arena/reset-boards
      if (p === '/api/admin/arena/reset-boards' && method === 'POST') {
        arenaAdmin.resetBoards?.();
        recordAudit(store, 'arena-boards-reset', auth.member.name, 'Reset Skill Arcade leaderboards to defaults');
        saveStore(store);
        return sendJson(res, 200, { ok: true, ...buildRosterPayload(store) });
      }

      // POST /api/admin/arena/close-rooms
      if (p === '/api/admin/arena/close-rooms' && method === 'POST') {
        const closed = arenaAdmin.closeRooms?.() || 0;
        recordAudit(store, 'arena-rooms-closed', auth.member.name, `Closed ${closed} active LAN room${closed === 1 ? '' : 's'}`);
        saveStore(store);
        return sendJson(res, 200, { ok: true, closed, ...buildRosterPayload(store) });
      }

      return sendJson(res, 404, { error: 'Unknown auth endpoint.' });
    } catch (err) {
      return sendJson(res, err?.status || 400, { error: err.message || 'Request failed.' });
    }
  }

  return { handle, getAuth, clientIp: getClientKey };
}
