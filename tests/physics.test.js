'use strict';
/* Loads js/core.js (if present) then js/physics.js in a vm context.
   If core.js is absent/unloadable, installs a minimal spec-shaped stub
   (BF.Vector3 / BF.CFrame / BF.Instance) so physics can still be tested. */
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var assert = require('assert');

var jsDir = path.join(__dirname, '..', 'js');
var corePath = path.join(jsDir, 'core.js');
var physicsPath = path.join(jsDir, 'physics.js');

var sandbox = { console: console };
vm.createContext(sandbox);

var STUB = `
(function (g) {
  var BF = g.BF || (g.BF = {});
  function Vector3(x, y, z) { this.x = x || 0; this.y = y || 0; this.z = z || 0; }
  Vector3.prototype.clone = function () { return new Vector3(this.x, this.y, this.z); };
  Vector3.prototype.set = function (x, y, z) { this.x = x; this.y = y; this.z = z; return this; };
  BF.Vector3 = Vector3;
  function CFrame(position, yaw) {
    this.position = position || new Vector3();
    this.yaw = (typeof yaw === 'number') ? yaw : 0;
  }
  BF.CFrame = CFrame;
  function Signal() { this._handlers = []; }
  Signal.prototype.connect = function (fn) { this._handlers.push(fn); return fn; };
  Signal.prototype.fire = function () {
    var args = arguments, hs = this._handlers.slice();
    for (var i = 0; i < hs.length; i++) hs[i].apply(null, args);
  };
  BF.Signal = Signal;
  var nextId = 1;
  function Instance(className, name) {
    this.ClassName = className || 'Part';
    this.Name = name || this.ClassName;
    this._id = nextId++;
    this._cframe = new CFrame(new Vector3());
    this.Size = new Vector3(4, 1, 2);
    this.Anchored = false; this.CanCollide = true;
    this.Shape = 'Block'; this.Transparency = 0;
    this.Velocity = new Vector3();
    this.Touched = new Signal(); this.TouchEnded = new Signal();
  }
  Object.defineProperty(Instance.prototype, 'Position', {
    get: function () { return this._cframe.position; },
    set: function (v) { this._cframe.position = v; },
    enumerable: true, configurable: true
  });
  Object.defineProperty(Instance.prototype, 'CFrame', {
    get: function () { return this._cframe; },
    set: function (v) { this._cframe = v; },
    enumerable: true, configurable: true
  });
  BF.Instance = Instance;
})(globalThis);
`;

var coreLoaded = false;
if (fs.existsSync(corePath)) {
  try {
    vm.runInContext(fs.readFileSync(corePath, 'utf8'), sandbox, { filename: 'core.js' });
    if (sandbox.BF && sandbox.BF.Vector3) coreLoaded = true;
  } catch (e) {
    console.log('core.js load failed, using stub: ' + e.message);
  }
}
if (!coreLoaded) vm.runInContext(STUB, sandbox, { filename: 'stub-core.js' });
vm.runInContext(fs.readFileSync(physicsPath, 'utf8'), sandbox, { filename: 'physics.js' });

var BF = sandbox.BF;
assert.ok(BF, 'BF missing');
assert.strictEqual(typeof BF.Vector3, 'function', 'BF.Vector3 missing');
assert.ok(BF.Physics, 'BF.Physics missing');
assert.strictEqual(BF.Physics.DEFAULT_GRAVITY, 60);
['worldAABB', 'aabbOverlap', 'raycast', 'getPartsInBox', 'stepParts',
 'stepCharacter', 'charAABB', 'makeCharacterState', 'findGround'
].forEach(function (k) {
  assert.strictEqual(typeof BF.Physics[k], 'function', 'BF.Physics.' + k + ' missing');
});
var Physics = BF.Physics;
console.log('loaded core.js from disk: ' + coreLoaded);

