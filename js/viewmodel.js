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
VM.GUN_OFFSET = { forward: 0.13, right: -0.01, up: 0.035, yaw: -0.06, pitch: 0.0, roll: -0.12 };

VM.create = function (opts) {
  opts = opts || {};
  var st = {
    time: 0, bob: 0, sway: [0, 0], recoil: 0, equipped: !!opts.equipped,
    visible: !!opts.visible, fireTimer: 0, kick: [0, 0, 0]
  };
  st.update = function (dt, ctx) {
    dt = clamp(num(dt, 0), 0, 0.05);
    ctx = ctx || {};
    st.time += dt;
    var speed = Math.max(0, num(ctx.speed, 0));
    var move = clamp(speed / 16, 0, 1);
    // Gentle walking bob + a small landing dip.
    var bobAmp = 0.018 * move + (ctx.jumping ? 0.012 : 0);
    st.bob = Math.sin(st.time * 10.5) * bobAmp;
    var targetSway = [clamp(num(ctx.yawVel, 0) * -0.05, -0.06, 0.06),
                      clamp(num(ctx.pitchVel, 0) * -0.04, -0.05, 0.05)];
    st.sway[0] += (targetSway[0] - st.sway[0]) * Math.min(1, dt * 9);
    st.sway[1] += (targetSway[1] - st.sway[1]) * Math.min(1, dt * 9);
    st.recoil *= Math.exp(-11 * dt);
    if (st.fireTimer > 0) st.fireTimer = Math.max(0, st.fireTimer - dt);
    return st;
  };
  st.fire = function () { st.recoil = 1; st.fireTimer = 0.07; return true; };
  st.setEquipped = function (on) { st.equipped = !!on; return st.equipped; };
  st.setVisible = function (on) { st.visible = !!on; return st.visible; };
  st.state = function () {
    return { time: st.time, bob: st.bob, sway: st.sway.slice(), recoil: st.recoil,
             equipped: st.equipped, visible: st.visible, firing: st.fireTimer > 0 };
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
  var recoil = num(st && st.recoil, 0);
  var bob = num(st && st.bob, 0);
  var sway = (st && st.sway) || [0, 0];
  function place(side, dz, dx, dy) {
    // Recoil kicks the viewmodel TOWARD the camera and slightly up.
    var p = vadd(pos, vscale(b.forward, dz - recoil * 0.06));
    p = vadd(p, vscale(b.right, dx + sway[0]));
    p = vadd(p, vscale(b.up, dy + bob + sway[1] + recoil * 0.015));
    return { position: p, yaw: yaw, pitch: pitch, roll: 0 };
  }
  var left = place(-1, 0.52, -0.23, -0.25);
  var right = place(1, 0.50, 0.23, -0.26);
  var out = { left: left, right: right, gun: null };
  if (st && st.equipped) {
    var g = VM.GUN_OFFSET;
    var gp = vadd(right.position, vscale(b.forward, g.forward - recoil * 0.05));
    gp = vadd(gp, vscale(b.right, g.right));
    gp = vadd(gp, vscale(b.up, g.up));
    out.gun = {
      position: gp, yaw: yaw + g.yaw, pitch: pitch + g.pitch, roll: g.roll
    };
    // Right hand grips the pistol: slightly forward and lower.
    out.right = {
      position: vadd(gp, vscale(b.up, -0.045)),
      yaw: yaw + g.yaw, pitch: pitch + g.pitch, roll: g.roll
    };
  }
  return out;
};

/* Draw with the existing raw WebGL1 geometry (no new shaders/textures).
   Depth test is disabled so viewmodel geometry never clips into the world. */
VM.draw = function (R, GLM, st, camera, opts) {
  if (!st || !st.visible || !R || !GLM) return 0;
  var t = VM.transforms(st, camera, opts);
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
  part(at(t.right, 0, -0.08, -0.02), [0.12, 0.14, 0.13], VM.SKIN);
  if (t.gun) {
    var g = t.gun, c = VM.GUN;
    function gunPart(ox, oy, oz, size, color) { part(at(g, ox, oy, oz), size, color); }
    gunPart(0, 0, 0, [0.10, 0.09, 0.30], c.body);
    gunPart(0, 0.045, -0.16, [0.10, 0.05, 0.26], c.slide);
    gunPart(0, -0.11, 0.07, [0.08, 0.18, 0.10], c.grip);
    gunPart(0, 0.09, -0.26, [0.035, 0.03, 0.04], c.sight);
    if (st.fireTimer > 0) gunPart(0, 0.045, -0.32, [0.13, 0.13, 0.13], c.flash);
  }
  R.setDepthTest(true);
  R.setDepthWrite(true);
  return drew;
};

if (typeof module !== 'undefined' && module.exports) module.exports = VM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
