# Vetted KayKit Parts Catalog (Rig_Medium)

Consult this catalog **BEFORE** pitching outfits or writing Blender recipes. Every part below has been verified in production on `Rig_Medium` (`23` bones, `hipsY = 0.406`, `49` animations in `assets/kk/anims.glb`).

---

## 1. Heads, Faces & Expressions (Zero Duplicates Across a Squad!)
| Source Character | Expression & Vibe | Facial Hair / Ears | Notes & Pitfalls |
|---|---|---|---|
| `hiker` | Warm friendly smile | **Full thick beard** (`#a65835`, `z < 1.62`) + short hair (`z >= 1.62`) | Best for bearded men; strip hair above `z=1.72` under hats + call `seal_hat_head()`. |
| `paladin` | Determined warm smile | **Medium trimmed beard** (`#4a5155`) + chunky spiky hair (`#5f4841`) | Beard region (`#4a5155`, `z < 1.66`) also tucks cleanly inside `rogue-hooded`! Spiky hair (`#5f4841`) is great for anime/hero hair (add inner skull core to seal back). |
| `driver` | Wide confident athletic grin, bold brows | **Clean-shaven** (or tint `#f5bd98` at `y < -0.14, z < 1.46` for subtle **scruff**!) | Smooth closed 360° skull; best clean-shaven or scruff male head. |
| `protagonist-b` | Cheeky youthful smirk | Clean-shaven, sleek hair cap (`#2373b3`) | Trim hair above `z=1.66` under caps + `seal_hat_head()`. |
| `magicalgirl` | Cute upturned smile + eyelashes | Clean-shaven, slim curved brows | Strip bulky duplicate brows (`y < -0.32, z < 1.86`) if pairing with `protagonist-b` hair cap. |
| `helper-a` | Big joyful open toothy grin + eyelashes | Pointed elf ears — **clamp `|x| > 0.46` inward** for natural human ears! | Requires inner skull core behind head when hair is swapped. |
| `rogue-hooded` | Calm, serene smile | Hood UP (`#008353`, `825f`), bangs (`#985741`) | Never stack wide visor glasses inside hood (clips!). Combines cleanly with `driver` shades or `paladin` trimmed beard. |
| `spaceranger-flightmode` | Full sealed sci-fi helmet + visor (`_Helmet` + `_Helmet_Visor`) | Non-human helmeted cyber look | Always `drop_islands` the asymmetric `+X` mic boom (`x > 0.10, y < -0.05, z < 1.38`) and add dark inner head/neck plug! |

### 4-Tier Facial Hair Standard (Never Glue Primitive Chin Boxes!)
1. **Clean-shaven:** `driver` or `protagonist-b` head.
2. **Subtle scruff:** `driver` head with lower-jaw skin (`y < -0.14, z < 1.46`) tinted slightly warmer/darker than skin.
3. **Medium trimmed beard:** `paladin` head (`#4a5155` beard region).
4. **Full thick beard:** `hiker` head (`#a65835` below `z = 1.62`).

---

## 2. Torso Silhouettes (Pick the Exact Garment Cut!)
| Garment Look | Recommended Source | Why / Required Cleanup |
|---|---|---|
| **Tailored Suit / Tuxedo Blazer** | `driver` `_Body` | Clean waist-length blazer ending right at the belt (`z=0.47`) with crisp white V-shirt opening (`#d4dbde`, `z >= 0.84`) + waistcoat zone (`0.62..0.84`). Pair with `vampire` French-cuff arms & dress shoes + raycast lapels & wide tie/bow tie via `chest_surf()`. **NEVER** use `protagonist-b` (puffer!) or `vampire` `_Body` (knee-length robe!). |
| **Button-Up Flannel / Collared Shirt** | `werewolf-man` `_Body` | Authentic collared button-up shirt tucked into jeans with leather belt (`#995841`) & buckle (`#808a8f`). Add flush pearl buttons via `chest_surf()`. **NEVER** use `hiker` `_Body` (mountain-climbing straps!). |
| **Full-Length Hoodie / Puffer / Tech Vest / Bomber** | `protagonist-b` `_Body` | Full-length casual jacket over shirt. Always call `drop_chest_badges` (`x < -0.15, y < -0.20, 0.88..1.12`) to remove lapel pins while keeping inner jacket lining at `x = ±0.136`, and map `#f5bc97` below `z=1.06` to shirt (zero midriff!). |
| **Multi-Panel Ski Parka / Racing Suit** | `hiker` `_Body` | Rugged multi-panel winter/technical jacket with native color-blocked panels (zero pasted-on stripes!). |
| **Athletic Jersey / T-Shirt / Fleece** | `driver` `_Body` | Smooth full-length torso; clean collar trim (`#d4dbde`). Add sculpted chest logos (e.g. `aTm`, 4-square badge) strictly via `chest_surf()` raycast. |
| **Women's Crop-Top Jacket** | `protagonist-a` `_Body` | Intentional crop-top silhouette ONLY for female/cropped designs — **NEVER** use on full-length men's skins! |
| **Stealth Cloak / Assassin** | `rogue-hooded` `_Body` + `_Cape` + `_Mask` | Full hooded stealth outfit with belt & tunic. |

