# ⚡ LASER LEAGUE — DISC ARENA

**DISC. DIVE. DOMINATE.**

A high-speed, 144Hz-ready **1v1–4v4 3D neon arena disc sport** built for instant browser play — solo against hive-mind **GOD-Mode bots**, or **up to 8 players + 2 spectators** over LAN or Internet on an authoritative **120 Hz Dedicated Server** with **Passkey accounts** and **zero-interruption auto-updates**.

![Laser League Homepage & Live 3D Arena](./docs/img/home.png)

---

## ✨ What's Inside

- **⚡ High-Speed Disc Combat & 5 Pro Gameplay Tricks**
  - **Airborne Parabolic Dives:** Launch horizontally through the air with custom dive trails ribboning behind you, then arc cleanly back down onto the court.
  - **Fiery Solar Shots & Burning Goals:** Release a max-charge throw inside the glowing pulse (or chain 3+ quick one-timer passes) to launch a blazing **Solar Comet** — if it scores while on fire, the disc stays spinning ablaze inside the goal as yellow, orange, and red laser beams light up the stadium!
  - **1-Button Contextual Tricks (`Right-Click` / `E` / `Shift` or `B` / `X` on Controller):**
    - **Fake-Pump Cancel** *(while charging)* — bait goalies and defenders, then keep your dribble.
    - **Drop-Pass** *(while carrying)* — leave a primed one-timer disc behind you for a trailing teammate.
    - **Goalie Perfect-Catch Counter-Launch** *(catch an enemy fiery shot inside your 2-pt box)* — absorb its exact fiery speed into a free blazing Solar return shot!
    - **Counter-Juke & Dive-Catch Boosts** — sidestep lunges for a grippy speed surge and extra tackler stun.
  - **5 Full-Body Idle Disc Tricks + Summon Snap:** Snap your fingers to materialize the disc, then show off **Air Spin**, **Coin Flip**, **Boomerang**, **Waist Orbit**, and **Boot Kick** — with **Left/Right Dominant Hand** support.
- **🏟️ 6 Bespoke Courts & Flexible Formats:** **Classic**, **Colosseum**, **Ricochet**, **Hyperlane**, **Fortress**, and **Pinball** · **1v1, 2v2, 3v3, or 4v4** · **Score Target** (`5–20 PTS`) or **Timed + Sudden-Death OT** (`2–8 MIN`) · **4 AI Tiers** (`CHILL`, `PRO`, `LEGEND`, `GOD`).
- **🌐 120 Hz Authoritative Online Server (Built for Friends):**
  - **1-Click Deep-Link Invites** (`COPY INVITE`) + **4-Letter Auto-Join Room Codes** + Host **Open / Locked** toggle.
  - **Seamless Host Migration:** If the host leaves an active match or lobby, the player who has been in the room the longest automatically becomes Host — and the room closes cleanly once no human players remain.
  - **Mid-Match Bot Takeover & 2 Live Spectator Seats:** Join right into an open bot seat mid-match, or watch live on the sideline broadcast camera until a seat opens up.
- **🔐 Guest Cookies + Passkey Accounts + Admin Panel:** Guests start playing instantly with saved progress and can upgrade ("heal up") to a **Face ID / Touch ID / Windows Hello Passkey** account in one tap. Admins manage members, unlocks, leaderboards, and live rooms straight from **Settings → ADMIN**.
- **🎨 Hero Locker, 40-Tier Battle Pass & Skill Arcade:** **63+ playable 3D heroes** (including custom Friends Crew squad), alternate skins, **14 Dive Trails**, **17 Stun FX** *(including an 8-planet Solar System)*, **16 Fresnel-glow Disc Charms**, **Titles**, and **5 Skill Arcade mini-games**.

---

## 📸 Screenshots

### Live 3D Broadcast & Watch Mode (with Quick Sound / Music Toggles)
![Live 3D Match Broadcast](./docs/img/watch-live.png)

