---
name: kaykit-hero-foundry
description: End-to-end KayKit Hero Foundry pipeline for Laser League. Takes one or more photos or concept images, converts HEIC/JPG/PNGs, groups photos per person into visual collages, gathers/generates metadata (names, backstories, themes), pitches visual outfits & unlimited alt skins, forges authentic KayKit Rig_Medium (23-bone, 49-animation) 3D GLB heroes in Blender 5.2 with mandatory 0-hole/360° QA verification, iterates on producer feedback, and installs approved heroes into the game library.
---

# KayKit Hero Foundry Skill

Use this skill whenever the user wants to:
- Turn photos (friends, family, references, concept art) into flattering KayKit-styled 3D characters with switchable outfits.
- Add new heroes or unlimited alternate skins to the Hero Foundry Library (`assets/hero-foundry/library.json` + `http://localhost:5177/assets/hero-foundry/index.html`).
- Iterate, polish, or fix defects on existing heroes/skins.
- Install approved heroes & skins into the live Laser League game roster.

## Core Principles (Non-Negotiable)
- **Flattering KayKit Caricature Craft:** Heroes must look like authentic KayKit characters (chunky charming proportions, real KayKit faces/hands/jackets/helmets/hair from `V:\repo\kaykit-library\data\collection\` combined with clean custom accents) — NEVER crude primitive mannequins or jagged triangle-sliced "AI junk".
- **Universal KayKit Rig (`Rig_Medium`):** Every hero and every alt skin MUST inherit the exact untouched 23-bone `Rig_Medium` skeleton from `V:\repo\laser-league\assets_src\kaykit\_build\protagonist-a.glb` (`hipsY = 0.406`, T-pose, feet at `Y = 0`, facing `+Z` in glTF / `-Y` in Blender) so all 49 clips in `assets/kk/anims.glb` play identically to native KayKit characters.
- **Zero-Defect Mandatory QA Gate:** Every forged GLB MUST pass `node tools/hero-foundry/qa.mjs` before showing to the user:
  - `23/23` exact `Rig_Medium` bones & untouched rest transforms
  - `49/49` `assets/kk/anims.glb` clip bindings
  - **`0` hole clusters** on the 360° backface-exposure scanner (`tools/hero-foundry/scan_holes.py`)
  - No jagged coordinate-sliced hands (use clean full KayKit gloves/bare hands)
  - No leftover floating lapel pin badges (`drop_chest_badges` at `x < -0.15`, preserving inner jacket lining at `x = ±0.136`)
  - No duplicate overlapping eyebrows when combining KayKit heads + hair caps
  - Visual inspection of front + back + 3/4 renders before reporting done!
- **Privacy & Git Hygiene:** Personal photos and generated photo collages MUST stay inside `assets/hero-foundry/private/` (gitignored). Never commit personal photos.

---

## The 5-Stage Foundry Workflow

### Stage 1 — Photo Ingest & Person Grouping
1. If any input photos are `.HEIC`, convert them locally to `.jpg` via Windows WIC (`PresentationCore` `BitmapDecoder` → `JpegBitmapEncoder`) into `assets/hero-foundry/private/<batch>/raw/`.
2. Run real automated face detection + 128-D biometric clustering (`tools/hero-foundry/detect_faces.ps1` + `tools/hero-foundry/biometric_group.mjs`) across EXIF-baked normalized JPEGs so EVERY single face gets an exact pixel bounding box and biometric person cluster (NEVER eyeball or guess crop coordinates!).
3. Generate individual subject-centered, cyan-ringed interactive photo tiles (`tools/hero-foundry/build_tiles_from_biometrics.mjs`) into `assets/hero-foundry/private/<batch>/tiles/` and populate `intake[].shots` in `assets/hero-foundry/library.json` so the user can **✓ Accept / ✕ Reject / ⇄ Reassign** any tile live in Tab 2 (`Photo Intake`), plus collapse single-shot unmatched faces into a `triage_extras` card.
4. Register draft intake profiles in `assets/hero-foundry/library.json` under `intake[]` with generated placeholder names, personality/backstory seeds, and photo tags.

### Stage 2 — Confirm & Enrich (Human-in-the-Loop)
1. Direct the user to the **Intake · Photo Groups** tab in `http://localhost:5177/assets/hero-foundry/index.html`.
2. Let the user visually review each photo collage to:
   - Assign real names / gamer tags
   - Fix any photo-to-person grouping errors
   - Choose who to include vs. skip
   - Add backstory, personality, or extra skin wishes (no limit on alt skins!)
3. Ingest the user's feedback (pasted JSON or chat instructions) and update `assets/hero-foundry/library.json`.

### Stage 3 — Visual Outfit & Skin Pitches
1. **MANDATORY:** Read `.github/skills/kaykit-hero-foundry/parts-catalog.md` BEFORE drafting any hero or skin recipe! Match every hero's real-life build, facial hair tier (clean-shaven / scruff / trimmed beard / full beard), garment cut (waist-length blazer vs. button-up flannel vs. multi-panel parka vs. jersey), sleeve type (smooth bare `ActionFigure` arms for short-sleeve/sleeveless, French-cuffed `Vampire` arms for suits, rolled `Werewolf_Man` arms for short flannel), and eyewear directly to vetted KayKit parts.
2. For each included person, generalize what they wear across their photos (plus any custom skin instructions) into rich **Outfit Pitch Cards** in `library.json` (`pitches[]`):
   - Distinct theme name, color-block palette, and exact vetted KayKit part recipe from `parts-catalog.md`.
   - Give every member of a group **unique styling** (e.g. distinct suit cuts, vest colors, and colorful wide ties / winged bow ties — never clone one generic outfit across everyone!).
3. Wait for user approval / tweaks per pitch before forging 3D models.

### Stage 4 — Forge, 10-Point Aesthetic Gate, QA & Iterate
1. Build each approved hero + alt skin in Blender 5.2 (`C:\Program Files\Blender Foundation\Blender 5.2\blender.exe`) using `tools/council-heroes/opus/heroforge.py` / `tools/hero-foundry/forge_friends.py`, outputting `assets/hero-foundry/models/<hero_id>/<skin_id>.glb`.
2. **Mandatory 10-Point Rev-1 Aesthetic Checklist (verify EVERY item before showing the user!):**
   1. **Zero unintended midriffs:** Men's full-length jackets/hoodies/suits NEVER use `Protagonist_A_Body`.
   2. **Natural short-sleeve arms:** Short-sleeve/sleeveless skins use smooth `ActionFigure_ArmLeft/Right` (never puffy `Protagonist_A` cuffs painted skin).
   3. **Tailored suits & real flannels:** Suits use waist-length `Driver_Body` blazer + `Vampire` French cuffs & dress shoes (never puffers or knee-length robes); flannels use `Werewolf_Man_Body` button-up shirts (never `Hiker` climbing straps).
   4. **Raycast-seated chest attachments:** Ties, bow ties, pocket squares, buttons, and logos MUST be positioned with `chest_surf()` raycast — never hardcoded Y values that float or clip.
   5. **Zero pasted-on tape stripes:** Use native KayKit multi-panel garment color-blocking instead of extruded `decal()` lines across shirts/flannels/camo.
   6. **Human faces & 4-tier beards:** Vary KayKit faces across heroes; NEVER glue primitive boxes onto faces for goatees/beards.
   7. **Clean eyewear & ear-reaching stems:** Non-emissive clear optical glass (`Emission = 0, Alpha ≈ 0.14`); trim `Protagonist_A_Glasses` stubby temples (`y >= -0.39`) and add solid `finish_glasses_stems()` hooking over the ears; NEVER double-stack glasses under goggles/helmets; FPV/racing goggles sit directly over the eyes (`z ≈ 1.61`).
   8. **Bill-free knit beanies & sealed hats:** Never use `Hiker_Hat` as a ski beanie; seal every cap/beanie/helmet with `seal_hat_head()` so upward-looking under-hat rays find `0` holes.
   9. **Clean hands & badge-free jackets:** Full clean hands/gloves (never slice mid-palm); `drop_chest_badges()` strictly at `x < -0.15` so jacket lining at `x = ±0.136` stays sealed.
   10. **Strict 360° QA Pass:** Run `node tools/hero-foundry/qa.mjs --hero <ids>` (includes upward-looking under-hat rays in `scan_holes.py`) and verify `23/23` bones, `49/49` clips, and **`0` hole clusters** on every single skin.
3. Update `assets/hero-foundry/library.json` and review all skins side-by-side in `http://localhost:5177/assets/hero-foundry/index.html` using the **All Skins Side-by-Side** toggle and **Front / Back / Left / Right** quick-angle buttons!

### Stage 5 — Release & Update Anytime in Laser League
Install or update approved heroes & unlimited alt skins straight into Laser League with one command:
```powershell
node tools/hero-foundry/install.mjs --all
# or single hero update:
node tools/hero-foundry/install.mjs --only saint
```
This copies all QA-passing GLBs into `assets/kk/custom/<hero_id>__<skin_id>.glb` and writes `shared/foundry-roster.js` with a fresh `ver` timestamp — automatically busting browser GLB caches AND Locker IndexedDB portrait caches so updates appear live on reload!
