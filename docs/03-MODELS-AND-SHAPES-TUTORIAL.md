# 03 · Models & Shapes Tutorial 🧱

This is the big one: how to make models (houses, cars, towers, anything)
out of BloxIt's four basic shapes. Follow along and click exactly where
it says. By the end you will build four things: a Dog House, a Car, a
Rainbow Tower, and Slides & Ramps.

You need Studio basics from [doc 02](02-STUDIO-GUIDE.md): Insert, tools
(keys `1`–`4`), Explorer, Properties, and `Ctrl+S`.

## First: what is a Model?

A **Model** is a named group of Parts. Think of a "toy box" with a label:

- `House` (Model) contains `Floor`, `Roof`, `Door`…
- `Car` (Model) contains `Body`, `WheelFL`, …

Models keep your Explorer tidy, and scripts can find a whole model at
once. Models also have a **PrimaryPart**: the "main" part, used by
scripts (for example teleport and bounce scripts look for it).

> **Honest bit about Models.** In BloxIt a Model has no position of its
> own — the renderer ignores Model transforms. Parts inside keep their
> own world positions. Dragging a Model in the 3D view does **not** move
> its parts, and a Model is not glue: unanchored parts still fall
> separately. To move a model while building, move its parts, or
> **Duplicate** the Model (the copies get nudged +2 on X). Scripts can
> move a whole model properly — that is doc 05 territory.

## The 4 basic shapes

Change a part's shape anytime with **Shape** in Properties.

| Shape | Looks like | Great for | Watch out |
|---|---|---|---|
| **Block** | A box | Floors, walls, roofs, furniture — most building | — |
| **Ball** | A sphere | Lamps, bubbles, heads, decorations | Physics is boxy: a Ball collides using its Size box, so it won't roll like a real ball |
| **Cylinder** | A tube lying on its side | Wheels, poles, chimneys, buttons | Its axis (the tube direction) runs left–right along **X** by default. Size X = tube length, Size Y/Z = how wide the round faces are |
| **Wedge** | A ramp / prism | Roofs, ramps, slides, stairs | The tall side is at the **back (-Z)**; it slopes down toward the front (+Z). Turn it 180° to flip the slope |

Cylinder tricks worth memorising:

- **Wheel?** Leave it alone! Axis left–right is exactly an axle.
- **Standing pole?** Set Orientation **Z = 90** (roll). The tube stands up.
- **Pole pointing forwards?** Set Orientation **X = 90** (yaw).

Wedge trick: two wedges back-to-back (one turned 180°) make a pitched
roof, just like the template House.

One more honest note: BloxIt physics uses simple boxes (yaw-only AABBs),
so slopes are approximations. Test ramps in Play — small wedges work as
steppable inclines; huge smooth slides are mostly for looks.

## Lesson 1 — Insert and place a part

1. In Studio, click **Insert → Block** in the ribbon.
2. A block appears near your camera target and is auto-selected.
   Properties (right) shows its settings.
3. Right-drag to orbit the camera. Wheel to zoom. Press `F` any time to
   focus the selected part.
4. Rename it: in Properties, set **Name** to `MyBlock`. (Or double-click
   its name in the Explorer.)
5. Press `Ctrl+S`. Loading this place later will bring `MyBlock` back.

Inserted parts start **Anchored** and sized 4 × 2 × 4 (Ball and Cylinder
start at 4 × 4 × 4; Wedge at 4 × 2 × 4; Spawn at 6 × 1 × 6).

## Lesson 2 — Move it

1. Press `2` (Move tool), or click **Move** in the Tool row.
2. **Left-click-drag** the part. It slides along the ground plane.
3. Hold **Shift** and drag up/down: the part moves up/down instead.
4. For exact placement, type **Position** numbers in Properties:
   `X` left–right, `Y` up–down, `Z` front–back. Position is the part's
   **centre**, so a block of height 2 sitting on the ground (top at Y=0)
   has centre Y = 1.

## Lesson 3 — Resize it

1. Press `3` (Resize tool).
2. Drag the part left/right: **width (X)** grows/shrinks.
3. Hold **Shift** while dragging: **depth (Z)** changes.
4. Hold **Ctrl** while dragging: **height (Y)** changes.
5. Or type exact numbers in Properties **Size** (X/Y/Z boxes).

Size cheat-sheet: **X = width** (left–right), **Y = height** (up–down),
**Z = depth** (front–back). A door-sized hole needs to be about 2 wide
and 3 tall — remember your character is 5 studs tall overall.

## Lesson 4 — Rotate it

1. Press `4` (Rotate tool).
2. Drag sideways: the part spins around upright, like a compass needle.
   Hold **Shift** to snap in 15° steps.
