'use strict';
/* Facial-expression tests (headless, synthetic UV-morph asset). */
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var assert = require('assert');

var root = path.join(__dirname, '..');
var sandbox = { console: console };
vm.createContext(sandbox);
['core.js', 'expression.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f), 'utf8'), sandbox, { filename: f });
});
var E = sandbox.BF.Expressions;
assert.ok(E && E.create, 'BF.Expressions loaded');
console.log('loaded expression.js headless');

function morph(en) { return { name: en, en: en, type: 3, uv: [{ v: 1, du: 0.25, dv: 0 }] }; }
var asset = { morphs: [
  morph('Shocked'), morph('Bored'), morph('Blink'), morph('Blink2'), morph('Dissappoint'),
  morph('O_O'), morph('Star'), morph('Swirl'), morph('>_<'), morph('Relief'), morph('Sad'),
  morph('Sad2'), morph('Amazed'), morph('Anger'), morph('Determined'), morph('Neutral'),
  morph('Neutral2'), morph('Smile'), morph('Smile2'), morph('Happy'), morph('Pain'), morph('O')
] };
function idx(name) { return E.findMorph(asset, name); }

/* (1) table + selection */
(function () {
  assert.ok(E.names().indexOf('cry') >= 0 && E.names().indexOf('happy') >= 0, 'emotion names');
  assert.strictEqual(E.pick({ clip: 'idle', grounded: true }), 'neutral');
  assert.strictEqual(E.pick({ clip: 'walk', speed: 8, grounded: true }), 'happy');
  assert.strictEqual(E.pick({ clip: 'run', speed: 22, grounded: true }), 'excited');
  assert.strictEqual(E.pick({ clip: 'jump', jumping: true }), 'happy');
  assert.strictEqual(E.pick({ landing: true }), 'surprised');
  assert.strictEqual(E.pick({ falling: true, y: -3 }), 'cry');
  assert.strictEqual(E.pick({ y: -2, grounded: false }), 'cry');
  assert.strictEqual(E.pick({ y: 0, grounded: true }), 'neutral', 'standing feet at 0 is NOT falling');
  assert.strictEqual(E.pick({ dead: true }), 'cry');
  assert.strictEqual(E.pick({ dancing: true }), 'excited');
  console.log('ok 1 emotion picker (idle/happy/excited/happy-land/cry)');
})();

/* (2) morph resolution + weights + crossfade */
(function () {
  var happy = E.morphs(asset, 'happy');
  assert.strictEqual(happy.length, 3, 'eyes + brows + mouth');
  assert.strictEqual(happy[0].index, idx('>_<'));
  assert.strictEqual(happy[1].index, idx('Relief'));
  assert.strictEqual(happy[2].index, idx('Smile'));
  var cry = E.morphs(asset, 'cry');
  assert.ok(cry.some(function (m) { return m.name === 'Pain'; }), 'cry mouth = Pain');
  assert.ok(cry.some(function (m) { return m.name === 'Sad'; }), 'cry brows = Sad');
  var instant = E.create(asset);
  instant.update(0.016, { clip: 'jump', jumping: true });
  var wi = instant.weights();
  assert.ok(wi.some(function (w) { return w.index === idx('Smile') && w.weight === 1; }), 'default expression is instant');
  assert.ok(!wi.some(function (w) { return w.index === idx('Neutral'); }), 'no lingering neutral morph');
  var e = E.create(asset, { fade: 0.2 });
  var w0 = e.weights();
  assert.ok(w0.some(function (w) { return w.index === idx('Neutral') && w.weight === 1; }), 'starts neutral');
  e.update(0.1, { clip: 'jump', jumping: true });
  assert.strictEqual(e.name, 'happy');
  var w1 = e.weights();
  assert.ok(w1.some(function (w) { return w.index === idx('Smile') && w.weight > 0 && w.weight < 1; }), 'crossfading mouth');
  assert.ok(w1.some(function (w) { return w.index === idx('Neutral') && w.weight > 0; }), 'old morph still fading');
  e.update(0.15, { clip: 'jump', jumping: true });
  var w2 = e.weights();
  assert.ok(w2.some(function (w) { return w.index === idx('Smile') && w.weight === 1; }), 'crossfade complete');
  e.tickBlink(0.05);
  assert.ok(e.weights().some(function (w) { return w.index === idx('Blink') && w.weight === 1; }), 'blink overlay');
  e.tickBlink(1.0);
  assert.ok(!e.weights().some(function (w) { return w.index === idx('Blink'); }), 'blink clears');
  e.update(0.2, { falling: true, y: -2 });
  assert.strictEqual(e.name, 'cry');
  console.log('ok 2 morph resolution + crossfade + blink');
})();

/* (3) unknown morphs degrade gracefully */
(function () {
  var bare = { morphs: [] };
  assert.deepStrictEqual(E.morphs(bare, 'happy').length, 0, 'no morphs → empty');
  var e = E.create(bare);
  assert.strictEqual(e.name, 'neutral');
  assert.strictEqual(e.set('not-an-emotion'), false);
  assert.strictEqual(e.set('happy'), true);
  assert.strictEqual(e.weights().length, 0, 'no morphs → no weights');
  console.log('ok 3 graceful fallback when asset has no matching morphs');
})();

console.log('ALL EXPRESSION TESTS PASSED');
