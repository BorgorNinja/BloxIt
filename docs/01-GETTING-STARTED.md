# 01 · Getting Started with BloxIt 🚀

New here? Perfect. This doc gets you playing in a few minutes.

## What is BloxIt?

BloxIt is a build-and-play game engine in one web page. It works in two modes:

- **Play** — you run around as a blocky character. Jump, explore, chat.
- **Studio** — you build the world: insert shapes, colour them, group them
  into models, and add scripts.

BloxIt is made to run well on school laptops with 4GB of RAM. There is no
install step and no download of big assets. Everything is small local files.

## How to run it

Everything lives inside the `bloxit/` folder itself (`index.html` plus
`js/`, `css/`, `docs/` and `tests/`), so serve that folder, like this.
There are no downloads and no external libraries — the 3D rendering is
BloxIt's own raw WebGL1 code (`js/gl.js` + `js/render.js`), and your
browser needs WebGL support (see Troubleshooting below).

On Windows (PowerShell), from inside the `bloxit\` folder:

```powershell
npx serve .
```

Then open <http://localhost:3000/> in your browser.

Prefer Python? Either of these works:

```powershell
python -m http.server 8000
```

```powershell
py -m http.server 8000
```

Then open <http://localhost:8000/>.

Just want to peek quickly? Double-click `bloxit\index.html`. Opening it
straight from disk also works — all files are local.

> **Folder picture**
>
> ```
> bloxit\
> ├── index.html
> ├── README.md
> ├── LICENSE
> ├── js\
> ├── css\
> ├── tests\
> └── docs\
> ```

If the start screen shows a black screen or a red error line, something
stopped the engine loading. See Troubleshooting below.

## The start screen

You land on a card with four big buttons and a few options.

| Thing | What it does |
|---|---|
| **Display name** | Your player name in Play and chat. Defaults to `Builder`, max 20 letters. |
| **▶ PLAY SOLO** | Jump straight into the world, just you. No bots. |
| **▶ PLAY WITH BOTS** | Jump in with robot players who run around with you. |
| **🎨 CREATE A GAME (kids!)** | Opens the easy Creator wizard: pick a world, name it, choose colours, press Build & Play. See doc 09. |
| **🔧 OPEN STUDIO** | Go to the builder/editor. See doc 02. |

Options under the buttons:

| Option | Choices | Notes |
|---|---|---|
| **Quality** | Performance / Balanced / Ultra | Default Balanced. Performance suits 4GB laptops. Ultra draws things furthest away. See doc 07. |
| **Bots** | 0 / 2 / 3 / 5 | Default 3. Used by **Play With Bots**. |
| **Shadows** | tick box | On by default. Untick if things feel slow. |
| **Dynamic resolution** | tick box | On by default. The game lowers sharpness a bit to keep speed up. |

If your saved place is found in this browser, a note under the buttons
says so. It is loaded automatically.

## Play controls

Click the 3D view to grab the mouse. The words **CLICK to capture the
mouse** appear when the mouse is free. Move the mouse to look around.
Press `Esc` to release the mouse again.

| Key | What it does |
|---|---|
| `W` `A` `S` `D` (or arrow keys) | Move |
| Mouse (click to lock) | Look around |
| `Space` | Jump |
| `Shift` | Sprint (run faster) |
| `V` | Switch first-person / third-person camera |
| Mouse wheel | Zoom camera in or out (third-person only) |
| `Enter` | Open chat / send a chat message |
| `Esc` | Release the mouse (does **not** leave the game) |
| Left-click (mouse locked) | Click objects with a ClickDetector, e.g. buttons and doors |

### Camera

- **Third-person** (default): you see your whole character. Wheel zooms
  between close and far.
- **First-person**: you see through your character's eyes. Press `V` or the
  **⛶ Camera** button (top-left) to switch. Wheel does nothing in
  first-person.

### Touch screens

On a phone or tablet in Play you get:

- a **joystick** (bottom-left) to move,
- a **JUMP** button (bottom-right),
- drag on the right side of the screen to look around,
- the **⛶ Camera** button to switch view.

There is no sprint on touch. Sorry — bots do not mind.

### Chat

Press `Enter`, type, press `Enter` again (or the **Send** button).
Chat messages appear on the left. Everyone — including bots — can read them.

### Health, respawning, and the player list

- The bar at the bottom is your **health** (starts at 100).
- Red things like lava and Kill Bricks hurt you. At 0 health you see
  **"You got bricked!"** and respawn at a spawn pad a moment later.
- The **PLAYERS** list (top-right) shows everyone in the world and their
  health. You are marked `(you)`.
- A tiny chip at the bottom shows **fps** — how smooth things are running.

### Leaving Play

Press the **■ Studio** button (top-left). That stops the game and puts you
back in Studio, where you can edit the world. `Esc` only frees the mouse;
it does not leave Play.

## Saving your world

Building happens in Studio. Saving happens there too:

- **Save** button, or `Ctrl+S`: downloads your place as a `.bfplace.json`
  file **and** stores a copy in this browser's `localStorage`.
- Next time you open BloxIt in the same browser, that browser copy loads
  automatically.

There is no timer-based autosave, so press `Ctrl+S` often. A good habit:
save before every Play test, and again after.

> Tip: after **New Place** in Studio, press `Ctrl+S` once. That replaces
> the browser copy with your new empty place.

To hand a world to a friend, send them the `.bfplace.json` file (or a
share code). Full details are in doc 09.

## Troubleshooting

| Problem | Fix |
|---|---|
| Black screen / engine failed to load | Your browser needs WebGL — try an up-to-date Chrome, Edge or Firefox. Serve the `bloxit\` folder over `http://localhost` rather than opening weird paths, and check the red error line on the start screen for the exact problem. See "How to run it" above. |
| `Engine failed to load (core.js)` | Serve the `bloxit\` folder over `http://` (or open `index.html` from its real folder) so the `js\` files load. |
| Mouse does nothing when I move it | Click the 3D view once to lock the mouse. If you see "CLICK to capture the mouse", click. `Esc` frees it again. |
| I pressed `Esc` and "left the game" | You didn't — you only freed the mouse. Click the view to grab it again. Use **■ Studio** to leave Play. |
| No sound at all | Normal. BloxIt has no sound engine right now, so games are silent by design. |
| Everything is slow | Pick **Performance** quality, untick Shadows, and read doc 07. |
| My saved world vanished | Browser copies live per-browser/per-profile and can be cleared. Keep the downloaded `.bfplace.json` file as your backup, and Load it in Studio. |
| A Creator/Block Coding button says "unavailable" | That button needs its module file (`creator.js` / `blocks.js`). If your copy is missing it, Play and Studio still work fine without it. |
| Keys stop working | You may be typing in a box (name/chat). Click the 3D view, or press `Esc`, to get keys back. |

Next: [02 · Studio Guide](02-STUDIO-GUIDE.md) shows you around the builder.
Or skip straight to building with [03 · Models & Shapes Tutorial](03-MODELS-AND-SHAPES-TUTORIAL.md).
