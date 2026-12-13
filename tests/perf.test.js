'use strict';
/* BF.Perf tests — pure Node logic; core/physics loaded only if present (guarded). */
var fs = require('fs'), path = require('path'), assert = require('assert');
function tryLoad(p) { if (fs.existsSync(p)) { try { require(p); } catch (e) { console.warn('load skipped ' + p + ': ' + e.message); } } }
tryLoad(path.join(__dirname, '..', 'js', 'core.js'));
tryLoad(path.join(__dirname, '..', 'js', 'physics.js')); // optional; chunk test below needs no physics
var BF = require(path.join(__dirname, '..', 'js', 'perf.js'));
assert(BF && BF.Perf, 'BF.Perf loaded');
var P = BF.Perf;
function pos(x, z) {
  if (typeof BF.Vector3 === 'function') { try { var v = new BF.Vector3(x, 0, z); if (v && typeof v.x === 'number') return v; } catch (e) {} }
  return { x: x, y: 0, z: z };
}
function part(id, x, z, extra) {
  var p = { _id: id, Position: pos(x, z), Size: { x: 4, y: 2, z: 2 }, Anchored: true, CanCollide: true, Velocity: { x: 0, y: 0, z: 0 }, Shape: 'Block', ClassName: 'Part' };
  if (extra) for (var k in extra) p[k] = extra[k];
  return p;
}
function feed(ms, n) { for (var i = 0; i < n; i++) P.DynamicRes.update(ms); }
// --- settings defaults + tiers ---
P.resetSettings();
assert.deepStrictEqual(
  [P.settings.renderDistance, P.settings.lodNear, P.settings.lodMid, P.settings.shadowDistance, P.settings.chunkSize, P.settings.maxPixelRatio, P.settings.minRenderScale, P.settings.targetPixelRatio, P.settings.dynamicResolution, P.settings.physicsSleep, P.settings.frustumCull, P.settings.timeSlicedCull, P.settings.cullPerFrame, P.settings.fogHidesPop],
  [260, 45, 110, 70, 32, 1.25, 0.5, 1, true, true, true, true, 200, true]);
assert.deepStrictEqual(P.TIER, { FULL: 0, NEAR: 1, MID: 2, CULLED: 3 });
assert.strictEqual(P.tierForDistance(45), P.TIER.FULL);
assert.strictEqual(P.tierForDistance(46), P.TIER.NEAR);
assert.strictEqual(P.tierForDistance(110), P.TIER.NEAR);
assert.strictEqual(P.tierForDistance(111), P.TIER.MID);
assert.strictEqual(P.tierForDistance(260), P.TIER.MID);
assert.strictEqual(P.tierForDistance(261), P.TIER.CULLED);
assert.strictEqual(P.tierForDistance(300, true), P.TIER.CULLED, 'tierForDistance contract: dynamic still CULLED');
assert.strictEqual(P.visualTier(300, true), P.TIER.MID, 'visualTier dynamic min MID to 2x');
assert.strictEqual(P.visualTier(520, true), P.TIER.MID);
assert.strictEqual(P.visualTier(521, true), P.TIER.CULLED);
assert.strictEqual(P.visualTier(300, false), P.TIER.CULLED);
assert.strictEqual(P.visualTier(10, true), P.TIER.FULL);
// --- segments + shadows ---
[24, 14, 8, 0].forEach(function (want, t) { assert.strictEqual(P.segmentsFor('Ball', t), want); assert.strictEqual(P.segmentsFor('Cylinder', t), want); });
assert.strictEqual(P.segmentsFor('Block', P.TIER.FULL), 1);
assert.strictEqual(P.segmentsFor('Wedge', P.TIER.MID), 1);
assert.strictEqual(P.shadowFor(P.TIER.FULL, 70), true);
assert.strictEqual(P.shadowFor(P.TIER.FULL, 71), false);
assert.strictEqual(P.shadowFor(P.TIER.NEAR, 10), false);
// --- inView ---
var O = { x: 0, y: 0, z: 0 }, F = { x: 0, y: 0, z: 1 };
assert.strictEqual(P.inView(O, F, { x: 0, y: 0, z: 10 }, 1, 0.5), true, 'front');
assert.strictEqual(P.inView(O, F, { x: 0, y: 0, z: -10 }, 1, 0.5), false, 'behind');
assert.strictEqual(P.inView(O, F, { x: 10, y: 0, z: 0 }, 1, 0.5), false, 'side small radius');
assert.strictEqual(P.inView(O, F, { x: 10, y: 0, z: 0 }, 6, 0.5), true, 'side sphere overlaps frustum edge');
assert.strictEqual(P.inView(O, F, { x: 0, y: 0, z: 0 }, 0, 0.5), true, 'dist==0');
assert.strictEqual(P.inView(O, F, { x: 0, y: 0, z: -0.5 }, 2, 0.5), true, 'within radius behind');
// --- SpatialHash ---
var h = P.SpatialHash.create(32);
h.insert('a', 0, 0); h.insert('b', 40, 0); h.insert('c', 0, 40); h.insert(42, 100, 100);
assert.strictEqual(h.size, 4); assert.strictEqual(h.count(), 4);
assert.deepStrictEqual(h.queryRadius(0, 0, 10).sort(), ['a']);
h.insert('a', 100, 0); // moved: old cell must be vacated
assert.strictEqual(h.queryRadius(0, 0, 10).length, 0);
assert(h.queryRadius(100, 0, 10).indexOf('a') >= 0);
assert.strictEqual(h.remove('a'), true); assert.strictEqual(h.size, 3);
assert.strictEqual(h.remove('b', 40, 0), true); assert.strictEqual(h.size, 2);
assert.deepStrictEqual(h.queryBox(-10, 10, -10, 10), [], 'queryBox only overlapped cells (c is in cell cz=1)');
h.rebuild([{ id: 'x', x: 0, z: 0 }, { id: 'y', x: 33, z: 0 }, { id: 'z', x: 500, z: 500 }]);
assert.strictEqual(h.size, 3);
assert.deepStrictEqual(h.queryRadius(0, 0, 10).sort(), ['x']);
assert.deepStrictEqual(h.queryRadius(500, 500, 10), ['z']);
h.clear(); assert.strictEqual(h.size, 0);
var h2 = new P.SpatialHash(16); h2.insert('n', 1, 1); assert.strictEqual(h2.size, 1, 'new constructor works'); assert.strictEqual(P.SpatialHash(16).count(), 0, 'direct call also works');

