(function (global) {
'use strict';
/*
 * BloxIt PMX clothing physics (js/cloth.js → BF.Cloth).
 *
 * Real verlet clothing/hair simulation for locally imported PMX models:
 * derives the model's OWN cape/mantle, hair, ribbon, tail, skirt and ear
 * bone chains from asset.bones, simulates them with BF.Sim verlet ropes,
 * and converts verlet sway into bone rotations that js/model.js applies in
 * its FK/skinning pass. DOM-free, headless-testable, no dependencies.
 *
 * The PMX ships D/EX deform bones plus "Sp_*" secondary bones (MMD spring
 * bones) with rigid bodies + joints. We do not simulate Bullet-style joints;
 * instead each named bone family becomes a distance-constrained verlet chain
 * with wind, gravity scale, damping, angular limits and spherical colliders.
 */
var BF = global.BF || (global.BF = {});
var Cloth = BF.Cloth || (BF.Cloth = {});
Cloth.VERSION = 'bloxit-cloth-1';

function isNum(v) { return typeof v === 'number' && isFinite(v); }
function num(v, d) { return isNum(v) ? v : d; }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function vsub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function vlen(a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); }
function vnorm(a) { var l = vlen(a) || 1e-6; return [a[0] / l, a[1] / l, a[2] / l]; }
function vcross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function vdot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function arrOf(p) {
  if (!p) return [0, 0, 0];
  if (p.length && p.length >= 3) return [p[0], p[1], p[2]];
  return [num(p.x, 0), num(p.y, 0), num(p.z, 0)];
}
function setArr(p, a) {
  if (Array.isArray(p) || (p && p.length >= 3)) { p[0] = a[0]; p[1] = a[1]; p[2] = a[2]; return p; }
  if (p) { p.x = a[0]; p.y = a[1]; p.z = a[2]; }
  return p;
}

var KIND_RULES = [
  [/Mantle|Hood|Cape|マント/i, 'cape'],
  [/Hair|髪/i, 'hair'],
  [/Ribbon|リボン/i, 'ribbon'],
  [/Tail|尻尾|しっぽ/i, 'tail'],
  [/Skirt|スカート/i, 'skirt'],
  [/Ear|耳/i, 'ear']
];
function kindOf(name) {
  for (var i = 0; i < KIND_RULES.length; i++) if (KIND_RULES[i][0].test(name)) return KIND_RULES[i][1];
  return 'other';
}
/* Tunables per kind: gravity scale, wind sensitivity, max swing angle,
   constraint iterations, damping (velocity retention), stiffness blend. */
var KIND_PARAMS = {
  cape:   { gravityScale: 1.15, wind: 1.6, maxAngle: 0.85, iterations: 5, damping: 0.93, stiffness: 0.7 },
  hair:   { gravityScale: 0.85, wind: 0.9, maxAngle: 0.75, iterations: 4, damping: 0.94, stiffness: 0.65 },
  ribbon: { gravityScale: 0.7,  wind: 1.4, maxAngle: 0.95, iterations: 4, damping: 0.92, stiffness: 0.6 },
  tail:   { gravityScale: 0.8,  wind: 0.8, maxAngle: 0.9,  iterations: 4, damping: 0.93, stiffness: 0.65 },
  skirt:  { gravityScale: 1.0,  wind: 0.8, maxAngle: 0.6,  iterations: 5, damping: 0.94, stiffness: 0.8 },
  ear:    { gravityScale: 0.5,  wind: 0.5, maxAngle: 0.5,  iterations: 3, damping: 0.95, stiffness: 0.6 },
  other:  { gravityScale: 1.0,  wind: 0.5, maxAngle: 0.6,  iterations: 4, damping: 0.94, stiffness: 0.7 }
};
Cloth.KIND_PARAMS = KIND_PARAMS;

/* Group bones into families by stripping the trailing "_NN" index.
   `Sp_Ch_Mantle0_BL_00..03` → family `Sp_Ch_Mantle0_BL`, one chain of 4. */
function familyOf(name) {
  return String(name || '').replace(/[_\-\s]+\d+$/, '');
}
function orderSuffix(name) {
  var m = /(\d+)$/.exec(String(name || ''));
  return m ? parseInt(m[1], 10) : 0;
}
Cloth.familyOf = familyOf;

Cloth.deriveChains = function (asset, opts) {
  opts = opts || {};
  var bones = (asset && asset.bones) || [];
  var families = Object.create(null);
  for (var i = 0; i < bones.length; i++) {
    var b = bones[i], name = String(b.en || b.name || '');
    if (!name) continue;
    var fam = familyOf(name);
    if (fam === name) continue; // no numeric suffix: single bone, skip
    var kind = kindOf(name);
    if (kind === 'other' && !opts.includeOther) continue;
    if (!families[fam]) families[fam] = { family: fam, kind: kind, bones: [] };
    families[fam].bones.push(b);
  }
  var out = [];
  for (var famKey in families) {
    var f = families[famKey];
    f.bones.sort(function (a, b2) { return orderSuffix(a.en || a.name) - orderSuffix(b2.en || b2.name); });
    if (f.bones.length < 2) continue;
    var p = KIND_PARAMS[f.kind] || KIND_PARAMS.other;
    var first = f.bones[0];
    var anchor = first.parent >= 0 && first.parent !== undefined ? first.parent : first.i;
    var indices = f.bones.map(function (x) { return x.i; });
    var restDirs = [], lengths = [];
    for (var k = 0; k < f.bones.length; k++) {
      var bb = f.bones[k];
      var d = vsub(arrOf(bb.tail), arrOf(bb.head));
      if (vlen(d) < 1e-5) d = [0, -0.2, 0];
      restDirs.push(vnorm(d));
      lengths.push(vlen(d));
    }
    out.push({
      id: famKey, family: famKey, kind: f.kind, bones: indices, anchor: anchor,
      restDirs: restDirs, lengths: lengths,
      gravityScale: num(p.gravityScale, 1), wind: num(p.wind, 1),
      maxAngle: num(p.maxAngle, 0.7), iterations: num(p.iterations, 4),
      damping: num(p.damping, 0.94), stiffness: num(p.stiffness, 0.7)
    });
  }
  out.sort(function (a, b) { return a.id.localeCompare(b.id); });
  return out;
};

/* Rotation from bind direction `a` to current direction `b`, expressed as
   Euler [yaw,pitch,roll] in the Ry*Rx*Rz convention used by BF.GLMath.
   Small-angle approximation via axis-angle → euler is stable here. */
Cloth.directionEuler = function (a, b, maxAngle) {
  var u = vnorm(a), w = vnorm(b);
  var d = clamp(vdot(u, w), -1, 1);
  var ang = Math.acos(d);
  if (!isFinite(ang)) return [0, 0, 0];
  var lim = num(maxAngle, 0.8);
  if (ang > lim) ang = lim;
  var axis = vcross(u, w);
  var al = vlen(axis);
  if (al < 1e-8 || ang < 1e-6) return [0, 0, 0];
  axis = [axis[0] / al, axis[1] / al, axis[2] / al];
  // axis-angle → approximate euler deltas (small angles; exact enough for sway)
  var s = Math.sin(ang);
  return [clamp(axis[1] * s, -lim, lim), clamp(axis[0] * s, -lim, lim), clamp(axis[2] * s, -lim, lim)];
};

/* Build the simulation. `opts.globals` is a Float32Array(16*boneCount) that
   js/model.js fills with FK global matrices each frame (column-major). */
Cloth.create = function (asset, opts) {
  opts = opts || {};
  var Sim = BF.Sim;
  var specs = Cloth.deriveChains(asset, opts);
  var B = (asset && asset.bones) ? asset.bones.length : 0;
  var world = Sim && Sim.createWorld ? Sim.createWorld({ gravity: num(opts.gravity, 60) }) : null;
  var api = {
    specs: specs, chains: [], world: world, time: 0,
    enabled: opts.enabled !== false,
    wind: opts.wind || [0, 0, 0],
    colliders: [],
    lastRotations: 0
  };
  if (!Sim || !Sim.createRope || !world || !B) return api;
  var globals = opts.globals || new Float32Array(16 * B);
  api.globals = globals;
  for (var i = 0; i < specs.length; i++) {
    var sp = specs[i];
    var total = sp.lengths.reduce(function (a, b) { return a + b; }, 0);
    var segs = sp.bones.length;
    var chain = Sim.createRope([0, 0, 0], [0, -total, 0], segs,
      { segmentLength: total / Math.max(1, segs), sag: 0, iterations: sp.iterations });
    // Per-link rest lengths from the actual bone geometry.
    for (var k = 0; k < segs; k++) if (chain.constraints[k]) chain.constraints[k].rest = sp.lengths[k];
    chain.iterations = sp.iterations;
    var c = { spec: sp, chain: chain, prev: new Float32Array(segs * 3) };
    api.chains.push(c);
    if (typeof world.addRope === 'function') world.addRope(chain);
  }
  // Spherical colliders anchored to bones (head + legs) so cloth/hair does
  // not pass through the body.
  api.addCollider = function (bone, radius, offset) {
    api.colliders.push({ bone: bone, radius: num(radius, 0.5), offset: offset || [0, 0, 0] });
    return api.colliders.length;
  };
  if (opts.colliders !== false) {
    autoColliders(asset, api);
  }

  function headOf(gi) {
    var o = gi * 16;
    return [globals[o + 12], globals[o + 13], globals[o + 14]];
  }
  /* Lay every chain out along its bind-pose bone directions starting at
     the anchor's FK head. Called once, when FK globals first become real. */
  function initializeToBind() {
    var anchorPos = headOf(api.chains.length ? api.chains[0].spec.anchor : 0);
    if (vlen(anchorPos) < 1e-6) return; // globals not filled yet
    api._initialized = true;
    for (var ci = 0; ci < api.chains.length; ci++) {
      var c = api.chains[ci], sp = c.spec, pts = c.chain.points;
      var p = headOf(sp.anchor);
      for (var k = 0; k < pts.length; k++) {
        setArr(pts[k].position, p);
        setArr(pts[k].prev, p);
        pts[k].pinned = (k === 0);
        if (k < sp.restDirs.length) {
          var d = sp.restDirs[k], l = sp.lengths[k];
          p = [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l];
        }
      }
    }
  }
  function pinAndStep(dt) {
    dt = clamp(num(dt, 1 / 60), 0, 0.05);
    api.time += dt;
    var w = arrOf(api.wind), g = num(world.gravity, 60);
    for (var ci = 0; ci < api.chains.length; ci++) {
      var c = api.chains[ci], sp = c.spec, ch = c.chain, pts = ch.points;
      var anchorPos = headOf(sp.anchor);
      // Pin point 0 to the anchor bone's FK head.
      if (pts[0]) {
        setArr(pts[0].position, anchorPos);
        setArr(pts[0].prev, anchorPos);
        pts[0].pinned = true;
      }
      // Force injection the verlet way: rewrite `prev` so that
      // (position - prev) == damped velocity + acceleration. Sim's chain.step
      // then integrates exactly once (no double integration).
      for (var pi = 1; pi < pts.length; pi++) {
        var p = pts[pi], pos = arrOf(p.position), prev = arrOf(p.prev);
        var vel = vsub(pos, prev), damp = sp.damping;
        var acc = [w[0] * sp.wind * dt * dt, -g * (sp.gravityScale - 1) * dt * dt, w[2] * sp.wind * dt * dt];
        var target = [vel[0] * damp + acc[0], vel[1] * damp + acc[1], vel[2] * damp + acc[2]];
        setArr(p.prev, vsub(pos, target));
      }
      // Verlet distance constraints (Sim's chain.step handles gravity itself,
      // so pass a zero-gravity world to avoid double integration).
      var zeroWorld = { gravity: 0, grid: null };
      ch.step(dt, zeroWorld);
      // Spring-bone restoration: pull each point toward its bind-pose
      // direction relative to the previous point (MMD spring physics).
      // Without this, gravity folds horizontal cape/hair chains flat.
      var pull = clamp(sp.stiffness * 0.35, 0, 0.8);
      for (var sj = 1; sj < pts.length; sj++) {
        var pp0 = arrOf(pts[sj - 1].position), pc = arrOf(pts[sj].position);
        var rd = sp.restDirs[sj - 1], rl = sp.lengths[sj - 1];
        var tgt = [pp0[0] + rd[0] * rl, pp0[1] + rd[1] * rl, pp0[2] + rd[2] * rl];
        setArr(pts[sj].position, [pc[0] + (tgt[0] - pc[0]) * pull,
                                  pc[1] + (tgt[1] - pc[1]) * pull,
                                  pc[2] + (tgt[2] - pc[2]) * pull]);
      }
      // Spherical colliders after constraints.
      for (var q = 1; q < pts.length; q++) {
        var pp = arrOf(pts[q].position);
        for (var col = 0; col < api.colliders.length; col++) {
          var cd = api.colliders[col];
          var cp = headOf(cd.bone);
          cp = [cp[0] + cd.offset[0], cp[1] + cd.offset[1], cp[2] + cd.offset[2]];
          var dv = vsub(pp, cp), dl = vlen(dv);
          var minR = cd.radius + 0.02;
          if (dl < minR && dl > 1e-6) {
            var f = minR / dl;
            pp = [cp[0] + dv[0] * f, cp[1] + dv[1] * f, cp[2] + dv[2] * f];
            setArr(pts[q].position, pp);
          }
        }
      }
    }
  }
  /* Convert verlet sway → bone-local euler deltas written into `extraRot`
     (object keyed by PMX bone index). Returns number of rotations written. */
  api.step = function (dt, globalsIn, extraRot) {
    if (!api.enabled) return 0;
    if (globalsIn && globalsIn !== globals) globals.set(globalsIn);
    if (!api._initialized) initializeToBind();
    pinAndStep(dt);
    var n = 0;
    for (var ci = 0; ci < api.chains.length; ci++) {
      var c = api.chains[ci], sp = c.spec, pts = c.chain.points;
      var parentE = [0, 0, 0];
      for (var k = 0; k < sp.bones.length && k + 1 < pts.length; k++) {
        var cur = vnorm(vsub(arrOf(pts[k + 1].position), arrOf(pts[k].position)));
        var e = Cloth.directionEuler(sp.restDirs[k], cur, sp.maxAngle);
        // Local delta = world delta − parent's world delta (children inherit).
        var local = [e[0] - parentE[0], e[1] - parentE[1], e[2] - parentE[2]];
        // Smooth toward the target (spring-like stiffness) to avoid jitter.
        var prev = c.prev.subarray(k * 3, k * 3 + 3);
        var a = clamp(sp.stiffness, 0, 1);
        local = [prev[0] + (local[0] - prev[0]) * a,
                 prev[1] + (local[1] - prev[1]) * a,
                 prev[2] + (local[2] - prev[2]) * a];
        var cap = sp.maxAngle * 0.45;
        local = [clamp(local[0], -cap, cap), clamp(local[1], -cap, cap), clamp(local[2], -cap, cap)];
        c.prev[k * 3] = local[0]; c.prev[k * 3 + 1] = local[1]; c.prev[k * 3 + 2] = local[2];
        if (extraRot) {
          // Assign, never accumulate: extraRot holds THIS frame's local
          // sway delta; computeSkinMats adds it on top of the clip pose.
          extraRot[sp.bones[k]] = local.slice();
          n++;
        }
        parentE = e;
      }
    }
    api.lastRotations = n;
    return n;
  };
  api.reset = function () {
    for (var ci = 0; ci < api.chains.length; ci++) api.chains[ci].prev.fill(0);
  };
  api.setWind = function (x, y, z) { api.wind = [num(x, 0), num(y, 0), num(z, 0)]; return api.wind; };
  api.stats = function () {
    var kinds = Object.create(null);
    for (var i = 0; i < api.chains.length; i++) {
      var k = api.chains[i].spec.kind;
      kinds[k] = (kinds[k] || 0) + 1;
    }
    return { chains: api.chains.length, bones: api.chains.reduce(function (a, c) { return a + c.spec.bones.length; }, 0),
             kinds: kinds, rotations: api.lastRotations, colliders: api.colliders.length, time: api.time };
  };
  return api;
};

function autoColliders(asset, api) {
  var bones = asset.bones || [];
  function find(re) {
    for (var i = 0; i < bones.length; i++) if (re.test(String(bones[i].en || bones[i].name || ''))) return bones[i].i;
    return -1;
  }
  var head = find(/^Head$/i), pelvis = find(/^Pelvis$/i);
  var thighL = find(/^Thigh_L$/i), thighR = find(/^Thigh_R$/i);
  if (head >= 0) api.addCollider(head, 0.72 * num(asset.scale, 1) * 3, [0, 0, 0]);
  if (pelvis >= 0) api.addCollider(pelvis, 0.55, [0, -0.1, 0]);
  if (thighL >= 0) api.addCollider(thighL, 0.25, [0, -0.2, 0]);
  if (thighR >= 0) api.addCollider(thighR, 0.25, [0, -0.2, 0]);
}

if (typeof module !== 'undefined' && module.exports) module.exports = Cloth;
})(typeof globalThis !== 'undefined' ? globalThis : this);
