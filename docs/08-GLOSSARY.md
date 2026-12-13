# 08 · Glossary 📖

Tricky BloxIt words, explained for humans. One or two sentences each,
with a little analogy where it helps.

**Anchored** — Glued to the world. An anchored part never falls, no
matter what. Like a poster taped to the wall.

**Avatar / Rig** — The blocky character model you control in Play (head,
torso, arms, legs). "Rig" is just builder-speak for that puppet.

**BlockScript** — A script made by stacking click-together blocks in
Block Coding instead of typing code. The blocks secretly compile into a
normal script. See doc 04.

**CanCollide** — Whether players and objects can walk through a part or
bump into it. On = solid wall. Off = ghostly decoration.

**CFrame** — A part's full "address": where it is (Position) *and* how
it is turned (rotation). Like saying "the chair at the corner table,
facing the window" instead of just "somewhere in the room."

**Client / Server** — The client is what a player sees and controls; the
server is the boss that decides what really happens. In BloxIt both run
in your one browser page — the "server" is simulated, and bots are fake
clients. Like a referee (server) and players (clients) in one room.

**Creator Wizard** — The kid-friendly Create-a-Game flow: pick a world
(obby, house, showcase, baseplate), name it, choose a sky and shirt
colour, add fun gadgets, then Build & Play. See doc 09.

**DataModel / game** — The whole BloxIt world as one giant object tree:
Workspace, Lighting, Players and friends all live inside it. Scripts
call it `game`. Think of it as the game's family tree.

**Explorer** — Studio's left panel: a tree list of every object in your
game. Click to select, double-click a name to rename, drag to move
objects inside other objects.

**Humanoid** — The "health brain" inside a character: Health,
MaxHealth, WalkSpeed, JumpPower. If a character's Humanoid Health hits
zero, they get bricked and respawn.

**Instance** — *Any* thing in BloxIt: a Part, a Script, a Model, a
Folder, a Humanoid… everything is an Instance with a name and a type.

**LOD** — Level of Detail. Far-away balls and cylinders quietly swap to
chunkier, cheaper shapes so your laptop survives. You never have to
manage it yourself — Quality presets (doc 07) control how far it kicks in.

**Model** — A named group of Parts (a house, a car). It tidies the
Explorer and is what scripts grab as one thing. Note: a Model has no
position of its own in BloxIt — its parts do the standing in the world.

**Output** — Studio's message window (bottom tab). Script `print`s,
warnings and errors land here. First place to look when something breaks.

**Part** — A physical chunk of the world: Block, Ball, Cylinder or
Wedge. Parts have Size, Position, Colour, Material, Anchored and
CanCollide.

**Physics** — The rules for falling, jumping and bumping. BloxIt's
physics is deliberately boxy (simple boxes), which keeps it fast on
school laptops — balls don't truly roll, slopes are approximations.

**Place (.bfplace)** — Your saved game file: a `.bfplace.json` you
download from Studio. Send it to a friend and they Load it to play
your world. See doc 09.

**Play Solo** — Start button that drops you into the world alone, no
bots. Best for testing your own builds in peace.

**Properties** — The right-hand Studio panel listing everything you can
change about the selected object: Size, Color, Anchored, Health… Doc 06
is the full tour.

**Render distance** — How far away parts still get drawn. Performance
preset: 140 studs, Balanced: 260, Ultra: 420. Beyond it, fog and culling
hide pop-in. See doc 07.

**Script / LocalScript** — A Script runs the world's logic (doors,
kill bricks, spinning things) from the server side. A LocalScript runs
player-side things like GUI buttons, from StarterPlayer. Both are
written in JavaScript with a Roblox-flavoured API — doc 05.

**ServerScriptService** — The special folder where server Scripts live.
Scripts placed here run when Play starts. Scripts inside a part run
for that part instead.

**Share code** — A long text code (starting `BF1.`) that packs up your
whole place. Studio's Share Code button copies it to your clipboard;
the Import Code button pastes one back in and loads the place.
See doc 09 for how sharing files vs codes works today.

**Size / Position / Orientation** — A part's 3 number-triples (each
an X/Y/Z set). Size = width/height/depth. Position = where its centre
is. Orientation = how it is turned, in degrees: X yaw (turn), Y pitch
(tip), Z roll (tilt sideways).

**SpawnLocation** — The pad players appear on when they join or respawn.
Every world needs at least one, or players have nowhere sensible to
stand.

**StarterGui** — The folder where ScreenGuis you design in Studio live
before Play copies them onto players' screens (buttons, labels, HUD).

**Studs** — The little bumps on top of classic blocks. Set a Block's
**TopSurface** to `Studs` for the look; template baseplates wear them.

**Touched** — The signal a part fires when a character or object bumps
into it. Kill bricks, bounce pads and teleport pads are all built on
Touched. See doc 05.

**Transparency** — How see-through a part is, from 0 (solid) to 1
(completely invisible — still there, just unseen!). Window glass is
usually around 0.5–0.6 with the Glass material.

**Vector3** — 3 numbers bundled together (X, Y, Z). Positions,
sizes and orientations are all Vector3s. Like a 3D coordinate label.

**WebGL** — The browser's built-in 3D graphics system; BloxIt talks to
it directly with its own renderer (`js/gl.js` core + `js/render.js`),
no libraries. If WebGL is unavailable you'll see a black screen or a
load error — see doc 01 troubleshooting.

**Workspace** — The folder that holds everything you can see and stand
on: parts, models, spawns. If it is not in Workspace (or a Model inside
it), players cannot see it.

Still stuck? → [README](README.md) points you to the right doc.
