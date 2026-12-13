/*
 * BloxIt core.js - data model / hierarchy / math / serialization. Plain browser script, loadable in Node.
 * Choices: CFrame rotation 'YXZ', R=Ry(yaw)*Rx(pitch)*Rz(roll); forward (-Z) =
 * (-cos(pitch)*sin(yaw), sin(pitch), -cos(pitch)*cos(yaw));
 * lookAt yaw=atan2(-dx,-dz), pitch=asin(clamp(dy/len,-1,1)).
 * Part.Position/CFrame getters return live references; setters copy values in.
 * Orientation is degrees (yaw,pitch,roll) stored in (x,y,z).
 * SetPrimaryPartCFrame: yaw-only delta about old primary; descendants keep pitch/roll.
 * MoveTo without PrimaryPart uses the AABB extents center.
 */
(function (global) {
'use strict';
var BF = global.BF || (global.BF = {});

/* ---------------- helpers ---------------- */
function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function num(v, def) { var n = Number(v); return isFinite(n) ? n : (def === undefined ? 0 : def); }
function isInstance(v) { return v instanceof Instance; }
function wrapAngle(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
function makeVec(v) {
  if (!v || typeof v !== 'object') return null;
  if (v instanceof Vector3) return v;
  if (Array.isArray(v)) return new Vector3(v[0], v[1], v[2]);
  if ('x' in v || 'y' in v || 'z' in v) return new Vector3(v.x, v.y, v.z);
  if ('X' in v || 'Y' in v || 'Z' in v) return new Vector3(v.X, v.Y, v.Z);
  return null;
}
function makeColor(v) {
  if (v instanceof Color3) return v;
  if (!v || typeof v !== 'object') return null;
  if (Array.isArray(v)) return new Color3(v[0], v[1], v[2]);
  if ('r' in v || 'g' in v || 'b' in v) return new Color3(v.r, v.g, v.b);
  if ('R' in v || 'G' in v || 'B' in v) return new Color3(v.R, v.G, v.B);
  return null;
}
function makeCFrame(v) {
  if (v instanceof CFrame) return v;
  if (!v || typeof v !== 'object') return null;
  if (Array.isArray(v) && v.length >= 6) return new CFrame(v[0], v[1], v[2], v[3], v[4], v[5]);
  var p = null;
  if ('position' in v) p = makeVec(v.position);
  else if ('Position' in v) p = makeVec(v.Position);
  if (p) return new CFrame(p, num(v.yaw !== undefined ? v.yaw : v.Yaw), num(v.pitch !== undefined ? v.pitch : v.Pitch), num(v.roll !== undefined ? v.roll : v.Roll));
  var pv = makeVec(v);
  return pv ? new CFrame(pv, 0, 0, 0) : null;
}
function resolvePropName(inst, name) {
  if (name in inst) return name;
  if (name.length) { var cap = name.charAt(0).toUpperCase() + name.slice(1); if (cap in inst) return cap; }
  return name;
}
function defineAccessor(obj, name, getFn, setFn) {
  Object.defineProperty(obj, name, { enumerable: false, configurable: true, get: getFn, set: setFn || function () {} });
}
function reportError(err) {
  try {
    if (typeof BF.onError === 'function') BF.onError(err);
    else if (typeof console !== 'undefined' && console.error) console.error(err);
  } catch (e) { try { if (typeof console !== 'undefined' && console.error) console.error(err); } catch (e2) {} }
}

/* ---------------- Vector3 ---------------- */
function Vector3(x, y, z) {
  if (!(this instanceof Vector3)) return new Vector3(x, y, z);
  var p = (x && typeof x === 'object') ? makeVec(x) : null;
  if (p) { this.x = p.x; this.y = p.y; this.z = p.z; }
  else { this.x = num(x); this.y = num(y); this.z = num(z); }
}
Vector3.prototype.clone = function () { return new Vector3(this.x, this.y, this.z); };
Vector3.prototype.add = function (v) { var o = makeVec(v) || new Vector3(); return new Vector3(this.x + o.x, this.y + o.y, this.z + o.z); };
Vector3.prototype.sub = function (v) { var o = makeVec(v) || new Vector3(); return new Vector3(this.x - o.x, this.y - o.y, this.z - o.z); };
Vector3.prototype.subtract = Vector3.prototype.sub;
Vector3.prototype.scale = function (v) { var o = makeVec(v); if (o) return new Vector3(this.x * o.x, this.y * o.y, this.z * o.z); var s = num(v); return new Vector3(this.x * s, this.y * s, this.z * s); };
Vector3.prototype.multiply = Vector3.prototype.scale;
Vector3.prototype.negate = function () { return new Vector3(-this.x, -this.y, -this.z); };
Vector3.prototype.length = Vector3.prototype.magnitude = function () { return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z); };
Vector3.prototype.unit = function () { var l = this.length(); return l === 0 ? new Vector3(0, 0, 0) : new Vector3(this.x / l, this.y / l, this.z / l); };
Vector3.prototype.normalize = Vector3.prototype.unit;
Vector3.prototype.dot = function (v) { var o = makeVec(v) || new Vector3(); return this.x * o.x + this.y * o.y + this.z * o.z; };
Vector3.prototype.cross = function (v) { var o = makeVec(v) || new Vector3(); return new Vector3(this.y * o.z - this.z * o.y, this.z * o.x - this.x * o.z, this.x * o.y - this.y * o.x); };
Vector3.prototype.lerp = function (v, t) { var o = makeVec(v) || new Vector3(), k = num(t); return new Vector3(this.x + (o.x - this.x) * k, this.y + (o.y - this.y) * k, this.z + (o.z - this.z) * k); };
Vector3.prototype.floor = function () { return new Vector3(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z)); };
Vector3.prototype.abs = function () { return new Vector3(Math.abs(this.x), Math.abs(this.y), Math.abs(this.z)); };
Vector3.prototype.min = function (v) { var o = makeVec(v) || new Vector3(); return new Vector3(Math.min(this.x, o.x), Math.min(this.y, o.y), Math.min(this.z, o.z)); };
Vector3.prototype.max = function (v) { var o = makeVec(v) || new Vector3(); return new Vector3(Math.max(this.x, o.x), Math.max(this.y, o.y), Math.max(this.z, o.z)); };
Vector3.prototype.equals = function (v, eps) { var o = makeVec(v); if (!o) return false; var e = eps === undefined ? 1e-6 : num(eps); return Math.abs(this.x - o.x) <= e && Math.abs(this.y - o.y) <= e && Math.abs(this.z - o.z) <= e; };
Vector3.prototype.isZero = function (eps) { return this.length() <= (eps === undefined ? 1e-6 : num(eps)); };
Vector3.prototype.distanceTo = function (v) { return this.sub(v).length(); };
Vector3.prototype.toArray = function () { return [this.x, this.y, this.z]; };
Vector3.prototype.toString = function () { return this.x + ', ' + this.y + ', ' + this.z; };
defineAccessor(Vector3.prototype, 'Magnitude', function () { return this.length(); });
defineAccessor(Vector3.prototype, 'Length', function () { return this.length(); });
defineAccessor(Vector3.prototype, 'Unit', function () { return this.unit(); });
defineAccessor(Vector3.prototype, 'IsZero', function () { return this.isZero(); });
['X', 'Y', 'Z'].forEach(function (cap) {
  var low = cap.toLowerCase();
  defineAccessor(Vector3.prototype, cap, function () { return this[low]; }, function (v) { this[low] = num(v); });
});
Vector3.fromArray = function (a) { return new Vector3(a && a[0], a && a[1], a && a[2]); };
Vector3.new = function (x, y, z) { return new Vector3(x, y, z); };
BF.Vector3 = Vector3;

/* ---------------- CFrame ---------------- */
function rotX(v, a) { var c = Math.cos(a), s = Math.sin(a); return new Vector3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
function rotY(v, a) { var c = Math.cos(a), s = Math.sin(a); return new Vector3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }
function rotZ(v, a) { var c = Math.cos(a), s = Math.sin(a); return new Vector3(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }
function rotateVec(v, yaw, pitch, roll) { return rotY(rotX(rotZ(v, roll), pitch), yaw); } /* Ry*Rx*Rz */
function rotateVecInverse(v, yaw, pitch, roll) { return rotZ(rotX(rotY(v, -yaw), -pitch), -roll); }
function CFrame(a, b, c, d, e, f) {
  if (!(this instanceof CFrame)) return new CFrame(a, b, c, d, e, f);
  this.position = new Vector3(0, 0, 0); this.yaw = 0; this.pitch = 0; this.roll = 0;
  if (a instanceof CFrame) {
    this.position = a.position.clone(); this.yaw = a.yaw; this.pitch = a.pitch; this.roll = a.roll;
  } else if (a && typeof a === 'object' && ('position' in a || 'Position' in a) && !makeVec(a)) {
    var p0 = makeVec(a.position || a.Position);
    if (p0) this.position = p0.clone();
    this.yaw = num(a.yaw !== undefined ? a.yaw : a.Yaw); this.pitch = num(a.pitch !== undefined ? a.pitch : a.Pitch); this.roll = num(a.roll !== undefined ? a.roll : a.Roll);
  } else if (a && typeof a === 'object') {
    var pv = makeVec(a);
    if (pv) { this.position = pv.clone(); this.yaw = num(b); this.pitch = num(c); this.roll = num(d); }
  } else if (a !== undefined && a !== null) {
    this.position = new Vector3(a, b, c); this.yaw = num(d); this.pitch = num(e); this.roll = num(f);
  }
}
CFrame.prototype.clone = function () { return new CFrame(this.position.clone(), this.yaw, this.pitch, this.roll); };
CFrame.prototype.PointToWorldSpace = function (v) { var o = makeVec(v) || new Vector3(), r = rotateVec(o, this.yaw, this.pitch, this.roll); return new Vector3(r.x + this.position.x, r.y + this.position.y, r.z + this.position.z); };
CFrame.prototype.VectorToWorldSpace = function (v) { var o = makeVec(v) || new Vector3(); return rotateVec(o, this.yaw, this.pitch, this.roll); };
CFrame.prototype.PointToObjectSpace = function (v) { var o = makeVec(v) || new Vector3(), rel = new Vector3(o.x - this.position.x, o.y - this.position.y, o.z - this.position.z); return rotateVecInverse(rel, this.yaw, this.pitch, this.roll); };
CFrame.prototype.VectorToObjectSpace = function (v) { var o = makeVec(v) || new Vector3(); return rotateVecInverse(o, this.yaw, this.pitch, this.roll); };
CFrame.prototype.toEuler = function () { return { yaw: this.yaw, pitch: this.pitch, roll: this.roll }; };
CFrame.prototype.inverse = function () {
  var invPos = rotateVecInverse(new Vector3(-this.position.x, -this.position.y, -this.position.z), this.yaw, this.pitch, this.roll);
  return new CFrame(invPos, -this.yaw, -this.pitch, -this.roll);
};
defineAccessor(CFrame.prototype, 'Position', function () { return this.position; }, function (v) { var p = makeVec(v); if (p) this.position = p.clone(); });
['Yaw', 'Pitch', 'Roll'].forEach(function (cap) {
  var low = cap.toLowerCase();
  defineAccessor(CFrame.prototype, cap, function () { return this[low]; }, function (v) { this[low] = num(v); });
});
['X', 'Y', 'Z'].forEach(function (cap) {
  var low = cap.toLowerCase();
  defineAccessor(CFrame.prototype, cap, function () { return this.position[low]; }, function (v) { this.position[low] = num(v); });
});
[['LookVector', 'lookVector', 0, 0, -1], ['UpVector', 'upVector', 0, 1, 0], ['RightVector', 'rightVector', 1, 0, 0]].forEach(function (def) {
  var proto = CFrame.prototype, vec = function () { return rotateVec(new Vector3(def[2], def[3], def[4]), this.yaw, this.pitch, this.roll); };
  defineAccessor(proto, def[0], vec); defineAccessor(proto, def[1], vec);
});
CFrame.new = function (a, b, c, d, e, f) { return new CFrame(a, b, c, d, e, f); };
CFrame.identity = function () { return new CFrame(); };
CFrame.fromEuler = function (pos, yaw, pitch, roll) {
  if (typeof pos === 'number') return new CFrame(pos, yaw, pitch, roll, arguments[4], arguments[5]);
  return new CFrame(pos, yaw, pitch, roll);
};
CFrame.fromArray = function (a) { return new CFrame(a[0], a[1], a[2], a[3], a[4], a[5]); };
/* Forward (-Z) = (-cos(pitch)*sin(yaw), sin(pitch), -cos(pitch)*cos(yaw)). */
CFrame.lookAt = function (fromPos, targetPos) {
  var from = makeVec(fromPos) || new Vector3(), target = makeVec(targetPos);
  if (!target) return new CFrame(from, 0, 0, 0);
  var dx = target.x - from.x, dy = target.y - from.y, dz = target.z - from.z;
  var len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (len < 1e-12) return new CFrame(from, 0, 0, 0);
  return new CFrame(from, Math.atan2(-dx, -dz), Math.asin(clamp(dy / len, -1, 1)), 0);
};
BF.CFrame = CFrame;

/* ---------------- Color3 ---------------- */
function Color3(r, g, b) {
  if (!(this instanceof Color3)) return new Color3(r, g, b);
  if (r && typeof r === 'object') {
    var src = r;
    if (Array.isArray(src)) { r = src[0]; g = src[1]; b = src[2]; }
    else { r = src.r !== undefined ? src.r : src.R; g = src.g !== undefined ? src.g : src.G; b = src.b !== undefined ? src.b : src.B; }
  }
  this.r = clamp(num(r), 0, 1); this.g = clamp(num(g), 0, 1); this.b = clamp(num(b), 0, 1);
}
function hex2(v) { var s = Math.round(clamp(num(v), 0, 1) * 255).toString(16); return s.length < 2 ? '0' + s : s; }
Color3.prototype.clone = function () { return new Color3(this.r, this.g, this.b); };
Color3.prototype.toHex = function () { return '#' + hex2(this.r) + hex2(this.g) + hex2(this.b); };
Color3.prototype.toRGB = function () { return [Math.round(clamp(this.r, 0, 1) * 255), Math.round(clamp(this.g, 0, 1) * 255), Math.round(clamp(this.b, 0, 1) * 255)]; };
Color3.prototype.lerp = function (other, t) { var o = makeColor(other) || new Color3(), k = num(t); return new Color3(this.r + (o.r - this.r) * k, this.g + (o.g - this.g) * k, this.b + (o.b - this.b) * k); };
Color3.prototype.equals = function (other, eps) { var o = makeColor(other); if (!o) return false; var e = eps === undefined ? 1e-6 : num(eps); return Math.abs(this.r - o.r) <= e && Math.abs(this.g - o.g) <= e && Math.abs(this.b - o.b) <= e; };
Color3.prototype.toString = function () { return this.r + ', ' + this.g + ', ' + this.b; };
[['R', 'r'], ['G', 'g'], ['B', 'b']].forEach(function (pair) {
  defineAccessor(Color3.prototype, pair[0], function () { return this[pair[1]]; }, function (v) { this[pair[1]] = clamp(num(v), 0, 1); });
});
Color3.fromRGB = function (r, g, b) { return new Color3(num(r) / 255, num(g) / 255, num(b) / 255); };
Color3.fromHex = function (hex) {
  var s = String(hex === undefined || hex === null ? '' : hex).replace(/^#/, '');
  if (s.length === 3) s = s.charAt(0) + s.charAt(0) + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2);
  if (!/^[0-9a-fA-F]{6}$/.test(s)) { if (typeof console !== 'undefined' && console.warn) console.warn('Color3.fromHex: invalid hex color: ' + hex); return new Color3(0, 0, 0); }
  return new Color3(parseInt(s.slice(0, 2), 16) / 255, parseInt(s.slice(2, 4), 16) / 255, parseInt(s.slice(4, 6), 16) / 255);
};
Color3.new = function (r, g, b) { return new Color3(r, g, b); };
BF.Color3 = Color3;

/* ---------------- UDim2 ---------------- */
function UDim2(xs, xo, ys, yo) {
  if (!(this instanceof UDim2)) return new UDim2(xs, xo, ys, yo);
  if (xs && typeof xs === 'object') {
    if (Array.isArray(xs)) { yo = xs[3]; ys = xs[2]; xo = xs[1]; xs = xs[0]; }
    else if (xs instanceof UDim2) { yo = xs.yo; ys = xs.ys; xo = xs.xo; xs = xs.xs; }
    else if ('X' in xs || 'Y' in xs) {
      var X = xs.X || {}, Y = xs.Y || {};
      xs = X.Scale !== undefined ? X.Scale : X.xs; xo = X.Offset !== undefined ? X.Offset : X.xo;
      ys = Y.Scale !== undefined ? Y.Scale : Y.ys; yo = Y.Offset !== undefined ? Y.Offset : Y.yo;
    } else { yo = xs.yo; ys = xs.ys; xo = xs.xo; xs = xs.xs; }
  }
  this.xs = num(xs); this.xo = num(xo); this.ys = num(ys); this.yo = num(yo);
  var self = this;
  function makeAxis(scaleField, offsetField) {
    var axis = {};
    Object.defineProperties(axis, {
      Scale: { enumerable: true, get: function () { return self[scaleField]; }, set: function (v) { self[scaleField] = num(v); } },
      Offset: { enumerable: true, get: function () { return self[offsetField]; }, set: function (v) { self[offsetField] = num(v); } }
    });
    return axis;
  }
  Object.defineProperty(this, '_xAxis', { value: makeAxis('xs', 'xo'), enumerable: false, writable: true, configurable: true });
  Object.defineProperty(this, '_yAxis', { value: makeAxis('ys', 'yo'), enumerable: false, writable: true, configurable: true });
}
UDim2.prototype.clone = function () { return new UDim2(this.xs, this.xo, this.ys, this.yo); };
UDim2.prototype.equals = function (other, eps) {
  var o = other instanceof UDim2 ? other : null;
  if (!o && other && typeof other === 'object') { try { o = new UDim2(other); } catch (e) { o = null; } }
  if (!o) return false;
  var e = eps === undefined ? 1e-6 : num(eps);
  return Math.abs(this.xs - o.xs) <= e && Math.abs(this.xo - o.xo) <= e && Math.abs(this.ys - o.ys) <= e && Math.abs(this.yo - o.yo) <= e;
};
UDim2.prototype.toString = function () { return this.xs + ', ' + this.xo + ', ' + this.ys + ', ' + this.yo; };
defineAccessor(UDim2.prototype, 'X', function () { return this._xAxis; }, function (v) {
  if (this._xAxis && v) { if (v.Scale !== undefined) this.xs = num(v.Scale); if (v.Offset !== undefined) this.xo = num(v.Offset); if (v.xs !== undefined) this.xs = num(v.xs); if (v.xo !== undefined) this.xo = num(v.xo); }
});
defineAccessor(UDim2.prototype, 'Y', function () { return this._yAxis; }, function (v) {
  if (this._yAxis && v) { if (v.Scale !== undefined) this.ys = num(v.Scale); if (v.Offset !== undefined) this.yo = num(v.Offset); if (v.ys !== undefined) this.ys = num(v.ys); if (v.yo !== undefined) this.yo = num(v.yo); }
});
[['XScale', 'xs'], ['XOffset', 'xo'], ['YScale', 'ys'], ['YOffset', 'yo'], ['ScaleX', 'xs'], ['OffsetX', 'xo'], ['ScaleY', 'ys'], ['OffsetY', 'yo']].forEach(function (pair) {
  defineAccessor(UDim2.prototype, pair[0], function () { return this[pair[1]]; }, function (v) { this[pair[1]] = num(v); });
});
UDim2.fromScale = function (x, y) { return new UDim2(num(x), 0, num(y), 0); };
UDim2.fromOffset = function (x, y) { return new UDim2(0, num(x), 0, num(y)); };
UDim2.new = function (xs, xo, ys, yo) { return new UDim2(xs, xo, ys, yo); };
BF.UDim2 = UDim2;

/* ---------------- enums / runtime registry ---------------- */
BF.Material = { Plastic: 'Plastic', SmoothPlastic: 'SmoothPlastic', Wood: 'Wood', Grass: 'Grass', Brick: 'Brick', Metal: 'Metal', Glass: 'Glass', Neon: 'Neon', ForceField: 'ForceField', Sand: 'Sand', Rock: 'Rock' };
BF.Materials = ['Plastic', 'SmoothPlastic', 'Wood', 'Grass', 'Brick', 'Metal', 'Glass', 'Neon', 'ForceField', 'Sand', 'Rock'];
BF.Enum = { Material: BF.Material, PartType: { Block: 'Block', Ball: 'Ball', Cylinder: 'Cylinder', Wedge: 'Wedge' } };
if (!BF._runtime) BF._runtime = new WeakSet();
BF.markRuntime = function (inst) { if (inst && (typeof inst === 'object' || typeof inst === 'function')) { BF._runtime.add(inst); try { if (inst._runtime !== true) Object.defineProperty(inst, '_runtime', { value: true, writable: true, configurable: true, enumerable: false }); } catch (e) {} } return inst; };

/* ---------------- Signal ---------------- */
function SignalConnection(signal, handler) {
  this._signal = signal; this._handler = handler || null; this._connected = !!handler;
}
SignalConnection.prototype.disconnect = function () {
  if (!this._connected) return;
  this._connected = false;
  if (this._handler) this._handler.connected = false;
  var hs = this._signal && this._signal._handlers;
  if (hs) { var i = hs.indexOf(this._handler); if (i >= 0) hs.splice(i, 1); }
};
SignalConnection.prototype.Disconnect = SignalConnection.prototype.disconnect;
SignalConnection.prototype.disconnected = SignalConnection.prototype.disconnect;
defineAccessor(SignalConnection.prototype, 'connected', function () { return this._connected; });
defineAccessor(SignalConnection.prototype, 'Connected', function () { return this._connected; });
BF.SignalConnection = SignalConnection;
function Signal() {
  if (!(this instanceof Signal)) return new Signal();
  this._handlers = [];
}
Signal.prototype.connect = function (fn) {
  if (typeof fn !== 'function') {
    if (typeof console !== 'undefined' && console.warn) console.warn('Signal.connect: handler must be a function');
    return new SignalConnection(this, null);
  }
  var handler = { fn: fn, connected: true, signal: this, connection: null };
  handler.connection = new SignalConnection(this, handler);
  this._handlers.push(handler);
  return handler.connection;
};
Signal.prototype.Connect = Signal.prototype.connect;
Signal.prototype.once = function (fn) {
  if (typeof fn !== 'function') {
    if (typeof console !== 'undefined' && console.warn) console.warn('Signal.once: handler must be a function');
    return new SignalConnection(this, null);
  }
  var conn;
  conn = this.connect(function () { conn.disconnect(); return fn.apply(null, arguments); });
  return conn;
};
Signal.prototype.Once = Signal.prototype.once;
Signal.prototype.fire = function () {
  var args = Array.prototype.slice.call(arguments), snapshot = this._handlers.slice(), i, h;
  for (i = 0; i < snapshot.length; i++) {
    h = snapshot[i];
    if (!h.connected) continue;
    try { h.fn.apply(null, args); } catch (err) { reportError(err); }
  }
};
Signal.prototype.Fire = Signal.prototype.fire;
Signal.prototype.emit = Signal.prototype.fire;
Signal.prototype.disconnectAll = function () {
  var hs = this._handlers.slice(), i; for (i = 0; i < hs.length; i++) { if (hs[i].connection) hs[i].connection.disconnect(); } this._handlers.length = 0;
};
Signal.prototype.DisconnectAll = Signal.prototype.disconnectAll;
BF.Signal = Signal;

/* ---------------- Instance ---------------- */
var nextId = 1, nextUserId = 1;
var classFactories = {};
var HIERARCHY = {
  Part: ['Part', 'BasePart', 'Instance'], BasePart: ['BasePart', 'Instance'],
  SpawnLocation: ['SpawnLocation', 'Part', 'BasePart', 'Instance'], WedgePart: ['WedgePart', 'Part', 'BasePart', 'Instance'],
  Script: ['Script', 'LuaSourceContainer', 'Instance'], LocalScript: ['LocalScript', 'LuaSourceContainer', 'Instance'],
  LuaSourceContainer: ['LuaSourceContainer', 'Instance'],
  GuiObject: ['GuiObject', 'Instance'], Frame: ['Frame', 'GuiObject', 'Instance'],
  TextLabel: ['TextLabel', 'GuiObject', 'Instance'], TextButton: ['TextButton', 'GuiObject', 'Instance']
};
function detachFromParent(inst) {
  var old = inst._parent;
  if (!old) return;
  var idx = old._children.indexOf(inst);
  if (idx >= 0) old._children.splice(idx, 1);
  if (old.ClassName === 'DataModel' && old[inst._name] === inst) delete old[inst._name];
  inst._parent = null;
}
function Instance(className, parent) {
  if (!(this instanceof Instance)) return new Instance(className, parent);
  var cn = (typeof className === 'string' && className) ? className : 'Instance';
  if (className !== undefined && className !== null && cn === 'Instance' && typeof className !== 'string') {
    if (typeof console !== 'undefined' && console.warn) console.warn('Instance: invalid ClassName, using Instance');
  }
  this._className = cn; this._name = cn; this._id = nextId++; this._children = []; this._parent = null;
  this._destroyed = false; this._propSignals = {}; this._suppressPropFire = 0;
  this.Changed = new Signal();
  var factory = classFactories[cn];
  if (factory) factory(this);
  else if (cn !== 'Instance' && typeof console !== 'undefined' && console.warn) console.warn('Instance: unknown class "' + cn + '" (using generic Instance)');
  if (parent !== undefined && parent !== null) this.Parent = parent;
}
BF.Instance = Instance;
Instance.new = function (className, parent) { return new Instance(className, parent); };
defineAccessor(Instance.prototype, 'ClassName', function () { return this._className; }, function () { /* readonly */ });
defineAccessor(Instance.prototype, 'Id', function () { return this._id; }, function () { /* readonly */ });
defineAccessor(Instance.prototype, 'Destroyed', function () { return this._destroyed; });
defineAccessor(Instance.prototype, 'Children', function () { return this._children.slice(); }, function () { /* readonly */ });
defineAccessor(Instance.prototype, 'Name', function () { return this._name; }, function (v) {
  if (typeof v !== 'string') {
    if (v === null || v === undefined) { if (typeof console !== 'undefined' && console.warn) console.warn('Instance.Name must be a string'); return; }
    v = String(v);
  }
  if (v === this._name) return;
  var old = this._name; this._name = v;
  var p = this._parent;
  if (p && p.ClassName === 'DataModel') { if (old && p[old] === this) delete p[old]; p[v] = this; }
  this._setProp('Name');
});
defineAccessor(Instance.prototype, 'Parent', function () { return this._parent; }, function (v) {
  if (v === undefined) v = null;
  if (v !== null && !isInstance(v)) { if (typeof console !== 'undefined' && console.warn) console.warn('Instance.Parent must be an Instance or null'); return; }
  if (v === this) { if (typeof console !== 'undefined' && console.warn) console.warn('Instance.Parent cannot be itself'); return; }
  if (v === this._parent) return;
  if (this._destroyed) { if (typeof console !== 'undefined' && console.warn) console.warn('Instance.Parent: instance is destroyed'); return; }
  if (v) {
    var cur = v;
    while (cur) { if (cur === this) { if (typeof console !== 'undefined' && console.warn) console.warn('Instance.Parent: cycle detected'); return; } cur = cur._parent; }
  }
  detachFromParent(this);
  this._parent = v;
  if (v) { v._children.push(this); if (v.ClassName === 'DataModel') v[this._name] = this; }
  this._setProp('Parent');
});
Instance.prototype._setProp = function (name) {
  if (this._suppressPropFire > 0) return;
  var sig = this._propSignals && this._propSignals[name];
  if (sig && typeof sig.fire === 'function') sig.fire();
  if (this.Changed && typeof this.Changed.fire === 'function') this.Changed.fire(name);
};
Instance.prototype.GetChildren = function () { return this._children.slice(); };
function collectDescendants(inst, out) {
  var kids = inst._children.slice(), i;
  for (i = 0; i < kids.length; i++) { out.push(kids[i]); collectDescendants(kids[i], out); }
}
Instance.prototype.GetDescendants = function () { var out = []; collectDescendants(this, out); return out; };
function recursiveArg(arg) { return (arg && typeof arg === 'object') ? !!arg.recursive : !!arg; }
function findChildMatching(inst, matcher, recursive) {
  var i, found;
  for (i = 0; i < inst._children.length; i++) if (matcher(inst._children[i])) return inst._children[i];
  if (recursiveArg(recursive)) for (i = 0; i < inst._children.length; i++) { found = findChildMatching(inst._children[i], matcher, true); if (found) return found; }
  return null;
}
Instance.prototype.FindFirstChild = function (name, recursive) { var t = String(name); return findChildMatching(this, function (c) { return c.Name === t; }, recursive); };
Instance.prototype.FindFirstChildOfClass = function (className, recursive) { return findChildMatching(this, function (c) { return c.ClassName === className; }, recursive); };
Instance.prototype.FindFirstChildWhichIsA = function (className, recursive) { return findChildMatching(this, function (c) { return c.IsA(className); }, recursive); };
Instance.prototype.IsA = function (className) {
  if (typeof className !== 'string' || !className) return false;
  if (this.ClassName === className) return true;
  var chain = HIERARCHY[this.ClassName];
  if (chain && chain.indexOf(className) >= 0) return true;
  return className === 'Instance';
};
Instance.prototype.GetPropertyChangedSignal = function (name) {
  var prop = resolvePropName(this, String(name));
  if (!this._propSignals) this._propSignals = {};
  if (!this._propSignals[prop]) this._propSignals[prop] = new Signal();
  return this._propSignals[prop];
};
Instance.prototype.getProperty = function (name) {
  var prop = resolvePropName(this, String(name));
  return this[prop];
};
Instance.prototype.setProperty = function (name, v) {
  var prop = resolvePropName(this, String(name));
  if (prop === 'ClassName' || prop === 'Children' || prop === 'Id') return;
  if (this._destroyed) { if (typeof console !== 'undefined' && console.warn) console.warn('setProperty: instance is destroyed (' + this.ClassName + ')'); return; }
  this._suppressPropFire = (this._suppressPropFire || 0) + 1;
  try { this[prop] = v; } finally { this._suppressPropFire--; }
  this._setProp(prop);
};
Instance.prototype.GetProperty = Instance.prototype.getProperty;
Instance.prototype.SetProperty = Instance.prototype.setProperty;
Instance.prototype.GetService = function (name) {
  var i, target = String(name);
  for (i = 0; i < this._children.length; i++) {
    if (this._children[i].Name === target || this._children[i].ClassName === target) return this._children[i];
  }
  throw new Error('Service not found (does not exist): ' + target);
};
Instance.prototype.getService = Instance.prototype.GetService;
Instance.prototype.GetFullName = function () {
  var parts = [], cur = this;
  while (cur) { parts.unshift(cur.Name); cur = cur._parent; }
  return parts.join('.');
};
Instance.prototype.WaitForChild = function (name) {
  var child = this.FindFirstChild(name);
  if (child) return child;
  if (!this._waitWarned) this._waitWarned = {};
  var key = String(name);
  if (!this._waitWarned[key]) {
    this._waitWarned[key] = true;
    if (typeof console !== 'undefined' && console.warn) console.warn('WaitForChild: child not found: ' + key + ' under ' + this.GetFullName());
  }
  return null;
};
Instance.prototype.IsDescendantOf = function (ancestor) {
  if (!isInstance(ancestor)) return false;
  var cur = this._parent;
  while (cur) { if (cur === ancestor) return true; cur = cur._parent; }
  return false;
};
Instance.prototype.IsAncestorOf = function (desc) { return isInstance(desc) && desc.IsDescendantOf(this); };
Instance.prototype.Destroy = function () {
  if (this._destroyed) return;
  var children = this._children.slice(), i, j;
  for (i = 0; i < children.length; i++) children[i].Destroy();
  var seen = [], keys = Object.keys(this), sig;
  function collect(s) { if (s instanceof Signal && seen.indexOf(s) < 0) seen.push(s); }
  for (i = 0; i < keys.length; i++) collect(this[keys[i]]);
  if (this._propSignals) { var pk = Object.keys(this._propSignals); for (j = 0; j < pk.length; j++) collect(this._propSignals[pk[j]]); }
  for (i = 0; i < seen.length; i++) seen[i].disconnectAll();
  detachFromParent(this);
  this._children.length = 0;
  this._destroyed = true;
};
function pathBetween(root, desc) {
  if (desc === root) return [];
  var path = [], cur = desc;
  while (cur && cur !== root) { path.unshift(cur.Name); cur = cur._parent; }
  return cur === root ? path : null;
}
Instance.prototype.Clone = function () {
  var copy = new Instance(this.ClassName);
  try { if (BF._runtime && BF._runtime.has(this)) BF._runtime.add(copy); } catch (e) {}
  if (this._cframe && copy._cframe) copy._cframe = this._cframe.clone();
  copy._name = this._name;
  var keys = Object.keys(this), i, k, v;
  for (i = 0; i < keys.length; i++) {
    k = keys[i];
    if (k.charAt(0) === '_') continue;
    if (k === 'Parent' || k === 'Children' || k === 'ClassName' || k === 'Name' || k === 'PrimaryPart') continue;
    if (this._cframe && (k === 'Position' || k === 'Orientation' || k === 'CFrame')) continue;
    if (k === 'Character' && this.ClassName === 'Player') continue;
    v = this[k];
    if (typeof v === 'function') continue;
    if (v instanceof Signal) { copy[k] = new Signal(); continue; }
    if (isInstance(v)) continue;
    copy[k] = cloneValue(v);
  }
  if (this.ClassName === 'DataModel') {
    var auto = copy._children.slice();
    for (i = 0; i < auto.length; i++) auto[i].Destroy();
  }
  var kids = this._children.slice();
  for (i = 0; i < kids.length; i++) {
    if (kids[i]._destroyed) continue;
    var cc = kids[i].Clone(); cc.Parent = copy;
  }
  if (this._primaryPart) {
    var path = [], node = copy, cur = this._primaryPart, okPath = true;
    while (cur && cur !== this) { path.unshift(cur._parent._children.indexOf(cur)); cur = cur._parent; }
    if (cur !== this) okPath = false;
    if (okPath) { for (i = 0; i < path.length; i++) node = node ? node._children[path[i]] : null; if (node) copy.PrimaryPart = node; }
  }
  return copy;
};
/* ---- Model helpers / methods (safe on any Instance; Model semantics) ---- */
function descendantParts(inst) {
  var descs = inst.GetDescendants(), out = [], i;
  for (i = 0; i < descs.length; i++) if (descs[i].IsA('BasePart')) out.push(descs[i]);
  return out;
}
function partsBounds(parts) {
  var min = null, max = null, i, p, pos, size, hx, hy, hz;
  for (i = 0; i < parts.length; i++) {
    p = parts[i]; pos = p._cframe ? p._cframe.position : makeVec(p.Position); size = makeVec(p.Size) || new Vector3(1, 1, 1);
    if (!pos) continue;
    hx = Math.abs(size.x) / 2; hy = Math.abs(size.y) / 2; hz = Math.abs(size.z) / 2;
    if (!min) { min = new Vector3(pos.x - hx, pos.y - hy, pos.z - hz); max = new Vector3(pos.x + hx, pos.y + hy, pos.z + hz); }
    else { min.x = Math.min(min.x, pos.x - hx); min.y = Math.min(min.y, pos.y - hy); min.z = Math.min(min.z, pos.z - hz); max.x = Math.max(max.x, pos.x + hx); max.y = Math.max(max.y, pos.y + hy); max.z = Math.max(max.z, pos.z + hz); }
  }
  if (!min) return null;
  return { min: min, max: max, size: new Vector3(max.x - min.x, max.y - min.y, max.z - min.z), center: new Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2) };
}
Instance.prototype.GetPrimaryPartCFrame = function () { return (this._primaryPart && this._primaryPart._cframe) ? this._primaryPart._cframe.clone() : null; };
/* Yaw-only delta: positions rotate about Y around the old primary; descendants keep pitch/roll. */
Instance.prototype.SetPrimaryPartCFrame = function (cf) {
  if (this.ClassName !== 'Model') { if (typeof console !== 'undefined' && console.warn) console.warn('SetPrimaryPartCFrame: only valid on Model'); return; }
  var pp = this._primaryPart;
  if (!pp || !pp._cframe) { if (typeof console !== 'undefined' && console.warn) console.warn('SetPrimaryPartCFrame: Model has no PrimaryPart'); return; }
  var target = makeCFrame(cf);
  if (!target) { var tv = makeVec(cf); if (!tv) { if (typeof console !== 'undefined' && console.warn) console.warn('SetPrimaryPartCFrame: invalid CFrame argument'); return; } target = new CFrame(tv, pp._cframe.yaw, pp._cframe.pitch, pp._cframe.roll); }
  var old = pp._cframe, oldX = old.position.x, oldY = old.position.y, oldZ = old.position.z;
  var deltaYaw = wrapAngle(target.yaw - old.yaw), cos = Math.cos(deltaYaw), sin = Math.sin(deltaYaw), parts = descendantParts(this), i, part, pc, ox, oz;
  if (pp.IsA('BasePart') && parts.indexOf(pp) < 0) parts.unshift(pp);
  for (i = 0; i < parts.length; i++) {
    part = parts[i]; pc = part._cframe; if (!pc) continue;
    ox = pc.position.x - oldX; oz = pc.position.z - oldZ;
    pc.position.x = target.position.x + ox * cos + oz * sin; pc.position.y += target.position.y - oldY; pc.position.z = target.position.z - ox * sin + oz * cos;
    pc.yaw += deltaYaw; if (typeof part._setProp === 'function') part._setProp('CFrame');
  }
};
Instance.prototype.MoveTo = function (vec) {
  var target = makeVec(vec);
  if (!target) { if (typeof console !== 'undefined' && console.warn) console.warn('MoveTo: invalid Vector3 argument'); return; }
  var parts = descendantParts(this);
  if (this.IsA('BasePart')) parts.unshift(this);
  if (!parts.length) { if (typeof console !== 'undefined' && console.warn) console.warn('MoveTo: no descendant Parts'); return; }
  var center = (this._primaryPart && this._primaryPart._cframe) ? this._primaryPart._cframe.position : null;
  if (!center) { var b = partsBounds(parts); if (b) center = b.center; }
  if (!center) return;
  var dx = target.x - center.x, dy = target.y - center.y, dz = target.z - center.z, i, part, pos;
  for (i = 0; i < parts.length; i++) {
    part = parts[i]; pos = part._cframe ? part._cframe.position : makeVec(part.Position); if (!pos) continue;
    pos.x += dx; pos.y += dy; pos.z += dz; if (typeof part._setProp === 'function') part._setProp('Position');
  }
};
Instance.prototype.GetExtentsSize = function () {
  if (this.IsA('BasePart')) { var s = makeVec(this.Size); return s ? s.clone() : new Vector3(0, 0, 0); }
  var b = partsBounds(descendantParts(this)); return b ? b.size : new Vector3(0, 0, 0);
};
/* ---- Humanoid / Sound methods ---- */
function humanoidMax(inst) { var m = num(inst.MaxHealth, 100); return m > 0 ? m : 100; }
Instance.prototype.TakeDamage = function (amount) {
  if (this.ClassName !== 'Humanoid') { if (typeof console !== 'undefined' && console.warn) console.warn('TakeDamage: only valid on Humanoid'); return; }
  this.Health = clamp(num(this.Health, 100) - num(amount), 0, humanoidMax(this));
  if (this.HealthChanged && typeof this.HealthChanged.fire === 'function') this.HealthChanged.fire(this.Health);
  if (this.Health <= 0 && !this._dead) { this._dead = true; if (this.Died && typeof this.Died.fire === 'function') this.Died.fire(); }
  else if (this.Health > 0) this._dead = false;
};
Instance.prototype.Heal = function (amount) {
  if (this.ClassName !== 'Humanoid') { if (typeof console !== 'undefined' && console.warn) console.warn('Heal: only valid on Humanoid'); return; }
  this.Health = clamp(num(this.Health, 100) + num(amount), 0, humanoidMax(this));
  if (this.Health > 0) this._dead = false;
  if (this.HealthChanged && typeof this.HealthChanged.fire === 'function') this.HealthChanged.fire(this.Health);
};
Instance.prototype.HealTo = Instance.prototype.Heal;
Instance.prototype.Play = function () {
  if (this.ClassName !== 'Sound') { if (typeof console !== 'undefined' && console.warn) console.warn('Play: only valid on Sound'); return; }
  this.IsPlaying = true; this.IsPaused = false;
  if (this.Played && typeof this.Played.fire === 'function') this.Played.fire();
};
Instance.prototype.Stop = function () {
  if (this.ClassName !== 'Sound') { if (typeof console !== 'undefined' && console.warn) console.warn('Stop: only valid on Sound'); return; }
  this.IsPlaying = false; this.IsPaused = false;
};
/* lowercase aliases */
[['GetChildren', 'getChildren'], ['GetDescendants', 'getDescendants'], ['FindFirstChild', 'findFirstChild'], ['FindFirstChildOfClass', 'findFirstChildOfClass'], ['FindFirstChildWhichIsA', 'findFirstChildWhichIsA'], ['IsA', 'isA'], ['GetPropertyChangedSignal', 'getPropertyChangedSignal'], ['GetFullName', 'getFullName'], ['WaitForChild', 'waitForChild'], ['IsDescendantOf', 'isDescendantOf'], ['IsAncestorOf', 'isAncestorOf'], ['Destroy', 'destroy'], ['Clone', 'clone'], ['GetPrimaryPartCFrame', 'getPrimaryPartCFrame'], ['SetPrimaryPartCFrame', 'setPrimaryPartCFrame'], ['MoveTo', 'moveTo'], ['GetExtentsSize', 'getExtentsSize'], ['TakeDamage', 'takeDamage'], ['Heal', 'heal'], ['Play', 'play'], ['Stop', 'stop']].forEach(function (pair) {
  Instance.prototype[pair[1]] = Instance.prototype[pair[0]];
});

/* ---------------- class factories ---------------- */
BF.registerClass = function (name, factoryFn) {
  if (typeof name !== 'string' || !name || typeof factoryFn !== 'function') {
    if (typeof console !== 'undefined' && console.warn) console.warn('registerClass: name (string) and factoryFn (function) required');
    return;
  }
  var prev = classFactories[name];
  if (prev) classFactories[name] = function (inst) { prev(inst); factoryFn(inst); };
  else classFactories[name] = factoryFn;
};
function applyPartDefaults(inst) {
  inst.Shape = 'Block'; inst.Size = new Vector3(4, 1, 2); inst.Color = Color3.fromRGB(163, 162, 165);
  inst.Material = 'Plastic'; inst.Transparency = 0; inst.Anchored = false; inst.CanCollide = true;
  inst.Velocity = new Vector3(0, 0, 0); inst.RotVelocity = new Vector3(0, 0, 0);
  inst.TopSurface = 'Studs'; inst.BottomSurface = 'Smooth'; inst.CastShadow = true;
  inst._cframe = new CFrame();
  Object.defineProperty(inst, 'Position', {
    enumerable: true, configurable: true,
    get: function () { return this._cframe.position; },
    set: function (v) { var p = makeVec(v); if (!p) { if (typeof console !== 'undefined' && console.warn) console.warn('Part.Position: invalid Vector3'); return; } this._cframe.position.x = p.x; this._cframe.position.y = p.y; this._cframe.position.z = p.z; this._setProp('Position'); }
  });
  Object.defineProperty(inst, 'CFrame', {
    enumerable: true, configurable: true,
    get: function () { return this._cframe; },
    set: function (v) {
      var cf = makeCFrame(v);
      if (!cf) { if (typeof console !== 'undefined' && console.warn) console.warn('Part.CFrame: invalid CFrame'); return; }
      this._cframe.position.x = cf.position.x; this._cframe.position.y = cf.position.y; this._cframe.position.z = cf.position.z; this._cframe.yaw = cf.yaw; this._cframe.pitch = cf.pitch; this._cframe.roll = cf.roll; this._setProp('CFrame');
    }
  });
  Object.defineProperty(inst, 'Orientation', {
    enumerable: true, configurable: true,
    get: function () { return new Vector3(this._cframe.yaw * 180 / Math.PI, this._cframe.pitch * 180 / Math.PI, this._cframe.roll * 180 / Math.PI); },
    set: function (v) {
      var o = makeVec(v);
      if (!o) { if (typeof console !== 'undefined' && console.warn) console.warn('Part.Orientation: invalid Vector3 (degrees)'); return; }
      this._cframe.yaw = o.x * Math.PI / 180; this._cframe.pitch = o.y * Math.PI / 180; this._cframe.roll = o.z * Math.PI / 180; this._setProp('Orientation');
    }
  });
  inst.Touched = new Signal(); inst.TouchEnded = new Signal();
}
function applyGuiDefaults(inst) {
  inst.BackgroundColor3 = new Color3(1, 1, 1); inst.BackgroundTransparency = 0; inst.Visible = true;
  inst.Size = UDim2.fromScale(0, 0); inst.Position = UDim2.fromScale(0, 0); inst.AnchorPoint = new Vector3(0, 0, 0);
  inst.BorderSizePixel = 1; inst.BorderColor3 = new Color3(0, 0, 0); inst.ZIndex = 1; inst.LayoutOrder = 0;
  inst.Active = false; inst.Selectable = false;
}
function applyTextDefaults(inst) { applyGuiDefaults(inst); inst.Text = ''; inst.TextColor3 = new Color3(0, 0, 0); inst.FontSize = 14; inst.TextScaled = false; }
var SERVICE_ORDER = ['Workspace', 'Lighting', 'Players', 'ServerScriptService', 'StarterPlayer', 'StarterGui', 'ReplicatedStorage'];
classFactories.DataModel = function (inst) {
  inst._name = 'game';
  var i, svc;
  for (i = 0; i < SERVICE_ORDER.length; i++) { svc = new Instance(SERVICE_ORDER[i]); svc.Parent = inst; }
};
classFactories.Workspace = function (inst) { inst.Gravity = 60; };
classFactories.Lighting = function (inst) {
  inst.Brightness = 1; inst.FogColor = new Color3(0.75, 0.83, 1); inst.FogStart = 200; inst.FogEnd = 2000;
  inst.Ambient = new Color3(0.5, 0.5, 0.5); inst.OutdoorAmbient = new Color3(0.5, 0.5, 0.5);
  inst.GlobalShadows = true; inst.TimeOfDay = '14:00:00'; inst.BackgroundColor = new Color3(0.53, 0.71, 1);
};
classFactories.Players = function (inst) { inst.PlayerAdded = new Signal(); inst.PlayerRemoving = new Signal(); };
classFactories.Player = function (inst) {
  inst.UserId = nextUserId++; inst.DisplayName = ''; inst.Character = null;
  inst.TeamColor = new Color3(0, 0, 1); inst.AccountAge = 0;
  BF.markRuntime(inst);
};
classFactories.Folder = classFactories.StarterPlayer = classFactories.ServerScriptService =
  classFactories.StarterGui = classFactories.ReplicatedStorage = classFactories.LuaSourceContainer = function (inst) {};
classFactories.Model = function (inst) {
  inst._primaryPart = null;
  Object.defineProperty(inst, 'PrimaryPart', {
    enumerable: true, configurable: true,
    get: function () { return this._primaryPart; },
    set: function (v) {
      if (v === null || v === undefined) {
        if (this._primaryPart !== null) { this._primaryPart = null; this._setProp('PrimaryPart'); }
        return;
      }
      if (!isInstance(v) || !v.IsA('Part') || !(v === this || v.IsDescendantOf(this))) {
        if (typeof console !== 'undefined' && console.warn) console.warn('Model.PrimaryPart must be a descendant Part (or null)');
        return;
      }
      if (this._primaryPart !== v) { this._primaryPart = v; this._setProp('PrimaryPart'); }
    }
  });
};
classFactories.Part = applyPartDefaults;
classFactories.BasePart = applyPartDefaults;
classFactories.WedgePart = function (inst) { applyPartDefaults(inst); inst.Shape = 'Wedge'; };
classFactories.SpawnLocation = function (inst) {
  applyPartDefaults(inst);
  inst.Size = new Vector3(6, 1, 6); inst.Anchored = true; inst.Neutral = true; inst.Duration = 0; inst.AllowTeamChangeOnTouch = true;
};
classFactories.Script = function (inst) { inst.Source = ''; inst.Disabled = false; };
classFactories.LocalScript = function (inst) { inst.Source = ''; inst.Disabled = false; };
classFactories.ClickDetector = function (inst) {
  inst.MaxActivationDistance = 32;
  inst.MouseClick = new Signal(); inst.MouseHoverEnter = new Signal(); inst.MouseHoverLeave = new Signal();
};
classFactories.ScreenGui = function (inst) { inst.Enabled = true; inst.DisplayOrder = 0; inst.IgnoreGuiInset = false; };
classFactories.GuiObject = applyGuiDefaults;
classFactories.Frame = applyGuiDefaults;
classFactories.TextLabel = applyTextDefaults;
classFactories.TextButton = function (inst) {
  applyTextDefaults(inst);
  inst.AutoButtonColor = true; inst.Active = true; inst.MouseButton1Click = new Signal();
};
classFactories.Humanoid = function (inst) {
  inst.Health = 100; inst.MaxHealth = 100; inst.WalkSpeed = 16; inst.JumpPower = 30; inst._dead = false;
  inst.Died = new Signal(); inst.HealthChanged = new Signal(); inst.Running = new Signal();
};
classFactories.Sound = function (inst) {
  inst.SoundId = ''; inst.Volume = 0.5; inst.IsPlaying = false; inst.IsPaused = false; inst.Played = new Signal();
};

/* ---------------- value clone / encode / decode ---------------- */
function isPlainObject(v) {
  if (!v || typeof v !== 'object') return false;
  var p = Object.getPrototypeOf(v); return p === Object.prototype || p === null;
}
function cloneValue(v) {
  if (v === null || v === undefined) return v;
  var t = typeof v;
  if (t === 'number' || t === 'string' || t === 'boolean') return v;
  if (v instanceof Vector3) return v.clone();
  if (v instanceof CFrame) return v.clone();
  if (v instanceof Color3) return v.clone();
  if (v instanceof UDim2) return v.clone();
  if (isInstance(v)) return v;
  if (v instanceof Signal) return new Signal();
  if (t === 'function') return undefined;
  if (Array.isArray(v)) { var arr = [], i; for (i = 0; i < v.length; i++) arr.push(cloneValue(v[i])); return arr; }
  if (t === 'object') {
    var direct = makeVec(v);
    if (direct && !(v instanceof Vector3) && Object.keys(v).length === 3 && 'x' in v && 'y' in v && 'z' in v) return direct.clone();
    var directColor = makeColor(v);
    if (directColor && !(v instanceof Color3) && Object.keys(v).length === 3 && 'r' in v && 'g' in v && 'b' in v) return directColor.clone();
    if (!isPlainObject(v)) return v;
    var out = {}, keys = Object.keys(v), val;
    for (i = 0; i < keys.length; i++) { val = cloneValue(v[keys[i]]); if (val !== undefined) out[keys[i]] = val; }
    return out;
  }
  return v;
}
function encodeValue(v) {
  if (v === null) return null;
  var t = typeof v;
  if (t === 'number' || t === 'string' || t === 'boolean') return v;
  if (v === undefined || t === 'function' || v instanceof Signal || isInstance(v)) return undefined;
  if (v instanceof Vector3) return { t: 'Vector3', v: [v.x, v.y, v.z] };
  if (v instanceof CFrame) return { t: 'CFrame', v: [v.position.x, v.position.y, v.position.z, v.yaw, v.pitch, v.roll] };
  if (v instanceof Color3) return { t: 'Color3', v: [v.r, v.g, v.b] };
  if (v instanceof UDim2) return { t: 'UDim2', v: [v.xs, v.xo, v.ys, v.yo] };
  if (Array.isArray(v)) { var arr = [], i, enc; for (i = 0; i < v.length; i++) { enc = encodeValue(v[i]); arr.push(enc === undefined ? null : enc); } return { t: 'Array', v: arr }; }
  if (t === 'object') {
    var direct = makeVec(v);
    if (direct && Object.keys(v).length === 3 && 'x' in v && 'y' in v && 'z' in v) return { t: 'Vector3', v: [direct.x, direct.y, direct.z] };
    if (!isPlainObject(v)) return undefined;
    var out = {}, keys = Object.keys(v);
    for (i = 0; i < keys.length; i++) { enc = encodeValue(v[keys[i]]); if (enc !== undefined) out[keys[i]] = enc; }
    return { t: 'Object', v: out };
  }
  return undefined;
}
function decodeValue(enc) {
  if (enc === null || enc === undefined) return enc;
  var t = typeof enc;
  if (t === 'number' || t === 'string' || t === 'boolean') return enc;
  if (Array.isArray(enc)) { var arr = [], i; for (i = 0; i < enc.length; i++) arr.push(decodeValue(enc[i])); return arr; }
  if (t === 'object') {
    if (typeof enc.t === 'string') {
      var v = enc.v;
      switch (enc.t) {
        case 'Vector3': return new Vector3(v && v[0], v && v[1], v && v[2]);
        case 'CFrame': return new CFrame(v && v[0], v && v[1], v && v[2], v && v[3], v && v[4], v && v[5]);
        case 'Color3': return new Color3(v && v[0], v && v[1], v && v[2]);
        case 'UDim2': return new UDim2(v && v[0], v && v[1], v && v[2], v && v[3]);
        case 'Array': var outArr = []; if (Array.isArray(v)) for (i = 0; i < v.length; i++) outArr.push(decodeValue(v[i])); return outArr;
        case 'Object': var outObj = {}, keys = v ? Object.keys(v) : []; for (i = 0; i < keys.length; i++) outObj[keys[i]] = decodeValue(v[keys[i]]); return outObj;
        default: return decodeValue(v);
      }
    }
    var plain = {}, pkeys = Object.keys(enc);
    for (i = 0; i < pkeys.length; i++) plain[pkeys[i]] = decodeValue(enc[pkeys[i]]);
    return plain;
  }
  return enc;
}
function applySerializedProperties(inst, props) {
  if (!props || typeof props !== 'object') return;
  var keys = Object.keys(props), i, k;
  for (i = 0; i < keys.length; i++) {
    k = keys[i];
    if (k === 'Parent' || k === 'Children' || k === 'ClassName' || k === 'Name' || k === 'PrimaryPart') continue;
    if (k === 'Character' && inst.ClassName === 'Player') continue;
    try { inst.setProperty(k, decodeValue(props[k])); }
    catch (err) { if (typeof console !== 'undefined' && console.warn) console.warn('deserialize: could not set property ' + k + ' on ' + inst.ClassName + ': ' + err); }
  }
}
function destroyChildren(inst) {
  var kids = inst._children.slice(), i;
  for (i = 0; i < kids.length; i++) kids[i].Destroy();
}
function resolvePrimaryPath(inst, data) {
  var path = data && (data._primaryPath || data.PrimaryPartPath);
  if (!path && data && data.Properties && data.Properties.PrimaryPart) {
    var pp = data.Properties.PrimaryPart;
    if (Array.isArray(pp)) path = pp;
    else if (pp && Array.isArray(pp.v)) path = pp.v;
  }
  if (!Array.isArray(path) || inst.ClassName !== 'Model') return;
  var node = inst, i;
  for (i = 0; i < path.length; i++) node = node ? node.FindFirstChild(String(path[i])) : null;
  if (node) inst.PrimaryPart = node;
}
BF.serializeInstance = function (inst) {
  if (!isInstance(inst)) throw new Error('serializeInstance: argument must be an Instance');
  try { if (BF._runtime && BF._runtime.has(inst)) return null; } catch (e) {}
  var result = { ClassName: inst.ClassName, Name: inst.Name, Properties: {}, Children: [] };
  var props = result.Properties, isPart = !!(inst._cframe && inst.IsA('BasePart'));
  var keys = Object.keys(inst), i, k, v, enc;
  for (i = 0; i < keys.length; i++) {
    k = keys[i];
    if (k.charAt(0) === '_') continue;
    if (k === 'Parent' || k === 'Children' || k === 'ClassName' || k === 'Name') continue;
    if (k === 'Character' && inst.ClassName === 'Player') continue;
    if (k === 'PrimaryPart') continue;
    if (isPart && (k === 'Position' || k === 'Orientation')) continue; /* CFrame carries both */
    try { v = inst[k]; } catch (e2) { continue; }
    if (typeof v === 'function' || v instanceof Signal) continue;
    if (isInstance(v)) continue;
    enc = encodeValue(v);
    if (enc !== undefined) props[k] = enc;
  }
  if (isPart && props.CFrame === undefined) props.CFrame = encodeValue(inst._cframe);
  var children = inst._children.slice();
  for (i = 0; i < children.length; i++) {
    try { if (BF._runtime && BF._runtime.has(children[i])) continue; } catch (e3) {}
    var cs = BF.serializeInstance(children[i]); if (cs) result.Children.push(cs);
  }
  if (inst._primaryPart) {
    var path = pathBetween(inst, inst._primaryPart);
    if (path) result._primaryPath = path.slice();
  }
  return result;
};
BF.deserializeInstance = function (data, parent) {
  if (!data || typeof data !== 'object' || typeof data.ClassName !== 'string' || !data.ClassName) throw new Error('deserializeInstance: invalid data (missing ClassName)');
  var inst = new Instance(data.ClassName);
  if (typeof data.Name === 'string') inst.Name = data.Name;
  if (data.ClassName === 'DataModel') destroyChildren(inst); /* drop auto-created services; saved ones follow */
  applySerializedProperties(inst, data.Properties);
  if (Array.isArray(data.Children)) { var i; for (i = 0; i < data.Children.length; i++) BF.deserializeInstance(data.Children[i], inst); }
  resolvePrimaryPath(inst, data);
  if (parent !== undefined && parent !== null) inst.Parent = parent;
  return inst;
};
BF.SavePlace = function (game) {
  var dm = isInstance(game) ? game : BF.game;
  if (!isInstance(dm)) throw new Error('SavePlace: game must be a DataModel Instance');
  var services = [], children = dm._children.slice(), i, s;
  for (i = 0; i < children.length; i++) {
    if (children[i].Name === 'Players' || children[i].ClassName === 'Players') continue;
    s = BF.serializeInstance(children[i]); if (s) services.push(s);
  }
  return { format: 'BloxItPlace', version: 1, data: { Services: services } };
};
function findDirectChild(inst, field, value) {
  var i; for (i = 0; i < inst._children.length; i++) if (inst._children[i][field] === value) return inst._children[i]; return null;
}
BF.LoadPlace = function (game, obj) {
  if (obj === undefined && game && typeof game === 'object' && game.format) { obj = game; game = BF.game; }
  var dm = isInstance(game) ? game : BF.game;
  if (!isInstance(dm)) throw new Error('LoadPlace: game must be a DataModel Instance');
  if (!obj || obj.format !== 'BloxItPlace') throw new Error('LoadPlace: invalid place format (expected format "BloxItPlace")');
  if (obj.version !== undefined && obj.version !== 1) throw new Error('LoadPlace: unsupported BloxItPlace version: ' + obj.version);
  if (!obj.data || typeof obj.data !== 'object' || !Array.isArray(obj.data.Services)) throw new Error('LoadPlace: invalid BloxItPlace data (expected data.Services array)');
  var clearNames = ['Workspace', 'ServerScriptService', 'StarterGui', 'StarterPlayer', 'ReplicatedStorage'], i, svc;
  for (i = 0; i < clearNames.length; i++) { svc = findDirectChild(dm, 'Name', clearNames[i]) || findDirectChild(dm, 'ClassName', clearNames[i]); if (svc) destroyChildren(svc); }
  var services = obj.data.Services;
  for (i = 0; i < services.length; i++) {
    var sd = services[i];
    if (!sd || typeof sd !== 'object') { if (typeof console !== 'undefined' && console.warn) console.warn('LoadPlace: skipping invalid service entry'); continue; }
    if (sd.Name === 'Players' || sd.ClassName === 'Players') continue;
    var existing = null;
    if (typeof sd.Name === 'string' && sd.Name) existing = findDirectChild(dm, 'Name', sd.Name);
    if (!existing && typeof sd.ClassName === 'string' && sd.ClassName) existing = findDirectChild(dm, 'ClassName', sd.ClassName);
    if (existing) {
      if (typeof sd.Name === 'string' && sd.Name && existing.Name !== sd.Name) existing.Name = sd.Name;
      var isLighting = existing.ClassName === 'Lighting' || sd.Name === 'Lighting' || sd.ClassName === 'Lighting';
      applySerializedProperties(existing, sd.Properties);
      var childDatas = Array.isArray(sd.Children) ? sd.Children : [];
      if (!isLighting || childDatas.length) { destroyChildren(existing); var j; for (j = 0; j < childDatas.length; j++) BF.deserializeInstance(childDatas[j], existing); }
      resolvePrimaryPath(existing, sd);
    } else BF.deserializeInstance(sd, dm);
  }
  return dm;
};

/* ---------------- DataModel / game ---------------- */
BF.createDataModel = function () { return new Instance('DataModel'); };
BF.game = BF.createDataModel();

if (typeof module !== 'undefined' && module.exports) module.exports = BF;
})(typeof window !== 'undefined' ? window : globalThis);
