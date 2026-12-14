# PMX models & skinned avatars (local, opt-in)

BloxIt ships **no third-party character art**. This document describes the
opt-in, user-run pipeline that renders a locally obtained MMD PMX model as
the local player's avatar — originally built so the **Mambo chibi**
(Matikanetannhauser, Uma Musume) model could be tested in the Chibi
Platformer.

## Attribution & licensing (read first)

The Mambo chibi PMX is a **fan port of commercial IP**, © **Cygames**.
Source: `[MMD] Mambo Chibi Model DL` by **photon56** on DeviantArt, with
`Port by me` / `Model by cygames` in the PMX header comment; porter's rules:
"NO NSFW and Violence; Credit me if you want". A second source is *Mambo 3d
model* by MichelezRose (CC BY-NC 3.0, non-commercial, attribution).

- The PMX, its PNG textures and the generated JS asset are **gitignored**
  (`assets/models/`, `*.pmx`, `*.pmd`, `*.vmd`, `*.glb`, `*.vrm`).
- Neither GitHub Actions workflow downloads a model, runs the importer, or
  bundles `assets/**`. `electron-builder.*.yml` `files:` deliberately does
  **not** include `assets/**`.
- Releases, `.deb`s, AppImages, tarballs and the repo contain importer
  *source* and docs only.
- Use is **local, personal, non-commercial playtesting only**. Do not
  redistribute the model or generated asset.

## Pipeline

```
user-downloaded Mambo.zip
   → Mambo/Mambo.pmx + Mambo/textures/*.png
   → node scripts/import-model.js --pmx ... --out assets/models/mambo.js
   → BF.Models.Mambo  (bloxit-model-1, classic <script>, gitignored)
   → js/model.js: instantiate + textures + CPU skinning + BF.Rig animation
   → js/render.js: createSkinnedAvatar / draw hook
   → js/main.js: replaces localRec's blocky avatar (opt-in, default off)
```

Run: `assets/models/README.md` has the exact commands. `js/model.js`
injects `assets/models/mambo.js` at boot via a classic `<script>` tag — no
`fetch`, no CORS, works from `file://` and Electron's `app.asar`.

## 9mm pistol model (local, CC BY 4.0)

`scripts/import-glb.js` converts a locally downloaded GLB/glTF prop into a
gitignored `assets/models/pistol.js` (`bloxit-model-1`, base64 arrays +
data-URI textures). Recommended source: **"Pistol" by vinish.dev**,
https://vinish.dev/free-3d-models/weapons → https://models.vinish.dev/weapons/pistol.glb,
**CC BY 4.0** (attribution: `"Pistol" by vinish.dev, CC BY 4.0`). It has
separate `Frame`/`Slide`/`Magazine` parts and baked textures. CC0 alternatives:
loafbrr_1 on OpenGameArt, or Quaternius' CC0 pistol GLB. **Never commit the
GLB, the generated JS, or any texture**; no CI step downloads one. The
viewmodel uses the imported mesh in first person (one draw per material
group) and falls back to procedural boxes when absent. Weapon assets are
excluded from `Models.assetNames()` so the pistol can never become the
player avatar.

**Default avatar:** once imported, the skinned model is used for **every
player in every game** (bundled worlds, saved places, Studio Play, Solo and
with bots) — `main.js rigFor()` picks it for the local player and bots,
with a concurrency cap (1 on the Performance preset, 6 otherwise) to protect
the 4GB-laptop budget. Without an imported asset the original 7-box avatar
is used, so fresh clones and CI remain unchanged. Expressions, animations
and clothing physics work the same in all games.

## `bloxit-model-1` asset format

One plain JS assignment: `BF.Models.Mambo = {...}`. Numeric data is base64
of LE typed arrays; textures are `data:image/png;base64,...` URIs.

| Field | Meaning |
|---|---|
| `format`, `name`, `license`, `credits`, `scale` | metadata; scale = PMX units → studs (5 / bbox height) |
| `arrays.{pos,norm,uv,idx,boneIdx,weight}` | `{type:'f32'\|'u16'\|'u8', data:'base64'}`; 4 bone indices/weights per vertex |
| `groups[]` | `{kind,name,start,count,tex,diffuse,ambient,flags,chunks}` — face-index ranges, map 1:1 to `gl.js` `geo.groups` |
| `bones[]` | `{i,name,en,parent,head,tail,flags,bind,inverseBind,ik,...}` in BloxIt space (π-Y rotation, feet origin) |
| `textures[]` | `{name,dataURI,width,height}` (9 PNG atlases for Mambo) |
| `morphs[]`, `rigidBodies[]`, `joints[]`, `frames[]`, `bounds` | parsed metadata (UV morphs usable for blinks) |

