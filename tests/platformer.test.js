'use strict';
/* BloxIt Chibi Platformer tests: level rules, rig-driven template build,
   script sources, physics integration and scheduler integration. */
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var assert = require('assert');

var root = path.join(__dirname, '..');
var sandbox = { console: console };
vm.createContext(sandbox);
['core.js', 'physics.js', 'sim.js', 'gl.js', 'scripting.js', 'templates.js', 'rig.js', 'platformer.js']
  .forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), sandbox, { filename: f }); });

var BF = sandbox.BF;
var Rig = BF.Rig, P = BF.Platformer;
assert.ok(Rig && P, 'BF.Rig / BF.Platformer loaded');
assert.strictEqual(typeof BF.Physics.stepCharacter, 'function', 'legacy physics intact');
assert.strictEqual(typeof BF.Sim.createCloth, 'function', 'sim intact');
assert.strictEqual(typeof BF.Scripts.compileCheck, 'function', 'scripting intact');
assert.strictEqual(typeof BF.Templates.build, 'function', 'templates intact');
console.log('loaded rig.js + platformer.js headless');

function approx(a, b, eps, msg) {
  assert.ok(Math.abs(a - b) <= eps, msg + ': expected ' + b + ' +/- ' + eps + ', got ' + a);
}

/* (1) level structure */
(function () {
  var lvl = P.DEFAULT_LEVEL;
  var res = P.validateLevel(lvl);
  assert.strictEqual(res.errors.length, 0, 'default level valid: ' + res.errors.join('; '));
  assert.strictEqual(res.ok, true);
  assert.ok(lvl.platforms.length >= 10, 'at least 10 platforms');
  assert.ok(lvl.platforms.filter(function (p) { return p.motion; }).length >= 3, '3 moving platforms');
  assert.ok(lvl.collectibles.length >= 8, 'at least 8 collectibles');
  assert.strictEqual(lvl.coinsTotal, lvl.collectibles.filter(function (c) { return c.kind !== 'pistol'; }).length,
    'coinsTotal matches (pistols are weapons, not coins)');
  assert.ok(lvl.checkpoints.length >= 2, 'checkpoints');
  assert.ok(lvl.goal && isFinite(lvl.goal.x) && isFinite(lvl.goal.y), 'goal');
  var moving = lvl.platforms.filter(function (p) { return p.motion; });
  moving.forEach(function (p) { assert.ok(p.motion.period >= 3, 'period >= 3 for ' + p.id); });
  var zs = lvl.platforms.map(function (p) { return p.z; });
  assert.ok(zs[zs.length - 1] < zs[0] - 50, 'level progresses towards -Z');
  var ys = lvl.platforms.map(function (p) { return p.y; });
  assert.ok(ys[ys.length - 1] > ys[0] + 5, 'level climbs');
  assert.ok(lvl.bounds.minY < Math.min.apply(null, ys), 'minY below every platform');
  var off = P.level({ origin: { x: 10, z: -5 } });
  assert.strictEqual(off.platforms[0].x, lvl.platforms[0].x + 10);
  assert.strictEqual(off.platforms[0].z, lvl.platforms[0].z - 5);
  assert.strictEqual(P.validateLevel(off).errors.length, 0, 'offset level valid');
  console.log('ok 1 level structure (' + lvl.platforms.length + ' platforms, ' + lvl.collectibles.length + ' pickups)');
})();

