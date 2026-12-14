# BloxIt swarm roadmap

Living plan for the sub-agent swarm iterations. **Rule: keep improving
on every prompt until told to stop.** Each iteration lands with tests
(must stay green: `node tests/run_all.js` + `bloxit-native --selftest`),
docs, and a CI-verified build.

Compatibility contract (never break): additive-only APIs/props with safe
defaults; old `.bfplace.json` v1 files load unchanged; block labels,
template ids, script globals and share-code format are append-only
(tests pin them); default behaviour = today’s behaviour.

## Iteration 1 — Linux + native core + unified physics ✅ (this release)

Swarm: 4 sub-agents (browser-reliance audit · Linux packaging design ·
physics-suite spec · feature roadmap) + main-thread implementation.

- [x] **Linux installable builds via GitHub Actions** — `.github/workflows/build-linux.yml`:
      Electron AppImage/.deb/tar.gz for Player+Studio (256→512px icons),
      native `.deb`, and `BloxIt-Linux-x64.tar.gz` bundle with
      `scripts/install-linux.sh`, published to the rolling `latest`
      release with `SHA256SUMS-linux.txt`. Smoke-tested in CI (xvfb).
- [x] **Progressively native, step 1: simulation core everywhere.**
      `js/sim.js` unified sim (below) + dependency-free C++
      `native/bloxit_sim.hpp` / `native/src/main.cpp` (`bloxit-native`:
      `--demo` terminal playground, `--selftest`, `--headless` + PPM).
      Same constants/rules/format (`bloxit-grid-1`) in JS and C++.
- [x] **Solid + liquid + gas physics** (`js/sim.js`, 9th test suite):
      cellular liquids (flow/level/dispersion), powders, gases
      (rise/diffuse/wind/dissipate), fire spread + heat conduction,
      phase reactions (freeze/boil/lava+water), rigid bodies
      sphere/box/capsule (mass/friction/restitution/springs/sleeping/
      angular spin), Archimedes buoyancy + fluid drag sampled from the
      grid, pooled particles, verlet ropes/cloth, `Sim.swimInfo`,
      serialisation, demo scene + **Physics Lab** Studio template with
      live fluid visuals. `Sim`/`Physics` exposed to creator scripts.
- [x] Docs: `NATIVE-LINUX.md`, `10-SIMULATION-PHYSICS.md`, README.

Verified this iteration: 9/9 JS suites green, 28/28 native checks,
installer install→launch→uninstall, headless PPM frames.

## Iteration 2 — platformer, rigs & local PMX models ✅ (this release)

Swarm: 2 more sub-agents (platformer/rig design · PMX import + WebGL1
skinning design) + main-thread implementation.

- [x] **Basic platformer demo**: 12 platforms (3 moving), 12 coins/gems,
      3 checkpoints, goal arch, camera follow, HUD (coins/score/timer/deaths),
      Restart, win state → 8-beat dance. `js/platformer.js` +
      `build('platformer')` + Player selector card + Studio Toolbox entry.
- [x] **Fully rigged chibi, dancing & clothing physics**: `js/rig.js` — 32
      canonical bones, FK, sparse clips (idle/walk/jump/dance), pose blending,
      and real verlet cloth/rope chains on `BF.Sim` (9×3 skirt, ponytail,
      twin hair locks, ribbon, tail) with spherical leg colliders and ~60
      animated visual parts. `Rig`/`Platformer` appended to script globals.
- [x] **Mambo chibi model from the internet (local only)**: downloaded the
      `[MMD] Mambo Chibi Model DL` fan port (photon56 / DeviantArt / MEGA,
      "Model by cygames") — 859,460-byte PMX 2.0 with 9 PNG atlases. It is
      **not committed, packaged, or fetched by CI** (fan-ported commercial
      IP, local personal playtest only). `assets/models/README.md` has the
      source, attribution and licensing notes.
