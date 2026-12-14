'use strict';
/* BloxIt rig tests: skeleton validation, FK, clips/dance, cloth physics,
   and external bone-name retargeting. All headless in Node. */
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var assert = require('assert');

var root = path.join(__dirname, '..');
var sandbox = { console: console };
vm.createContext(sandbox);
['core.js', 'sim.js', 'rig.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), sandbox, { filename: f });
});
var BF = sandbox.BF, Rig = BF.Rig, Sim = BF.Sim;
assert.ok(Rig && Sim, 'BF.Rig / BF.Sim loaded');
assert.strictEqual(typeof sandbox.window, 'undefined', 'no window in Node');
console.log('loaded rig.js headless (core + sim)');

function approx(a, b, eps, msg) {
  assert.ok(Math.abs(a - b) <= eps, msg + ': expected ' + b + ' +/- ' + eps + ', got ' + a);
}
function finitePose(pose) {
  for (var k in pose) {
    var p = pose[k];
    assert.ok(p.r.every(isFinite) && p.p.every(isFinite) && p.s.every(isFinite), 'non-finite pose ' + k);
  }
}

/* (1) format & validator */
(function () {
  var rig = Rig.placeholder();
  var res = Rig.validate(rig);
  assert.strictEqual(res.errors.length, 0, 'placeholder valid: ' + res.errors.join('; '));
  assert.strictEqual(res.ok, true);
  assert.strictEqual(Rig.CANONICAL_BONES.length, 32, '32 canonical bones');
  ['head', 'chest', 'upperArmL', 'upperLegR', 'earL', 'tail2', 'skirtRoot', 'hairBack'].forEach(function (b) {
    assert.ok(Rig.CANONICAL_BONES.indexOf(b) >= 0, 'bone group ' + b);
  });
  assert.strictEqual(rig.bones.filter(function (b) { return b.parent === null; }).length, 1, 'one root');
  var fixture = null;
  try { fixture = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'rigs', 'chibi-placeholder.rig.json'), 'utf8')); }
  catch (e) { fixture = null; }
  if (fixture) assert.strictEqual(JSON.stringify(fixture), JSON.stringify(rig), 'JSON fixture matches placeholder()');
  var bad = JSON.parse(JSON.stringify(rig)); bad.format = 'nope';
  assert.strictEqual(Rig.validate(bad).ok, false, 'bad format');
  bad = JSON.parse(JSON.stringify(rig)); bad.bones[3].parent = 'nonexistent';
  assert.strictEqual(Rig.validate(bad).ok, false, 'missing parent');
  bad = JSON.parse(JSON.stringify(rig)); bad.clips.dance.tracks.unknownBone = [{ t: 0, r: [0, 0, 0] }];
  assert.strictEqual(Rig.validate(bad).ok, false, 'unknown clip bone');
  bad = JSON.parse(JSON.stringify(rig)); bad.clips.dance.tracks.head = [{ t: 2 }, { t: 0 }];
  assert.strictEqual(Rig.validate(bad).ok, false, 'descending keyframes');
  bad = JSON.parse(JSON.stringify(rig)); bad.cloth[0].bone = 'unknown';
  assert.strictEqual(Rig.validate(bad).ok, false, 'unknown cloth anchor');
  console.log('ok 1 rig format & validator (32 bones)');
})();

/* (2) FK */
(function () {
  var rig = Rig.placeholder(), rest = Rig.restPose(rig);
  var fk = Rig.forwardKinematics(rig, rest, { position: [0, 0, 0], yaw: 0 });
  assert.ok(fk.head.position[1] > 3.5, 'head near top, y=' + fk.head.position[1]);
  assert.ok(fk.footL.position[1] < 0.6, 'feet near ground, y=' + fk.footL.position[1]);
  assert.ok(fk.earL.position[0] < 0 && fk.earR.position[0] > 0, 'ears on correct sides');
  var fkYaw = Rig.forwardKinematics(rig, rest, { position: [0, 0, 0], yaw: Math.PI / 2 });
  approx(fkYaw.head.position[0], 0, 1e-6, 'yaw rotation keeps centred head x');
  assert.ok(Math.abs(fkYaw.earL.position[2] - fkYaw.earR.position[2]) > 0.4, 'yaw 90 rotates ear X offsets into Z');
  var pose = Rig.restPose(rig);
  pose.spine.r = [0, 0, 0.4];
  var fk2 = Rig.forwardKinematics(rig, pose, { position: [0, 0, 0], yaw: 0 });
  assert.ok(Math.abs(fk2.head.position[0] - fk.head.position[0]) > 0.1, 'spine rotation moves head');
  approx(fk2.upperLegL.position[0], fk.upperLegL.position[0], 1e-9, 'spine rotation leaves legs fixed');
  var before = Rig.boneWorld(rig, rest, { position: [3, 0, 2], yaw: 0 }, 'head');
  assert.ok(before && before.position[0] > 2.5, 'boneWorld applies root offset');
  console.log('ok 2 forward kinematics (rest/rotated/yaw)');
})();

