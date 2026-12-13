# 02 · Studio Guide 🛠️

Studio is where you build your world. This is a tour of every part of the
screen, then how the tools and shortcuts work.

## The layout

```
┌──────────────────────────────────────────────────────────────────┐
│ BLOXIT STUDIO   ▶ Play ■ Stop | Save Load Share New              │
│                 Delete Duplicate Anchor | 🧱 Block Coding 🎨    │
│                 Create-a-Game                       ☑ Shadows    │
│ Home:  Insert […] | Toolbox […] | Tool [Select|Move|Resize|Rot]  │
├──────────────┬──────────────────────────────────┬────────────────┤
│ EXPLORER     │                                  │ PROPERTIES     │
│ Filter…      │                                  │ <selected>     │
│  Workspace   │        3D VIEWPORT               │ Name   …       │
│   └ objects  │  right-drag orbit · wheel zoom   │ Position …     │
│  Lighting    │  WASD/QE move camera · F focus   │ Size …         │
│  Players     │                                  │ Colour …       │
├──────────────┴──────────────────────────────────┴────────────────┤
│ [ Output ] [ Script Editor ]                                     │
│ output lines… / script toolbox + code box…                       │
├──────────────────────────────────────────────────────────────────┤
│ Selected: …   Tool: …   ■ Stopped   Objects: …                   │
└──────────────────────────────────────────────────────────────────┘
```

- **Ribbon** (top): the buttons you will click most.
- **Explorer** (left): every object in your game, as a tree.
- **Viewport** (middle): the 3D world.
- **Properties** (right): settings for whatever is selected.
- **Bottom tabs**: **Output** (messages) and **Script Editor** (code).
- **Status bar** (very bottom): what is selected, which tool is active,
  whether the game is playing, and how many objects exist.

## Ribbon buttons

| Button | What it does |
|---|---|
| **▶ Play** | Start playing your world. Studio panels hide. |
| **■ Stop** | Stop playing and return to editing. |
| **Save** | Download a `.bfplace.json` file **and** keep a copy in this browser. Shortcut: `Ctrl+S`. |
| **Load** | Open a `.bfplace.json` / `.json` file from your computer. |
| **Share Code** | Copy a compressed code for the whole place to your clipboard. See doc 09 for honest sharing limits. |
| **Import Code** | Paste a `BF1.…` share code, confirm, and the shared place loads (replacing the current one — Save first if you need it). See doc 09. |
| **New Place** | Asks for confirmation, then replaces the world with a fresh baseplate + spawn. Press Save afterwards so the browser copy updates too. |
| **Delete** | Delete the selected object. Shortcut: `Delete` or `Backspace`. |
| **Duplicate** | Copy the selected object. Parts and models are nudged +2 on X so the copy is visible. Shortcut: `Ctrl+D`. |
| **Anchor** | Toggle **Anchored** on the selected part. Anchored parts never fall. See doc 03. |
| **🧱 Block Coding** | Kid-friendly click-to-stack coding. Needs the blocks module; see doc 04. |
| **🎨 Create-a-Game** | The easy wizard: pick a world, name it, Build & Play. See doc 09. |
| **Shadows** | Tick box (top-right). Turn off if Studio view feels slow. |

In Play, use the **■ Studio** button (top-left of the screen) to come back.

## Insert gallery