function approx(actual, expected, eps, msg) {
  assert.ok(Math.abs(actual - expected) <= eps,
    msg + ': expected ' + expected + ' +/- ' + eps + ', got ' + actual);
}
function makeSignal() {
  return {
    _handlers: [],
    connect: function (fn) { this._handlers.push(fn); return fn; },
    Connect: function (fn) { return this.connect(fn); },
    fire: function () {
      var a = arguments, hs = this._handlers.slice();
      for (var i = 0; i < hs.length; i++) hs[i].apply(null, a);
    },
    Fire: function () { return this.fire.apply(this, arguments); }
  };
}
function setPos(part, arr) {
  var p = null;
  try { p = part.Position; } catch (e) {}
  if (p && typeof p.x === 'number') { p.x = arr[0]; p.y = arr[1]; p.z = arr[2]; }
  else { try { part.Position = new BF.Vector3(arr[0], arr[1], arr[2]); } catch (e2) {} }
  try {
    var cf = part.CFrame;
    if (cf && cf.position && cf.position !== p) { cf.position.x = arr[0]; cf.position.y = arr[1]; cf.position.z = arr[2]; }
  } catch (e3) {}
  try {
    var c = part.Position;
    if (!c || c.x !== arr[0] || c.y !== arr[1] || c.z !== arr[2]) {
      part.Position = new BF.Vector3(arr[0], arr[1], arr[2]);
    }
  } catch (e4) {}
}
function setYaw(part, yaw) {
  var cf = null;
  try { cf = part.CFrame; } catch (e) {}
  if (cf) {
    try { cf.yaw = yaw; } catch (e2) {}
    if (cf.yaw === yaw) return;
    try { cf._yaw = yaw; } catch (e3) {}
    if (cf._yaw === yaw) return;
    if (typeof BF.CFrame === 'function') {
      try {
        var nc = new BF.CFrame(part.Position, yaw);
        if (nc) { try { part.CFrame = nc; } catch (e4) {} }
      } catch (e5) {}
    }
    cf = null;
    try { cf = part.CFrame; } catch (e6) {}
    if (cf) { try { cf.yaw = yaw; } catch (e7) {} if (cf.yaw === yaw) return; }
  }
  try { part.yaw = yaw; } catch (e8) {}
}
function attachCounter(part, sigName, countKey, listKey) {
  var sig = null;
  try { sig = part[sigName]; } catch (e) {}
  function handler(other) { part[countKey]++; if (listKey) part[listKey].push(other); }
  if (sig && typeof sig.connect === 'function') {
    try { sig.connect(handler); return; } catch (e2) {}
  }
  if (sig && typeof sig.Connect === 'function') {
    try { sig.Connect(handler); return; } catch (e3) {}
  }
  if (sig && typeof sig.fire === 'function') {
    var origFire = sig.fire.bind(sig);
    sig.fire = function (other) { handler(other); return origFire(other); };
    return;
  }
  var s = makeSignal();
  s.connect(handler);
  try { part[sigName] = s; } catch (e4) { /* physics guards missing signals */ }
}
var plainN = 0;
function makePart(o) {
  o = o || {};
  var size = o.size || [2, 2, 2];
  var pos = o.pos || [0, 0, 0];
  var part = null;
  if (typeof BF.Instance === 'function') {
    var tries = [
      function () { return new BF.Instance('Part', o.name || 'Part'); },
      function () { return new BF.Instance('Part'); },
      function () { return new BF.Instance(); }
    ];
    for (var i = 0; i < tries.length; i++) {
      try {
        var cand = tries[i]();
        if (cand && typeof cand === 'object' &&
            ('Size' in cand || 'Position' in cand || 'CFrame' in cand || 'Anchored' in cand)) {
          part = cand; break;
        }
      } catch (e) {}
    }
  }
  if (!part && BF.Instance && typeof BF.Instance.new === 'function') {
    try { part = BF.Instance.new('Part'); } catch (e) {}
  }
  if (!part) {
    part = {
      _id: 100000 + (++plainN),
      ClassName: 'Part', Name: o.name || 'Part',
      Position: new BF.Vector3(pos[0], pos[1], pos[2]),
      Size: new BF.Vector3(size[0], size[1], size[2]),
      Anchored: false, CanCollide: true, Shape: 'Block', Transparency: 0,
      Velocity: new BF.Vector3(0, 0, 0),
      Touched: makeSignal(), TouchEnded: makeSignal()
    };
    part.CFrame = { position: part.Position, yaw: o.yaw || 0 };
  }
  try { part.Size = new BF.Vector3(size[0], size[1], size[2]); }
  catch (e) {
    try { part.Size.x = size[0]; part.Size.y = size[1]; part.Size.z = size[2]; } catch (e2) {}
  }
  setPos(part, pos);
  try {
    if (!part.Velocity || typeof part.Velocity.x !== 'number') {
      part.Velocity = new BF.Vector3(0, 0, 0);
    } else { part.Velocity.x = 0; part.Velocity.y = 0; part.Velocity.z = 0; }
  } catch (e3) { try { part.Velocity = new BF.Vector3(0, 0, 0); } catch (e4) {} }
  if (o.vel) {
    try { part.Velocity.x = o.vel[0]; part.Velocity.y = o.vel[1]; part.Velocity.z = o.vel[2]; } catch (e5) {}
  }
  try { part.Anchored = !!o.anchored; } catch (e6) {}
  try { part.CanCollide = o.canCollide !== false; } catch (e7) {}
  try { part.Shape = o.shape || part.Shape || 'Block'; } catch (e8) {}
  if (o.transparency !== undefined) { try { part.Transparency = o.transparency; } catch (e9) {} }
  setYaw(part, o.yaw || 0);
  part._testTouched = 0; part._testTouchEnded = 0; part._testTouchedWith = [];
  attachCounter(part, 'Touched', '_testTouched', '_testTouchedWith');
  attachCounter(part, 'TouchEnded', '_testTouchEnded', null);
  return part;
}
function floorPart(topY) {
  var t = topY === undefined ? 0 : topY;
  return makePart({ name: 'Floor', pos: [0, t - 0.5, 0], size: [40, 1, 40], anchored: true });
}
var DT = 1 / 60;

