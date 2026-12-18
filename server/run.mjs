// Vyro Disc League Auto-Updating Server Supervisor + 1-Command HTTPS Passkey Share!
//   npm run server          -> Starts server with automatic GitHub updates & idle restarts
//   npm run share           -> Same + automatic free HTTPS tunnel (Cloudflare Quick Tunnel) so Passkeys work for friends anywhere!
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wantHttps = process.argv.includes('--https') || process.env.SHARE_HTTPS === '1';
const PORT = Number(process.env.PORT) || 5177;
const RESTART_EXIT_CODE = 75;

let child = null;
let tunnel = null;
let stopping = false;
let quickCrashCount = 0;

function hasCmd(bin) {
  try {
    execFileSync(bin, ['--version'], { stdio: 'ignore', windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

function startTunnel() {
  if (!wantHttps) return;
  if (!hasCmd('cloudflared')) {
    console.log('');
    console.log('====================================================================');
    console.log('  HTTPS + PASSKEYS FOR FRIENDS (1-time install):');
    console.log('  Windows:  winget install Cloudflare.cloudflared');
    console.log('  Mac:      brew install cloudflared');
    console.log('  Then run: npm run share');
    console.log('  (Local passkeys already work right now at http://localhost:' + PORT + ')');
    console.log('====================================================================');
    console.log('');
    return;
  }
  console.log('[share] Starting free Cloudflare HTTPS tunnel for Passkeys & remote friends...');
  tunnel = spawn('cloudflared', ['tunnel', '--url', `http://localhost:${PORT}`], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let printedUrl = false;
  const scan = (chunk) => {
    const txt = chunk.toString();
    const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i.exec(txt);
    if (m && !printedUrl) {
      printedUrl = true;
      console.log('');
      console.log('====================================================================');
      console.log('  VYRO DISC LEAGUE IS LIVE WITH HTTPS + PASSKEYS!');
      console.log(`  Share this link with friends:  ${m[0]}`);
      console.log('  Face ID, Touch ID & Windows Hello Passkeys work out of the box!');
      console.log('====================================================================');
      console.log('');
    }
  };
  tunnel.stdout.on('data', scan);
  tunnel.stderr.on('data', scan);
  tunnel.on('exit', () => {
    tunnel = null;
    if (!stopping) {
      console.log('[share] Tunnel closed — reconnecting in 3s...');
      setTimeout(startTunnel, 3000);
    }
  });
}

function startServer() {
  if (stopping) return;
  const startedAt = Date.now();
  const env = {
    ...process.env,
    AUTO_UPDATE: process.env.AUTO_UPDATE ?? '1',
    TRUST_PROXY: wantHttps ? '1' : (process.env.TRUST_PROXY ?? '0'),
  };
  child = spawn(process.execPath, [path.join(root, 'serve.mjs')], {
    cwd: root,
    env,
    stdio: 'inherit',
  });
  child.on('exit', (code) => {
    child = null;
    if (stopping) return;
    if (code === RESTART_EXIT_CODE) {
      quickCrashCount = 0;
      console.log('[supervisor] Restarting Vyro Disc League with freshly pulled code...');
      setTimeout(startServer, 500);
      return;
    }
    const lived = Date.now() - startedAt;
    quickCrashCount = lived < 10000 ? quickCrashCount + 1 : 0;
    const delay = Math.min(30000, 1000 * Math.pow(2, Math.min(quickCrashCount, 5)));
    console.log(`[supervisor] Server exited (code ${code ?? 'signal'}) — restarting in ${Math.round(delay / 1000)}s...`);
    setTimeout(startServer, delay);
  });
}

function shutdown() {
  if (stopping) return;
  stopping = true;
  console.log('\n[supervisor] Shutting down Vyro Disc League...');
  if (tunnel) try { tunnel.kill(); } catch { /* ignore */ }
  if (child) try { child.kill(); } catch { /* ignore */ }
  setTimeout(() => process.exit(0), 600);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

startServer();
startTunnel();