3. For tip and tilt, use **Orientation** numbers in Properties (degrees):

   | Box | Nickname | Plain English |
   |---|---|---|
   | X | Yaw | Turn left/right around upright |
   | Y | Pitch | Tip forwards/backwards |
   | Z | Roll | Tip sideways |

4. Try it: insert a Wedge, then set Orientation X to `180`. The slope
   flips. Set it back to `0`.

There is no `Q`/`E` rotate for parts — `Q`/`E` move the Studio camera
down/up. Dragging only ever spins yaw; numbers do the rest.

## Lesson 5 — Colour and material

1. Select a part. In Properties, click the **Color** swatch and pick a
   colour, or type a `#rrggbb` hex code.
2. Set **Material** from the dropdown:

   | Material | Looks like | Good for |
   |---|---|---|
   | Plastic | Plain, smooth-ish colour | Toys, platforms, most things |
   | SmoothPlastic | Very plain, slight shine | Clean modern blocks |
   | Wood | Planks | Floors, doors, signs, crates |
   | Grass | Green, ground-like | Baseplates, lawns |
   | Brick | Brick pattern | Houses, chimneys, towers |
   | Metal | Grey, shiny-ish | Robots, machines, roofs |
   | Glass | See-through tint | Windows (often + Transparency) |
   | Neon | Bright, glowing colour | Lamps, lava, borders, headlights |
   | ForceField | Shimmery force-field look | Shields, bubbles, sci-fi props |
   | Sand | Pale, grainy | Beaches, deserts |
   | Rock | Dark, rough stone | Mountains, caves |

Template worlds use Neon for lava, lamps and borders, Wood for floors,
and Brick for house walls — steal those ideas freely.

## Lesson 6 — Anchored vs falling

- **Anchored ✓** = glued to the world. Studio building stays put.
- **Anchored ✗** = gravity applies… but only during Play. In Studio it
  just sits there, so you can arrange falling experiments safely.

Try it: Insert → Ball, untick **Anchored** in Properties, press
**▶ Play**. Gravity grabs it. Come back (**■ Studio**) and re-anchor it.

Ball-playground safety: unanchored parts that fall in Play keep their new
positions afterwards — they don't snap back. Re-anchor parts before you
arrange them into furniture, or your chair will slide to the floor next
Play test. The ribbon **Anchor** button toggles the selected part fast,
and Output tells you "Anchored …" / "Unanchored …".

## Lesson 7 — CanCollide on/off

**CanCollide** decides whether players (and things) bump into a part.

- ✓ Solid: floors you walk on, walls, the Dog House roof.
- ✗ Walk-through: painted roads, lamp glow balls, window glass,
  decoration stripes. Template worlds use this for roads and dashes.

If players keep tripping over your decorations, untick CanCollide.
If they fall through your floor, tick it (and check the floor is thick
enough and actually under them!).

## Lesson 8 — Group parts into a Model

1. Click **Insert → Model**. Rename it in Properties, e.g. `DogHouse`.
2. In the Explorer, **drag** each part of your model onto the Model row.
   (Drag onto `Workspace` to take a part back out.)
3. Select the Model. In Properties, set **PrimaryPart** to the main part
   (house floor, car body…). Scripts use this as the model's anchor point.
4. To copy the whole model: select it, press **Ctrl+D**. The copy keeps
   all names and is nudged +2 on X for each part, so both copies show.

Remember the honest bit from the top: the Model itself has no position.
Move parts individually, or Duplicate. Scripts (doc 05) can move a
model as one piece using its PrimaryPart.

## Lesson 9 — Transparency (ghost glass)

**Transparency** runs 0 (solid) → 1 (invisible).

1. Select a part, drag the Transparency slider to `0.5`. Half-ghost!
2. Windows recipe (from the template House): Material **Glass** +
   Transparency **0.6** + CanCollide **off**. See-through, walk-through.
3. Warning: Transparency `1` is fully invisible — the part is still
   there (and still solid if CanCollide is on). If something vanished,
   check this slider first.

## Project A — Dog House 🐶

A small house: about 6 wide, 5 deep, walls 3 high, with a door gap and a
wedge roof. All parts Anchored, CanCollide on except decorations.