// --- ChunkGrid ---
var g = new P.ChunkGrid(32);
var p1 = part('p1', 0, 0), p2 = part('p2', 8, 8), pFar = part('pFar', 500, 0);
g.rebuild([p1, p2, pFar]);
assert.strictEqual(g.chunkKeyFor(0, 0), '0,0');
var cc = g.chunkCoords(33, -1); assert.strictEqual(cc[0], 1); assert.strictEqual(cc[1], -1); assert.strictEqual(cc.cx, 1); assert.strictEqual(cc.cz, -1);
assert.strictEqual(g.getChunk(0, 0).parts.length, 2);
assert.strictEqual(g.getChunk(15, 0).parts[0], pFar);
var near = g.chunksNear({ x: 0, y: 0, z: 0 }, 10);
assert.strictEqual(near.parts.length, 2); assert(near.parts.indexOf(pFar) < 0, 'far chunk filtered by radius');
assert.strictEqual(near.chunks[0].key, '0,0'); assert.strictEqual(typeof near.chunks[0].distance, 'number');
assert.strictEqual(g.chunksNear(pos(500, 0), 10).parts[0], pFar);
assert.strictEqual(g.partsNear({ x: 0, z: 0 }, 10).length, 2);

// --- DynamicRes ---
P.DynamicRes.reset(); feed(25, 30);
assert(P.DynamicRes.scale < 1, '30x25ms scales down, got ' + P.DynamicRes.scale);
var low = P.DynamicRes.scale;
for (var w = 0; w < 10; w++) feed(8, 30);
assert(P.DynamicRes.scale > low && P.DynamicRes.scale <= 1, 'recovers bounded toward 1');
assert(Math.abs(P.DynamicRes.scale - 1) < 1e-9, 'fully recovers to 1');
P.DynamicRes.reset(); feed(16, 30); assert.strictEqual(P.DynamicRes.scale, 1, 'hold band 13..19ms');
P.DynamicRes.reset(); for (var w2 = 0; w2 < 60; w2++) feed(25, 30);
assert.strictEqual(P.DynamicRes.scale, P.settings.minRenderScale, 'clamped at minRenderScale');
P.DynamicRes.reset(); assert.strictEqual(P.DynamicRes.scale, 1);

