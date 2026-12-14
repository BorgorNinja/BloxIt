'use strict';
/*
 * BloxIt templates tests (Node, no DOM).
 * Loads js/core.js if present, then js/templates.js, and exercises
 * BF.Templates against a fresh DataModel. If core.js is absent yet,
 * installs a minimal spec-shaped stub BF (Vector3/Color3/CFrame/
 * Instance.new/DataModel/SavePlace/LoadPlace) so this suite passes
 * standalone, mirroring scripting.test.js / physics.test.js.
 */
const fs = require('fs');
const assert = require('assert');
const path = require('path');

function installStubBF() {
  const BF = {};
  function Vector3(x, y, z) {
    if (!(this instanceof Vector3)) return new Vector3(x, y, z);
    this.x = +x || 0; this.y = +y || 0; this.z = +z || 0;
  }
  function Color3(r, g, b) { this.r = r; this.g = g; this.b = b; }
  Color3.fromRGB = function (r, g, b) { return new Color3(r, g, b); };
  function CFrame(pos, yaw, pitch, roll) {
    this.Position = pos || new Vector3(0, 0, 0);
    this.yaw = yaw || 0; this.pitch = pitch || 0; this.roll = roll || 0;
  }
  CFrame.new = function (pos, yaw, pitch, roll) { return new CFrame(pos, yaw, pitch, roll); };
  function makeEvent() {
    const e = { _h: [], Connect(fn) { e._h.push(fn); return { Disconnect() {} }; },
      Fire(...a) { e._h.slice().forEach((f) => f.apply(null, a)); } };
    return e;
  }
  const HIER = {
    Folder: ['Folder', 'Instance'], Model: ['Model', 'Instance'], DataModel: ['DataModel', 'Instance'],
    Part: ['Part', 'Instance'], WedgePart: ['WedgePart', 'Part', 'Instance'],
    SpawnLocation: ['SpawnLocation', 'Part', 'Instance'],
    Script: ['Script', 'Instance'], LocalScript: ['LocalScript', 'Script', 'Instance'],
    ClickDetector: ['ClickDetector', 'Instance'], ScreenGui: ['ScreenGui', 'Instance'],
    TextButton: ['TextButton', 'Instance'], TextLabel: ['TextLabel', 'Instance'],
    Humanoid: ['Humanoid', 'Instance']
  };
  function InstanceNew(className, parent) {
    if (!HIER[className]) throw new Error('Unknown class ' + className);
    const inst = {
      ClassName: className, Name: className, Parent: null, _children: [],
      Size: new Vector3(4, 1, 2), Color: Color3.fromRGB(163, 162, 165),
      Material: 'Plastic', Shape: 'Block', Anchored: false, CanCollide: true,
      Transparency: 0, Velocity: new Vector3(0, 0, 0),
      _pos: new Vector3(0, 0, 0), _cf: new CFrame(new Vector3(0, 0, 0), 0, 0, 0)
    };
    Object.defineProperty(inst, 'Position', {
      get() { return this._pos; },
      set(v) { this._pos = v; if (this._cf) this._cf.Position = v; },
      enumerable: true, configurable: true
    });
    Object.defineProperty(inst, 'CFrame', {
      get() { return this._cf; },
      set(v) { this._cf = v; if (v && v.Position) this._pos = v.Position; },
      enumerable: true, configurable: true
    });
    inst.GetChildren = function () { return this._children.slice(); };
    inst.IsA = function (cls) { return HIER[className].indexOf(cls) >= 0; };
    inst.Destroy = function () {
      if (this.Parent && this.Parent._children) {
        const i = this.Parent._children.indexOf(this);
        if (i >= 0) this.Parent._children.splice(i, 1);
      }
      this.Parent = null;
    };
    if (HIER[className].indexOf('Part') >= 0) inst.Touched = makeEvent();
    if (className === 'ClickDetector') inst.MouseClick = makeEvent();
    if (className === 'TextButton') { inst.MouseButton1Click = makeEvent(); inst.MouseClick = makeEvent(); }
    if (className === 'Script' || className === 'LocalScript') { inst.Source = ''; inst.Disabled = false; }
    if (className === 'TextButton' || className === 'TextLabel') inst.Text = '';
    if (className === 'Humanoid') {
      inst.Health = 100; inst.MaxHealth = 100;
      inst.TakeDamage = function (d) { this.Health = Math.max(0, this.Health - d); };
    }
    if (parent) { inst.Parent = parent; parent._children.push(inst); }
    return inst;
  }
  BF.Vector3 = Vector3; BF.Color3 = Color3; BF.CFrame = CFrame;
  BF.Instance = { new: InstanceNew };
  BF.DataModel = { new() {
    const dm = InstanceNew('DataModel'); dm.Name = 'DataModel';
    for (const n of ['Workspace', 'StarterGui', 'ServerScriptService']) {
      const s = InstanceNew('Folder', dm); s.Name = n; dm[n] = s;
    }
    return dm;
  } };
  function ser(inst) {
    return { class: inst.ClassName, name: inst.Name, source: inst.Source, text: inst.Text,
      size: inst.Size ? [inst.Size.x, inst.Size.y, inst.Size.z] : null,
      position: inst.Position ? [inst.Position.x, inst.Position.y, inst.Position.z] : null,
      color: inst.Color ? [inst.Color.r, inst.Color.g, inst.Color.b] : null,
      material: inst.Material, shape: inst.Shape, anchored: inst.Anchored,
      canCollide: inst.CanCollide, transparency: inst.Transparency,
      children: inst.GetChildren().map(ser) };
  }
  function deser(node, parent) {
    const inst = InstanceNew(node.class, parent);
    if (node.name) inst.Name = node.name;
    if (node.size) inst.Size = new Vector3(...node.size);
    if (node.position) inst.Position = new Vector3(...node.position);
    if (node.color) inst.Color = Color3.fromRGB(...node.color);
    if (node.material) inst.Material = node.material;
    if (node.shape) inst.Shape = node.shape;
    inst.Anchored = !!node.anchored; inst.CanCollide = node.canCollide !== false;
    if (node.transparency !== undefined) inst.Transparency = node.transparency;
    if (node.source !== undefined) inst.Source = node.source;
    if (node.text !== undefined) inst.Text = node.text;
    (node.children || []).forEach((c) => deser(c, inst));
    return inst;
  }
  BF.SavePlace = function (game) { return JSON.stringify((game.Workspace || game).GetChildren().map(ser)); };
  BF.LoadPlace = function (game, data) {
    const nodes = typeof data === 'string' ? JSON.parse(data) : data;
    const ws = game.Workspace || game;
    ws.GetChildren().slice().forEach((c) => c.Destroy());
    nodes.forEach((n) => deser(n, ws));
    return ws;
  };
  global.BF = BF;
  return BF;
}