| Part (name it!) | Shape | Size X/Y/Z | Position idea | Colour / Material |
|---|---|---|---|---|
| Floor | Block | 6 / 0.5 / 5 | centre Y 0.25 | brown, Wood |
| WallBack | Block | 6 / 3 / 0.5 | back edge, Y 1.75 | red, Brick |
| WallLeft, WallRight | Block | 0.5 / 3 / 5 | left/right edges | red, Brick |
| WallFrontLeft, WallFrontRight | Block | 2 / 3 / 0.5 | front edge, leaving a 2-wide door gap in the middle | red, Brick |
| WallFrontTop (lintel) | Block | 2 / 1 / 0.5 | above the door gap, Y 3 | red, Brick |
| RoofLeft | Wedge | 6.6 / 2 / 3 | Y 3.75, back half, Orientation X 180 | dark red, Brick |
| RoofRight | Wedge | 6.6 / 2 / 3 | Y 3.75, front half, Orientation X 0 | dark red, Brick |
| Ramp | Wedge | 2 / 0.5 / 2 | in front of door, low edge facing out | Wood |
| DogBall | Ball | 1 / 1 / 1 | inside, Y 1 | Neon yellow, CanCollide off (a glowing toy!) |

Steps:

1. Insert a Model named `DogHouse`. Build each part above, dragging it
   onto the model in the Explorer as you go (Lesson 8).
2. Use Move/Resize tools for rough placement, then type Size/Position
   numbers for the fiddly bits. Position is the centre — walls sitting
   on the floor (top at Y≈0.5) have centre Y = 0.5 + height/2.
3. Set the Model's **PrimaryPart** to `Floor`.
4. Press **▶ Play** and walk in through the door. Walk *on* the roof?
   (CanCollide on — you can!)
5. `Ctrl+S`, then `Ctrl+D` the whole model to make a second dog house.

**Challenge:** add a fenced yard — thin Block posts with CanCollide off
"rails", plus a Neon sign block over the door that says (in colour, not
letters) "dog lives here".

## Project B — Car 🚗

A pretend car. Honest note: BloxIt has no driving physics or welds, so
this car is a model to look at, sit in, and later animate with scripts
(doc 04/05). Keep every part **Anchored** or it falls apart in Play —
Models are labels, not glue.

Car faces **-Z** (front at negative Z). Body: 4 wide (X), 9 long (Z).

| Part | Shape | Size X/Y/Z | Position idea | Colour / Material |
|---|---|---|---|---|
| Body | Block | 4 / 1.2 / 9 | Y 1.6 | red, Plastic |
| HoodSlope | Wedge | 4 / 1 / 2 | front top, Orientation X `180` so it slopes **down toward the front** (-Z) | red, Plastic |
| Cabin | Block | 3.6 / 1.6 / 4 | middle-rear top, Y 3 | blue, Plastic |
| WindowFront, WindowBack | Block (thin) | 3.4 / 1.2 / 0.2 | cabin front/back faces | Glass, Transparency 0.5, CanCollide off |
| WindowLeft, WindowRight | Block (thin) | 0.2 / 1.2 / 3.6 | cabin sides | Glass, Transparency 0.5, CanCollide off |
| WheelFL, WheelFR, WheelRL, WheelRR | Cylinder | 0.7 / 2 / 2 | X ±2, Y 1, Z ∓3 | black, Rock |
| Hubcaps ×4 | Cylinder | 0.8 / 1 / 1 | same centres, poking out slightly | Neon yellow |
| HeadlightLeft/Right | Block | 0.8 / 0.5 / 0.2 | front face | Neon yellow |
| Bumper | Block | 4.2 / 0.6 / 0.5 | very front, low | Metal |
| Spoiler | Block | 4 / 0.3 / 1 | rear top on two small posts | Plastic |

Wheels explained: a fresh Cylinder's axis already runs left–right (X),
which is exactly a car axle. So **no rotation needed** — Size X 0.7 is
the tyre's thickness, and equal Y/Z (2 / 2) makes it round. Flat round
faces point out to the sides. (Physics is boxy, so pretend-drive only.)

Steps:

1. Insert Model `Car`, set PrimaryPart to `Body` at the end.
2. Build Body, then Cabin on top. Thin Glass blocks for windows.
3. Insert four Cylinders for wheels at the corners, slightly *outside*
   the body edges (X ±2 with body half-width 2) so they show.
4. Neon headlights, Metal bumper, spoiler. Anchor everything.
5. Duplicate (`Ctrl+D`) for a matching car in another colour.

**Challenge:** build a petrol station arch over it — two posts and a
Neon sign block — and a road marking set (dark Plastic plates with
CanCollide off, Neon dash blocks).

## Project C — Rainbow Tower 🌈

Easy, satisfying, impossible to get wrong.

1. Insert Model `RainbowTower`.
2. **Base:** Block 10 / 1 / 10 at Y 0.5, grey Plastic. Name it `Base`.
3. **Stack:** six Blocks, each 1.2 studs tall, shrinking:
   sizes 8, 7, 6, 5, 4, 3 (square in X/Z). Centre Y increases by 1.2
   each layer: 1.6, 2.8, 4.0, 5.2, 6.4, 7.6. Colours in rainbow order:
   red, orange, yellow, green, blue, purple. Material Plastic or Neon
   for the last layer.
