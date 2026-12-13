(function (global) {
'use strict';
var BF = global.BF || (global.BF = {});
if (!BF.Vector3) throw new Error('core.js must load before physics.js');
var Vector3 = BF.Vector3;
var Physics = BF.Physics || (BF.Physics = {});
Physics.DEFAULT_GRAVITY = 60;
if (typeof Physics._time !== 'number' || !isFinite(Physics._time)) Physics._time = 0;
if (!Physics._activePairs) Physics._activePairs = new Set();
if (!Physics._pairMap) Physics._pairMap = new Map();
var activePairs = Physics._activePairs;
var pairMap = Physics._pairMap;
var _nextId = 1;
var _touchTimes = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
var _idByObj = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
var AXES = ['x', 'y', 'z'];

/* ---------- small helpers ---------- */
function isNum(v) { return typeof v === 'number' && isFinite(v); }
function num(v, d) { return isNum(v) ? v : d; }
function vec3(x, y, z) { return new Vector3(x, y, z); }
function cloneVec(v, dflt) {
  if (v && isNum(v.x) && isNum(v.y) && isNum(v.z)) return vec3(v.x, v.y, v.z);
  return dflt ? vec3(dflt.x, dflt.y, dflt.z) : vec3(0, 0, 0);
}
function isVecLike(v) { return !!v && isNum(v.x) && isNum(v.y) && isNum(v.z); }
function isAnchored(part) {
  return !!(part && (part.Anchored === true || part.anchored === true));
}
function canCollide(part) {
  if (!part) return false;
  if ('CanCollide' in part) return !!part.CanCollide;
  if ('canCollide' in part) return !!part.canCollide;
  return true; // Roblox default
}
function getId(part) {
  if (!part || (typeof part !== 'object' && typeof part !== 'function')) return 0;
  if (part._id !== undefined && part._id !== null) return part._id;
  if (part._physicsId !== undefined) return part._physicsId;
  if (part.Id !== undefined && part.Id !== null) return part.Id;
  if (part.id !== undefined && part.id !== null) return part.id;
  if (_idByObj && _idByObj.has(part)) return _idByObj.get(part);
  var id = _nextId++;
  try { part._physicsId = id; } catch (e) { if (_idByObj) _idByObj.set(part, id); }
  return id;
}
function pairKey(a, b) {
  var ia = getId(a), ib = getId(b);
  return (ia < ib || (ia === ib)) ? ia + '_' + ib : ib + '_' + ia;
}
function canonicalPair(a, b) {
  var ia = getId(a), ib = getId(b);
  return ia <= ib ? [a, b] : [b, a];
}
function isIgnored(ignore, part) {
  if (!ignore) return false;
  if (typeof ignore === 'function') { try { return !!ignore(part); } catch (e) { return false; } }
  if (Array.isArray(ignore)) return ignore.indexOf(part) >= 0;
  if (typeof ignore.has === 'function') { try { return ignore.has(part); } catch (e) { return false; } }
  return ignore === part;
}
function fireSignal(sig, arg) {
  if (!sig) return false;
  try {
    if (typeof sig.fire === 'function') { sig.fire(arg); return true; }
    if (typeof sig.Fire === 'function') { sig.Fire(arg); return true; }
    if (typeof sig === 'function') { sig(arg); return true; }
  } catch (e) { /* listener errors must not break physics */ }
  return false;
}
function fireTouched(a, b) { fireSignal(a && a.Touched, b); fireSignal(b && b.Touched, a); }
function fireTouchEnded(a, b) {
  fireSignal(a && (a.TouchEnded || a.touchedEnded), b);
  fireSignal(b && (b.TouchEnded || b.touchedEnded), a);
}
function touchGet(a, b) {
  if (!_touchTimes || !a || !b) return undefined;
  var inner = _touchTimes.get(a);
  return inner ? inner.get(b) : undefined;
}
function touchSet(a, b, t) {
  if (!_touchTimes || !a || !b) return;
  var inner = _touchTimes.get(a);
  if (!inner) { inner = new WeakMap(); _touchTimes.set(a, inner); }
  inner.set(b, t);
}
function maybeFireTouched(a, b) {
  var last = touchGet(a, b);
  if (last === undefined) last = touchGet(b, a);
  if (last !== undefined && (Physics._time - last) < 0.15) return false;
  fireTouched(a, b);
  touchSet(a, b, Physics._time);
  touchSet(b, a, Physics._time);
  return true;
}

/* ---------- part field access (duck-typed against core.js) ---------- */
function getPositionRef(part) {
  if (!part) return null;
  try { var p = part.Position; if (isVecLike(p)) return p; } catch (e) {}
  try {
    var cf = part.CFrame;
    if (cf) {
      if (isVecLike(cf.position)) return cf.position;
      if (isVecLike(cf.Position)) return cf.Position;
    }
  } catch (e2) {}
  try { var q = part.position; if (isVecLike(q)) return q; } catch (e3) {}
  return null;
}
function getPositionClone(part) {
  var p = getPositionRef(part);
  return p ? vec3(p.x, p.y, p.z) : vec3(0, 0, 0);
}
function setPartPosition(part, x, y, z) {
  var p = getPositionRef(part);
  if (p) { p.x = x; p.y = y; p.z = z; }
  var cf = null;
  try { cf = part.CFrame; } catch (e) {}
  try {
    if (cf && isVecLike(cf.position) && cf.position !== p) {
      cf.position.x = x; cf.position.y = y; cf.position.z = z;
    }
  } catch (e2) {}
  var check = getPositionRef(part);
  if (!check || check.x !== x || check.y !== y || check.z !== z) {
    try { part.Position = vec3(x, y, z); } catch (e3) {}
    check = getPositionRef(part);
    if ((!check || check.x !== x || check.y !== y || check.z !== z) && cf) {
      try { cf.position = vec3(x, y, z); } catch (e4) {}
    }
  }
}
function getSize(part) {
  if (!part) return vec3(1, 1, 1);
  var s = null;
  try { s = part.Size; } catch (e) {}
  if (!isVecLike(s)) { try { s = part.size; } catch (e2) {} }
  if (!isVecLike(s)) return vec3(1, 1, 1);
  return vec3(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z));
}
function getYaw(part) {
  if (!part) return 0;
  var cf = null;
  try { cf = part.CFrame; } catch (e) {}
  if (cf) {
    if (isNum(cf.yaw)) return cf.yaw;
    if (isNum(cf._yaw)) return cf._yaw;
    if (isNum(cf.Yaw)) return cf.Yaw;
    var r = cf.rotation;
    if (r) {
      if (isNum(r.yaw)) return r.yaw;
      if (isNum(r.y)) return r.y;
      if (r.euler && isNum(r.euler.y)) return r.euler.y;
    }
    var lv = cf.lookVector || cf.LookVector;
    if (lv && isNum(lv.x) && isNum(lv.z) && (lv.x !== 0 || lv.z !== 0)) {
      return Math.atan2(-lv.x, -lv.z); // Ry(yaw)*(0,0,-1) = (-sin,0,-cos)
    }
    var rv = cf.rightVector || cf.RightVector;
    if (rv && isNum(rv.x) && isNum(rv.z) && (rv.x !== 0 || rv.z !== 0)) {
      return Math.atan2(-rv.z, rv.x); // Ry(yaw)*(1,0,0) = (cos,0,-sin)
    }
  }
  if (isNum(part.Yaw)) return part.Yaw;
  if (isNum(part.yaw)) return part.yaw;
  return 0;
}
function getVelocityRef(part, create) {
  if (!part) return null;
  var v = null;
  try { v = part.Velocity; } catch (e) {}
  if (!isVecLike(v)) { try { v = part.velocity; } catch (e2) {} }
  if (isVecLike(v)) {
    // Pin the reference back through the setter if the getter returned a copy.
    try { if (part.Velocity !== v && ('Velocity' in part)) part.Velocity = v; } catch (e3) {}
    return v;
  }
  if (!create) return null;
  v = vec3(0, 0, 0);
  try { part.Velocity = v; } catch (e4) {
    try { part.velocity = v; } catch (e5) {}
  }
  return v;
}

/* ---------- AABB ---------- */
/* Yaw-only approximation: pitch/roll are ignored. Rotation uses the same
   right-handed Ry convention as core CFrame (applied after Rz, Rx):
   Ry(yaw): x' = cos*x + sin*z ; z' = -sin*x + cos*z.
   Ball/Sphere parts use Size as their diameter box. */
Physics.worldAABB = function (part) {
  var pos = getPositionClone(part);
  var size = getSize(part);
  var yaw = getYaw(part);
  var hx = size.x / 2, hy = size.y / 2, hz = size.z / 2;
  var c = Math.cos(yaw), s = Math.sin(yaw);
  var minX = Infinity, minY = Infinity, minZ = Infinity;
  var maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (var i = 0; i < 8; i++) {
    var lx = (i & 1) ? hx : -hx;
    var ly = (i & 2) ? hy : -hy;
    var lz = (i & 4) ? hz : -hz;
    var wx = pos.x + lx * c + lz * s;
    var wy = pos.y + ly;
    var wz = pos.z - lx * s + lz * c;
    if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
    if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
    if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
  }
  var min = vec3(minX, minY, minZ);
  var max = vec3(maxX, maxY, maxZ);
  return {
    min: min, max: max,
    size: vec3(maxX - minX, maxY - minY, maxZ - minZ),
    center: vec3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2)
  };
};
function aabbFromCenterSize(center, size) {
  var hx = size.x / 2, hy = size.y / 2, hz = size.z / 2;
  return {
    min: vec3(center.x - hx, center.y - hy, center.z - hz),
    max: vec3(center.x + hx, center.y + hy, center.z + hz),
    size: vec3(size.x, size.y, size.z),
    center: vec3(center.x, center.y, center.z)
  };
}
Physics.aabbOverlap = function (a, b) {
  if (!a || !b || !a.min || !a.max || !b.min || !b.max) return false;
  return a.min.x < b.max.x && a.max.x > b.min.x &&
         a.min.y < b.max.y && a.max.y > b.min.y &&
         a.min.z < b.max.z && a.max.z > b.min.z;
};
/* Minimal-axis overlap info: {axis, penetration, dir} where dir is the sign
   from box a's center toward box b's center along the axis. */
