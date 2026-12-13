'use strict';
/*
 * BloxIt scripting tests (Node, no DOM).
 *
 * Loads js/core.js + js/scripting.js into the global scope. If core.js does
 * not exist yet, installs a minimal BF stub implementing exactly the parts
 * scripting.js depends on (Signal, Vector3, CFrame, Color3, UDim2,
 * Instance.new, Enum, game services) so this suite passes standalone.
 * Creator scripts under test are JavaScript-syntax (see scripting.js header).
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
    connect(fn) {
      const entry = { fn };
      this._listeners.push(entry);
      return {
        disconnect: () => {
          const i = this._listeners.indexOf(entry);
          if (i >= 0) this._listeners.splice(i, 1);
        }
      };
    }
    Connect(fn) { return this.connect(fn); }
    fire(...args) {
      for (const e of this._listeners.slice()) e.fn(...args);
    }
  }
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  }
  class Color3 {
    constructor(r = 0, g = 0, b = 0) { this.r = r; this.g = g; this.b = b; }
  }
  class UDim2 {
    constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  }
  class CFrame {
    constructor(yaw = 0) { this.yaw = yaw; }
    Multiply(other) { return new CFrame(this.yaw + (other && typeof other.yaw === 'number' ? other.yaw : 0)); }
    static Angles(x, y, z) { return new CFrame(typeof y === 'number' ? y : 0); }
  }

  let nextId = 1;
  class Inst {
    constructor(className) {
      this.ClassName = className;
      this.Name = className;
      this._id = nextId++;
      this.Parent = null;
      this.children = [];
      this.Source = undefined;
      this.Disabled = false;
      this._attrs = {};
      this.Touched = new Signal();
      this.MouseClick = new Signal();
      this.MouseButton1Click = new Signal();
      if (className === 'Part' || className === 'Model') {
        this.Position = new Vector3();
        this.CFrame = new CFrame(0);
        this.Velocity = new Vector3();
      }
      if (className === 'Humanoid') {
        this.Health = 100;
        this.TakeDamage = (amount) => { this.Health -= amount; };
      }
      if (className === 'TextButton' || className === 'TextLabel') this.Text = '0';
    }
    GetChildren() { return this.children.slice(); }
    GetDescendants() {
      const out = [];
      const walk = (n) => { for (const c of n.children) { out.push(c); walk(c); } };
      walk(this);
      return out;
    }
    FindFirstChild(name, recursive) {
      const search = (n) => {
        for (const c of n.children) {
          if (c.Name === name) return c;
          if (recursive) { const r = search(c); if (r) return r; }
        }
        return null;
      };
      return search(this);
    }
    GetAttribute(name) { return this._attrs[name]; }
    SetAttribute(name, value) { this._attrs[name] = value; }
    IsA(cls) { return this.ClassName === cls; }
  }

  BF.Signal = Signal;
  BF.Vector3 = Vector3;
  BF.CFrame = CFrame;
  BF.Color3 = Color3;
  BF.UDim2 = UDim2;
  BF.Enum = {};
  BF.Instance = {
    new(className, parent) {
      const inst = new Inst(className);
      if (parent) { inst.Parent = parent; parent.children.push(inst); }
      return inst;
    }
  };

  const game = {
    Workspace: new Inst('Workspace'),
    ServerScriptService: new Inst('ServerScriptService'),
    StarterGui: new Inst('StarterGui'),
    StarterPlayer: new Inst('StarterPlayer')
  };
  game.Workspace.Name = 'Workspace';
  BF.game = game;
  return game;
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

const BF = global.BF;
assert.ok(BF.Scripts, 'BF.Scripts must be defined by scripting.js');
const game = BF.game;
assert.ok(game && game.Workspace, 'game.Workspace must be available (core or stub)');

const outputs = [];
const errors = [];
BF.Scripts.init({
  game,
  onOutput: (level, msg, sourceName) => outputs.push({ level, msg, sourceName }),
  onError: (err, sourceName) => errors.push({ err, sourceName })
});
assert.strictEqual(BF.Scripts.Heartbeat, BF.Scripts.Heartbeat);
assert.ok(BF.Scripts.Heartbeat && typeof BF.Scripts.Heartbeat.fire === 'function', 'Heartbeat signal with fire()');
assert.strictEqual(game.Heartbeat, BF.Scripts.Heartbeat, 'init should attach Heartbeat to game');

async function flush() {
  for (let i = 0; i < 30; i++) await Promise.resolve();
}
async function tickFlush(dt, times) {
  for (let i = 0; i < (times || 1); i++) {
    BF.Scripts.tick(dt);
    await flush();
  }
}
function readCount(scriptInst) {
  let v = scriptInst.Count;
  if (v === undefined && typeof scriptInst.GetAttribute === 'function') v = scriptInst.GetAttribute('Count');
  return v;
}
function findByName(parent, name) {
  const all = typeof parent.GetDescendants === 'function'
    ? parent.GetDescendants()
    : (parent.children || []);
  return all.find((n) => n.Name === name) || null;
}

async function main() {
  console.log(usedStub ? 'core.js not found; using minimal BF stub' : 'loaded real js/core.js');

  // (6a) Every template must pass compileCheck (banned scan + syntax).
  const templateNames = Object.keys(BF.Scripts.Templates);
  for (const name of ['KillBrick', 'TeleportPad', 'DoorButton', 'Spinner', 'BouncePad', 'GuiCounter', 'PrintHello']) {
    assert.ok(templateNames.includes(name), 'missing template ' + name);
  }
  for (const name of templateNames) {
    const check = BF.Scripts.compileCheck(BF.Scripts.Templates[name]);
    assert.strictEqual(check.ok, true, 'template ' + name + ' compileCheck failed: ' + (check.error && check.error.message));
  }
  console.log('PASS templates compileCheck (' + templateNames.length + ' templates)');

  // (1) Script prints, creates a Part, increments a counter across await wait()s.
  const counterScript = BF.Instance.new('Script', game.ServerScriptService);
  counterScript.Name = 'CounterScript';
  counterScript.Source = [
    'var part = Instance.new("Part", workspace);',
    'part.Name = "CounterPart";',
    'var count = 0;',
    'while (count < 2) {',
    '  await wait(0.1);',
    '  count++;',
    '  if (script.SetAttribute) script.SetAttribute("Count", count);',
    '  script.Count = count;',
    '  print("count " + count);',
    '}'
  ].join('\n');
  const run1 = BF.Scripts.runScript(counterScript, { context: 'server' });
  assert.strictEqual(run1.ok, true, 'case1 runScript ok');
  await tickFlush(0.15, 5);
  const counterPart = findByName(game.Workspace, 'CounterPart');
  assert.ok(counterPart, 'case1: CounterPart created under workspace');
  assert.strictEqual(readCount(counterScript), 2, 'case1: counter == 2 after two waits, got ' + readCount(counterScript));
  assert.ok(
    outputs.some((o) => o.level === 'print' && o.msg.includes('count 2')),
    'case1: print output captured'
  );
  console.log('PASS case1 print + Instance.new + await wait loop');

  // (2) Heartbeat fires on tick.
  let heartbeatCount = 0;
  let lastDt = null;
  BF.Scripts.Heartbeat.Connect((dt) => { heartbeatCount++; lastDt = dt; });
  BF.Scripts.tick(0.016);
  await flush();
  assert.strictEqual(heartbeatCount, 1, 'case2: Heartbeat fired exactly once');
  assert.strictEqual(lastDt, 0.016, 'case2: Heartbeat received dt');
  console.log('PASS case2 Heartbeat.fire(dt)');

  // (3) Banned token rejected.
  const bannedScript = BF.Instance.new('Script', game.ServerScriptService);
  bannedScript.Name = 'BannedScript';
  bannedScript.Source = 'window.alert("hi");';
  const errorsBefore3 = errors.length;
  const run3 = BF.Scripts.runScript(bannedScript, { context: 'server' });
  assert.strictEqual(run3.ok, false, 'case3: banned script ok=false');
  assert.strictEqual(run3.reason, 'banned', 'case3: reason banned');
  assert.strictEqual(run3.token, 'window', 'case3: token window');
  assert.ok(errors.length > errorsBefore3, 'case3: onError called for banned token');
  console.log('PASS case3 banned token rejected');

  // (4) Syntax error reported, not thrown.
  const badScript = BF.Instance.new('Script', game.ServerScriptService);
  badScript.Name = 'BadSyntaxScript';
  badScript.Source = 'var = ;';
  const errorsBefore4 = errors.length;
  let run4 = null;
  assert.doesNotThrow(() => { run4 = BF.Scripts.runScript(badScript, { context: 'server' }); }, 'case4: runScript must not throw');
  assert.strictEqual(run4.ok, false, 'case4: syntax error ok=false');
  assert.ok(errors.length > errorsBefore4, 'case4: onError called for syntax error');
  const check4 = BF.Scripts.compileCheck('var = ;');
  assert.strictEqual(check4.ok, false, 'case4: compileCheck reports syntax error');
  console.log('PASS case4 syntax error reported, not thrown');

  // Disabled scripts are skipped.
  const disabledScript = BF.Instance.new('Script', game.ServerScriptService);
  disabledScript.Name = 'DisabledScript';
  disabledScript.Source = 'print("should not run");';
  disabledScript.Disabled = true;
  const runDisabled = BF.Scripts.runScript(disabledScript, {});
  assert.strictEqual(runDisabled.ok, false, 'disabled: ok=false');
  assert.strictEqual(runDisabled.reason, 'disabled', 'disabled: reason');
  console.log('PASS disabled script skipped');

  // (5) stopAll: loop script stops incrementing (stale waits reject).
  const loopScript = BF.Instance.new('Script', game.ServerScriptService);
  loopScript.Name = 'LoopScript';
  loopScript.Source = [
    'while (true) {',
    '  await wait(0.05);',
    '  script.Count = (script.Count || 0) + 1;',
    '  if (script.SetAttribute) script.SetAttribute("Count", script.Count);',
    '}'
  ].join('\n');
  const run5 = BF.Scripts.runScript(loopScript, { context: 'server' });
  assert.strictEqual(run5.ok, true, 'case5: loop script started');
  await tickFlush(0.1, 3);
  const countBeforeStop = readCount(loopScript) || 0;
  assert.ok(countBeforeStop >= 1, 'case5: loop incremented before stop, got ' + countBeforeStop);
  BF.Scripts.stopAll();
  await tickFlush(0.1, 3);
  const countAfterStop = readCount(loopScript) || 0;
  await tickFlush(0.1, 3);
  const countLater = readCount(loopScript) || 0;
  assert.strictEqual(countAfterStop, countBeforeStop, 'case5: no increments after stopAll');
  assert.strictEqual(countLater, countBeforeStop, 'case5: still no increments on later ticks');
  const loopThread = BF.Scripts.getThread(loopScript);
  assert.ok(loopThread && loopThread.status === 'stopped', 'case5: thread status stopped, got ' + (loopThread && loopThread.status));
  console.log('PASS case5 stopAll stops loop (reject path)');

  // (6b) KillBrick template executes: Touched damages Humanoid ancestor.
  const brick = BF.Instance.new('Part', game.Workspace);
  brick.Name = 'KillBrickPart';
  const killScript = BF.Instance.new('Script', brick);
  killScript.Name = 'KillBrick';
  killScript.Source = BF.Scripts.Templates.KillBrick;
  const runKill = BF.Scripts.runScript(killScript, { context: 'server' });
  assert.strictEqual(runKill.ok, true, 'case6: KillBrick run ok');
  await flush();

  const character = BF.Instance.new('Model', game.Workspace);
  character.Name = 'Character';
  const humanoid = BF.Instance.new('Humanoid', character);
  humanoid.Name = 'Humanoid';
  const rootPart = BF.Instance.new('Part', character);
  rootPart.Name = 'HumanoidRootPart';
  const healthBefore = humanoid.Health;
  assert.strictEqual(typeof healthBefore, 'number', 'case6: Humanoid.Health is a number');
  // Fire Touched on the brick with the character root part, like a character stepping on it.
  if (typeof brick.Touched.fire === 'function') brick.Touched.fire(rootPart);
  else if (typeof brick.Touched.Fire === 'function') brick.Touched.Fire(rootPart);
  else throw new Error('Part.Touched signal has no fire/Fire in this environment');
  assert.ok(humanoid.Health < healthBefore, 'case6: KillBrick damaged humanoid (' + healthBefore + ' -> ' + humanoid.Health + ')');
  console.log('PASS case6 KillBrick template executes (TakeDamage)');

  // (6c) Spinner template executes: parent part keeps rotating across ticks.
  const spinnerPart = BF.Instance.new('Part', game.Workspace);
  spinnerPart.Name = 'SpinnerPart';
  const spinnerScript = BF.Instance.new('Script', spinnerPart);
  spinnerScript.Name = 'Spinner';
  spinnerScript.Source = BF.Scripts.Templates.Spinner;
  const runSpinner = BF.Scripts.runScript(spinnerScript, { context: 'server' });
  assert.strictEqual(runSpinner.ok, true, 'case6: Spinner run ok');
  const yawBefore = spinnerPart.CFrame && typeof spinnerPart.CFrame.yaw === 'number' ? spinnerPart.CFrame.yaw : null;
  await tickFlush(0.016, 3);
  const spinnerThread = BF.Scripts.getThread(spinnerScript);
  assert.ok(spinnerThread && spinnerThread.status === 'running', 'case6: Spinner still running, got ' + (spinnerThread && spinnerThread.status));
  if (yawBefore !== null) {
    const yawAfter = spinnerPart.CFrame.yaw;
    assert.ok(typeof yawAfter === 'number' && yawAfter > yawBefore,
      'case6: Spinner yaw increased (' + yawBefore + ' -> ' + yawAfter + ')');
  }
  console.log('PASS case6 Spinner template executes');

  // Cleanup: stop everything so pending loops settle via the tick reject path.
  BF.Scripts.stopAll();
  await tickFlush(0.016, 2);

  console.log('ALL PASS');
}

main().then(
  () => { process.exit(0); },
  (err) => { console.error('FAIL', err && err.stack ? err.stack : err); process.exit(1); }
);