- [x] **PMX importer + skinned avatar**: `scripts/import-model.js`
      (dependency-free PMX 2.0 parser, verified byte-exact on the real file)
      emits a gitignored `bloxit-model-1` classic script; `js/model.js`
      decodes it, uploads data-URI textures, CPU-skins a 52k-vertex soup
      with 4-influence LBS, drives the 160 PMX bones from `BF.Rig` clips and
      verlet cloth sway; `js/gl.js` gains dynamic mesh buffers;
      `js/render.js` + `js/main.js` opt in when the asset exists.
- [x] 12 JS suites green (new `rig`, `platformer`, `model`) + 28 native
      checks; local PMX parse verified via `BLOXIT_PMX_LOCAL`.
- [x] Docs: `docs/11-PLATFORMER-AND-RIGS.md`, `docs/12-PMX-MODELS.md`.

## Iteration 2b — Mambo animation & cloth polish ✅

- [x] UV-morph face atlas (Neutral mouth + Blink), unlit alpha-blended face
      pass with depth writes → eyes/mouth/head artifacts fixed
- [x] Idle by default, walk/run/jump/land clips with real grounded/speed
      state; D/EX deform-bone retargeting so legs/feet actually animate
- [x] Slime-like squash/stretch bounce spring on landing/takeoff
- [x] `js/cloth.js` (`BF.Cloth`): cape/mantle, hair, ribbon, tail, skirt &
      ear verlet chains derived from the model's own secondary bones,
      spring-bone restoration, wind, colliders, bone-local Euler deltas fed
      into FK/skinning (29 chains / 76 bones for Mambo)
- [x] 13 JS suites + 28 native checks; Chromium visual verification
      (face, eyes, idle, walk/run, jump/land/bounce, cloth)

## Iteration 2c — Mambo as default avatar ✅

- [x] `main.js rigFor()` uses the locally imported skinned model for the
      local player **and bots in every game/mode** (Obby, Studio, Solo,
      saved places), capped at 6 concurrent skinned players (1 on Performance)
- [x] Removed the obsolete avatar-hiding render wrapper (one rig per player)
- [x] Verified in Chromium: Obby = 4/4 skinned, Play Solo = 1/1 skinned

## Iteration 2d — first-person hands, pistol & lady-like gait ✅

- [x] `js/viewmodel.js` (`BF.ViewModel`): client-only first-person hands +
      pistol, camera-relative transforms, bob/sway/recoil, depth-clear pass
- [x] Local skinned rig hidden only for the local renderer in first person;
      remote players keep full Mambo rigs; third person restores automatically
- [x] Pickable pistol in the Platformer level, equip state API, third-person
      hand-bone attachment with tuned offset, fire recoil; reset on Restart/Stop
- [x] Lady-like walk/run clip rewrite (short stride, tucked arms, hip sway,
      level head, soft skirt/tail follow-through)
- [x] 15 JS suites (new `viewmodel` tests) + 28 native checks; Chromium
      verified FP hands/gun, fire, third-person restore, lady-like gait

## Iteration 2e — held gun, shooting feel & real pistol model ✅

- [x] Third-person gun now driven from the rendered skinned right hand
      (`rig.handWorld()`), not a second canonical FK → no floating gun;
      `Weapon_Grip` follows; **G** equip/holster toggle with listeners
- [x] Seeded multi-part muzzle flash (core/cross/sparks/smoke), damped
      camera shake with reduced-motion gate, recoil kick
- [x] 15-round reload FSM (R, magOut/magIn/rack, auto-reload, ammo state),
      running viewmodel reload animation
- [x] Real CC BY 4.0 9mm-style pistol GLB (vinish.dev) downloaded locally;
      `scripts/import-glb.js` → gitignored `assets/models/pistol.js`;
      viewmodel draws the imported mesh (baked slide/mag groups) with a
      procedural fallback; weapon assets excluded from avatar list
- [x] 15 JS suites + 28 native checks; Chromium verified third-person held
      gun, first-person real model, fire/reload states