4. **Top ball:** Ball 2 / 2 / 2 on top (centre Y ≈ 9.2), Neon gold.
   CanCollide off makes it a pure decoration beacon.
5. **Wedge stairs:** four Wedges (Orientation X 0, slope rising to -Z)
   spiralling or zigzagging up the side — or simply a staircase of
   5 small Blocks. Each step ~1.2 higher than the last.
6. Insert a Spawn pad next to the tower and Play: can you climb it?

**Challenge:** Duplicate the tower, recolour every layer (right-click
nothing — just select parts and change Color), and line two towers up
with a Block bridge between their tops.

## Project D — Slides & Ramps 🛝

A mini playground corner.

| Part | Shape | Size X/Y/Z | Position idea |
|---|---|---|---|
| Platform | Block | 6 / 0.5 / 6 | top at Y 4 → centre Y 3.75, on 4 legs |
| Legs ×4 | Block | 0.6 / 3.5 / 0.6 | platform corners |
| Slide | Wedge | 4 / 4 / 10 | high edge at platform, sloping down away from it (centre Y 2) |
| Steps ×5 | Block | 3 / 0.8 / 1 | stair up the back of the platform |
| FenceLeft/Right | Block | 4 / 2 / 0.3 | leaving a door gap in front |
| RailTop | Block | 2 / 0.3 / 0.3 | above door gap, CanCollide off |

Steps:

1. Model named `Playground`. Legs first, platform on top (Y 3.75 + 0.25).
2. Slide: a Wedge is tall at its back (-Z) and slopes down to the front.
   Place it so its tall back edge touches the platform's edge and the
   low front edge reaches the ground: centre Y ≈ half its height.
   If the slope faces the wrong way, set Orientation X `180`.
3. Steps up the back: five flat Blocks, each a bit higher.
4. A fence with a doorway gap (two wall segments + a top lintel,
   exactly like the Dog House front).
5. Play-test: climb the steps, "slide" down (boxy physics — you'll
   step-hop, and that is fine), walk through the gap.

**Challenge:** add a Cylinder "monkey bar" (axis left–right, high up,
held by two posts) and a Ball "boulder" with CanCollide off inside a
Sand pit (Sand material flat Block).

## Tips that save tears

- **Studs on top:** set **TopSurface = Studs** on Block parts for the
  classic bumpy look. It shows on Block shapes (not on Neon/Glass/
  ForceField materials). Template baseplates use it.
- **Performance rule of thumb:** hundreds of parts are fine; thousands
  will start to chug on a school laptop. Quality presets and culling
  help a lot — see doc 07 before blaming your tower.
- **Name things properly.** Scripts often search by name. `Door` works;
  `Part12` does not.
- **Duplicate + offset:** `Ctrl+D` copies and nudges +2 on X. Built one
  fence post? Duplicate it five times instead of rebuilding.
- **Build on a grid in your head.** Positions are just numbers:
  X left–right, Y up, Z front–back (negative Z is "away from spawn
  facing direction" / forwards). Same Y for a row of parts = they line up.
- **Anchor everything in a model** unless you truly want it to fall.
  In Play, unanchored means gravity, and gravity is undefeated.

## Common mistakes

| Mistake | Why / fix |
|---|---|
| Part fell through the floor in Play | It was unanchored and landed on… nothing? Anchor it, and check something solid (CanCollide ✓) is under it |
| Part floats in the air in Play | Anchored, but placed too high. Lower its Y centre |
| Can't walk through a "decoration" | CanCollide is still on. Untick it |
| Walk through a wall I wanted solid | CanCollide is off. Tick it |
| Part is invisible | Transparency is 1 (or very high). Slide it back to 0–0.6 |
| Wedge slope faces the wrong way | Set Orientation X to 180 (yaw flip), or rebuild with the tall side where you want it |
| My Model won't move when I drag it | Models have no own position in BloxIt. Move the parts, or Duplicate the model. Scripts can move models — doc 05 |
| Car fell into pieces in Play | Parts were unanchored. Anchor every part of a model you want to keep together |
| Wheel looks like a pancake | Cylinder Y/Z sizes differ. Make Y and Z equal for a round wheel; X is thickness |

## Where next?

- **Easy wins:** the Create-a-Game wizard (doc 09) builds whole worlds
  like obbies and houses for you — then take them apart to learn.
- **Make models move:** [04 · Kid Scripting Blocks](04-KID-SCRIPTING-BLOCKS.md)
  turns clicks into scripts (spinners, doors, bounce pads).
- **Every property explained:** [06 · Properties Reference](06-PROPERTIES-REFERENCE.md).
- **Stuck on a word?** [08 · Glossary](08-GLOSSARY.md).
