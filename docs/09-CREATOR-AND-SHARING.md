# 09 — Creator & Sharing (Create-a-Game, Saving, Share Codes)

This doc covers the kid-friendly **Create-a-Game** wizard, the
**Block Coding** entry points (full guide: doc 04), how saving/loading
works, the honest truth about share codes, the built-in example worlds,
and a publishing checklist.

> Wizard details below are verified against `js/creator.js`
> (`WORLDS`, `SKIES`, `FUN_ITEMS`, `LESSONS`, `buildGame`) and its entry
> points in `index.html`, `js/main.js` and the Studio ribbon.

---

## 1. The Create-a-Game wizard

Open it from the start screen (**🎨 CREATE A GAME (kids!)**) or from
Studio's ribbon (**🎨 Create-a-Game**). It's a friendly step-by-step
wizard: five steps, then one big **🎉 BUILD & PLAY MY GAME!** button.
⚠️ **Build & Play replaces the current world** — the wizard clears
Workspace and builds your chosen world there (then autosaves it, §3).
Save/download a backup first if the current place matters to you.

1. **Step 1 · Pick your world 🌍** — four cards (default: Rainbow
   World):
   - 🏃‍♂️ **Obstacle Course** (`obby`) — jump rainbow platforms, avoid the lava
   - 🏠 **Blocky House** (`house`) — the template house, ready to finish
   - 🌈 **Rainbow World** (`showcase`, default) — the everything-world
   - 🌱 **Green Baseplate** (`baseplate`) — a blank garden
2. **Step 2 · Name your game 🏷️** — defaults to
   “<your player name>'s BloxIt World” (from the start-screen name), or
   *My BloxIt Game*; max 40 characters. The built world folder gets
   this name, and a **WelcomeGui** title label in StarterGui shows it.
3. **Step 3 · Sky ☀️** — a dropdown: **Day** `14:00:00` (default),
   **Morning** `08:00:00`, **Sunset** `18:00:00`, **Night** `22:00:00`.
   It sets `Lighting.TimeOfDay` (doc 06) — nothing else.
4. **Step 4 · Your shirt colour 👕** — a colour picker (default
   `#0e85ff`). Picking calls `engine.setLocalColor([r,g,b])`, which
   recolours your avatar live (`main.js:179-183`).
5. **Step 5 · Add fun stuff ✨** — checkboxes placed near the spawn
   (bounce pad 🚀, spinning coin 🪙, friendly NPC 🧑‍🤝‍🧑 and button
   door 🚪 start ticked; lava pool 🌋 starts unticked). Each gadget is
   real parts plus a working script: the coin spins on its side, the
   NPC (“Buddy”) says hello in Output when clicked, the door is the
   §6 template door, the bounce pad uses the doc-05 pattern. Read
   their scripts in the Explorer to learn how they work.
6. **🎉 BUILD & PLAY MY GAME!** — stops any running Play, clears
   Workspace, builds the chosen world, renames its root folder to your
   game name, applies the sky, adds unticked/ticked gadgets around the
   spawn, ensures the welcome title GUI, **autosaves** (§3), closes the
   wizard and starts Play.

**🎓 Build-a-House Tutorial** (in the same panel, below the build
button; press **Do it!** per lesson — each button then ticks ✓ Done and
the new part is selected in Studio):

1. **🧱 Floor** — big wooden floor (16×1×12) for the new `MyHouse`
   Model, placed 10 studs past the spawn.
2. **🧱 Walls** — brick back/left/right/front walls, leaving a doorway
   gap at the front.
3. **🪟 Windows** — glass panes (Transparency 0.55, no collision) on
   both side walls.
4. **🏠 Roof** — wooden roof slab plus a brick chimney.
5. **🚪 Magic door** — a `MagicDoor` part with a ClickDetector and a
   script: click it in Play and it slides up 4 studs (and back down),
   printing “Door opened 🚪” / “Door closed”.
6. **🎨 Your turn, builder!** — selects your floor and points you at
   the Properties panel to recolour it, plus a tip to try
   **Insert → Wedge** for ramps. (Lesson 6 asks you to do Lesson 1
   first if no floor exists yet.)

After the wizard or tutorial, everything made is ordinary
parts/scripts: keep building in Studio, or delete what you don't like.

## 2. Block Coding entry point