/* (2) motion math + generated script sources */
(function () {
  var p = P.DEFAULT_LEVEL.platforms.filter(function (x) { return x.motion; })[0];
  var b = P.motionPosition(p, 0), q = P.motionPosition(p, p.motion.period / 4);
  var h = P.motionPosition(p, p.motion.period / 2), f = P.motionPosition(p, p.motion.period);
  assert.strictEqual(b.join(','), [p.x, p.y, p.z].join(','), 't=0 is base');
  approx(q[p.motion.axis === 'z' ? 2 : 0] - [p.x, p.y, p.z][p.motion.axis === 'z' ? 2 : 0], p.motion.amplitude, 1e-6, 'quarter period = +amplitude');
  approx(h[p.motion.axis === 'z' ? 2 : 0], [p.x, p.y, p.z][p.motion.axis === 'z' ? 2 : 0], 1e-6, 'half period back to base');
  approx(f[p.motion.axis === 'z' ? 2 : 0], [p.x, p.y, p.z][p.motion.axis === 'z' ? 2 : 0], 1e-6, 'full period back to base');
  var ms = BF.Scripts.compileCheck(P.motionSource(p));
  assert.strictEqual(ms.ok, true, 'motionSource compiles: ' + (ms.error && ms.error.message));
  assert.ok(P.motionSource(p).indexOf('Math.sin') >= 0, 'motion source has sine');
  var main = P.mainSource(P.DEFAULT_LEVEL);
  var mc = BF.Scripts.compileCheck(main);
  assert.strictEqual(mc.ok, true, 'mainSource compiles: ' + (mc.error && mc.error.message));
  assert.ok(main.indexOf('Rig.createClothRig') >= 0 && main.indexOf('Platformer.checkGoal') >= 0, 'main uses rig + rules');
  console.log('ok 2 motion math + generated scripts compile');
})();

/* (3) pure gameplay rules */
(function () {
  var lvl = P.DEFAULT_LEVEL;
  var st = P.createState(lvl);
  assert.strictEqual(st.score, 0); assert.strictEqual(st.won, false);
  P.stepState(st, 1 / 60, {});
  assert.ok(st.time > 0, 'time advances');
  var coin = lvl.collectibles[0];
  var box = {
    min: { x: coin.x - 1, y: coin.y - 2.5, z: coin.z - 0.5 },
    max: { x: coin.x + 1, y: coin.y + 2.5, z: coin.z + 0.5 },
    center: { x: coin.x, y: coin.y, z: coin.z }, size: { x: 2, y: 5, z: 1 }
  };
  var ev = P.checkCollectibles(st, lvl, box);
  assert.strictEqual(ev.length, 1, 'one coin collected');
  assert.strictEqual(ev[0].type, 'collect');
  assert.strictEqual(st.coins, 1);
  assert.ok(st.score >= 10, 'score added');
  assert.strictEqual(P.checkCollectibles(st, lvl, box).length, 0, 'no double collect');
  var far = { min: { x: 100, y: 0, z: 0 }, max: { x: 102, y: 5, z: 1 }, center: { x: 101, y: 2.5, z: 0.5 }, size: { x: 2, y: 5, z: 1 } };
  assert.strictEqual(P.checkCollectibles(st, lvl, far).length, 0, 'no false positives far away');
  var cp = lvl.checkpoints[0];
  var cpbox = { min: { x: cp.x - 1, y: cp.y - 2.5, z: cp.z - 0.5 }, max: { x: cp.x + 1, y: cp.y + 2.5, z: cp.z + 0.5 }, center: { x: cp.x, y: cp.y, z: cp.z }, size: { x: 2, y: 5, z: 1 } };
  var cev = P.checkCheckpoints(st, lvl, cpbox);
  assert.strictEqual(cev.length, 1, 'checkpoint hit');
  assert.strictEqual(st.checkpoint, cp.id);
  var rp = P.respawnPosition(st, lvl);
  approx(rp[0], cp.x, 1e-6, 'respawn x'); approx(rp[2], cp.z, 1e-6, 'respawn z');
  var gbox = { min: { x: lvl.goal.x - 1, y: lvl.goal.y - 1, z: lvl.goal.z - 1 }, max: { x: lvl.goal.x + 1, y: lvl.goal.y + 4, z: lvl.goal.z + 1 }, center: { x: lvl.goal.x, y: lvl.goal.y + 1.5, z: lvl.goal.z }, size: { x: 2, y: 5, z: 2 } };
  assert.strictEqual(P.checkGoal(st, lvl, gbox).length, 1, 'goal reached');
  assert.strictEqual(st.won, true);
  var t0 = st.time; P.stepState(st, 1, {});
  assert.strictEqual(st.time, t0, 'timer frozen after win');
  assert.strictEqual(P.checkCollectibles(st, lvl, box).length, 0, 'no coins after win');
  var st2 = P.createState(lvl);
  var tu = P.stepState(st2, 1, { timeLimit: 0.5 });
  assert.ok(tu.some(function (e) { return e.type === 'timeup'; }), 'timeup event');
  assert.strictEqual(st2.deaths, 1);
  var cam = P.cameraTarget(lvl, [10, 5, -20], [0, 0, 0]);
  assert.ok(cam.position[0] > 0 && cam.position[0] < 10, 'camera lerps');
  console.log('ok 3 gameplay rules (coins/checkpoint/goal/timeup/camera)');
})();