/* (1) free fall lands, rests, grounded, Touched fired */
(function () {
  var floor = floorPart(0);
  var box = makePart({ name: 'Box', pos: [0, 10, 0], size: [2, 2, 2] });
  var lastContacts = null;
  for (var i = 0; i < 240; i++) lastContacts = Physics.stepParts([floor, box], DT, 60);
  approx(box.Position.y, 1, 0.02, 'box rest height');
  approx(box.Velocity.y, 0, 1e-6, 'box rest velocity.y');
  assert.strictEqual(box._physicsGrounded, true, 'box should be grounded');
  assert.ok(box._testTouched >= 1, 'box Touched should fire, got ' + box._testTouched);
  assert.ok(floor._testTouched >= 1, 'floor Touched should fire, got ' + floor._testTouched);
  assert.ok(Array.isArray(lastContacts), 'stepParts returns contacts array');
  box.Velocity.y = 40; // launch away: pair separates -> TouchEnded
  Physics.stepParts([floor, box], DT, 60);
  assert.ok(box._testTouchEnded >= 1, 'box TouchEnded should fire on separation');
  assert.ok(floor._testTouchEnded >= 1, 'floor TouchEnded should fire on separation');
  console.log('ok 1 free-fall rests grounded, Touched box=' + box._testTouched + ' floor=' + floor._testTouched);
})();

/* (2) character stands, jumps, rises then lands grounded */
(function () {
  var floor = floorPart(0);
  var ch = Physics.makeCharacterState(new BF.Vector3(0, 2.5, 0));
  assert.strictEqual(ch.size.x, 2); assert.strictEqual(ch.size.y, 5); assert.strictEqual(ch.size.z, 1);
  var g = false;
  for (var i = 0; i < 10; i++) g = Physics.stepCharacter(ch, DT, { colliders: [floor] });
  assert.strictEqual(g, true, 'standing grounded');
  assert.strictEqual(ch.grounded, true);
  approx(ch.position.y, 2.5, 1e-6, 'standing height');
  Physics.stepCharacter(ch, DT, { colliders: [floor], jump: true, jumpPower: 30 });
  assert.ok(ch.position.y > 2.6, 'jump should rise immediately, y=' + ch.position.y);
  var maxY = ch.position.y;
  for (var j = 0; j < 180; j++) {
    Physics.stepCharacter(ch, DT, { colliders: [floor] });
    if (ch.position.y > maxY) maxY = ch.position.y;
  }
  assert.ok(maxY > 9, 'jump apex should exceed 9, maxY=' + maxY);
  assert.strictEqual(ch.grounded, true, 'landed grounded');
  approx(ch.position.y, 2.5, 1e-6, 'landed height');
  approx(ch.velocity.y, 0, 1e-6, 'landed velocity.y');
  console.log('ok 2 character stands/jumps/lands, apex=' + maxY.toFixed(3));
})();

