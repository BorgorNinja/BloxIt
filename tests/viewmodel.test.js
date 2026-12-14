'use strict';
/* First-person viewmodel tests (headless transform math + pickable state). */
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var assert = require('assert');

var root = path.join(__dirname, '..');
var sandbox = { console: console };
vm.createContext(sandbox);
['core.js', 'sim.js', 'gl.js', 'rig.js', 'cloth.js', 'expression.js', 'model.js', 'viewmodel.js', 'platformer.js']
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
  assert.ok(t.gun && Math.abs(t.gun.position[2] - t.right.position[2]) <= 0.13 &&
            Math.abs(t.gun.position[0] - t.right.position[0]) < 0.06, 'right hand wraps the grip (no clipping)');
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

/* (5) muzzle flash + camera shake + reload FSM */
(function () {
  var env = VM.flashEnvelope(0, 0.09);
  assert.ok(env.alpha < 0.01, 'flash starts dark');
  var peak = VM.flashEnvelope(0.008, 0.09);
  assert.ok(peak.alpha > 0.8, 'flash peaks after attack');
  var end = VM.flashEnvelope(0.09, 0.09);
  assert.strictEqual(end.alpha, 0, 'flash ends exactly at duration');
  assert.ok(VM.flashEnvelope(0.045, 0.09).scale > 1, 'flash expands mid-envelope');

  var sh1 = VM.createShake({ seed: 42 });
  var sh2 = VM.createShake({ seed: 42 });
  sh1.impulse(1); sh2.impulse(1);
  for (var i = 0; i < 30; i++) {
    sh1.update(1 / 60); sh2.update(1 / 60);
    var a = sh1.sample(), b = sh2.sample();
    assert.strictEqual(a.pos.join(','), b.pos.join(','), 'shake deterministic');
    assert.ok(a.pos.every(isFinite) && a.rot.every(isFinite), 'shake finite');
  }
  assert.ok(Math.max.apply(null, sh1.sample().pos.map(Math.abs)) < 0.01, 'shake decays');
  var off = VM.createShake({ intensity: 0 });
  off.impulse(1); off.update(1 / 60);
  assert.strictEqual(off.sample().pos.join(','), '0,0,0', 'reduced-motion disables shake');

  var w = VM.createWeapon();
  assert.strictEqual(w.state().ammo, 15, '15 rounds');
  assert.strictEqual(w.fire().recoil, 1, 'fires');
  assert.ok(w.reload(), 'R starts reload');
  assert.strictEqual(w.fire(), null, 'cannot fire while reloading');
  var phases = [w.state().phase];
  for (i = 0; i < 180; i++) {
    w.update(1 / 60);
    var ph = w.state().phase;
    if (phases[phases.length - 1] !== ph) phases.push(ph);
  }
  assert.strictEqual(phases.join('>'), 'magOut>magIn>rack>idle', 'reload phase order');
  assert.strictEqual(w.state().ammo, 15, 'magazine refilled');
  var w2 = VM.createWeapon();
  for (i = 0; i < 15; i++) w2.fire();
  assert.strictEqual(w2.fire(), null, 'empty');
  w2.update(1 / 60);
  assert.strictEqual(w2.state().phase, 'magOut', 'auto-reload on empty');
  console.log('ok 5 flash envelope + deterministic shake + reload FSM');
})();

/* (6) equip toggle + listeners */
(function () {
  P.equipGun(false);
  assert.strictEqual(P.toggleGun(), true, 'G toggles on');
  assert.strictEqual(P.toggleGun(), false, 'G toggles off');
  var changes = [];
  var off = P.onGunChange(function (on) { changes.push(on); });
  P.equipGun(true); P.toggleGun();
  assert.strictEqual(changes.join(','), 'true,false', 'listeners notified');
  off(); P.toggleGun();
  assert.strictEqual(changes.length, 2, 'unsubscribe works');
  assert.ok(P.mainSource(P.DEFAULT_LEVEL).indexOf('Weapon_Pistol') < 0,
    'embedded script no longer writes floating weapon parts');
})();
/* (7) imported weapon asset does not become the player avatar */
(function () {
  var fakeAsset = { format: 'bloxit-model-1', kind: 'weapon', name: 'Pistol',
    arrays: { pos: { type: 'f32', data: '' }, norm: { type: 'f32', data: '' },
              uv: { type: 'f32', data: '' }, idx: { type: 'u16', data: '' } },
    groups: [], parts: [], textures: [] };
  sandbox.BF.Models.Pistol = fakeAsset;
  var names = sandbox.BF.Models.assetNames();
  assert.strictEqual(names.indexOf('Pistol'), -1, 'weapon assets excluded from avatar list');
  delete sandbox.BF.Models.Pistol;
  console.log('ok 7 weapon asset excluded from avatar list');
})();
/* (8) slide recoil + ADS */
(function () {
  var st = VM.create({ visible: true, equipped: true });
  var rec = st.fire();
  assert.ok(rec && st.state().slidePhase === 'back', 'fire starts slide-back phase');
  st.update(0.015, {});
  assert.ok(st.state().slideBack > 0.8, 'slide cocks back fast: ' + st.state().slideBack);
  for (var i = 0; i < 5; i++) st.update(1 / 60, {});
  var sb = st.state().slideBack;
  assert.ok(sb >= -0.07 && sb < 1, 'slide returns over time (overshoot allowed): ' + sb);
  for (i = 0; i < 10; i++) st.update(1 / 60, {});
  assert.strictEqual(st.state().slideBack, 0, 'slide fully returns');
  assert.strictEqual(VM.adsFov(0), 70);
  assert.strictEqual(VM.adsFov(1), 52);
  assert.ok(Math.abs(VM.adsDist(14, 1) - 9.8) < 1e-9, 'ADS zoom distance');
  assert.ok(VM.adsShake(1) < 1, 'ADS reduces shake');
  var st2 = VM.create({ visible: true, equipped: true });
  st2.setAiming(true);
  for (i = 0; i < 30; i++) st2.update(1 / 60, { yawVel: 1 });
  var cam = { x: 0, y: 2, z: 0, yaw: 0, pitch: 0 };
  var hip = VM.transforms(VM.create({ equipped: true }), cam, {});
  var ads = VM.transforms(st2, cam, {});
  assert.ok(Math.abs(ads.gun.position[0]) < Math.abs(hip.gun.position[0]), 'ADS centers gun');
  assert.ok(ads.gun.position[1] > hip.gun.position[1], 'ADS raises gun');
  console.log('ok 8 slide cock + ADS transforms/helpers');
})();
console.log('ALL VIEWMODEL TESTS PASSED');
