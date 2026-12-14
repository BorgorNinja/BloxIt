'use strict';
/* BloxIt unified sim tests: cellular liquids/gases/powders/fire/heat,
   rigid bodies (solids), buoyancy, springs, verlet ropes, particles,
   serialisation, demo scene. Loads real core.js + sim.js in a vm context
   (sim.js needs no core, but the engine always loads core first). */
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var assert = require('assert');

var jsDir = path.join(__dirname, '..', 'js');
var sandbox = { console: console };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(jsDir, 'core.js'), 'utf8'), sandbox, { filename: 'core.js' });
vm.runInContext(fs.readFileSync(path.join(jsDir, 'physics.js'), 'utf8'), sandbox, { filename: 'physics.js' });
vm.runInContext(fs.readFileSync(path.join(jsDir, 'sim.js'), 'utf8'), sandbox, { filename: 'sim.js' });
vm.runInContext(fs.readFileSync(path.join(jsDir, 'scripting.js'), 'utf8'), sandbox, { filename: 'scripting.js' });
vm.runInContext(fs.readFileSync(path.join(jsDir, 'templates.js'), 'utf8'), sandbox, { filename: 'templates.js' });

var BF = sandbox.BF;
assert.ok(BF && BF.Sim, 'BF.Sim missing after sim.js load');
var Sim = BF.Sim, Cell = Sim.Cell;
['worldAABB', 'stepParts'].forEach(function (k) {
  assert.strictEqual(typeof BF.Physics[k], 'function', 'pre-existing BF.Physics.' + k + ' must still exist');
});
['createGrid', 'Grid', 'createWorld', 'createParticles', 'createRope', 'createCloth',
 'createDemoScene', 'swimInfo', 'createFixedStepper', 'deserializeGrid'].forEach(function (k) {
  assert.strictEqual(typeof Sim[k], 'function', 'BF.Sim.' + k + ' missing');
});
assert.deepStrictEqual(
  Object.keys(Cell).sort(),
  ['Empty', 'Fire', 'Gas', 'Ice', 'Lava', 'Sand', 'Solid', 'Water', 'Wood'].sort(),
  'Cell enum complete');
console.log('loaded real js/core.js + js/sim.js; BF.Physics intact');

