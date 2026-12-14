/*
 * BloxIt Studio UI (BF.Studio)
 * Browser-only. Builds the whole studio DOM inside the mount element passed
 * to init(mountEl, engine). Engine contract: see task spec / BFEngine.
 */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;

  /* ------------------------------------------------------------------ */
  /* Constants                                                          */
  /* ------------------------------------------------------------------ */
  var SERVICE_ORDER = ['Workspace', 'Lighting', 'Players', 'ServerScriptService', 'StarterPlayer', 'StarterGui', 'ReplicatedStorage'];
  var SERVICE_CLASSES = ['Workspace', 'Lighting', 'Players', 'ServerScriptService', 'StarterPlayer', 'StarterGui', 'ReplicatedStorage', 'ServerStorage', 'DataModel'];
  var PART_CLASSES = ['Part', 'BasePart', 'WedgePart', 'CornerWedgePart', 'SpawnLocation', 'MeshPart', 'UnionOperation', 'TrussPart', 'Seat', 'VehicleSeat', 'FlagStand'];
  var GUI_CLASSES = ['GuiObject', 'Frame', 'TextLabel', 'TextButton', 'TextBox', 'ImageLabel', 'ImageButton', 'ScrollingFrame', 'ViewportFrame'];
  var TEXT_GUI_CLASSES = ['TextLabel', 'TextButton', 'TextBox'];
  var DROP_CONTAINERS = ['Folder', 'Model', 'Workspace', 'DataModel', 'ScreenGui', 'StarterGui', 'StarterPlayer', 'Players', 'ServerScriptService', 'ReplicatedStorage', 'ServerStorage'];
  var INSERT_DEFS = [
    { kind: 'block', label: 'Block' }, { kind: 'ball', label: 'Ball' },
    { kind: 'cylinder', label: 'Cylinder' }, { kind: 'wedge', label: 'Wedge' },
    { kind: 'spawn', label: 'Spawn' }, { kind: 'model', label: 'Model' },
    { kind: 'folder', label: 'Folder' }, { kind: 'script', label: 'Script' },
    { kind: 'localscript', label: 'LocalScript' }, { kind: 'screengui', label: 'ScreenGui' },
    { kind: 'textbutton', label: 'TextButton' }, { kind: 'clickdetector', label: 'ClickDetector' },
    { kind: 'humanoid', label: 'Humanoid' }
  ];
  var TEMPLATE_DEFS = [
    { id: 'baseplate', label: 'Baseplate', keywords: ['baseplate', 'base'] },
    { id: 'obby', label: 'Obby Course', keywords: ['obby'] },
    { id: 'showcase', label: 'Showcase', keywords: ['showcase'] },
    { id: 'house', label: 'House', keywords: ['house'] },
    { id: 'killbrick', label: 'Kill Brick', keywords: ['kill'] },
    { id: 'door', label: 'Door Button', keywords: ['door'] },
    { id: 'physics', label: 'Physics Lab', keywords: ['physics', 'water', 'gas'] },
    { id: 'platformer', label: 'Chibi Platformer', keywords: ['platformer', 'chibi', 'dance'] }
  ];
  var TOOL_DEFS = [
    { mode: 'select', label: 'Select' }, { mode: 'move', label: 'Move' },
    { mode: 'resize', label: 'Resize' }, { mode: 'rotate', label: 'Rotate' }
  ];
  var ICONS = {
    Part: ['P', 'part'], WedgePart: ['W', 'wedge'], CornerWedgePart: ['W', 'wedge'],
    SpawnLocation: ['S', 'spawn'], Model: ['M', 'model'], Folder: ['F', 'folder'],
    Script: ['#', 'script'], LocalScript: ['L', 'localscript'], ScreenGui: ['G', 'screengui'],
    TextButton: ['T', 'textbutton'], TextLabel: ['T', 'textlabel'], Frame: ['F', 'frame'],
    ClickDetector: ['C', 'detector'], Humanoid: ['H', 'humanoid'], Workspace: ['W', 'workspace'],
    Lighting: ['L', 'lighting'], Players: ['P', 'players'], Player: ['P', 'player'],
    ServerScriptService: ['S', 'service'], StarterPlayer: ['S', 'service'],
    StarterGui: ['G', 'startergui'], ReplicatedStorage: ['R', 'service'],
    ServerStorage: ['S', 'service'], DataModel: ['B', 'datamodel'], Camera: ['C', 'camera']
  };
  var DEG = 180 / Math.PI;
  var RAD = Math.PI / 180;

  /* ------------------------------------------------------------------ */
  /* State                                                              */
  /* ------------------------------------------------------------------ */
  var state = {
    initialized: false, engine: null, game: null, mounted: false,
    toolMode: 'select', selected: null, playing: false, dirty: false,
    insertCounter: 0, draggedId: null, currentScript: null, editorDirty: false,
    unsubscribe: null, canvasBound: null, suppressOutput: null
  };
  var refs = {};
  var drag = null;
  var syncScheduled = false;
  var raycaster = null;
  var instIds = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;
  var idMap = {};
  var nextId = 0;

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                      */
  /* ------------------------------------------------------------------ */
  function getBF() {
    try { if (typeof window !== 'undefined' && window.BF) return window.BF; } catch (e) {}
    try { if (typeof globalThis !== 'undefined' && globalThis.BF) return globalThis.BF; } catch (e2) {}
    return null;
  }
  function isFn(v) { return typeof v === 'function'; }
  function num(v, dflt) {
    var n = (typeof v === 'number') ? v : parseFloat(v);
    return isNaN(n) ? (dflt === undefined ? 0 : dflt) : n;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function fmt(n) { return String(Math.round(num(n) * 1000) / 1000); }
  function escapeHtml(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function makeEl(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function q(sel) { return refs.root ? refs.root.querySelector(sel) : null; }
  function qAll(sel) {
    if (!refs.root) return [];
    return Array.prototype.slice.call(refs.root.querySelectorAll(sel));
  }

  /* Vector3 / Color3 / CFrame construction (defensive against core variants) */
  function makeV3(x, y, z) {
    var B = getBF(); var V = B && B.Vector3;
    if (typeof V === 'function') {
      try { return new V(x, y, z); } catch (e) { try { return V(x, y, z); } catch (e2) {} }
    }
    return { x: x, y: y, z: z };
  }
  function vecComp(v, axis) {
    if (!v) return 0;
    if (v[axis] !== undefined) return num(v[axis]);
    var up = axis.toUpperCase();
    if (v[up] !== undefined) return num(v[up]);
    if (Array.isArray(v)) return num(v[axis === 'x' ? 0 : axis === 'y' ? 1 : 2]);
    return 0;
  }
  function vecOf(v, dflt) {
    if (v && (typeof v === 'object')) return { x: vecComp(v, 'x'), y: vecComp(v, 'y'), z: vecComp(v, 'z') };
    return { x: num(dflt && dflt.x), y: num(dflt && dflt.y), z: num(dflt && dflt.z) };
  }
  function colorComps(c) {
    var r = 1, g = 1, b = 1;
    if (Array.isArray(c)) { r = c[0]; g = c[1]; b = c[2]; }
    else if (c && typeof c === 'object') {
      r = (c.r !== undefined ? c.r : (c.R !== undefined ? c.R : 1));
      g = (c.g !== undefined ? c.g : (c.G !== undefined ? c.G : 1));
      b = (c.b !== undefined ? c.b : (c.B !== undefined ? c.B : 1));
    }
    function norm(v) { var n = num(v, 1); if (n > 1) n = n / 255; return clamp(n, 0, 1); }
    return { r: norm(r), g: norm(g), b: norm(b) };
  }
  function colorToHex(c) {
    var p = colorComps(c);
    function h(v) { var s = Math.round(clamp(v, 0, 1) * 255).toString(16); return s.length < 2 ? '0' + s : s; }
    return '#' + h(p.r) + h(p.g) + h(p.b);
  }
  function parseHexColor(str) {
    var s = String(str || '').trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(s)) s = s.split('').map(function (ch) { return ch + ch; }).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
    return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
  }
  function makeColor255(r, g, b) {
    var B = getBF(); var C = B && B.Color3;
    var hex = '#' + [r, g, b].map(function (v) {
      var s = Math.round(clamp(num(v), 0, 255)).toString(16); return s.length < 2 ? '0' + s : s;
    }).join('');
    if (C) {
      try { if (isFn(C.fromRGB)) return C.fromRGB(r, g, b); } catch (e) {}
      try { if (isFn(C.fromHex)) return C.fromHex(hex); } catch (e2) {}
      if (typeof C === 'function') {
        try { return new C(r / 255, g / 255, b / 255); } catch (e3) { try { return C(r / 255, g / 255, b / 255); } catch (e4) {} }
      }
    }
    return { r: r / 255, g: g / 255, b: b / 255 };
  }
  function makeColorFromHex(str) {
    var p = parseHexColor(str);
    if (!p) return null;
    return makeColor255(p[0], p[1], p[2]);
  }
  function makeCFrame(posVec, yaw, pitch, roll) {
    var B = getBF(); var CF = B && B.CFrame;
    if (typeof CF !== 'function') return null;
    try { return new CF(posVec, yaw, pitch, roll); } catch (e) { try { return CF(posVec, yaw, pitch, roll); } catch (e2) { return null; } }
  }

  /* ------------------------------------------------------------------ */
  /* Instance helpers                                                   */
  /* ------------------------------------------------------------------ */
  function classOf(inst) {
    if (!inst || typeof inst !== 'object') return '';
    if (typeof inst.ClassName === 'string') return inst.ClassName;
    if (typeof inst.className === 'string') return inst.className;
    if (isFn(inst.GetClassName)) { try { var c = inst.GetClassName(); if (c) return String(c); } catch (e) {} }
    return 'Instance';
  }
  function nameOf(inst) {
    if (!inst) return '';
    if (inst.Name !== undefined && inst.Name !== null) return String(inst.Name);
    if (inst.name !== undefined && inst.name !== null) return String(inst.name);
    return classOf(inst);
  }
  function isA(inst, cls) {
    if (!inst) return false;
    if (isFn(inst.IsA)) { try { return !!inst.IsA(cls); } catch (e) {} }
    var c = classOf(inst);
    if (cls === 'Instance') return true;
    if (cls === 'Part' || cls === 'BasePart') return PART_CLASSES.indexOf(c) >= 0;
    if (cls === 'GuiObject') return GUI_CLASSES.indexOf(c) >= 0;
    return c === cls;
  }
  function isPartLike(inst) {
    if (!inst || typeof inst !== 'object') return false;
    if (PART_CLASSES.indexOf(classOf(inst)) >= 0) return true;
    if (isA(inst, 'BasePart')) return true;
    return inst.Position !== undefined && inst.Size !== undefined && !isA(inst, 'Model');
  }
  function isRuntimeInst(inst) {
    if (!inst || typeof inst !== 'object') return false;
    /* Players are WeakSet-marked by core but stay selectable in the Explorer. */
    if (classOf(inst) === 'Player') return false;
    try {
      var B = getBF();
      if (B && B._runtime && isFn(B._runtime.has) && B._runtime.has(inst)) return true;
    } catch (e) {}
    return inst._runtime === true || inst._isRuntime === true || nameOf(inst) === '_runtime';
  }
  function hasRuntimeAncestor(inst) {
    var cur = inst; var guard = 0;
    while (cur && guard++ < 200) {
      if (isRuntimeInst(cur)) return true;
      cur = cur.Parent;
    }
    return false;
  }
  function childrenOf(inst) {
    if (!inst || typeof inst !== 'object') return [];
    if (isFn(inst.GetChildren)) { try { var r = inst.GetChildren(); if (r) return Array.prototype.slice.call(r); } catch (e) {} }
    if (Array.isArray(inst.Children)) return inst.Children.slice();
    if (Array.isArray(inst.children)) return inst.children.slice();
    return [];
  }
  function descendantsOf(inst) {
    if (!inst || typeof inst !== 'object') return [];
    if (isFn(inst.GetDescendants)) {
      try {
        var r = inst.GetDescendants();
        if (r) {
          var arr = Array.prototype.slice.call(r);
          return arr.filter(function (x) { return x !== inst; });
        }
      } catch (e) {}
    }
    var out = []; var seen = [];
    (function rec(node) {
      childrenOf(node).forEach(function (ch) {
        if (!ch || seen.indexOf(ch) >= 0) return;
        seen.push(ch); out.push(ch); rec(ch);
      });
    })(inst);
    return out;
  }
  function isDescendantOf(node, ancestor) {
    var cur = node && node.Parent; var guard = 0;
    while (cur && guard++ < 200) { if (cur === ancestor) return true; cur = cur.Parent; }
    return false;
  }
  function pathLabel(inst) {
    var parts = []; var cur = inst; var guard = 0;
    while (cur && guard++ < 6) { parts.unshift(nameOf(cur)); cur = cur.Parent; }
    return parts.join('/');
  }
  function getGame() {
    if (state.engine && state.engine.game) return state.engine.game;
    var B = getBF();
    if (B && B.game) return B.game;
    if (B && B.DataModel) return B.DataModel;
    return state.game;
  }
  function findService(name) {
    var game = getGame();
    if (!game) return null;
    if (isFn(game.FindFirstChild)) {
      try { var f = game.FindFirstChild(name, false); if (f) return f; } catch (e) {}
    }
    var kids = childrenOf(game);
    for (var i = 0; i < kids.length; i++) {
      if (nameOf(kids[i]) === name || classOf(kids[i]) === name) return kids[i];
    }
    return null;
  }
  function workspaceInst() { return findService('Workspace'); }

  /* Stable ids for tree / drag & drop (WeakMap + best-effort _bfId / _id) */
  function idFor(inst) {
    if (!inst || (typeof inst !== 'object' && typeof inst !== 'function')) return '';
    if (instIds && instIds.has(inst)) return instIds.get(inst);
    var raw = null;
    if (inst._bfId !== undefined && inst._bfId !== null) raw = String(inst._bfId);
    else if (inst._id !== undefined && inst._id !== null) raw = String(inst._id);
    if (raw !== null) {
      var key = 'k:' + raw;
      if (!idMap[key] || idMap[key] === inst) {
        idMap[key] = inst;
        if (instIds) instIds.set(inst, raw);
        return raw;
      }
      /* Collision usually means a Clone copied the original's id: mint a fresh one. */
    }
    var fresh = String(++nextId);
    try { inst._bfId = fresh; } catch (e) {}
    idMap['k:' + fresh] = inst;
    if (instIds) { try { instIds.set(inst, fresh); } catch (e2) {} }
    return fresh;
  }
  function findById(id) {
    if (id === null || id === undefined) return null;
    var sid = String(id);
    var hit = idMap['k:' + sid];
    if (hit) return hit;
    var game = getGame();
    if (!game) return null;
    var all = [game].concat(descendantsOf(game));
    for (var i = 0; i < all.length; i++) {
      if (idFor(all[i]) === sid) return all[i];
    }
    return idMap['k:' + sid] || null;
  }

  /* Property get/set: setProperty/getProperty when present, else direct. */
  function getProp(inst, name) {
    if (!inst) return undefined;
    if (isFn(inst.getProperty)) { try { var v = inst.getProperty(name); if (v !== undefined) return v; } catch (e) {} }
    return inst[name];
  }
  function linkParentChild(inst, oldParent, newParent) {
    /* Keep Children arrays consistent even if the core's Parent setter is a
       plain field. No-op (indexOf guards) when the core already maintains them. */
    try {
      if (oldParent && oldParent !== newParent && Array.isArray(oldParent.Children)) {
        var oi = oldParent.Children.indexOf(inst);
        if (oi >= 0) oldParent.Children.splice(oi, 1);
      }
    } catch (e) {}
    try {
      if (newParent && Array.isArray(newParent.Children) && newParent.Children.indexOf(inst) < 0) {
        newParent.Children.push(inst);
      }
    } catch (e2) {}
  }
  function propSetter(inst, name, val) {
    if (!inst) throw new Error('instance is null');
    var oldParent = (name === 'Parent') ? inst.Parent : undefined;
    var usedSetter = false; var setterErr = null;
    if (isFn(inst.setProperty)) {
      try { inst.setProperty(name, val); usedSetter = true; } catch (e) { setterErr = e; }
    }
    if (usedSetter) {
      /* If a mock/no-op setProperty didn't take, fall back to a direct write. */
      try {
        if (inst[name] !== val) inst[name] = val;
      } catch (e) { /* virtual property backed only by setProperty */ }
      if (name === 'Parent') linkParentChild(inst, oldParent, val);
      return val;
    }
    try { inst[name] = val; } catch (e2) { if (setterErr) throw setterErr; throw e2; }
    if (name === 'Parent') linkParentChild(inst, oldParent, val);
    return val;
  }
  function safeSet(inst, name, val) {
    try { propSetter(inst, name, val); return true; } catch (e) { return false; }
  }
  function createInstance(className) {
    var B = getBF();
    if (!B) throw new Error('BF core is unavailable');
    var lastErr = null;
    function attempt(fn) { try { return fn(); } catch (e) { lastErr = e; return null; } }
    var made = null;
    if (B.Instance && isFn(B.Instance.new)) made = attempt(function () { return B.Instance.new(className); });
    if (!made && typeof B.Instance === 'function') made = attempt(function () { return new B.Instance(className); });
    if (!made && typeof B.Instance === 'function') made = attempt(function () { return B.Instance(className); });
    if (!made && isFn(B.newInstance)) made = attempt(function () { return B.newInstance(className); });
    if (!made && isFn(B.createInstance)) made = attempt(function () { return B.createInstance(className); });
    if (!made) throw new Error('BF.Instance.new("' + className + '") is unavailable' + (lastErr ? ': ' + lastErr.message : ''));
    return made;
  }

  function renderer() {
    if (state.engine && state.engine.renderer) return state.engine.renderer;
    var B = getBF();
    return (B && B.Renderer) || null;
  }
  function syncNow() {
    try { var r = renderer(); if (r && isFn(r.sync)) r.sync(); } catch (e) {}
  }
  function scheduleSync() {
    if (syncScheduled) return;
    syncScheduled = true;
    var done = function () { syncScheduled = false; syncNow(); };
    if (typeof window !== 'undefined' && isFn(window.requestAnimationFrame)) window.requestAnimationFrame(done);
    else if (typeof requestAnimationFrame === 'function') requestAnimationFrame(done);
    else setTimeout(done, 16);
  }
  function safeIsPlaying() {
    try { if (state.engine && isFn(state.engine.isPlaying)) return !!state.engine.isPlaying(); } catch (e) {}
    return !!state.playing;
  }
  function readPos(inst) {
    var p = getProp(inst, 'Position');
    if (p && typeof p === 'object' && (p.x !== undefined || p.X !== undefined)) return vecOf(p);
    var cf = inst && inst.CFrame;
    if (cf) {
      var cp = cf.position || cf.Position || cf.pos || cf.location;
      if (cp) return vecOf(cp);
      if (cf.x !== undefined) return vecOf(cf);
    }
    return { x: 0, y: 0, z: 0 };
  }
  /* Core convention (core.js): Orientation degrees stored as (x=yaw, y=pitch, z=roll). */
  function readOrientationDeg(inst) {
    var o = getProp(inst, 'Orientation');
    if (o && typeof o === 'object') return { x: vecComp(o, 'x'), y: vecComp(o, 'y'), z: vecComp(o, 'z') };
    var a = readCFrameAngles(inst);
    return { x: a.yaw * DEG, y: a.pitch * DEG, z: a.roll * DEG };
  }
  function readCFrameAngles(inst) {
    var zero = { yaw: 0, pitch: 0, roll: 0 };
    var cf = inst && inst.CFrame;
    if (cf && typeof cf === 'object') {
      if (cf.rotation && typeof cf.rotation === 'object') {
        return { yaw: vecComp(cf.rotation, 'y'), pitch: vecComp(cf.rotation, 'x'), roll: vecComp(cf.rotation, 'z') };
      }
      if (cf.Orientation && typeof cf.Orientation === 'object') {
        /* Orientation storage is (x=yaw, y=pitch, z=roll) degrees in this core. */
        return { yaw: vecComp(cf.Orientation, 'x') * RAD, pitch: vecComp(cf.Orientation, 'y') * RAD, roll: vecComp(cf.Orientation, 'z') * RAD };
      }
      var yaw = (cf.yaw !== undefined ? cf.yaw : (cf.Yaw !== undefined ? cf.Yaw : undefined));
      var pitch = (cf.pitch !== undefined ? cf.pitch : (cf.Pitch !== undefined ? cf.Pitch : undefined));
      var roll = (cf.roll !== undefined ? cf.roll : (cf.Roll !== undefined ? cf.Roll : undefined));
      if (yaw !== undefined || pitch !== undefined || roll !== undefined) {
        return { yaw: num(yaw), pitch: num(pitch), roll: num(roll) };
      }
    }
    var o = getProp(inst, 'Orientation');
    if (o && typeof o === 'object') {
      return { yaw: vecComp(o, 'x') * RAD, pitch: vecComp(o, 'y') * RAD, roll: vecComp(o, 'z') * RAD };
    }
    return zero;
  }

  /* ------------------------------------------------------------------ */
  /* Output / dirty / selection                                         */
  /* ------------------------------------------------------------------ */
  function appendOutput(level, message, source) {
    if (!refs.outputLines) return;
    var line = makeEl('div', 'bf-out-line bf-out-' + String(level || 'info').toLowerCase());
    if (source) {
      var sp = makeEl('span', 'bf-out-source', '[' + source + '] ');
      line.appendChild(sp);
    }
    line.appendChild(document.createTextNode(String(message === undefined || message === null ? '' : message)));
    refs.outputLines.appendChild(line);
    while (refs.outputLines.children.length > 500) refs.outputLines.removeChild(refs.outputLines.firstChild);
    refs.outputLines.scrollTop = refs.outputLines.scrollHeight;
  }
  function out(level, message, source) {
    var msg = String(message === undefined || message === null ? '' : message);
    appendOutput(level, msg, source || null);
    state.suppressOutput = { level: level, message: msg, until: Date.now() + 600 };
    try {
      if (state.engine && isFn(state.engine.output)) state.engine.output(level, msg, source || 'Studio');
    } catch (e) {}
  }
  function markDirty() {
    state.dirty = true;
    if (refs.saveBtn) refs.saveBtn.textContent = 'Save *';
  }
  function clearDirty() {
    state.dirty = false;
    if (refs.saveBtn) refs.saveBtn.textContent = 'Save';
  }
  function getSelectedInst() {
    try {
      if (state.engine && isFn(state.engine.getSelected)) {
        var v = state.engine.getSelected();
        if (v !== undefined) { state.selected = v || null; return state.selected; }
      }
    } catch (e) {}
    return state.selected || null;
  }
  function updateTreeSelectionLight() {
    if (!refs.treeWrap) return;
    var selId = state.selected ? idFor(state.selected) : null;
    var rows = refs.treeWrap.querySelectorAll('.bf-tree-row');
    for (var i = 0; i < rows.length; i++) {
      var on = selId !== null && rows[i].getAttribute('data-bf-id') === selId;
      if (on) rows[i].classList.add('bf-selected'); else rows[i].classList.remove('bf-selected');
    }
  }
  function syncSelectionUI(inst, loadEditor) {
    state.selected = inst || null;
    updateTreeSelectionLight();
    renderProps();
    updateStatus();
    updateAnchorBtn();
    if (loadEditor && inst && (classOf(inst) === 'Script' || classOf(inst) === 'LocalScript')) {
      if (state.currentScript !== inst || !state.editorDirty) loadScriptEditor(inst, false);
    }
  }
  function selectInst(inst) {
    var target = inst || null;
    state.selected = target;
    try { if (state.engine && isFn(state.engine.select)) state.engine.select(target); } catch (e) {}
    try { var r = renderer(); if (r && isFn(r.setSelected)) r.setSelected(target); } catch (e2) {}
    syncSelectionUI(target, true);
  }
  function applyProp(inst, name, val) {
    try { propSetter(inst, name, val); }
    catch (e) { out('error', 'Failed to set ' + name + ': ' + e.message); return false; }
    markDirty();
    syncNow();
    if (name === 'Name') { renderTree(); renderPropsHeader(); if (state.currentScript === inst) refreshScriptList(false); }
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* Status / play / anchor / shadows                                   */
  /* ------------------------------------------------------------------ */
  function countObjects() {
    var game = getGame();
    if (!game) return 0;
    try { return descendantsOf(game).length; } catch (e) { return 0; }
  }
  function updateStatus() {
    if (!refs.statusSelected) return;
    var sel = state.selected;
    refs.statusSelected.textContent = 'Selected: ' + (sel ? nameOf(sel) + ' (' + classOf(sel) + ')' : 'none');
    refs.statusTool.textContent = 'Tool: ' + state.toolMode.charAt(0).toUpperCase() + state.toolMode.slice(1);
    refs.statusPlay.textContent = safeIsPlaying() ? '▶ Playing' : '■ Stopped';
    refs.statusCount.textContent = 'Objects: ' + countObjects();
  }
  function updatePlayButtons() {
    var playing = safeIsPlaying();
    state.playing = playing;
    if (refs.playBtn) refs.playBtn.disabled = playing;
    if (refs.stopBtn) refs.stopBtn.disabled = !playing;
    if (refs.root) refs.root.classList.toggle('bf-playing', playing);
    updateStatus();
  }
  function updateAnchorBtn() {
    if (!refs.anchorBtn) return;
    var sel = state.selected;
    var on = false;
    if (sel && isPartLike(sel)) on = !!getProp(sel, 'Anchored');
    refs.anchorBtn.classList.toggle('bf-active', on);
    refs.anchorBtn.classList.toggle('bf-btn-on', on);
  }
  function setShadowsFromUI(checked) {
    try {
      if (state.engine && isFn(state.engine.setShadows)) { state.engine.setShadows(!!checked); return true; }
    } catch (e) {}
    out('warn', 'Shadows control is unavailable (engine.setShadows missing).');
    return false;
  }
  function initShadowsCheckbox() {
    if (!refs.shadowsCheck) return;
    var initial = true;
    try {
      if (state.engine && isFn(state.engine.getShadows)) initial = !!state.engine.getShadows();
    } catch (e) {}
    refs.shadowsCheck.checked = initial;
  }

  /* ------------------------------------------------------------------ */
  /* Canvas cursor / tool mode                                          */
  /* ------------------------------------------------------------------ */
  function updateCanvasCursor() {
    var canvas = state.canvasBound;
    if (!canvas || !canvas.style) return;
    if (drag) { canvas.style.cursor = 'grabbing'; return; }
    canvas.style.cursor = state.toolMode === 'move' ? 'move' : state.toolMode === 'resize' ? 'ew-resize' : state.toolMode === 'rotate' ? 'grab' : 'default';
  }
  function setToolMode(mode) {
    state.toolMode = mode;
    try { if (state.engine && isFn(state.engine.setToolMode)) state.engine.setToolMode(mode); } catch (e) {}
    qAll('[data-toolmode]').forEach(function (b) {
      var on = b.getAttribute('data-toolmode') === mode;
      b.classList.toggle('bf-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    updateCanvasCursor();
    updateStatus();
  }

  /* ------------------------------------------------------------------ */
  /* Explorer tree                                                      */
  /* ------------------------------------------------------------------ */
  function iconFor(cls) {
    var hit = ICONS[cls];
    if (hit) return hit;
    return [(cls || '?').charAt(0).toUpperCase() || '?', 'default'];
  }
  function subtreeMatches(inst, needle, seen) {
    if (!inst) return false;
    seen = seen || [];
    if (seen.indexOf(inst) >= 0) return false;
    seen.push(inst);
    var hay = (nameOf(inst) + ' ' + classOf(inst)).toLowerCase();
    if (hay.indexOf(needle) >= 0) return true;
    var kids = childrenOf(inst);
    for (var i = 0; i < kids.length; i++) if (subtreeMatches(kids[i], needle, seen)) return true;
    return false;
  }
  function topLevelOrdered(kids) {
    var outArr = []; var used = [];
    SERVICE_ORDER.forEach(function (name) {
      for (var i = 0; i < kids.length; i++) {
        if (used.indexOf(kids[i]) >= 0) continue;
        if (nameOf(kids[i]) === name || classOf(kids[i]) === name) { outArr.push(kids[i]); used.push(kids[i]); break; }
      }
    });
    kids.forEach(function (k) { if (used.indexOf(k) < 0) outArr.push(k); });
    return outArr;
  }
  function renderTree() {
    if (!refs.treeList) return;
    var game = getGame();
    var filter = refs.filterInput ? String(refs.filterInput.value || '').trim().toLowerCase() : '';
    var selId = state.selected ? idFor(state.selected) : null;
    var parts = [];
    if (!game) {
      refs.treeList.innerHTML = '<li><div class="bf-tree-empty">No DataModel available.</div></li>';
      return;
    }
    function renderNode(inst, depth, parentRuntime, ancestors) {
      if (!inst || ancestors.indexOf(inst) >= 0) return;
      if (filter && !subtreeMatches(inst, filter)) return;
      var runtime = parentRuntime || isRuntimeInst(inst);
      var cls = classOf(inst);
      var id = idFor(inst);
      var icon = iconFor(cls);
      var rowCls = 'bf-tree-row' + (selId === id ? ' bf-selected' : '') + (runtime ? ' bf-runtime' : '');
      var indent = 6 + depth * 16;
      parts.push('<li class="bf-tree-item">');
      parts.push(
        '<div class="' + rowCls + '" draggable="' + (runtime || inst === game ? 'false' : 'true') + '"' +
        ' data-bf-id="' + escapeHtml(id) + '" style="padding-left:' + indent + 'px"' +
        ' title="' + escapeHtml(nameOf(inst) + ' (' + cls + ')') + '">' +
        '<span class="bf-tree-icon bf-ic-' + icon[1] + '">' + escapeHtml(icon[0]) + '</span>' +
        '<span class="bf-tree-name">' + escapeHtml(nameOf(inst)) + '</span>' +
        '<span class="bf-tree-class">' + escapeHtml(cls) + '</span></div>'
      );
      var kids = childrenOf(inst);
      if (kids.length) {
        parts.push('<ul class="bf-tree">');
        var nextAnc = ancestors.concat([inst]);
        kids.forEach(function (k) { renderNode(k, depth + 1, runtime, nextAnc); });
        parts.push('</ul>');
      }
      parts.push('</li>');
    }
    topLevelOrdered(childrenOf(game)).forEach(function (k) { renderNode(k, 0, false, []); });
    refs.treeList.innerHTML = parts.length ? parts.join('') : '<li><div class="bf-tree-empty">Nothing to show.</div></li>';
  }

  /* ------------------------------------------------------------------ */
  /* Properties panel                                                   */
  /* ------------------------------------------------------------------ */
  function renderPropsHeader() {
    if (!refs.propsSub) return;
    var sel = getSelectedInst();
    state.selected = sel;
    refs.propsSub.textContent = sel ? (classOf(sel) + ' — ' + nameOf(sel)) : 'Nothing selected';
    updateAnchorBtn();
  }
  function addSection(container, title) { container.appendChild(makeEl('div', 'bf-prop-section', title)); }
  function addRow(container, label, control, extraCls) {
    var row = makeEl('div', 'bf-prop-row' + (extraCls ? ' ' + extraCls : ''));
    row.appendChild(makeEl('span', 'bf-prop-label', label));
    if (control) row.appendChild(control);
    container.appendChild(row);
    return row;
  }
  function textRow(container, label, value, onChange, onInput, disabled) {
    var input = makeEl('input', 'bf-input bf-text-input');
    input.type = 'text';
    input.value = value === undefined || value === null ? '' : String(value);
    input.disabled = !!disabled;
    if (onChange) input.addEventListener('change', function () { onChange(input.value); });
    if (onInput) input.addEventListener('input', function () { onInput(input.value); });
    addRow(container, label, input);
    return input;
  }
  function numberRow(container, label, value, onChange, step) {
    var input = makeEl('input', 'bf-input bf-number-input');
    input.type = 'number';
    input.step = step === undefined ? '0.5' : String(step);
    input.value = (value === undefined || value === null) ? '' : fmt(value);
    input.addEventListener('change', function () {
      var v = parseFloat(input.value);
      if (isNaN(v)) { input.value = value === undefined || value === null ? '' : fmt(value); return; }
      onChange(v);
      input.value = fmt(v);
    });
    input.addEventListener('input', function () {
      var v2 = parseFloat(input.value);
      if (!isNaN(v2)) onChange(v2);
    });
    addRow(container, label, input);
    return input;
  }
  function checkRow(container, label, value, onChange) {
    var wrap = makeEl('div', 'bf-check-wrap');
    var input = makeEl('input', 'bf-checkbox');
    input.type = 'checkbox';
    input.checked = !!value;
    input.addEventListener('change', function () { onChange(!!input.checked); });
    wrap.appendChild(input);
    addRow(container, label, wrap);
    return input;
  }
  function normalizeOption(opt) {
    if (typeof opt === 'string' || typeof opt === 'number') return { value: String(opt), label: String(opt) };
    if (Array.isArray(opt)) return { value: String(opt[0]), label: String(opt[1] !== undefined ? opt[1] : opt[0]) };
    if (opt && typeof opt === 'object') {
      var v = opt.value !== undefined ? opt.value : (opt.Value !== undefined ? opt.Value : (opt.name !== undefined ? opt.name : (opt.Name !== undefined ? opt.Name : opt.id)));
      var l = opt.label !== undefined ? opt.label : (opt.name !== undefined ? opt.name : (opt.Name !== undefined ? opt.Name : v));
      return { value: String(v), label: String(l) };
    }
    return { value: String(opt), label: String(opt) };
  }
  function enumString(v) {
    if (v === undefined || v === null) return '';
    if (typeof v === 'string' || typeof v === 'number') return String(v);
    if (typeof v === 'object') return String(v.Name || v.name || v.Value || v.value || '');
    return String(v);
  }
  function selectRow(container, label, options, value, onChange, disabled) {
    var sel = makeEl('select', 'bf-input bf-select-input');
    sel.disabled = !!disabled;
    var seen = {};
    var current = value === undefined || value === null ? '' : String(value);
    var matched = false;
    (options || []).forEach(function (o) {
      var n = normalizeOption(o);
      if (seen[n.value]) return;
      seen[n.value] = true;
      var op = makeEl('option', null, n.label);
      op.value = n.value;
      if (n.value === current) { op.selected = true; matched = true; }
      sel.appendChild(op);
    });
    if (!matched && current !== '') {
      var extra = makeEl('option', null, current);
      extra.value = current; extra.selected = true;
      sel.appendChild(extra);
    }
    if (onChange) sel.addEventListener('change', function () { onChange(sel.value); });
    addRow(container, label, sel);
    return sel;
  }
  function v3Row(container, label, vec, onChange) {
    var wrap = makeEl('div', 'bf-v3');
    var inputs = {};
    ['x', 'y', 'z'].forEach(function (axis) {
      var lab = makeEl('span', 'bf-axis bf-axis-' + axis, axis.toUpperCase());
      var input = makeEl('input', 'bf-input bf-v3-input');
      input.type = 'number'; input.step = '0.5';
      input.value = fmt(vecComp(vec, axis));
      input.setAttribute('data-axis', axis);
      function applyFromInputs(reformat) {
        var vals = { x: vecComp(vec, 'x'), y: vecComp(vec, 'y'), z: vecComp(vec, 'z') };
        var anyBad = false;
        ['x', 'y', 'z'].forEach(function (a) {
          var parsed = parseFloat(inputs[a].value);
          if (isNaN(parsed)) anyBad = true;
          else vals[a] = parsed;
          if (reformat) inputs[a].value = fmt(vals[a]);
        });
        if (anyBad && !reformat) return;
        onChange(vals.x, vals.y, vals.z);
      }
      input.addEventListener('change', function () { applyFromInputs(true); });
      input.addEventListener('input', function () { applyFromInputs(false); });
      inputs[axis] = input;
      wrap.appendChild(lab);
      wrap.appendChild(input);
    });
    addRow(container, label, wrap);
    return wrap;
  }
  function colorRow(container, label, colorVal, onChange) {
    var wrap = makeEl('div', 'bf-color-wrap');
    var picker = makeEl('input', 'bf-color-input');
    picker.type = 'color';
    var hexText = makeEl('input', 'bf-input bf-hex-input');
    hexText.type = 'text'; hexText.spellcheck = false;
    picker.value = colorToHex(colorVal);
    hexText.value = picker.value;
    function applyPicker() {
      hexText.value = picker.value;
      var parsed = parseHexColor(picker.value);
      if (parsed) onChange(makeColor255(parsed[0], parsed[1], parsed[2]));
    }
    picker.addEventListener('input', applyPicker);
    picker.addEventListener('change', applyPicker);
    hexText.addEventListener('change', function () {
      var col = makeColorFromHex(hexText.value);
      if (!col) { hexText.value = colorToHex(colorVal); return; }
      picker.value = colorToHex(col);
      hexText.value = picker.value;
      onChange(col);
    });
    wrap.appendChild(picker);
    wrap.appendChild(hexText);
    addRow(container, label, wrap);
    return wrap;
  }
  function rangeRow(container, label, min, max, step, value, onChange) {
    var wrap = makeEl('div', 'bf-range-wrap');
    var range = makeEl('input', 'bf-range-input');
    range.type = 'range'; range.min = String(min); range.max = String(max); range.step = String(step);
    range.value = String(value);
    var numInput = makeEl('input', 'bf-input bf-range-number');
    numInput.type = 'number'; numInput.min = String(min); numInput.max = String(max); numInput.step = String(step);
    numInput.value = fmt(value);
    function applyRange() {
      var v = parseFloat(range.value);
      if (isNaN(v)) return;
      numInput.value = fmt(v);
      onChange(v);
    }
    range.addEventListener('input', applyRange);
    range.addEventListener('change', applyRange);
    numInput.addEventListener('change', function () {
      var v = parseFloat(numInput.value);
      if (isNaN(v)) { numInput.value = fmt(value); return; }
      v = clamp(v, min, max);
      range.value = String(v); numInput.value = fmt(v);
      onChange(v);
    });
    wrap.appendChild(range);
    wrap.appendChild(numInput);
    addRow(container, label, wrap);
    return wrap;
  }
  function materialsList() {
    var B = getBF();
    var list = B && B.Materials;
    var outArr = [];
    if (Array.isArray(list)) {
      list.forEach(function (m) {
        var s = enumString(m) || (m && (m.name || m.Name || m.id)) || String(m);
        if (s) outArr.push(s);
      });
    }
    if (!outArr.length) outArr = ['Plastic', 'SmoothPlastic', 'Neon', 'Wood', 'Grass', 'Brick', 'Metal', 'Glass', 'Fabric', 'Slate'];
    return outArr;
  }
  function renderProps() {
    if (!refs.propsBody) return;
    var body = refs.propsBody;
    body.innerHTML = '';
    var inst = getSelectedInst();
    state.selected = inst;
    renderPropsHeader();
    if (!inst) {
      body.appendChild(makeEl('div', 'bf-props-empty', 'No instance selected. Click an object in the Explorer or in the viewport.'));
      updateAnchorBtn();
      return;
    }
    var cls = classOf(inst);
    var partLike = isPartLike(inst);
    var spawn = cls === 'SpawnLocation';
    var isScript = cls === 'Script' || cls === 'LocalScript';
    var isLighting = cls === 'Lighting';
    var isHumanoid = cls === 'Humanoid';
    var isClick = cls === 'ClickDetector';
    var isScreenGui = cls === 'ScreenGui';
    var isGui = GUI_CLASSES.indexOf(cls) >= 0 || isA(inst, 'GuiObject');
    var isTextGui = TEXT_GUI_CLASSES.indexOf(cls) >= 0;
    var isModel = cls === 'Model';
    var isPlayer = cls === 'Player';

    function setP(name, val) { return applyProp(inst, name, val); }
    function setV3(name, x, y, z) { return applyProp(inst, name, makeV3(x, y, z)); }

    addSection(body, 'Instance');
    textRow(body, 'Name', nameOf(inst), function (v) {
      var nv = String(v || '').trim();
      if (!nv) { out('warn', 'Name cannot be empty.'); renderProps(); return; }
      setP('Name', nv);
      renderPropsHeader();
    }, function (v) {
      var row = refs.treeWrap && refs.treeWrap.querySelector('[data-bf-id="' + idFor(inst) + '"] .bf-tree-name');
      if (row) row.textContent = v;
      renderPropsHeader();
    });
    textRow(body, 'ClassName', cls, null, null, true);
    textRow(body, 'Parent', inst.Parent ? nameOf(inst.Parent) : '—', null, null, true);

    if (partLike) {
      addSection(body, spawn ? 'SpawnLocation' : 'Part');
      v3Row(body, 'Position', vecOf(readPos(inst)), function (x, y, z) { setV3('Position', x, y, z); });
      v3Row(body, 'Orientation', vecOf(readOrientationDeg(inst)), function (x, y, z) { setV3('Orientation', x, y, z); });
      var sizeV = getProp(inst, 'Size');
      v3Row(body, 'Size', vecOf(sizeV, { x: 1, y: 1, z: 1 }), function (x, y, z) { setV3('Size', x, y, z); });
      var colorProp = (getProp(inst, 'Color') !== undefined ? 'Color' : (getProp(inst, 'Color3') !== undefined ? 'Color3' : 'Color'));
      colorRow(body, 'Color', getProp(inst, colorProp), function (c) { setP(colorProp, c); });
      selectRow(body, 'Material', materialsList(), enumString(getProp(inst, 'Material')), function (v) { setP('Material', v); });
      if (spawn) {
        selectRow(body, 'Shape', ['Block'], enumString(getProp(inst, 'Shape')) || 'Block', null, true);
      } else {
        selectRow(body, 'Shape', ['Block', 'Ball', 'Cylinder', 'Wedge'], enumString(getProp(inst, 'Shape')) || 'Block', function (v) { setP('Shape', v); });
      }
      var transp = getProp(inst, 'Transparency');
      rangeRow(body, 'Transparency', 0, 1, 0.05, transp === undefined ? 0 : num(transp), function (v) { setP('Transparency', v); });
      checkRow(body, 'Anchored', !!getProp(inst, 'Anchored'), function (v) { setP('Anchored', v); updateAnchorBtn(); });
      var cc = getProp(inst, 'CanCollide');
      checkRow(body, 'CanCollide', cc === undefined ? true : !!cc, function (v) { setP('CanCollide', v); });
      v3Row(body, 'Velocity', vecOf(getProp(inst, 'Velocity')), function (x, y, z) { setV3('Velocity', x, y, z); });
      selectRow(body, 'TopSurface', ['Studs', 'Smooth', 'Inlet', 'Outlet'], enumString(getProp(inst, 'TopSurface')) || 'Smooth', function (v) { setP('TopSurface', v); });
    }

    if (isScript) {
      addSection(body, cls);
      var openBtn = makeEl('button', 'bf-btn bf-btn-primary bf-open-script-btn', 'Open Script Editor');
      openBtn.type = 'button';
      openBtn.addEventListener('click', function () {
        loadScriptEditor(inst, true);
        switchBottomTab('script');
      });
      addRow(body, 'Source', openBtn);
      var dis = getProp(inst, 'Disabled');
      checkRow(body, 'Disabled', dis === undefined ? false : !!dis, function (v) { setP('Disabled', v); });
    }

    if (isClick) {
      addSection(body, 'ClickDetector');
      var mad = getProp(inst, 'MaxActivationDistance');
      numberRow(body, 'MaxActivationDistance', mad === undefined ? 32 : mad, function (v) { setP('MaxActivationDistance', v); }, 1);
    }

    if (isHumanoid) {
      addSection(body, 'Humanoid');
      var health = getProp(inst, 'Health');
      var maxHealth = getProp(inst, 'MaxHealth');
      var walk = getProp(inst, 'WalkSpeed');
      var jump = getProp(inst, 'JumpPower');
      numberRow(body, 'Health', health === undefined ? 100 : health, function (v) { setP('Health', v); }, 1);
      numberRow(body, 'MaxHealth', maxHealth === undefined ? 100 : maxHealth, function (v) { setP('MaxHealth', v); }, 1);
      numberRow(body, 'WalkSpeed', walk === undefined ? 16 : walk, function (v) { setP('WalkSpeed', v); }, 0.5);
      numberRow(body, 'JumpPower', jump === undefined ? 50 : jump, function (v) { setP('JumpPower', v); }, 0.5);
    }

    if (isLighting) {
      addSection(body, 'Lighting');
      var bright = getProp(inst, 'Brightness');
      rangeRow(body, 'Brightness', 0, 3, 0.1, bright === undefined ? 1 : num(bright), function (v) { setP('Brightness', v); });
      colorRow(body, 'FogColor', getProp(inst, 'FogColor'), function (c) { setP('FogColor', c); });
      var fs = getProp(inst, 'FogStart');
      var fe = getProp(inst, 'FogEnd');
      numberRow(body, 'FogStart', fs === undefined ? 0 : fs, function (v) { setP('FogStart', v); }, 1);
      numberRow(body, 'FogEnd', fe === undefined ? 100000 : fe, function (v) { setP('FogEnd', v); }, 1);
      var gs = getProp(inst, 'GlobalShadows');
      checkRow(body, 'GlobalShadows', gs === undefined ? false : !!gs, function (v) { setP('GlobalShadows', v); });
      var todRaw = getProp(inst, 'TimeOfDay');
      var todStr = '';
      if (typeof todRaw === 'number') {
        var hh = Math.floor(clamp(todRaw, 0, 24));
        todStr = (hh < 10 ? '0' + hh : String(hh)) + ':00:00';
      } else todStr = enumString(todRaw);
      var presets = ['00:00:00', '06:00:00', '08:00:00', '12:00:00', '14:00:00', '18:00:00', '20:00:00'];
      selectRow(body, 'TimeOfDay', presets, todStr, function (v) { setP('TimeOfDay', v); });
    }

    if (isScreenGui) {
      addSection(body, 'ScreenGui');
      var en = getProp(inst, 'Enabled');
      checkRow(body, 'Enabled', en === undefined ? true : !!en, function (v) { setP('Enabled', v); });
      var dop = getProp(inst, 'DisplayOrder');
      numberRow(body, 'DisplayOrder', dop === undefined ? 0 : dop, function (v) { setP('DisplayOrder', v); }, 1);
    }

    if (isGui && !isScreenGui) {
      addSection(body, cls);
      var vis = getProp(inst, 'Visible');
      checkRow(body, 'Visible', vis === undefined ? true : !!vis, function (v) { setP('Visible', v); });
      var bt = getProp(inst, 'BackgroundTransparency');
      rangeRow(body, 'BackgroundTransparency', 0, 1, 0.05, bt === undefined ? 0 : num(bt), function (v) { setP('BackgroundTransparency', v); });
      colorRow(body, 'BackgroundColor3', getProp(inst, 'BackgroundColor3'), function (c) { setP('BackgroundColor3', c); });
      if (isTextGui) {
        textRow(body, 'Text', getProp(inst, 'Text') || '', function (v) { setP('Text', v); });
        var fsz = getProp(inst, 'FontSize');
        numberRow(body, 'FontSize', fsz === undefined ? 18 : fsz, function (v) { setP('FontSize', v); }, 1);
        colorRow(body, 'TextColor3', getProp(inst, 'TextColor3'), function (c) { setP('TextColor3', c); });
      }
    }

    if (isModel) {
      addSection(body, 'Model');
      var pp = getProp(inst, 'PrimaryPart');
      var options = [{ value: '', label: 'None' }];
      descendantsOf(inst).forEach(function (d) {
        if (isPartLike(d)) options.push({ value: idFor(d), label: nameOf(d) + ' (' + classOf(d) + ')' });
      });
      var ppVal = pp ? idFor(pp) : '';
      selectRow(body, 'PrimaryPart', options, ppVal, function (v) {
        setP('PrimaryPart', v ? (findById(v) || null) : null);
      });
    }

    if (isPlayer) {
      addSection(body, 'Player');
      var dn = getProp(inst, 'DisplayName');
      textRow(body, 'DisplayName', dn === undefined || dn === null ? nameOf(inst) : dn, function (v) { setP('DisplayName', v); });
      var uid = getProp(inst, 'UserId');
      textRow(body, 'UserId', uid === undefined || uid === null ? '' : uid, null, null, true);
    }
    updateAnchorBtn();
  }

  /* ------------------------------------------------------------------ */
  /* Script editor (bottom panel)                                       */
  /* ------------------------------------------------------------------ */
  function collectScripts() {
    var game = getGame();
    if (!game) return [];
    return descendantsOf(game).filter(function (d) {
      var c = classOf(d);
      return (c === 'Script' || c === 'LocalScript') && !hasRuntimeAncestor(d);
    });
  }
  function scriptListLabel(inst) {
    return pathLabel(inst) + ' (' + classOf(inst) + ')';
  }
  function refreshScriptList(keepEditor) {
    if (!refs.scriptSelect) return;
    var scripts = collectScripts();
    var previousId = state.currentScript ? idFor(state.currentScript) : null;
    refs.scriptSelect.innerHTML = '';
    if (!scripts.length) {
      var empty = makeEl('option', null, 'No scripts');
      empty.value = ''; empty.disabled = true;
      refs.scriptSelect.appendChild(empty);
    } else {
      scripts.forEach(function (s) {
        var op = makeEl('option', null, scriptListLabel(s));
        op.value = idFor(s);
        refs.scriptSelect.appendChild(op);
      });
    }
    if (state.currentScript && scripts.indexOf(state.currentScript) >= 0) {
      refs.scriptSelect.value = previousId;
      if (!keepEditor) loadScriptEditor(state.currentScript, false);
      else setScriptStatus('Editing: ' + nameOf(state.currentScript) + ' (' + classOf(state.currentScript) + ')', '');
    } else if (state.selected && (classOf(state.selected) === 'Script' || classOf(state.selected) === 'LocalScript')) {
      loadScriptEditor(state.selected, false);
    } else {
      state.currentScript = null;
      if (refs.scriptSelect.value !== undefined) refs.scriptSelect.value = scripts.length ? idFor(scripts[0]) : '';
      setScriptStatus(scripts.length ? 'Select a script to edit.' : 'No scripts in this place.', '');
      if (!scripts.length && refs.scriptText) refs.scriptText.value = '';
    }
  }
  function setScriptStatus(text, kind) {
    if (!refs.scriptStatus) return;
    refs.scriptStatus.textContent = text || '';
    refs.scriptStatus.className = 'bf-script-status' + (kind ? ' bf-status-' + kind : '');
  }
  function loadScriptEditor(inst, force) {
    if (!inst || !refs.scriptText) return false;
    if (!force && state.currentScript === inst && state.editorDirty) return true;
    var src = getProp(inst, 'Source');
    refs.scriptText.value = src === undefined || src === null ? '' : String(src);
    state.currentScript = inst;
    state.editorDirty = false;
    if (refs.scriptSelect) refs.scriptSelect.value = idFor(inst);
    setScriptStatus('Editing: ' + nameOf(inst) + ' (' + classOf(inst) + ')', '');
    return true;
  }
  function switchBottomTab(name) {
    qAll('[data-bottomtab]').forEach(function (b) {
      var on = b.getAttribute('data-bottomtab') === name;
      b.classList.toggle('bf-active', on);
    });
    if (refs.outputPane) refs.outputPane.classList.toggle('bf-active', name === 'output');
    if (refs.scriptPane) refs.scriptPane.classList.toggle('bf-active', name === 'script');
    if (name === 'script') refreshScriptList(false);
  }
  function currentEditorScript() {
    if (state.currentScript) return state.currentScript;
    var sel = getSelectedInst();
    if (sel && (classOf(sel) === 'Script' || classOf(sel) === 'LocalScript')) return sel;
    if (refs.scriptSelect && refs.scriptSelect.value) return findById(refs.scriptSelect.value);
    return null;
  }
  function saveScriptFromEditor() {
    var inst = currentEditorScript();
    if (!inst) { out('warn', 'No script selected to save.'); setScriptStatus('No script selected.', 'warn'); return; }
    if (state.currentScript !== inst) loadScriptEditor(inst, true);
    var value = refs.scriptText ? refs.scriptText.value : '';
    try { propSetter(inst, 'Source', value); }
    catch (e) { out('error', 'Save script failed: ' + e.message); setScriptStatus('Save failed: ' + e.message, 'error'); return; }
    state.editorDirty = false;
    state.currentScript = inst;
    markDirty();
    setScriptStatus('Saved "' + nameOf(inst) + '"', 'ok');
    out('info', 'Saved script ' + nameOf(inst));
  }
  function scriptTemplatesRegistry() {
    var B = getBF();
    if (!B) return null;
    return B.Scripts && (B.Scripts.Templates || B.Scripts.Snippets || B.Scripts.templates) || B.Snippets || null;
  }
  function refreshSnippetList() {
    if (!refs.snippetSelect) return;
    var reg = scriptTemplatesRegistry();
    refs.snippetSelect.innerHTML = '';
    var placeholder = makeEl('option', null, 'Insert snippet…');
    placeholder.value = '';
    refs.snippetSelect.appendChild(placeholder);
    if (!reg) {
      var none = makeEl('option', null, '—');
      none.value = '__none'; none.disabled = true;
      refs.snippetSelect.appendChild(none);
      return;
    }
    var keys = [];
    try { keys = Object.keys(reg); } catch (e) {}
    if (!keys.length) {
      var none2 = makeEl('option', null, '—');
      none2.value = '__none'; none2.disabled = true;
      refs.snippetSelect.appendChild(none2);
      return;
    }
    keys.forEach(function (k) {
      var op = makeEl('option', null, k);
      op.value = k;
      refs.snippetSelect.appendChild(op);
    });
  }
  function snippetTextFor(key) {
    var reg = scriptTemplatesRegistry();
    if (!reg) return '';
    var v = reg[key];
    if (typeof v === 'string') return v;
    if (isFn(v)) { try { var r = v(); return typeof r === 'string' ? r : ''; } catch (e) { return ''; } }
    if (v && typeof v === 'object') return String(v.code || v.source || v.Source || v.template || v.text || '');
    return v === undefined || v === null ? '' : String(v);
  }
  function insertSnippet(key) {
    if (!key || key === '__none' || !refs.scriptText) return;
    var text = snippetTextFor(key);
    if (!text) { out('warn', 'Snippet "' + key + '" is empty or unavailable.'); return; }
    var ta = refs.scriptText;
    var start = (typeof ta.selectionStart === 'number') ? ta.selectionStart : ta.value.length;
    var end = (typeof ta.selectionEnd === 'number') ? ta.selectionEnd : ta.value.length;
    ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
    var caret = start + text.length;
    try { ta.setSelectionRange(caret, caret); } catch (e) {}
    ta.focus();
    state.editorDirty = true;
    setScriptStatus('Inserted snippet: ' + key, 'ok');
    out('info', 'Inserted snippet ' + key);
  }
  function compileCheckFromEditor() {
    if (!refs.scriptText) return;
    var src = refs.scriptText.value;
    setScriptStatus('Checking…', '');
    var B = getBF();
    var checker = B && B.Scripts && (isFn(B.Scripts.compileCheck) ? B.Scripts.compileCheck : (isFn(B.Scripts.compile) ? B.Scripts.compile : null));
    if (checker) {
      try {
        var res;
        try {
          if (checker.length >= 2) {
            var inst0 = currentEditorScript();
            res = checker.call(B.Scripts, inst0 ? nameOf(inst0) : 'Script', src);
          } else {
            res = checker.call(B.Scripts, src);
          }
        } catch (e1) {
          if (checker.length >= 2) throw e1;
          res = checker.call(B.Scripts, src);
        }
        var ok = true; var msg = '';
        if (res === false) { ok = false; msg = 'compile failed'; }
        else if (res && typeof res === 'object') {
          if (res.ok !== undefined) ok = !!res.ok;
          else if (res.error) ok = false;
          else if (res.errors && res.errors.length) ok = false;
          msg = String(res.error || res.message || res.errors || '');
        } else if (typeof res === 'string' && res) { msg = res; }
        if (ok) { setScriptStatus('Compile OK', 'ok'); out('info', 'Compile OK' + (msg ? ': ' + msg : '')); }
        else { setScriptStatus('Compile error: ' + msg, 'error'); out('error', 'Compile error: ' + msg); }
      } catch (e) {
        setScriptStatus('Compile error: ' + e.message, 'error');
        out('error', 'Compile error: ' + e.message);
      }
      return;
    }
    /* Fallback: plain JS syntax check (BF.Scripts.compileCheck unavailable). */
    try {
      new Function(src);
      setScriptStatus('Compile OK (fallback syntax check)', 'ok');
      out('info', 'Compile OK (fallback syntax check; BF.Scripts.compileCheck unavailable).');
    } catch (e) {
      setScriptStatus('Compile error: ' + e.message, 'error');
      out('error', 'Compile error (fallback syntax check): ' + e.message);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Inserting instances                                                */
  /* ------------------------------------------------------------------ */
  function selectedContainer() {
    var sel = getSelectedInst();
    if (sel && DROP_CONTAINERS.indexOf(classOf(sel)) >= 0) return sel;
    return workspaceInst() || getGame();
  }
  function camTargetPos() {
    try {
      var r = renderer();
      var cam = r && r.studioCam;
      if (cam && cam.target) return vecOf(cam.target);
    } catch (e) {}
    return { x: 0, y: 0, z: 0 };
  }
  function nextInsertOffsetX() {
    var off = state.insertCounter * 3;
    state.insertCounter = (state.insertCounter + 1) % 8;
    return off;
  }
  function addSampleButton(gui, text) {
    var b = createInstance('TextButton');
    var B = getBF();
    safeSet(b, 'Name', 'TextButton');
    safeSet(b, 'Text', text);
    try {
      if (B && typeof B.UDim2 === 'function') {
        try { safeSet(b, 'Size', new B.UDim2(0, 200, 0, 50)); } catch (e) {}
        try { safeSet(b, 'Position', new B.UDim2(0, 20, 0, 20)); } catch (e2) {}
      }
    } catch (e3) {}
    safeSet(b, 'BackgroundColor3', makeColor255(0, 140, 255));
    safeSet(b, 'TextColor3', makeColor255(255, 255, 255));
    safeSet(b, 'Visible', true);
    safeSet(b, 'BackgroundTransparency', 0);
    safeSet(b, 'Parent', gui);
    return b;
  }
  function createPartKind(kind) {
    var target = camTargetPos();
    var offX = nextInsertOffsetX();
    var className = 'Part'; var shape = 'Block'; var size = { x: 4, y: 2, z: 4 }; var label = 'Part';
    if (kind === 'ball') { shape = 'Ball'; size = { x: 4, y: 4, z: 4 }; label = 'Ball'; }
    else if (kind === 'cylinder') { shape = 'Cylinder'; size = { x: 4, y: 4, z: 4 }; label = 'Cylinder'; }
    else if (kind === 'wedge') { shape = 'Wedge'; size = { x: 4, y: 2, z: 4 }; label = 'Wedge'; }
    else if (kind === 'spawn') { className = 'SpawnLocation'; label = 'SpawnLocation'; shape = 'Block'; size = { x: 6, y: 1, z: 6 }; }
    var inst = null;
    if (kind === 'wedge') {
      try {
        var w = createInstance('WedgePart');
        if (w && (classOf(w) === 'WedgePart' || /wedge/i.test(classOf(w)))) inst = w;
      } catch (e) {}
      if (!inst) inst = createInstance('Part');
    } else {
      inst = createInstance(className);
    }
    safeSet(inst, 'Name', label);
    safeSet(inst, 'Shape', shape);
    safeSet(inst, 'Size', makeV3(size.x, size.y, size.z));
    var parent = selectedContainer() || workspaceInst() || getGame();
    if (parent) safeSet(inst, 'Parent', parent);
    safeSet(inst, 'Position', makeV3(target.x + offX, target.y + size.y / 2 + 2, target.z));
    safeSet(inst, 'Anchored', true);
    return inst;
  }
  function insertPart(kind) {
    var def = null;
    for (var i = 0; i < INSERT_DEFS.length; i++) if (INSERT_DEFS[i].kind === kind) def = INSERT_DEFS[i];
    var label = def ? def.label : kind;
    var created = null; var selectTarget = null;
    try {
      if (kind === 'block' || kind === 'ball' || kind === 'cylinder' || kind === 'wedge' || kind === 'spawn') {
        created = createPartKind(kind);
        selectTarget = created;
      } else if (kind === 'model' || kind === 'folder') {
        var cn = kind === 'model' ? 'Model' : 'Folder';
        created = createInstance(cn);
        safeSet(created, 'Name', cn);
        var mp = selectedContainer();
        if (mp) safeSet(created, 'Parent', mp);
        selectTarget = created;
      } else if (kind === 'script' || kind === 'localscript') {
        var scn = kind === 'script' ? 'Script' : 'LocalScript';
        created = createInstance(scn);
        safeSet(created, 'Name', scn);
        safeSet(created, 'Source', '// ' + scn + '\nprint("Hello from ' + scn + '!");\n');
        safeSet(created, 'Disabled', false);
        var sParent = kind === 'script'
          ? (findService('ServerScriptService') || getGame())
          : (findService('StarterPlayer') || workspaceInst() || getGame());
        if (sParent) safeSet(created, 'Parent', sParent);
        selectTarget = created;
      } else if (kind === 'screengui') {
        created = createInstance('ScreenGui');
        safeSet(created, 'Name', 'ScreenGui');
        safeSet(created, 'Enabled', true);
        var gParent = findService('StarterGui') || workspaceInst() || getGame();
        if (gParent) safeSet(created, 'Parent', gParent);
        addSampleButton(created, 'Click me!');
        selectTarget = created;
      } else if (kind === 'textbutton') {
        var gui = createInstance('ScreenGui');
        safeSet(gui, 'Name', 'Gui');
        safeSet(gui, 'Enabled', true);
        var gParent2 = findService('StarterGui') || workspaceInst() || getGame();
        if (gParent2) safeSet(gui, 'Parent', gParent2);
        created = addSampleButton(gui, 'Click me!');
        selectTarget = created;
      } else if (kind === 'clickdetector') {
        var sel = getSelectedInst();
        var host = (sel && isPartLike(sel)) ? sel : createPartKind('block');
        created = createInstance('ClickDetector');
        safeSet(created, 'Name', 'ClickDetector');
        safeSet(created, 'MaxActivationDistance', 32);
        safeSet(created, 'Parent', host);
        selectTarget = created;
      } else if (kind === 'humanoid') {
        var h = createInstance('Humanoid');
        safeSet(h, 'Name', 'Humanoid');
        safeSet(h, 'Health', 100);
        safeSet(h, 'MaxHealth', 100);
        safeSet(h, 'WalkSpeed', 16);
        safeSet(h, 'JumpPower', 50);
        var sel2 = getSelectedInst();
        var model = null;
        if (sel2 && classOf(sel2) === 'Model') model = sel2;
        else {
          model = createInstance('Model');
          safeSet(model, 'Name', 'Model');
          var ws = workspaceInst() || getGame();
          if (ws) safeSet(model, 'Parent', ws);
          var t = camTargetPos();
          safeSet(model, 'Position', makeV3(t.x + nextInsertOffsetX(), t.y + 3, t.z));
        }
        safeSet(h, 'Parent', model);
        created = h;
        selectTarget = h;
      } else {
        out('warn', 'Insert "' + label + '" is unavailable.');
        return null;
      }
    } catch (e) {
      out('error', 'Insert ' + label + ' failed: ' + e.message);
      return null;
    }
    if (selectTarget) selectInst(selectTarget);
    syncNow();
    renderTree();
    renderProps();
    refreshScriptList(false);
    markDirty();
    updateStatus();
    out('info', 'Inserted ' + label);
    if (kind === 'ball' || kind === 'block' || kind === 'cylinder' || kind === 'wedge' || kind === 'spawn') {
      out('info', nameOf(created) + ' is Anchored (toggle Anchor in the ribbon to unanchor).');
    }
    return selectTarget || created;
  }

  /* ------------------------------------------------------------------ */
  /* Templates / toolbox                                                */
  /* ------------------------------------------------------------------ */
  function fallbackPart(parent, name, x, y, z, sx, sy, sz, r, g, b, shape) {
    var p = createInstance('Part');
    safeSet(p, 'Name', name);
    if (shape) safeSet(p, 'Shape', shape);
    safeSet(p, 'Size', makeV3(sx, sy, sz));
    safeSet(p, 'Parent', parent);
    safeSet(p, 'Position', makeV3(x, y, z));
    safeSet(p, 'Color', makeColor255(r, g, b));
    safeSet(p, 'Anchored', true);
    return p;
  }
  function ensureBaseplate(ws) {
    var kids = childrenOf(ws);
    for (var i = 0; i < kids.length; i++) if (nameOf(kids[i]) === 'Baseplate') return kids[i];
    var bp = fallbackPart(ws, 'Baseplate', 0, -0.5, 0, 64, 1, 64, 91, 176, 96, 'Block');
    if (materialsList().indexOf('Grass') >= 0) safeSet(bp, 'Material', 'Grass');
    return bp;
  }
  function fallbackBuild(def) {
    var ws = workspaceInst();
    if (!ws) throw new Error('Workspace not found');
    var id = def.id;
    if (id === 'obby') {
      ensureBaseplate(ws);
      var cols = [[231, 76, 60], [243, 156, 18], [241, 196, 15], [46, 204, 113], [52, 152, 219], [155, 89, 182], [26, 188, 156], [230, 126, 34]];
      for (var i = 0; i < cols.length; i++) {
        fallbackPart(ws, 'Platform' + (i + 1), -21 + i * 6, 1 + i * 1.6, 0, 5, 1, 5, cols[i][0], cols[i][1], cols[i][2], 'Block');
      }
    } else if (id === 'showcase') {
      var bp = ensureBaseplate(ws);
      fallbackPart(ws, 'ShowcaseBlock', 0, 3, 0, 6, 6, 6, 52, 152, 219, 'Block');
      fallbackPart(ws, 'ShowcaseBall', 10, 3, 6, 5, 5, 5, 231, 76, 60, 'Ball');
      fallbackPart(ws, 'ShowcaseCylinder', -10, 3, 6, 5, 5, 5, 155, 89, 182, 'Cylinder');
      var sp = null;
      try {
        sp = createInstance('SpawnLocation');
        safeSet(sp, 'Name', 'SpawnLocation');
        safeSet(sp, 'Size', makeV3(6, 1, 6));
        safeSet(sp, 'Parent', ws);
        safeSet(sp, 'Position', makeV3(0, 0.5, 12));
        safeSet(sp, 'Anchored', true);
      } catch (e) { /* optional */ }
      void bp; void sp;
    } else if (id === 'house') {
      ensureBaseplate(ws);
      fallbackPart(ws, 'Floor', 0, 0.5, 0, 16, 1, 12, 150, 100, 60, 'Block');
      fallbackPart(ws, 'WallBack', 0, 4, -5.5, 16, 8, 1, 200, 180, 150, 'Block');
      fallbackPart(ws, 'WallLeft', -7.5, 4, 0, 1, 8, 12, 200, 180, 150, 'Block');
      fallbackPart(ws, 'WallRight', 7.5, 4, 0, 1, 8, 12, 200, 180, 150, 'Block');
      fallbackPart(ws, 'WallFrontLeft', -4.5, 4, 5.5, 7, 8, 1, 200, 180, 150, 'Block');
      fallbackPart(ws, 'WallFrontRight', 4.5, 4, 5.5, 7, 8, 1, 200, 180, 150, 'Block');
      fallbackPart(ws, 'Roof', 0, 9, 0, 18, 1, 14, 160, 60, 40, 'Wedge');
    } else if (id === 'killbrick') {
      ensureBaseplate(ws);
      var kb = fallbackPart(ws, 'KillBrick', 0, 2.5, 0, 6, 4, 6, 220, 30, 30, 'Block');
      safeSet(kb, 'Transparency', 0.25);
    } else if (id === 'door') {
      ensureBaseplate(ws);
      fallbackPart(ws, 'Door', 6, 3, 0, 1, 6, 5, 130, 85, 40, 'Block');
      var btn = fallbackPart(ws, 'DoorButton', 0, 1, 5, 3, 1, 3, 40, 200, 90, 'Cylinder');
      try {
        var det = createInstance('ClickDetector');
        safeSet(det, 'Name', 'ClickDetector');
        safeSet(det, 'MaxActivationDistance', 32);
        safeSet(det, 'Parent', btn);
      } catch (e) { /* optional */ }
    } else {
      ensureBaseplate(ws);
    }
  }
  function templateCandidates(T) {
    var outArr = [];
    function push(k) { if (k && outArr.indexOf(String(k)) < 0) outArr.push(String(k)); }
    try {
      if (Array.isArray(T.list)) T.list.forEach(function (x) { push(typeof x === 'string' ? x : (x && (x.id || x.Id || x.name || x.Name))); });
      if (Array.isArray(T.ids)) T.ids.forEach(push);
      if (Array.isArray(T.templates)) T.templates.forEach(function (x) { push(typeof x === 'string' ? x : (x && (x.id || x.Id || x.name || x.Name))); });
      Object.keys(T).forEach(function (k) {
        if (['build', 'create', 'spawn', 'apply', 'list', 'ids', 'templates'].indexOf(k) < 0) push(k);
      });
    } catch (e) {}
    return outArr;
  }
  function resolveTemplateId(T, def) {
    var cands = templateCandidates(T);
    var i;
    for (i = 0; i < cands.length; i++) if (cands[i].toLowerCase() === def.id.toLowerCase()) return cands[i];
    for (i = 0; i < cands.length; i++) {
      var low = cands[i].toLowerCase();
      for (var j = 0; j < def.keywords.length; j++) if (low.indexOf(def.keywords[j]) >= 0) return cands[i];
    }
    return def.id;
  }
  function afterTemplate(label, usedFallback) {
    syncNow();
    renderTree();
    renderProps();
    refreshScriptList(false);
    markDirty();
    updateStatus();
    out('info', 'Built template: ' + label + (usedFallback ? ' (fallback builder — BF.Templates unavailable)' : ''));
  }
  function buildTemplate(def) {
    var B = getBF();
    var T = B && B.Templates;
    if (T) {
      try {
        var targetId = resolveTemplateId(T, def);
        var fn = isFn(T.build) ? T.build : (isFn(T.create) ? T.create : null);
        if (fn) {
          var res = fn.call(T, targetId, getGame());
          if (res === false) throw new Error('BF.Templates.build returned false for "' + targetId + '"');
          afterTemplate(def.label, false);
          return true;
        }
        if (typeof T[targetId] === 'function') { T[targetId](getGame()); afterTemplate(def.label, false); return true; }
        if (T[targetId] && isFn(T[targetId].build)) { T[targetId].build(getGame()); afterTemplate(def.label, false); return true; }
        throw new Error('BF.Templates has no build() for "' + targetId + '"');
      } catch (e) {
        out('warn', 'Template "' + def.label + '" unavailable (' + e.message + ') — using fallback builder.');
      }
    }
    try {
      fallbackBuild(def);
      afterTemplate(def.label, true);
      return true;
    } catch (e2) {
      out('error', 'Template "' + def.label + '" failed: ' + e2.message);
      return false;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Save / Load / Share / New / Delete / Duplicate / Anchor            */
  /* ------------------------------------------------------------------ */
  function getSaveData() {
    try {
      if (state.engine && isFn(state.engine.savePlaceData)) return state.engine.savePlaceData();
    } catch (e) { throw e; }
    var B = getBF();
    if (B && isFn(B.SavePlace)) return B.SavePlace(getGame());
    throw new Error('savePlaceData is unavailable (engine.savePlaceData and BF.SavePlace missing)');
  }
  function savePlace() {
    var data;
    try { data = getSaveData(); }
    catch (e) { out('error', 'Save failed: ' + e.message); return; }
    try {
      var text = JSON.stringify(data, null, 2);
      var blob = new Blob([text], { type: 'application/json' });
      var url = (typeof URL !== 'undefined' && URL.createObjectURL) ? URL.createObjectURL(blob) : null;
      var a = document.createElement('a');
      a.href = url || 'data:application/json;charset=utf-8,' + encodeURIComponent(text);
      a.download = 'place.bfplace.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (url && URL.revokeObjectURL) setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) {} }, 1000);
      clearDirty();
      out('info', 'Place saved as place.bfplace.json');
    } catch (e) {
      out('error', 'Save failed: ' + e.message);
    }
  }
  function loadPlaceData(data) {
    try {
      if (state.engine && isFn(state.engine.loadPlaceData)) { state.engine.loadPlaceData(data); return true; }
    } catch (e) { throw e; }
    var B = getBF();
    if (B && isFn(B.LoadPlace)) { B.LoadPlace(data); return true; }
    if (B && isFn(B.loadPlaceData)) { B.loadPlaceData(data); return true; }
    throw new Error('loadPlaceData is unavailable (engine.loadPlaceData missing)');
  }
  function handleLoadedText(text) {
    var data;
    try { data = JSON.parse(text); }
    catch (e) { out('error', 'Load failed: invalid JSON — ' + e.message); return; }
    try {
      loadPlaceData(data);
      state.selected = null;
      state.currentScript = null;
      state.editorDirty = false;
      syncNow();
      renderTree();
      renderProps();
      refreshScriptList(false);
      clearDirty();
      updateStatus();
      out('info', 'Place loaded.');
    } catch (e) {
      out('error', 'Load failed: ' + e.message);
    }
  }
  function handleLoadFile() {
    var input = refs.fileInput;
    if (!input || !input.files || !input.files.length) return;
    var file = input.files[0];
    try { input.value = ''; } catch (e) {}
    function viaReader() {
      try {
        var reader = new FileReader();
        reader.onload = function () { handleLoadedText(String(reader.result || '')); };
        reader.onerror = function () { out('error', 'Load failed: could not read file.'); };
        reader.readAsText(file);
      } catch (e) { out('error', 'Load failed: ' + e.message); }
    }
    if (file && isFn(file.text)) {
      try {
        var p = file.text();
        if (p && isFn(p.then)) {
          p.then(function (t) { handleLoadedText(String(t)); }, function () { viaReader(); });
          return;
        }
        handleLoadedText(String(p));
        return;
      } catch (e) { viaReader(); return; }
    }
    viaReader();
  }
  function sharePlace() {
    var data;
    try { data = getSaveData(); }
    catch (e) { out('error', 'Share failed: ' + e.message); return; }
    var code;
    try {
      var B = getBF();
      if (B && B.Network && isFn(B.Network.makeShareCode)) code = B.Network.makeShareCode(data);
      else code = JSON.stringify(data);
    } catch (e) { out('error', 'Share failed: ' + e.message); return; }
    code = String(code);
    function fallbackPrompt() {
      if (typeof prompt === 'function') prompt('Copy share code:', code);
      else out('warn', 'Share code ready (' + code.length + ' chars) but clipboard/prompt unavailable.');
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && isFn(navigator.clipboard.writeText)) {
        navigator.clipboard.writeText(code).then(function () {
          out('info', 'Share code copied to clipboard.');
        }, function () {
          fallbackPrompt();
          out('info', 'Share code ready — copy it from the dialog.');
        });
      } else fallbackPrompt();
    } catch (e) { fallbackPrompt(); }
  }
  function importShareCode() {
    if (typeof prompt !== 'function') { out('warn', 'Import unavailable: no prompt() in this browser.'); return; }
    var code = prompt('Paste a BloxIt share code (BF1.…):');
    if (!code) return;
    code = String(code).trim();
    var data;
    try {
      var B = getBF();
      if (code.indexOf('BF1.') === 0 && B && B.Network && isFn(B.Network.decodeShareCode)) data = B.Network.decodeShareCode(code);
      else data = JSON.parse(code);
    } catch (e) { out('error', 'Import failed: ' + e.message); return; }
    if (typeof confirm === 'function') {
      var ok = false;
      try { ok = confirm('Load this shared place? Your current place will be replaced (Save first if you need it).'); } catch (e) { ok = false; }
      if (!ok) return;
    }
    try {
      if (state.engine && isFn(state.engine.loadPlaceData)) state.engine.loadPlaceData(data);
      else if (B && isFn(B.LoadPlace)) B.LoadPlace(getGame(), data);
      else throw new Error('engine.loadPlaceData is unavailable');
      refresh();
      out('info', 'Shared place loaded! Press Play to try it.');
    } catch (e) { out('error', 'Import failed: ' + e.message); }
  }
  function newPlace() {
    if (typeof confirm === 'function') {
      var ok = false;
      try { ok = confirm('Start a new empty place? Unsaved changes lost.'); } catch (e) { ok = false; }
      if (!ok) return;
    }
    try {
      if (state.engine && isFn(state.engine.newPlace)) state.engine.newPlace();
      else {
        var B = getBF();
        if (B && isFn(B.NewPlace)) B.NewPlace(getGame());
        else throw new Error('engine.newPlace is unavailable');
      }
      state.selected = null;
      state.currentScript = null;
      state.editorDirty = false;
      syncNow();
      renderTree();
      renderProps();
      refreshScriptList(false);
      clearDirty();
      updateStatus();
      out('info', 'New place created.');
    } catch (e) {
      out('error', 'New Place failed: ' + e.message);
    }
  }
  function isServiceInstance(inst) {
    if (!inst) return false;
    var game = getGame();
    if (game && inst.Parent === game && SERVICE_CLASSES.indexOf(classOf(inst)) >= 0) return true;
    return SERVICE_CLASSES.indexOf(classOf(inst)) >= 0 && game && inst.Parent === game;
  }
  function deleteSelected() {
    var inst = getSelectedInst();
    if (!inst) { out('warn', 'Nothing selected to delete.'); return false; }
    var game = getGame();
    if (inst === game) { out('warn', 'Cannot delete the DataModel.'); return false; }
    if (isServiceInstance(inst)) { out('warn', 'Cannot delete service "' + nameOf(inst) + '".'); return false; }
    if (hasRuntimeAncestor(inst)) { out('warn', 'Cannot delete runtime object "' + nameOf(inst) + '".'); return false; }
    var label = nameOf(inst);
    try {
      if (isFn(inst.Destroy)) inst.Destroy();
      else {
        var parent = inst.Parent;
        if (parent && Array.isArray(parent.Children)) {
          var idx = parent.Children.indexOf(inst);
          if (idx >= 0) parent.Children.splice(idx, 1);
        }
        try { inst.Parent = null; } catch (e) {}
      }
    } catch (e) {
      out('error', 'Delete failed: ' + e.message);
      return false;
    }
    state.selected = null;
    try { if (state.engine && isFn(state.engine.select)) state.engine.select(null); } catch (e2) {}
    syncNow();
    renderTree();
    renderProps();
    if (state.currentScript === inst) { state.currentScript = null; if (refs.scriptText) refs.scriptText.value = ''; }
    refreshScriptList(false);
    markDirty();
    updateStatus();
    out('info', 'Deleted ' + label);
    return true;
  }
  function duplicateSelected() {
    var inst = getSelectedInst();
    if (!inst) { out('warn', 'Nothing selected to duplicate.'); return null; }
    if (hasRuntimeAncestor(inst)) { out('warn', 'Cannot duplicate runtime object "' + nameOf(inst) + '".'); return null; }
    if (!isFn(inst.Clone)) { out('warn', 'Duplicate unavailable: ' + classOf(inst) + ' has no Clone().'); return null; }
    var clone = null;
    try { clone = inst.Clone(); }
    catch (e) { out('error', 'Duplicate failed: ' + e.message); return null; }
    if (!clone) { out('warn', 'Duplicate unavailable: Clone() returned nothing.'); return null; }
    /* Roblox-like: clone keeps the same Name. Offset parts/models by +2 on X. */
    var parent = inst.Parent || workspaceInst() || getGame();
    if (parent) safeSet(clone, 'Parent', parent);
    try { delete clone._bfId; } catch (e2) {}
    var movable = [];
    if (isPartLike(clone)) movable.push(clone);
    else descendantsOf(clone).forEach(function (d) { if (isPartLike(d)) movable.push(d); });
    movable.forEach(function (p) {
      var pos = readPos(p);
      safeSet(p, 'Position', makeV3(pos.x + 2, pos.y, pos.z));
    });
    syncNow();
    renderTree();
    selectInst(clone);
    markDirty();
    updateStatus();
    out('info', 'Duplicated ' + nameOf(clone));
    return clone;
  }
  function toggleAnchor() {
    var inst = getSelectedInst();
    if (!inst) { out('warn', 'Nothing selected. Select a Part to toggle Anchor.'); return; }
    if (!isPartLike(inst)) { out('warn', 'Anchor applies to Parts only ("' + nameOf(inst) + '" is a ' + classOf(inst) + ').'); return; }
    var next = !getProp(inst, 'Anchored');
    if (!applyProp(inst, 'Anchored', next)) return;
    updateAnchorBtn();
    renderProps();
    out('info', (next ? 'Anchored ' : 'Unanchored ') + nameOf(inst));
  }
  function focusInstanceSafe(inst) {
    if (!inst) return;
    try {
      if (state.engine && isFn(state.engine.focusInstance)) { state.engine.focusInstance(inst); return; }
    } catch (e) {}
    try {
      var r = renderer();
      if (r && r.studioCam) {
        var pos = isPartLike(inst) ? readPos(inst) : null;
        if (pos) {
          if (r.studioCam.target && typeof r.studioCam.target === 'object') {
            try { r.studioCam.target.x = pos.x; r.studioCam.target.y = pos.y; r.studioCam.target.z = pos.z; }
            catch (e2) { r.studioCam.target = makeV3(pos.x, pos.y, pos.z); }
          } else r.studioCam.target = makeV3(pos.x, pos.y, pos.z);
          out('info', 'Focused ' + nameOf(inst));
          return;
        }
      }
    } catch (e3) {}
    out('warn', 'Focus is unavailable for "' + nameOf(inst) + '".');
  }

  /* ------------------------------------------------------------------ */
  /* Pointer tools on the 3D canvas                                     */
  /* ------------------------------------------------------------------ */
  function canvasEl() {
    var r = renderer();
    if (r && r.domElement) return r.domElement;
    if (r && r.canvas) return r.canvas;
    if (refs.root && refs.root.parentNode) return refs.root.parentNode.querySelector('canvas');
    if (typeof document !== 'undefined') return document.querySelector('canvas');
    return null;
  }
  function pickAt(clientX, clientY) {
    var canvas = state.canvasBound || canvasEl();
    var r = renderer();
    if (!canvas || !r || !isFn(r.pick)) return null;
    var rect = null;
    try { rect = canvas.getBoundingClientRect(); } catch (e) {}
    var x = rect ? clientX - rect.left : clientX;
    var y = rect ? clientY - rect.top : clientY;
    try {
      var hit = r.pick(x, y);
      if (hit && hit.instance) return hit;
      if (hit && hit.part) return { instance: hit.part, point: hit.point };
      if (hit && hit.object) return { instance: hit.object, point: hit.point };
      if (hit && (hit.ClassName !== undefined || hit.Name !== undefined || hit.Position !== undefined)) {
        return { instance: hit, point: hit.point || null };
      }
      return hit || null;
    } catch (e2) { return null; }
  }
  function rayPlanePoint(clientX, clientY, planeY) {
    /* Raw-WebGL renderer: build the pick ray from the camera façade (no THREE.Raycaster).
       Camera basis from studio yaw/pitch: fwd=(-sinY*cosP, sinP, -cosY*cosP), right=(cosY,0,-sinY). */
    var r = renderer();
    var canvas = state.canvasBound || canvasEl();
    if (!r || !r.camera || !r.camera.position || !canvas) return null;
    try {
      var rect = canvas.getBoundingClientRect();
      if (!rect || !rect.width || !rect.height) return null;
      var ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
      var ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);
      var sc = r.studioCam || { yaw: 0, pitch: 0 };
      var yaw = sc.yaw || 0, pitch = sc.pitch || 0;
      var cp = Math.cos(pitch);
      var fwd = [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
      var right = [Math.cos(yaw), 0, -Math.sin(yaw)];
      var upCam = [
        right[1] * fwd[2] - right[2] * fwd[1],
        right[2] * fwd[0] - right[0] * fwd[2],
        right[0] * fwd[1] - right[1] * fwd[0]
      ];
      var fovRad = ((r.camera.fov || 70) * Math.PI) / 180;
      var tanV = Math.tan(fovRad / 2), tanH = tanV * (rect.width / rect.height);
      var dir = [
        fwd[0] + right[0] * ndcX * tanH + upCam[0] * ndcY * tanV,
        fwd[1] + right[1] * ndcX * tanH + upCam[1] * ndcY * tanV,
        fwd[2] + right[2] * ndcX * tanH + upCam[2] * ndcY * tanV
      ];
      var dl = Math.sqrt(dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2]);
      if (!dl) return null;
      dir = [dir[0] / dl, dir[1] / dl, dir[2] / dl];
      if (Math.abs(dir[1]) < 1e-6) return null;
      var o = r.camera.position;
      var t = (planeY - o.y) / dir[1];
      if (!(t > 0)) return null;
      return { x: o.x + dir[0] * t, y: o.y + dir[1] * t, z: o.z + dir[2] * t };
    } catch (e) { return null; }
  }
  function applyRotate(inst, snapshot, rawRad) {
    var done = false;
    var pos = snapshot.pos;
    var yawRad = snapshot.cfAngles.yaw + rawRad;
    var pitchRad = snapshot.cfAngles.pitch;
    var rollRad = snapshot.cfAngles.roll;
    if (inst.CFrame !== null && inst.CFrame !== undefined) {
      var cf = makeCFrame(makeV3(pos.x, pos.y, pos.z), yawRad, pitchRad, rollRad);
      if (cf) { safeSet(inst, 'CFrame', cf); done = true; }
    }
    /* Only fall back to Orientation when CFrame was unavailable: in this core
       Orientation is a view of CFrame (x=yaw, y=pitch, z=roll degrees), so
       writing both would clobber the yaw just set via CFrame. */
    if (!done) {
      var orientNow = getProp(inst, 'Orientation');
      if (orientNow !== undefined && orientNow !== null) {
        safeSet(inst, 'Orientation', makeV3(snapshot.orientDeg.x + rawRad * DEG, snapshot.orientDeg.y, snapshot.orientDeg.z));
        done = true;
      }
    }
    if (!done && !snapshot.warned) {
      snapshot.warned = true;
      out('warn', 'Rotate unavailable: part has no CFrame/Orientation support.');
    }
  }
  function startDrag(e, target, hit) {
    var pos = readPos(target);
    var sizeV = vecOf(getProp(target, 'Size'), { x: 1, y: 1, z: 1 });
    var grab = { x: 0, z: 0 };
    var hp = hit && hit.point ? vecOf(hit.point, null) : null;
    var planePt = rayPlanePoint(e.clientX, e.clientY, pos.y);
    if (hp && (hp.x !== 0 || hp.y !== 0 || hp.z !== 0)) { grab.x = hp.x - pos.x; grab.z = hp.z - pos.z; }
    else if (planePt) { grab.x = planePt.x - pos.x; grab.z = planePt.z - pos.z; }
    drag = {
      mode: state.toolMode, target: target,
      startX: e.clientX, startY: e.clientY, moved: false, warned: false,
      pos: pos, size: sizeV,
      orientDeg: readOrientationDeg(target),
      cfAngles: readCFrameAngles(target),
      grab: grab
    };
    updateCanvasCursor();
  }
  function onCanvasPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return; /* never block right-button orbit */
    if (safeIsPlaying()) return;
    if (!state.canvasBound) return;
    var hit = pickAt(e.clientX, e.clientY);
    var hitInst = hit && hit.instance ? hit.instance : null;
    if (!hitInst) {
      if (state.toolMode === 'select') selectInst(null);
      else if (isPartLike(state.selected)) { startDrag(e, state.selected, hit); if (e.preventDefault) e.preventDefault(); }
      return;
    }
    if (state.toolMode === 'select') { selectInst(hitInst); return; }
    if (isPartLike(hitInst) || getProp(hitInst, 'Position') !== undefined) {
      selectInst(hitInst);
      startDrag(e, hitInst, hit);
      if (e.preventDefault) e.preventDefault();
    } else if (isPartLike(state.selected)) {
      startDrag(e, state.selected, hit);
      if (e.preventDefault) e.preventDefault();
    } else {
      selectInst(hitInst);
    }
  }
  function onWindowPointerMove(e) {
    if (!drag) return;
    if (safeIsPlaying()) { drag = null; updateCanvasCursor(); return; }
    var dx = e.clientX - drag.startX;
    var dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
    var target = drag.target;
    if (drag.mode === 'move') {
      if (e.shiftKey) {
        safeSet(target, 'Position', makeV3(drag.pos.x, drag.pos.y + (drag.startY - e.clientY) * 0.1, drag.pos.z));
      } else {
        var pt = rayPlanePoint(e.clientX, e.clientY, drag.pos.y);
        var nx, nz;
        if (pt) { nx = pt.x - drag.grab.x; nz = pt.z - drag.grab.z; }
        else { nx = drag.pos.x + dx * 0.025; nz = drag.pos.z + dy * 0.025; }
        safeSet(target, 'Position', makeV3(nx, drag.pos.y, nz));
      }
      scheduleSync();
    } else if (drag.mode === 'rotate') {
      var raw = dx * 0.01;
      if (e.shiftKey) raw = Math.round(raw / (Math.PI / 12)) * (Math.PI / 12);
      applyRotate(target, drag, raw);
      scheduleSync();
    } else if (drag.mode === 'resize') {
      var delta = dx * 0.1;
      var axis = e.shiftKey ? 'z' : ((e.ctrlKey || e.metaKey) ? 'y' : 'x');
      var ns = { x: drag.size.x, y: drag.size.y, z: drag.size.z };
      ns[axis] = clamp(drag.size[axis] + delta, 0.2, 200);
      safeSet(target, 'Size', makeV3(ns.x, ns.y, ns.z));
      scheduleSync();
    }
  }
  function onWindowPointerUp() {
    if (!drag) return;
    var moved = drag.moved;
    var wasTarget = drag.target;
    drag = null;
    updateCanvasCursor();
    if (moved) {
      markDirty();
      syncNow();
      renderProps();
      updateStatus();
      void wasTarget;
    }
  }
  function setupPointerTools() {
    var canvas = canvasEl();
    if (!canvas || state.canvasBound === canvas) { if (canvas) state.canvasBound = canvas; return; }
    if (state.canvasBound && isFn(state.canvasBound.removeEventListener)) {
      try { state.canvasBound.removeEventListener('pointerdown', onCanvasPointerDown); } catch (e) {}
    }
    state.canvasBound = canvas;
    try { canvas.addEventListener('pointerdown', onCanvasPointerDown); } catch (e2) {}
    updateCanvasCursor();
  }

  /* ------------------------------------------------------------------ */
  /* Keyboard shortcuts                                                 */
  /* ------------------------------------------------------------------ */
  function isTypingTarget(t) {
    if (!t) return false;
    var tag = (t.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (t.isContentEditable) return true;
    return false;
  }
  function onKeyDown(e) {
    if (!state.initialized) return;
    if (isTypingTarget(e.target)) return;
    var mod = e.ctrlKey || e.metaKey;
    var code = e.code || '';
    var key = e.key || '';
    if (mod && (key === 'd' || key === 'D' || code === 'KeyD')) {
      if (e.preventDefault) e.preventDefault();
      duplicateSelected();
      return;
    }
    if (mod && (key === 's' || key === 'S' || code === 'KeyS')) {
      if (e.preventDefault) e.preventDefault();
      savePlace();
      return;
    }
    if (key === 'Delete' || key === 'Backspace') {
      if (e.preventDefault) e.preventDefault();
      deleteSelected();
      return;
    }
    if (!mod && !e.altKey && (code === 'KeyF' || key === 'f' || key === 'F')) {
      var sel = getSelectedInst();
      if (sel) focusInstanceSafe(sel);
      return;
    }
    var toolMap = { Digit1: 'select', Digit2: 'move', Digit3: 'resize', Digit4: 'rotate' };
    if (!mod && toolMap[code]) setToolMode(toolMap[code]);
  }

  /* ------------------------------------------------------------------ */
  /* Engine events                                                      */
  /* ------------------------------------------------------------------ */
  function onEngineEvent(ev) {
    if (!ev || !ev.type) return;
    if (ev.type === 'playstate') {
      state.playing = !!ev.playing;
      updatePlayButtons();
    } else if (ev.type === 'select') {
      state.selected = ev.instance || null;
      try { var r = renderer(); if (r && isFn(r.setSelected)) r.setSelected(state.selected); } catch (e) {}
      syncSelectionUI(state.selected, true);
    } else if (ev.type === 'output') {
      var sup = state.suppressOutput;
      if (sup && sup.level === ev.level && sup.message === String(ev.message) && Date.now() < sup.until) {
        state.suppressOutput = null;
        return;
      }
      appendOutput(ev.level || 'info', ev.message, ev.source || null);
    } else if (ev.type === 'placeLoaded') {
      state.selected = null;
      state.currentScript = null;
      state.editorDirty = false;
      clearDirty();
      syncNow();
      renderTree();
      renderProps();
      refreshScriptList(false);
      updateStatus();
      updatePlayButtons();
    }
  }

  /* ------------------------------------------------------------------ */
  /* DOM skeleton                                                       */
  /* ------------------------------------------------------------------ */
  function buildSkeletonHtml() {
    var h = [];
    h.push('<header class="bf-ribbon">');
    h.push('<div class="bf-ribbon-top">');
    h.push('<div class="bf-brand"><span class="bf-logo">B</span><span class="bf-brand-text">BLOXIT STUDIO</span></div>');
    h.push('<div class="bf-ribbon-actions" role="toolbar" aria-label="Studio actions">');
    h.push('<button type="button" class="bf-btn bf-btn-play" data-act="play">▶ Play</button>');
    h.push('<button type="button" class="bf-btn bf-btn-stop" data-act="stop" disabled>■ Stop</button>');
    h.push('<span class="bf-sep"></span>');
    h.push('<button type="button" class="bf-btn" data-act="save">Save</button>');
    h.push('<button type="button" class="bf-btn" data-act="load">Load</button>');
    h.push('<input type="file" class="bf-file-input" accept=".json,.bfplace,application/json" hidden>');
    h.push('<button type="button" class="bf-btn" data-act="share">Share Code</button>');
    h.push('<button type="button" class="bf-btn" data-act="importcode">Import Code</button>');
    h.push('<button type="button" class="bf-btn" data-act="new">New Place</button>');
    h.push('<span class="bf-sep"></span>');
    h.push('<button type="button" class="bf-btn bf-btn-danger" data-act="delete">Delete</button>');
    h.push('<button type="button" class="bf-btn" data-act="duplicate">Duplicate</button>');
    h.push('<button type="button" class="bf-btn" data-act="anchor">Anchor</button>');
    h.push('<span class="bf-sep"></span>');
    h.push('<button type="button" class="bf-btn" data-act="blocks" title="Kid-friendly block coding">🧱 Block Coding</button>');
    h.push('<button type="button" class="bf-btn" data-act="creator" title="Easy game creator wizard">🎨 Create-a-Game</button>');
    h.push('</div>');
    h.push('<label class="bf-shadows-label"><input type="checkbox" class="bf-checkbox bf-shadows-check"> Shadows</label>');
    h.push('</div>');
    h.push('<div class="bf-ribbon-home">');
    h.push('<div class="bf-home-tab">Home</div>');
    h.push('<div class="bf-ribbon-section"><div class="bf-section-label">Insert</div><div class="bf-btn-row">');
    INSERT_DEFS.forEach(function (d) {
      h.push('<button type="button" class="bf-btn bf-insert-btn" data-insert="' + d.kind + '">' + escapeHtml(d.label) + '</button>');
    });
    h.push('</div></div>');
    h.push('<div class="bf-ribbon-section"><div class="bf-section-label">Toolbox</div><div class="bf-btn-row">');
    TEMPLATE_DEFS.forEach(function (d) {
      h.push('<button type="button" class="bf-btn bf-template-btn" data-template="' + escapeHtml(d.id) + '" data-template-label="' + escapeHtml(d.label) + '">' + escapeHtml(d.label) + '</button>');
    });
    h.push('</div></div>');
    h.push('<div class="bf-ribbon-section"><div class="bf-section-label">Tool</div><div class="bf-btn-row bf-segmented" role="group" aria-label="Tool mode">');
    TOOL_DEFS.forEach(function (t) {
      h.push('<button type="button" class="bf-btn bf-tool-btn' + (t.mode === 'select' ? ' bf-active' : '') + '" data-toolmode="' + t.mode + '" aria-pressed="' + (t.mode === 'select' ? 'true' : 'false') + '">' + t.label + '</button>');
    });
    h.push('</div></div>');
    h.push('</div>');
    h.push('</header>');

    h.push('<div class="bf-main">');
    h.push('<aside class="bf-panel bf-explorer">');
    h.push('<div class="bf-panel-head"><div class="bf-panel-title">EXPLORER</div>');
    h.push('<input type="text" class="bf-input bf-filter-input" placeholder="Filter…" spellcheck="false"></div>');
    h.push('<div class="bf-tree-wrap"><ul class="bf-tree bf-tree-list"></ul></div>');
    h.push('</aside>');
    h.push('<div class="bf-viewport-spacer" aria-hidden="true"></div>');
    h.push('<aside class="bf-panel bf-props">');
    h.push('<div class="bf-panel-head"><div class="bf-panel-title">PROPERTIES</div><div class="bf-panel-sub bf-props-sub">Nothing selected</div></div>');
    h.push('<div class="bf-props-body"></div>');
    h.push('</aside>');
    h.push('</div>');

    h.push('<section class="bf-bottom">');
    h.push('<div class="bf-tabs" role="tablist">');
    h.push('<button type="button" class="bf-tab-btn bf-active" data-bottomtab="output" role="tab">Output</button>');
    h.push('<button type="button" class="bf-tab-btn" data-bottomtab="script" role="tab">Script Editor</button>');
    h.push('<span class="bf-tabs-spacer"></span>');
    h.push('<span class="bf-bottom-hint">BloxIt Studio</span>');
    h.push('</div>');
    h.push('<div class="bf-pane bf-output-pane bf-active">');
    h.push('<div class="bf-pane-toolbar"><span class="bf-pane-title">Output</span><button type="button" class="bf-btn bf-clear-output-btn">Clear</button></div>');
    h.push('<div class="bf-output-lines" aria-live="polite"></div>');
    h.push('</div>');
    h.push('<div class="bf-pane bf-script-pane">');
    h.push('<div class="bf-pane-toolbar bf-script-toolbar">');
    h.push('<select class="bf-input bf-script-select" aria-label="Script"></select>');
    h.push('<button type="button" class="bf-btn bf-script-refresh-btn">Refresh</button>');
    h.push('<button type="button" class="bf-btn bf-btn-primary bf-script-save-btn">Save Script</button>');
    h.push('<select class="bf-input bf-snippet-select" aria-label="Insert snippet"></select>');
    h.push('<button type="button" class="bf-btn bf-script-compile-btn">Compile Check</button>');
    h.push('<span class="bf-script-status"></span>');
    h.push('</div>');
    h.push('<textarea class="bf-script-textarea" spellcheck="false" placeholder="// Select a Script, then write code here…"></textarea>');
    h.push('</div>');
    h.push('</section>');

    h.push('<footer class="bf-status">');
    h.push('<span class="bf-status-item bf-status-selected">Selected: none</span>');
    h.push('<span class="bf-status-item bf-status-tool">Tool: Select</span>');
    h.push('<span class="bf-status-item bf-status-play">■ Stopped</span>');
    h.push('<span class="bf-status-item bf-status-count">Objects: 0</span>');
    h.push('</footer>');
    return h.join('');
  }

  function resolveEngine(mountEl, engine) {
    if (engine && (engine.game || engine.renderer || isFn(engine.play) || isFn(engine.onEvent))) return engine;
    if (mountEl && mountEl.BFEngine) return mountEl.BFEngine;
    try { if (typeof window !== 'undefined' && window.BFEngine) return window.BFEngine; } catch (e) {}
    var B = getBF();
    if (B && B.BFEngine) return B.BFEngine;
    if (engine) return engine;
    return null;
  }
  function resolveMount(mountEl, engine) {
    if (mountEl && typeof mountEl === 'string') {
      return document.getElementById(mountEl) || document.querySelector(mountEl);
    }
    if (mountEl && isFn(mountEl.appendChild)) return mountEl;
    if (mountEl && mountEl.game && !mountEl.appendChild) return resolveMount(null, mountEl);
    try { if (typeof window !== 'undefined' && window.BFEngine && window.BFEngine.studioMount) return window.BFEngine.studioMount; } catch (e) {}
    return document.getElementById('studioMount');
  }

  function bindRibbonActions() {
    qAll('[data-act]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var act = btn.getAttribute('data-act');
        if (act === 'play') {
          try {
            if (state.engine && isFn(state.engine.play)) state.engine.play();
            else out('warn', 'Play is unavailable (engine.play missing).');
          } catch (e) { out('error', 'Play failed: ' + e.message); }
          updatePlayButtons();
        } else if (act === 'stop') {
          try {
            if (state.engine && isFn(state.engine.stop)) state.engine.stop();
            else out('warn', 'Stop is unavailable (engine.stop missing).');
          } catch (e) { out('error', 'Stop failed: ' + e.message); }
          drag = null;
          updatePlayButtons();
        } else if (act === 'save') savePlace();
        else if (act === 'load') { if (refs.fileInput) refs.fileInput.click(); }
        else if (act === 'share') sharePlace();
        else if (act === 'importcode') importShareCode();
        else if (act === 'new') newPlace();
        else if (act === 'delete') deleteSelected();
        else if (act === 'duplicate') duplicateSelected();
        else if (act === 'anchor') toggleAnchor();
        else if (act === 'blocks') {
          if (window.BF && BF.Blocks && BF.Blocks.open) BF.Blocks.open();
          else out('warn', 'Block Coding unavailable (blocks.js not loaded).');
        } else if (act === 'creator') {
          if (window.BF && BF.Creator && BF.Creator.open) BF.Creator.open();
          else out('warn', 'Create-a-Game unavailable (creator.js not loaded).');
        }
      });
    });
    if (refs.fileInput) refs.fileInput.addEventListener('change', handleLoadFile);
    if (refs.shadowsCheck) {
      refs.shadowsCheck.addEventListener('change', function () { setShadowsFromUI(refs.shadowsCheck.checked); });
    }
    qAll('[data-insert]').forEach(function (b) {
      b.addEventListener('click', function () { insertPart(b.getAttribute('data-insert')); });
    });
    qAll('[data-template]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-template');
        var label = b.getAttribute('data-template-label') || id;
        var def = null;
        TEMPLATE_DEFS.forEach(function (d) { if (d.id === id) def = d; });
        if (!def) def = { id: id, label: label, keywords: [String(id).toLowerCase()] };
        buildTemplate(def);
      });
    });
    qAll('[data-toolmode]').forEach(function (b) {
      b.addEventListener('click', function () { setToolMode(b.getAttribute('data-toolmode')); });
    });
    qAll('[data-bottomtab]').forEach(function (b) {
      b.addEventListener('click', function () { switchBottomTab(b.getAttribute('data-bottomtab')); });
    });
    if (refs.clearOutputBtn) {
      refs.clearOutputBtn.addEventListener('click', function () {
        if (refs.outputLines) refs.outputLines.innerHTML = '';
      });
    }
    if (refs.scriptSelect) {
      refs.scriptSelect.addEventListener('change', function () {
        var inst = findById(refs.scriptSelect.value);
        if (inst) loadScriptEditor(inst, true);
      });
    }
    if (refs.scriptRefreshBtn) refs.scriptRefreshBtn.addEventListener('click', function () {
      refreshScriptList(false);
      refreshSnippetList();
      out('info', 'Script list refreshed (' + collectScripts().length + ' script(s)).');
    });
    if (refs.scriptSaveBtn) refs.scriptSaveBtn.addEventListener('click', saveScriptFromEditor);
    if (refs.scriptCompileBtn) refs.scriptCompileBtn.addEventListener('click', compileCheckFromEditor);
    if (refs.snippetSelect) {
      refs.snippetSelect.addEventListener('change', function () {
        var v = refs.snippetSelect.value;
        insertSnippet(v);
        refs.snippetSelect.value = '';
      });
    }
    if (refs.scriptText) {
      refs.scriptText.addEventListener('input', function () {
        state.editorDirty = true;
        if (state.currentScript) setScriptStatus('Editing: ' + nameOf(state.currentScript) + ' (unsaved changes)', 'warn');
      });
    }
    if (refs.filterInput) refs.filterInput.addEventListener('input', function () { renderTree(); });
  }

  function rowFromEvent(e) {
    var t = e.target;
    if (!t || !t.closest) return null;
    return t.closest('[data-bf-id]');
  }
  function bindTreeEvents() {
    var wrap = refs.treeWrap;
    if (!wrap) return;
    wrap.addEventListener('click', function (e) {
      var row = rowFromEvent(e);
      if (!row) return;
      var inst = findById(row.getAttribute('data-bf-id'));
      if (!inst) return;
      if (hasRuntimeAncestor(inst)) return;
      selectInst(inst);
    });
    wrap.addEventListener('dblclick', function (e) {
      var row = rowFromEvent(e);
      if (!row) return;
      var inst = findById(row.getAttribute('data-bf-id'));
      if (!inst || hasRuntimeAncestor(inst)) return;
      var nameEl = e.target && isFn(e.target.closest) ? e.target.closest('.bf-tree-name') : null;
      if (nameEl) {
        if (typeof prompt !== 'function') { out('warn', 'Rename is unavailable (prompt missing).'); return; }
        var nn = null;
        try { nn = prompt('Rename instance:', nameOf(inst)); } catch (err) { nn = null; }
        if (nn === null || nn === undefined) return;
        nn = String(nn).trim();
        if (!nn) { out('warn', 'Name cannot be empty.'); return; }
        if (applyProp(inst, 'Name', nn)) out('info', 'Renamed to ' + nn);
        return;
      }
      selectInst(inst);
      focusInstanceSafe(inst);
    });
    wrap.addEventListener('dragstart', function (e) {
      var row = rowFromEvent(e);
      if (!row) return;
      var id = row.getAttribute('data-bf-id');
      state.draggedId = id;
      try {
        if (e.dataTransfer) {
          e.dataTransfer.setData('text/plain', id);
          try { e.dataTransfer.effectAllowed = 'move'; } catch (err) {}
        }
      } catch (err2) {}
    });
    wrap.addEventListener('dragover', function (e) {
      var row = rowFromEvent(e);
      var target = null;
      if (row) target = findById(row.getAttribute('data-bf-id'));
      else target = workspaceInst();
      if (!target) return;
      if (DROP_CONTAINERS.indexOf(classOf(target)) < 0) return;
      if (e.preventDefault) e.preventDefault();
      try { if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'; } catch (err) {}
      qAll('.bf-tree-row.bf-drag-over').forEach(function (r) { r.classList.remove('bf-drag-over'); });
      if (row) row.classList.add('bf-drag-over');
    });
    wrap.addEventListener('dragleave', function (e) {
      var row = rowFromEvent(e);
      if (row) row.classList.remove('bf-drag-over');
    });
    wrap.addEventListener('drop', function (e) {
      if (e.preventDefault) e.preventDefault();
      qAll('.bf-tree-row.bf-drag-over').forEach(function (r) { r.classList.remove('bf-drag-over'); });
      var draggedId = state.draggedId;
      try { if (e.dataTransfer && isFn(e.dataTransfer.getData)) draggedId = e.dataTransfer.getData('text/plain') || draggedId; } catch (err) {}
      var dragged = draggedId ? findById(draggedId) : null;
      var row = rowFromEvent(e);
      var target = row ? findById(row.getAttribute('data-bf-id')) : workspaceInst();
      if (!dragged) { out('warn', 'Drop failed: dragged object not found.'); state.draggedId = null; return; }
      if (!target) { out('warn', 'Drop failed: drop target not found.'); state.draggedId = null; return; }
      state.draggedId = null;
      var game = getGame();
      if (dragged === game) { out('warn', 'Cannot move the DataModel.'); return; }
      if (isServiceInstance(dragged)) { out('warn', 'Cannot move service "' + nameOf(dragged) + '".'); return; }
      if (DROP_CONTAINERS.indexOf(classOf(target)) < 0) { out('warn', '"' + nameOf(target) + '" cannot contain objects. Drop onto a Folder, Model or Workspace.'); return; }
      if (target === dragged || isDescendantOf(target, dragged)) { out('warn', 'Cannot move "' + nameOf(dragged) + '" into itself.'); return; }
      if (dragged.Parent === target) return;
      if (applyProp(dragged, 'Parent', target)) {
        syncNow();
        renderTree();
        renderProps();
        updateStatus();
        out('info', 'Moved ' + nameOf(dragged) + ' into ' + nameOf(target));
      }
    });
    wrap.addEventListener('dragend', function () {
      state.draggedId = null;
      qAll('.bf-tree-row.bf-drag-over').forEach(function (r) { r.classList.remove('bf-drag-over'); });
    });
  }

  /* ------------------------------------------------------------------ */
  /* Public API                                                         */
  /* ------------------------------------------------------------------ */
  function refresh() {
    if (!state.initialized || !refs.root) return;
    state.game = getGame();
    setupPointerTools();
    renderTree();
    renderProps();
    refreshScriptList(false);
    refreshSnippetList();
    updatePlayButtons();
    updateAnchorBtn();
    updateStatus();
    setToolMode(state.toolMode);
  }
  function destroy() {
    if (state.unsubscribe) { try { if (isFn(state.unsubscribe)) state.unsubscribe(); } catch (e) {} }
    state.unsubscribe = null;
    if (typeof window !== 'undefined') {
      try { window.removeEventListener('pointermove', onWindowPointerMove); } catch (e2) {}
      try { window.removeEventListener('pointerup', onWindowPointerUp); } catch (e3) {}
    }
    try { document.removeEventListener('keydown', onKeyDown); } catch (e4) {}
    if (state.canvasBound && isFn(state.canvasBound.removeEventListener)) {
      try { state.canvasBound.removeEventListener('pointerdown', onCanvasPointerDown); } catch (e5) {}
    }
    state.canvasBound = null;
    drag = null;
    if (refs.root && refs.root.parentNode) {
      try { refs.root.parentNode.removeChild(refs.root); } catch (e6) {}
    }
    refs = {};
    state.initialized = false;
    state.mounted = false;
  }
  function init(mountEl, engine) {
    /* Defensive argument handling: init(engine) or init('#studioMount', engine). */
    if (mountEl && !engine && (mountEl.game || mountEl.renderer)) { engine = mountEl; mountEl = null; }
    engine = resolveEngine(mountEl, engine);
    var mount = resolveMount(mountEl, engine);
    if (!mount || !isFn(mount.appendChild)) {
      if (typeof console !== 'undefined' && console.error) console.error('[BloxIt Studio] mount element not found.');
      return api;
    }
    if (state.initialized) destroy();
    state.engine = engine || null;
    state.game = getGame();
    state.selected = null;
    state.currentScript = null;
    state.editorDirty = false;
    state.draggedId = null;
    drag = null;

    mount.innerHTML = '';
    var root = makeEl('div', 'bf-studio');
    root.innerHTML = buildSkeletonHtml();
    mount.appendChild(root);
    refs.root = root;
    refs.mount = mount;
    refs.playBtn = q('[data-act="play"]');
    refs.stopBtn = q('[data-act="stop"]');
    refs.saveBtn = q('[data-act="save"]');
    refs.anchorBtn = q('[data-act="anchor"]');
    refs.fileInput = q('.bf-file-input');
    refs.shadowsCheck = q('.bf-shadows-check');
    refs.filterInput = q('.bf-filter-input');
    refs.treeWrap = q('.bf-tree-wrap');
    refs.treeList = q('.bf-tree-list');
    refs.propsBody = q('.bf-props-body');
    refs.propsSub = q('.bf-props-sub');
    refs.outputPane = q('.bf-output-pane');
    refs.scriptPane = q('.bf-script-pane');
    refs.outputLines = q('.bf-output-lines');
    refs.clearOutputBtn = q('.bf-clear-output-btn');
    refs.scriptSelect = q('.bf-script-select');
    refs.scriptRefreshBtn = q('.bf-script-refresh-btn');
    refs.scriptSaveBtn = q('.bf-script-save-btn');
    refs.snippetSelect = q('.bf-snippet-select');
    refs.scriptCompileBtn = q('.bf-script-compile-btn');
    refs.scriptStatus = q('.bf-script-status');
    refs.scriptText = q('.bf-script-textarea');
    refs.statusSelected = q('.bf-status-selected');
    refs.statusTool = q('.bf-status-tool');
    refs.statusPlay = q('.bf-status-play');
    refs.statusCount = q('.bf-status-count');

    state.initialized = true;
    state.mounted = true;

    bindRibbonActions();
    bindTreeEvents();
    setupPointerTools();
    try { if (typeof window !== 'undefined') window.addEventListener('pointermove', onWindowPointerMove); } catch (e) {}
    try { if (typeof window !== 'undefined') window.addEventListener('pointerup', onWindowPointerUp); } catch (e2) {}
    try { document.addEventListener('keydown', onKeyDown); } catch (e3) {}

    try {
      if (state.engine && isFn(state.engine.onEvent)) {
        var unsub = state.engine.onEvent(onEngineEvent);
        state.unsubscribe = isFn(unsub) ? unsub : null;
      }
    } catch (e4) { state.unsubscribe = null; }

    initShadowsCheckbox();
    clearDirty();
    setToolMode(state.toolMode);
    renderTree();
    renderProps();
    refreshScriptList(false);
    refreshSnippetList();
    updatePlayButtons();
    updateAnchorBtn();
    updateStatus();

    if (!state.engine) out('warn', 'BloxIt Studio: engine unavailable — buttons will report unavailable.');
    else out('info', 'BloxIt Studio ready.');
    return api;
  }

  var api = {
    init: init,
    refresh: refresh,
    destroy: destroy,
    getToolMode: function () { return state.toolMode; }
  };

  try {
    if (typeof window !== 'undefined') {
      window.BF = window.BF || {};
      window.BF.Studio = api;
    }
  } catch (e) {}
})();
