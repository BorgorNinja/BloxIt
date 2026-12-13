# 05 — Text Scripting Reference

BloxIt creator scripts are **JavaScript with Roblox-style names** — not
Lua. There is no `local`, no `end`, no `--` comments, and no `:` method
calls (`part:Touched()` is invalid). Events use dot syntax:
`part.Touched.Connect(function(hit) { ... })`. This page is the complete
reference for what you can write, where it runs, and the recipes that
cover almost everything beginners build.

Verified against `js/scripting.js`, `js/core.js`, `js/templates.js`,
`js/network.js` and `js/main.js`.

---

## 1. Where scripts live

Scripts run **only while Play is pressed**, and only if their **Disabled**
property is unticked. Where you put the script decides which kind runs:

| Script kind | Put it in… | Runs as |
|---|---|---|
| `Script` (server script) | **ServerScriptService**, or **inside a Part/Model in Workspace** | Server-flavoured. This is the normal place for gameplay: kill bricks, doors, lifts. |
| `LocalScript` | **StarterGui** (inside a `ScreenGui`), **StarterPlayer**, or anywhere in **Workspace** | Client-flavoured. Normal place for GUI buttons. |

BloxIt is a single-page simulation: the "server" and the local client run
in the same browser tab (bots are simulated players). So "server" vs
"client" here mostly decides *which scripts the engine collects* on
Play — `Script`s are gathered from ServerScriptService + Workspace, and
`LocalScript`s from StarterGui + StarterPlayer + Workspace
(`scripting.js:394-425`). A `Script` hidden inside StarterGui will not
run; a `LocalScript` in ServerScriptService will not run either. A
`Script` inside a Part in Workspace runs — that's how template gadgets
(KillBrick, BouncePad, …) are wired.

**Lifecycle:** pressing Play starts every enabled script once, top to
bottom. Pressing **Stop** kills all running loops cleanly (see §3).
Editing a script *while playing* does nothing until the next Play —
scripts are read when Play starts. Scripts also don't run at all in
Studio/edit mode.

Inside any script, `script` is the script object itself, and
`script.Parent` is whatever you put it in — usually the part or GUI it
belongs to. (`var part = script.Parent;` is the most common first line.)

## 2. The globals you get

Every script runs in a sandbox with exactly these names available
(`scripting.js:116-120`), plus ordinary JavaScript built-ins (`Math`,
`parseInt`, arrays, …):