const corePath = path.join(__dirname, '..', 'js', 'core.js');
const BF = fs.existsSync(corePath) ? require(corePath) : installStubBF();
global.BF = BF;
require(path.join(__dirname, '..', 'js', 'templates.js'));
const Templates = BF.Templates || global.BF.Templates;
assert.ok(Templates, 'BF.Templates must exist after loading templates.js');

function freshGame() {
  if (BF.DataModel && typeof BF.DataModel.new === 'function') return BF.DataModel.new();
  if (typeof BF.DataModel === 'function') { try { return new BF.DataModel(); } catch (e) { /* fall through */ } }
  if (typeof BF.createDataModel === 'function') return BF.createDataModel();
  if (typeof BF.newDataModel === 'function') return BF.newDataModel();
  if (BF.Game && typeof BF.Game.new === 'function') return BF.Game.new();
  // Synthetic DataModel built purely from the documented Instance.new API.
  const dm = BF.Instance.new('Folder');
  dm.Name = 'DataModel';
  dm.Workspace = BF.Instance.new('Folder', dm); dm.Workspace.Name = 'Workspace';
  dm.StarterGui = BF.Instance.new('Folder', dm); dm.StarterGui.Name = 'StarterGui';
  dm.ServerScriptService = BF.Instance.new('Folder', dm); dm.ServerScriptService.Name = 'ServerScriptService';
  return dm;
}

function childrenOf(inst) {
  if (!inst) return [];
  if (typeof inst.GetChildren === 'function') return inst.GetChildren().slice();
  if (Array.isArray(inst.Children)) return inst.Children.slice();
  if (Array.isArray(inst._children)) return inst._children.slice();
  return [];
}
function descendants(root) {
  const out = [];
  (function walk(inst) {
    for (const c of childrenOf(inst)) { out.push(c); walk(c); }
  })(root);
  return out;
}
function findAll(root, pred) { return descendants(root).filter(pred); }
function findOne(root, pred) { return descendants(root).find(pred) || null; }
function classIs(inst, cls) {
  return inst && (inst.ClassName === cls || (typeof inst.IsA === 'function' && inst.IsA(cls)));
}

function collectScriptSources(root, into) {
  for (const inst of descendants(root)) {
    if (classIs(inst, 'Script') || classIs(inst, 'LocalScript')) into.push(inst.Source || '');
  }
  return into;
}
function compileCheck(src) {
  // Same wrapper shape as scripting.js compileCheck.
  const fn = new Function(
    'game', 'workspace', 'script', 'Instance', 'Vector3', 'CFrame', 'Color3', 'UDim2',
    'print', 'warn', 'wait', 'spawn', 'delay', 'task', 'math', 'settings', 'tick', 'Enum',
    '"use strict";return (async function(){' + src + '})();'
  );
  assert.strictEqual(typeof fn, 'function');
}