---

## 3. Arms & Hands (No Jagged Slicing, No Puffy Skin Sleeves!)
- **Sleeveless / Short-Sleeve Athletic:** `actionfigure` `_ArmLeft/_ArmRight` — genuine smooth bare athletic KayKit arms (`|x| = 0.09..0.97`, zero puffy wrist cuffs!). Color `|x| < 0.36` as short sleeve or full arm as skin.
- **Rolled-Sleeve Flannel:** `werewolf-man` `_ArmLeft/_ArmRight` — native rolled flannel sleeves (`#ce323c`) + bare forearms (`#f5bd98`).
- **Cuffed Button-Up Shirt Long Sleeves:** `farmer-a` `_ArmLeft/_ArmRight` — crisp shirt sleeves (`#d4dbde`) + bare hands (`#f5bc97`).
- **Tailored Suit French-Cuff Sleeves:** `vampire` `_ArmLeft/_ArmRight` — coat sleeve + crisp white French shirt cuff (`#d4dbde`) + bare hand (`#e7cdb3`).
- **Hoodie / Jacket Long Sleeves (bare or gloved):** `protagonist-a` `_ArmLeft/_ArmRight` — full sleeve + wrist cuff + full hand mapped cleanly to `skin` OR solid `glove` (NEVER slice hands mid-palm!).

---

## 4. Legs & Footwear
- **Casual Pants / Jeans / Chinos + Sneakers:** `protagonist-b` `_LegLeft/_LegRight` (map knee skin `#f5bc97` to `pants`).
- **Athletic Shorts + Socks + Sneakers:** `protagonist-b` `_LegLeft/_LegRight` (keep knee `#f5bc97` as `skin`).
- **Snow Boots / Hiking Boots / Cowboy Boots:** `hiker` `_LegLeft/_LegRight` or `werewolf-man` `_LegLeft/_LegRight`.
- **Tailored Dress Trousers + Dress Shoes:** `vampire` `_LegLeft/_LegRight`.

---

## 5. Headgear & Eyewear Rules
- **Baseball Cap:** `protagonist-a` `_Head` cap regions + strip head hair above `z=1.72` + `seal_hat_head()`.
- **Knit Ski Beanie:** **NEVER** use `hiker` `_Hat` (it has a cap bill & rear flap that clip goggles!). Always use sculpted bill-free `add_beanie()` + curved `add_ski_goggles()` seated on the knit cuff.
- **Cowboy / Sun Hat:** `farmer-a` `_Hat`.
- **Eyeglasses:** `protagonist-a` `_Glasses` front rims/lenses ONLY (`DEL` where `y >= -0.39`) + solid curved `finish_glasses_stems()` clearing the temples (`|x| = 0.476`) and hooking behind the ears (`y = +0.095`). Lenses MUST be non-emissive clear optical glass (`Emission Strength = 0`, `Alpha = 0.14`).
- **Sunglasses:** `driver` `_Sunglasses` (already reaches `|x| = 0.485, y = +0.181` cleanly over ears!).
- **NEVER** stack eyeglasses underneath ski goggles, FPV goggles, or racing helmets.