function overlapInfo(a, b) {
  var dx = b.center.x - a.center.x;
  var dy = b.center.y - a.center.y;
  var dz = b.center.z - a.center.z;
  var px = (a.size.x + b.size.x) / 2 - Math.abs(dx);
  var py = (a.size.y + b.size.y) / 2 - Math.abs(dy);
  var pz = (a.size.z + b.size.z) / 2 - Math.abs(dz);
  if (px <= 0 || py <= 0 || pz <= 0) return null;
  var axis = 'x', pen = px, diff = dx;
  if (py < pen) { axis = 'y'; pen = py; diff = dy; }
  if (pz < pen) { axis = 'z'; pen = pz; diff = dz; }
  return { axis: axis, penetration: pen, dir: diff >= 0 ? 1 : -1 };
}
Physics.getPartsInBox = function (center, size, parts, ignore) {
  var out = [];
  if (!center || !size || !parts) return out;
  var box = aabbFromCenterSize(
    vec3(num(center.x, 0), num(center.y, 0), num(center.z, 0)),
    vec3(Math.abs(num(size.x, 0)), Math.abs(num(size.y, 0)), Math.abs(num(size.z, 0))));
  var list = Array.isArray(parts) ? parts : [parts];
  for (var i = 0; i < list.length; i++) {
    var part = list[i];
    if (!part || isIgnored(ignore, part)) continue;
    if (Physics.aabbOverlap(box, Physics.worldAABB(part))) out.push(part);
  }
  return out;
};

