# ⚡ LASER LEAGUE — DISC ARENA

**DISC. DIVE. DOMINATE.**

A high-speed, 144Hz-ready **4v4 3D Tron-inspired arena disc sport** built for instant browser play — solo against hive-mind **GOD-Mode bots**, or **up to 8 players over LAN / Internet** powered by an authoritative **120 Hz Dedicated Game Server**.

![Laser League Homepage & Live 3D Arena](./docs/img/home.png)

---

## ✨ Highlights & Features

- **⚡ High-Speed 4v4 Disc Combat**
  - **Fiery Solar Overcharge:** Hold throw to max charge and release inside the glowing `0.28s` pulse to unleash a **`70 m/s` blazing solar comet** that stays ablaze through its 1st bounce — catchers physically absorb its recoil or ride its momentum!
  - **Effortless Curve Shots & Escalating Chain Shots:** Hold **`Q`/`E`**, **scroll wheel**, or **whip your mouse** while charging to bend banana curves around force fields; quick-click after catching a fast teammate pass to launch an escalating **Chain Shot** that *gains* speed every chain (`x1 → x2 → fiery x3+ comet`).
  - **Ankle-Breaker Hop Juke:** Tap **`A`/`D` + `SPACE`** while holding the disc for a crisp directional sidestep hop that makes lunging defenders overshoot & stumble (refunding 40% cooldown on clutch dodges!).
  - **Grippy Purple Turbo Lanes:** Ride the one-way purple arrow lanes toward midfield for instant high-traction speed surges.
- **🏟️ 6 Bespoke Esports Courts:** **Classic**, **Colosseum**, **Ricochet** *(angled deflectors + split twin shields)*, **Hyperlane** *(mid-court force gate + outer expressways)*, **Fortress**, and **Pinball** — each rebuilt dynamically in 3D with a live tactical blueprint.
- **🤖 5 AI Skill Tiers (up to GOD-Mode Hive-Mind):** Rookie, Pro, All-Star, Legend, and **GOD** — coordinated cross-crease Chain Shots, goalie-baiting lateral drags, banana curves, and zero hesitation.
- **🌐 120 Hz Dedicated LAN & Online Server:** All match physics and AI run authoritatively on the server (`serve.mjs`) with instant event push (`< 1 ms` on LAN) and frame-0 client prediction so every player enjoys silky 144+ FPS.
- **🎬 Post-Match Broadcast Finale & 3D Highlight Replays:** Automatic slow-motion **3D Highlight Replays** of your match's goals, Hero Portrait MVP/Playmaker/Impact awards, Scoring Momentum Timeline, and visual Tug-of-War stat bars.

---

## 📸 Inside the Arena

### Unified Play Arena (Solo vs Bots & 120 Hz Online LAN)
Pick your hero, court, difficulty, and match length — or flip straight to **Online · LAN** to host or join a 4-letter room code with up to 8 friends (bots automatically fill empty seats).

![Unified Play Arena](./docs/img/play-arena.png)

### Hero Locker — 63 Heroes, Alternate Skins, 14 Dive Trails & 11 3D Stun FX
Browse 63 playable 3D heroes across a crisp 3-tab Locker (**Heroes**, **Dive Trails**, **Stun FX**) with custom animated effect cards, alternate outfits, and a contained live 3D 1v1 tackle preview.

![Hero Locker](./docs/img/hero-locker.png)

### Skill Arcade — 5 Mini-Games & Shared Friend Leaderboards
Sharpen every match skill in **Disc Golf** *(Shooting)*, **Drone Pass** *(Passing)*, **Juke Rush** *(Juking)*, **Chain Blitz** *(Chain Shots)*, and **Keeper Wall** *(Goaltending)* — watch live playable previews and compete on shared LAN friend leaderboards!

![Skill Arcade Hub](./docs/img/skill-arcade.png)

### Season 1 Battle Pass, 16 Achievements & Match History
Earn XP from matches, goals, passes, stuns, and achievements across a **20-tier Battle Pass** — or flip **`ALL UNLOCKED`** on anytime for instant LAN party access.

![Career & Battle Pass](./docs/img/battle-pass.png)

---

## 🚀 Self-Host Setup Guide (5 Minutes)

Run Laser League on your own PC, a spare laptop, or a home server and let friends join right from their browser — **no game client install required for players!**

