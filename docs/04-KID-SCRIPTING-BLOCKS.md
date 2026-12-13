# 04 — Block Coding for Kids (No Typing Needed!)

Block Coding lets you make things happen in your BloxIt world by stacking
picture blocks instead of typing code. A spinning rainbow block, a
bouncing ball, a doorbell that says hello — if you can stack toy bricks,
you can do this.

> **For grown-ups:** blocks are generated into a normal BloxIt `Script`
> (JavaScript with Roblox-style names — **not** Lua; see
> [05-TEXT-SCRIPTING-REFERENCE.md](05-TEXT-SCRIPTING-REFERENCE.md)).
> Block definitions, code generation and presets below are verified
> against `js/blocks.js` (`BLOCK_DEFS`, `generateCode`, `presets`).

---

## 1. Open Block Coding

1. **In Studio:** click **🧱 Block Coding** in the top ribbon (next to
   **🎨 Create-a-Game**). That's the entry point — the Create-a-Game
   wizard itself has no Block Coding button, so build your world there
   first if you like, then open Studio and use the ribbon button.

The window has three columns: a **palette** of blocks on the left, your
stack (“Your blocks 🧩”) in the middle, and presets + code preview +
attach buttons on the right. Press **Esc** or the ✕ button to close
(it won't close while you're mid-typing in a box).

## 2. Stacking blocks — clicking is enough

You do **not** drag blocks. Click a palette block and it appears at the
bottom of your stack. On each block in your stack:

- **↑ / ↓** move it up or down (top blocks run first),
- **✕** deletes it.

Every program needs one **hat block** (highlighted, with a bumpy top) as
its start. Only the **first hat counts** — code generation takes the
first hat it finds as the wrapper, and all hat blocks are left out of the
body. If there is no hat at all, blocks simply run when the game starts.
Choose one:

| Hat | Meaning |
|---|---|
| ▶ **When game starts** | Runs when you press Play. |
| 👆 **When clicked** | Runs each click on the attached part. If the part has no ClickDetector, one is created for you automatically (see §7). |
| 💥 **When touched by player** | Runs each time something touches the attached part. |

## 3. Every block, explained

Palette categories (the coloured stripe on each block): **Events**,
**Motion**, **Looks**, **Control**, **Fun**.

### 🟨 Events (hat blocks)

| Block | What it does |
|---|---|
| ▶ **When game starts** | Straight-line start: body blocks run once on Play (unless inside a loop). |
| 👆 **When clicked** | Wraps the body in a `MouseClick` handler on the part's ClickDetector — creating that detector if the part doesn't have one. |
| 💥 **When touched by player** | Wraps the body in a `Touched` handler on the attached part. |

### 🟦 Motion

| Block | Parameters (default) | What it does |
|---|---|---|
| ⏱️ **Wait {sec} sec** | sec = `0.5` (clamped 0–30) | Pauses *this script* for that many seconds; the rest of the game carries on. |
| ↪️ **Move** (X / Y / Z boxes) | X = `0`, Y = `2`, Z = `0` (each clamped −100…100) | Moves the attached part by that many studs. Y is up/down, X/Z are sideways. One block moves all three axes at once. |
| 🌀 **Spin {deg}°** | deg = `15` (−360…360) | Turns the part around Y by that many degrees (converted to radians in code), keeping its position and tilt. Negative = backwards. |
| 🚀 **Bounce! power {power}** | power = `45` (0–120) | The star of the show: sets the *attached part's* `Anchored = false` and gives it upward `Velocity` (keeping its sideways speed). An anchored part can't fly — this block un-anchors it for you. |

### 🩷 Looks

| Block | Parameters (default) | What it does |
|---|---|---|
| 💬 **Say: {text}** | text = `Hello!` (up to 120 characters) | Prints your words to the Output bar. |
| 🎨 **Change colour** | colour picker, default `#ff4040` | Repaints the attached part to the picked colour. |
| 🔍 **Grow ×{factor}** | factor = `1.2` (0.1–5) | Multiplies the part's size. `2` doubles it, `0.5` halves it (never smaller than 0.2 studs on any side). |

### 🟧 Control (loops)