/* ---------- raycast (slab method vs world AABB) ---------- */
Physics.raycast = function (origin, dir, parts, opts) {
  if (!origin || !dir || !parts) return null;
  var dx = num(dir.x, 0), dy = num(dir.y, 0), dz = num(dir.z, 0);
  var len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (!isFinite(len) || len === 0) return null;
  var o = [num(origin.x, 0), num(origin.y, 0), num(origin.z, 0)];
  var d = [dx / len, dy / len, dz / len];
  opts = opts || {};
  var maxDistance = isNum(opts.maxDistance) ? opts.maxDistance : 1000;
  if (maxDistance < 0) return null;
  var ignore = opts.ignore !== undefined ? opts.ignore :
    (opts.ignoreParts !== undefined ? opts.ignoreParts : null);
  var onlyCanCollide = !!opts.onlyCanCollide;
  var skipInvisible = !!opts.skipInvisible;
  var list = Array.isArray(parts) ? parts : [parts];
  var best = null, bestDist = Infinity;
  for (var i = 0; i < list.length; i++) {
    var part = list[i];
    if (!part || isIgnored(ignore, part)) continue;
    if (onlyCanCollide && !canCollide(part)) continue;
    if (skipInvisible && isNum(part.Transparency) && part.Transparency >= 1) continue;
    var box = Physics.worldAABB(part);
    var mins = [box.min.x, box.min.y, box.min.z];
    var maxs = [box.max.x, box.max.y, box.max.z];
    var tmin = -Infinity, tmax = Infinity, hitAxis = -1, exitAxis = -1, miss = false;
    for (var a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-12) {
        if (o[a] < mins[a] || o[a] > maxs[a]) { miss = true; break; }
      } else {
        var inv = 1 / d[a];
        var t1 = (mins[a] - o[a]) * inv;
        var t2 = (maxs[a] - o[a]) * inv;
        var tNear = t1 < t2 ? t1 : t2;
        var tFar = t1 < t2 ? t2 : t1;
        if (tNear > tmin) { tmin = tNear; hitAxis = a; }
        if (tFar < tmax) { tmax = tFar; exitAxis = a; }
      }
    }
    if (miss || tmax < tmin || tmax < 0) continue;
    var dist, nAxis;
    if (tmin >= 0) {
      if (tmin > maxDistance) continue;
      dist = tmin; nAxis = hitAxis;
    } else { // origin inside the box
      dist = 0; nAxis = exitAxis >= 0 ? exitAxis : 0;
    }
    if (dist >= bestDist || dist > maxDistance) continue; // strict: first wins ties
    var normal = vec3(0, 0, 0);
    if (nAxis >= 0) normal[AXES[nAxis]] = d[nAxis] > 0 ? -1 : 1; // against the ray
    var position = vec3(o[0] + d[0] * dist, o[1] + d[1] * dist, o[2] + d[2] * dist);
    best = { part: part, position: position, point: position, normal: normal, distance: dist };
    bestDist = dist;
  }
  return best;
};