Decoded by `BF.Models.instantiate()`; expanded into a triangle soup by
`BF.Models.expand()` (52,008 vertices for Mambo) so `R.draw` needs no
shader changes. `BF.Models.computeSkinMats()` does FK (parent index is
always < own index for this model) and `global * inverseBind`;
`BF.Models.cpuSkin()` does 4-influence LBS into dynamic `pos`/`norm`
buffers (`R.createSkinnedMesh` / `R.updateSkinnedMesh`).

## Animation & clothing on the real model

- `BF.Rig.mapExternalBones` maps canonical clips onto PMX bones using both
  English and Japanese names (e.g. `上半身`→spine, `頭`→head, `左腕`→upperArmL,
  `下半身`→skirtRoot, `しっぽ`→tailRoot, `左耳`→earL). ~20 of 160 bones get
  clip tracks; the rest follow their parents via FK.
- `createAnimator` in `js/model.js` selects idle/walk/jump/dance from
  `BF.Rig.selectClip` (dance on win/idle 3 s; walk from `setWalk` speed).
- Clothing & hair physics: `js/cloth.js` (`BF.Cloth`) derives the model's
  **own** secondary-bone chains from `asset.bones` — 29 chains / 76 bones
  for Mambo: 5 cape/mantle+hood chains, 8 hair chains, 12 skirt, 3 ribbon,
  1 tail (plus ears where present). Each family becomes a `BF.Sim` verlet
  rope pinned to its anchor bone's FK head, with per-kind gravity scale,
  wind sensitivity, stiffness (spring-bone restoration toward bind pose),
  damping, angular limits and spherical head/pelvis/leg colliders. Verlet
  sway is converted into **bone-local Euler deltas** written to
  `mapping.extraRot`, which `Models.computeSkinMats` applies in the FK pass —
  so the real cape, hair, ribbon, tail and skirt meshes (weighted to those
  bones) move, not just procedural panels. Wind is animated from the game
  loop; `fac.setWind()` / `fac.clothStats()` expose control/telemetry.
  This approximates MMD spring physics — the 107 rigid bodies and 82
  spring-6DOF joints are parsed but not simulated with a Bullet-like solver.

## Honest limitations

- **Rendering:** existing WebGL1 hemi+diffuse+shadow+fog fragment shader;
  no toon ramp, specular, environment map, edge outlines, alpha test or
  per-triangle depth sorting. Mambo's materials happen to need none of the
  missing features (specular 0, env −1), but PNG atlas cutouts can show
  halos.
- **Skinning:** CPU LBS (linear blend) at ~52k soup vertices; ~4–10 ms per
  character on a 4 GB laptop. Only the local player is skinned; bots keep
  the 7-box rig. GPU skinning (`SKIN_VS`, 3-vec4 bone palette, ~18 draw
  calls) is the next native/engine step and must be an *optional* program —
  WebGL1 guarantees only 128 vertex uniform vectors.
- **Facial expressions:** `js/expression.js` (`BF.Expressions`) maps emotions
  to the model's UV-morph atlas cells (eyes / brows / mouth groups) and
  **snaps instantly** between them (anime-style, no crossfade), with a
  periodic blink. The local player
  shows **neutral** while idle, **happy** while jumping and walking,
  **excited** while sprinting or dancing, **surprised** on landing, and
  **cry** when she falls off the platform (`y < -1.5` or a long fall).
  `fac.expression()` exposes the current state. Arm rotations are capped
  (`armCap`, default 1.35 rad) so raised arms cannot clip into the oversized
  chibi head.

- **MMD features not ported:** IK, inherit-rotation, fixed/local axes,
  VMD motions, material/vertex bone morphs (UV morphs for expressions are
  parsed but not yet animated), rigid-body physics, SDEF/QDEF/DQS.
- **Scale/pose:** uniform 0.3258 scale gives a 5-stud character with a big
  chibi head; name-sprite height still uses the box rig's 5.6-stud constant.

## CI / tests

`tests/model.test.js` is headless: synthetic PMX fixture parsing,
`instantiate`/`expand`, identity-pose skin matrices, CPU skin math, bone
mapping. It never reads the local model unless
`BLOXIT_PMX_LOCAL=/path/to/Mambo.pmx` is set (skipped in CI). Both
workflows add the new `js/*.js` files to `node --check` and run
`node tests/run_all.js`.