| Block | Parameters (default) | What it does |
|---|---|---|
| ♾️ **Forever** | — | Everything after it, up to its **End**, repeats forever until Stop. The generated code sneaks in an `await wait(0.03)` as the loop's first line, so Forever can never freeze the game. |
| 🔁 **Repeat {times} times** | times = `3` (whole number, 1–100) | Everything up to its **End** runs exactly that many times. |
| **End** | — | Closes the nearest open Forever/Repeat. Missing Ends are auto-closed at the bottom of the stack when code is generated. |

**What “inside the loop” means:** in the stack list, position is what
matters — blocks listed between a loop block and its End are inside it.
The stack rows aren't indented, but the **code preview** (right column)
shows the generated indentation, which is the easy way to check what
repeats. If “nothing repeats”, your action block is probably below the
End instead of above it — use ↑ to lift it back inside.

### 🟩 Fun

| Block | What it does |
|---|---|
| 🌈 **Rainbow colours** | Steps the attached part's colour through a fixed rainbow (red, orange, yellow, green, blue, purple), one step each time the block runs. Pair it with a loop for a colour show. |

### Parameters, in general

Every `{…}` in a block name is a box on that block: type a **number**,
type **words**, or click the **colour box**. Changing a parameter updates
the code preview instantly and doesn't disturb the rest of the stack —
the block keeps your cursor focus while you type. Out-of-range numbers
are quietly clamped to the ranges in the tables above.

## 4. Presets — programs already built

Right column: **Ready-made magic ✨** → pick from the dropdown → click
**Load Preset**. Loading replaces your current stack, so tweak freely.
The four presets, exactly as defined in `blocks.js`:

| Preset | Exact stack |
|---|---|
| 🧱 **Bouncy Block** | 💥 When touched → 🚀 Bounce! power 45 |
| 🌈 **Rainbow Spinner** | ▶ When game starts → ♾️ Forever → 🌈 Rainbow colours, 🌀 Spin 10°, ⏱️ Wait 0.1 → End |
| 🎉 **Party Click** | 👆 When clicked → 💬 Say: 🎉 Party time! → 🚀 Bounce! power 35 |
| 🛗 **Moving Lift** | ▶ When game starts → ♾️ Forever → ↪️ Move (X0, Y0, Z4), ⏱️ Wait 1, ↪️ Move (X0, Y0, Z−4), ⏱️ Wait 1 → End |

Two things worth knowing about “Moving Lift”: it glides **along Z**
(towards/away) by 4 studs each way, because that's how its Move blocks
are set. Want a true up-and-down lift? Change the Move boxes to
Y `3` then Y `−3` and drop the waits if you like. And the bounce in
*Party Click* hops the clicked part itself — these blocks always act on
the part the script is attached to.

## 5. Code preview and the ✓ check

The **Your code 💻** pane shows the exact JavaScript your stack
generates, refreshed on every click and keystroke. Under it, a status
line runs BloxIt's **compile check** over that code:

- **✓ Code looks good!** — the code is syntactically valid *and* passes
  the sandbox scan (no banned browser words; doc 05 §10).
- **✗ Oops: …** — something is wrong; read the reason, fix the
  offending block/parameter.

A ✓ means “valid code”, not “correct idea” — a perfectly valid stack
can still spin the wrong part or be attached to the wrong place.

What the generated wrappers look like (simplified):

```js
// When clicked — detector auto-created if missing
var part = script.Parent;
var det = part.FindFirstChild ? part.FindFirstChild('ClickDetector') : null;
if (!det) { det = Instance.new('ClickDetector', part); }
det.MouseClick.Connect(async function (player) {
  print("Hello!");
});
```

```js
// Forever — note the built-in tiny wait
while (true) {
  await wait(0.03);
  part.Color = Color3.fromRGB(255, 80, 80); // …rainbow, spin, etc.
}
```

## 6. Attach your blocks to a part

The header line (**🎯 Attached to: …**) tells you the target before you
commit:

- **💾 Attach to Part** — attaches to the part selected in Studio. If
  nothing (or something that isn't a Part) is selected, a new purple
  neon part named **MagicBlock** (4×2×4 studs, anchored) is created at
  the camera target and used instead.
- **💾 Attach & ▶ Play** — attaches, closes the window, and starts Play
  (restarting Play first if a game is already running).
- **Clear stack** — empties the middle column (nothing is attached until
  you click an Attach button).

Attaching writes a `Script` named **`BlockScript`** under the target
part — reusing the existing `BlockScript` if the part already has one —
sets its `Source` to your generated code and **Disabled = false**, then
selects the part and outputs “🧱 Blocks attached to … — press ▶ Play!”.

Find it later in the **Explorer**: your part → `BlockScript`. You may
open and edit it in the text Script Editor (doc 05), but remember that
is generated code: re-attaching from Block Coding overwrites
`BlockScript`'s Source with the new blocks. Keep hand edits in a copy,
or keep them in blocks.

> Scripts only run while **Play** is pressed and only if **Disabled** is
> unticked. Attaching unticks it for you — but if you tick it later in
> Properties, the blocks go quiet. See §8.

## 7. Four starter projects

### Project 1 — Bouncy ball

Select a Ball part, then stack (or load the **Bouncy Block** preset):

```
💥 When touched by player
🚀 Bounce! power 45
```

Attach & ▶ Play, then touch/roll into the ball. The Bounce block makes
the *ball itself* hop (it un-anchors the ball and sets its upward
Velocity, keeping sideways speed) — so for a bouncy *pad* that launches
players, the text version in doc 05 §8 (BouncePad) is the pattern.

### Project 2 — Spinning rainbow block

Load the **🌈 Rainbow Spinner** preset, or build it:

```
▶ When game starts
♾️ Forever
🌈 Rainbow colours
🌀 Spin 10°
⏱️ Wait 0.1 sec
End
```

Attach & Play. It spins 10° per step, steps one rainbow colour per step,
and waits 0.1 s between steps (plus Forever's built-in 0.03 s).

### Project 3 — Click doorbell that says hello (and hops)

```
👆 When clicked
💬 Say: Hello!
🚀 Bounce! power 20
```

No ClickDetector needed — the **When clicked** hat's generated code
creates one under your part if there isn't one. Attach & ▶ Play, capture
the mouse, click the part: it says hello in Output and hops. (The
preset version says “🎉 Party time!” and bounces at power 35.)

### Project 4 — Moving lift platform

The **Moving Lift** preset exactly:

```
▶ When game starts
♾️ Forever
↪️ Move X 0 · Y 0 · Z 4
⏱️ Wait 1 sec
↪️ Move X 0 · Y 0 · Z -4
⏱️ Wait 1 sec
End
```

For a vertical lift, set the Move boxes to Y `3` / Y `−3` instead of Z.
Anchor the platform first if it shouldn't fall while it travels (Move
blocks just set Position, which works either way).

## 8. Debugging — “nothing happened!”

In order — this catches almost everything:

1. **Attached?** Attach (or Attach & Play) actually pressed? Look for
   `BlockScript` under your part in the Explorer.
2. **Disabled?** Select `BlockScript`: **Disabled must be unticked**.
3. **Play pressed?** Blocks only run in Play. Attach & ▶ Play does both.
4. **Right hat, right target?** `When touched` waits for a touch on that
   part; `When clicked` works without a detector (one is auto-added);
   every action block acts on the **attached part itself**.
5. **Anchored?** Motion via Velocity (Bounce) needs the part unanchored —
   the Bounce block handles that. Spinner/Move set Position/CFrame
   directly, so they work on anchored parts too.
6. **Loop balance?** Is your action block between the loop block and its
   **End**? Check the code preview's indentation.
7. **Read Output.** Red lines during Play name the failing script;
   “✗ Oops:” in Block Coding names a compile problem before you attach.

## 9. Moving on to text scripts

Block Coding is a training-wheels view of the real thing. Every stack
becomes an ordinary `Script` of JavaScript, and the code preview is the
bridge across. When you're ready to type your own — lava that hurts,
doors that slide, counters that count clicks — continue to
**[05-TEXT-SCRIPTING-REFERENCE.md](05-TEXT-SCRIPTING-REFERENCE.md)**.
The ideas map one-to-one: hats become `.Touched.Connect(...)` /
`.MouseClick.Connect(...)`, Forever becomes
`while (true) { … await wait(); }`, Say becomes `print(...)`, and
Spin/Move become the CFrame/Position patterns in doc 05 §6–7.