One door leads to Block Coding (full guide in
[04-KID-SCRIPTING-BLOCKS.md](04-KID-SCRIPTING-BLOCKS.md)):

- Studio ribbon: **🧱 Block Coding** (`studio.js:2000,2114-2116`),
  calling `BF.Blocks.open()` (`js/blocks.js`, loaded by `index.html`
  after `creator.js`).

Honest note: the Create-a-Game wizard (`creator.js`) has **no** Block
Coding button of its own — build with the wizard first, then use the
Studio ribbon. Block Coding attaches a generated `Script` named
`BlockScript` to your part (auto-creating a ClickDetector for
“when clicked” stacks, and a purple neon **MagicBlock** part if nothing
is selected), so blocks and text scripts (doc 05) are interchangeable.

## 3. Saving your game

There are two saves, and they complement each other:

| Save | What happens | Where it lives |
|---|---|---|
| **Studio → Save** button | Downloads **`place.bfplace.json`** to your computer, *and* writes the autosave (below) | Your Downloads folder + this browser |
| **Autosave** | Every save through the engine also stores the place in the browser | `localStorage` key **`bloxit_place_v1`** (`main.js:13,118-121`) |

On startup, BloxIt checks the autosave slot: if a saved place exists it
loads it and shows *"Loaded your saved place from this browser"*
(`main.js:192-204`). **Studio → New Place** asks for confirmation
("Unsaved changes lost"), then replaces the world with a fresh
baseplate + spawn.

⚠️ Browser autosave is tied to *this browser profile on this device*.
Clearing browser storage, switching browser, or using a different
laptop loses it — which is why the downloaded `.bfplace.json` is your
real backup. Keep copies of files you care about.

## 4. Loading a saved game

**Studio → Load** opens a file picker (`.json` / `.bfplace` files) and
loads the chosen place, replacing the current world. The file must be a
BloxIt place file (JSON, §6) — a random `.json` will be rejected with an
error in Output.

Honest note: loading is via the **file picker**. Dropping a file onto
the page is not a load path (Studio's drag-and-drop is for Explorer
tree reparenting) — use the Load button.

## 5. Share codes — what exists, honestly

Studio's **Share Code** button builds a code from your whole place
(`studio.js:1579-1604`, with **Import Code** at `studio.js:1605-1631`):

```
BF1.<base64url-put-the-whole-place-here>.<8-hex-checksum>
```

(`BF1.` prefix, then the JSON place encoded as base64url, then an
FNV-1a checksum — `network.js:210`.)

What the button does:

- Copies the code to your clipboard (`navigator.clipboard`), or, if the
  clipboard is unavailable, opens a **prompt dialog** so you can copy it
  by hand. Output tells you which happened ("Share code copied to
  clipboard").

The Studio ribbon has **both** halves of share-code sharing:

- **Share Code** (above) copies the `BF1.…` code to your clipboard, or,
  if the clipboard is unavailable, opens a prompt dialog so you can copy
  it by hand. Output tells you which happened ("Share code copied to
  clipboard").
- **Import Code** asks you to paste a `BF1.…` code, validates it with
  `decodeShareCode` in `network.js` (checksum included), then shows a
  confirmation — *"Load this shared place? Your current place will be
  replaced (Save first if you need it)"* — and, once confirmed, loads
  the place and reports in Output: "Shared place loaded! Press Play to
  try it."

So sharing a place with a friend can be:

1. **Best way (most reliable):** Studio → **Save**, send them the
   `place.bfplace.json` file. They use Studio → **Load** and pick it.
   Simple, reliable.
2. **Share code way:** send them the `BF1.…` code as text. They use
   Studio → **Import Code**, paste it, confirm, and the place loads.

Handy fallback: the code's middle chunk (between the two dots) is just
base64url-encoded place JSON, so a friend could also decode it by hand
(standard base64 with `-`→`+`, `_`→`/`, padding re-added), save the
result as a `.bfplace.json` file and use **Load** — but **Import Code**
is the normal path now. (The trailing checksum just proves nothing was
mangled in transit; tools that recompute it will agree only if the text
is untouched.)

Share codes contain the **entire place** — long codes are normal for
big worlds, and that's expected, not spam. There are no accounts,
cloud saves, or publishing servers: the code/file *is* the publication
(README "Honest scope").

## 6. Built-in worlds & gadget templates

Ready-made creations you can insert from the Studio **Toolbox** ribbon
or, in code, via `BF.Templates.build(id, game)` (`templates.js:565-580,
626-640`):

| Id | What it inserts |
|---|---|
| `baseplate` | Flat grass plate, spawn pad, neon border. The classic blank canvas. |
| `obby` | Lava-floored rainbow obstacle course: moving platforms, checkpoints, wedge ramps, goal podium + trophy, bounce pad. |
| `showcase` | A whole demo world: roads, house, kill brick, bounce pad, lava pool, spinner, mini-obby tower with beacon, dummy NPC. |
| `house` | Brick house: glass windows, working click door, tiled roof + chimney, furnished interior (table, lamp), path stones. |
| `killbrick` | Neon brick on a plinth that damages whoever touches it (script included). |
| `door` | Stone doorway; click the red button pedestal to slide the door up/down (script + ClickDetector included). |
| `lavafloor` | Glowing lava slab on a dark base that damages touchers (script included). |

Note: the Studio ribbon's Toolbox currently lists the first six (no
`lavafloor` button in `studio.js:28-35`); the full builder set,
including lava floor, exists in `templates.js`. Everything these insert
is ordinary Parts/Scripts — nothing is locked or magic after insertion.

## 7. The .bfplace file format

A `.bfplace.json` file is plain JSON:

```json
{
  "format": "BloxItPlace",
  "version": 1,
  "data": { "Services": [ /* Workspace, Lighting, StarterGui, … trees */ ] }
}
```

(`core.js:849-868`.) Each service serialises its Instance tree:
class, name, properties (Vector3/CFrame/Color3/UDim2 are stored as
tagged objects) and children. Player-objects and runtime characters are
deliberately excluded, so a place file is portable between browsers and
machines — it's just your world, no accounts attached.

## 8. Publishing checklist for kids

Before you share a place with a friend:

1. **Test in Play.** Press Play, walk the whole course, click every
   button, touch every gadget. Watch the Output bar for red errors.
2. **Name things nicely.** `Destination`, `Door`, `Checkpoint` — proper
   names make scripts (and Load failures) much easier to understand.
3. **Check Disabled boxes.** Any script you *want* to run must have
   Disabled unticked (doc 05); anything experimental, tick it off so it
   can't surprise players.
4. **Save a backup file.** Studio → Save downloads
   `place.bfplace.json`. Keep it somewhere safe; it's your real save.
5. **Ask a friend to test.** Send the `.bfplace.json` (easiest) or a
   share code (§5). Fresh eyes find the locked door you forgot about.
6. **Mind performance.** Hundreds of parts fine; avoid thousands of
   loose ones (doc 07). Check the FPS chip in Play.

## 9. Troubleshooting FAQ

**"My place didn't save!"**
Did the download actually happen? Studio → Save downloads
`place.bfplace.json` — check your Downloads folder (some browsers ask
where to save). The browser autosave (`bloxit_place_v1`) only lives in
*this* browser profile; clearing site data / storage, a different
browser, or a different laptop starts you from the default world. If
you have the `.bfplace.json`, Load it back (§4).

**"My scripts are gone after loading!"**
Check the script still exists in the Explorer under its part, and that
**Disabled is unticked** — Disabled state is saved with the place, so
a script you left disabled loads disabled. Also confirm the script is
in a place that runs (§1 of doc 05): `Script` in Workspace/
ServerScriptService, `LocalScript` in StarterGui/StarterPlayer/
Workspace. A script saved in the wrong tree stays silent.

**"I lost a part in the Explorer!"**
Use the Explorer **Filter…** box at the top of the tree to search by
name, and expand collapsed parents — parts hide inside Models/Folders.
Also check you didn't reparent it somewhere odd by drag-and-drop.

**"Share Code button did nothing visible."**
It copies to the clipboard (or shows a copy dialog) — paste into a text
editor to confirm you got a `BF1.…` string. To receive a code, your
friend pastes it into Studio's **Import Code** button instead (§5).

**"Load says invalid…"**
The file must be a `BloxItPlace` JSON (version 1). A truncated
download or a share-code middle-chunk saved without decoding won't
load — re-save from Studio, or decode §5 properly.