/* ---------- part simulation ---------- */
/* contacts: {a, b, normal, penetration}; normal points from a toward b.
   Touched fires (both ways) throttled to >=0.15s per pair via BF.Physics._time;
   TouchEnded fires on separation for pairs involving parts in this call. */
Physics.stepParts = function (parts, dt, gravity) {
  if (!parts) return [];
  dt = isNum(dt) ? dt : 0;
  if (dt < 0) dt = 0;
  if (dt > 0.1) dt = 0.1;
  if (dt <= 0) return [];
  if (!isNum(gravity)) gravity = Physics.DEFAULT_GRAVITY;
  var list = Array.isArray(parts) ? parts : [parts];
  var statics = [], dynamics = [];
  var i, part;
  for (i = 0; i < list.length; i++) {
    part = list[i];
    if (!part || !canCollide(part)) continue;
    if (isAnchored(part)) statics.push(part); else dynamics.push(part);
  }
  var n = Math.max(1, Math.ceil(dt / (1 / 60)));
  var h = dt / n;
  var merged = new Map();      // pairKey -> contact (largest penetration kept)
  var seenThisCall = new Set();

  function recordContact(a, b, axis, pen, dirAToB) {
    var normal = vec3(0, 0, 0);
    normal[axis] = dirAToB;
    var key = pairKey(a, b);
    seenThisCall.add(key);
    var prev = merged.get(key);
    if (!prev || pen > prev.penetration) merged.set(key, { a: a, b: b, normal: normal, penetration: pen });
    activePairs.add(key);
    if (!pairMap.has(key)) pairMap.set(key, canonicalPair(a, b));
    maybeFireTouched(a, b);
  }

  for (var s = 0; s < n; s++) {
    Physics._time += h;
    for (i = 0; i < dynamics.length; i++) dynamics[i]._physicsGrounded = false;
    // integrate
    for (i = 0; i < dynamics.length; i++) {
      part = dynamics[i];
      var vel = getVelocityRef(part, true);
      if (!vel) continue;
      if (!isNum(vel.x)) vel.x = 0;
      if (!isNum(vel.y)) vel.y = 0;
      if (!isNum(vel.z)) vel.z = 0;
      vel.y -= gravity * h;
      var p = getPositionRef(part);
      if (p) setPartPosition(part, p.x + vel.x * h, p.y + vel.y * h, p.z + vel.z * h);
    }
    // dynamic vs static (anchored colliders)
    for (i = 0; i < dynamics.length; i++) {
      var dyn = dynamics[i];
      for (var j = 0; j < statics.length; j++) {
        var stat = statics[j];
        if (dyn === stat) continue;
        var info = overlapInfo(Physics.worldAABB(dyn), Physics.worldAABB(stat));
        if (!info) continue;
        var c = getPositionClone(dyn);
        c[info.axis] += (-info.dir) * info.penetration; // push dyn out, away from stat
        setPartPosition(dyn, c.x, c.y, c.z);
        var dv = getVelocityRef(dyn, false);
        if (dv && dv[info.axis] * info.dir > 0) dv[info.axis] = 0; // velocity into surface
        if (info.axis === 'y' && info.dir < 0) dyn._physicsGrounded = true; // pushed +Y
        recordContact(dyn, stat, info.axis, info.penetration, info.dir);
      }
    }
    // dynamic vs dynamic: split positional correction half/half (AABB approx)
    for (i = 0; i < dynamics.length; i++) {
      for (j = i + 1; j < dynamics.length; j++) {
        var da = dynamics[i], db = dynamics[j];
        if (isAnchored(da) || isAnchored(db)) continue;
        var info2 = overlapInfo(Physics.worldAABB(da), Physics.worldAABB(db));
        if (!info2) continue;
        var half = info2.penetration / 2;
        var ca = getPositionClone(da); ca[info2.axis] -= info2.dir * half;
        setPartPosition(da, ca.x, ca.y, ca.z);
        var cb = getPositionClone(db); cb[info2.axis] += info2.dir * half;
        setPartPosition(db, cb.x, cb.y, cb.z);
        var va = getVelocityRef(da, false), vb = getVelocityRef(db, false);
        if (va && vb && isNum(va[info2.axis]) && isNum(vb[info2.axis])) {
          var rel = (vb[info2.axis] - va[info2.axis]) * info2.dir; // <0 means approaching
          if (rel < 0) {
            var avg = (va[info2.axis] + vb[info2.axis]) / 2;
            va[info2.axis] = avg; vb[info2.axis] = avg;
          }
        }
        recordContact(da, db, info2.axis, info2.penetration, info2.dir);
      }
    }
  }

  // TouchEnded for pairs that separated (only pairs touching this call's parts)
  var current = new Set(list);
  var stale = [];
  activePairs.forEach(function (key) { if (!seenThisCall.has(key)) stale.push(key); });
  for (i = 0; i < stale.length; i++) {
    var pr = pairMap.get(stale[i]);
    if (!pr) { activePairs.delete(stale[i]); continue; }
    if (!current.has(pr[0]) && !current.has(pr[1])) continue;
    fireTouchEnded(pr[0], pr[1]);
    activePairs.delete(stale[i]);
    pairMap.delete(stale[i]);
  }
  var contacts = [];
  merged.forEach(function (contact) { contacts.push(contact); });
  return contacts;
};