| Global | What it is |
|---|---|
| `game` | The DataModel. `game.Workspace`, `game.Players`, `game.StarterGui`, `game.ServerScriptService`, `game.Lighting`… |
| `workspace` | Shortcut for `game.Workspace`. All your world parts live here. |
| `script` | This script instance. `script.Parent`, `script.Name`, `script.Disabled`. |
| `Instance` | `Instance.new('Part', workspace)` makes new objects. |
| `Vector3` | `new Vector3(x, y, z)` — positions, sizes, velocities. Has `.clone()`, `.x/.y/.z`, `.add()`, `.length()`… |
| `CFrame` | Position + rotation. `new CFrame(position, yaw, pitch, roll)` **or** `CFrame.new(position, yaw, pitch, roll)` — angles in **radians** (see §6). |
| `Color3` | `new Color3(r, g, b)` with values 0..1, or `Color3.fromRGB(255, 0, 0)` with 0..255. |
| `UDim2` | GUI sizes/positions: `new UDim2(xScale, xOffset, yScale, yOffset)` (doc 06). |
| `print(...)` | Writes to the Output console (Studio's Output pane). |
| `warn(...)` | Like `print`, shown as a warning. |
| `wait(seconds)` | **Awaitable pause.** `await wait(1)` pauses this script for 1 second. `await wait()` = until the next frame. (`task.wait` is the same function.) |
| `spawn(fn)` | Runs `fn` soon (next tick) without blocking this script. `task.spawn` too. |
| `delay(seconds, fn)` | Runs `fn` after the delay. `task.delay` too. |
| `task` | `{ wait, spawn, delay, defer }` — aliases of the above (`task.defer(fn)` = `spawn(fn)`). |
| `math` | The JavaScript `Math` object: `math.sin`, `math.cos`, `math.floor`, `math.random`… (capital `Math` also works.) |
| `tick` | The **Heartbeat signal** (odd name, verified in `scripting.js:339`): `tick.Connect(function(dt) {})` runs your function every frame with the elapsed seconds. Also reachable as `game.Heartbeat`. |
| `settings` | An (usually empty) settings object passed in by the host. Rarely needed. |
| `Enum` | `Enum.Material.Plastic`, `Enum.PartType.Ball`, … — plain strings are fine too. |

Top-level `await` is legal: script bodies are wrapped in an async
function, so `await wait(1)` at the top level just works.

## 3. Waiting: `wait`, Heartbeat, spawn/delay/task

- **`await wait(seconds)`** pauses *this* script (not the game) until
  that much game time has passed, then resumes. `await wait()` with no
  number waits **one Heartbeat tick** — one frame at the fixed 60 Hz
  Play step. Waiting is processed by the host each frame: if Play is
  stopped, pending waits are cancelled, not leaked.
- **Loops must wait.** A `while (true) { … }` loop with no `await wait()`
  inside will spin without ever yielding — the engine can only stop it at
  its next wait. Always put a wait in every infinite loop. `while (true)
  { spin; await wait(); }` yields once per frame.
- **Heartbeat:** `tick.Connect(function(dt) { ... })` (or
  `game.Heartbeat.Connect(...)`) calls your function every frame with
  `dt` = seconds since last frame. Good for smooth per-frame updates.
- **`spawn(function() { ... })`** starts a side task that begins on the
  next tick, without blocking the current script. The function may be
  `async` and `await wait(...)` inside it. Perfect for "click starts a
  tween" (§8).
- **`delay(seconds, function() { ... })`** schedules a one-off function
  later.
- **Stop is clean, on purpose.** When you press Stop, running scripts are
  cancelled at their next wait: the wait *rejects* with an internal
  "script stopped" error that the engine swallows silently. So a frozen
  loop after Stop is **correct behaviour**, not a bug — press Play again
  to restart scripts from the top.

## 4. Output: `print` and `warn`

`print('Hello!')` and `warn('Ouch!')` appear in Studio's **Output** pane
during Play (and the browser console). They accept multiple values and
join them with spaces: `print('Health:', hum.Health)`. Errors thrown by
your script also land in Output as red lines naming the script — read
those first when something breaks.

## 5. Events

Events are `Signal` objects. Subscribe with `.Connect(fn)`; the returned
connection has `.disconnect()`. (Lowercase `.connect` also works.)

### Part.Touched / Part.TouchEnded

`part.Touched.Connect(function(hit) { ... })` — `hit` is the **other
part** that touched yours (a character's body part, a falling ball, …),
not your part and not the player. To affect a character, walk up from
`hit` looking for a `Humanoid` child (see the helper in §8), or find the
character model and its `HumanoidRootPart`:

```js
var rootPart = character.FindFirstChild('HumanoidRootPart');
var hum = character.FindFirstChild('Humanoid');
```

Despite the Roblox-style name, `FindFirstChild('HumanoidRootPart')` is
how you get a character's root part; do **not** rely on `PrimaryPart` —
spawned characters don't set one (the templates fall back to
`FindFirstChild('HumanoidRootPart')` for exactly this reason).

### ClickDetector.MouseClick(player)

Put a `ClickDetector` as a child of a part, then
`detector.MouseClick.Connect(function(player) { ... })`. `player` is the
clicking `Player` instance. Clicks are raycast from the camera in Play;
`MaxActivationDistance` (default **32** studs — doc 06) limits range.
`MouseHoverEnter` / `MouseHoverLeave` signals also exist.

### TextButton.MouseButton1Click

For GUI buttons: `button.MouseButton1Click.Connect(function() { ... })`
takes no arguments. The button must be usable in Play GUI (inside a
`ScreenGui` in StarterGui — doc 06).

### Humanoid.Died / Humanoid.HealthChanged

- `hum.Died.Connect(function() { ... })` fires once when health reaches 0
  via `TakeDamage`.
- `hum.HealthChanged.Connect(function(newHealth) { ... })` fires after
  damage or healing.
- `hum.TakeDamage(amount)` reduces health (clamped 0..MaxHealth),
  `hum.Heal(amount)` restores it. Both are Humanoid-only methods.

### game.Players.PlayerAdded(player)

`Players` has `PlayerAdded` / `PlayerRemoving` signals; the network
server fires `PlayerAdded(player)` when a player spawns
(`network.js:418,480`), with `player.Character` already set.

⚠️ **Honest timing caveat:** Play spawns you (and the bots) *before* it
starts your scripts, so a `PlayerAdded` handler registered at script
start will **miss the players who are already there**. Handle existing
players too:

```js
var players = game.Players;
players.PlayerAdded.Connect(function(player) { print('joined', player.Name); });
var existing = players.GetChildren();
for (var i = 0; i < existing.length; i++) print('already here', existing[i].Name);
```

### GetPropertyChangedSignal + Changed

`obj.GetPropertyChangedSignal('Health').Connect(function() { ... })`
fires when that property is set through the engine. There's also the
catch-all `obj.Changed.Connect(function(propName) { ... })`, which
receives the property name (e.g. `'Position'`, `'Health'`). Handy for
reacting to designer changes… just remember script assignments fire
these too.

## 6. Instance API essentials

```js
var ball = Instance.new('Part', workspace);   // create + parent in one go
ball.Name = 'MyBall';                          // every Instance has Name + ClassName (read-only)
ball.Parent = workspace;                       // reparent (null = remove from world, not destroy)
var kids   = ball.GetChildren();               // direct children (array copy)
var deep   = workspace.GetDescendants();       // everything below, recursively
var det    = ball.FindFirstChild('ClickDetector');       // by Name, direct child or null
var hum    = model.FindFirstChildOfClass('Humanoid');    // by class
var ok     = ball.IsA('Part');                 // true for its class and ancestors
ball.Destroy();                                // remove + clean up (children too)
var copy   = ball.Clone();                     // duplicate (note: signals are NOT copied)
```

Rules that bite beginners:

- `ClassName` is read-only — it's set by `Instance.new`.
- `Parent = null` only detaches; the object still exists. `Destroy()`
  is the real delete.
- `FindFirstChild(name)` searches **direct children only** unless you
  pass `true` as second argument for a recursive search.
- Names are not unique. If names matter (e.g. a part called
  `Destination`), keep them unique — lookups return the first match.

Vector3/CFrame/Color3 essentials:

- `new Vector3(x, y, z)`; read/write `.x`, `.y`, `.z`. **Assign whole
  Vector3s**: `part.Position = new Vector3(p.x, p.y + 1, p.z)`. Don't
  try to nudge with `part.Position = p.y + 1` (wrong type) and don't rely
  on mutating `part.Position.y` in place as your main write — a fresh
  Vector3 assignment is what the engine notices, saves and fires
  property signals for.
- `part.CFrame` is position + rotation in one. Rotation fields are
  **radians**: `part.CFrame.yaw`, `.pitch`, `.roll`. To spin a part while
  keeping its place and tilt:

  ```js
  part.CFrame = new CFrame(part.CFrame.position.clone(), part.CFrame.yaw + 0.05, part.CFrame.pitch, part.CFrame.roll);
  ```

  `CFrame.new(position, yaw, pitch, roll)` is the same constructor.
  (`part.Orientation`, by contrast, is a Vector3 in **degrees** — doc 06.)
- Colours: `part.Color = Color3.fromRGB(255, 80, 40);`

## 7. Moving parts + Humanoid

Part properties you'll set constantly (full table in doc 06):

```js
part.Position = new Vector3(0, 5, 10);
part.Size = new Vector3(4, 1, 4);
part.Color = Color3.fromRGB(255, 60, 60);
part.Material = 'Neon';          // or Enum.Material.Neon
part.Anchored = true;            // true = pinned in place (scripts can still move it)
part.CanCollide = false;         // false = ghosts through everything
part.Velocity = new Vector3(0, 20, 0);   // only matters when NOT Anchored
part.CFrame = new CFrame(part.Position, 0.785, 0, 0);  // yaw = 45° in radians
```

Humanoid:

```js
hum.Health = 50;                 // set directly, or:
hum.TakeDamage(25);              // clamped to 0..MaxHealth; fires Died at 0
hum.Heal(25);                    // clamps at MaxHealth
hum.WalkSpeed = 24;              // default 16; the server reads this every step
hum.JumpPower = 50;              // default 30
print(hum.Health, '/', hum.MaxHealth);
```

Changing `WalkSpeed`/`JumpPower` on a spawned character's Humanoid really
changes how that character moves, because the character controller reads
them each step (`network.js:521,602`).

## 8. Recipes (copy, paste, tweak)

All recipes are complete, valid sandbox scripts. Put each `Script` where
the header says, keep **Disabled unticked**, press Play.

### Helper: find the Humanoid behind a touch

`Touched` gives you a part. Characters are Models containing a Humanoid,
so walk up the parent chain and check each level's children:

```js
function findHumanoid(hit) {
  var o = hit;
  while (o) {
    if (o.ClassName === 'Humanoid') return o;
    if (o.GetChildren) {
      var c = o.GetChildren();
      for (var i = 0; i < c.length; i++)
        if (c[i].ClassName === 'Humanoid') return c[i];
    }
    o = o.Parent;
  }
  return null;
}
function findRootPart(hit) {
  var o = hit;
  while (o) {
    if (o.Name === 'HumanoidRootPart') return o;
    if (o.GetChildren) {
      var c = o.GetChildren();
      for (var i = 0; i < c.length; i++)
        if (c[i].Name === 'HumanoidRootPart') return c[i];
    }
    o = o.Parent;
  }
  return hit;
}
```

### KillBrick — damages whoever touches it

`Script` **inside the brick part**:

```js
var brick = script.Parent;
brick.Touched.Connect(function(hit) {
  var hum = findHumanoid(hit);
  if (hum) hum.TakeDamage(100);
});
print('KillBrick ready');
```

(Add the helper above.) The same pattern drives the template lava
floors.

### BouncePad — launches whoever steps on it

`Script` **inside the pad part**. This is the pattern the built-in
BouncePad template uses (`templates.js:173-183`): find the character's
`HumanoidRootPart` and give it upward velocity.

```js
var pad = script.Parent;
pad.Touched.Connect(function(hit) {
  var rootPart = findRootPart(hit);
  if (!rootPart) return;
  var v = rootPart.Velocity || new Vector3(0, 0, 0);
  rootPart.Velocity = new Vector3(v.x, 55, v.z);
});
print('BouncePad ready');
```

(Add the helper above; the template's power is 55.) Note for loose
*props* rather than characters: `Velocity` only moves parts that are
**not Anchored** — an anchored part ignores velocity entirely.

### Button Door — click toggles a door up/down

Setup: a `Model` containing a part named **Door**, a button part with a
**ClickDetector** child, and the `Script` in the **Model** (the pattern
the template door uses). The door tweens in 20 steps so it slides
smoothly instead of teleporting:

```js
function findByName(root, name) {
  if (!root) return null;
  if (root.Name === name) return root;
  if (root.GetChildren) {
    var c = root.GetChildren();
    for (var i = 0; i < c.length; i++) { var f = findByName(c[i], name); if (f) return f; }
  }
  return null;
}
function findDetector(root) {
  if (!root) return null;
  if (root.ClassName === 'ClickDetector') return root;
  if (root.GetChildren) {
    var c = root.GetChildren();
    for (var i = 0; i < c.length; i++) { var f = findDetector(c[i]); if (f) return f; }
  }
  return null;
}
var model = script.Parent;
var door = findByName(model, 'Door');
var detector = findDetector(model);
if (door && detector) {
  var closedY = door.Position.y;
  var openY = closedY + (door.Size.y || 6);
  var isOpen = false;
  var moving = false;
  detector.MouseClick.Connect(function(player) {
    if (moving) return;
    moving = true;
    isOpen = !isOpen;
    var fromY = isOpen ? closedY : openY;
    var toY = isOpen ? openY : closedY;
    spawn(async function() {
      for (var s = 1; s <= 20; s++) {
        var y = fromY + (toY - fromY) * (s / 20);
        door.Position = new Vector3(door.Position.x, y, door.Position.z);
        if (s < 20) await wait(0.03);
      }
      moving = false;
    });
  });
  print('Button door ready');
} else {
  print('Button door: need a Door part and a ClickDetector in this Model');
}
```

### Moving Platform — glides back and forth (sine wave)

`Script` **inside the platform part**. It keeps a phase counter and
moves the part with `Math.sin`, yielding every 0.05 s (the templates'
moving-platform pattern):

```js
var plat = script.Parent;
var baseX = plat.Position.x;
var baseY = plat.Position.y;
var baseZ = plat.Position.z;
var phase = 0;
while (true) {
  phase = phase + 0.06;
  plat.Position = new Vector3(baseX + Math.sin(phase) * 3, baseY, baseZ);
  await wait(0.05);
}
```

Change `* 3` for a longer/shorter travel, and put `Math.sin(phase) * 3`
on another axis to move vertically or sideways.

### Spinner — rotating parts, correctly

`Script` **inside the spinning part**. The built-in Spinner template
tries fancy helpers and falls back to building a fresh CFrame; this is
that fallback, kept simple and correct (`new CFrame(pos, yaw, pitch,
roll)` is real — see §6):

```js
var part = script.Parent;
while (true) {
  part.CFrame = new CFrame(part.CFrame.position.clone(), part.CFrame.yaw + 0.05, part.CFrame.pitch, part.CFrame.roll);
  await wait();
}
```

`await wait()` (no argument) = spin once per frame. Bigger yaw steps =
faster spin; anchor the part if it shouldn't also fall.

### Teleporter Pad — send players to the Destination part

`Script` **inside the pad**. Name the arrival part **`Destination`**
anywhere in Workspace; whoever touches the pad appears 3 studs above it:

```js
var pad = script.Parent;
pad.Touched.Connect(function(hit) {
  var dest = null;
  var all = workspace.GetDescendants();
  for (var i = 0; i < all.length; i++) {
    if (all[i].Name === 'Destination') { dest = all[i]; break; }
  }
  if (!dest) return;
  var o = hit;
  var rootPart = null;
  while (o) {
    if (o.Name === 'HumanoidRootPart') { rootPart = o; break; }
    if (o.GetChildren) {
      var c = o.GetChildren();
      for (var j = 0; j < c.length; j++)
        if (c[j].Name === 'HumanoidRootPart') rootPart = c[j];
    }
    if (rootPart) break;
    o = o.Parent;
  }
  if (rootPart) rootPart.Position = new Vector3(dest.Position.x, dest.Position.y + 3, dest.Position.z);
});
print('TeleportPad ready');
```

### Lava that hurts over time

`Script` **inside the lava part**. Touching starts a damage loop for
that character only; stepping off (TouchEnded) stops it, and a guard
list stops duplicate loops if the lava re-fires Touched:

```js
var lava = script.Parent;
var hurting = []; // { hum, active }
function humOf(hit) {
  var o = hit;
  while (o) {
    if (o.GetChildren) {
      var c = o.GetChildren();
      for (var i = 0; i < c.length; i++)
        if (c[i].ClassName === 'Humanoid') return c[i];
    }
    o = o.Parent;
  }
  return null;
}
lava.Touched.Connect(function(hit) {
  var hum = humOf(hit);
  if (!hum) return;
  for (var i = 0; i < hurting.length; i++)
    if (hurting[i].hum === hum && hurting[i].active) return;
  var entry = { hum: hum, active: true };
  hurting.push(entry);
  spawn(async function() {
    while (entry.active && hum.Health > 0) {
      hum.TakeDamage(10);
      await wait(0.5);
    }
    entry.active = false;
  });
});
lava.TouchEnded.Connect(function(hit) {
  var hum = humOf(hit);
  if (!hum) return;
  for (var i = 0; i < hurting.length; i++)
    if (hurting[i].hum === hum) hurting[i].active = false;
});
print('Lava ready');
```

### GUI Counter button — clicks count up

Setup: in **StarterGui**, a `ScreenGui` (call it `CounterGui`) containing
a `TextButton` named **CounterButton** with Text `0` and a `TextLabel`
named **CounterLabel**. Put this `LocalScript` **inside the ScreenGui**
(the built-in `GuiCounter` template works the same way):

```js
var gui = script.Parent;
var button = null;
var label = null;
var all = gui.GetDescendants();
for (var i = 0; i < all.length; i++) {
  if (all[i].Name === 'CounterButton') button = all[i];
  if (all[i].Name === 'CounterLabel') label = all[i];
}
if (button && label) {
  button.MouseButton1Click.Connect(function() {
    var n = parseInt(label.Text, 10) || 0;
    label.Text = String(n + 1);
  });
  print('GuiCounter ready');
} else {
  print('GuiCounter: CounterButton/CounterLabel not found');
}
```

### NPC that says hello

Build a dummy character `Model` (head/torso/arms/legs + a `Humanoid`),
give its torso a `ClickDetector`, and put this `Script` **in the Model**:

```js
var npcModel = script.Parent;
function findDetector(root) {
  if (!root) return null;
  if (root.ClassName === 'ClickDetector') return root;
  if (root.GetChildren) {
    var c = root.GetChildren();
    for (var i = 0; i < c.length; i++) { var f = findDetector(c[i]); if (f) return f; }
  }
  return null;
}
var npcDetector = findDetector(npcModel);
if (npcDetector) {
  npcDetector.MouseClick.Connect(function(player) {
    print("Hello! I'm a dummy NPC.");
  });
}
```

Honest note: `print` talks to the **Output console**, not a speech
bubble over the NPC's head — BloxIt has no floating-bubble system.
Player clicks are what triggers it, exactly like the template dummy.

## 9. Ready-made snippets (Templates)

`BF.Scripts.Templates` ships seven recipes, selectable in the Studio
script editor's **Insert snippet…** dropdown (`scripting.js:438-562`):

| Snippet | Needs |
|---|---|
| `KillBrick` | `Script` in a part; damages the toucher for 100 |
| `TeleportPad` | `Script` in a pad; a part named `Destination` |
| `DoorButton` | `Script` in a button part with a ClickDetector; a part named `Door` |
| `Spinner` | `Script` in a part; spins it forever |
| `BouncePad` | `Script` in a pad; launches the toucher upward |
| `GuiCounter` | `LocalScript` in a ScreenGui with `CounterButton`/`CounterLabel` |
| `PrintHello` | anywhere; prints once, then every second |

Separately, the **Toolbox templates** (`templates.js`) insert whole
gadgets with their scripts already attached — Kill Brick, Button Door,
Lava Floor, House, Obby, Showcase, Baseplate (doc 09). Steal from those
scripts freely; that's what they're for.

## 10. Sandbox limits & safety

Scripts are scanned before they run. These tokens are **banned**
(case-sensitive substring scan, after comments/strings are stripped —
`scripting.js:96-114`):

`window`, `document`, `globalThis`, `eval`, `Function`, `require`,
`process`, `fetch`, `localStorage`, `sessionStorage`, `XMLHttpRequest`,
`importScripts`, `__proto__`, `constructor`, `prototype`

Consequences:

- Scripts **cannot touch the web page** around the game: no DOM, no
  network fetches, no browser storage, no `eval`. Your world is the
  sandboxed `game`/`workspace` API and nothing else.
- The scan is a blunt substring check — an innocent identifier that
  *contains* a banned word (e.g. a variable called `mywindow`) will also
  trigger it. Rename the variable.
- It's a guard rail for creator scripts, **not a hardened security
  boundary** (`scripting.js:10`) — appropriate for a classroom engine,
  not a vault.
- Scripts can't read the page's localStorage, so they can't steal your
  saved place; saving happens through Studio's Save (doc 09), not from
  inside scripts.

## 11. Troubleshooting

| Symptom | Likely cause & fix |
|---|---|
| Nothing happens at all | **Disabled** ticked on the script? Wrong parent (`Script` in StarterGui / `LocalScript` in ServerScriptService never runs)? Not pressing Play? Scripts only run in Play. |
| Worked before, broke after my edit | You edited Source **while playing** — edits apply next Play. Stop, fix, Play again. |
| Red line in Output | Read it: it names the script and the error (e.g. "Cannot read property of null" = a `FindFirstChild` returned nothing). Guard lookups with `if (!x) return;`. |
| "Banned token in script" | You used (or spelled) a banned word from §10 — including inside an innocent variable name. Rename and retry. |
| Loop is frozen after Stop | **Correct.** Stop cancels waits; scripts restart from the top on the next Play. Not a hang. |
| `while (true)` with no messages, game crawls | Missing `await wait()` inside the loop. Every infinite loop must yield. |
| Click does nothing | No ClickDetector under the part, or the click ray missed (mouse not captured / too far — default range 32 studs). |
| `PlayerAdded` never fired for me | You spawned before scripts started (§5). Also handle players already in `game.Players.GetChildren()`. |
| GUI button invisible in Play | GUI must be a `ScreenGui` under **StarterGui**; also check `Enabled`/`Visible` (doc 06). |
| Velocity does nothing | Part is **Anchored**. Unanchor it, or move it by setting `Position`/`CFrame` instead. |