/* (3) horizontal wall collision stops X (+ moveDir/speed path) */
(function () {
  var floor = floorPart(0);
  var wall = makePart({ name: 'Wall', pos: [5, 5, 0], size: [1, 10, 10], anchored: true });
  var ch = Physics.makeCharacterState(new BF.Vector3(0, 2.5, 0));
  for (var i = 0; i < 60; i++) {
    Physics.stepCharacter(ch, DT, {
      colliders: [floor, wall],
      velocityXZ: new BF.Vector3(12, 0, 0)
    });
  }
  approx(ch.position.x, 3.5, 1e-4, 'wall stop x (face 4.5 - half 1)');
  assert.ok(ch.position.x <= 3.5 + 1e-6, 'must not tunnel past wall');
  assert.strictEqual(ch.grounded, true);
  var ch2 = Physics.makeCharacterState(new BF.Vector3(0, 2.5, 0));
  Physics.stepCharacter(ch2, DT, {
    colliders: [floor], moveDir: new BF.Vector3(0, 0, -1), speed: 16
  });
  approx(ch2.position.z, -16 * DT, 1e-6, 'moveDir*speed z travel');
  assert.strictEqual(ch2.grounded, true);
  console.log('ok 3 wall stops X at ' + ch.position.x.toFixed(4) + ', moveDir z=' + ch2.position.z.toFixed(4));
})();

/* (4) raycast nearest hit with correct normal/distance (+ ignore/onlyCanCollide) */
(function () {
  var floor = floorPart(0);
  var target = makePart({ name: 'Target', pos: [0, 5, -10], size: [2, 2, 2], anchored: true });
  var far = makePart({ name: 'Far', pos: [0, 5, -20], size: [2, 2, 2], anchored: true });
  var ghost = makePart({ name: 'Ghost', pos: [0, 5, -5], size: [2, 2, 2], anchored: true, canCollide: false });
  var hit = Physics.raycast(new BF.Vector3(0, 5, 0), new BF.Vector3(0, 0, -5), [far, target, floor], {});
  assert.ok(hit, 'ray should hit target');
  assert.strictEqual(hit.part, target, 'nearest part wins regardless of order');
  approx(hit.distance, 9, 1e-6, 'ray distance (unnormalized dir)');
  approx(hit.normal.x, 0, 1e-9, 'normal.x'); approx(hit.normal.y, 0, 1e-9, 'normal.y');
  approx(hit.normal.z, 1, 1e-9, 'normal.z against ray');
  approx(hit.position.z, -9, 1e-6, 'hit z');
  assert.strictEqual(hit.point, hit.position, 'point aliases position');
  assert.strictEqual(Physics.raycast(new BF.Vector3(0, 5, 0), new BF.Vector3(0, 0, -1),
    [target], { maxDistance: 5 }), null, 'maxDistance respected');
  var hit2 = Physics.raycast(new BF.Vector3(0, 5, 0), new BF.Vector3(0, 0, -1),
    [far, target], { ignore: [target] });
  assert.strictEqual(hit2.part, far); approx(hit2.distance, 19, 1e-6, 'ignore skips target');
  var hit3 = Physics.raycast(new BF.Vector3(0, 5, 0), new BF.Vector3(0, 0, -1),
    [ghost, target], { onlyCanCollide: true });
  assert.strictEqual(hit3.part, target, 'onlyCanCollide skips ghost');
  var down = Physics.raycast(new BF.Vector3(0, 10, 0), new BF.Vector3(0, -1, 0), [floor], {});
  assert.ok(down); approx(down.distance, 10, 1e-6, 'down ray distance');
  approx(down.normal.y, 1, 1e-9, 'down ray normal +Y');
  console.log('ok 4 raycast nearest/normal/distance/ignore/maxDistance');
})();

