# BloxIt

A Roblox-style game engine in the browser: **Studio** (build, script, inspect),
**Play** (blocky avatar, physics, bots, chat), all in one static page.
Built for 4GB-RAM school laptops — no build step, no assets, no server required.

## Run it

```bash
# from this folder (bloxit/), any static server works:
npx serve .          # or: python3 -m http.server 8000
# then open http://localhost:3000  (or :8000)
```

Opening `index.html` directly from disk also works (everything is local files).

## What's inside

| File | Role |
|---|---|
| `index.html` | Shell: start screen, HUD, chat, touch controls, script load order |
| `js/core.js` | Data model: `Instance` hierarchy, `Vector3/CFrame/Color3/UDim2`, signals, save/load serialization |
| `js/physics.js` | AABB physics: gravity, character controller, raycast, `Touched` contacts |
| `js/sim.js` | Unified simulation: rigid solids (sphere/box/capsule, friction, restitution, springs), cellular liquids/gases/powders, fire + heat, buoyancy, particles, verlet cloth/ropes (`BF.Sim`) |
| `native/bloxit_sim.hpp` + `native/src/main.cpp` | Browser-free C++17 mirror of `js/sim.js`: `bloxit-native` terminal physics playground (`--demo`, `--selftest`, `--headless`) |
| `js/perf.js` | Performance: frustum/distance culling, LOD tiers, chunk spatial hash, physics sleep, dynamic resolution |
| `js/gl.js` | From-scratch raw WebGL1 core: shaders, geometry, textures (zero dependencies, no external 3D library) |
| `js/render.js` | BloxIt renderer on top of `js/gl.js` (raw WebGL1, written from scratch): procedural textures, part meshes, avatar rigs, player GUI, LOD geometry pooling |
| `js/scripting.js` | Sandboxed creator scripts (await `wait()`, Heartbeat, templates) |
| `js/network.js` | Authoritative server simulation, bot players, chat, share codes, WebSocket transport interface |
| `js/templates.js` | Ready-made creations: baseplate, obby, house, button door, kill brick, lava, showcase world, **Physics Lab** (live solid/liquid/gas sim), **Chibi Platformer** |
| `js/rig.js` | `BF.Rig`: canonical 32-bone chibi skeleton, `bloxit-rig-1` rig descriptions, FK, idle/walk/jump/dance clips, verlet clothing physics |
| `js/platformer.js` | `BF.Platformer`: level descriptor, pure gameplay rules, Part/Script builders, model slot |
| `js/model.js` | `BF.Models`: optional local PMX asset decode + CPU skinning. Once imported, Mambo is the default avatar for every player/game (see docs/12-PMX-MODELS.md) |
| `js/cloth.js` | `BF.Cloth`: PMX-bone verlet cape/mantle, hair, ribbon, tail & skirt physics (29 chains / 76 bones for the local Mambo model) |
| `js/expression.js` | `BF.Expressions`: instant anime-style facial expressions (neutral/happy/excited/cry/surprised) via the model's UV-morph atlas |
| `js/studio.js` + `css/studio.css` | Roblox-Studio-like editor: Explorer tree, Properties, Toolbox, script editor, Output |
| `js/main.js` | Integrator: fixed-timestep loop, input/cameras, Play/Stop, HUD/chat, perf wiring |

## Play

WASD move · Mouse look (click to lock) · Space jump · Shift sprint ·
**V** first/third-person · Wheel zoom · Enter chat · Esc release mouse.
Touch devices get a virtual joystick + jump button.

## Studio

Right-drag orbit · Wheel zoom · WASD/QE camera · Left-click select/drag with
Select/Move/Resize/Rotate tools (keys 1–4) · F focus · Ctrl+S save ·
Explorer drag-reparent · Properties inspector · script editor with templates.
**Save** downloads a `.bfplace.json` and keeps an autosave in `localStorage`;
**Share Code** copies a compressed link-code for the whole place; **Import Code** pastes one back in and loads it.

## Creator scripting (JS syntax, Luau-flavoured API)

Scripts are JavaScript (not Lua — see `js/scripting.js` header for the honest
rationale) written against a Roblox-like API:

```js
// Kill brick (Script inside the brick)
part.Touched.Connect(function (hit) {
  var o = hit;
  while (o) {
    var kids = o.GetChildren ? o.GetChildren() : [];
    for (var i = 0; i < kids.length; i++)
      if (kids[i].ClassName === 'Humanoid') { kids[i].TakeDamage(100); return; }
    o = o.Parent;
  }
});

// Spinning part
while (true) {
  var cf = script.Parent.CFrame;
  script.Parent.CFrame = new CFrame(cf.position.clone(), cf.yaw + 0.03, cf.pitch, cf.roll);
  await wait(0.03);
}
```

Available globals in scripts: `game`, `workspace`, `script`, `Instance`,
`Vector3`, `CFrame`, `Color3`, `UDim2`, `print`, `warn`, `wait`, `spawn`,
`delay`, `task`, `math`, `Heartbeat` (`tick`), `Enum`. The sandbox blocks
browser/host APIs (`window`, `document`, `fetch`, …); it's a guard rail for
creator scripts, not a hardened security boundary.

## Performance (4GB-friendly, early-2010 tricks)

- **Frustum + distance culling** — off-screen/behind-camera and >260-stud parts aren't drawn
- **3-tier LODs** — sphere/cylinder segments 24→14→8 with distance; shadows only near
- **Render-distance thinning** — fog-masked pop-in at the cull distance preset
- **Chunked spatial hash** (32-stud cells) broadphase for physics/render queries
- **Physics sleep + far-body thinning** — resting bodies stop integrating; distant ones step at 1/2–1/4 rate
- **Time-sliced culling** — ~200 entries/frame round-robin, no hitch spikes
- **Dynamic resolution** — auto pixel-ratio scaling toward 60fps; pixelated upscale
- **Pooled geometry/materials**, 128px procedural textures, capped with eviction; ≤512MB working-set target
- Quality presets in the start screen: **Performance / Balanced / Ultra**

## Linux / native builds

GitHub Actions (`.github/workflows/build-linux.yml`) builds installable Linux
apps on every push to `main`: Electron AppImage/.deb/tar.gz for Player &
Studio, the browser-free `bloxit-native` binary (+.deb), and the one-setup
bundle `BloxIt-Linux-x64.tar.gz` (`./install-linux.sh`), all published to the
rolling `latest` Release with checksums. See [docs/NATIVE-LINUX.md](docs/NATIVE-LINUX.md).

```bash
make -C native test           # native 28-check selftest (g++ only)
./native/bloxit-native --demo # terminal solid/liquid/gas playground
```

Physics API: [docs/10-SIMULATION-PHYSICS.md](docs/10-SIMULATION-PHYSICS.md).
Roadmap: [docs/ROADMAP.md](docs/ROADMAP.md).

## Tests

```bash
node tests/run_all.js   # 13 suites: physics, sim, rig, platformer, cloth, model, perf, scripting, network, templates, blocks, glmath, selector
./native/bloxit-native --selftest
```

## Honest scope

Single-browser authoritative simulation: the "server" and local client run in
one page (bots are simulated clients with input latency queues). A real
`WebSocketTransport` interface is included for hosting your own server later.
No accounts, no cloud publishing, no marketplace — those are platform services,
not engine features. Rendering is a custom raw WebGL1 renderer written from
scratch (`js/gl.js` core + `js/render.js`) — zero dependencies, no external
3D library. The engine itself (data model, physics, rendering,
scripting, studio, replication model, perf) is all here and save-file portable.