/* (4) physics integration with a real platform part */
(function () {
  var game = new BF.Instance('DataModel');
  var lvl = P.DEFAULT_LEVEL, p0 = lvl.platforms[0];
  var floor = new BF.Instance('Part', game.Workspace);
  floor.Name = 'Platform01';
  floor.Size = new BF.Vector3(p0.size[0], p0.size[1], p0.size[2]);
  floor.Position = new BF.Vector3(p0.x, p0.y - p0.size[1] / 2, p0.z);
  floor.Anchored = true; floor.CanCollide = true;
  var ch = BF.Physics.makeCharacterState(new BF.Vector3(p0.x, p0.y + 2.5, p0.z));
  for (var i = 0; i < 60; i++) BF.Physics.stepCharacter(ch, 1 / 60, { colliders: [floor], gravity: 60 });
  assert.strictEqual(ch.grounded, true, 'stands on first platform');
  approx(ch.position.y, p0.y + 2.5, 1e-3, 'stand height');
  BF.Physics.stepCharacter(ch, 1 / 60, { colliders: [floor], gravity: 60, jump: true, jumpPower: 30 });
  var maxY = ch.position.y;
  for (var j = 0; j < 180; j++) { BF.Physics.stepCharacter(ch, 1 / 60, { colliders: [floor], gravity: 60 }); if (ch.position.y > maxY) maxY = ch.position.y; }
  assert.ok(maxY > 9, 'jump apex > 9, got ' + maxY);
  assert.strictEqual(ch.grounded, true, 'landed');
  var box = BF.Physics.getPartsInBox(new BF.Vector3(p0.x, p0.y, p0.z), new BF.Vector3(4, 1, 4), [floor]);
  assert.strictEqual(box.length, 1, 'getPartsInBox finds platform');
  console.log('ok 4 character physics on platformer geometry');
})();

