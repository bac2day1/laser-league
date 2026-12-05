// Transports: WebSocket (online rooms against the localhost server) and Local (the same sim running in-page).
import { encodeInput, decodeSnapshot, encodeSnapshot, decodeInput } from '../shared/protocol.js';
import { Game, PHASE, TICK } from '../shared/sim.js';
import { createBot, botLoadout } from '../shared/bots.js';

export class WsTransport {
  constructor(url) {
    this.url = url; this.rtt = 0; this.onJSON = () => {}; this.onSnap = () => {}; this.onClose = () => {};
  }

  connect() {
    return new Promise((resolve, reject) => {
      const ws = this.ws = new WebSocket(this.url);
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => { this.pingTimer = setInterval(() => this.send({ t: 'ping', c: performance.now() }), 1000); resolve(); };
      ws.onerror = () => reject(new Error('Cannot reach the game server'));
      ws.onclose = () => { clearInterval(this.pingTimer); this.onClose(); };
      ws.onmessage = (e) => {
        if (typeof e.data === 'string') {
          const m = JSON.parse(e.data);
          if (m.t === 'pong') this.rtt = this.rtt ? this.rtt * 0.7 + (performance.now() - m.c) * 0.3 : performance.now() - m.c;
          else if (m.t === 'hello') this.myId = m.id;
          else this.onJSON(m);
        } else this.onSnap(decodeSnapshot(e.data));
      };
    });
  }

  send(obj) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }
  sendInput(seq, ax, ay, btn, aim = 0) { if (this.ws.readyState === 1) this.ws.send(encodeInput(seq, ax, ay, btn, aim)); }
  pump() {}
  close() { clearInterval(this.pingTimer); this.ws.onclose = null; this.ws.close(); }
}

export class LocalTransport {
  constructor() { this.onJSON = () => {}; this.onSnap = () => {}; this.rtt = 0; this.game = null; this.acc = 0; this.last = 0; }
  async connect() {}

  send(msg) {
    if (msg.t === 'quick') this.start(msg);
    else if (msg.t === 'leave') this.game = null;
  }

  start({ name, cfg, loadout }) {
    const lo = loadout || {};
    const infos = [{ team: 0, name: name || 'You', bot: null, cls: lo.cls | 0, skin: lo.skin | 0, fid: lo.fid | 0, fc: lo.fc ?? -1, fs: lo.fs | 0 }];
    for (let i = 1; i < cfg.size; i++) infos.push({ team: 0, name: 'ALLY ' + i, bot: createBot(cfg.tier, cfg.mode), ...botLoadout() });
    for (let i = 0; i < cfg.size; i++) infos.push({ team: 1, name: 'FOE ' + (i + 1), bot: createBot(cfg.tier, cfg.mode), ...botLoadout() });
    this.game = new Game({ mapId: cfg.mapId, seed: (Math.random() * 1e9) | 0, winRounds: cfg.winRounds, mode: cfg.mode || 'classic' });
    this.game.setupMatch(infos);
    this.last = performance.now(); this.acc = 0;
    this.onJSON({
      t: 'match', you: 0, map: cfg.mapId, winRounds: this.game.winRounds, mode: this.game.mode.key,
      players: this.game.players.map((p) => ({ id: p.id, team: p.team, name: p.name, bot: !!p.bot, tier: p.bot ? p.bot.tierIndex : -1, cls: p.cls, skin: p.skin, fid: p.fid, fc: p.fc, fs: p.fs })),
    });
  }

  sendInput(seq, ax, ay, btn, aim = 0) { if (this.game) this.game.queueInput(0, seq, ax, ay, btn, aim); }

  pump(now) {
    if (!this.game) return;
    this.acc += Math.min(now - this.last, 100); this.last = now;
    const STEP = 1000 / TICK;
    while (this.acc >= STEP && this.game) {
      this.acc -= STEP;
      const g = this.game;
      g.step();
      const snap = encodeSnapshot(g, g.players[0].ackSeq);
      this.onSnap(decodeSnapshot(snap.buffer));
      if (g.phase === PHASE.LOBBY) { this.game = null; this.onJSON({ t: 'lobby', playing: false, local: true }); }
    }
  }

  close() { this.game = null; }
}

export { decodeInput };
