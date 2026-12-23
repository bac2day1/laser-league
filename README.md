# Vyro Disc League

![Vyro Disc League — Steal the Sun.](./docs/img/solar-cut.jpg)

[![CI](https://github.com/bac2day1/laser-league/actions/workflows/ci.yml/badge.svg)](https://github.com/bac2day1/laser-league/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](./LICENSE)
![Node.js 20+](https://img.shields.io/badge/node-20%2B-339933.svg)

**Steal the Sun.** Chain three quick passes to ignite a Solar Comet. Catch one as the keeper and send it straight back for a full-court three.

**Vyro Disc League (VDL)** is a **1v1–4v4 3D arena disc sport**. Play solo against bots or bring **8 players and 2 spectators** together over LAN or the Internet. The dedicated server runs at 120 Hz and supports passkey accounts. Native 4K/144 is a target, not a hardware guarantee. See the [LAN readiness audit and party UI pitch](./docs/lan-readiness.html).

![Vyro Disc League home menu and live arena](./docs/img/home.png)

---

## ✨ What's Inside

- **⚡ High-Speed Disc Combat & 5 Pro Gameplay Tricks**
  - **Airborne Parabolic Dives:** Launch horizontally through the air with custom dive trails ribboning behind you, then arc cleanly back down onto the court.
  - **Afterburn goals:** Team-colour wraps frame a live, double-sided scoreboard. A goal sends a surge of light up the frame the disc crossed.
  - **Fiery Solar Shots & Burning Goals:** Release a max-charge throw inside the glowing pulse (or chain 3+ quick one-timer passes) to launch a blazing **Solar Comet** — if it scores while on fire, the disc stays spinning ablaze inside the goal as yellow, orange, and red laser beams light up the stadium!
  - **1-Button Contextual Tricks (`Right-Click` / `E` / `Shift` or `B` / `X` on Controller):**
    - **Fake-Pump Cancel** *(while charging)* — bait goalies and defenders, then keep your dribble.
    - **Drop-Pass** *(while carrying)* — leave a primed one-timer disc behind you for a trailing teammate.
    - **Goalie Perfect-Catch Counter-Launch** *(catch an enemy fiery shot inside your 2-pt box)* — absorb its exact fiery speed into a free blazing Solar return shot!
    - **Counter-Juke & Dive-Catch Boosts** — cut across a committed lunge for a brief speed surge and a longer recovery for the tackler. A cut no longer slows every nearby defender.
  - **5 Full-Body Idle Disc Tricks + Summon Snap:** Snap your fingers to materialize the disc, then show off **Air Spin**, **Coin Flip**, **Boomerang**, **Waist Orbit**, and **Boot Kick** — with **Left/Right Dominant Hand** support.
- **🏟️ 6 Bespoke Courts & Flexible Formats:** **Classic**, **Colosseum**, **Ricochet**, **Hyperlane**, **Horizon**, and **Pinball** · **1v1, 2v2, 3v3, or 4v4** · **Score Target** (`5–20 PTS`) or **Timed + Sudden-Death OT** (`2–8 MIN`) · **4 AI Tiers** (`CHILL`, `PRO`, `LEGEND`, `GOD`).
  - **Horizon:** Two standard goals and a clear court. No obstacles, shields, tunnels or boost pads. Replaces [Fortress](./docs/archive/fortress.json).
- **🌐 120 Hz Authoritative Online Server (Built for Friends):**
  - **Host → Lobby → Network:** Use **Web** (default, 30 updates/sec) for internet or mixed groups. Choose **LAN** (60 updates/sec) when everyone connects directly to the local server. Both keep the same physics and send button presses immediately.
  - **Curve shots:** Sweep your mouse or aim stick while charging to bend the disc. Online, the server calculates spin from that aim movement; holding a steady aim produces a straight throw.
  - **1-Click Deep-Link Invites** (`COPY INVITE`) + **4-Letter Auto-Join Room Codes** + Host **Open / Locked** toggle.
  - **Seamless Host Migration:** If the host leaves an active match or lobby, the player who has been in the room the longest automatically becomes Host — and the room closes cleanly once no human players remain.
  - **Mid-Match Bot Takeover & 2 Live Spectator Seats:** Join right into an open bot seat mid-match, or watch live on the sideline broadcast camera until a seat opens up.
- **🔐 Guest Cookies + Passkey Accounts + Admin Panel:** Guests start playing instantly with saved progress and can upgrade ("heal up") to a **Face ID / Touch ID / Windows Hello Passkey** account in one tap. Admins manage members, unlocks, leaderboards, and live rooms straight from **Settings → ADMIN**.
  - **Arena Controls → Unlock everything for everyone** opens all locker rewards for current players, guests and new arrivals. Switch it off or restart the server to restore normal locks. Earned rewards, XP and individual admin grants are unchanged.
- **🎨 Athlete Studio, 40-Tier Battle Pass & Skill Arcade:** Build a human athlete, earn 20 Wild Circuit Icons, customize dive trails, stun effects, disc charms and titles, or practice in five mini-games.

---

## 📸 Screenshots

### Live 3D Broadcast & Watch Mode (with Quick Sound / Music Toggles)
![Live 3D Match Broadcast](./docs/img/watch-live.png)

### Unified Play Arena (Offline vs Bots & Online Multiplayer)
![Unified Play Arena](./docs/img/play-arena.png)

### Athlete Studio

- **Build and Hair:** Choose Ace or Jet, set your number (1–99), skin and hair. Style close-ups use a gray fitting head. Drag the live athlete to rotate.
- **Jerseys and Gear:** Compare 18 jerseys with your number, trim and both team colors. Pulse adds Rally, Decibel and Voltage. Heirloom adds Undertow, Hanami and Gilt. Each new design unlocks separately when you earn the first Icon wearing it.
- **Battle Pass:** Select any reward to preview it without equipping it. Choose an earned Icon in the studio to wear it. **My athlete** restores your personal build. Existing XP and reward tiers carry over. The compact `vyro-` look and `star-` selection work in solo, training and multiplayer.
- **Wild Circuit:** 14 human athletes and six beasts. Unlock ten new cuts, three facial hair styles and nine accessories for your own athlete. Riff (tier 8), Fen (moon wolf, 10), Pip (reef axolotl, 15), Raze (sun falcon, 22), Mira (23), Briar (crowned stag, 30), Onyx (basalt ram, 34) and Longwei (jade dragon, 40) are additional rewards alongside the original prizes. All are cosmetic.
- **Match options:** Eclipse courts start with a matte floor. Choose Satin or Glass in Settings; performance mode omits reflections. Players start in open lanes with the keeper in front of goal. Hyperlane starts the disc beside the central glass on the halfway line.
- **Pace:** Players and bots sprint at 12 court units per second, or 11.4 carrying the disc, before lane and trick boosts. Running steps follow the distance covered. The faster pace does not shorten throw charging or match clocks.
- **Footwork:** A 0.22-second juke takes one more 0.30-second plant before the next cut. A normal dive resets in 1.30 seconds, a lone keeper's in 0.75. A diving catch or strip lets you cut again after landing and planting. The readiness meter accounts for recovery and stuns.
- **Court visibility:** The carrier has a soft team-colored shaft of light. Your goal, net and shield fade as you move into your defensive arc; their collision rules are unchanged. The court is wider, with larger tunnel windows, more room to turn at the exits and a wider Ricochet center slot.
- **Match recap:** Switch between Overview, Defense and Shooting. Select a player to inspect individual stats alongside team totals and match highlights.

---

## 🚀 LAN Party Setup Guide (Windows — 3 Minutes)

**Only ONE Windows PC runs the server.** Nobody else downloads anything — friends just open a link in Chrome, Edge, Safari, or Firefox and play!

### Step 1 — Install Two Free Tools (One-Time)
Open **PowerShell** (press the **Windows key**, type `PowerShell`, press **Enter**) and install **Node.js** and **Git**:

```powershell
winget install OpenJS.NodeJS.LTS
winget install Git.Git
```

*(Prefer clicking installers? Grab **Node.js LTS** from [nodejs.org](https://nodejs.org/) and **Git for Windows** from [git-scm.com](https://git-scm.com/download/win), clicking **Next** through the defaults.)*

> **Important:** After both finish installing, **close PowerShell and open a brand-new PowerShell window** so Windows recognizes `node` and `git`.

---

### Step 2 — Download the Game From This GitHub Repo
> **Do NOT use GitHub's "Download ZIP" button!** A ZIP download disconnects from GitHub and **cannot auto-update**. Using `git clone` below keeps the folder linked to GitHub so updates download automatically.

On the GitHub repo page you can grab the URL from the green **`<> Code`** button → **HTTPS**, or just paste these 4 lines straight into your new PowerShell window:

```powershell
cd $HOME\Desktop
git clone https://github.com/bac2day1/laser-league.git
cd laser-league
npm install
```

The repository and folder are still named **`laser-league`**. Existing players can keep their installation, accounts and progress.

---

### Step 3 — Start the Auto-Updating Server

Pick the mode that fits your LAN night and run it inside the `laser-league` folder:

#### Option A — Standard LAN Party *(Fastest, Same Wi-Fi / Router)*
```powershell
npm run server
```
- **Windows Firewall popup (first launch):** Check **Private networks** and click **Allow access**.
- Look in PowerShell for your printed LAN address:
  ```text
  Vyro Disc League server on http://localhost:5177/
    friends on your network: http://192.168.1.42:5177/
    auto-update: ON (checking GitHub every 60s; restarts only when idle)
  ```
- **Leave this PowerShell window open** while everyone plays (you can minimize it).
- *(Optional: want it to check GitHub every **20 seconds** instead of 60 during LAN night? Run `$env:UPDATE_CHECK_SEC="20"; npm run server` instead!)*

#### Option B — LAN + Passkeys (Face ID / Touch ID / Windows Hello) or Remote Friends
Browsers only allow Passkeys on `http://localhost` or an **`https://`** address (not plain `http://192.168.x.x`).

1. **One-time install of Cloudflare Tunnel** *(free, no account required)*:
   ```powershell
   winget install Cloudflare.cloudflared
   ```
2. **Close and reopen PowerShell**, go back into your folder, and run:
   ```powershell
   cd $HOME\Desktop\laser-league
   npm run share
   ```
3. PowerShell starts the same auto-updating server **AND** prints a live HTTPS link for everyone:
   ```text
   ====================================================================
     VYRO DISC LEAGUE IS LIVE WITH HTTPS + PASSKEYS!
     Share this link with friends:  https://bright-nova-arena.trycloudflare.com
     Face ID, Touch ID & Windows Hello Passkeys work out of the box!
   ====================================================================
   ```

| Mode | Command | Auto-Updates? | Best For |
| :--- | :--- | :---: | :--- |
| **🏠 LAN Server** | `npm run server` | ✅ Yes | Fastest LAN play on same Wi-Fi/router (`http://192.168.x.x:5177/`) |
| **🌍 HTTPS + Passkeys** | `npm run share` | ✅ Yes | Passkeys on every friend's device + remote friends (`https://...trycloudflare.com`) |
| **🖥️ Solo / Dev Only** | `npm start` | ❌ No | Quick local testing on your own PC (`http://localhost:5177/`) |

---

### Step 4 — Friends Join (Zero Downloads)
On a new server, **first open `http://localhost:5177` on the server PC** and claim the administrator in Settings → Account. Do this before enabling a public tunnel or reverse proxy. LAN guests can join a match without creating an account.

1. **You (the host):** Open **`http://localhost:5177`** (or your `https://` share link) in Edge/Chrome → click **`PLAY` → `ONLINE` → `CREATE ROOM`**.
2. **Everyone else:** Open the printed **`http://192.168.x.x:5177/`** *(or `https://...trycloudflare.com`)* link in Chrome, Edge, Safari, or Firefox → click **`PLAY` → `ONLINE`** → click your room, enter the **4-letter Room Code**, or open your **`COPY INVITE`** link!

---

## 🔄 How Automatic GitHub Updates Work (Hands-Free!)

As long as you started the server with **`npm run server`** or **`npm run share`**, here is what happens automatically whenever you push new heroes, maps, or fixes to GitHub (`main`):

1. **Checks GitHub automatically:** Every **60 seconds** (or `UPDATE_CHECK_SEC`, minimum `20`s), the server quietly checks `origin/main` for new commits.
2. **Never kicks anyone mid-game:**
   - If a match, lobby, or Skill Arcade session is active, PowerShell prints:
     ```text
     [auto-update] Found 1 new commit on GitHub (origin/main).
     [auto-update] Active game or lobby in progress — will update & restart automatically once idle.
     ```
   - The server **waits patiently** until all rooms and arcade sessions finish.
3. **Auto-downloads, installs & restarts cleanly:** The moment nobody is in a room, the server automatically:
   - Downloads your new push (`git pull --ff-only`)
   - Installs the locked packages (`npm ci --omit=dev --ignore-scripts`) if `package.json` or the lockfile changed
   - Restarts itself on the newest version in under 1 second:
     ```text
     [auto-update] Update complete! Restarting server cleanly...
     [supervisor] Restarting Vyro Disc League with freshly pulled code...
     ```
4. **Friends grab the new content:** Once you see `Update complete!`, everyone just refreshes their browser (`F5` for gameplay/UI updates, or **`Ctrl + Shift + R`** if an existing 3D model or sound was replaced).

**Good to know:**
- **Auto-update trusts `origin/main`.** Anyone who can push there can change the code your server runs. Only host a clone you trust, or set `AUTO_UPDATE=0`.
- **Don't edit code directly on the LAN host PC** — if tracked files have local edits, the updater skips pulling so it won't overwrite your changes. (Accounts, leaderboards, and custom music live in separate data/audio folders and are always preserved!)
- **To stop the server:** Click the PowerShell window and press **`Ctrl + C`**.
- **To start it again later:** Open PowerShell and run:
  ```powershell
  cd $HOME\Desktop\laser-league
  npm run server
  ```

---

## 🛠️ LAN Party Troubleshooting (Windows)

**Repeat the checks** from the repository root after installing dependencies:

- `npm run test:lan` — starts a disposable loopback server and exercises eight seats, host migration and a spectator substitution. No live accounts or scores are used.
- `npm run audit:courts` — checks roster assets and runs two simulated minutes of eight GOD bots on every court.
- `npm run audit:frames -- http://127.0.0.1:5177 --gate` — with a local server running and Chrome installed, measures 20 seconds of native 4K Ultra in a fresh browser profile. Use `BROWSER_CHANNEL=msedge` for Edge. Add `--uncapped` to measure engine throughput rather than the browser's default frame cadence. The gate fails if the 99th-percentile frame exceeds 6.94 ms or any frame exceeds 50 ms. Neither run measures monitor scanout.
- To include a real rendered eighth seat in the disposable LAN test, set `$env:LL_FRAME_AUDIT='1'`, run `npm run test:lan`, then `Remove-Item Env:LL_FRAME_AUDIT`. This optional performance gate requires Chrome or Edge and can fail even when all multiplayer correctness checks pass.
- For an isolated manual rehearsal, set `LL_DATA_DIR` to an empty private directory **outside** the checkout, `LL_BIND_ADDRESS` to `127.0.0.1`, and run `npm start`. Leave them unset for normal LAN hosting.

| Issue | Quick Fix |
| :--- | :--- |
| **`'node'` or `'git'` is not recognized** | Close PowerShell and open a **new** PowerShell window (required once after installing). |
| **Friends can't open `http://192.168.x.x:5177/`** | 1) Confirm everyone is on the **same Wi-Fi** (not a "Guest" Wi-Fi).<br>2) In Windows **Settings → Network & internet → Wi-Fi**, set the network profile to **Private**.<br>3) Run PowerShell **as Administrator** once and paste:<br>`New-NetFirewallRule -DisplayName "Vyro Disc League Server" -Direction Inbound -Protocol TCP -LocalPort 5177 -Action Allow` |
| **Multiple `friends on your network` IPs printed** | Share the `192.168.x.x` or `10.x.x.x` address (extra lines are usually VPN or virtual adapters). |
| **Pushed to GitHub, don't see it yet** | Check the PowerShell window: wait up to 60s for `[auto-update] Update complete!`, make sure nobody is sitting in an open lobby, then have friends press **`Ctrl + Shift + R`**. |
| **Passkeys unavailable on a friend's PC** | Normal on plain `http://192.168.x.x` — friends can play as **Guest** (progress still saves!) or with a backup password, or you can switch to **`npm run share`** for HTTPS Passkeys. |

> **Hosting permanently on your own domain (`https://play.yourdomain.com`)?**
> Point Caddy, Nginx, or a named Cloudflare Tunnel to `http://localhost:5177`, and start the server with:
> ```powershell
> $env:TRUST_PROXY="1"; $env:PUBLIC_ORIGIN="https://play.yourdomain.com"; npm run server
> ```
> *(Mac / Linux: `TRUST_PROXY=1 PUBLIC_ORIGIN=https://play.yourdomain.com npm run server`)*

> **Running in Docker?** Every push to `main` builds `ghcr.io/bac2day1/laser-league:latest` ([docker.yml](./.github/workflows/docker.yml)). Run it with a volume on `/data` and `TRUST_PROXY=private`, `PUBLIC_ORIGIN`, `WEBAUTHN_RP_ID`. A container's loopback isn't reachable, so also set `LL_SETUP_FROM_LAN=1` and claim the admin from your home network (`http://<server-ip>:5177`) *before* publishing the proxy host. Add the label `com.centurylinklabs.watchtower.enable=true` and Watchtower will pull each new image automatically.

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
| `TRUST_PROXY` | `0` *(`1` via `npm run share`)* | Trust loopback HTTPS reverse proxy headers (`cloudflared`, Caddy, Nginx); `private` also trusts proxies on private-network addresses (Docker) |
| `LL_SETUP_FROM_LAN` | `0` | Allow the first-admin claim from a private-network address (no proxy headers), for Docker installs |
| `LL_DATA_DIR` | `./data` | Folder for accounts, scores and boards (must be outside the checkout) |
| `PUBLIC_ORIGIN` | *(auto)* | Lock WebAuthn passkeys to your fixed `https://domain.com` origin |
| `WEBAUTHN_UV` | `preferred` | Set to `required` to force biometric/PIN verification on every passkey sign-in |
| `TICK_HZ` / `SNAP_HZ` | `120` / `60` | Server physics rate / LAN update rate (capped by physics). Web rooms use 30 updates/sec. |

### Equipment studio (opt-in preview)
With the server running, open [Equipment studio](http://localhost:5177/game/design-studio.html).

- **Body test:** compare the legacy Saint (KayKit Pro) with the native Ace body in the same Signal uniform. Switch between Ready, Sprint and Windup. The legacy gallery remains a comparison tool, not the normal player selector.
- **[Moves](http://localhost:5177/game/design-studio.html?view=moves&athlete=jet&move=pickup):** try all eight match athletes. Inspect 42 moves and sequences, including a running pickup, a plant and cut, and a defensive closeout. Pause, drag the timeline or step in 1/60-second increments. Incoming and outgoing angles are relative to the athlete; throws on the dominant side use a forehand flick. Half speed and Left hand affect only the preview; training uses the game's hand preference and normal speed.
- **[Sequences](http://localhost:5177/game/design-studio.html?view=moves&move=stridePass&aim=-55&feed=70):** compare Catch, carry & pass, Low catch & pivot, and Give & go. For throws behind the runner, the preview shows a plant, turn and return to the original running line. Drag the timeline or jump to Catch, Gather or Release, then rotate the view or resume playback. Links beneath the selector open the reference plays at the relevant timestamps. Sustained running with possession is a Vyro adaptation, not an Ultimate rule.
- **Dives:** compare the [diving catch](http://localhost:5177/game/design-studio.html?view=moves&move=diveCatch&slow=1) with the [tackle](http://localhost:5177/game/design-studio.html?view=moves&move=tackle&slow=1) and [strip](http://localhost:5177/game/design-studio.html?view=moves&move=strip&slow=1). Jump to Launch, Contact or Recover. Tackles and strips are Vyro contact plays, not Ultimate moves. Both stun the opponent on a successful hit. If the opponent has the disc, the diver takes possession immediately and keeps it through the slide. Jukes, grab immunity and home-zone protection still apply.
- **[30-second rally](http://localhost:5177/game/design-studio.html?view=moves&move=rally):** a looping, choreographed 2v2 drill, not a bot match. Drag the timeline to pause on a cut, fake, diving catch or quick return. Orbit and zoom to inspect foot placement and grip.
- **[Watch live 4v4](http://localhost:5177/game/?view=3d&finish=daybreak&cut=pro&jersey=slipstream&collection=signal&practice=ace&match=watch&level=god&court=colosseum)** or **[play as Cyan #7](http://localhost:5177/game/?view=3d&finish=daybreak&cut=pro&jersey=slipstream&collection=signal&practice=ace&match=play&level=legend)** from the studio. Choose any of six courts and four bot levels. First to five, no XP or records. Watch at half speed or wide angle. Take over #7 to return to full speed, or hand control back without resetting the score or changing difficulty.
- **Play review:** while watching, choose **Review** to pause the local match. Replay the last five seconds of the current point on an isolated 3D stage. Follow a player or the disc, orbit, zoom or step one recorded frame at a time. **Back to live** resumes the same match. Poses stay in memory; no video, network replay or saved match is created.
- **Bot play:** After turnovers one defender presses while available teammates protect the middle and track the deepest runner. Teammates can screen, tackle a pursuer and roll into space. Keepers read the incoming path from long range and need time to adjust to redirects and rebounds. God reacts first, followed by Legend, Pro and Chill. No tier gets a different collision radius, throw cap or stun duration.
- **Head to head:** compare Orbit and Signal, or choose Flight or Vector for the first pair. Each collection has three jersey designs.
- **Proportions:** compare four builds, including the Pro prototype with a tapered torso and continuous arms. In **[All heroes](http://localhost:5177/game/design-studio.html?view=roster&gallery=looks&compare=jet)**, search by hero or outfit, browse one portrait per hero or every look, and compare with a match athlete or uniform trial.
- **Training:** opens Classic on Cyan with the selected uniform, court finish and athlete. Browser Back restores the studio selections. The preview does not install outfits, change collision sizes or replace the normal game launch.

The arena uses the original dark metal disc with two glowing team rings, drawn 0.72 court units across. Ace stands 3.5 units tall. The studio preserves that ratio at its close-up scale. Both throw styles use the same relaxed running grip until charging, with the thumb and fingers on opposite faces of the rim. These visual changes do not change collision sizes or bank physics. The training Solar feed moves to the open side of the keeper area when the direct line is blocked.

Run `node --test tools/athlete-moves.test.mjs tools/lan-audit.test.mjs` for movement and match regression tests. With the local server and Chrome available, run `node tools/exhibition-audit.mjs` to check both rigs, grip, head movement, play review, handoff, record isolation and rematches. Pass the local server URL as the first argument for a different port. Add `--full` to watch an uninterrupted God rematch through the final score and check live hand, foot and disc positions on every play frame.

To rebuild the two athlete rigs, extract the Standard versions of [Universal Base Characters](https://quaternius.itch.io/universal-base-characters), [Animation Library 1](https://quaternius.itch.io/universal-animation-library) and [Animation Library 2](https://quaternius.itch.io/universal-animation-library-2). Using Blender 5.2, run these from the project root for Ace. Repeat both commands with `jet` appended as the last argument for Jet:

```powershell
blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python tools\build-quaternius.py -- "C:\path\to\Universal Base Characters[Standard]"
blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python tools\build-ace-motion.py -- "C:\path\to\Universal Animation Library[Standard]\Unreal-Godot\UAL1_Standard.glb" "C:\path\to\Universal Animation Library 2[Standard]\Unreal-Godot\UAL2_Standard.glb"
```

The second step fits human motion clips to the dressed 65-joint model. Ace uses a disc-specific backhand instead of the generic overhand throw: the feet plant, the hips turn and the hand closes around the rim. Incoming passes cue a two-palm trap or a rim catch. The studio shows the full pull in slow motion; the game releases immediately on input. Ace does not use the 23-joint Hero Foundry importer.

### Custom Arena Music
The homepage starts with **Kawaii House 10**, then crossfades through the shuffled soundtrack. If your browser blocks autoplay, tap Play music, click the page, or press a key. Watch mode isn't required.

Drop any `.mp3`, `.ogg`, `.wav`, or `.m4a` files into `assets/audio/music/` — they automatically join the in-game music player!

---

## 🔒 Security

- Report vulnerabilities privately via **Security → Report a vulnerability** — see [SECURITY.md](./SECURITY.md).
- Claim the administrator on `http://localhost:5177` **before** exposing a tunnel or reverse proxy.
- Behind a proxy set `TRUST_PROXY=1` and `PUBLIC_ORIGIN`; the server then rate-limits sign-ins by the proxy-reported client address.

---

## 📜 License & Credits

Vyro Disc League is free software under the **[GNU Affero General Public License v3.0 or later](./LICENSE)** (`AGPL-3.0-or-later`).

If you run a modified version as a network service, the AGPL requires you to offer your players the source of your changes — publishing your fork on GitHub and linking it from your server is enough.

Third-party material:

| Item | Source | License |
| :--- | :--- | :--- |
| Hero, prop and animation models (`assets/kk/`, except `trial/`) | [KayKit](https://kaylousberg.com) by Kay Lousberg | CC0 1.0 |
| Ace and Jet athletes (`assets/kk/trial/ace.glb`, `jet.glb`), adapted from both Superhero bodies, hairstyles and beard | [Quaternius Universal Base Characters, Standard](https://quaternius.com/packs/universalbasecharacters.html) | CC0 1.0 |
| Signature shoulder, wrist and knee gear, Sirocco's hood | [Quaternius Modular Character Outfits – Fantasy](https://quaternius.com/packs/modularcharacteroutfitsfantasy.html) | CC0 1.0 |
| Wild Circuit (`assets/kk/trial/gear/circuit.glb`) | Original sculpts plus Silk adapted from [Quaternius Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html) and the hood above. Rebuild with Python + NumPy: `python tools/build-wild-circuit.py "<base characters Standard zip>" "<fantasy outfits Standard zip>"`. | Original work under repository license; Quaternius inputs CC0 1.0 |
| Finished shorts prints only (see `tools/build-signature-gear.py`) | Quaternius [Fantasy Races](https://quaternius.com/packs/charactersfantasyraces.html) and [Bestiary](https://quaternius.com/packs/bestiarydungeonmonsterskit.html) | [QAL](https://quaternius.com/license.html); no redistribution of the source packs |
| Native movement and reaction clips (`assets/kk/trial/ace-motion.glb`, `jet-motion.glb`) | Quaternius Universal Animation Libraries [1](https://quaternius.itch.io/universal-animation-library) and [2](https://quaternius.itch.io/universal-animation-library-2), Standard | CC0 1.0 |
| Fredoka / Rajdhani fonts (`assets/fonts/`) | Fredoka Project Authors / Indian Type Foundry | SIL OFL 1.1 ([Fredoka](./assets/fonts/Fredoka-OFL.txt), [Rajdhani](./assets/fonts/Rajdhani-OFL.txt)) |
| [three.js](https://threejs.org), [ws](https://github.com/websockets/ws), [SimpleWebAuthn](https://simplewebauthn.dev), [Playwright](https://playwright.dev) | npm | MIT / MIT / MIT / Apache-2.0 |
| Arena soundtrack (`assets/audio/music/`) | Songs by the Suno accounts credited in [Music credits](#music-credits) | Not covered by the AGPL grant; rights stay with the creators |
| Sound effects | Synthesized in code (`game/audio.js`) and studio samples (`assets/audio/sfx/`) | AGPL, like the rest of the code |

### Music credits

The game shows a short "♪ title · artist" note (linked to the song) whenever a song starts, and lists the current song in Settings. Titles, artists and links live in [`assets/audio/music/credits.json`](./assets/audio/music/credits.json).

| Song | Artist | Link |
| :--- | :--- | :--- |
| Steal the Sun | [@bac2day1](https://suno.com/@bac2day1) | [Suno](https://suno.com/song/c4a9f7a1-1176-43f1-8553-9d418e2be113) |
| Gravity is Optional | [@bac2day1](https://suno.com/@bac2day1) | [Suno](https://suno.com/song/85b12c3c-4b60-4af9-bad8-c9da927276a7) |
| Full Court Fever | [@bac2day1](https://suno.com/@bac2day1) | [Suno](https://suno.com/song/29153d85-0ba1-421a-b314-36e985633255) |
| Catch These Hands | [@bac2day1](https://suno.com/@bac2day1) | [Suno](https://suno.com/song/5a380c7b-ee53-480d-9ccb-fea0b566a9d5) |
| Solar Flare | [@bac2day1](https://suno.com/@bac2day1) | [Suno](https://suno.com/song/bbfa53be-0930-4376-ade3-21a3d7cbb219) |
| Velvet Velocity | [@bac2day1](https://suno.com/@bac2day1) | [Suno](https://suno.com/song/a7648b96-8980-4b4e-8927-377241da774d) |
| No Look Necessary | [@bac2day1](https://suno.com/@bac2day1) | [Suno](https://suno.com/song/83fa9faf-60b4-48ca-9f5f-469dc5a7158d) |
| Rebound Theory | [@bac2day1](https://suno.com/@bac2day1) | [Suno](https://suno.com/song/437e922a-ffc4-4b73-96f5-16d74eac7df2) |
| Zero Seconds Left | [@bac2day1](https://suno.com/@bac2day1) | [Suno](https://suno.com/song/6d9e4633-5f20-44ca-a758-0455175e4d3a) |
| Run It Back | [@bac2day1](https://suno.com/@bac2day1) | [Suno](https://suno.com/song/5770a598-afd3-4139-a823-b10804a348ad) |
| Quell | Namgung Danbi ([@danbi](https://suno.com/@danbi)) | [Suno](https://suno.com/song/9f0a51bf-cf32-4b22-82c6-82bdb6c183bf) |
| Organic | BewitchingDistortions740 ([@bewitchingdistortions740](https://suno.com/@bewitchingdistortions740)) | [Suno](https://suno.com/song/f35ddfa7-e15d-4c8b-a302-863c1071ea02) |
| Kawaii House 10 (opens every fresh page load) | 레스티나 ([@restina](https://suno.com/@restina)) | [Suno](https://suno.com/song/4c2a351a-6f33-4cfb-8ffa-6379fe70f455) |

