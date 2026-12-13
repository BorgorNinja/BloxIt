'use strict';
/*
 * BloxIt block-coding tests (Node, no DOM).
 * Loads the real js/core.js (with a minimal BF stub fallback, in the style
 * of tests/scripting.test.js) plus js/scripting.js and js/blocks.js into
 * the global scope, then exercises BF.Blocks.generateCode / BLOCK_DEFS /
 * presets and compiles every preset with BF.Scripts.compileCheck.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const rootDir = path.join(__dirname, '..');

function installStubBF() {
  global.BF = global.BF || {};
  const BF = global.BF;
  class Signal {
    constructor() { this._listeners = []; }
    Connect(fn) { const e = { fn }; this._listeners.push(e); return { disconnect: () => {} }; }
    fire() { for (const e of this._listeners.slice()) e.fn(); }
  }
  class Vector3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } clone() { return new Vector3(this.x, this.y, this.z); } }
  class Color3 { constructor(r = 0, g = 0, b = 0) { this.r = r; this.g = g; this.b = b; } }
  Color3.fromRGB = (r, g, b) => new Color3(r / 255, g / 255, b / 255);
  class UDim2 { constructor(xs = 0, xo = 0, ys = 0, yo = 0) { this.xs = xs; this.xo = xo; this.ys = ys; this.yo = yo; } }
  UDim2.fromScale = (x, y) => new UDim2(x, 0, y, 0);
  class CFrame { constructor(position, yaw = 0, pitch = 0, roll = 0) { this.position = position || new Vector3(); this.yaw = yaw; this.pitch = pitch; this.roll = roll; } }
  CFrame.new = (p, yaw, pitch, roll) => new CFrame(p, yaw, pitch, roll);
  let nextId = 1;
  class Inst {
    constructor(className) {
      this.ClassName = className; this.Name = className; this._id = nextId++;
      this.Parent = null; this.children = []; this.Source = ''; this.Disabled = false;
      this.Position = new Vector3(); this.CFrame = new CFrame(); this.Velocity = new Vector3();
      this.Touched = new Signal(); this.MouseClick = new Signal();
    }
    GetChildren() { return this.children.slice(); }
    GetDescendants() { const out = []; const walk = (n) => { for (const c of n.children) { out.push(c); walk(c); } }; walk(this); return out; }
    FindFirstChild(name) { return this.children.find((c) => c.Name === name) || null; }
    IsA(cls) { return this.ClassName === cls; }
    Destroy() { this.Parent = null; }
  }
  BF.Signal = Signal; BF.Vector3 = Vector3; BF.CFrame = CFrame; BF.Color3 = Color3; BF.UDim2 = UDim2;
  BF.Instance = { new(className, parent) { const i = new Inst(className); if (parent) { i.Parent = parent; parent.children.push(i); } return i; } };
  BF.game = { Workspace: new Inst('Workspace'), StarterGui: new Inst('StarterGui') };
  return BF.game;
}

global.BF = global.BF || {};
const corePath = path.join(rootDir, 'js', 'core.js');
let usedStub = false;
if (fs.existsSync(corePath)) {
  vm.runInThisContext(fs.readFileSync(corePath, 'utf8'), { filename: corePath });
} else {
  installStubBF();
  usedStub = true;
}
const scriptingPath = path.join(rootDir, 'js', 'scripting.js');
assert.ok(fs.existsSync(scriptingPath), 'js/scripting.js must exist');
vm.runInThisContext(fs.readFileSync(scriptingPath, 'utf8'), { filename: scriptingPath });

const blocksPath = path.join(rootDir, 'js', 'blocks.js');
assert.ok(fs.existsSync(blocksPath), 'js/blocks.js must exist');
vm.runInThisContext(fs.readFileSync(blocksPath, 'utf8'), { filename: blocksPath });

const BF = global.BF;
assert.ok(BF.Blocks, 'BF.Blocks must be defined by blocks.js');
assert.ok(BF.Scripts && typeof BF.Scripts.compileCheck === 'function', 'BF.Scripts.compileCheck must be available');

function blk(type, params) { return { type, params: params || {} }; }
function compileOk(code, label) {
  const check = BF.Scripts.compileCheck(code);
  assert.strictEqual(check.ok, true, label + ' must compile: ' + (check.error && check.error.message) + '\n---\n' + code);
  return check;
}
function braceCounts(code) {
  let open = 0, close = 0;
  for (const ch of code) { if (ch === '{') open++; else if (ch === '}') close++; }
  return { open, close };
}

function main() {
  console.log(usedStub ? 'core.js not found; using minimal BF stub' : 'loaded real js/core.js');

  /* --- BLOCK_DEFS shape --- */
  const defs = BF.Blocks.BLOCK_DEFS;
  assert.ok(Array.isArray(defs), 'BLOCK_DEFS is an array');
  const byType = {};
  defs.forEach((d) => { byType[d.type] = d; });
  for (const t of ['start', 'clicked', 'touched', 'forever', 'repeat', 'endLoop', 'wait', 'move', 'spin', 'bounce', 'say', 'setColor', 'grow', 'rainbow']) {
    assert.ok(byType[t], 'missing block def ' + t);
  }
  assert.strictEqual(byType.start.label, '▶ When game starts');
  assert.strictEqual(byType.clicked.label, '👆 When clicked');
  assert.strictEqual(byType.touched.label, '💥 When touched by player');
  assert.strictEqual(byType.start.category, 'Events');
  assert.strictEqual(byType.start.hat, true);
  assert.strictEqual(byType.clicked.hat, true);
  assert.strictEqual(byType.touched.hat, true);
  assert.strictEqual(byType.forever.loopStart, true);
  assert.strictEqual(byType.repeat.loopStart, true);
  assert.strictEqual(byType.forever.label, '♾️ Forever');
  assert.strictEqual(byType.repeat.label, '🔁 Repeat {times} times');
  assert.strictEqual(byType.endLoop.label, 'End');
  assert.strictEqual(byType.endLoop.category, 'Control');
  assert.deepStrictEqual(byType.repeat.params, [{ key: 'times', label: 'times', kind: 'number', def: 3 }]);
  assert.deepStrictEqual(byType.wait.params, [{ key: 'sec', label: 'sec', kind: 'number', def: 0.5 }]);
  assert.strictEqual(byType.move.category, 'Motion');
  assert.deepStrictEqual(byType.move.params.map((p) => [p.key, p.label, p.kind, p.def]),
    [['dx', 'X', 'number', 0], ['dy', 'Y', 'number', 2], ['dz', 'Z', 'number', 0]]);
  assert.deepStrictEqual(byType.spin.params, [{ key: 'deg', label: 'deg', kind: 'number', def: 15 }]);
  assert.deepStrictEqual(byType.bounce.params, [{ key: 'power', label: 'power', kind: 'number', def: 45 }]);
  assert.strictEqual(byType.say.category, 'Looks');
  assert.deepStrictEqual(byType.say.params, [{ key: 'text', label: 'text', kind: 'text', def: 'Hello!' }]);
  assert.deepStrictEqual(byType.setColor.params, [{ key: 'color', label: 'colour', kind: 'color', def: '#ff4040' }]);
  assert.deepStrictEqual(byType.grow.params, [{ key: 'factor', label: 'factor', kind: 'number', def: 1.2 }]);
  assert.strictEqual(byType.rainbow.category, 'Fun');
  assert.deepStrictEqual(byType.rainbow.params, []);
  console.log('PASS BLOCK_DEFS shape');

  /* --- Node safety: init without DOM returns false, pure APIs still work --- */
  assert.strictEqual(typeof document, 'undefined', 'this test runs without a DOM');
  assert.strictEqual(BF.Blocks.init(null), false, 'Blocks.init returns false without document');
  assert.strictEqual(BF.Blocks.isOpen(), false, 'Blocks.isOpen() false in Node');
  console.log('PASS Node guard (init returns false, pure APIs defined)');

  /* --- say escaping + wait --- */
  const code1 = BF.Blocks.generateCode([blk('start'), blk('say', { text: 'Hello "World"' }), blk('wait', { sec: 0.5 })]);
  assert.ok(code1.startsWith('// Made with BloxIt Block Coding 🧱\nvar part = script.Parent;'), 'header line 1+2');
  assert.ok(code1.includes("if (!part || !part.Position) { print('[Blocks] Attach these blocks to a Part!'); }"), 'part guard line');
  assert.ok(code1.includes('else {'), 'else block opens');
  assert.ok(code1.includes('print("Hello \\"World\\"")'), 'say text is JSON-escaped: ' + code1);
  assert.ok(code1.includes('await wait(0.5);'), 'wait sec emitted');
  compileOk(code1, 'say+wait');
  console.log('PASS say escaping + wait');

  /* --- forever wrapping --- */
  const code2 = BF.Blocks.generateCode([
    blk('start'), blk('forever'), blk('move', { dx: 1, dy: 2, dz: 3 }), blk('wait', { sec: 0.5 }), blk('endLoop')
  ]);
  assert.ok(code2.includes('while (true) {'), 'forever emits while(true)');
  assert.ok(code2.includes('await wait(0.03);'), 'forever emits anti-busyloop wait');
  assert.ok(code2.indexOf('while (true) {') < code2.indexOf('await wait(0.03);'), 'while(true) precedes await wait(0.03)');
  assert.ok(code2.includes('part.Position = new Vector3(part.Position.x + (1), part.Position.y + (2), part.Position.z + (3));'), 'move line');
  const bc2 = braceCounts(code2);
  assert.strictEqual(bc2.open, bc2.close, 'forever code braces balanced');
  compileOk(code2, 'forever wrapping');
  console.log('PASS forever wrapping (balanced braces, wait before body)');

  /* --- clicked wrapper + rainbow inside nested repeat --- */
  const code3 = BF.Blocks.generateCode([
    blk('clicked'), blk('repeat', { times: 2 }), blk('repeat', { times: 3 }), blk('rainbow'), blk('endLoop'), blk('endLoop')
  ]);
  assert.ok(code3.includes("var det = part.FindFirstChild ? part.FindFirstChild('ClickDetector') : null;"), 'clicked det lookup line');
  assert.ok(code3.includes("if (!det) { det = Instance.new('ClickDetector', part); }"), 'clicked det create line');
  assert.ok(code3.includes('det.MouseClick.Connect(async function (player) {'), 'clicked wrapper');
  assert.ok(code3.includes('__rep0'), 'outer repeat counter __rep0');
  assert.ok(code3.includes('__rep1'), 'inner repeat counter __rep1');
  assert.ok(code3.includes('var __rainbow = [[255,80,80],[255,170,40],[255,230,60],[70,200,90],[60,140,255],[170,90,255]]; var __rainbowI = 0;'), 'rainbow vars line');
  assert.ok(code3.indexOf('var __rainbow =') < code3.indexOf('for (var __rep0'), 'rainbow vars emitted at start of body');
  assert.ok(code3.includes('var __rc = __rainbow[__rainbowI % __rainbow.length]; __rainbowI++; part.Color = Color3.fromRGB(__rc[0], __rc[1], __rc[2]);'), 'rainbow action line');
  compileOk(code3, 'clicked + nested repeat + rainbow');
  console.log('PASS clicked wrapper + nested repeat counters + rainbow');

  /* --- touched wrapper --- */
  const code4 = BF.Blocks.generateCode([blk('touched'), blk('bounce', { power: 45 })]);
  assert.ok(code4.includes('part.Touched.Connect(async function (hit) {'), 'touched wrapper');
  assert.ok(code4.includes('part.Anchored = false; var __v = part.Velocity || new Vector3(0, 0, 0); part.Velocity = new Vector3(__v.x || 0, 45, __v.z || 0);'), 'bounce line');
  compileOk(code4, 'touched+bounce');
  console.log('PASS touched wrapper');

  /* --- presets compile --- */
  const presets = BF.Blocks.presets();
  const names = presets.map((p) => p.name);
  for (const n of ['Bouncy Block', 'Rainbow Spinner', 'Party Click', 'Moving Lift']) {
    assert.ok(names.includes(n), 'missing preset ' + n);
  }
  for (const pr of presets) {
    const code = BF.Blocks.generateCode(pr.blocks);
    compileOk(code, 'preset ' + pr.name);
    const bc = braceCounts(code);
    assert.strictEqual(bc.open, bc.close, 'preset ' + pr.name + ' braces balanced');
  }
  const rainbowSpinner = presets.find((p) => p.name === 'Rainbow Spinner');
  assert.deepStrictEqual(rainbowSpinner.blocks.map((b) => b.type), ['start', 'forever', 'rainbow', 'spin', 'wait', 'endLoop']);
  const movingLift = presets.find((p) => p.name === 'Moving Lift');
  assert.ok(movingLift.blocks.some((b) => b.type === 'move' && b.params.dz === 4), 'Moving Lift moves +z');
  assert.ok(movingLift.blocks.some((b) => b.type === 'move' && b.params.dz === -4), 'Moving Lift moves -z');
  console.log('PASS all ' + presets.length + ' presets compile via BF.Scripts.compileCheck');

  /* --- unmatched endLoop emits no stray } --- */
  const code5 = BF.Blocks.generateCode([blk('start'), blk('endLoop'), blk('say', { text: 'hi' }), blk('endLoop')]);
  const bc5 = braceCounts(code5);
  assert.strictEqual(bc5.open, bc5.close, 'unmatched endLoop: braces balanced');
  compileOk(code5, 'unmatched endLoop');
  console.log('PASS unmatched endLoop (no stray })');

  /* --- empty blocks compile --- */
  const code6 = BF.Blocks.generateCode([]);
  assert.ok(code6.includes("print('Add some blocks below! 🧱');"), 'empty body hint emitted');
  compileOk(code6, 'empty []');
  console.log('PASS empty [] compiles');

  /* --- sanitisation extras --- */
  const code7 = BF.Blocks.generateCode([
    blk('start'),
    blk('repeat', { times: 999 }), blk('say', { text: 'x'.repeat(200) }), blk('endLoop'),
    blk('repeat', { times: 'banana' }), blk('spin', { deg: 15 }), blk('endLoop'),
    blk('setColor', { color: 'not-a-colour' }),
    blk('grow', { factor: 99 }),
    blk('wait', { sec: 999 })
  ]);
  assert.ok(code7.includes('< 100;'), 'repeat times clamped to 100');
  assert.ok(code7.includes('< 3;'), 'repeat NaN times -> 3');
  assert.ok(code7.includes('__cf.yaw + 0.2618'), 'spin 15deg -> 0.2618 rad');
  assert.ok(code7.includes('part.Color = Color3.fromRGB(255, 64, 64);'), 'invalid colour -> 255,64,64');
  assert.ok(code7.includes('part.Size.x * 5)'), 'grow factor clamped to 5');
  assert.ok(code7.includes('await wait(30);'), 'wait sec clamped to 30');
  assert.ok(code7.includes('print("' + 'x'.repeat(120) + '")'), 'say text sliced to 120 chars');
  assert.ok(!code7.includes('x'.repeat(121)), 'say text longer than 120 chars is truncated');
  compileOk(code7, 'sanitisation');
  console.log('PASS sanitisation (clamps, colour fallback, say slice, spin rad)');

  /* --- unclosed loops are auto-closed --- */
  const code8 = BF.Blocks.generateCode([blk('start'), blk('forever'), blk('repeat', { times: 2 }), blk('say', { text: 'looping' })]);
  const bc8 = braceCounts(code8);
  assert.strictEqual(bc8.open, bc8.close, 'unclosed loops auto-closed: braces balanced');
  compileOk(code8, 'auto-close');
  console.log('PASS unclosed loops auto-closed');

  console.log('ALL PASS');
}

try {
  main();
} catch (err) {
  console.error('FAIL', err && err.stack ? err.stack : err);
  process.exit(1);
}