/* ---------- character controller ---------- */
function ensureCharVec(char, lower, upper, dflt) {
  var v = null;
  try { v = char[lower]; } catch (e) {}
  if (!isVecLike(v)) { try { v = char[upper]; } catch (e2) {} }
  if (isVecLike(v)) {
    try { if (char[lower] !== v) char[lower] = v; } catch (e3) {}
    return v;
  }
  v = vec3(dflt.x, dflt.y, dflt.z);
  try { char[lower] = v; } catch (e4) {}
  return v;
}
Physics.makeCharacterState = function (positionCenter) {
  return {
    position: cloneVec(positionCenter, { x: 0, y: 0, z: 0 }),
    size: vec3(2, 5, 1),
    velocity: vec3(0, 0, 0),
    grounded: false
  };
};
Physics.charAABB = function (char) {
  var pos = char ? ensureCharVec(char, 'position', 'Position', { x: 0, y: 0, z: 0 }) : vec3(0, 0, 0);
  var size = char ? ensureCharVec(char, 'size', 'Size', { x: 2, y: 5, z: 1 }) : vec3(2, 5, 1);
  var sx = Math.abs(num(size.x, 2)), sy = Math.abs(num(size.y, 5)), sz = Math.abs(num(size.z, 1));
  return {
    min: vec3(pos.x - sx / 2, pos.y - sy / 2, pos.z - sz / 2),
    max: vec3(pos.x + sx / 2, pos.y + sy / 2, pos.z + sz / 2),
    size: size,
    center: pos
  };
};
/* Arcade controller: horizontal velocity set directly each substep,
   gravity integrated on velocity.y, axis-separated Y then X then Z moves.
   Returns grounded. opts: {gravity=60, colliders, velocityXZ |
   moveDir+speed(default 16), jump, jumpPower=30, ignore}. */
