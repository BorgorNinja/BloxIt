# BloxIt Desktop Apps (Windows)

BloxIt ships as two proper Windows desktop applications, built with
[Electron](https://www.electronjs.org/) and installed together by **one**
master setup program, `dist\BloxIt-Setup.exe`:

| App | Executable | What it is |
| --- | --- | --- |
| **BloxItPlayer** | `BloxItPlayer.exe` | The game selector / player. Pick a saved game and play it. |
| **BloxItStudio** | `BloxItStudio.exe` | The creator studio. Build, script and test games, then press Play. |

Both apps load the exact same web app (`index.html` + `js\` + `css\`) — the
browser version is unchanged and still works by opening `index.html`.
The desktop shell only changes which screen you land on:

- Player loads `index.html?mode=player` → boots straight into the game
  selector (`js\main.js`).
- Studio loads `index.html?mode=studio` → skips the start screen and opens
  the Studio directly (`js\main.js`).
- In a browser (no `?mode=`) you get the original all-in-one start screen.

The apps are sandboxed Chromium windows (`nodeIntegration: false`,
`contextIsolation: true`, `sandbox: true`) with hardware acceleration left
**on**, because BloxIt renders with raw WebGL. Each app is single-instance:
launching it again just focuses the window that is already open.

> Saves: each desktop app keeps its own Chromium profile (separate
> `localStorage` per app, like two different browsers). Use **Export .bfplace**
> in Studio and **Import .bfplace** in Player to move a game between them —
> that file format is the shared currency, just like in the browser version.

## Prerequisites

- **To play:** 64-bit Windows 10 or newer (the installer checks and refuses
  32-bit Windows). No web browser, server or internet connection needed —
  everything runs offline from the installed files.
- **To build:** Node.js 18+ and npm on Windows. First build downloads
  Electron and NSIS (a few hundred MB) into the electron-builder cache in
  `%LOCALAPPDATA%\electron-builder\Cache`; later builds reuse it.

## Run in development (no packaging)

From the `bloxit\` folder, after a one-time `npm install`:

```powershell
npm run start:player    # Bloxit Player window (game selector)
npm run start:studio    # BloxIt Studio window (creator studio)
```

## Build the installer

```powershell
npm run desktop:installer
```

That single command (`scripts/build-desktop.js`) does, in order:

1. `node --check` on `js\render.js` / `js\gl.js` (with retries, in case those
   files are mid-edit by another agent).
2. Regenerates the app icons (`scripts/make-icons.js` →
   `build\icons\icon-player.*`, `build\icons\icon-studio.*`).
3. electron-builder **dir** builds: `dist\player\win-unpacked\BloxItPlayer.exe`
   and `dist\studio\win-unpacked\BloxItStudio.exe` (each with its web files
   packed into `resources\app.asar`).
4. Compiles the master installer `installer\BloxIt.nsi` with `makensis` into
   **`dist\BloxIt-Setup.exe`** (solid LZMA; typically well over 50 MB because
   it contains two full Electron runtimes).

Useful variants:

```powershell
npm run desktop:icons     # only regenerate the .png/.ico icons
npm run desktop:player    # only the BloxItPlayer dir build
npm run desktop:studio    # only the BloxItStudio dir build
npm run desktop:build     # icons + both apps + master installer (default)
node scripts/build-desktop.js --no-installer   # icons + both apps, no setup.exe
```

### Where does `makensis` come from?

`scripts/build-desktop.js` looks for `makensis.exe` in the electron-builder
NSIS cache (`%LOCALAPPDATA%\electron-builder\Cache\nsis*`), then in
`C:\Program Files (x86)\NSIS`, then on `PATH`. On a clean machine none of
those exist yet (a `dir` build does not download NSIS), so the script
automatically runs one throwaway electron-builder NSIS build of the player
config — which downloads NSIS into the cache — deletes the throwaway setup
files, and then compiles the real master installer. Installing
[NSIS](https://nsis.sourceforge.io/Download) yourself also works.

## What `BloxIt-Setup.exe` installs

One admin-level NSIS (MUI2) installer, English, 64-bit only. Installed layout:

```
C:\Program Files\BloxIt\
  Player\BloxItPlayer.exe        (+ its Electron runtime, app.asar)
  Studio\BloxItStudio.exe        (+ its Electron runtime, app.asar)
  Uninstall.exe
```

- Start-menu folder **BloxIt** with *BloxIt Player* and *BloxIt Studio*
  shortcuts, plus the same two shortcuts on the **public desktop**
  (all users).
- A single **BloxIt (Player + Studio) 1.0.0** entry in
  *Settings → Apps*, published by BorgorNinja.
- The finish page offers *"Launch BloxIt Player"*.

### Uninstall

*Settings → Apps → BloxIt (Player + Studio) → Uninstall* (or run
`C:\Program Files\BloxIt\Uninstall.exe`). This removes both apps, all
shortcuts and the registry entry. Your exported `.bfplace` files live
wherever you saved them and are not touched.

## Updating

There is no auto-updater (the apps run fully offline). To ship an update:
bump `"version"` in `package.json`, rerun `npm run desktop:installer`, and
distribute the new `dist\BloxIt-Setup.exe`. Running new setup over an
existing install upgrades in place in the same folder.

## Troubleshooting

**Black screen / no 3D, but the UI loads (WebGL problem).**
Electron uses Chromium's GPU-accelerated WebGL. Update your graphics
drivers (Intel/AMD/NVIDIA) first — old integrated-GPU drivers are the usual
cause. Also try the in-game **Quality → Performance** preset, and make sure
no remote-desktop / virtual-display driver is forcing software rendering.
If a specific machine still fails, run the browser version on that machine
to compare: it uses the same WebGL code.

**Windows SmartScreen: "Windows protected your PC / unknown publisher".**
The setup is **unsigned**, so SmartScreen warns on first run. Click
**More info → Run anyway**. (Code-signing would remove the warning; it needs
a paid certificate.) The same applies to the apps themselves if Windows
asks about them.

**Antivirus flags the installer or the apps.**
Unsigned NSIS installers that drop two Electron runtimes (~hundreds of
files) occasionally draw false positives. Verify the file came from your
own build (`dist\BloxIt-Setup.exe` from this repo), then allow-list it in
your antivirus if needed.

**"BloxIt needs 64-bit Windows."**
The apps are x64-only. That message comes from the installer's own check on
32-bit Windows.

**Second launch does nothing / window not found.**
Both apps are single-instance by design; a second launch focuses the
existing window. Check the taskbar / Alt+Tab — the window is probably
minimized or behind another window.

**Build fails at the `makensis` step.**
Install NSIS from https://nsis.sourceforge.io/Download (or add its folder to
`PATH`) and rerun `npm run desktop:installer`. The script prints the exact
step that failed and stops.

**Build fails with a `node --check` error in `js\render.js` / `js\gl.js`.**
Those files are sometimes edited by other agents; the build script retries
for about a minute and then stops. Wait until the edits settle and rerun —
never hand-edit a half-written file to make the error go away.

## File map

| Path | Purpose |
| --- | --- |
| `apps/player/main.js` | BloxItPlayer Electron main process (`?mode=player`, 1280×800) |
| `apps/studio/main.js` | BloxItStudio Electron main process (`?mode=studio`, 1440×900) |
| `package.json` | App metadata + `start:*` / `desktop:*` npm scripts; `main` = player |
| `electron-builder.player.yml` | Player packaging (dir target → `dist/player`, green icon) |
| `electron-builder.studio.yml` | Studio packaging (dir target → `dist/studio`, purple icon) |
| `installer/BloxIt.nsi` | Master NSIS installer that ships **both** apps in one setup.exe |
| `scripts/build-desktop.js` | One-command build: syntax check → icons → both apps → master installer |
| `scripts/make-icons.js` | Pure-Node icon generator (hand-encoded PNG + ICO) |
| `build/icons/icon-player.png/.ico` | Player icon (green block + play triangle) |
| `build/icons/icon-studio.png/.ico` | Studio icon (purple block + "B") |
| `dist/BloxIt-Setup.exe` | Final deliverable: one setup installing both apps |
| `dist/player/win-unpacked/`, `dist/studio/win-unpacked/` | Intermediate unpackaged apps (feed the NSIS installer) |

Packaging notes: each app's `app.asar` contains only `index.html`, `js\**`,
`css\**`, `docs\**`, `package.json` and its own `apps\<app>\**` — no
`tests\`, no `scripts\`, no `installer\`, and not the legacy root
`three.min.js` (nothing references it any more; it is only mentioned in
`LICENSE`). Inside the asar, the page sits at the root and each main process
at `apps/<app>/main.js`, so `path.join(__dirname, '..', '..', 'index.html')`
resolves correctly both packaged and unpackaged.
