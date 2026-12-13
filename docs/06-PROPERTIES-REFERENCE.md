# 06 — Properties Reference

Every object in a BloxIt world is an `Instance` with properties. You can
change them two ways, and they mean the same thing:

- **Properties panel** (Studio, right side): click an object in the
  Explorer or viewport, then edit the fields.
- **Scripts:** `part.Color = Color3.fromRGB(255, 80, 40);`

Defaults below are verified from the class factories in `js/core.js`
(`applyPartDefaults` core.js:602, `applyGuiDefaults`/`applyTextDefaults`
core.js:633, class factories core.js:646-705). Where built-in templates
set a different value, that is noted separately — the *class default* is
what a fresh `Instance.new` gets.

Conventions: colours in scripts are `Color3` values 0..1 per channel
(`Color3.fromRGB(r,g,b)` takes 0..255). `Orientation` is in **degrees**;
`CFrame` rotation (`yaw/pitch/roll`) is in **radians**.

---

## Instance — every object

| Property | Meaning | Default | Tip |
|---|---|---|---|
| `Name` | The object's name in the Explorer. Scripts find things by it (`FindFirstChild('Door')`), so unique names for important parts are worth it. | Same as its class (e.g. a new Part is named `Part`) | Rename things nicely — future-you (and your scripts) will thank you. |
| `ClassName` | What kind of object it is (`Part`, `Script`, `TextButton`…). | Set at creation | **Read-only.** You pick the class at `Instance.new(...)` time, not after. |
| `Parent` | The object it sits inside. Determines where it lives in the Explorer tree. | `null` (nowhere) | Setting `Parent = null` detaches it; reparenting moves it in the tree. Can't parent to itself or create loops. |
| `Children` | Copy of its direct children. | `[]` | Read-only snapshot — use `GetChildren()` for a fresh list, `GetDescendants()` for everything below. |

Useful Instance methods: `FindFirstChild(name[, recursive])`,
`FindFirstChildOfClass('Humanoid')`, `GetChildren()`,
`GetDescendants()`, `IsA('Part')`, `Clone()`, `Destroy()`,
`GetPropertyChangedSignal('Health')`, `IsDescendantOf(ancestor)`.

## Part (and WedgePart / SpawnLocation)

The brick everything is built from. `SpawnLocation` is a Part with spawn
extras; `WedgePart` is a Part whose shape starts as a wedge.

| Property | Meaning | Default | Tip |
|---|---|---|---|
| `Shape` | `Block`, `Ball`, `Cylinder`, or `Wedge`. | `Block` (`Wedge` for a new WedgePart) | WedgePart only changes the starting value — any Part can be given any shape. |
| `Size` | Width × height × depth in studs (Vector3). | `4, 1, 2` | `SpawnLocation` starts `6, 1, 6` instead. |
| `Position` | Centre point in the world (Vector3). | `0, 0, 0` | Always assign a whole new Vector3: `part.Position = new Vector3(p.x, p.y + 1, p.z)`. |
| `Orientation` | Turn of the part in **degrees** (yaw, pitch, roll as a Vector3). | `0, 0, 0` | The friendly version of CFrame rotation. 90 = quarter turn. |
| `CFrame` | Position **and** rotation together (radians internally: `.position`, `.yaw`, `.pitch`, `.roll`). | Identity at origin | For spinning: rebuild it — `new CFrame(part.CFrame.position.clone(), part.CFrame.yaw + 0.05, part.CFrame.pitch, part.CFrame.roll)`. |
| `Color` | The brick's colour. | `163, 162, 165` RGB (mid grey) | Scripts: `Color3.fromRGB(255, 60, 60)`. |
| `Material` | Surface look: `Plastic`, `SmoothPlastic`, `Wood`, `Grass`, `Brick`, `Metal`, `Glass`, `Neon`, `ForceField`, `Sand`, `Rock`. | `Plastic` | `Neon` glows; `Glass` is see-through-ish. Same list as `Enum.Material`. |
| `Transparency` | 0 = solid … 1 = invisible. | `0` | At 0.5+ the part stops casting shadows (perf shortcut). |
| `Anchored` | `true` = pinned in place; physics gravity/velocity ignore it. | `false` | Most scenery should be anchored (cheaper, doc 07). Anchored parts can still be moved by scripts setting Position/CFrame. |
| `CanCollide` | `false` = everything passes through it. | `true` | Turn off for decorations, glass, sky stuff — big speed win. |
| `Velocity` | Movement in studs/second (Vector3). | `0, 0, 0` | Only does anything when **not** Anchored. |
| `RotVelocity` | Spin velocity (Vector3). | `0, 0, 0` | Rarely needed; CFrame spinning in scripts is more predictable. |
| `TopSurface` | Style of the top face: `Studs` or `Smooth`. | `Studs` | Purely cosmetic studs. |
| `BottomSurface` | Style of the bottom face. | `Smooth` | |
| `CastShadow` | Whether it casts a shadow (only near the camera — doc 07). | `true` | Turn off for tiny decorations you don't miss shadows on. |
| `Touched` / `TouchEnded` | Signals (not settable values): fire with the *other* part on contact / separation. | — | Connect in scripts (doc 05), don't edit in Properties. |