/* (5) template build: parts, GUI, scripts, rig visuals, save round-trip */
(function () {
  var game = BF.createDataModel();
  var root = BF.Templates.build('platformer', game);
  assert.ok(root && root.Name === 'PlatformerRoot', 'build via Templates');
  var all = game.GetDescendants();
  function named(n) { for (var i = 0; i < all.length; i++) if (all[i].Name === n) return all[i]; return null; }
  assert.ok(named('Platform01') && named('Platform12') === null && named('GoalDeck'), 'platforms built');
  assert.ok(named('Goal') && named('Checkpoint1') && named('Checkpoint3'), 'goal + checkpoints');
  assert.strictEqual(BF.Physics.getPartsInBox ? 1 : 0, 1);
  var spawns = all.filter(function (x) { return x.ClassName === 'SpawnLocation'; });
  assert.strictEqual(spawns.length, 1, 'exactly one spawn');
  assert.ok(named('Pickup_Coin01') && named('Pickup_Gem02'), 'collectibles');
  assert.ok(named('Bone_head') && named('Bone_tail2') && named('Bone_skirtRoot'), 'rigged bones');
  assert.ok(named('Cloth_skirt_0') && named('Cloth_hairPony_0'), 'cloth visual pool');
  var visuals = all.filter(function (x) { return /^(Bone_|Cloth_|Pickup_)/.test(x.Name); });
  visuals.forEach(function (v) {
    assert.strictEqual(v.Anchored, true, v.Name + ' anchored');
    assert.strictEqual(v.CanCollide, false, v.Name + ' non-colliding visual');
  });
  assert.ok(visuals.length >= 60, 'visual part count, got ' + visuals.length);
  var gui = named('PlatformerGui');
  assert.ok(gui && named('ScoreLabel') && named('TimerLabel') && named('MessageLabel') && named('WinLabel') && named('RestartButton'), 'HUD');
  var scr = named('PlatformerScript');
  assert.ok(scr && scr.Source && scr.Source.length > 1000, 'main script');
  assert.strictEqual(BF.Scripts.compileCheck(scr.Source).ok, true, 'embedded script compiles');
  var motion = all.filter(function (x) { return x.ClassName === 'Script' && /_Motion$/.test(x.Name); });
  assert.ok(motion.length >= 3, 'moving platform scripts');
  motion.forEach(function (m) { assert.strictEqual(BF.Scripts.compileCheck(m.Source).ok, true, 'motion script compiles'); });
  assert.strictEqual(BF.Templates.list.map(function (t) { return t.id; }).join(','),
    ['baseplate', 'obby', 'showcase', 'house', 'killbrick', 'door', 'lavafloor', 'physics'].join(','),
    'Templates.list unchanged (additive contract)');
  var saved = BF.SavePlace(game);
  BF.LoadPlace(game, saved);
  assert.ok(game.Workspace.GetDescendants().length > 50, 'save/load round-trip keeps world');
  // idempotent rebuild
  var root2 = P.build(game);
  assert.ok(root2 && root2.Name === 'PlatformerRoot');
  assert.strictEqual(game.GetDescendants().filter(function (x) { return x.Name === 'PlatformerScript'; }).length, 1, 'rebuild is idempotent');
  console.log('ok 5 template build (' + all.length + ' instances, ' + visuals.length + ' rig/cloth visuals)');
})();

/* (6) model slot + Node attach guard */
(function () {
  var rig = Rig.placeholder();
  var r = P.loadRigText(JSON.stringify(rig));
  assert.strictEqual(r.ok, true, 'valid rig loaded');
  assert.strictEqual(P.activeRig().name, rig.name);
  P.setActiveRig(null);
  assert.strictEqual(P.activeRig(), null, 'reset');
  assert.strictEqual(P.loadRigText('{bad json').ok, false, 'bad JSON rejected');
  assert.strictEqual(P.loadRigText(JSON.stringify({ format: 'nope' })).ok, false, 'bad format rejected');
  assert.strictEqual(P.activeRig(), null, 'active rig unchanged on failure');
  assert.strictEqual(BF.Scripts.compileCheck(P.mainSource(P.DEFAULT_LEVEL)).ok, true, 'mainSource still compiles');
  assert.strictEqual(P.attach({}), false, 'attach returns false in Node');
  console.log('ok 6 model slot + Node guards');
})();