### 1. Prerequisites
- **[Node.js](https://nodejs.org/) v18 or newer** (LTS recommended — check with `node -v`)
- **[Git](https://git-scm.com/)** (or download the repo ZIP from GitHub)
- Any modern browser (**Chrome**, **Edge**, **Firefox**, or **Safari**) with WebGL enabled

### 2. Clone & Install
Open a terminal (PowerShell on Windows, Terminal on macOS/Linux) and run:

```bash
git clone https://github.com/bac2day1/laser-league.git
cd laser-league
npm install
```

### 3. Start the Dedicated Game Server
```bash
node serve.mjs
```

You will see output like this:
```text
Laser League server on http://localhost:5177/
  friends on your network: http://192.168.1.42:5177/
```

- **On the host machine:** Open **`http://localhost:5177/`** in your browser.
- **Friends on the same Wi-Fi / LAN:** Have them open the **`http://192.168.x.x:5177/`** address printed in your terminal!

> **Tip:** Want a custom port or tick rate? Set environment variables before starting:
> ```bash
> # macOS / Linux
> PORT=8080 TICK_HZ=120 node serve.mjs
>
> # Windows PowerShell
> $env:PORT=8080; $env:TICK_HZ=120; node serve.mjs
> ```

---

## 🌐 Playing With Friends (LAN & Over the Internet)

### Same Wi-Fi / Home Network (LAN)
1. Start `node serve.mjs` on one machine (can even be a dedicated non-player laptop/PC for maximum FPS!).
2. Click **`PLAY` → `ONLINE · LAN` → `HOST GAME`** to create a lobby with a 4-letter **Room Code**.
3. Friends open your printed `http://<YOUR-LAN-IP>:5177/` URL, click **`PLAY` → `ONLINE · LAN`**, and click your open room (or type the 4-letter code).
4. **Windows Firewall Note:** The first time you run `node serve.mjs`, Windows may pop up a Firewall prompt — allow **Private networks**. If friends on your Wi-Fi can't reach port `5177`, run PowerShell as Administrator once:
   ```powershell
   New-NetFirewallRule -DisplayName "Laser League Server" -Direction Inbound -Protocol TCP -LocalPort 5177 -Action Allow
   ```

### Playing Over the Internet (Remote Friends)
Two zero-port-forwarding options that work in under 2 minutes:
- **Option A — [Tailscale](https://tailscale.com/) (Easiest & Lowest Ping):** Install Tailscale on the host and your friends' PCs, share the host's `100.x.y.z` Tailscale IP (`http://100.x.y.z:5177/`), and play as if you're on the same LAN!
- **Option B — [Cloudflare Quick Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/):**
  ```bash
  cloudflared tunnel --url http://localhost:5177
  ```
  Send the generated `https://....trycloudflare.com` link to your friends (supports WebSockets automatically!).

### Optional: Custom Arena Music
Drop any `.mp3`, `.ogg`, `.wav`, or `.m4a` tracks into `assets/audio/music/` — the server automatically discovers them and adds them to the in-game music playlist!

---

## 🎮 Controls

| Input | Action |
| :--- | :--- |
| **`W` `A` `S` `D`** | Move / Sprint |
| **`Mouse`** | Aim |
| **`Left Click` (Tap)** | Quick toss / Escalating **Chain Shot** right after catching a fast pass *(faster every chain!)* |
| **`Left Click` (Hold)** | Charge throw · Release during the **🔥 fiery pulse** at 100% for a **`70 m/s` Solar Overcharge** |
| **`Q` / `E` or `Scroll Wheel`** | Curve left / right while charging *(or whip your mouse sideways)* |
| **`Space` (Empty-Handed)** | **Dive Tackle** (stuns rivals & reaches farther for loose discs; faster CD when lone defender in your crease) |
| **`Space` (Holding Disc)** | **Ankle-Breaker Hop Juke** in your movement direction (stumbles nearby lunging defenders) |
| **`R`** | Summon fresh disc *(Training Lab)* |

---

## ⚙️ Graphics & Performance Tips
Open **Settings (Gear Icon)** anytime to tune visuals for your monitor:
- **`144Hz MAX`:** Lowest latency, bypasses bloom post-processing for maximum 144–240+ FPS.
- **`HIGH`** *(Default)*: Crisp bloom, dynamic mirror floor reflections, baked 2048 shadows.
- **`ULTRA 4K`**: Maximum fidelity for high-end GPUs.
- **`ACTION HUD`:** Switch between **`COMPACT`** *(centered under-hero micro-capsule + sleek bottom throw/overcharge bar)*, **`BAR ONLY`**, or **`MINIMAL`**.
- **`AIM STYLE`:** Switch live between **`DOTS`**, **`BRACKETS`**, or **`RAIL`**.