### SpawnLocation extras

| Property | Meaning | Default | Tip |
|---|---|---|---|
| `Neutral` | `true` = anyone can spawn here regardless of team. | `true` | Keep `true` unless you build team spawns. |
| `Duration` | Spawn-pad related timer value. | `0` | Leave at 0 for normal spawns. |
| `AllowTeamChangeOnTouch` | Touching changes team (Roblox-style). | `true` | Leave alone unless you build team mechanics. |

(Templates often resize spawns to `8, 1, 8` — that's the template's
choice, not the class default.)

## Model

A folder-with-physics: groups parts that move together.

| Property | Meaning | Default | Tip |
|---|---|---|---|
| `PrimaryPart` | The part that represents the whole Model's position when you move/rotate it. | `null` | Must be a Part *inside* the Model. Character Models don't set one — find their `HumanoidRootPart` by name instead (doc 05). |

Models also get `MoveTo(vector)`, `GetPrimaryPartCFrame()` and
`SetPrimaryPartCFrame(cframe)` helpers.

## Folder

A plain grouping box for tidying the Explorer. No extra properties —
everything you need is inherited from Instance.

## Workspace

The world container. Almost everything visible lives under it.

| Property | Meaning | Default | Tip |
|---|---|---|---|
| `Gravity` | How hard unanchored things fall, in studs/sec². | `60` | Lower it (e.g. `20`) for floaty moon worlds; raise for heavier falls. |

## Lighting

Sun, sky and fog. The renderer also clamps effective fog to the current
quality preset's render distance (doc 07), so the world fades out before
things pop in.

| Property | Meaning | Default | Tip |
|---|---|---|---|
| `Brightness` | Overall scene light intensity. | `1` | Try 0.7–1.5. |
| `Ambient` | Flat fill light colour (all directions). | `0.5, 0.5, 0.5` grey | Warmer tint = cosy evening. |
| `OutdoorAmbient` | Fill light for outdoor surfaces. | `0.5, 0.5, 0.5` grey | Usually tweak together with `Ambient`. |
| `FogColor` | Colour of the distance fog. | `0.75, 0.83, 1` pale blue | Match your sky colour for seamless distance. |
| `FogStart` | Distance where fog begins to thicken. | `200` | |
| `FogEnd` | Distance where fog is total. `0`/unset = no fog. Effective end is clamped to render distance (doc 07). | `2000` | Lower values = moodier, shorter view. |
| `TimeOfDay` | Time as text `HH:MM:SS`. | `14:00:00` (2pm) | Presets: `07:00:00` sunrise · `12:00:00` noon · `14:00:00` afternoon · `18:30:00` sunset · `22:00:00` night. |
| `GlobalShadows` | Master switch for part shadows. | `true` | Off = faster on weak laptops (the Quality preset + Shadows toggle do related work, doc 07). |
| `BackgroundColor` | Sky/background colour behind everything. | `0.53, 0.71, 1` sky blue | Night sky? Pair a dark colour with `TimeOfDay` 22:00. |

## Script / LocalScript

| Property | Meaning | Default | Tip |
|---|---|---|---|
| `Source` | The JavaScript text of the script. | `''` (empty) | Edit in the Script Editor tab (doc 05). Block Coding writes a `Script` named `BlockScript` here for you (doc 04). |
| `Disabled` | `true` = the engine skips this script completely on Play. | `false` | The #1 "why doesn't it run?" check. Unticked = runs. |

## ClickDetector

Child of a part; makes the part clickable in Play.

| Property | Meaning | Default | Tip |
|---|---|---|---|
| `MaxActivationDistance` | How far away (in studs) a player can click this part. | `32` | Template gadgets usually set `24`. Bigger = clickable from further, easier for kids. |

Signals: `MouseClick(player)`, `MouseHoverEnter`, `MouseHoverLeave`.

## Humanoid

The health/movement brain inside a character Model.

| Property | Meaning | Default | Tip |
|---|---|---|---|
| `Health` | Current health. Reaching 0 (via TakeDamage) kills the character. | `100` | Read it in scripts for health bars; set it directly or with TakeDamage/Heal. |
| `MaxHealth` | Health ceiling. | `100` | Boss characters: raise both (max first). |
| `WalkSpeed` | Movement speed in studs/second. | `16` | The server reads this every physics step — raising it really speeds the character up. |
| `JumpPower` | Jump strength. | `30` | 50+ = very bouncy games. |

Signals: `Died`, `HealthChanged(newHealth)`, `Running`. Methods:
`TakeDamage(amount)`, `Heal(amount)` — Humanoid only.

## Player (runtime — you don't build these)

Created by the server when someone joins Play; not saved in your place.