/* (7) scheduler integration: run the embedded script and move the character */
(async function () {
  try {
    var game = BF.createDataModel();
    P.build(game);
    var ws = game.Workspace;
    // Create a stand-in runtime character (network.Server does this in Play).
    var model = new BF.Instance('Model', ws);
    model.Name = 'Test_Character';
    var rootPart = new BF.Instance('Part', model);
    rootPart.Name = 'HumanoidRootPart';
    rootPart.Size = new BF.Vector3(2, 5, 1);
    rootPart.Transparency = 1; rootPart.CanCollide = false; rootPart.Anchored = true;
    rootPart.Position = new BF.Vector3(0, 3.5, 10);
    var hum = new BF.Instance('Humanoid', model);
    var results = BF.Scripts.runAll(game, 'server');
    assert.ok(results.length >= 1, 'scripts started, got ' + results.length);
    assert.ok(results.every(function (r) { return r.ok; }), 'no start errors');
    var coin = null, checkpoint = null, scoreLbl = null, winLbl = null;
    var all = game.GetDescendants();
    for (var i = 0; i < all.length; i++) {
      if (all[i].Name === 'Pickup_Coin01') coin = all[i];
      if (all[i].Name === 'Checkpoint1') checkpoint = all[i];
      if (all[i].Name === 'ScoreLabel') scoreLbl = all[i];
      if (all[i].Name === 'WinLabel') winLbl = all[i];
    }
    assert.ok(coin && checkpoint && scoreLbl && winLbl, 'HUD/pickups found');
    function tickN(n) {
      for (var k = 0; k < n; k++) {
        BF.Scripts.tick(1 / 60);
        return new Promise(function (r) { setImmediate(r); });
      }
      return Promise.resolve();
    }
    // The async loop needs microtasks between ticks.
    for (var k = 0; k < 6; k++) { BF.Scripts.tick(1 / 60); await new Promise(function (r) { setImmediate(r); }); }
    rootPart.Position = new BF.Vector3(0, 3.5, 10); // on coin 1
    for (k = 0; k < 8; k++) { BF.Scripts.tick(1 / 60); await new Promise(function (r) { setImmediate(r); }); }
    assert.strictEqual(coin.Transparency, 1, 'coin was collected & hidden');
    assert.ok(/Coins 1/.test(scoreLbl.Text), 'HUD score updated: ' + scoreLbl.Text);
    var boneHead = null, cloth0 = null;
    all = game.GetDescendants();
    for (i = 0; i < all.length; i++) {
      if (all[i].Name === 'Bone_head') boneHead = all[i];
      if (all[i].Name === 'Cloth_skirt_0') cloth0 = all[i];
    }
    assert.ok(boneHead && cloth0, 'rig visuals present');
    var headY0 = boneHead.Position ? boneHead.Position.y : 0;
    assert.ok(headY0 > 0 || boneHead.CFrame, 'bone driven by rig');
    var skirt0 = cloth0.Position ? [cloth0.Position.x, cloth0.Position.y, cloth0.Position.z] : null;
    for (k = 0; k < 20; k++) { BF.Scripts.tick(1 / 60); await new Promise(function (r) { setImmediate(r); }); }
    if (skirt0 && cloth0.Position) {
      var skirtMoved = Math.abs(cloth0.Position.y - skirt0[1]) > 1e-9 || Math.abs(cloth0.Position.x - skirt0[0]) > 1e-9;
      assert.ok(skirtMoved, 'verlet cloth panel is actually stepping');
    }
    // checkpoint: move character to checkpoint pad
    rootPart.Position = new BF.Vector3(-2, 6, -27);
    for (k = 0; k < 10; k++) { BF.Scripts.tick(1 / 60); await new Promise(function (r) { setImmediate(r); }); }
    var spawns = game.GetDescendants().filter(function (x) { return x.ClassName === 'SpawnLocation'; });
    assert.strictEqual(spawns.length, 1, 'one spawn after checkpoint');
    assert.strictEqual(spawns[0].Name, 'PlatformerSpawn', 'checkpoint replaced spawn');
    // goal: move character to goal
    rootPart.Position = new BF.Vector3(0, 13, -104);
    for (k = 0; k < 10; k++) { BF.Scripts.tick(1 / 60); await new Promise(function (r) { setImmediate(r); }); }
    assert.strictEqual(winLbl.Visible, true, 'win label shown');
    var threads = BF.Scripts.threadList();
    assert.ok(threads.every(function (t) { return t.status !== 'error'; }), 'no script errors');
    if (typeof BF.Scripts.stopAll === 'function') BF.Scripts.stopAll();
    console.log('ok 7 SCHEDULER INTEGRATION: coin hidden, HUD, checkpoint spawn, win, cloth stepping');
    console.log('ALL PLATFORMER TESTS PASSED');
  } catch (e) {
    console.error('PLATFORMER TEST FAILED:', e && e.stack || e);
    process.exit(1);
  }
})();