Physics.stepCharacter = function (char, dt, opts) {
  if (!char) return false;
  opts = opts || {};
  dt = isNum(dt) ? dt : 0;
  if (dt < 0) dt = 0;
  if (dt > 0.1) dt = 0.1;
  if (dt <= 0) return !!char.grounded;
  var gravity = isNum(opts.gravity) ? opts.gravity :
    (isNum(opts.Gravity) ? opts.Gravity : Physics.DEFAULT_GRAVITY);
  var jumpPower = isNum(opts.jumpPower) ? opts.jumpPower : 30;
  var colliders = opts.colliders !== undefined ? opts.colliders :
    (opts.parts !== undefined ? opts.parts : []);
  var colliderList = Array.isArray(colliders) ? colliders :

    (colliders ? [colliders] : []);
  var pos = ensureCharVec(char, 'position', 'Position', { x: 0, y: 0, z: 0 });
  var vel = ensureCharVec(char, 'velocity', 'Velocity', { x: 0, y: 0, z: 0 });
  ensureCharVec(char, 'size', 'Size', { x: 2, y: 5, z: 1 });
  if (!isNum(vel.x)) vel.x = 0;
  if (!isNum(vel.y)) vel.y = 0;
  if (!isNum(vel.z)) vel.z = 0;

  var desiredX = vel.x, desiredZ = vel.z; // default: keep current horizontal velocity
  if (isVecLike(opts.velocityXZ)) {
    desiredX = opts.velocityXZ.x; desiredZ = opts.velocityXZ.z;
  } else if (isVecLike(opts.velocity)) {
    desiredX = opts.velocity.x; desiredZ = opts.velocity.z;
  } else if (opts.moveDir && isNum(opts.moveDir.x) && isNum(opts.moveDir.z)) {
    var mx = opts.moveDir.x, mz = opts.moveDir.z;
    var ml = Math.sqrt(mx * mx + mz * mz);
    var speed = isNum(opts.speed) ? opts.speed : 16;
    if (ml > 1e-12) { desiredX = mx / ml * speed; desiredZ = mz / ml * speed; }
    else { desiredX = 0; desiredZ = 0; }
  }

  if ((opts.jump || opts.Jump) && char.grounded) {
    vel.y = jumpPower;
    char.grounded = false;
  }

  var ignore = opts.ignore !== undefined ? opts.ignore : null;
  var cBoxes = [];
  for (var i = 0; i < colliderList.length; i++) {
    var c = colliderList[i];
    if (!c || isIgnored(ignore, c) || !canCollide(c)) continue;
    cBoxes.push(Physics.worldAABB(c));
  }

  function moveAxis(axis, delta) {
    pos[axis] += delta;
    var box = Physics.charAABB(char);
    var bsize = box.size;
    for (var k = 0; k < cBoxes.length; k++) {
      var cb = cBoxes[k];
      if (!Physics.aabbOverlap(box, cb)) continue;
      var pen = (bsize[axis] + cb.size[axis]) / 2 - Math.abs(box.center[axis] - cb.center[axis]);
      if (pen <= 0) continue;
      var push;
      if (delta > 0) push = -pen;
      else if (delta < 0) push = pen;
      else push = box.center[axis] >= cb.center[axis] ? pen : -pen;
      pos[axis] += push;
      vel[axis] = 0;
      if (axis === 'y' && push > 0) char.grounded = true;
      box = Physics.charAABB(char);
      bsize = box.size;
    }
  }

  var n = Math.max(1, Math.ceil(dt / (1 / 60)));
  var h = dt / n;
  for (var s = 0; s < n; s++) {
    vel.y -= gravity * h;
    vel.x = desiredX;
    vel.z = desiredZ;
    char.grounded = false;
    moveAxis('y', vel.y * h);
    moveAxis('x', vel.x * h);
    moveAxis('z', vel.z * h);
  }
  return !!char.grounded;
};