| Property | Meaning | Default | Tip |
|---|---|---|---|
| `UserId` | Numeric id of this player instance. | Auto-increasing when a Player object is created; spawned players get `player-number × 1000` | In scripts, `player.Name` is more useful than the id. |
| `DisplayName` | Name shown for the player. | `''` on a raw Player; the server sets it to the player's name on spawn | Read-only in practice — set at join time. |
| `Character` | The character Model in Workspace (with Humanoid + HumanoidRootPart). | `null` until spawned | `player.Character` → `FindFirstChild('Humanoid')` / `FindFirstChild('HumanoidRootPart')`. |
| `TeamColor` | Team colour (Color3). | `0, 0, 1` blue | Settable by the server host; mostly informational in single-browser Play. |
| `AccountAge` | Account age value. | `0` | Decorative here. |

`game.Players.PlayerAdded` / `PlayerRemoving` are the signals for joins
and leaves (with the spawn-timing caveat in doc 05 §5).

## ScreenGui

The HUD container. Put ScreenGuis under **StarterGui** to see them in
Play.

| Property | Meaning | Default | Tip |
|---|---|---|---|
| `Enabled` | `false` hides the whole GUI. | `true` | Toggle this from a script to show/hide a menu. |
| `DisplayOrder` | Draw-order layer vs other ScreenGuis (higher = on top). | `0` | Menus on top: give them a higher number. |
| `IgnoreGuiInset` | Whether to ignore the top screen inset. | `false` | Leave alone unless your GUI hides under the top bar. |

## Frame / TextLabel / TextButton (GuiObjects)

Frames draw a box; labels draw text; buttons draw clickable text. All
share the GuiObject properties:

| Property | Meaning | Default | Tip |
|---|---|---|---|
| `Size` | Width/height as a **UDim2** (scale + offset, below). | `UDim2(0,0,0,0)` | A fresh GUI object is invisible-sized — always set a size! `new UDim2(0, 200, 0, 50)` = 200×50 pixels. |
| `Position` | Where its anchor sits, as a UDim2 relative to its parent. | `UDim2(0,0,0,0)` | Pair with `AnchorPoint` (below) to place by centre/corner. |
| `AnchorPoint` | Which point of the object `Position` refers to (Vector3, 0..1). | `0, 0, 0` (top-left) | `0.5, 0.5, 0` = Position is the object's centre — very handy for centred menus. |
| `BackgroundColor3` | Box colour. | White `1, 1, 1` | |
| `BackgroundTransparency` | 0 = solid box … 1 = invisible box (text still shows). | `0` | Labels usually use `1` so only text shows. |
| `Visible` | `false` hides just this element. | `true` | Scripts toggle this for popups. |
| `BorderSizePixel` | Border thickness in pixels. | `1` | `0` = no border. |
| `BorderColor3` | Border colour. | Black `0, 0, 0` | |
| `ZIndex` | Draw order within the same ScreenGui. | `1` | Higher draws on top of siblings. |
| `Text` (labels/buttons) | The words shown. | `''` | Scripts read/write it — counters live here. |
| `TextColor3` (labels/buttons) | Text colour. | Black `0, 0, 0` | |
| `FontSize` | Text size. | `14` | Big numbers for titles. |
| `TextScaled` | Stretch text to fit the box instead of fixed size. | `false` | `true` = auto-fit headlines. |
| `AutoButtonColor` (button) | Button brightens when hovered/pressed. | `true` | Keep on for buttons. |
| `MouseButton1Click` (button) | Signal fired on click (no arguments). | — | Connect in a LocalScript (doc 05). |

### UDim2 in 20 seconds

`UDim2(xScale, xOffset, yScale, yOffset)` — each axis is
**scale × parent-size + offset pixels**:

- **Scale** is a fraction of the parent: `0.5` = half the parent's width.
  `1` = full width. Scales survive window resizes; offsets don't.
- **Offset** is plain pixels added on top.

Examples (parent is the screen/ScreenGui):

| UDim2 | Means |
|---|---|
| `UDim2(0, 200, 0, 50)` | Exactly 200×50 pixels (top-left at parent's top-left). |
| `UDim2(0.5, 0, 0, 40)` | Half the screen wide, 40 px tall. |
| `UDim2(1, 0, 0, 48)` | Full-width bar, 48 px tall — a classic top bar. |
| Position `UDim2(0.5, 0, 0.5, 0)` + AnchorPoint `0.5, 0.5, 0` | Perfectly centred, whatever the window size. |

Rule of thumb: use **scale** for "fill the screen" layout, **offset**
for fixed-size buttons, and **AnchorPoint 0.5, 0.5** whenever you want
"centre of this object here".

## Sound (honest note)

| Property | Meaning | Default | Tip |
|---|---|---|---|
| `SoundId` | Id/text identifying the sound. | `''` | Stored and saved, but… |
| `Volume` | Volume level. | `0.5` | |
| `IsPlaying` | Whether it is marked playing. | `false` | `Play()` sets this `true` and fires `Played`; `Stop()` sets it `false`. |
| `IsPaused` | Whether paused. | `false` | |

**BloxIt has no audio playback / asset system yet.** A Sound object
remembers its settings and `Play()`/`Stop()` toggle state, but no noise
comes out of your speakers and there is no sound file to load. Treat it
as a placeholder for a future feature — don't design a game around
heard sounds.