// --- Sleep ---
var s1 = part('s1', 0, 0, { Anchored: false, Velocity: { x: 3, y: 4, z: 0 } });
assert.strictEqual(P.Sleep.step(s1, 0.6, 0.01), true);
assert.strictEqual(s1._sleeping, true); assert(P.Sleep.isSleeping(s1));
assert.deepStrictEqual([s1.Velocity.x, s1.Velocity.y, s1.Velocity.z], [0, 0, 0], 'velocity zeroed');
P.Sleep.wake(s1); assert.strictEqual(s1._sleeping, false); assert.strictEqual(P.Sleep.isSleeping(s1), false);
var s2 = part('s2', 0, 0, { Anchored: false, Velocity: { _args: null, set: function (x, y, z) { this._args = [x, y, z]; } } });
assert.strictEqual(P.Sleep.step(s2, 0.3, 0), false);
assert.strictEqual(P.Sleep.step(s2, 0.3, 0), true);
assert.deepStrictEqual(s2.Velocity._args, [0, 0, 0], 'set()-style velocity zeroed');
var s3 = part('s3', 0, 0, { Anchored: false });
P.Sleep.step(s3, 0.4, 0.01); P.Sleep.step(s3, 0.1, 5); // moving resets still-time
assert.strictEqual(P.Sleep.step(s3, 0.4, 0.01), false, 'still-time was reset by motion');
var s4 = part('s4', 0, 0, { Anchored: true });
assert.strictEqual(P.Sleep.step(s4, 1, 0), false, 'anchored parts do not sleep');
P.configure({ physicsSleep: false });
assert.strictEqual(P.Sleep.step(part('s5', 0, 0, { Anchored: false }), 1, 0), false, 'physicsSleep off');
P.resetSettings();

// --- PhysicsThrottle ---
var farSteps = 0, midSteps = 0;
for (var f = 0; f < 8; f++) { if (P.PhysicsThrottle.shouldStep('far1', f, 300)) farSteps++; if (P.PhysicsThrottle.shouldStep('far1', f, 150)) midSteps++; assert.strictEqual(P.PhysicsThrottle.shouldStep('n', f, 10), true); }
assert.strictEqual(farSteps, 2, 'far: every 4th of 8');
assert.strictEqual(midSteps, 4, 'mid: every 2nd of 8');
assert.strictEqual(P.PhysicsThrottle.shouldStep('far1', 3, 300), P.PhysicsThrottle.shouldStep('far1', 3, 300), 'deterministic');

// --- Stats ---
P.Stats.reset();
for (var i = 0; i < 100; i++) P.Stats.noteFrame(20);
assert(Math.abs(P.Stats.frameMsEMA - 20) < 1 && Math.abs(P.Stats.fps - 50) < 3, 'EMA/fps ~20ms/50fps');
var rep = P.Stats.report();
assert.strictEqual(rep.objects, 0); assert.strictEqual(rep.tierCounts.CULLED, 0); assert.strictEqual(P.Stats.lastReport, rep);
P.Stats.reset(); assert.strictEqual(P.Stats.fps, 0);