/* (3) clip sampling, blending, animator, dance */
(function () {
  var rig = Rig.placeholder(), rest = Rig.restPose(rig);
  var dance = rig.clips.dance;
  var p0 = Rig.sampleClip(dance, 0, { rest: rest });
  assert.ok(p0.upperArmL && p0.root, 'dance tracks sampled');
  var pLoop = Rig.sampleClip(dance, dance.duration + 0.5, { rest: rest });
  var p05 = Rig.sampleClip(dance, 0.5, { rest: rest });
  approx(pLoop.upperArmL.r[2], p05.upperArmL.r[2], 1e-6, 'dance loops');
  var walk = rig.clips.walk;
  var w0 = Rig.sampleClip(walk, 0, { rest: rest });
  var w15 = Rig.sampleClip(walk, 0.15, { rest: rest });
  var w3 = Rig.sampleClip(walk, 0.3, { rest: rest });
  approx(w15.upperLegL.r[1], (w0.upperLegL.r[1] + w3.upperLegL.r[1]) / 2, 1e-6, 'linear interpolation midpoint');
  var a = Rig.sampleClip(walk, 0, { rest: rest }), b = Rig.sampleClip(dance, 0.5, { rest: rest });
  assert.strictEqual(Rig.blendPoses(a, b, 0).upperLegL.r[1], w0.upperLegL.r[1], 'blend t=0');
  assert.strictEqual(Rig.selectClip({ speed: 0, grounded: true }), 'idle');
  assert.strictEqual(Rig.selectClip({ speed: 10, grounded: true }), 'walk');
  assert.strictEqual(Rig.selectClip({ speed: 25, grounded: true }), 'run');
  assert.strictEqual(Rig.selectClip({ landing: true, speed: 0 }), 'land');
  assert.ok(rig.clips.run && rig.clips.land, 'run + land clips exist');
  assert.strictEqual(Rig.selectClip({ jumping: true }), 'jump');
  assert.strictEqual(Rig.selectClip({ dancing: true }), 'dance');
  assert.strictEqual(Rig.danceBeat(8, 120), 16, '8s at 120bpm = 16 beats');
  var anim = Rig.createAnimator(rig, { blendTime: 0.15 });
  var armMin = Infinity, armMax = -Infinity;
  for (var i = 0; i < 480; i++) {
    var pose = anim.update(1 / 60, { dancing: true, speed: 0, grounded: true });
    finitePose(pose);
    var v = pose.upperArmL.r[2];
    if (v < armMin) armMin = v; if (v > armMax) armMax = v;
  }
  assert.strictEqual(anim.clip, 'dance', 'animator selected dance');
  assert.ok(armMax - armMin > 1, 'dance arm animation amplitude, got ' + (armMax - armMin));
  assert.ok(anim.beat >= 15, 'beat counter advanced, beat=' + anim.beat);
  anim.update(1 / 60, { speed: 10, grounded: true });
  assert.strictEqual(anim.clip, 'walk', 'animator switches clip');
  console.log('ok 3 clips/blend/animator/dance (arm amplitude ' + (armMax - armMin).toFixed(2) + ')');
})();

