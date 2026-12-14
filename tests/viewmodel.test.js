'use strict';
/* First-person viewmodel tests (headless transform math + pickable state). */
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var assert = require('assert');

var root = path.join(__dirname, '..');
var sandbox = { console: console };
vm.createContext(sandbox);
['core.js', 'sim.js', 'rig.js', 'cloth.js', 'expression.js', 'viewmodel.js', 'platformer.js']
  .forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), sandbox, { filename: f }); });
var BF = sandbox.BF, VM = BF.ViewModel, P = BF.Platformer;
assert.ok(VM && VM.create, 'BF.ViewModel loaded');
console.log('loaded viewmodel.js headless');

/* (1) camera basis */
(function () {
  var b0 = VM.cameraBasis(0, 0);
  assert.ok(Math.abs(b0.forward[2] + 1) < 1e-9, 'yaw 0 faces -Z');
  assert.ok(Math.abs(b0.right[0] - 1) < 1e-9, 'yaw 0 right is +X');
  var b90 = VM.cameraBasis(Math.PI / 2, 0);
  assert.ok(Math.abs(b90.forward[0] + 1) < 1e-9, 'yaw 90 faces -X');
  console.log('ok 1 camera basis');
})();

/* (2) viewmodel state: bob/sway/recoil, equip */
(function () {
  var st = VM.create({ visible: true });
  assert.strictEqual(st.state().visible, true);
  assert.strictEqual(st.state().equipped, false);
  for (var i = 0; i < 60; i++) st.update(1 / 60, { speed: 16, jumping: false });
  var s = st.state();
  assert.ok(Math.abs(s.bob) <= 0.03, 'bob bounded: ' + s.bob);
  assert.ok(s.time > 0.9, 'clock advances');
  st.fire();
  assert.ok(st.state().recoil === 1 && st.state().firing, 'fire sets recoil');
  for (i = 0; i < 60; i++) st.update(1 / 60, {});
  assert.ok(st.state().recoil < 0.01, 'recoil decays');
  assert.strictEqual(st.setEquipped(true), true);
  assert.strictEqual(st.state().equipped, true);
  console.log('ok 2 viewmodel bob/recoil/equip');
})();

/* (3) transforms keep hands/gun in front of camera, gun offset from hand */
(function () {
  var st = VM.create({ visible: true, equipped: true });
  var t = VM.transforms(st, { x: 0, y: 2, z: 0, yaw: 0, pitch: 0 });
  assert.ok(t.left.position[2] < -0.3 && t.right.position[2] < -0.3, 'hands in front (-Z)');
  assert.ok(t.left.position[0] < 0 && t.right.position[0] > 0, 'left/right hands');
  assert.ok(t.gun && Math.abs(t.gun.position[2] - t.right.position[2]) < 0.06 &&
            Math.abs(t.gun.position[0] - t.right.position[0]) < 0.06, 'right hand grips the gun (no clipping)');
  assert.ok(Math.abs(VM.GUN_OFFSET.forward - 0.13) < 1e-9, 'gun offset tuned');
  var t2 = VM.transforms(st, { x: 0, y: 2, z: 0, yaw: Math.PI, pitch: 0.2 });
  assert.ok(t2.gun.position[2] > 0, 'gun follows camera yaw');
  console.log('ok 3 viewmodel camera-relative transforms');
})();

/* (4) pickable pistol state + level data */
(function () {
  var lvl = P.DEFAULT_LEVEL;
  var pistols = lvl.collectibles.filter(function (c) { return c.kind === 'pistol'; });
  assert.strictEqual(pistols.length, 1, 'one pistol pickup in default level');
  assert.strictEqual(pistols[0].value, 0, 'pistol is not a coin');
  assert.strictEqual(P.hasGun(), false, 'not equipped initially');
  var st = P.createState(lvl);
  var box = { min: { x: pistols[0].x - 1, y: pistols[0].y - 2.5, z: pistols[0].z - 0.5 },
              max: { x: pistols[0].x + 1, y: pistols[0].y + 2.5, z: pistols[0].z + 0.5 },
              center: { x: pistols[0].x, y: pistols[0].y, z: pistols[0].z },
              size: { x: 2, y: 5, z: 1 } };
  var ev = P.checkCollectibles(st, lvl, box);
  assert.ok(ev.some(function (e) { return e.type === 'equip' && e.kind === 'pistol'; }), 'pistol emits equip, not collect');
  assert.strictEqual(st.coins, 0, 'pistol does not add coins');
  P.equipGun(true);
  assert.strictEqual(P.hasGun(), true);
  P.equipGun(false);
  assert.strictEqual(P.hasGun(), false);
  console.log('ok 4 pistol pickup state');
})();

console.log('ALL VIEWMODEL TESTS PASSED');
