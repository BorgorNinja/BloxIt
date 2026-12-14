# BloxIt on Linux — downloads, install, and the native engine

BloxIt ships for Linux in three forms, all built by GitHub Actions
(`.github/workflows/build-linux.yml`) on every push to `main`:

| Download (rolling `latest` Release) | What it is |
|---|---|
| `BloxIt-Linux-x64.tar.gz` | **The setup bundle.** Player + Studio + `bloxit-native` + `install-linux.sh`. Extract, run `./install-linux.sh`, done. |
| `BloxItPlayer-*.AppImage`, `BloxItStudio-*.AppImage` | Standalone portable apps. `chmod +x` and run. |
| `bloxitplayer_*.deb`, `bloxitstudio_*.deb` | Debian/Ubuntu packages (`sudo apt install ./bloxit*.deb`). |
| `bloxit-native_*.deb`, `bloxit-native-linux-x64.tar.gz` | The browser-free native physics binary only. |
| `BloxItPlayer-*.tar.gz`, `BloxItStudio-*.tar.gz` | Unpacked Electron apps (no installer). |
| `SHA256SUMS-linux.txt` | `sha256sum -c SHA256SUMS-linux.txt` to verify any download. |

Also grab the Windows `BloxIt-Setup.exe` from the same Release if you need it.

## Install (recommended)

```bash
tar xzf BloxIt-Linux-x64.tar.gz
cd BloxIt-Linux-x64
./install-linux.sh            # user install to ~/.local (no sudo)
bloxit-player                 # game selector / play
bloxit-studio                 # build & script games
bloxit-native --demo          # native physics playground (terminal)
```

Options: `--system` (install to `/usr/local`, uses sudo), `--prefix DIR`,
`--uninstall`, `--purge` (also removes per-app config dirs).
Re-running upgrades in place; your `.bfplace` games are never touched.

AppImage notes: AppImages need FUSE (`sudo pacman -S fuse2` on Arch,
`sudo apt install libfuse2` on Debian/Ubuntu). Without FUSE (containers,
some VMs) the installer wrappers automatically use extract-and-run.
AppImages are launched with `--no-sandbox` because AppImages lose
Chromium's setuid sandbox helper on many distros; the renderer itself
stays sandboxed (`contextIsolation`, no Node integration).

## Building it yourself

**Via GitHub Actions (no local toolchain needed):** push to `main`, or
Actions tab → “Build BloxIt for Linux” → *Run workflow*. Artifacts are
kept 30 days; release assets land on the rolling `latest` release.

**Locally:**

```bash
# Native binary only (g++ + make, nothing else):
make -C native test            # build + 28-check selftest
./native/bloxit-native --demo  # interactive terminal playground
./native/bloxit-native --headless --frames 300 --out /tmp/frames

# Full Linux desktop build (Node required):
npm ci
sh scripts/build-linux.sh      # tests + native + AppImages/debs + bundle
# or step by step:
npm run linux:player
npm run linux:studio
make -C native deb             # native .deb (needs dpkg-deb)
```

Arch users can also use `packaging/linux/PKGBUILD` with `makepkg`.

## `bloxit-native` — the browser-free engine core

`bloxit-native` is a dependency-free C++17 binary (standard library only,
`g++ -O2 -std=c++17`) containing the unified simulation core mirrored
from `js/sim.js` in `native/bloxit_sim.hpp`:

- **Solids:** sphere/box/capsule rigid bodies — mass, friction,
  restitution, angular spin (rolling spheres, yaw boxes), springs/joints,
  sleeping bodies, fixed timestep.
- **Liquids:** cellular water/lava — flow, levelling, dispersion,
  density swaps (bubbles rise), freezing/boiling, lava+water reactions.
- **Gases:** smoke/steam rising, diffusing and dissipating, wind
  advection, stratification by swapping with denser fluids.
- **Fire & heat:** fuel + heat ignition, flame spread anchored to fuel,
  water extinguishing, temperature conduction between cells.
- **Fluid–solid coupling:** Archimedes buoyancy sampled from the grid
  (light crates float, rocks sink) plus fluid drag; pooled particles;
  verlet ropes.

Modes: `--demo` (paint cells in your terminal: arrows/hjkl move,
`space` paints, `1`–`7` pick water/lava/sand/gas/fire/wood/stone,
`0` erases, `p` pauses, `r` resets, `q` quits), `--selftest`,
`--headless [--frames N] [--out DIR]` (scripted scene + PPM frames),
`--version`.

### Progressive native migration (roadmap)

| Phase | What | Status |
|---|---|---|
| 0 | Linux packaging of the current Electron apps via GitHub Actions (AppImage/deb/tar/bundle) | ✅ this release |
| 1 | Native simulation core (`js/sim.js` + C++ mirror `bloxit_sim.hpp`): physics no longer needs a browser | ✅ this release |
| 2 | SDL2/OpenGL window renderer for the native binary (reuse `js/gl.js` shader strings; render the same grid/bodies in a real window at 60 fps) | next |
| 3 | QuickJS embed in the native shell so existing creator scripts (`BF.Scripts`) run natively; load real `.bfplace.json` places | queued |
| 4 | Native Studio UI (the webview Studio stays until the player path is proven) | queued |

The engine core (`js/core.js`, `physics.js`, `sim.js`, `scripting.js`,
`network.js`, `templates.js`, `perf.js`) is already DOM-free and runs
headless in Node — the browser lock-in is concentrated in the WebGL
renderer (`gl.js`/`render.js`) and the DOM editor UI, which is exactly
the seam the phases above replace. `.bfplace.json` saves and the
`bloxit-grid-1` grid format are shared between JS and native, so worlds
move freely between browser, Electron, and `bloxit-native`.

See `docs/10-SIMULATION-PHYSICS.md` for the simulation API and
`docs/ROADMAP.md` for the full swarm roadmap.