/* (4) cloth physics on Sim verlet chains */
(function () {
  var rig = Rig.placeholder();
  var world = Sim.createWorld({ gravity: 60 });
  var cloth = Rig.createClothRig(rig, world);
  assert.ok(cloth.chains.skirt && cloth.chains.hairPony && cloth.chains.tailTip, '5 chains built');
  assert.strictEqual(Object.keys(cloth.chains).length, 5);
  var skirt = cloth.points('skirt');
  assert.strictEqual(skirt.length, 27, '9x3 skirt points');
  assert.ok(skirt.slice(0, 9).every(function (p) { return p.pinned; }), 'top row pinned');
  assert.strictEqual(cloth.points('hairPony').length, 7, 'rope segments+1 points');
  assert.strictEqual(cloth.panels('skirt').length, 16, '8x2 skirt panels');
  assert.strictEqual(cloth.panels('hairPony').length, 6, 'rope panels');
  // pin to a moving skeleton
  var fk = Rig.forwardKinematics(rig, Rig.restPose(rig), { position: [0, 3, 0], yaw: 0 });
  cloth.pin(fk);
  var anchor = skirt[0].position;
  assert.ok(Math.abs(anchor.y - (fk.skirtRoot.position[1])) < 1e-6, 'pin follows anchor bone');
  for (var i = 0; i < 120; i++) world.step(1 / 60);
  var free = skirt[20].position;
  assert.ok(isFinite(free.x) && isFinite(free.y) && isFinite(free.z), 'finite cloth points');
  assert.ok(free.y < anchor.y, 'free cloth hangs below pin');
  var panels = cloth.panels('skirt');
  panels.forEach(function (p) {
    assert.ok(p.position.every(isFinite) && isFinite(p.yaw) && isFinite(p.pitch), 'finite panel');
    assert.ok(p.size[1] > 0, 'positive panel size');
  });
  // violent teleport should not produce NaN
  var fk2 = Rig.forwardKinematics(rig, Rig.restPose(rig), { position: [100, 40, -30], yaw: 2 });
  cloth.pin(fk2);
  for (i = 0; i < 60; i++) world.step(1 / 60);
  assert.ok(cloth.points('skirt').every(function (p) {
    return [p.position.x, p.position.y, p.position.z].every(isFinite);
  }), 'no NaN after teleport');
  cloth.dispose();
  assert.strictEqual(world.ropes.length, 0, 'dispose unregisters chains');
  console.log('ok 4 cloth physics (verlet skirt + 4 ropes, panels, stability)');
})();

/* (5) external bone-name mapping + glTF/GLB */
(function () {
  var rig = Rig.placeholder();
  var names = ['Hips', 'Spine', 'Head', 'LeftUpperArm', '左腕', '左足', 'スカート', 'mixamorig:Hips', 'HeadTop_End'];
  var m = Rig.mapExternalBones(rig, names);
  assert.strictEqual(m.map.root, 'Hips', 'root mapped');
  assert.strictEqual(m.map.head, 'Head', 'head mapped');
  assert.strictEqual(m.map.upperArmL, 'LeftUpperArm', 'highest-priority alias wins');
  assert.ok(m.missing.indexOf('tailRoot') >= 0, 'missing bones reported');
  assert.strictEqual(Rig.normalizeBoneName('mixamorig:Left_Upper-Arm'), 'leftupperarm', 'normalize');
  var gltf = {
    asset: { generator: 'TestExporter' },
    nodes: [{ name: 'Hips', translation: [0, 1, 0] }, { name: 'Head', translation: [0, 1.6, 0] }],
    skins: [{ joints: [0, 1] }],
    animations: [{ name: 'TestAnim', channels: [{ target: { node: 0, path: 'translation' } }] }]
  };
  var imported = Rig.fromGLTF(gltf, { scale: 3.125, path: 'my.glb' });
  assert.ok(imported, 'fromGLTF returned a rig');
  assert.strictEqual(Rig.validate(imported).ok, true, 'imported rig validates');
  assert.ok(imported.clips.TestAnim, 'glTF animation became a clip');
  assert.strictEqual(imported.model.format, 'gltf-2');
  assert.strictEqual(imported.model.scale, 3.125);
  // hand-built GLB (header + JSON chunk)
  var json = Buffer.from(JSON.stringify(gltf), 'utf8');
  var pad = (4 - (json.length % 4)) % 4;
  var buf = Buffer.alloc(12 + 8 + json.length + pad);
  buf.writeUInt32LE(0x46546c67, 0); buf.writeUInt32LE(2, 4); buf.writeUInt32LE(buf.length, 8);
  buf.writeUInt32LE(json.length + pad, 12); buf.writeUInt32LE(0x4e4f534a, 16);
  json.copy(buf, 20);
  var fromGLB = Rig.fromGLB(buf, { scale: 1 });
  assert.ok(fromGLB && fromGLB.clips.TestAnim, 'fromGLB parses JSON chunk');
  assert.strictEqual(Rig.fromGLB(Buffer.alloc(4)), null, 'bad GLB rejected');
  console.log('ok 5 external bone mapping (glTF/VRM/PMX names + GLB)');
})();

console.log('ALL RIG TESTS PASSED');
