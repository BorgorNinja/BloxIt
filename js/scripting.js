/*
 * BloxIt creator scripting engine.
 * HONEST SCOPE NOTE: Creator scripts use JavaScript syntax with
 * Luau-flavoured / Roblox-style API names (game, workspace, script,
 * Instance.new, Part.Touched.Connect, task.wait). This is NOT Lua: a full
 * Lua VM in-browser is out of scope, so no `local`/`end`/`--` comments/
 * `:` method syntax. Templates follow the same rule.
 * Scripts run in a `new Function(...)` sandbox (documented globals only)
 * plus a case-sensitive banned-token scan after crudely stripping string
 * literals/comments. Best-effort guardrail, NOT a security boundary.
 * Scheduling is manual (no setTimeout): wait()/spawn()/delay() progress
 * only when the host calls BF.Scripts.tick(dt) each frame (dt clamped
 * 0..0.5); if tick() is never called, waits never resolve.
 */
(function () {
  'use strict';

  var root = typeof globalThis !== 'undefined' ? globalThis : this;
  root.BF = root.BF || {};
  var BF = root.BF;

  // Fallback Signal (connect/Connect/fire) if core BF.Signal is not loaded yet.
  function FallbackSignal() { this._listeners = []; }
  FallbackSignal.prototype.connect = function (fn) {
    var self = this, entry = { fn: fn };
    this._listeners.push(entry);
    return { disconnect: function () { var i = self._listeners.indexOf(entry); if (i >= 0) self._listeners.splice(i, 1); } };
  };
  FallbackSignal.prototype.Connect = function (fn) { return this.connect(fn); };
  FallbackSignal.prototype.fire = function () {
    var args = arguments, list = this._listeners.slice();
    for (var i = 0; i < list.length; i++) { try { list[i].fn.apply(null, args); } catch (e) { /* swallowed */ } }
  };

  var Heartbeat = null;
  try { Heartbeat = BF.Signal ? new BF.Signal() : new FallbackSignal(); }
  catch (e) { Heartbeat = new FallbackSignal(); }

  var _game = null;
  var _onOutput = null;
  var _onError = null;
  var timeNow = 0;
  var globalGeneration = 1;
  var seq = 0;                 // monotonic id for waits/jobs (tick cutoffs)
  var waits = [];              // {seq,due,resolve,reject,thread,key,genGlobal,genScript}
  var jobs = [];               // spawn/delay queue {seq,due,fn,thread,key,genGlobal,genScript,handle}
  var scriptGens = new Map();  // per-script generation, key = inst._id or inst
  var threads = new Map();     // key -> thread
  var ticking = false;

  function scriptKey(inst) {
    if (inst === null || inst === undefined) return null;
    return (inst._id !== undefined && inst._id !== null) ? inst._id : inst;
  }
  function perScriptGen(key) {
    if (key === null || key === undefined) return 0;
    var g = scriptGens.get(key);
    return (g === undefined) ? 0 : g;
  }
  function sourceNameOf(instOrThread) {
    if (!instOrThread) return 'Script';
    return instOrThread.Name || instOrThread.name || 'Script';
  }
  function makeStopError() {
    var err = new Error('script stopped');
    err.__bfStopped = true;
    return err;
  }
  function isStaleGen(genGlobal, genScript, key, thread) {
    if (genGlobal !== globalGeneration) return true;
    if (key !== null && key !== undefined && perScriptGen(key) !== genScript) return true;
    if (thread && thread.status === 'stopped') return true;
    return false;
  }
  function isStaleEntry(entry) {
    return isStaleGen(entry.genGlobal, entry.genScript, entry.key, entry.thread);
  }

  function emitOutput(level, msg, sourceName) {
    if (_onOutput) {
      try { _onOutput(level, String(msg), sourceName); } catch (e) { /* handler must not break scripts */ }
    } else if (level === 'warn' && typeof console !== 'undefined' && console.warn) {
      console.warn(msg);
    } else if (typeof console !== 'undefined' && console.log) {
      console.log(msg);
    }
  }
  function reportError(err, sourceName) {
    if (_onError) {
      try { _onError(err, sourceName); } catch (e) { /* handler must not break scheduler */ }
    } else if (typeof console !== 'undefined' && console.error) {
      console.error(err);
    }
  }

  var BANNED = [
    'window', 'document', 'globalThis', 'eval', 'Function', 'require',
    'process', 'fetch', 'localStorage', 'sessionStorage', 'XMLHttpRequest',
    'importScripts', '__proto__', 'constructor', 'prototype'
  ];
  function stripStringsAndComments(src) {
    // Crude: strip string literals, then /* */ and // comments.
    return src
      .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""')
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/\/\/[^\n]*/g, ' ');
  }
  function findBanned(source) {
    var stripped = stripStringsAndComments(source);
    for (var i = 0; i < BANNED.length; i++) {
      if (stripped.indexOf(BANNED[i]) >= 0) return BANNED[i];
    }
    return null;
  }

  var PARAMS = [
    'game', 'workspace', 'script', 'Instance', 'Vector3', 'CFrame',
    'Color3', 'UDim2', 'print', 'warn', 'wait', 'spawn', 'delay',
    'task', 'math', 'settings', 'tick', 'Enum', 'Sim', 'Physics', 'Rig', 'Platformer', 'Audio'
  ];
  function noopAudio() { return false; }
  var AUDIO_STUB = { play: noopAudio, music: noopAudio, stop: noopAudio, volume: noopAudio, mute: noopAudio };
  function buildFunction(source) {
    // Source inside an async body: top-level `await wait()` is legal.
    return new Function(PARAMS.join(','), '"use strict"; return (async function(){\n' + source + '\n})();');
  }
  function compileCheck(source) {
    if (typeof source !== 'string') {
      return { ok: false, error: new Error('Source must be a string'), reason: 'no-source' };
    }
    var token = findBanned(source);
    if (token) return { ok: false, error: new Error('Banned token in script: ' + token), reason: 'banned', token: token };
    try {
      buildFunction(source);
      return { ok: true, error: null };
    } catch (err) {
      return { ok: false, error: err, reason: 'error' };
    }
  }

  function snapshotGen(thread) {
    if (thread) return { thread: thread, key: thread._key, genGlobal: thread.genGlobal, genScript: thread.scriptGeneration };
    return { thread: null, key: null, genGlobal: globalGeneration, genScript: 0 };
  }

  function waitFor(thread, seconds) {
    if (thread && isStaleGen(thread.genGlobal, thread.scriptGeneration, thread._key, thread)) {
      return Promise.reject(makeStopError());
    }
    var s = (seconds === undefined || seconds === null) ? 0 : Number(seconds);
    if (!isFinite(s) || s < 0) s = 0;
    var snap = snapshotGen(thread);
    return new Promise(function (resolve, reject) {
      waits.push({
        seq: ++seq, due: timeNow + s, resolve: resolve, reject: reject,
        thread: snap.thread, key: snap.key,
        genGlobal: snap.genGlobal, genScript: snap.genScript
      });
    });
  }

  function scheduleJob(thread, due, fn) {
    var handle = {
      cancelled: false,
      cancel: function () { handle.cancelled = true; }
    };
    if (typeof fn !== 'function') { handle.cancelled = true; return handle; }
    if (thread && isStaleGen(thread.genGlobal, thread.scriptGeneration, thread._key, thread)) {
      handle.cancelled = true;
      return handle;
    }
    var snap = snapshotGen(thread);
    jobs.push({
      seq: ++seq, due: due, fn: fn, handle: handle,
      thread: snap.thread, key: snap.key,
      genGlobal: snap.genGlobal, genScript: snap.genScript
    });
    return handle;
  }
  function spawnFor(thread, fn) { return scheduleJob(thread, timeNow, fn); }
  function delayFor(thread, seconds, fn) {
    var s = (seconds === undefined || seconds === null) ? 0 : Number(seconds);
    if (!isFinite(s) || s < 0) s = 0;
    return scheduleJob(thread, timeNow + s, fn);
  }

  function byDueThenSeq(a, b) { return (a.due - b.due) || (a.seq - b.seq); }
  function bySeq(a, b) { return a.seq - b.seq; }

  function processJobs(cutoff) {
    var due = [], keep = [];
    for (var i = 0; i < jobs.length; i++) {
      var job = jobs[i];
      if (job.seq <= cutoff && job.due <= timeNow) due.push(job); else keep.push(job);
    }
    jobs = keep;
    due.sort(byDueThenSeq);
    for (var j = 0; j < due.length; j++) {
      var item = due[j];
      if (item.handle.cancelled) continue;
      if (isStaleEntry(item)) continue; // stale spawn/delay callbacks are dropped
      var name = item.thread ? sourceNameOf(item.thread) : 'spawn';
      try {
        var result = item.fn();
        if (result && typeof result.then === 'function') {
          result.then(null, function (err) {
            if (!(err && err.__bfStopped)) reportError(err, name);
          });
        }
      } catch (err) {
        if (!(err && err.__bfStopped)) reportError(err, name);
      }
    }
  }

  function processWaits(cutoff) {
    var due = [], stale = [], keep = [];
    for (var i = 0; i < waits.length; i++) {
      var w = waits[i];
      if (w.seq > cutoff) { keep.push(w); continue; }
      if (isStaleEntry(w)) stale.push(w);
      else if (w.due <= timeNow) due.push(w);
      else keep.push(w);
    }
    waits = keep;
    due.sort(byDueThenSeq);
    stale.sort(bySeq);
    // Stale waits REJECT so old continuations throw at their next await
    // instead of running user code; the wrapper swallows __bfStopped.
    for (var s = 0; s < stale.length; s++) stale[s].reject(makeStopError());
    for (var d = 0; d < due.length; d++) due[d].resolve(timeNow);
  }

  function tick(dt) {
    if (ticking) return timeNow;
    var step = (typeof dt === 'number' && isFinite(dt)) ? dt : 0;
    step = Math.max(0, Math.min(0.5, step));
    ticking = true;
    try {
      timeNow += step;
      BF.Scripts.time = timeNow;
      var cutoff = seq; // items created during this tick run next tick
      try { Heartbeat.fire(step); }
      catch (err) { reportError(err, 'Heartbeat'); }
      processJobs(cutoff);
      processWaits(cutoff);
    } finally {
      ticking = false;
    }
    return timeNow;
  }

  function stopThread(thread) {
    if (!thread) return false;
    scriptGens.set(thread._key, perScriptGen(thread._key) + 1);
    thread.status = 'stopped';
    return true;
  }
  function stopScript(inst) {
    var thread = threads.get(scriptKey(inst));
    if (thread && thread.status === 'running') { stopThread(thread); return true; }
    return false;
  }
  function stopAll() {
    // Bump global generation, drop queued jobs; pending waits are rejected
    // as stale on the next tick() so stopped loops settle via the wrapper.
    globalGeneration++;
    var stopped = 0;
    threads.forEach(function (thread) {
      if (thread.status === 'running') { thread.status = 'stopped'; stopped++; }
    });
    jobs = [];
    return stopped;
  }
  function getThread(inst) { return threads.get(scriptKey(inst)) || null; }

  function runScript(inst, opts) {
    opts = opts || {};
    if (!inst || typeof inst.Source !== 'string') {
      return { ok: false, reason: 'no-source', error: new Error('Script instance has no Source string') };
    }
    if (inst.Disabled) return { ok: false, reason: 'disabled' };

    var source = inst.Source;
    var token = findBanned(source);
    if (token) {
      var bannedErr = new Error('Banned token in script: ' + token);
      reportError(bannedErr, sourceNameOf(inst));
      return { ok: false, reason: 'banned', token: token, error: bannedErr };
    }

    var game = opts.game || _game || BF.game || null;
    if (opts.game) _game = opts.game;
    var workspace = (game && game.Workspace) ? game.Workspace : null;

    var key = scriptKey(inst);
    var existing = threads.get(key);
    if (existing && existing.status === 'running') stopThread(existing);

    var thread = {
      inst: inst,
      promise: null,
      generation: globalGeneration,
      genGlobal: globalGeneration,
      scriptGeneration: perScriptGen(key),
      _key: key,
      context: (opts.context === 'client') ? 'client' : 'server',
      status: 'running',
      name: sourceNameOf(inst),
      startedAt: timeNow
    };
    threads.set(key, thread);

    function printFn() {
      var parts = [];
      for (var i = 0; i < arguments.length; i++) parts.push(String(arguments[i]));
      emitOutput('print', parts.join(' '), inst.Name);
    }
    function warnFn() {
      var parts = [];
      for (var i = 0; i < arguments.length; i++) parts.push(String(arguments[i]));
      emitOutput('warn', parts.join(' '), inst.Name);
    }
    function twait(s) { return waitFor(thread, s); }
    function tspawn(fn) { return spawnFor(thread, fn); }
    function tdelay(s, fn) { return delayFor(thread, s, fn); }
    var ttask = { wait: twait, spawn: tspawn, delay: tdelay, defer: function (fn) { return tspawn(fn); } };
    var settings = (opts.settings && typeof opts.settings === 'object') ? opts.settings : {};

    var factory;
    try {
      factory = buildFunction(source);
    } catch (err) {
      thread.status = 'error';
      reportError(err, sourceNameOf(inst));
      return { ok: false, reason: 'error', error: err, thread: thread };
    }

    var promise;
    try {
      // NOTE: `tick` param is the Heartbeat Signal per spec, not a timer fn.
      promise = factory(
        game, workspace, inst, BF.Instance, BF.Vector3, BF.CFrame,
        BF.Color3, BF.UDim2, printFn, warnFn, twait, tspawn, tdelay,
        ttask, Math, settings, Heartbeat, BF.Enum || {},
        BF.Sim || {}, BF.Physics || {}, BF.Rig || {}, BF.Platformer || {},
        (BF.Audio && BF.Audio.scriptGlobal) ? BF.Audio.scriptGlobal() : AUDIO_STUB
      );
    } catch (syncErr) {
      // An async IIFE should not throw synchronously, but stay defensive.
      thread.status = 'error';
      reportError(syncErr, sourceNameOf(inst));
      return { ok: false, reason: 'error', error: syncErr, thread: thread };
    }
    thread.promise = promise;
    promise.then(function () {
      if (thread.status === 'running') thread.status = 'done';
    }, function (err) {
      if (err && err.__bfStopped) {
        thread.status = 'stopped'; // swallowed silently by design
      } else if (thread.status === 'stopped') {
        // Stale continuation error after stop: swallow, stay stopped.
      } else { // running thread error
        thread.status = 'error';
        reportError(err, sourceNameOf(inst));
      }
    });
    return { ok: true, thread: thread, inst: inst, context: thread.context };
  }

  function getService(game, name) {
    if (!game) return null;
    if (game[name]) return game[name];
    if (typeof game.FindFirstChild === 'function') {
      try { return game.FindFirstChild(name) || null; } catch (e) { return null; }
    }
    return null;
  }
  function childrenOf(node) {
    if (!node) return [];
    var getter = (typeof node.GetChildren === 'function') ? node.GetChildren
      : (typeof node.getChildren === 'function' ? node.getChildren : null);
    if (getter) { try { return getter.call(node) || []; } catch (e) { return []; } }
    return Array.isArray(node.children) ? node.children : [];
  }
  function collectScripts(roots, className, out, seen) {
    var stack = [];
    for (var i = roots.length - 1; i >= 0; i--) if (roots[i]) stack.push(roots[i]);
    while (stack.length) {
      var node = stack.pop();
      if (!node || seen.has(node)) continue;
      seen.add(node);
      if (node.ClassName === className && !node.Disabled) out.push(node);
      var kids = childrenOf(node);
      for (var k = kids.length - 1; k >= 0; k--) stack.push(kids[k]);
    }
  }
  function runAll(gameArg, context) {
    var game = gameArg || _game || BF.game || null;
    if (!game) return [];
    _game = game;
    try { game.Heartbeat = Heartbeat; } catch (e) { /* frozen game object */ }
    var ctx = (context === 'client') ? 'client' : 'server';
    var workspace = game.Workspace || getService(game, 'Workspace');
    var roots, className;
    if (ctx === 'client') {
      roots = [getService(game, 'StarterGui'), getService(game, 'StarterPlayer'), workspace];
      className = 'LocalScript';
    } else {
      roots = [getService(game, 'ServerScriptService'), workspace];
      className = 'Script';
    }
    var found = [], seen = new Set();
    collectScripts(roots, className, found, seen);
    var results = [];
    for (var i = 0; i < found.length; i++) {
      try {
        results.push(runScript(found[i], { context: ctx, game: game }));
      } catch (err) {
        reportError(err, sourceNameOf(found[i]));
        results.push({ ok: false, reason: 'error', error: err, inst: found[i] });
      }
    }
    return results;
  }
  function runAllForContext(gameArg, context) {
    if (context !== undefined && context !== null) return runAll(gameArg, context);
    return runAll(gameArg, 'server').concat(runAll(gameArg, 'client'));
  }

  function init(opts) {
    opts = opts || {};
    if (opts.game !== undefined) _game = opts.game;
    if (opts.onOutput) _onOutput = opts.onOutput;
    if (opts.onError) _onError = opts.onError;
    if (_game) { try { _game.Heartbeat = Heartbeat; } catch (e) { /* frozen game */ } }
    BF.Scripts.game = _game;
    return BF.Scripts;
  }

  // Templates: JavaScript syntax only; only sandbox globals + JS built-ins.
  var Templates = {
    KillBrick: [
      '// KillBrick: damages the touching character for 100.',
      'var brick = script.Parent;',
      'brick.Touched.Connect(function(hit) {',
      '  var node = hit;',
      '  while (node) {',
      '    var hum = (node.FindFirstChild) ? node.FindFirstChild("Humanoid") : null;',
      '    if (hum && hum.TakeDamage) { hum.TakeDamage(100); return; }',
      '    if (node.ClassName === "Humanoid" && node.TakeDamage) { node.TakeDamage(100); return; }',
      '    node = node.Parent;',
      '  }',
      '});',
      'print("KillBrick ready");'
    ].join('\n'),

    TeleportPad: [
      '// TeleportPad: moves the touching character to the Destination part.',
      'var pad = script.Parent;',
      'pad.Touched.Connect(function(hit) {',
      '  var dest = null;',
      '  var all = workspace.GetDescendants ? workspace.GetDescendants() : [];',
      '  for (var i = 0; i < all.length; i++) {',
      '    if (all[i].Name === "Destination") { dest = all[i]; break; }',
      '  }',
      '  if (!dest) return;',
      '  var node = hit;',
      '  while (node && node.ClassName !== "Model") node = node.Parent;',
      '  if (!node) return;',
      '  var rootPart = node.PrimaryPart || (node.FindFirstChild ? node.FindFirstChild("HumanoidRootPart") : null);',
      '  if (rootPart) rootPart.Position = dest.Position;',
      '});',
      'print("TeleportPad ready");'
    ].join('\n'),

    DoorButton: [
      '// DoorButton: click toggles the Door part up/down.',
      'var buttonPart = script.Parent;',
      'var click = buttonPart ? buttonPart.FindFirstChild("ClickDetector") : null;',
      'var door = null;',
      'var all = workspace.GetDescendants ? workspace.GetDescendants() : [];',
      'for (var i = 0; i < all.length; i++) {',
      '  if (all[i].Name === "Door") { door = all[i]; break; }',
      '}',
      'if (!click || !door) {',
      '  print("DoorButton: missing ClickDetector or Door");',
      '} else {',
      '  var open = false;',
      '  var busy = false;',
      '  click.MouseClick.Connect(async function(player) {',
      '    if (busy) return;',
      '    busy = true;',
      '    open = !open;',
      '    try {',
      '      for (var step = 0; step < 20; step++) {',
      '        var p = door.Position;',
      '        door.Position = new Vector3(p.x, p.y + (open ? 0.3 : -0.3), p.z);',
      '        await wait(0.03);',
      '      }',
      '    } catch (e) { /* stopped */ }',
      '    busy = false;',
      '  });',
      '  print("DoorButton ready");',
      '}'
    ].join('\n'),

    Spinner: [
      '// Spinner: rotates its parent part forever.',
      'var part = script.Parent;',
      'while (true) {',
      '  var cf = part.CFrame;',
      '  if (cf && typeof cf.Multiply === "function" && CFrame && CFrame.Angles) part.CFrame = cf.Multiply(CFrame.Angles(0, 0.05, 0));',
      '  else if (cf && typeof cf.Rotated === "function") part.CFrame = cf.Rotated(0, 0.05, 0);',
      '  else if (cf && typeof cf.yaw === "number" && cf.position) part.CFrame = new CFrame(cf.position.clone(), cf.yaw + 0.05, cf.pitch || 0, cf.roll || 0);',
      '  else if (CFrame && CFrame.Angles) part.CFrame = CFrame.Angles(0, 0.05, 0);',
      '  await wait();',
      '}'
    ].join('\n'),

    BouncePad: [
      '// BouncePad: launches the touching character upward.',
      'var pad = script.Parent;',
      'pad.Touched.Connect(function(hit) {',
      '  var node = hit;',
      '  while (node && node.ClassName !== "Model") node = node.Parent;',
      '  if (!node) return;',
      '  var rootPart = node.PrimaryPart || (node.FindFirstChild ? node.FindFirstChild("HumanoidRootPart") : null);',
      '  if (!rootPart) return;',
      '  var v = rootPart.Velocity || new Vector3(0, 0, 0);',
      '  rootPart.Velocity = new Vector3(v.x, 60, v.z);',
      '});',
      'print("BouncePad ready");'
    ].join('\n'),

    GuiCounter: [
      '// GuiCounter (LocalScript): button clicks increment the counter label.',
      'var rootGui = script.Parent;',
      'var button = null;',
      'var label = null;',
      'var all = (rootGui && rootGui.GetDescendants) ? rootGui.GetDescendants() : [];',
      'for (var i = 0; i < all.length; i++) {',
      '  if (all[i].Name === "CounterButton") button = all[i];',
      '  if (all[i].Name === "CounterLabel") label = all[i];',
      '}',
      'if (button && !label) label = button;',
      'if (button && label) {',
      '  button.MouseButton1Click.Connect(function() {',
      '    var n = parseInt(label.Text, 10) || 0;',
      '    label.Text = String(n + 1);',
      '  });',
      '  print("GuiCounter ready");',
      '} else {',
      '  print("GuiCounter: CounterButton/CounterLabel not found");',
      '}'
    ].join('\n'),

    PrintHello: [
      '// PrintHello: prints once, then greets every second.',
      'print("Hello from BloxIt!");',
      'while (true) {',
      '  await wait(1);',
      '  print("Hello again!");',
      '}'
    ].join('\n')
  };

  BF.Scripts = {
    Heartbeat: Heartbeat,
    Templates: Templates,
    threads: threads,
    time: timeNow,
    game: _game,
    bannedTokens: BANNED.slice(),
    init: init,
    configure: init,
    tick: tick,
    wait: function (seconds) { return waitFor(null, seconds); },
    spawn: function (fn) { return spawnFor(null, fn); },
    delay: function (seconds, fn) { return delayFor(null, seconds, fn); },
    now: function () { return timeNow; },
    getTime: function () { return timeNow; },
    runScript: runScript,
    stopScript: stopScript,
    stopAll: stopAll,
    getThread: getThread,
    threadList: function () { var o = []; threads.forEach(function (t) { o.push(t); }); return o; },
    runAll: runAll,
    runAllForContext: runAllForContext,
    compileCheck: compileCheck,
    pendingWaits: function () { return waits.length; },
    pendingJobs: function () { return jobs.length; }
  };
  BF.Scripts.task = {
    wait: BF.Scripts.wait,
    spawn: BF.Scripts.spawn,
    delay: BF.Scripts.delay,
    defer: function (fn) { return spawnFor(null, fn); }
  };

  if (BF.game && !BF.game.Heartbeat) {
    try { BF.game.Heartbeat = Heartbeat; } catch (e) { /* frozen game object */ }
  }
  if (!_game && BF.game) {
    _game = BF.game;
    BF.Scripts.game = _game;
  }
})();
