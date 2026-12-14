(function (global) {
'use strict';
/*
 * BloxIt first-person viewmodel (js/viewmodel.js → BF.ViewModel).
 *
 * Client-only: draws the local player's hands (and an equipped pistol)
 * directly in front of the camera. Other players never see it — their
 * skinned Mambo rigs are rendered normally by the shared renderer. No DOM
 * at load time; all transforms are pure maths so Node tests can check them.
 */
var BF = global.BF || (global.BF = {});
var VM = BF.ViewModel || (BF.ViewModel = {});
VM.VERSION = 'bloxit-viewmodel-1';

function isNum(v) { return typeof v === 'number' && isFinite(v); }
function num(v, d) { return isNum(v) ? v : d; }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function vadd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function vscale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }

/* Skin tone + pistol palette (RGB 0..1). */
VM.SKIN = [0.96, 0.80, 0.62];
VM.SLEEVE = [0.42, 0.30, 0.62];
VM.GUN = {
  body: [0.16, 0.17, 0.20], slide: [0.28, 0.29, 0.33],
  grip: [0.20, 0.14, 0.12], sight: [0.55, 0.56, 0.60],
  flash: [1.0, 0.82, 0.30]
};
/* Where the pistol sits relative to the right hand (studs, camera space). */
VM.GUN_OFFSET = { forward: 0.13, right: -0.01, up: 0.035, yaw: 0.06, pitch: 0.0, roll: -0.12 };

/* Seeded LCG (same family as js/gl.js), so flash/shake are deterministic. */
VM.createRng = function (seed) {
  var s = (Number(seed) >>> 0) || 0x9e3779b9;
  return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
};
VM.FLASH = { duration: 0.13, attack: 0.008, muzzleForward: 0.32, muzzleUp: 0.045, sparks: 9, smoke: 3 };
VM.WEAPON = { capacity: 15, magOut: 0.45, magIn: 0.55, rack: 0.35 };
/* Slide offset is MUZZLE-POSITIVE in both FP (at oz) and TP (gun local +Z
   after the hand-frame flip): rest near body center, recoil = -travel. */
VM.SLIDE = { restZ: -0.01, travel: 0.075, duration: 0.12 };
VM.ADS = { fov: 52, baseFov: 70, zoom: 0.30, sway: 0.70, shake: 0.60,
           bob: 0.80, blend: 0.12, leftX: 0.00, rightX: 0.0, handUp: -0.10,
           gunRight: -0.05, gunUp: 0.01, gunForward: 0.18, recoilScale: 0.60 };
VM.adsFov = function (a) { return VM.ADS.baseFov + (VM.ADS.fov - VM.ADS.baseFov) * clamp(num(a, 0), 0, 1); };
VM.adsDist = function (d, a) {
  var base = Math.max(2, num(d, 14));
  return Math.min(base, Math.max(2, base * (1 - VM.ADS.zoom * clamp(num(a, 0), 0, 1))));
};
VM.adsShake = function (a) { return 1 - VM.ADS.shake * clamp(num(a, 0), 0, 1); };

/* Pure flash envelope: fast attack, smooth decay, exactly 0 at duration. */
VM.flashEnvelope = function (t, duration) {
  var d = num(duration, VM.FLASH.duration);
  var u = clamp(num(t, 0) / d, 0, 1);
  var alpha = Math.min(1, num(t, 0) / VM.FLASH.attack) * Math.pow(1 - u, 1.6);
  var scale = 0.55 + 0.75 * Math.sin(Math.PI * Math.pow(u, 0.6));
  var smokeGate = u <= 0.18 ? 0 : (u >= 0.45 ? 1 - u : (u - 0.18) / 0.27);
  return { t01: u, alpha: alpha, scale: scale, smoke: clamp(smokeGate, 0, 1) };
};

/* Damped-spring camera shake. Never mutates the underlying aim state. */
VM.createShake = function (opts) {
  opts = opts || {};
  var life = Math.max(0.05, num(opts.life, 0.35));
  var intensity = clamp(num(opts.intensity, 1), 0, 2);
  var sh = {
    t: 0, life: life, intensity: intensity, seed: num(opts.seed, 12345) >>> 0,
    d: new Float32Array(6), v: new Float32Array(6)
  };
  sh.impulse = function (strength) {
    if (intensity <= 0) return false;
    var rng = VM.createRng((sh.seed = (Math.imul(sh.seed, 1664525) + 1013904223) >>> 0));
    var s = clamp(num(strength, 1), 0, 2) * intensity;
    var amp = [0.022, 0.018, 0.012, 0.014, 0.020, 0.009];
    for (var i = 0; i < 6; i++) sh.v[i] += (rng() * 2 - 1) * amp[i] * s;
    sh.v[4] += 0.03 * s; // muzzle climb
    sh.t = life;
    return true;
  };
  sh.update = function (dt) {
    dt = clamp(num(dt, 0), 0, 0.05);
    if (sh.t <= 0) { sh.d.fill(0); sh.v.fill(0); return sh; }
    var k = Math.pow(2 * Math.PI / 0.30, 2), c = 2 * 0.9 * Math.sqrt(k);
    var decay = Math.exp(-dt / 0.10);
    for (var i = 0; i < 6; i++) {
      sh.v[i] += (-k * sh.d[i] - c * sh.v[i]) * dt;
      sh.v[i] *= decay;
      sh.d[i] += sh.v[i] * dt;
      if (!isFinite(sh.d[i])) sh.d[i] = 0;
    }
    sh.t -= dt;
    if (sh.t <= 0) { sh.d.fill(0); sh.v.fill(0); }
    return sh;
  };
  sh.sample = function () {
    var fade = clamp(sh.t / life, 0, 1) * intensity;
    var out = { pos: [sh.d[0] * fade, sh.d[1] * fade, sh.d[2] * fade],
                rot: [sh.d[3] * fade, sh.d[4] * fade, sh.d[5] * fade],
                fade: fade, active: sh.t > 0 };
    return out;
  };
  sh.reset = function () { sh.t = 0; sh.d.fill(0); sh.v.fill(0); return sh; };
  sh.setIntensity = function (v) { intensity = clamp(num(v, 1), 0, 2); return intensity; };
  return sh;
};

/* 15-round magazine FSM: idle → magOut → magIn → rack → idle. */
VM.createWeapon = function (opts) {
  opts = opts || {};
  var w = { phase: 'idle', t: 0, ammo: num(opts.ammo, VM.WEAPON.capacity), autoReload: false };
  w.state = function () {
    var durations = { magOut: VM.WEAPON.magOut, magIn: VM.WEAPON.magIn, rack: VM.WEAPON.rack };
    var total = w.phase === 'idle' ? 0 : durations[w.phase] || 0;
    return { phase: w.phase, t: w.t, ammo: w.ammo, capacity: VM.WEAPON.capacity,
             progress: total > 0 ? clamp(w.t / total, 0, 1) : 0,
             reloading: w.phase !== 'idle', canFire: w.phase === 'idle' && w.ammo > 0 };
  };
  w.fire = function () {
    if (w.phase !== 'idle' || w.ammo <= 0) return null;
    w.ammo--;
    if (w.ammo === 0) w.autoReload = true;
    return { recoil: 1, strength: 1 };
  };
  w.reload = function () {
    if (w.phase !== 'idle' || w.ammo >= VM.WEAPON.capacity) return false;
    w.phase = 'magOut'; w.t = 0;
    return true;
  };
  w.update = function (dt) {
    dt = clamp(num(dt, 0), 0, 0.05);
    if (w.phase === 'idle') {
      if (w.autoReload) { w.autoReload = false; w.reload(); }
      return w;
    }
    w.t += dt;
    if (w.phase === 'magOut' && w.t >= VM.WEAPON.magOut) { w.phase = 'magIn'; w.t -= VM.WEAPON.magOut; }
    if (w.phase === 'magIn' && w.t >= VM.WEAPON.magIn) {
      w.phase = 'rack'; w.t -= VM.WEAPON.magIn; w.ammo = VM.WEAPON.capacity;
    }
    if (w.phase === 'rack' && w.t >= VM.WEAPON.rack) { w.phase = 'idle'; w.t = 0; }
    return w;
  };
  w.reset = function () { w.phase = 'idle'; w.t = 0; w.ammo = VM.WEAPON.capacity; w.autoReload = false; return w; };
  return w;
};

VM.create = function (opts) {
  opts = opts || {};
  var st = {
    time: 0, bob: 0, sway: [0, 0], recoil: 0, equipped: !!opts.equipped,
    visible: !!opts.visible, fireTimer: 0, kick: [0, 0, 0],
    reload: null, flash: { t: VM.FLASH.duration, active: false, parts: [], phase: 0 },
    aim: 0, aiming: false, slideBack: 0,
    _seed: num(opts.seed, 0x9e3779b9) >>> 0
  };
  st.update = function (dt, ctx) {
    dt = clamp(num(dt, 0), 0, 0.05);
    ctx = ctx || {};
    st.time += dt;
    var aimTarget = st.aiming ? 1 : 0;
    st.aim += (aimTarget - st.aim) * Math.min(1, dt / VM.ADS.blend);
    var speed = Math.max(0, num(ctx.speed, 0));
    var move = clamp(speed / 16, 0, 1);
    // Gentle walking bob + a small landing dip (reduced while aiming).
    var bobAmp = (0.018 * move + (ctx.jumping ? 0.012 : 0)) * (1 - VM.ADS.bob * st.aim);
    st.bob = Math.sin(st.time * 10.5) * bobAmp;
    var swayK = 1 - VM.ADS.sway * st.aim;
    var targetSway = [clamp(num(ctx.yawVel, 0) * -0.05, -0.06, 0.06) * swayK,
                      clamp(num(ctx.pitchVel, 0) * -0.04, -0.05, 0.05) * swayK];
    var smooth = Math.min(1, dt * (9 + 9 * st.aim));
    st.sway[0] += (targetSway[0] - st.sway[0]) * smooth;
    st.sway[1] += (targetSway[1] - st.sway[1]) * smooth;
    st.recoil *= Math.exp(-11 * dt);
    if (st.fireTimer > 0) st.fireTimer = Math.max(0, st.fireTimer - dt);
    if (st.flash.active) {
      st.flash.t += dt;
      if (st.flash.t >= VM.FLASH.duration) { st.flash.active = false; st.flash.parts.length = 0; }
    }
    st.reload = ctx.reload || null;
    st.slideBack = Math.max(0, st.slideBack - dt / VM.SLIDE.duration);
    if (st.reload && st.reload.phase === 'rack') st.slideBack = Math.max(st.slideBack, 1 - (st.reload.progress || 0));
    return st;
  };
  st.fire = function () {
    st.recoil = 1; st.fireTimer = 0.07; st.slideBack = 1;
    var rng = VM.createRng((st._seed = (Math.imul(st._seed, 1664525) + 1013904223) >>> 0));
    st.flash.t = 0; st.flash.active = true;
    st.flash.phase = rng() * Math.PI * 2;
    st.flash.parts.length = 0;
    for (var i = 0; i < VM.FLASH.sparks + VM.FLASH.smoke; i++) {
      st.flash.parts.push({
        a: rng() * Math.PI * 2, r: 0.6 + rng() * 0.8,
        len: 0.06 + rng() * 0.22, roll: rng() * 2 - 1,
        tint: rng(), smoke: i >= VM.FLASH.sparks
      });
    }
    return { recoil: 1, strength: 1 };
  };
  st.setEquipped = function (on) { st.equipped = !!on; return st.equipped; };
  st.setVisible = function (on) { st.visible = !!on; return st.visible; };
  st.setAiming = function (on) { st.aiming = !!on; return st.aiming; };
  st.state = function () {
    return { time: st.time, bob: st.bob, sway: st.sway.slice(), recoil: st.recoil,
             equipped: st.equipped, visible: st.visible, firing: st.fireTimer > 0,
             aiming: st.aiming, aim: st.aim, slideBack: clamp(st.slideBack, 0, 1) };
  };
  return st;
};

/* Camera basis matching render.js: yaw 0 faces -Z, pitch>0 looks up. */
VM.cameraBasis = function (yaw, pitch) {
  var y = num(yaw, 0), p = num(pitch, 0);
  var cp = Math.cos(p), sp = Math.sin(p);
  return {
    forward: [-Math.sin(y) * cp, sp, -Math.cos(y) * cp],
    right: [Math.cos(y), 0, -Math.sin(y)],
    up: [Math.sin(y) * sp, cp, Math.cos(y) * sp]
  };
};

/* Build world-space TRS specs for hands + gun, anchored to the camera. */
VM.transforms = function (st, camera, opts) {
  opts = opts || {};
  var b = VM.cameraBasis(camera.yaw, camera.pitch);
  var pos = [num(camera.x, 0), num(camera.y, 0), num(camera.z, 0)];
  var yaw = num(camera.yaw, 0), pitch = num(camera.pitch, 0);
  var aim = clamp(num(opts && opts.aim, num(st && st.aim, 0)), 0, 1);
  var recoil = num(st && st.recoil, 0) * (1 - VM.ADS.recoilScale * aim);
  var bob = num(st && st.bob, 0);
  var sway = (st && st.sway) || [0, 0];
  function place(side, dz, dx, dy) {
    // ADS centers/raises the hands and gun; recoil is reduced while aiming.
    dx += ((side < 0 ? VM.ADS.leftX : VM.ADS.rightX) - dx) * aim;
    dy += (VM.ADS.handUp - dy) * aim;
    if (side < 0) dz += (0.60 - dz) * aim; // left hand moves up to support the gun
    var p = vadd(pos, vscale(b.forward, dz - recoil * 0.06));
    p = vadd(p, vscale(b.right, dx + sway[0]));
    p = vadd(p, vscale(b.up, dy + bob + sway[1] + recoil * 0.015));
    return { position: p, yaw: yaw, pitch: pitch, roll: 0 };
  }
  var left = place(-1, 0.52, -0.23, -0.25);
  var right = place(1, 0.50, 0.23, -0.26);
  var out = { left: left, right: right, gun: null };
  if (st && st.equipped) {
    var g = Object.assign({}, VM.GUN_OFFSET);
    g.right += (VM.ADS.gunRight - g.right) * aim;
    g.up += (VM.ADS.gunUp - g.up) * aim;
    g.forward += (VM.ADS.gunForward - g.forward) * aim;
    var rel = st.reload;
    if (rel && rel.reloading) {
      var p = rel.progress || 0;
      if (rel.phase === 'magOut') { g = Object.assign({}, g); g.pitch = -0.42 * p; g.roll += 0.18 * p; }
      else if (rel.phase === 'magIn') { g = Object.assign({}, g); g.pitch = -0.42 * (1 - p); g.roll += 0.18 * (1 - p); }
      else if (rel.phase === 'rack') { g = Object.assign({}, g); g.pitch = -0.12 * (1 - p); }
    }
    var gp = vadd(right.position, vscale(b.forward, g.forward - recoil * 0.05));
    gp = vadd(gp, vscale(b.right, g.right));
    gp = vadd(gp, vscale(b.up, g.up));
    var gyaw = yaw + g.yaw * (1 - aim), gripPitch = pitch + g.pitch, gripRoll = g.roll * (1 - aim);
    out.gun = {
      position: gp, yaw: gyaw, pitch: gripPitch, roll: gripRoll
    };
    // Right hand WRAPS the grip: back toward the wrist and slightly down.
    var gripPos = vadd(gp, vscale(b.forward, -0.12));
    gripPos = vadd(gripPos, vscale(b.up, -0.04));
    out.right = {
      position: gripPos,
      yaw: gyaw, pitch: gripPitch, roll: gripRoll
    };
  }
  return out;
};

/* Optional imported 9mm model (bloxit-model-1, gitignored local asset).
   No skin arrays needed: expand pos/norm/uv/idx into a triangle soup. */
VM.useModel = function (st, asset, R) {
  if (!st || !asset || !BF.Models || !BF.Models.instantiate) return false;
  var mesh = BF.Models.instantiate(asset);
  if (!mesh || !mesh.pos || !mesh.idx) return false;
  var N = mesh.idx.length;
  var soup = { pos: new Float32Array(N * 3), norm: new Float32Array(N * 3),
               uv: new Float32Array(N * 2), count: N };
  for (var i = 0; i < N; i++) {
    var v = mesh.idx[i];
    for (var k = 0; k < 3; k++) {
      soup.pos[i * 3 + k] = mesh.pos[v * 3 + k];
      if (mesh.norm) soup.norm[i * 3 + k] = mesh.norm[v * 3 + k];
    }
    if (mesh.uv) { soup.uv[i * 2] = mesh.uv[v * 2]; soup.uv[i * 2 + 1] = mesh.uv[v * 2 + 1]; }
  }
  soup.groups = (asset.groups || []).map(function (g) {
    return { kind: g.kind, start: g.start, count: g.count };
  });
  st._gunGeo = soup;
  st._gunTex = Object.create(null);
  if (R && BF.Models.loadTextures) {
    BF.Models.loadTextures(R, asset, function (list) {
      (asset.groups || []).forEach(function (g, gi) {
        st._gunTex[g.kind] = (g.tex >= 0 && list[g.tex]) ? list[g.tex] : null;
        if (!st._gunGroups) st._gunGroups = [];
        st._gunGroups[gi] = { color: g.color || [1, 1, 1], opacity: g.opacity === undefined ? 1 : g.opacity };
      });
    });
  }
  st._gunParts = asset.parts || [];
  return true;
};

/* Draw with the existing raw WebGL1 geometry (no new shaders/textures).
   Depth test is disabled so viewmodel geometry never clips into the world. */
VM.draw = function (R, GLM, st, camera, opts) {
  if (!st || !st.visible || !R || !GLM) return 0;
  var t = VM.transforms(st, camera, { aim: (st && st.aim) || 0 });
  if (!st._m) st._m = new Float32Array(16);
  var m = st._m;
  var box = R.geoBox ? R.geoBox() : null;
  if (!box) return 0;
  var basis = VM.cameraBasis(camera.yaw, camera.pitch);
  // Viewmodel is drawn AFTER the world: clear depth so it composites in
  // front, but keep depth test ON for correct hand-vs-gun self-occlusion.
  if (R.clearDepth) R.clearDepth(); else R.setDepthTest(false);
  R.setDepthWrite(true);
  R.setBlend(false);
  var drew = 0;
  function part(spec, size, color) {
    GLM.fromTRS(m, spec.position, spec.yaw, spec.pitch, spec.roll, size);
    R.draw(box, m, { color: color, emissive: [0.03, 0.03, 0.03], opacity: 1 });
    drew++;
  }
  // Sub-part offsets are in CAMERA space (right, up, forward), so they
  // stay aligned when looking up/down.
  function at(spec, ox, oy, oz) {
    var p = vadd(spec.position, vscale(basis.right, ox));
    p = vadd(p, vscale(basis.up, oy));
    p = vadd(p, vscale(basis.forward, oz));
    return { position: p, yaw: spec.yaw, pitch: spec.pitch, roll: spec.roll };
  }
  part(t.left, [0.13, 0.15, 0.18], VM.SLEEVE);
  part(at(t.left, 0, -0.09, -0.03), [0.12, 0.14, 0.13], VM.SKIN);
  part(t.right, [0.13, 0.15, 0.18], VM.SLEEVE);
  part(at(t.right, 0, -0.04, 0), [0.12, 0.14, 0.13], VM.SKIN);
  if (t.gun) {
    var g = t.gun, c = VM.GUN;
    if (st._gunGeo) {
      // Imported 9mm GLB: baked scale/orientation, one draw per material
      // group so base-color textures and factors both work.
      var sb = clamp(num(st.slideBack, 0), 0, 1);
      var gpos = sb > 0 ? vadd(g.position, vscale(basis.forward, -VM.SLIDE.travel * sb)) : g.position;
      GLM.fromTRS(m, gpos, g.yaw, g.pitch, g.roll, [1, 1, 1]);
      var gm = st._gunGeo.groups || [];
      for (var gi = 0; gi < gm.length; gi++) {
        var gg = gm[gi], info = (st._gunGroups && st._gunGroups[gi]) || {};
        var tex = st._gunTex[gg.kind];
        var mat = tex
          ? { texByKind: st._gunTex, texMode: 1, color: info.color || [1,1,1], emissive: [0.02,0.02,0.02], opacity: 1 }
          : { texMode: 0, color: info.color || [0.20,0.21,0.24], emissive: [0.02,0.02,0.02], opacity: info.opacity === undefined ? 1 : info.opacity };
        R.draw(st._gunGeo, m, mat);
        drew++;
      }
    }
    function gunPart(ox, oy, oz, size, color) { part(at(g, ox, oy, oz), size, color); }
    if (!st._gunGeo) {
      // at() oz is MUZZLE-POSITIVE here; slide recoils toward the shooter (-travel).
      gunPart(0, 0, 0, [0.10, 0.09, 0.30], c.body);
      var sbBox = clamp(num(st.slideBack, 0), 0, 1);
      gunPart(0, 0.045, VM.SLIDE.restZ - VM.SLIDE.travel * sbBox, [0.10, 0.05, 0.26], c.slide);
      gunPart(0, -0.11, -0.10, [0.08, 0.18, 0.10], c.grip);
      gunPart(0, 0.09, 0.13, [0.035, 0.03, 0.04], c.sight);
    }
    // Magazine drops / reappears during reload.
    if (st.reload && st.reload.reloading) {
      var rp = st.reload.progress || 0;
      var drop = st.reload.phase === 'magOut' ? rp * 0.30 :
                 (st.reload.phase === 'magIn' ? (1 - rp) * 0.30 : 0);
      if (drop > 0.01) gunPart(0, -0.11 - drop, -0.10 - drop * 0.3, [0.08, 0.18, 0.10], c.grip);
    }
    // Realistic + flashy muzzle flash: core, cross spikes, sparks, smoke.
    if (st.flash && st.flash.active) {
      var env = VM.flashEnvelope(st.flash.t, VM.FLASH.duration);
      var muzzle = at(g, 0, VM.FLASH.muzzleUp, VM.FLASH.muzzleForward);
      if (R.setAdditiveBlend) R.setAdditiveBlend(true); else R.setBlend(true);
      R.setDepthWrite(false);
      function flashPart(spec, size, color, alpha) {
        GLM.fromTRS(m, spec.position, spec.yaw, spec.pitch, spec.roll, size);
        R.draw(box, m, { color: [0, 0, 0], emissive: color, opacity: alpha });
        drew++;
      }
      var sc = env.scale;
      flashPart(muzzle, [0.13 * sc, 0.13 * sc, 0.13 * sc], [1.0, 0.95, 0.72], env.alpha);
      var spin = st.flash.phase + env.t01 * 2.2;
      for (var spike = 0; spike < 3; spike++) {
        var roll = spin + spike * 1.047;
        flashPart({ position: muzzle.position, yaw: g.yaw, pitch: g.pitch, roll: roll },
          [0.025, 0.025, 0.36 * sc], [1.0, 0.70, 0.20], env.alpha * 0.9);
      }
      for (var pi = 0; pi < st.flash.parts.length; pi++) {
        var p = st.flash.parts[pi];
        if (p.smoke) continue;
        var d = 0.08 + p.r * 0.30 * env.t01;
        var off = vadd(vscale(basis.right, Math.cos(p.a) * d), vscale(basis.up, Math.sin(p.a) * d));
        flashPart({ position: vadd(muzzle.position, vscale(basis.forward, d * 0.4)),
                    yaw: g.yaw, pitch: g.pitch, roll: p.roll * 3 },
          [0.025 * (1 - env.t01), 0.025 * (1 - env.t01), p.len * sc],
          [1.0, 0.55 + p.tint * 0.35, 0.15 + p.tint * 0.4], env.alpha * (1 - env.t01 * 0.5));
      }
      R.setBlend(true); // smoke: normal alpha blend, darkens rather than glows
      for (var si = 0; si < st.flash.parts.length; si++) {
        var sp = st.flash.parts[si];
        if (!sp.smoke || env.smoke <= 0) continue;
        var sd = 0.10 + sp.r * 0.16 * env.t01;
        var soff = vadd(vscale(basis.right, Math.cos(sp.a) * sd), vscale(basis.up, Math.sin(sp.a) * sd + env.t01 * 0.08));
        GLM.fromTRS(m, vadd(muzzle.position, soff), g.yaw, g.pitch, sp.roll * 2,
          [0.06 + env.t01 * 0.12, 0.06 + env.t01 * 0.12, 0.06 + env.t01 * 0.12]);
        R.draw(box, m, { color: [0.35, 0.35, 0.38], emissive: [0.03, 0.03, 0.03], opacity: 0.2 * env.smoke });
        drew++;
      }
      if (R.setAdditiveBlend) R.setAdditiveBlend(false);
      R.setDepthWrite(true);
    }
  }
  R.setDepthTest(true);
  R.setDepthWrite(true);
  R.setBlend(false);
  return drew;
};

if (typeof module !== 'undefined' && module.exports) module.exports = VM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