The **Insert** row adds new objects. New parts arrive **Anchored** (they
won't fall) near where your camera is looking, already selected.

| Button | Adds | Where it lands |
|---|---|---|
| Block | A box part (4 × 2 × 4 studs) | In Workspace, or inside the selected container |
| Ball | A ball part | Same |
| Cylinder | A cylinder part, lying on its side (axis left–right) | Same |
| Wedge | A wedge/ramp part | Same |
| Spawn | A SpawnLocation pad where players appear | Same |
| Model | An empty Model (a named group) | Same |
| Folder | An empty Folder (a plain organiser) | Same |
| Script | A Script with a starter `print(...)` | ServerScriptService |
| LocalScript | A LocalScript with a starter `print(...)` | StarterPlayer |
| ScreenGui | A ScreenGui with a sample button | StarterGui |
| TextButton | A ScreenGui containing one TextButton | StarterGui |
| ClickDetector | A detector on the selected part (or on a new block if nothing is selected) | Inside that part |
| Humanoid | A Humanoid inside the selected Model (or a new Model) | That Model |

## Toolbox templates

One click builds a ready-made thing into your world:

| Button | Builds |
|---|---|
| **Baseplate** | Flat grass plate, spawn pad, glowing border |
| **Obby Course** | Rainbow obstacle course over lava, with checkpoints and a trophy goal |
| **Showcase** | A mini world: roads, house, bounce pad, lava pool, tower, dummy NPC |
| **House** | Brick house with glass windows, door, wedge roof, chimney, furniture |
| **Kill Brick** | A glowing red brick that damages anyone who touches it |
| **Door Button** | Stone doorway + red button pedestal that opens/closes the door when clicked |

Templates are great for learning: build one, then pick its parts apart in
the Explorer to see how it is made.

## Explorer

The Explorer is the map of everything. Top-level services appear in order:
Workspace, Lighting, Players, ServerScriptService, StarterPlayer,
StarterGui, ReplicatedStorage.

- **Click** a row to select that object (also in the 3D view).
- **Double-click the name** to rename it.
- **Double-click the row** (not the name) to focus the camera on it.
- **Type in Filter…** to find objects by name or type.
- **Drag a row** onto a Folder, Model, Workspace, ScreenGui, StarterGui,
  StarterPlayer, Players, ServerScriptService, ReplicatedStorage or
  ServerStorage to move that object inside it ("reparenting").
  You cannot drag services or the DataModel itself.

Tip: connect things by parenting. A Script inside a part runs for that
part. A ClickDetector inside a button lets players click the button.

## Properties panel

Whatever you select, its settings appear here. Full details: doc 06.
The common ones:

| Property | Meaning |
|---|---|
| Name | What scripts and the Explorer call it. Must not be empty. |
| ClassName / Parent | Read-only: its type, and what it lives inside. |
| Position (X/Y/Z) | Centre of the part. X left–right, Y up–down, Z front–back. |
| Orientation (X/Y/Z) | Rotation in degrees. X = turn (yaw), Y = tip forward (pitch), Z = tip sideways (roll). |
| Size (X/Y/Z) | Width / height / depth in studs. |
| Color | Colour picker + hex box (e.g. `#ff0000`). |
| Material | Plastic, Wood, Brick, Grass, Metal, Glass, Neon, and more. |
| Shape | Block / Ball / Cylinder / Wedge (Part only). |
| Transparency | 0 = solid, 1 = completely invisible. Slider steps of 0.05. |
| Anchored | Tick = glued in place. Untick = gravity applies in Play. |
| CanCollide | Tick = players and things bump into it. Untick = walk-through decoration. |
| Velocity | How fast it moves (for unanchored parts falling/moving). |
| TopSurface | Studs / Smooth / Inlet / Outlet — the bumpy classic look on top. |

Other objects show their own sections: Script (`Disabled`, plus an
**Open Script Editor** button), Humanoid (`Health`, `MaxHealth`,
`WalkSpeed`, `JumpPower`), Lighting (`Brightness`, fog, `TimeOfDay`),
ScreenGui/GUI (`Enabled`, `Visible`, `Text`, colours), Model
(`PrimaryPart`), ClickDetector (`MaxActivationDistance`), Player
(`DisplayName`).

## The four tools

Pick a tool from the ribbon **Tool** row, or press its number key.
Left-click parts in the viewport to use the active tool.

| Tool | Key | How it works |
|---|---|---|
| **Select** | `1` | Click a part to select it. Click empty space to deselect. |
| **Move** | `2` | Drag a part across the ground plane. Hold `Shift` and drag up/down to move it up/down. |
| **Resize** | `3` | Drag sideways to change **width (X)**. Hold `Shift` for **depth (Z)**. Hold `Ctrl` for **height (Y)**. Sizes clamp between 0.2 and 200. |
| **Rotate** | `4` | Drag sideways to spin the part around upright (yaw). Hold `Shift` to snap in 15° steps. For tip/tilt, type Orientation numbers. |

Handy quirk: with Move/Resize/Rotate active, if you drag on empty space
while a part is already selected, the drag still applies to that part.

There is **no** `Q`/`E` rotation in Studio. `Q`/`E` fly the camera down/up.

## Studio camera

| Input | Does |
|---|---|
| Right-drag | Orbit around what you are looking at |
| Middle-drag | Pan (slide the view sideways/up/down) |
| Mouse wheel | Zoom in/out |
| `W` `A` `S` `D` | Slide the camera target across the ground |
| `Q` / `E` | Move the camera target down / up |
| `Shift` (while moving) | Camera keys move faster |
| `F` | Focus the selected object |

## Keyboard shortcuts

| Keys | Does |
|---|---|
| `1` `2` `3` `4` | Select / Move / Resize / Rotate tools |
| `F` | Focus selected object |
| `Ctrl+S` | Save place |
| `Ctrl+D` | Duplicate selected |
| `Delete` or `Backspace` | Delete selected |

Shortcuts pause while you are typing in a box, so `WASD` in a name field
won't fly the camera halfway across the world.

## Output and Script Editor

**Output** (bottom-left tab) shows messages: editor actions, script
`print`/`warn` output, and errors. If something breaks, look here first.
The **Clear** button empties it.

**Script Editor** (bottom tab):

1. **Script dropdown** — every Script and LocalScript in your place,
   shown with its full path. Pick one to edit it.
2. **Refresh** — rebuilds the dropdown after you add scripts.
3. **Save Script** — saves your typing into that script. Typing marks it
   "(unsaved changes)" in the status text until you save.
4. **Insert snippet…** — drops in a ready-made pattern at your cursor:
   `KillBrick`, `TeleportPad`, `DoorButton`, `Spinner`, `BouncePad`,
   `GuiCounter`, `PrintHello`.
5. **Compile Check** — checks the code without running it and reports
   "Compile OK" or the error in Output.

Select a Script in the Explorer or Properties and its **Open Script
Editor** button jumps straight here. Language rules: doc 05.

## Workflow tips from builders

- **Anchor while you build.** Inserted parts start anchored. Keep them
  anchored until you *want* falling physics — then test with Play.
- **Turn CanCollide off for decorations** — roads painted on the ground,
  lamp glow balls, window glass — so players don't trip over them.
- **Group into Models.** Insert a Model, drag its parts onto it in the
  Explorer, give it a proper name. Tidy Explorer = happy you.
- **Duplicate, don't rebuild.** `Ctrl+D` copies a part or a whole model,
  nudged sideways so you can see it.
- **Name things properly.** `WallFrontLeft` beats `Part37` every time,
  especially once scripts start looking for names.
- **Play-test often.** Build a bit, press **▶ Play**, walk around, come
  back with **■ Studio**. Small loops catch mistakes early.
- **Save early, save often.** `Ctrl+S` keeps both a file and a browser
  copy. See doc 09 for Load/Share details.

Next: [03 · Models & Shapes Tutorial](03-MODELS-AND-SHAPES-TUTORIAL.md) —
the hands-on build-along course.