### Unified Play Arena (Offline vs Bots & Online Multiplayer)
![Unified Play Arena](./docs/img/play-arena.png)

### Hero Locker — 3D Stage with Dive Trails, Stun FX, Disc Charms & Titles
![Hero Locker](./docs/img/locker.png)

---

## 🚀 Install & Play for Dummies (2 Minutes)

No game client download needed for your friends — **only ONE computer runs the server**, and everyone else joins in Chrome, Edge, Safari, or Firefox!

### Step 1 — Install Two Free Tools (One-Time)
1. **Node.js (v18+):** Download and run the **LTS** installer from [nodejs.org](https://nodejs.org/).
2. **Git:** Download from [git-scm.com](https://git-scm.com/) (click *Next* through defaults).

### Step 2 — Download Laser League
Open **PowerShell** (Windows) or **Terminal** (Mac/Linux) and paste these 3 lines:

```bash
git clone https://github.com/bac2day1/laser-league.git
cd laser-league
npm install
```

### Step 3 — Pick How You Want to Run It

| Mode | Command | Best For |
| :--- | :--- | :--- |
| **🏠 Solo / Local PC** | `npm start` | Playing on your own PC at **`http://localhost:5177`** *(Passkeys work immediately!)* |
| **🔄 24/7 Auto-Updating Server** | `npm run server` | Dedicated PC / LAN server — checks GitHub every 60s and **auto-updates & restarts only when zero games or lobbies are active** |
| **🌍 Friends + Passkeys (1-Command HTTPS)** | `npm run share` | Auto-updating server **PLUS** a free `https://...trycloudflare.com` link so **Passkeys & Online Play work for friends anywhere with zero router setup!** |

---

## 🔐 Passkeys Made Stupid-Simple (Zero Fuss!)

Browsers have one simple rule for Passkeys (Face ID, Touch ID, Windows Hello): they work on **`http://localhost`** OR on any **`https://`** link (not raw `http://192.168.x.x` IP addresses).

### Option A — Playing on Your Own PC (Works Instantly!)
1. Run `npm start` or `npm run server`.
2. Open **`http://localhost:5177`** in **Edge, Chrome, or Safari**.
3. Click your profile button (top-right) → **ACCOUNT** → follow the 1-tap setup to claim Admin or add your Passkey!

### Option B — Playing With Friends + Passkeys Over Wi-Fi or Internet (Recommended!)
No router port-forwarding, no domain buying, no SSL certificates!

1. **One-time install of Cloudflare Tunnel (free, no account required):**
   - **Windows PowerShell:**
     ```powershell
     winget install Cloudflare.cloudflared
     ```
   - **Mac (Homebrew):**
     ```bash
     brew install cloudflared
     ```
2. **Run one command:**
   ```bash
   npm run share
   ```
3. Your terminal automatically starts the auto-updating server AND prints a live HTTPS link:
   ```text
   ====================================================================
     LASER LEAGUE IS LIVE WITH HTTPS + PASSKEYS!
     Share this link with friends:  https://bright-nova-arena.trycloudflare.com
     Face ID, Touch ID & Windows Hello Passkeys work out of the box!
   ====================================================================
   ```
4. **Text or Discord that link to your friends** — they open it, create a 1-tap Passkey (or play as a Guest), and click your room or paste your 4-letter Room Code!

> **Want a permanent custom domain (`https://play.yourdomain.com`)?**
> Point Caddy, Nginx, or a named Cloudflare Tunnel to `http://localhost:5177`, and start the server with:
> ```bash
> # Mac / Linux
> TRUST_PROXY=1 PUBLIC_ORIGIN=https://play.yourdomain.com npm run server
>
> # Windows PowerShell
> $env:TRUST_PROXY="1"; $env:PUBLIC_ORIGIN="https://play.yourdomain.com"; npm run server
> ```

---

## 🔄 Automatic GitHub Updates (Zero Interrupted Games!)

When running **`npm run server`** or **`npm run share`**:
- The server checks GitHub every **60 seconds** (`UPDATE_CHECK_SEC=60`) in the background.
- If a game, lobby, or Skill Arcade session is active, it **waits patiently** and never kicks anyone.
- The instant all games and lobbies finish, it automatically runs `git pull --ff-only`, installs updated packages if needed, and cleanly restarts on the newest code in under 1 second!

---

## 📶 Connecting on Same Wi-Fi / LAN (Without HTTPS)

If friends are on your same home Wi-Fi and just want to play right away (using Guest mode or backup password):
1. Start `npm run server`. Look for the printed LAN address:
   ```text
   friends on your network: http://192.168.1.42:5177/
   ```
2. Friends open that URL in their browser → click **`PLAY` → `ONLINE`** → click your room or type your 4-letter Room Code!
3. **Windows Firewall (if friends can't connect):** Run PowerShell as Administrator once:
   ```powershell
   New-NetFirewallRule -DisplayName "Laser League Server" -Direction Inbound -Protocol TCP -LocalPort 5177 -Action Allow
   ```

---

## 🎮 Controls (Mouse/Keyboard & Controller)

| Action | Mouse + Keyboard | Controller (Xbox / PlayStation) |
| :--- | :--- | :--- |
| **Move / Sprint** | `W` `A` `S` `D` | Left Stick *(swappable in Settings)* |
| **Aim** | Mouse | Right Stick |
| **Quick Pass / Chain Shot** | Tap `Left Click` | Tap `RT` / `R2` |
| **Charge / 🔥 Fiery Solar Shot** | Hold `Left Click` (release on pulse) | Hold `RT` / `R2` |
| **Curve Shot** | `Q` / `E`, Scroll Wheel, or Mouse Whip | `LB` / `RB` while charging |
| **Airborne Dive Tackle** *(empty-handed)* | `Space` | `LT` / `L2` or `A` |
| **Counter-Juke** *(holding disc)* | `Space` + Move | `LT` / `L2` or `A` + Move |
| **Goalie Perfect Catch** *(fiery shot in 2-pt box)* | `Right-Click`, `E`, or `Shift` | `B` / `Circle` or `X` / `Square` |
| **Fake-Pump Cancel** *(while charging)* | `Right-Click`, `E`, or `Shift` | `B` / `Circle` or `X` / `Square` |
| **Drop-Pass** *(while carrying)* | `Right-Click`, `E`, or `Shift` | `B` / `Circle` or `X` / `Square` |
| **Training Lab Triggers** | `R` Summon · `1`–`5` Tricks · `F` Incoming Solar | — |

---

## ⚙️ Optional Server Settings (Environment Variables)

| Variable | Default | What It Does |
| :--- | :--- | :--- |
| `PORT` | `5177` | Port the web + game server listens on |
| `AUTO_UPDATE` | `1` *(via `npm run server`)* | Automatically checks GitHub & restarts when idle (`0` disables) |
| `UPDATE_CHECK_SEC` | `60` | How often (in seconds) to check GitHub for updates |
| `TRUST_PROXY` | `0` *(`1` via `npm run share`)* | Trust loopback HTTPS reverse proxy headers (`cloudflared`, Caddy, Nginx) |
| `PUBLIC_ORIGIN` | *(auto)* | Lock WebAuthn passkeys to your fixed `https://domain.com` origin |
| `WEBAUTHN_UV` | `preferred` | Set to `required` to force biometric/PIN verification on every passkey sign-in |
| `TICK_HZ` / `SNAP_HZ` | `120` / `60` | Authoritative physics tick rate & steady-state snapshot broadcast rate |

### Custom Arena Music
Drop any `.mp3`, `.ogg`, `.wav`, or `.m4a` files into `assets/audio/music/` — they automatically join the in-game music player!