// --- applyToRenderer (fake renderer) ---
function entry(inst, cast) { return { mesh: { visible: true, castShadow: cast !== undefined ? cast : true }, instance: inst }; }
var eNear = entry(part('near', 0, 10, { CastShadow: true }), false);
var eShadowFar = entry(part('sf', 0, 80, { CastShadow: true }), true);
var eFar = entry(part('far', 0, 300, { CastShadow: true }), true);
var behind = entry(part('behind', 0, -150, { CastShadow: true }), true);
var dead = entry(part('dead', 0, 10, { _destroyed: true }), true);
var tierCalls = [];
var fake = { _meshes: new Map([['near', eNear], ['sf', eShadowFar], ['far', eFar], ['behind', behind], ['dead', dead]]), setTierLOD: function (e, t) { tierCalls.push(t); } };
var res = P.applyToRenderer(fake, { cameraPos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: 1 }, cosHalfFov: 0.5, frame: 0 });
assert.strictEqual(res.processed, 5);
assert.strictEqual(eNear.mesh.visible, true);
assert.strictEqual(eNear.mesh.castShadow, true, 'FULL within shadowDistance casts (wanted stored from instance)');
assert.strictEqual(eShadowFar.mesh.visible, true);
assert.strictEqual(eShadowFar.mesh.castShadow, false, 'NEAR beyond shadowDistance: no shadow');
assert.strictEqual(eFar.mesh.visible, false, 'far culled by distance');
assert.strictEqual(behind.mesh.visible, false, 'behind MID culled by frustum');
assert.strictEqual(behind.tier, 3); assert.strictEqual(behind._culledFrustum, true);
assert.strictEqual(eNear.tier, 0);
assert.strictEqual(dead.mesh.visible, false, 'destroyed hidden');
assert(res.visible >= 2 && res.culled >= 3);
assert.strictEqual(res.tierCounts.CULLED, res.tierCounts['3']);
assert(tierCalls.indexOf(3) >= 0, 'setTierLOD hook called');
assert.strictEqual(P.Stats.report().objects, 5);
// frustumCull off -> behind becomes visible MID
P.configure({ frustumCull: false });
P.applyToRenderer(fake, { cameraPos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: 1 }, cosHalfFov: 0.5 });
assert.strictEqual(behind.mesh.visible, true); assert.strictEqual(behind.tier, 2);
P.resetSettings();
// time-sliced: cullPerFrame=2 rotates through 5 entries
P.configure({ cullPerFrame: 2 });
var many = new Map(); for (var m = 0; m < 5; m++) many.set('m' + m, entry(part('m' + m, 0, 10)));
var fr2 = { _meshes: many };
assert.strictEqual(P.applyToRenderer(fr2, { cameraPos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: 1 }, cosHalfFov: 0.5 }).processed, 2);
assert.strictEqual(P.applyToRenderer(fr2, { cameraPos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: 1 }, cosHalfFov: 0.5 }).processed, 2);
assert.strictEqual(fr2._perfKeys.length, 5, 'keys snapshot cached on renderer');
P.resetSettings();
// defensive: null / empty / malformed entries never throw
assert.deepStrictEqual(P.applyToRenderer(null, {}).processed, 0);
assert.strictEqual(P.applyToRenderer({}, {}).processed, 0);
var bad = {}; Object.defineProperty(bad, 'instance', { get: function () { throw new Error('boom'); } });
var fr3 = { _meshes: new Map([['bad', bad], ['ok', entry(part('ok', 0, 10))]]) };
var res3 = P.applyToRenderer(fr3, { cameraPos: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: 1 }, cosHalfFov: 0.5 });
assert.strictEqual(res3.processed, 2); assert.strictEqual(res3.visible, 1);
// plain-object _meshes + onlyEntries
var fr4 = { _meshes: { a: entry(part('pa', 0, 10)) } };
assert.strictEqual(P.applyToRenderer(fr4, { cameraPos: { x: 0, y: 0, z: 0 } }).visible, 1);
var onlyE = entry(part('only', 0, 10));
assert.strictEqual(P.applyToRenderer(fr4, { cameraPos: { x: 0, y: 0, z: 0 }, onlyEntries: [onlyE] }).processed, 1);

// --- applyPixelRatio + memoryReport ---
P.DynamicRes.reset(); P.DynamicRes.scale = 0.8;
var captured = null;
var pr1 = P.applyPixelRatio({ setRenderScale: function (s) { captured = s; } });
assert(Math.abs(captured - 0.8) < 1e-9 && Math.abs(pr1 - 0.8) < 1e-9);
// setRenderScale uses scale*targetPixelRatio
P.configure({ targetPixelRatio: 0.5 });
P.applyPixelRatio({ setRenderScale: function (s) { captured = s; } });
assert(Math.abs(captured - 0.4) < 1e-9);
P.resetSettings(); P.DynamicRes.scale = 0.8;
var captured2 = null;
var pr2 = P.applyPixelRatio({ renderer: { getPixelRatio: function () { return 2; }, setPixelRatio: function (v) { captured2 = v; } } });
assert(Math.abs(captured2 - 1.0) < 1e-9 && Math.abs(pr2 - 1.0) < 1e-9, 'min(dpr,maxPixelRatio)*scale = 1.25*0.8');
P.DynamicRes.reset();
var mem = P.memoryReport();
assert.strictEqual(mem.budgetMB, 512);
assert(mem.heapUsedMB === null || typeof mem.heapUsedMB === 'number');
assert(mem.withinBudget === null || typeof mem.withinBudget === 'boolean');
assert(mem.note.indexOf('4GB') >= 0 && mem.note.indexOf('512') >= 0);

// --- configure validation + ordering clamp ---
var before = P.settings.renderDistance;
P.configure({ renderDistance: -5, lodNear: 0, chunkSize: NaN });
assert.strictEqual(P.settings.renderDistance, before, 'invalid numbers ignored');
P.configure({ lodNear: 200, lodMid: 110, renderDistance: 90 });
assert(P.settings.lodNear < P.settings.lodMid && P.settings.lodMid < P.settings.renderDistance, 'ordering auto-clamped: ' + JSON.stringify([P.settings.lodNear, P.settings.lodMid, P.settings.renderDistance]));
P.configure({ frustumCull: false }); assert.strictEqual(P.settings.frustumCull, false);
P.resetSettings();
assert.strictEqual(P.settings.renderDistance, 260); assert.strictEqual(P.settings.lodNear, 45);

console.log('perf.test.js: all tests passed');