/* (5) worldAABB yaw 90deg swaps X/Z extents */
(function () {
  var p = makePart({ name: 'YawPart', pos: [10, 3, -2], size: [4, 1, 2], yaw: Math.PI / 2, anchored: true });
  var box = Physics.worldAABB(p);
  approx(box.size.x, 2, 1e-6, 'yaw90 size.x');
  approx(box.size.z, 4, 1e-6, 'yaw90 size.z');
  approx(box.size.y, 1, 1e-6, 'yaw90 size.y');
  approx(box.center.x, 10, 1e-6, 'yaw90 center.x');
  approx(box.center.y, 3, 1e-6, 'yaw90 center.y');
  approx(box.center.z, -2, 1e-6, 'yaw90 center.z');
  approx(box.min.x, 9, 1e-6, 'yaw90 min.x'); approx(box.max.x, 11, 1e-6, 'yaw90 max.x');
  var p0 = makePart({ name: 'FlatPart', pos: [10, 3, -2], size: [4, 1, 2], yaw: 0, anchored: true });
  var b0 = Physics.worldAABB(p0);
  approx(b0.size.x, 4, 1e-9, 'yaw0 size.x'); approx(b0.size.z, 2, 1e-9, 'yaw0 size.z');
  console.log('ok 5 worldAABB yaw90 swaps extents');
})();

/* extras: overlap strictness, getPartsInBox, charAABB, findGround, dt guard */
(function () {
  var a = { min: new BF.Vector3(0, 0, 0), max: new BF.Vector3(1, 1, 1) };
  var touching = { min: new BF.Vector3(1, 0, 0), max: new BF.Vector3(2, 1, 1) };
  var overlapping = { min: new BF.Vector3(0.5, 0, 0), max: new BF.Vector3(2, 1, 1) };
  assert.strictEqual(Physics.aabbOverlap(a, touching), false, 'edge-touching is not overlap (strict)');
  assert.strictEqual(Physics.aabbOverlap(a, overlapping), true);
  var floor = floorPart(0);
  var target = makePart({ name: 'Target2', pos: [0, 5, -10], size: [2, 2, 2], anchored: true });
  var inBox = Physics.getPartsInBox(new BF.Vector3(0, 5, -10), new BF.Vector3(4, 4, 4), [target, floor]);
  assert.strictEqual(inBox.length, 1); assert.strictEqual(inBox[0], target);
  var ch = Physics.makeCharacterState(new BF.Vector3(1, 2, 3));
  var cb = Physics.charAABB(ch);
  approx(cb.min.x, 0, 1e-9, 'charAABB min.x'); approx(cb.max.x, 2, 1e-9, 'charAABB max.x');
  approx(cb.min.y, -0.5, 1e-9, 'charAABB min.y'); approx(cb.min.z, 2.5, 1e-9, 'charAABB min.z');
  approx(Physics.findGround(new BF.Vector3(0, 2.5, 0), [floor]), 0.1, 1e-6, 'findGround standing');
  approx(Physics.findGround(new BF.Vector3(0, 12.5, 0), [floor]), 10.1, 1e-6, 'findGround above');
  assert.strictEqual(Physics.findGround(new BF.Vector3(100, 2.5, 0), [floor]), null);
  var noStep = Physics.stepParts([target], 0);
  assert.ok(Array.isArray(noStep) && noStep.length === 0, 'dt=0 returns []');
  console.log('ok 6 extras aabbOverlap/getPartsInBox/charAABB/findGround');
})();

console.log('ALL PHYSICS TESTS PASSED (Physics._time=' + Physics._time.toFixed(3) + ')');