// --- Template list contract ---
assert.deepStrictEqual(
  Templates.list.map((t) => t.id),
  ['baseplate', 'obby', 'showcase', 'house', 'killbrick', 'door', 'lavafloor', 'physics']
);
for (const t of Templates.list) {
  assert.ok(typeof t.label === 'string' && t.label.length > 0, t.id + ' label');
  assert.ok(typeof t.description === 'string' && t.description.length > 0, t.id + ' description');
}

// --- buildDefaultPlace: showcase + counts + spawn + kill script ---
const game = freshGame();
const scriptSources = [];
const root = Templates.buildDefaultPlace(game);
assert.ok(root, 'buildDefaultPlace returns the showcase root');
assert.ok(game.Workspace, 'game has a Workspace');
const all = descendants(game.Workspace);
assert.ok(all.length > 40, 'showcase descendants > 40, got ' + all.length);
assert.ok(findOne(game.Workspace, (i) => classIs(i, 'SpawnLocation')), 'a SpawnLocation exists');
assert.ok(
  findOne(game.Workspace, (i) => classIs(i, 'Script') && (i.Source || '').includes('TakeDamage')),
  'a Script with TakeDamage exists under a kill part'
);
collectScriptSources(game.Workspace, scriptSources);
collectScriptSources(game.StarterGui || game, scriptSources);
collectScriptSources(game.ServerScriptService || game, scriptSources);

// --- door build creates a ClickDetector (fresh game) ---
const doorGame = freshGame();
Templates.build('door', doorGame);
assert.ok(
  findOne(doorGame.Workspace, (i) => classIs(i, 'ClickDetector')),
  'door build creates a ClickDetector'
);
collectScriptSources(doorGame.Workspace, scriptSources);

// --- obby: >=10 platforms + goal ---
const obbyGame = freshGame();
Templates.build('obby', obbyGame);
const platforms = findAll(obbyGame.Workspace, (i) => /^Platform\d+$/.test(i.Name || ''));
assert.ok(platforms.length >= 10, 'obby has >= 10 platforms, got ' + platforms.length);
assert.ok(findOne(obbyGame.Workspace, (i) => i.Name === 'Goal'), 'obby has a Goal part');
collectScriptSources(obbyGame.Workspace, scriptSources);

// --- house walls exist ---
const houseGame = freshGame();
Templates.build('house', houseGame);
assert.ok(
  findAll(houseGame.Workspace, (i) => /^Wall/.test(i.Name || '')).length >= 4,
  'house walls exist'
);
assert.ok(findOne(houseGame.Workspace, (i) => classIs(i, 'WedgePart')), 'house roof wedges exist');
collectScriptSources(houseGame.Workspace, scriptSources);

// --- serialize roundtrip preserves counts ---
assert.strictEqual(typeof BF.SavePlace, 'function', 'BF.SavePlace exists');
assert.strictEqual(typeof BF.LoadPlace, 'function', 'BF.LoadPlace exists');
let saved = null;
try { saved = BF.SavePlace(game); } catch (e) { saved = BF.SavePlace(game.Workspace); }
assert.ok(saved, 'SavePlace produced data');
const savedText = typeof saved === 'string' ? saved : JSON.stringify(saved);
const game2 = freshGame();
let loadedRoot = null;
const attempts = [
  () => BF.LoadPlace(game2, savedText),
  () => BF.LoadPlace(game2, JSON.parse(savedText)),
  () => BF.LoadPlace(savedText),
  () => BF.LoadPlace(JSON.parse(savedText))
];
for (const attempt of attempts) {
  try {
    const r = attempt();
    const ws = game2.Workspace;
    if (r && !ws) loadedRoot = r;
    if (ws && childrenOf(ws).length > 0) { loadedRoot = ws; break; }
    if (r && childrenOf(r).length > 0) { loadedRoot = r; break; }
  } catch (e) { /* try next signature */ }
}
assert.ok(loadedRoot, 'LoadPlace produced a populated place');
assert.strictEqual(
  descendants(loadedRoot === game2.Workspace ? game2.Workspace : loadedRoot).length,
  all.length,
  'serialize roundtrip preserves descendant count'
);
if (loadedRoot === game2.Workspace) collectScriptSources(game2.Workspace, scriptSources);

// --- compile-check every embedded Script/LocalScript source ---
assert.ok(scriptSources.length >= 5, 'collected script sources, got ' + scriptSources.length);
for (const src of scriptSources) compileCheck(src);

console.log('templates.test.js: all assertions passed (' + all.length + ' showcase descendants, ' +
  scriptSources.length + ' script sources compiled)');