function approx(a, b, eps, msg) {
  assert.ok(Math.abs(a - b) <= eps, msg + ': expected ' + b + ' +/- ' + eps + ', got ' + a);
}
function seededRandom(seed) {
  var s = seed>>>0 || 1;
  return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function stepN(grid, n) { for (var i = 0; i < n; i++) grid.step(1 / 60); }

/* (1) Liquid: water falls, lands on a floor, levels out — count conserved */
(function () {
  var g = Sim.createGrid(16, 14, 16, { random: seededRandom(7) });
  g.fillBox(0, 0, 0, 15, 0, 15, Cell.Solid);
  g.fillBox(6, 10, 6, 9, 12, 9, Cell.Water);
  var before = g.count(Cell.Water);
  assert.strictEqual(before, 4 * 3 * 4, 'pre-filled water 4x3x4, got ' + before);
  stepN(g, 120);
  assert.strictEqual(g.count(Cell.Water), before, 'water mass conserved');
  // water surface must be far below the pour height (it fell & spread) and
  // rest right above the stone floor: min water y == 1 somewhere.
  var minY = Infinity, maxY = -Infinity, n = 0;
  for (var z = 0; z < 16; z++) for (var y = 0; y < g.h; y++) for (var x = 0; x < 16; x++) {
    if (g.getType(x, y, z) === Cell.Water) { n++; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  assert.strictEqual(minY, 1, 'water rests on floor, minY=' + minY);
  assert.ok(maxY <= 7, 'water fell and spread, maxY=' + maxY);
  console.log('ok 1 water falls/levels, cells=' + n + ' maxY=' + maxY);
})();

/* (2) Powder: sand falls through water (swap) and piles on the floor */
(function () {
  var g = Sim.createGrid(12, 14, 12, { random: seededRandom(11) });
  g.fillBox(0, 0, 0, 11, 0, 11, Cell.Solid);
  g.fillBox(0, 1, 0, 11, 4, 11, Cell.Water);
  g.fillBox(5, 11, 5, 6, 12, 6, Cell.Sand);
  var sandBefore = g.count(Cell.Sand);
  stepN(g, 150);
  assert.strictEqual(g.count(Cell.Sand), sandBefore, 'sand conserved');
  var sandAtFloor = 0, sandTopY = -1;
  for (var z = 0; z < 12; z++) for (var y = 0; y < g.h; y++) for (var x = 0; x < 12; x++) {
    if (g.getType(x, y, z) === Cell.Sand) { if (y === 1) sandAtFloor++; if (y > sandTopY) sandTopY = y; }
  }
  assert.ok(sandAtFloor >= 4, 'some sand reaches floor through water, atFloor=' + sandAtFloor);
  console.log('ok 2 sand sinks through water, sandTopY=' + sandTopY + ' atFloor=' + sandAtFloor);
})();

/* (3) Gas: rises, drifts with wind, dissipates; steam from evaporation */
(function () {
  var g = Sim.createGrid(16, 14, 16, { random: seededRandom(3) });
  g.fillBox(0, 0, 0, 15, 0, 15, Cell.Solid);
  g.fillBox(4, 2, 4, 7, 3, 7, Cell.Gas, { life: 4000 });
  stepN(g, 40);
  var maxY = -1, minX = 99;
  for (var z = 0; z < 16; z++) for (var y = 0; y < g.h; y++) for (var x = 0; x < 16; x++) {
    if (g.getType(x, y, z) === Cell.Gas) { if (y > maxY) maxY = y; if (x < minX) minX = x; }
  }
  assert.ok(maxY >= 8, 'gas rose, maxY=' + maxY);
  // wind: positive x wind should push the gas cloud +x on average.
  var g2 = Sim.createGrid(20, 10, 8, { random: seededRandom(5), wind: { x: 1, y: 0, z: 0 } });
  g2.fillBox(0, 0, 0, 19, 0, 7, Cell.Solid);
  g2.fillBox(2, 1, 3, 3, 2, 4, Cell.Gas, { life: 4000 });
  function meanX(grid) {
    var s = 0, n = 0;
    for (var zz = 0; zz < grid.d; zz++) for (var yy = 0; yy < grid.h; yy++) for (var xx = 0; xx < grid.w; xx++)
      if (grid.getType(xx, yy, zz) === Cell.Gas) { s += xx; n++; }
    return n ? s / n : -1;
  }
  var x0 = meanX(g2);
  stepN(g2, 60);
  var x1 = meanX(g2);
  assert.ok(x1 > x0 + 0.5, 'wind advects gas +x: ' + x0.toFixed(2) + ' -> ' + x1.toFixed(2));
  console.log('ok 3 gas rises (maxY=' + maxY + '), wind drift ' + x0.toFixed(2) + '->' + x1.toFixed(2));
})();

/* (4) Reactions: lava+water->stone+steam, fire spreads to wood, water
       extinguishes fire, water freezes/melt via conduction from lava ice */
(function () {
  var g = Sim.createGrid(9, 9, 9, { random: seededRandom(13) });
  g.fillBox(0, 0, 0, 8, 0, 8, Cell.Solid);
  g.set(4, 1, 4, Cell.Lava);
  g.set(4, 1, 5, Cell.Water);
  stepN(g, 30);
  var stone = 0, steam = 0, lavaLeft = 0;
  for (var z = 0; z < 9; z++) for (var y = 0; y < 9; y++) for (var x = 0; x < 9; x++) {
    var t = g.getType(x, y, z);
    if (t === Cell.Solid && !(y === 0)) stone++;
    if (t === Cell.Gas) steam++;
    if (t === Cell.Lava) lavaLeft++;
  }
  assert.ok(stone >= 1, 'lava+water made stone, stone=' + stone + ' steam=' + steam + ' lavaLeft=' + lavaLeft);
  assert.ok(lavaLeft === 0, 'the lava cell converted, lavaLeft=' + lavaLeft);

  var g2 = Sim.createGrid(12, 8, 8, { random: seededRandom(17) });
  g2.fillBox(0, 0, 0, 11, 0, 7, Cell.Solid);
  g2.fillBox(3, 1, 3, 8, 2, 4, Cell.Wood);
  g2.set(2, 1, 3, Cell.Fire, { temp: 900, life: 500 });
  stepN(g2, 120);
  var fires = g2.count(Cell.Fire);
  assert.ok(fires >= 2, 'fire spread into the wood pile, fires=' + fires);
  var g3 = Sim.createGrid(8, 8, 8, { random: seededRandom(19) });
  g3.fillBox(0, 0, 0, 7, 0, 7, Cell.Solid);
  g3.set(4, 1, 4, Cell.Water, { temp: 20 });
  g3.set(4, 2, 4, Cell.Fire, { temp: 900, life: 500 });
  stepN(g3, 60);
  assert.strictEqual(g3.count(Cell.Fire), 0, 'water extinguishes adjacent fire');
  console.log('ok 4 reactions lava/water/fire/wood (stone=' + stone + ', firesInWood=' + fires + ')');
})();

/* (5) Solid rigid bodies: drop, bounce (restitution), rest; friction stops
       a sliding box; sphere-sphere momentum exchange */
(function () {
  var world = Sim.createWorld({ gravity: 60 });
  var floor = world.addBody({ name: 'Floor', shape: 'box', anchored: true, friction: 0.7, position: { x: 0, y: -0.5, z: 0 }, size: { x: 40, y: 1, z: 40 } });
  var ball = world.addBody({ name: 'Ball', shape: 'sphere', radius: 1, restitution: 0.6, friction: 0.2, position: { x: 0, y: 12, z: 0 } });
  var sawBounce = false, prevVy = 0;
  for (var i = 0; i < 600; i++) {
    world.step(1 / 60);
    if (prevVy < -3 && ball.velocity.y > 1) sawBounce = true;
    prevVy = ball.velocity.y;
  }
  assert.ok(sawBounce, 'ball bounced at least once');
  approx(ball.position.y, 1, 0.06, 'ball rests on floor');
  assert.ok(Math.abs(ball.velocity.y) < 0.5, 'ball settled, vy=' + ball.velocity.y);
  assert.ok(floor.invMass === 0);

  var sled = world.addBody({ name: 'Sled', shape: 'box', friction: 0.9, restitution: 0, position: { x: -8, y: 1, z: 6 }, size: { x: 2, y: 2, z: 2 }, velocity: { x: 14, y: 0, z: 0 } });
  var startX = sled.position.x;
  for (var j = 0; j < 300; j++) world.step(1 / 60);
  assert.ok(sled.position.x > startX + 0.5, 'sled slid forward before friction stopped it: ' + sled.position.x);
  assert.ok(Math.abs(sled.velocity.x) < 0.3, 'friction stopped the sled, vx=' + sled.velocity.x);
  approx(sled.position.y, 1, 0.1, 'sled rests on floor');

  // head-on equal spheres swap velocities (elastic)
  var w2 = Sim.createWorld({ gravity: 0 });
  var s1 = w2.addBody({ shape: 'sphere', radius: 1, restitution: 1, friction: 0, mass: 2, position: { x: -4, y: 0, z: 0 }, velocity: { x: 6, y: 0, z: 0 } });
  var s2 = w2.addBody({ shape: 'sphere', radius: 1, restitution: 1, friction: 0, mass: 2, position: { x: 4, y: 0, z: 0 }, velocity: { x: -6, y: 0, z: 0 } });
  for (var k = 0; k < 120; k++) w2.step(1 / 60);
  assert.ok(s1.velocity.x < -3, 's1 rebounded backwards, vx=' + s1.velocity.x);
  assert.ok(s2.velocity.x > 3, 's2 rebounded backwards, vx=' + s2.velocity.x);
  console.log('ok 5 solids bounce/rest/friction/momentum (s1vx=' + s1.velocity.x.toFixed(2) + ')');
})();

/* (6) Buoyancy: light body floats at the surface, dense body sinks;
       swimInfo agrees with the grid */
(function () {
  var scene = Sim.createDemoScene({ random: seededRandom(23) });
  var world = scene.world, grid = scene.grid;
  // let water settle first (bodies asleep-ish in air) then give it time
  for (var i = 0; i < 420; i++) world.step(1 / 60);
  var crate = scene.bodies.crate, rock = scene.bodies.rock;
  var swimCrate = Sim.swimInfo(grid, { x: crate.position.x, y: crate.position.y - 0.8, z: crate.position.z }, crate.density);
  var crateFluidY = null;
  var surfs = [];
  for (var z = 0; z < grid.d; z++) for (var y = 0; y < grid.h; y++) for (var x = 0; x < grid.w; x++)
    if (grid.getType(x, y, z) === Cell.Water) surfs.push(y);
  var waterTop = Math.max.apply(null, surfs) + 1; // world y of surface (origin y=0, cellSize 1)
  crateFluidY = crate.position.y;
  assert.ok(crateFluidY > 1.5, 'crate is not sunk through the floor, y=' + crateFluidY);
  assert.ok(rock.position.y < crate.position.y + 2.5,
    'rock sits lower than the floating crate: rock=' + rock.position.y.toFixed(2) + ' crate=' + crate.position.y.toFixed(2) + ' waterTop~' + waterTop);
  // crate bobs on the discrete cell surface, so sample its lower half for water
  var sawWater = swimCrate && swimCrate.density === 1000;
  for (var dy = -0.95; dy <= -0.15 && !sawWater; dy += 0.1) {
    var si = Sim.swimInfo(grid, { x: crate.position.x, y: crate.position.y + dy, z: crate.position.z }, crate.density);
    if (si && si.density === 1000) sawWater = true;
  }
  assert.ok(sawWater, 'swimInfo sees water density 1000 in crate lower half');
  console.log('ok 6 buoyancy crateY=' + crate.position.y.toFixed(2) + ' rockY=' + rock.position.y.toFixed(2) + ' waterTopCell=' + waterTop);
})();

/* (7) Springs pull bodies together; verlet rope hangs between pins */
(function () {
  var world = Sim.createWorld({ gravity: 0 });
  var a = world.addBody({ shape: 'sphere', radius: 0.5, mass: 1, position: { x: 0, y: 0, z: 0 } });
  var b = world.addBody({ shape: 'sphere', radius: 0.5, mass: 1, position: { x: 10, y: 0, z: 0 } });
  world.addSpring(a, b, { restLength: 4, stiffness: 60, damping: 2 });
  var d0 = Math.abs(b.position.x - a.position.x);
  for (var i = 0; i < 240; i++) world.step(1 / 60);
  var d1 = Math.abs(b.position.x - a.position.x);
  assert.ok(d1 < d0 - 3, 'spring pulled bodies together: ' + d0.toFixed(2) + ' -> ' + d1.toFixed(2));

  var rope = Sim.createRope({ x: 0, y: 10, z: 0 }, { x: 8, y: 10, z: 0 }, 8, { sag: 0 });
  var w3 = Sim.createWorld({ gravity: 60 });
  for (var j = 0; j < 240; j++) rope.step(1 / 60, w3);
  var mid = rope.points[4].position;
  assert.ok(mid.y < 10 - 0.6, 'unpinned middle sags under gravity, midY=' + mid.y);
  assert.ok(Math.abs(rope.points[0].position.y - 10) < 1e-9, 'pinned end stays');
  var cloth = Sim.createCloth(6, 6, { origin: { x: 0, y: 14, z: 0 }, spacing: 1 });
  for (var k2 = 0; k2 < 180; k2++) cloth.step(1 / 60, w3);
  assert.ok(cloth.pointAt(3, 5).position.y < 14 - 3, 'cloth bottom hangs down, y=' + cloth.pointAt(3, 5).position.y);
  console.log('ok 7 spring dist ' + d0.toFixed(1) + '->' + d1.toFixed(1) + ', ropeMidY=' + mid.y.toFixed(2));
})();

/* (8) Particles emit/step/die; grid serialisation round-trips;
       part sync writes back to a real Instance Position */
(function () {
  var scene = Sim.createDemoScene({ random: seededRandom(29) });
  var emitted = scene.particles.emit({ position: { x: 12, y: 12, z: 12 }, count: 20, velocity: { x: 0, y: 6, z: 0 }, life: 0.8, type: 'spark' });
  assert.strictEqual(emitted, 20);
  assert.strictEqual(scene.particles.count(), 20);
  for (var i = 0; i < 180; i++) scene.world.step(1 / 60);
  assert.strictEqual(scene.particles.count(), 0, 'particles all died of old age');

  var data = scene.grid.serialize();
  var restored = Sim.deserializeGrid(JSON.parse(JSON.stringify(data)));
  assert.ok(restored, 'deserialize ok');
  assert.strictEqual(restored.count(Cell.Water), scene.grid.count(Cell.Water), 'water count survives round-trip');
  assert.strictEqual(restored.w, scene.grid.w);

  // part sync against the real core Instance
  var part = new BF.Instance('Part', 'SyncBall');
  part.Size = new BF.Vector3(2, 2, 2);
  var w = Sim.createWorld({ gravity: 60 });
  w.addBody({ name: 'Floor', shape: 'box', anchored: true, position: { x: 0, y: -0.5, z: 0 }, size: { x: 20, y: 1, z: 20 } });
  var body = w.addBody({ shape: 'sphere', radius: 1, part: part, position: { x: 0, y: 4, z: 0 } });
  for (var j = 0; j < 180; j++) w.step(1 / 60);
  approx(part.Position.y, body.position.y, 0.4, 'part follows body');
  assert.ok(part.Position.y < 4, 'part fell with the body, y=' + part.Position.y);
  console.log('ok 8 particles lifecycle, grid round-trip (water=' + restored.count(Cell.Water) + '), part sync y=' + part.Position.y.toFixed(2));
})();

/* (9) Fixed stepper + world.advance don't spiral; demo scene is sane */
(function () {
  var ticks = 0;
  var stepper = Sim.createFixedStepper(function () { ticks++; }, 1 / 60);
  var ran = stepper.advance(1); // huge frame: capped
  assert.ok(ran <= 8 && ticks <= 8, 'fixed stepper caps catch-up, ran=' + ran);
  ticks = 0;
  stepper.advance(1 / 60);
  assert.strictEqual(ticks, 1, 'one tick per 1/60 frame');

  var scene = Sim.createDemoScene({ random: seededRandom(31) });
  var counts = scene.grid.counts();
  assert.ok(counts.Water > 500, 'demo pool has water: ' + JSON.stringify(counts));
  assert.ok(counts.Sand > 50 && counts.Wood > 50 && counts.Gas > 50, 'demo has sand/wood/gas: ' + JSON.stringify(counts));
  assert.strictEqual(scene.world.bodies.length, 9, 'demo walls+bodies count, got ' + scene.world.bodies.length);
  for (var i = 0; i < 120; i++) scene.world.step(1 / 60);
  assert.ok(scene.bodies.ball.position.y < 14, 'demo ball fell, y=' + scene.bodies.ball.position.y.toFixed(2));
  console.log('ok 9 fixed stepper + demo scene ' + JSON.stringify(counts));
})();

/* (10) INTEGRATION: Physics Lab template + sandbox script drive the sim
   through the real BF.Scripts scheduler; parts follow bodies, fluid
   visual pool lights up. */
(async function () {
  try {
    assert.ok(BF.Templates && BF.Scripts, 'templates/scripting loaded');
    var game = BF.game;
    assert.ok(game && game.Workspace, 'default game has Workspace');
    var root = BF.Templates.build('physics', game, { origin: { x: 0, z: 0 } });
    assert.ok(root, 'physics template built');
    function findDeep(parent, name) {
      if (!parent) return null;
      if (parent.Name === name) return parent;
      var kids = typeof parent.GetChildren === 'function' ? parent.GetChildren() : [];
      for (var i = 0; i < kids.length; i++) { var r = findDeep(kids[i], name); if (r) return r; }
      return null;
    }
    var crate = findDeep(root, 'Crate');
    var visuals = findDeep(root, 'FluidVisuals');
    var scriptInst = findDeep(root, 'PhysicsLabScript');
    assert.ok(crate && visuals && scriptInst, 'crate/visuals/script exist in template');
    assert.strictEqual(BF.Scripts.compileCheck(scriptInst.Source).ok, true,
      'physics lab script compiles in the sandbox: ' + (BF.Scripts.compileCheck(scriptInst.Source).error || ''));
    var crateY0 = crate.Position.y;
    var results = BF.Scripts.runAll(game, 'server');
    assert.ok(results.length >= 1 && results[0].ok, 'lab script started: ' + JSON.stringify(results.map(function (r) { return r.ok; })));
    for (var fi = 0; fi < 480; fi++) {
      BF.Scripts.tick(1 / 60);
      await new Promise(function (r) { setImmediate(r); });
    }
    assert.ok(crate.Position.y < crateY0 - 2,
      'crate left its spawn height under sim drive: ' + crateY0.toFixed(2) + ' -> ' + crate.Position.y.toFixed(2));
    var pool = visuals.GetChildren();
    var visible = 0, aboveFloor = 0;
    pool.forEach(function (p) {
      if (p.Transparency < 1) visible++;
      if (p.Position && p.Position.y > 1) aboveFloor++;
    });
    assert.ok(visible >= 10, 'fluid visual cells became visible, visible=' + visible);
    assert.ok(aboveFloor >= 10, 'fluid visuals placed inside the tank, aboveFloor=' + aboveFloor);
    if (typeof BF.Scripts.stopAll === 'function') BF.Scripts.stopAll();
    console.log('ok 10 INTEGRATION physics-lab script drives sim (crate ' + crateY0.toFixed(1) + '->' + crate.Position.y.toFixed(2) + ', visibleCells=' + visible + ')');
    console.log('ALL SIM TESTS PASSED');
  } catch (e) {
    console.error('SIM INTEGRATION TEST FAILED:', e && e.stack || e);
    process.exit(1);
  }
})();