/* Ray down from just above the feet: origin = position - (0, size.y/2 - 0.1, 0)
   for a center position (default character height 5). Returns the raycast
   distance from that origin, or null. Optional 4th arg: size Vector3 or
   {size / sizeY / maxDown} options object (maxDown may also be such an object). */
Physics.findGround = function (position, colliders, maxDown, sizeOrOpts) {
  var maxD = 100, sizeY = 5;
  function applyOpts(o) {
    if (!o) return;
    if (isNum(o.maxDown)) maxD = o.maxDown;
    if (isNum(o.sizeY)) sizeY = o.sizeY;
    if (o.size && isNum(o.size.y)) sizeY = o.size.y;
  }
  if (maxDown && typeof maxDown === 'object') applyOpts(maxDown);
  else if (isNum(maxDown)) maxD = maxDown;
  if (sizeOrOpts) {
    if (isNum(sizeOrOpts.y)) sizeY = sizeOrOpts.y;
    else applyOpts(sizeOrOpts);
  }
  if (!position || !colliders) return null;
  var origin = vec3(num(position.x, 0), num(position.y, 0) - sizeY / 2 + 0.1, num(position.z, 0));
  var hit = Physics.raycast(origin, vec3(0, -1, 0), colliders, { maxDistance: maxD });
  return hit ? hit.distance : null;
};

if (typeof module !== 'undefined' && module.exports) module.exports = Physics;
})(typeof globalThis !== 'undefined' ? globalThis : this);