## Iteration 2f — two-handed grip, slide rack & ADS ✅

- [x] `BF.Models.applyAimPose` + `rig.setAimPose()` blends a verified
      two-handed pistol grip into the skinned Mambo; gun follows the same
      rendered right hand (no floating/misaligned gun)
- [x] Slide cocks back on every shot (FP box + imported GLB mesh, TP
      `Weapon_Slide` part) and during the reload rack phase
- [x] Right-click ADS in first and third person: centered/raised viewmodel,
      FOV 70→52, camera dist ×0.70, reduced sway/shake, auto-release
- [x] 15 JS suites + 28 native checks; Chromium verified TP two-handed hold,
      FP ADS centering, FOV change and slide recoil

## Iteration 3 — queued (next prompt)

From the feature-roadmap agent (ranked) + physics-spec agent (phases):

1. **Audio synth SFX** — `js/audio.js`: WebAudio oscillator/noise presets
   (pop/click/jump/coin/win…), wire the existing `Sound` stub
   (`SoundId` = preset name), Studio Insert→Sound. No assets.
2. **Play snapshot/restore + pause/step** — Play stashes the place,
   Stop restores it (toggle, default on); pause/step buttons.
3. **Undo/redo + copy/cut/paste + grid snap + `Locked`** — snapshot
   stack on existing `SavePlace` JSON, in `js/studio.js`.
4. **Value objects + leaderstats** (`IntValue/StringValue/BoolValue/NumberValue`
   in core) → **goals bundle**: Coin/Checkpoint/Win/Timer templates.
5. **Physics spec Phase 2** (from the physics agent): oil layering
   (density sink-swap), heavier gas stratification + condensation,
   explosion pressure impulses + `world.explode()`, character swimming
   in `stepCharacter` (coyote time, jump buffer), quadratic fluid drag,
   emitter-driven particles (`world.addEmitter`), grid raycast (DDA),
   shape-cast/CCD for fast bodies, cylinder/wedge shapes, rope/cloth
   joints between bodies, `stateHash()` determinism test.
6. **Native Phase 2:** SDL2/OpenGL window for `bloxit-native`
   (reuse `js/gl.js` shaders; `--window` mode next to `--demo`).
6b. **Skinned avatar polish:** optional GPU skinning shader (3-vec4 bone
   palette, chunked draw calls), UV-morph blink expressions, verlet→bone
   rotation bridge from PMX rigid bodies/joints, audio-synced dance.

## Iteration 3+ — queued

7. Block Coding batch (show/hide, glide, teleport, variables,
   conditionals, damage/heal, `playSound`, `sparkle`) — append-only defs.
8. Input: gamepad polling, key rebinding + accessibility settings
   (`bloxit_settings_v1`), drag-look fallback.
9. Wire existing perf: spatial-hash broadphase in `Server._colliders`,
   `PhysicsThrottle` in the main loop, shadow-size tiers, FPS graph.
10. Particles renderer (batched quads in `gl.js`), weather, animated
    day cycle, sky dome — quality-gated.
11. NPC brain extraction (wander/chase/follow) + walking NPC prefab.
12. Terrain generator + biomes, prefab library (“My Prefabs”), layers.
13. LAN co-op: same-screen co-op → hosted authoritative server
    (`apps/server`) → client prediction/interpolation. Scripts stay
    host-side only.
14. Native Phase 3–4: QuickJS embed + `.bfplace` loading in
    `bloxton-native`; native Studio UI (ImGui) after the player path
    is proven.

## Swarm protocol

- Main agent clones/audits, launches ≥3 sub-agents with disjoint scopes
  (explore/general), implements the integration, verifies locally
  (`node tests/run_all.js`, `make -C native test`, installer), commits,
  pushes, and watches GitHub Actions to green before reporting.
- Sub-agents report; main agent owns all edits to shared files.
- “Don’t stop” = every turn ends with the next iteration queued here
  and (when asked to continue) immediately started.
