# Local model slot (NOT committed)

This directory is **gitignored**. It is where you put a character model you
obtained yourself for local playtesting. BloxIt ships **no third-party
character art** — no mesh, texture, name or likeness — and CI/downloads
never fetch or bundle one.

## Get the Mambo chibi model (Uma Musume, Matikanetannhauser)

The chibi MMD model the platformer's "model slot" targets is the
`[MMD] Mambo Chibi Model DL` fan port by **photon56** on DeviantArt
(https://www.deviantart.com/photon56/art/%5BMMD%5D-Mambo-Chibi-Model-DL-1244691283),
distributed from the MEGA link in that post. The PMX header says
`Port by me` / `Model by cygames`; the porter's rules are "NO NSFW and
Violence, Credit me if you want". **© Cygames — a fan port of commercial
IP; local, personal, non-commercial playtesting only. NOT redistributable.**
Do not commit the PMX, the PNG textures, or the generated JS asset; do not
put them in releases, CI artifacts, or an installer.

Another source is *Mambo 3d model* by MichelezRose (CC BY-NC 3.0,
"Model Matikanetannhauser chibi", non-commercial, attribution).

## Use it (local only)

1. Download `Mambo.zip` yourself and extract it, e.g.
   `/tmp/opencode/mambo-extract/Mambo/Mambo.pmx` + `textures/*.png`.
2. Run the dependency-free importer (Node 18+; no npm packages):

   ```bash
   npm run import:model -- --pmx /tmp/opencode/mambo-extract/Mambo/Mambo.pmx \
       --out assets/models/mambo.js --name Mambo
   ```

3. Open `index.html` (or the Player/Studio app). `js/model.js` injects
   `assets/models/mambo.js` at boot if present, and `js/main.js` uses it as
   the local player's skinned avatar: idle/walk/jump/dance clips from
   `BF.Rig`, CPU linear-blend skinning with the model's 9 textures, and
   verlet clothing sway for the skirt/hair/tail bones.
4. Press Play (Solo or Bots), or open the **Chibi Platformer** card in the
   Player selector / Toolbox. Dance triggers on win or after 3 s idle.

The generated asset is ~2.6 MB (`bloxit-model-1`: base64 typed arrays +
data-URI PNGs), loaded as a classic script — no `fetch`, no CORS, works
from `file://` and Electron. See `docs/12-PMX-MODELS.md` for the format and
the honest limitations (toon ramps, MMD physics and IK are not ported).

## 9mm pistol (local, CC BY 4.0)

Download **"Pistol" by vinish.dev** from
https://vinish.dev/free-3d-models/weapons (direct GLB:
https://models.vinish.dev/weapons/pistol.glb), license **CC BY 4.0** —
credit: `"Pistol" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0`.
Then:

```bash
npm run import:glb -- --glb /path/to/pistol.glb --out assets/models/pistol.js \
    --name Pistol --length 0.34 --forward +z \
    --credit '"Pistol" by vinish.dev, CC BY 4.0'
```

The generated asset is gitignored and loaded automatically by `js/main.js`.
CC0 alternatives: loafbrr_1 (OpenGameArt "pistol-5") or Quaternius' CC0
pistol GLB. Do not commit/repackage the model or generated JS.

## Rig-only option (no mesh)

`🎀 Load rig JSON…` in the Player selector loads a `bloxit-rig-1` JSON rig
description (see `assets/rigs/chibi-placeholder.rig.json` and
`docs/11-PLATFORMER-AND-RIGS.md`). This retargets bone names/animation/cloth
settings onto the procedural chibi rig and needs no model file at all.
