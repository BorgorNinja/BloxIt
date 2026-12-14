(function (global) {
'use strict';
/*
 * BloxIt ejected brass + lingering smoke (js/ejecta.js → BF.Ejecta).
 * World-space particles spawned on each successful shot: shell casings
 * with gravity, spin and ground bounce, plus drifting smoke puffs.
 * Deterministic (seeded LCG), pooled (ring overwrite), DOM-free.
 */
var BF = global.BF || (global.BF = {});
var E = BF.Ejecta || (BF.Ejecta = {});
E.VERSION = 'bloxit-ejecta-1';

function isNum(v) { return typeof v === 'number' && isFinite(v); }
function num(v, d) { return isNum(v) ? v : d; }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

E.create = function (opts) {
  opts = opts || {};
  var seed = (num(opts.seed, 0x9e3779b9) >>> 0) || 1;
  function rng() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
  var maxBrass = Math.max(8, (opts.maxBrass || 48) | 0);
  var maxSmoke = Math.max(8, (opts.maxSmoke || 72) | 0);
  function brass() {
    return { pos: [0, 0, 0], vel: [0, 0, 0], rot: [0, 0, 0], ang: [0, 0, 0],
             life: 0, maxLife: 2.2, bounces: 0, resting: false, groundY: 0 };
  }
  function smoke() {
    return { pos: [0, 0, 0], vel: [0, 0, 0], rot: [0, 0, 0], life: 0, maxLife: 1.5, size0: 0.1, seed: 0 };
  }
  var sys = {
    time: 0, brass: [], smoke: [], wind: [0, 0, 0], spawned: 0,
    _cursor: 0, _box: null
  };
  for (var i = 0; i < maxBrass; i++) sys.brass.push(brass());
  for (i = 0; i < maxSmoke; i++) sys.smoke.push(smoke());
  sys.maxBrass = maxBrass; sys.maxSmoke = maxSmoke;

  function comb(frame, ox, oy, oz) {
    var o = frame.origin, r = frame.right, u = frame.up, f = frame.forward;
    return [o[0] + r[0]*ox + u[0]*oy + f[0]*oz,
            o[1] + r[1]*ox + u[1]*oy + f[1]*oz,
            o[2] + r[2]*ox + u[2]*oy + f[2]*oz];
  }
  sys.spawnShot = function (frame, ownerVel) {
    frame = frame || { origin: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1] };
    var ov = ownerVel || [0, 0, 0];
    var b = null;
    for (var n = 0; n < maxBrass; n++) {
      var cand = sys.brass[(sys._cursor + n) % maxBrass];
      if (cand.life <= 0) { b = cand; sys._cursor = (sys._cursor + n + 1) % maxBrass; break; }
    }
    if (!b) { b = sys.brass[sys._cursor]; sys._cursor = (sys._cursor + 1) % maxBrass; }
    b.pos = comb(frame, 0.055, 0.055, 0.02);
    var vr = 2.6 + 1.4 * rng(), vu = 2.2 + 1.6 * rng(), vf = -0.9 + 0.8 * rng();
    b.vel = [
      frame.right[0]*vr + frame.up[0]*vu + frame.forward[0]*vf + num(ov[0], 0),
      frame.right[1]*vr + frame.up[1]*vu + frame.forward[1]*vf + num(ov[1], 0),
      frame.right[2]*vr + frame.up[2]*vu + frame.forward[2]*vf + num(ov[2], 0)
    ];
    b.ang = [(rng()*2-1)*16, (rng()*2-1)*10 + 4, (rng()*2-1)*16];
    b.rot = [rng() * 6.28, rng() * 6.28, rng() * 6.28];
    b.life = b.maxLife = 2.2; b.bounces = 0; b.resting = false;
    sys.spawned++;
    for (var s = 0; s < 2; s++) {
      var sm = null;
      for (var m = 0; m < maxSmoke; m++) {
        var c2 = sys.smoke[(sys._cursor + m) % maxSmoke];
        if (c2.life <= 0) { sm = c2; break; }
      }
      if (!sm) sm = sys.smoke[sys._cursor % maxSmoke];
      if (s === 0) {
        sm.pos = comb(frame, 0, 0.045, 0.22);
        sm.vel = [
          frame.forward[0]*(1.0+0.8*rng()) + frame.up[0]*0.35 + frame.right[0]*((rng()-0.5)*0.6),
          frame.forward[1]*(1.0+0.8*rng()) + frame.up[1]*0.35 + frame.right[1]*((rng()-0.5)*0.6),
          frame.forward[2]*(1.0+0.8*rng()) + frame.up[2]*0.35 + frame.right[2]*((rng()-0.5)*0.6)
        ];
        sm.life = sm.maxLife = 1.5; sm.size0 = 0.09 + rng() * 0.05;
      } else {
        sm.pos = comb(frame, 0.055, 0.055, 0.02);
        sm.vel = [
          frame.right[0]*0.7 + frame.up[0]*0.5 + frame.forward[0]*0.2,
          frame.right[1]*0.7 + frame.up[1]*0.5 + frame.forward[1]*0.2,
          frame.right[2]*0.7 + frame.up[2]*0.5 + frame.forward[2]*0.2
        ];
        sm.life = sm.maxLife = 0.9; sm.size0 = 0.06 + rng() * 0.04;
      }
      sm.seed = rng();
    }
    return b;
  };

  sys.step = function (dt, env) {
    env = env || {};
    dt = clamp(num(dt, 0), 0, 0.05);
    var g = num(env.gravity, 60);
    var n = Math.max(1, Math.ceil(dt / (1 / 120)));
    var h = dt / n, s, i, b;
    for (s = 0; s < n; s++) {
      for (i = 0; i < sys.brass.length; i++) {
        b = sys.brass[i];
        if (b.life <= 0) continue;
        if (!b.resting) {
          var prevY = b.pos[1];
          b.vel[1] -= g * h;
          b.pos[0] += b.vel[0] * h; b.pos[1] += b.vel[1] * h; b.pos[2] += b.vel[2] * h;
          b.rot[0] += b.ang[0] * h; b.rot[1] += b.ang[1] * h; b.rot[2] += b.ang[2] * h;
          if (b.vel[1] < 0 && env.groundAt) {
            var gy = env.groundAt(b.pos[0], b.pos[2], prevY, (prevY - b.pos[1]) + 0.12);
            if (gy !== null && gy !== undefined && b.pos[1] - 0.035 < gy && gy <= prevY - 0.035 + 1e-6) {
              b.pos[1] = gy + 0.035;
              if (-b.vel[1] > 2 && b.bounces < 4) {
                b.vel[1] *= -0.35; b.vel[0] *= 0.55; b.vel[2] *= 0.55;
                b.ang = [b.ang[0]*0.55, b.ang[1]*0.55, b.ang[2]*0.55]; b.bounces++;
              } else { b.vel[1] = 0; b.resting = true; b.groundY = gy; }
            }
          }
        } else {
          var fk = Math.exp(-10 * h), fa = Math.exp(-8 * h);
          b.vel[0] *= fk; b.vel[2] *= fk;
          b.ang[0] *= fa; b.ang[1] *= fa; b.ang[2] *= fa;
          b.pos[0] += b.vel[0] * h; b.pos[2] += b.vel[2] * h;
          b.pos[1] = b.groundY + 0.035;
          if (Math.abs(b.vel[0]) < 0.01 && Math.abs(b.vel[2]) < 0.01) { b.vel[0] = b.vel[2] = 0; b.ang = [0,0,0]; }
        }
      }
    }
    sys.time += dt;
    for (i = 0; i < sys.brass.length; i++) if (sys.brass[i].life > 0) sys.brass[i].life -= dt;
    for (i = 0; i < sys.smoke.length; i++) {
      var sm = sys.smoke[i];
      if (sm.life <= 0) continue;
      var dk = Math.exp(-1.8 * dt);
      sm.vel[0] = sm.vel[0] * dk + (sys.wind[0] || 0) * dt;
      sm.vel[1] = Math.min(0.8, sm.vel[1] * dk + 2.0 * dt);
      sm.vel[2] = sm.vel[2] * dk + (sys.wind[2] || 0) * dt;
      sm.pos[0] += sm.vel[0] * dt; sm.pos[1] += sm.vel[1] * dt; sm.pos[2] += sm.vel[2] * dt;
      sm.life -= dt;
    }
    return sys;
  };
  sys.clear = function () {
    sys.brass.forEach(function (b) { b.life = 0; });
    sys.smoke.forEach(function (s2) { s2.life = 0; });
    sys.spawned = 0; sys.time = 0;
  };
  sys.liveBrass = function () { return sys.brass.filter(function (b) { return b.life > 0; }).length; };
  sys.liveSmoke = function () { return sys.smoke.filter(function (s2) { return s2.life > 0; }).length; };
  sys.draw = function (R, GLM) {
    if (!R || !GLM) return 0;
    var box = sys._box || (sys._box = R.geoBox());
    if (!box) return 0;
    var m = sys._m || (sys._m = new Float32Array(16));
    var drew = 0, i, b, s;
    R.setBlend(false); R.setDepthWrite(true);
    for (i = 0; i < sys.brass.length; i++) {
      b = sys.brass[i];
      if (b.life <= 0) continue;
      GLM.fromTRS(m, b.pos, b.rot[1], b.rot[0], b.rot[2], [0.035, 0.035, 0.105]);
      R.draw(box, m, { color: [0.85, 0.62, 0.22], emissive: [0.08, 0.05, 0.01], opacity: 1 });
      drew++;
    }
    R.setBlend(true); R.setDepthWrite(false);
    for (i = 0; i < sys.smoke.length; i++) {
      s = sys.smoke[i];
      if (s.life <= 0) continue;
      var age = s.maxLife - s.life;
      var aIn = age < 0.08 ? age / 0.08 : 1;
      var alpha = 0.28 * aIn * Math.pow(Math.max(0, s.life / s.maxLife), 1.3);
      var size = s.size0 + age * 0.22;
      GLM.fromTRS(m, s.pos, s.seed * 6, 0, s.seed * 3, [size, size, size]);
      R.draw(box, m, { color: [0.42, 0.42, 0.45], emissive: [0.02, 0.02, 0.02], opacity: alpha });
      drew++;
    }
    R.setBlend(false); R.setDepthWrite(true);
    return drew;
  };
  return sys;
};

E.drawMesh = function (R, GLM, sys) { return sys && sys.draw ? sys.draw(R, GLM) : 0; };

if (typeof module !== 'undefined' && module.exports) module.exports = E;
})(typeof globalThis !== 'undefined' ? globalThis : this);
