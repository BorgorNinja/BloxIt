/*
 * BloxIt BF.GLMath + BF.GL — from-scratch raw WebGL1 core (NO Three.js, no libs).
 * Loads in Node without document/WebGL: math is pure; context creation is
 * guarded (typeof document) and only happens inside BF.GL.create(canvas).
 *
 * Conventions (column-major, like WebGL / three.js matrix storage):
 * - Matrices are Float32Array(16) (plain length-16 arrays also accepted).
 * - multiply(out,a,b): out = a*b, i.e. b is applied first, then a.
 * - fromTRS = T(pos) * Ry(yaw) * Rx(pitch) * Rz(roll) * S(scale), matching
 *   core.js CFrame: Ry: x'=cos*x+sin*z, z'=-sin*x+cos*z (so +Z->(sin,0,cos)).
 * - Canvas textures use UNPACK_FLIP_Y_WEBGL=true (three.js CanvasTexture
 *   flipY=true semantics): quad uv v=0 at bottom samples the canvas bottom,
 *   so sprite/face text drawn normally on canvas reads correctly.
 * - R.draw computes uNormalMat = inverse-transpose(model) internally; the
 *   MAIN vertex shader applies mat3(uNormalMat)*aNorm ONLY (no extra model
 *   multiply), which is the correct normal transform for rotated+scaled parts.
 * - texMode 2 ("replace") is unlit; its alpha is uOpacity*texel.a (sprites need
 *   transparent canvas backgrounds to actually be transparent).
 * - Shadows need WEBGL_depth_texture (depth sampled via .r, 3x3 PCF). Without
 *   the extension shadowAvailable=false and beginShadow() returns false.
 */
(function (global) {
'use strict';
var BF = global.BF || (global.BF = {});

function isFin(v) { return typeof v === 'number' && isFinite(v); }
function num(v, d) { return isFin(v) ? v : (d === undefined ? 0 : d); }
function out16(out) { return (out && typeof out.length === 'number' && out.length >= 16) ? out : new Float32Array(16); }
function comp3(v, i, lo, hi, def) {
  if (v === null || v === undefined) return def;
  if (typeof v === 'number') return i === 0 ? v : def;
  if (typeof v.length === 'number') return num(v[i], def);
  if (isFin(v[lo])) return v[lo];
  if (isFin(v[hi])) return v[hi];
  return def;
}
function colorVal(v, def, target) {
  if (!v) { target[0] = def[0]; target[1] = def[1]; target[2] = def[2]; return target; }
  if (typeof v.length === 'number') {
    target[0] = num(v[0], def[0]); target[1] = num(v[1], def[1]); target[2] = num(v[2], def[2]);
  } else {
    target[0] = num(v.r !== undefined ? v.r : v.R, def[0]);
    target[1] = num(v.g !== undefined ? v.g : v.G, def[1]);
    target[2] = num(v.b !== undefined ? v.b : v.B, def[2]);
  }
  return target;
}
function isPOT(v) { return v > 0 && (v & (v - 1)) === 0; }
function warn() {
  try { if (typeof console !== 'undefined' && console.warn) console.warn.apply(console, arguments); } catch (e) {}
}

/* ================= BF.GLMath (pure) ================= */
var GLMath = BF.GLMath = {
  identity: function (m) {
    var out = out16(m);
    out[0] = 1; out[1] = 0; out[2] = 0; out[3] = 0;
    out[4] = 0; out[5] = 1; out[6] = 0; out[7] = 0;
    out[8] = 0; out[9] = 0; out[10] = 1; out[11] = 0;
    out[12] = 0; out[13] = 0; out[14] = 0; out[15] = 1;
    return out;
  },
  multiply: function (out, a, b) {
    out = out16(out);
    if (!a || !b) return GLMath.identity(out);
    var a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    var a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    var b00 = b[0], b01 = b[1], b02 = b[2], b03 = b[3], b10 = b[4], b11 = b[5], b12 = b[6], b13 = b[7];
    var b20 = b[8], b21 = b[9], b22 = b[10], b23 = b[11], b30 = b[12], b31 = b[13], b32 = b[14], b33 = b[15];
    out[0] = a00 * b00 + a10 * b01 + a20 * b02 + a30 * b03;
    out[1] = a01 * b00 + a11 * b01 + a21 * b02 + a31 * b03;
    out[2] = a02 * b00 + a12 * b01 + a22 * b02 + a32 * b03;
    out[3] = a03 * b00 + a13 * b01 + a23 * b02 + a33 * b03;
    out[4] = a00 * b10 + a10 * b11 + a20 * b12 + a30 * b13;
    out[5] = a01 * b10 + a11 * b11 + a21 * b12 + a31 * b13;
    out[6] = a02 * b10 + a12 * b11 + a22 * b12 + a32 * b13;
    out[7] = a03 * b10 + a13 * b11 + a23 * b12 + a33 * b13;
    out[8] = a00 * b20 + a10 * b21 + a20 * b22 + a30 * b23;
    out[9] = a01 * b20 + a11 * b21 + a21 * b22 + a31 * b23;
    out[10] = a02 * b20 + a12 * b21 + a22 * b22 + a32 * b23;
    out[11] = a03 * b20 + a13 * b21 + a23 * b22 + a33 * b23;
    out[12] = a00 * b30 + a10 * b31 + a20 * b32 + a30 * b33;
    out[13] = a01 * b30 + a11 * b31 + a21 * b32 + a31 * b33;
    out[14] = a02 * b30 + a12 * b31 + a22 * b32 + a32 * b33;
    out[15] = a03 * b30 + a13 * b31 + a23 * b32 + a33 * b33;
    return out;
  },
  perspective: function (out, fovyRad, aspect, near, far) {
    out = out16(out); var i;
    for (i = 0; i < 16; i++) out[i] = 0;
    var asp = num(aspect, 1) || 1, n = num(near, 0.1), f = num(far, 1000);
    var t = 1 / Math.tan(num(fovyRad, 1) * 0.5);
    out[0] = t / asp; out[5] = t; out[11] = -1;
    if (isFinite(far) && f !== n) { out[10] = (f + n) / (n - f); out[14] = (2 * f * n) / (n - f); }
    else { out[10] = -1; out[14] = -2 * n; }
    return out;
  },
  ortho: function (out, l, r, b, t, n, f) {
    out = out16(out); var i;
    for (i = 0; i < 16; i++) out[i] = 0;
    out[0] = (r !== l) ? 2 / (r - l) : 0;
    out[5] = (t !== b) ? 2 / (t - b) : 0;
    out[10] = (f !== n) ? -2 / (f - n) : 0;
    out[12] = (r !== l) ? -(r + l) / (r - l) : 0;
    out[13] = (t !== b) ? -(t + b) / (t - b) : 0;
    out[14] = (f !== n) ? -(f + n) / (f - n) : 0;
    out[15] = 1;
    return out;
  },
  lookAt: function (out, eye, center, up) {
    out = out16(out);
    var ex = comp3(eye, 0, 'x', 'X', 0), ey = comp3(eye, 1, 'y', 'Y', 0), ez = comp3(eye, 2, 'z', 'Z', 0);
    var zx = ex - comp3(center, 0, 'x', 'X', ex), zy = ey - comp3(center, 1, 'y', 'Y', ey), zz = ez - comp3(center, 2, 'z', 'Z', ez);
    var ux = comp3(up, 0, 'x', 'X', 0), uy = comp3(up, 1, 'y', 'Y', 1), uz = comp3(up, 2, 'z', 'Z', 0);
    var zl = Math.sqrt(zx * zx + zy * zy + zz * zz);
    if (zl < 1e-12) { zx = 0; zy = 0; zz = 1; } else { zx /= zl; zy /= zl; zz /= zl; }
    var xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
    var xl = Math.sqrt(xx * xx + xy * xy + xz * xz);
    if (xl < 1e-12) { // up parallel to view dir: pick any non-parallel up
      var ax = Math.abs(zy) < 0.9 ? 0 : 1, ay = Math.abs(zy) < 0.9 ? 1 : 0;
      xx = ay * zz - 0 * zy; xy = 0 * zx - ax * zz; xz = ax * zy - ay * zx;
      xl = Math.sqrt(xx * xx + xy * xy + xz * xz) || 1;
    }
    xx /= xl; xy /= xl; xz /= xl;
    var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * ex + xy * ey + xz * ez);
    out[13] = -(yx * ex + yy * ey + yz * ez);
    out[14] = -(zx * ex + zy * ey + zz * ez);
    out[15] = 1;
    return out;
  },
  fromTRS: function (out, pos, yaw, pitch, roll, scale) {
    out = out16(out);
    var px = comp3(pos, 0, 'x', 'X', 0), py = comp3(pos, 1, 'y', 'Y', 0), pz = comp3(pos, 2, 'z', 'Z', 0);
    var sx = 1, sy = 1, sz = 1;
    if (typeof scale === 'number') { sx = sy = sz = scale; }
    else if (scale) { sx = comp3(scale, 0, 'x', 'X', 1); sy = comp3(scale, 1, 'y', 'Y', 1); sz = comp3(scale, 2, 'z', 'Z', 1); }
    var cy = Math.cos(num(yaw, 0)), syaw = Math.sin(num(yaw, 0));
    var cp = Math.cos(num(pitch, 0)), sp = Math.sin(num(pitch, 0));
    var cr = Math.cos(num(roll, 0)), sr = Math.sin(num(roll, 0));
    // R = Ry*Rx*Rz, row-major entries (matches core.js rotY/rotX/rotZ)
    var r00 = cy * cr + syaw * sp * sr, r01 = -cy * sr + syaw * sp * cr, r02 = syaw * cp;
    var r10 = cp * sr, r11 = cp * cr, r12 = -sp;
    var r20 = -syaw * cr + cy * sp * sr, r21 = syaw * sr + cy * sp * cr, r22 = cy * cp;
    out[0] = r00 * sx; out[1] = r10 * sx; out[2] = r20 * sx; out[3] = 0;
    out[4] = r01 * sy; out[5] = r11 * sy; out[6] = r21 * sy; out[7] = 0;
    out[8] = r02 * sz; out[9] = r12 * sz; out[10] = r22 * sz; out[11] = 0;
    out[12] = px; out[13] = py; out[14] = pz; out[15] = 1;
    return out;
  },
  normalMatrix: function (out, m) {
    out = out16(out);
    if (!m) return GLMath.identity(out);
    var r00 = num(m[0], 0), r01 = num(m[4], 0), r02 = num(m[8], 0);
    var r10 = num(m[1], 0), r11 = num(m[5], 0), r12 = num(m[9], 0);
    var r20 = num(m[2], 0), r21 = num(m[6], 0), r22 = num(m[10], 0);
    // inverse-transpose == cofactor matrix / det
    var c00 = r11 * r22 - r12 * r21, c01 = -(r10 * r22 - r12 * r20), c02 = r10 * r21 - r11 * r20;
    var c10 = -(r01 * r22 - r02 * r21), c11 = r00 * r22 - r02 * r20, c12 = -(r00 * r21 - r01 * r20);
    var c20 = r01 * r12 - r02 * r11, c21 = -(r00 * r12 - r02 * r10), c22 = r00 * r11 - r01 * r10;
    var det = r00 * c00 + r01 * c01 + r02 * c02;
    if (!isFin(det) || Math.abs(det) < 1e-20) return GLMath.identity(out);
    var s = 1 / det;
    out[0] = c00 * s; out[1] = c10 * s; out[2] = c20 * s; out[3] = 0;
    out[4] = c01 * s; out[5] = c11 * s; out[6] = c21 * s; out[7] = 0;
    out[8] = c02 * s; out[9] = c12 * s; out[10] = c22 * s; out[11] = 0;
    out[12] = 0; out[13] = 0; out[14] = 0; out[15] = 1;
    return out;
  },
  transformPoint: function (m, p) {
    var out = null;
    if (arguments.length >= 3) { out = arguments[0]; m = arguments[1]; p = arguments[2]; } // tolerance: (out,m,p)
    var x = comp3(p, 0, 'x', 'X', 0), y = comp3(p, 1, 'y', 'Y', 0), z = comp3(p, 2, 'z', 'Z', 0);
    if (!m) { if (out) { out[0] = x; out[1] = y; out[2] = z; return out; } return [x, y, z]; }
    var w = m[3] * x + m[7] * y + m[11] * z + m[15];
    var rx = m[0] * x + m[4] * y + m[8] * z + m[12];
    var ry = m[1] * x + m[5] * y + m[9] * z + m[13];
    var rz = m[2] * x + m[6] * y + m[10] * z + m[14];
    if (w !== 0 && w !== 1) { rx /= w; ry /= w; rz /= w; }
    if (out) { out[0] = rx; out[1] = ry; out[2] = rz; return out; }
    return [rx, ry, rz];
  },
  invert: function (out, m) {
    out = out16(out);
    if (!m) return false;
    var a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    var a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
    var b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    var b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    var b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    var b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    var det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!isFin(det) || det === 0) return false;
    det = 1 / det;
    out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return true;
  }
};
var IDENTITY16 = GLMath.identity(new Float32Array(16));

/* ================= geometry builders (pure data) ================= */
function newBuilder() { return { pos: [], norm: [], uv: [] }; }
function pushVert(b, v, n, u) { b.pos.push(v[0], v[1], v[2]); b.norm.push(n[0], n[1], n[2]); b.uv.push(u[0], u[1]); }
function pushTri(b, v0, v1, v2, n0, n1, n2, u0, u1, u2) {
  pushVert(b, v0, n0, u0); pushVert(b, v1, n1, u1); pushVert(b, v2, n2, u2);
}
function pushQuad(b, v0, v1, v2, v3, n, uvs) {
  pushTri(b, v0, v1, v2, n, n, n, uvs[0], uvs[1], uvs[2]);
  pushTri(b, v0, v2, v3, n, n, n, uvs[0], uvs[2], uvs[3]);
}
function pushTriFlat(b, v0, v1, v2, n, uvs) { pushTri(b, v0, v1, v2, n, n, n, uvs[0], uvs[1], uvs[2]); }
function finishGeo(b, groups) {
  return { pos: new Float32Array(b.pos), norm: new Float32Array(b.norm), uv: new Float32Array(b.uv),
    count: b.pos.length / 3, groups: groups, _b: null };
}
function normSegs(segs, def) {
  var n = Math.round(num(segs, def));
  if (!(n >= 3)) n = def;
  return Math.min(128, n);
}
var FACE_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
function buildBoxGeo() {
  var b = newBuilder(), groups = [];
  var faces = [
    ['px', [[0.5,-0.5,0.5],[0.5,-0.5,-0.5],[0.5,0.5,-0.5],[0.5,0.5,0.5]], [1,0,0]],
    ['nx', [[-0.5,-0.5,-0.5],[-0.5,-0.5,0.5],[-0.5,0.5,0.5],[-0.5,0.5,-0.5]], [-1,0,0]],
    ['py', [[-0.5,0.5,0.5],[0.5,0.5,0.5],[0.5,0.5,-0.5],[-0.5,0.5,-0.5]], [0,1,0]],
    ['ny', [[-0.5,-0.5,-0.5],[0.5,-0.5,-0.5],[0.5,-0.5,0.5],[-0.5,-0.5,0.5]], [0,-1,0]],
    ['pz', [[-0.5,-0.5,0.5],[0.5,-0.5,0.5],[0.5,0.5,0.5],[-0.5,0.5,0.5]], [0,0,1]],
    ['nz', [[0.5,-0.5,-0.5],[-0.5,-0.5,-0.5],[-0.5,0.5,-0.5],[0.5,0.5,-0.5]], [0,0,-1]]
  ];
  for (var i = 0; i < faces.length; i++) {
    var start = b.pos.length / 3, f = faces[i];
    pushQuad(b, f[1][0], f[1][1], f[1][2], f[1][3], f[2], FACE_UV);
    groups.push({ kind: f[0], start: start, count: 6 });
  }
  return finishGeo(b, groups);
}
function buildSphereGeo(segs) {
  segs = normSegs(segs, 16);
  var rings = Math.max(4, Math.round(segs * 0.66)), b = newBuilder();
  function sv(iy, ix) {
    var phi = iy / rings * Math.PI, th = ix / segs * Math.PI * 2, sp = Math.sin(phi);
    var x = 0.5 * sp * Math.cos(th), y = 0.5 * Math.cos(phi), z = 0.5 * sp * Math.sin(th);
    return { p: [x, y, z], n: [x * 2, y * 2, z * 2], uv: [ix / segs, 1 - iy / rings] };
  }
  var iy, ix;
  for (iy = 0; iy < rings; iy++) for (ix = 0; ix < segs; ix++) {
    var a = sv(iy, ix), c1 = sv(iy, ix + 1), c2 = sv(iy + 1, ix + 1), d = sv(iy + 1, ix);
    pushTri(b, a.p, c1.p, c2.p, a.n, c1.n, c2.n, a.uv, c1.uv, c2.uv);
    pushTri(b, a.p, c2.p, d.p, a.n, c2.n, d.n, a.uv, c2.uv, d.uv);
  }
  return finishGeo(b, [{ kind: 'all', start: 0, count: b.pos.length / 3 }]);
}
function buildCylinderGeo(segs) {
  segs = normSegs(segs, 16);
  var b = newBuilder(), ix, i;
  function cv(x, k) {
    var a = k / segs * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    return { p: [x, 0.5 * ca, 0.5 * sa], n: [0, ca, sa], uv: [k / segs, x + 0.5] };
  }
  for (ix = 0; ix < segs; ix++) {
    var a1 = cv(-0.5, ix), b1 = cv(-0.5, ix + 1), c1 = cv(0.5, ix + 1), d1 = cv(0.5, ix);
    pushTri(b, a1.p, b1.p, c1.p, a1.n, b1.n, c1.n, a1.uv, b1.uv, c1.uv);
    pushTri(b, a1.p, c1.p, d1.p, a1.n, c1.n, d1.n, a1.uv, c1.uv, d1.uv);
  }
  function cap(x, sign) {
    var n = [sign, 0, 0], cen = [x, 0, 0], cu = [0.5, 0.5];
    for (var k = 0; k < segs; k++) {
      var aA = k / segs * Math.PI * 2, aB = (k + 1) / segs * Math.PI * 2;
      var pA = [x, 0.5 * Math.cos(aA), 0.5 * Math.sin(aA)], uA = [0.5 + 0.5 * Math.cos(aA), 0.5 + 0.5 * Math.sin(aA)];
      var pB = [x, 0.5 * Math.cos(aB), 0.5 * Math.sin(aB)], uB = [0.5 + 0.5 * Math.cos(aB), 0.5 + 0.5 * Math.sin(aB)];
      if (sign > 0) pushTriFlat(b, cen, pA, pB, n, [cu, uA, uB]);
      else pushTriFlat(b, cen, pB, pA, n, [cu, uB, uA]);
    }
  }
  cap(0.5, 1); cap(-0.5, -1);
  return finishGeo(b, [{ kind: 'all', start: 0, count: b.pos.length / 3 }]);
}
function buildWedgeGeo() {
  var b = newBuilder();
  var A = [-0.5,-0.5,0.5], B = [0.5,-0.5,0.5], C = [0.5,-0.5,-0.5], D = [-0.5,-0.5,-0.5];
  var E = [-0.5,0.5,-0.5], F = [0.5,0.5,-0.5];
  var s = 0.7071067811865476;
  pushQuad(b, B, A, D, C, [0,-1,0], FACE_UV);                       // bottom
  pushQuad(b, C, D, E, F, [0,0,-1], FACE_UV);                       // back z=-0.5
  pushQuad(b, A, B, F, E, [0,s,s], FACE_UV);                        // slope
  pushTriFlat(b, A, E, D, [-1,0,0], [[0,0],[1,1],[1,0]]);           // left tri
  pushTriFlat(b, B, C, F, [1,0,0], [[0,0],[1,0],[1,1]]);            // right tri
  return finishGeo(b, [{ kind: 'all', start: 0, count: b.pos.length / 3 }]);
}
function buildDiscGeo(segs) {
  segs = normSegs(segs, 32);
  var b = newBuilder(), cen = [0, 0, 0], n = [0, 1, 0], i;
  function dp(a) { return [0.5 * Math.cos(a), 0, 0.5 * Math.sin(a)]; }
  for (i = 0; i < segs; i++) {
    var a1 = i / segs * Math.PI * 2, a2 = (i + 1) / segs * Math.PI * 2, p1 = dp(a1), p2 = dp(a2);
    pushTriFlat(b, cen, p2, p1, n, [[0.5,0.5],[p2[0] * 0.5 + 0.5, p2[2] * 0.5 + 0.5],[p1[0] * 0.5 + 0.5, p1[2] * 0.5 + 0.5]]);
  }
  return finishGeo(b, [{ kind: 'all', start: 0, count: b.pos.length / 3 }]);
}
function buildQuadGeo() {
  var b = newBuilder(), n = [0, 0, 1];
  pushQuad(b, [-0.5,-0.5,0], [0.5,-0.5,0], [0.5,0.5,0], [-0.5,0.5,0], n, FACE_UV);
  return finishGeo(b, [{ kind: 'all', start: 0, count: 6 }]);
}

/* ================= shaders ================= */
var MAIN_VS = [
  'attribute vec3 aPos;',
  'attribute vec3 aNorm;',
  'attribute vec2 aUv;',
  'uniform mat4 uModel;',
  'uniform mat4 uView;',
  'uniform mat4 uProj;',
  'uniform mat4 uNormalMat;',
  'uniform mat4 uLightVP;',
  'varying vec3 vNorm;',
  'varying vec2 vUv;',
  'varying float vViewZ;',
  'varying vec4 vLightPos;',
  'void main() {',
  '  vec4 worldPos = uModel * vec4(aPos, 1.0);',
  '  vec4 viewPos = uView * worldPos;',
  '  vNorm = normalize(mat3(uNormalMat) * aNorm);',
  '  vUv = aUv;',
  '  vViewZ = -viewPos.z;',
  '  vLightPos = uLightVP * worldPos;',
  '  gl_Position = uProj * viewPos;',
  '}'
].join('\n');
var MAIN_FS = [
  '#ifdef GL_FRAGMENT_PRECISION_HIGH',
  'precision highp float;',
  '#else',
  'precision mediump float;',
  '#endif',
  'varying vec3 vNorm;',
  'varying vec2 vUv;',
  'varying float vViewZ;',
  'varying vec4 vLightPos;',
  'uniform vec3 uColor;',
  'uniform vec3 uEmissive;',
  'uniform float uOpacity;',
  'uniform sampler2D uTex;',
  'uniform int uTexMode;',
  'uniform vec3 uSunDir;',
  'uniform vec3 uSunColor;',
  'uniform vec3 uHemiSky;',
  'uniform vec3 uHemiGround;',
  'uniform vec3 uFogColor;',
  'uniform float uFogNear;',
  'uniform float uFogFar;',
  'uniform sampler2D uShadowTex;',
  'uniform float uShadowOn;',
  'uniform float uTexel;',
  'void main() {',
  '  vec3 N = normalize(vNorm);',
  '  vec4 texel = vec4(1.0);',
  '  if (uTexMode != 0) { texel = texture2D(uTex, vUv); }',
  '  vec3 col;',
  '  float alpha;',
  '  if (uTexMode == 2) {',
  '    col = texel.rgb;',
  '    alpha = uOpacity * texel.a;',
  '  } else {',
  '    vec3 albedo = uColor;',
  '    if (uTexMode == 1) { albedo = uColor * texel.rgb; }',
  '    float diff = max(dot(N, uSunDir), 0.0);',
  '    vec3 diffuse = diff * uSunColor;',
  '    vec3 hemi = mix(uHemiGround, uHemiSky, N.y * 0.5 + 0.5);',
  '    float shadow = 1.0;',
  '    if (uShadowOn > 0.5 && vLightPos.w > 0.0) {',
  '      vec3 proj = vLightPos.xyz / vLightPos.w;',
  '      vec2 suv = proj.xy * 0.5 + 0.5;',
  '      if (suv.x >= 0.0 && suv.x <= 1.0 && suv.y >= 0.0 && suv.y <= 1.0 && proj.z >= -1.0 && proj.z <= 1.0) {',
  '        float depth = proj.z * 0.5 + 0.5 - 0.0022;',
  '        float sum = 0.0;',
  '        sum += texture2D(uShadowTex, suv + vec2(-uTexel, -uTexel)).r >= depth ? 1.0 : 0.0;',
  '        sum += texture2D(uShadowTex, suv + vec2(0.0, -uTexel)).r >= depth ? 1.0 : 0.0;',
  '        sum += texture2D(uShadowTex, suv + vec2(uTexel, -uTexel)).r >= depth ? 1.0 : 0.0;',
  '        sum += texture2D(uShadowTex, suv + vec2(-uTexel, 0.0)).r >= depth ? 1.0 : 0.0;',
  '        sum += texture2D(uShadowTex, suv).r >= depth ? 1.0 : 0.0;',
  '        sum += texture2D(uShadowTex, suv + vec2(uTexel, 0.0)).r >= depth ? 1.0 : 0.0;',
  '        sum += texture2D(uShadowTex, suv + vec2(-uTexel, uTexel)).r >= depth ? 1.0 : 0.0;',
  '        sum += texture2D(uShadowTex, suv + vec2(0.0, uTexel)).r >= depth ? 1.0 : 0.0;',
  '        sum += texture2D(uShadowTex, suv + vec2(uTexel, uTexel)).r >= depth ? 1.0 : 0.0;',
  '        shadow = sum / 9.0;',
  '      }',
  '    }',
  '    col = albedo * (hemi + diffuse * shadow) + uEmissive;',
  '    alpha = uOpacity * (uTexMode == 1 ? texel.a : 1.0);',
  '  }',
  '  float fogF = 0.0;',
  '  if (uFogFar > uFogNear) { fogF = smoothstep(uFogNear, uFogFar, vViewZ); }',
  '  col = mix(col, uFogColor, fogF);',
  '  gl_FragColor = vec4(col, alpha);',
  '}'
].join('\n');
var DEPTH_VS = [
  'attribute vec3 aPos;',
  'uniform mat4 uModel;',
  'uniform mat4 uLightVP;',
  'void main() { gl_Position = uLightVP * uModel * vec4(aPos, 1.0); }'
].join('\n');
var DEPTH_FS = 'void main() { }';
var LINE_VS = [
  'attribute vec3 aPos;',
  'uniform mat4 uModel;',
  'uniform mat4 uView;',
  'uniform mat4 uProj;',
  'void main() { gl_Position = uProj * uView * uModel * vec4(aPos, 1.0); }'
].join('\n');
var LINE_FS = [
  '#ifdef GL_FRAGMENT_PRECISION_HIGH',
  'precision highp float;',
  '#else',
  'precision mediump float;',
  '#endif',
  'uniform vec3 uColor;',
  'uniform float uOpacity;',
  'void main() { gl_FragColor = vec4(uColor, uOpacity); }'
].join('\n');
var MAIN_U = ['uModel','uView','uProj','uNormalMat','uLightVP','uColor','uEmissive','uOpacity','uTex','uTexMode',
  'uSunDir','uSunColor','uHemiSky','uHemiGround','uFogColor','uFogNear','uFogFar','uShadowTex','uShadowOn','uTexel'];
var MAIN_A = ['aPos', 'aNorm', 'aUv'];

function compileShader(gl, type, src) {
  var sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src); gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    warn('BF.GL shader compile failed: ' + gl.getShaderInfoLog(sh));
    gl.deleteShader(sh); return null;
  }
  return sh;
}
function makeProgram(gl, vsSrc, fsSrc, uNames, aNames) {
  var vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc), fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  var prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  gl.deleteShader(vs); gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    warn('BF.GL program link failed: ' + gl.getProgramInfoLog(prog));
    gl.deleteProgram(prog); return null;
  }
  var info = { prog: prog, u: {}, a: {} }, i;
  for (i = 0; i < uNames.length; i++) info.u[uNames[i]] = gl.getUniformLocation(prog, uNames[i]);
  for (i = 0; i < aNames.length; i++) info.a[aNames[i]] = gl.getAttribLocation(prog, aNames[i]);
  return info;
}

/* ================= BF.GL.create ================= */
function createRenderer(canvas, opts) {
  if (typeof document === 'undefined') { warn('BF.GL.create: no document/WebGL in this environment'); return null; }
  if (!canvas || typeof canvas.getContext !== 'function') { warn('BF.GL.create: null/invalid canvas'); return null; }
  var gl = null, mainProg = null, depthProg = null, lineProg = null, depthExt = null, dummyTex = null, R = null;
  var tmpC = [1, 1, 1], tmpV = [0, 1, 0];

  function U1f(p, name, v) { var l = p && p.u[name]; if (l) gl.uniform1f(l, v); }
  function U1i(p, name, v) { var l = p && p.u[name]; if (l) gl.uniform1i(l, v); }
  function U3f(p, name, v) { var l = p && p.u[name]; if (l) gl.uniform3f(l, v[0], v[1], v[2]); }
  function UMat(p, name, m) { var l = p && p.u[name]; if (l) gl.uniformMatrix4fv(l, false, m); }
  function disableAttribs() {
    var progs = [mainProg, depthProg, lineProg], pi, k;
    for (pi = 0; pi < progs.length; pi++) {
      if (!progs[pi]) continue;
      for (k in progs[pi].a) { var loc = progs[pi].a[k]; if (loc !== null && loc !== undefined && loc >= 0) gl.disableVertexAttribArray(loc); }
    }
  }
  function setAttrib(loc, buf, size) {
    if (loc === null || loc === undefined || loc < 0 || !buf) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(loc);
  }
  function bindGeo(p, buffers, needNorm, needUv) {
    disableAttribs();
    if (!buffers) return;
    setAttrib(p.a.aPos, buffers.pos, 3);
    if (needNorm) setAttrib(p.a.aNorm, buffers.norm, 3);
    if (needUv) setAttrib(p.a.aUv, buffers.uv, 2);
  }
  function makeBuffer(data, usage) {
    var b = gl.createBuffer();
    if (!b) return null;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW);
    if (R && R._buffers) R._buffers.push(b);
    return b;
  }
  function ensureGeo(geo) {
    if (!geo || !geo.pos || !geo.pos.length) return false;
    if (geo._b && geo._b.pos) return true;
    geo._b = { pos: makeBuffer(geo.pos), norm: geo.norm ? makeBuffer(geo.norm) : null, uv: geo.uv ? makeBuffer(geo.uv) : null };
    return !!geo._b.pos;
  }
  function glTexOf(handle) {
    if (!handle) return null;
    if (handle.tex) return handle.tex; // createTexture handle {tex,width,height}
    return handle; // raw WebGLTexture
  }
  function copyMat16(target, src) {
    if (src && typeof src.length === 'number' && src.length >= 16) {
      for (var i = 0; i < 16; i++) target[i] = num(src[i], 0);
    } else GLMath.identity(target);
    return target;
  }
  function drawGroups(geo, p, buffers, needNorm, needUv, texModeForKind) {
    var groups = (geo.groups && geo.groups.length) ? geo.groups : [{ kind: 'all', start: 0, count: geo.count || 0 }];
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i] || {};
      if (texModeForKind) texModeForKind(g.kind);
      bindGeo(p, buffers, needNorm, needUv);
      var count = g.count || 0;
      if (count > 0) gl.drawArrays(gl.TRIANGLES, g.start || 0, count);
    }
  }

  try {
    var attrs = { antialias: !(opts && opts.antialias === false), alpha: false, depth: true, stencil: false, preserveDrawingBuffer: false };
    try { gl = canvas.getContext('webgl', attrs); } catch (e1) { gl = null; }
    if (!gl) { try { gl = canvas.getContext('experimental-webgl', attrs); } catch (e2) { gl = null; } }
    if (!gl) { try { gl = canvas.getContext('webgl'); } catch (e3) { gl = null; } }
    if (!gl) { warn('BF.GL.create: WebGL context unavailable'); return null; }
    try { depthExt = gl.getExtension('WEBGL_depth_texture'); } catch (e4) { depthExt = null; }
    mainProg = makeProgram(gl, MAIN_VS, MAIN_FS, MAIN_U, MAIN_A);
    depthProg = makeProgram(gl, DEPTH_VS, DEPTH_FS, ['uModel', 'uLightVP'], ['aPos']);
    lineProg = makeProgram(gl, LINE_VS, LINE_FS, ['uModel', 'uView', 'uProj', 'uColor', 'uOpacity'], ['aPos']);
    if (!mainProg || !depthProg || !lineProg) throw new Error('shader compile/link failed');
    dummyTex = gl.createTexture();
    if (dummyTex) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dummyTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    }

    R = {
      gl: gl, canvas: canvas, shadowAvailable: !!depthExt,
      width: canvas.width | 0, height: canvas.height | 0,
      _clear: [0.45, 0.65, 0.9, 1], _disposed: false, _hasFrame: false,
      _view: new Float32Array(16), _proj: new Float32Array(16),
      _normalMat: new Float32Array(16), _spriteMat: new Float32Array(16), _shadowLightVP: new Float32Array(16),
      _spriteSpec: { tex: null, texMode: 2, opacity: 1, color: [1, 1, 1], emissive: [0, 0, 0] },
      _dummyTex: dummyTex, _shadowTex: null, _shadowFbo: null, _shadowSize: 0,
      _buffers: [], _textures: [], _geoCache: {}, _lineBuf: null, _lineData: new Float32Array(4096 * 3),
      _mainProg: mainProg, _depthProg: depthProg, _lineProg: lineProg,

      resize: function (w, h) {
        var W = Math.max(1, Math.round(num(w, canvas.width || 1))), H = Math.max(1, Math.round(num(h, canvas.height || 1)));
        canvas.width = W; canvas.height = H;
        R.width = W; R.height = H;
        gl.viewport(0, 0, W, H);
      },
      setClear: function (r, g, b, a) {
        if (r && typeof r.length === 'number') { R._clear = [num(r[0], 0), num(r[1], 0), num(r[2], 0), num(r[3], 1)]; return; }
        R._clear = [num(r, 0), num(g, 0), num(b, 0), a === undefined ? 1 : num(a, 1)];
      },
      clear: function () {
        gl.clearColor(R._clear[0], R._clear[1], R._clear[2], R._clear[3]);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      },
      /* Clear only depth: used by the client-only first-person viewmodel
         so hands/gun draw in front of the world while still occluding
         each other correctly. */
      clearDepth: function () {
        if (!R._disposed) gl.clear(gl.DEPTH_BUFFER_BIT);
      },
      setDepthTest: function (on) { if (on) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST); },
      setDepthWrite: function (on) { gl.depthMask(!!on); },
      setBlend: function (on) {
        if (on) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
        else gl.disable(gl.BLEND);
      },
      /* Additive-ish blending for muzzle flash / sparks (no shader change). */
      setAdditiveBlend: function (on) {
        if (on) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); }
        else gl.disable(gl.BLEND);
      },
      beginFrame: function (o) {
        o = o || {};
        copyMat16(R._view, o.view); copyMat16(R._proj, o.proj);
        R._hasFrame = true;
        gl.useProgram(mainProg.prog);
        gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
        UMat(mainProg, 'uView', R._view);
        UMat(mainProg, 'uProj', R._proj);
        UMat(mainProg, 'uLightVP', (o.lightVP && o.lightVP.length >= 16) ? o.lightVP : IDENTITY16);
        tmpV[0] = comp3(o.sunDir, 0, 'x', 'X', 0); tmpV[1] = comp3(o.sunDir, 1, 'y', 'Y', 1); tmpV[2] = comp3(o.sunDir, 2, 'z', 'Z', 0);
        var sl = Math.sqrt(tmpV[0] * tmpV[0] + tmpV[1] * tmpV[1] + tmpV[2] * tmpV[2]);
        if (sl < 1e-12) { tmpV[0] = 0; tmpV[1] = 1; tmpV[2] = 0; } else { tmpV[0] /= sl; tmpV[1] /= sl; tmpV[2] /= sl; }
        U3f(mainProg, 'uSunDir', tmpV);
        U3f(mainProg, 'uSunColor', colorVal(o.sunColor, [1, 1, 1], tmpC));
        U3f(mainProg, 'uHemiSky', colorVal(o.hemiSky, [0.5, 0.58, 0.7], tmpC));
        U3f(mainProg, 'uHemiGround', colorVal(o.hemiGround, [0.35, 0.3, 0.25], tmpC));
        U3f(mainProg, 'uFogColor', colorVal(o.fogColor, [0.75, 0.82, 0.9], tmpC));
        U1f(mainProg, 'uFogNear', num(o.fogNear, 0));
        U1f(mainProg, 'uFogFar', num(o.fogFar, 0));
        var canShadow = !!(o.shadowOn && R.shadowAvailable && R._shadowTex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, canShadow ? R._shadowTex : dummyTex);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, dummyTex);
        U1f(mainProg, 'uShadowOn', canShadow ? 1 : 0);
        U1i(mainProg, 'uTex', 0);
        U1i(mainProg, 'uShadowTex', 1);
        U1f(mainProg, 'uTexel', 1 / (R._shadowSize || 1024));
      },
      draw: function (geo, model16, mat) {
        if (!geo || R._disposed || !ensureGeo(geo)) return;
        mat = mat || {};
        var model = (model16 && model16.length >= 16) ? model16 : IDENTITY16;
        gl.useProgram(mainProg.prog);
        UMat(mainProg, 'uModel', model);
        GLMath.normalMatrix(R._normalMat, model);
        UMat(mainProg, 'uNormalMat', R._normalMat);
        U3f(mainProg, 'uColor', colorVal(mat.color, [1, 1, 1], tmpC));
        U3f(mainProg, 'uEmissive', colorVal(mat.emissive, [0, 0, 0], tmpC));
        var op = mat.opacity !== undefined ? num(mat.opacity, 1) : (mat.alpha !== undefined ? num(mat.alpha, 1) : 1);
        U1f(mainProg, 'uOpacity', op);
        U1i(mainProg, 'uTex', 0);
        U1i(mainProg, 'uShadowTex', 1);
        drawGroups(geo, mainProg, geo._b, true, true, function (kind) {
          var texHandle = (mat.texByKind && kind && mat.texByKind[kind]) || mat.tex || null;
          var texGL = glTexOf(texHandle);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, texGL || dummyTex);
          U1i(mainProg, 'uTexMode', texGL ? (mat.texMode || 1) : 0);
        });
      },
      drawSprite: function (tex, center, right, up, w, h, opacity) {
        if (R._disposed) return;
        var cx = comp3(center, 0, 'x', 'X', 0), cy = comp3(center, 1, 'y', 'Y', 0), cz = comp3(center, 2, 'z', 'Z', 0);
        var rx = comp3(right, 0, 'x', 'X', 1), ry = comp3(right, 1, 'y', 'Y', 0), rz = comp3(right, 2, 'z', 'Z', 0);
        var ux = comp3(up, 0, 'x', 'X', 0), uy = comp3(up, 1, 'y', 'Y', 1), uz = comp3(up, 2, 'z', 'Z', 0);
        var W = num(w, 1), H = num(h, 1), m = R._spriteMat;
        m[0] = rx * W; m[1] = ry * W; m[2] = rz * W; m[3] = 0;
        m[4] = ux * H; m[5] = uy * H; m[6] = uz * H; m[7] = 0;
        m[8] = 0; m[9] = 0; m[10] = 1; m[11] = 0;
        m[12] = cx; m[13] = cy; m[14] = cz; m[15] = 1;
        var spec = R._spriteSpec;
        spec.tex = tex; spec.opacity = (opacity === undefined ? 1 : num(opacity, 1));
        R.draw(R.geoQuad(), m, spec);
      },
      beginShadow: function (lightVP, size) {
        if (!R.shadowAvailable || !depthExt || R._disposed) return false;
        var S = Math.max(1, Math.round(num(size, R._shadowSize || 1024)));
        if (!(R._shadowTex && R._shadowFbo && R._shadowSize === S)) {
          if (R._shadowTex) { try { gl.deleteTexture(R._shadowTex); } catch (e) {} R._shadowTex = null; }
          if (R._shadowFbo) { try { gl.deleteFramebuffer(R._shadowFbo); } catch (e) {} R._shadowFbo = null; }
          var tex = gl.createTexture();
          if (!tex) return false;
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT, S, S, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_SHORT, null);
          var fbo = gl.createFramebuffer();
          if (!fbo) { gl.deleteTexture(tex); return false; }
          gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
            gl.deleteFramebuffer(fbo); gl.deleteTexture(tex);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            R.shadowAvailable = false;
            return false;
          }
          R._shadowTex = tex; R._shadowFbo = fbo; R._shadowSize = S;
        }
        copyMat16(R._shadowLightVP, lightVP);
        gl.bindFramebuffer(gl.FRAMEBUFFER, R._shadowFbo);
        gl.viewport(0, 0, S, S);
        gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
        gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(depthProg.prog);
        UMat(depthProg, 'uLightVP', R._shadowLightVP);
        gl.activeTexture(gl.TEXTURE0);
        return true;
      },
      endShadow: function () {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.activeTexture(gl.TEXTURE0);
        var w = canvas.width | 0, h = canvas.height | 0;
        R.width = w; R.height = h;
        gl.viewport(0, 0, w, h);
      },
      drawDepth: function (geo, model16) {
        if (!R.shadowAvailable || !R._shadowFbo || !geo || R._disposed || !ensureGeo(geo)) return false;
        gl.useProgram(depthProg.prog);
        UMat(depthProg, 'uModel', (model16 && model16.length >= 16) ? model16 : IDENTITY16);
        UMat(depthProg, 'uLightVP', R._shadowLightVP);
        drawGroups(geo, depthProg, geo._b, false, false, null);
        return true;
      },
      drawLines: function (positions, model16, color, opacity) {
        if (!positions || R._disposed) return 0;
        var n = Math.min(4096, Math.floor((positions.length || 0) / 3));
        if (n <= 0) return 0;
        if (!R._lineBuf) R._lineBuf = gl.createBuffer();
        if (!R._lineBuf) return 0;
        var i, lim = n * 3;
        for (i = 0; i < lim; i++) R._lineData[i] = num(positions[i], 0);
        gl.useProgram(lineProg.prog);
        UMat(lineProg, 'uModel', (model16 && model16.length >= 16) ? model16 : IDENTITY16);
        UMat(lineProg, 'uView', R._view);
        UMat(lineProg, 'uProj', R._proj);
        U3f(lineProg, 'uColor', colorVal(color, [1, 1, 1], tmpC));
        U1f(lineProg, 'uOpacity', opacity === undefined ? 1 : num(opacity, 1));
        disableAttribs();
        gl.bindBuffer(gl.ARRAY_BUFFER, R._lineBuf);
        gl.bufferData(gl.ARRAY_BUFFER, R._lineData.subarray(0, lim), gl.DYNAMIC_DRAW);
        setAttrib(lineProg.a.aPos, R._lineBuf, 3);
        gl.drawArrays(gl.LINES, 0, n);
        return n;
      },
      /* Skinned-mesh CPU path (js/model.js): pos/norm buffers are dynamic,
         uv is static; `geo.groups` maps material ranges onto drawArrays.
         Reuses R.draw() and mat.texByKind, so no shader/uniform risk. */
      createSkinnedMesh: function (geo, opts) {
        if (!geo || R._disposed || !geo.pos || !geo.norm) return null;
        opts = opts || {};
        var h = {
          geo: geo,
          _b: {
            pos: makeBuffer(geo.pos, gl.DYNAMIC_DRAW),
            norm: makeBuffer(geo.norm, gl.DYNAMIC_DRAW),
            uv: geo.uv ? makeBuffer(geo.uv, gl.DYNAMIC_DRAW) : null
          }
        };
        if (!h._b.pos) return null;
        geo.count = geo.count || (geo.pos.length / 3);
        geo._b = h._b;
        return h;
      },
      updateSkinnedMesh: function (mesh, pos, norm, uv) {
        if (!mesh || !mesh._b || R._disposed) return false;
        try {
          gl.bindBuffer(gl.ARRAY_BUFFER, mesh._b.pos);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
          if (mesh._b.norm && norm) {
            gl.bindBuffer(gl.ARRAY_BUFFER, mesh._b.norm);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, norm);
          }
          if (mesh._b.uv && uv) {
            gl.bindBuffer(gl.ARRAY_BUFFER, mesh._b.uv);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, uv);
          }
        } catch (e) { return false; }
        return true;
      },
      createTexture: function (canvasEl, opts) {
        if (!canvasEl || R._disposed) { warn('BF.GL.createTexture: null canvas'); return null; }
        var w = canvasEl.width | 0, h = canvasEl.height | 0;
        if (w <= 0 || h <= 0) { warn('BF.GL.createTexture: zero-size canvas'); return null; }
        var pot = isPOT(w) && isPOT(h), repeat = !!(opts && opts.repeat && pot);
        var tex = gl.createTexture();
        if (!tex) return null;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        try {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvasEl);
        } catch (e) {
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          warn('BF.GL.createTexture: texImage2D failed');
          gl.deleteTexture(tex);
          return null;
        }
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, pot ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
        if (pot) { try { gl.generateMipmap(gl.TEXTURE_2D); } catch (e2) {} }
        R._textures.push(tex);
        return { tex: tex, width: w, height: h };
      },
      geoBox: function () { if (!R._geoCache.box) R._geoCache.box = buildBoxGeo(); return R._geoCache.box; },
      geoSphere: function (segs) {
        var s = normSegs(segs, 16), k = 'sphere' + s;
        if (!R._geoCache[k]) R._geoCache[k] = buildSphereGeo(s);
        return R._geoCache[k];
      },
      geoCylinder: function (segs) {
        var s = normSegs(segs, 16), k = 'cylinder' + s;
        if (!R._geoCache[k]) R._geoCache[k] = buildCylinderGeo(s);
        return R._geoCache[k];
      },
      geoWedge: function () { if (!R._geoCache.wedge) R._geoCache.wedge = buildWedgeGeo(); return R._geoCache.wedge; },
      geoDisc: function (segs) {
        var s = normSegs(segs, 32), k = 'disc' + s;
        if (!R._geoCache[k]) R._geoCache[k] = buildDiscGeo(s);
        return R._geoCache[k];
      },
      geoQuad: function () { if (!R._geoCache.quad) R._geoCache.quad = buildQuadGeo(); return R._geoCache.quad; },
      dispose: function () {
        if (R._disposed) return;
        R._disposed = true;
        try {
          var i;
          for (i = 0; i < R._buffers.length; i++) { try { gl.deleteBuffer(R._buffers[i]); } catch (e) {} }
          if (R._lineBuf) { try { gl.deleteBuffer(R._lineBuf); } catch (e2) {} R._lineBuf = null; }
          for (i = 0; i < R._textures.length; i++) { try { gl.deleteTexture(R._textures[i]); } catch (e3) {} }
          if (dummyTex) { try { gl.deleteTexture(dummyTex); } catch (e4) {} }
          if (R._shadowTex) { try { gl.deleteTexture(R._shadowTex); } catch (e5) {} R._shadowTex = null; }
          if (R._shadowFbo) { try { gl.deleteFramebuffer(R._shadowFbo); } catch (e6) {} R._shadowFbo = null; }
          if (mainProg) { try { gl.deleteProgram(mainProg.prog); } catch (e7) {} }
          if (depthProg) { try { gl.deleteProgram(depthProg.prog); } catch (e8) {} }
          if (lineProg) { try { gl.deleteProgram(lineProg.prog); } catch (e9) {} }
        } catch (e10) {}
        try { var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } catch (e11) {}
      }
    };

    GLMath.identity(R._view); GLMath.identity(R._proj);
    GLMath.identity(R._normalMat); GLMath.identity(R._spriteMat); GLMath.identity(R._shadowLightVP);
    if (R.width > 0 && R.height > 0) gl.viewport(0, 0, R.width, R.height);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.clearColor(R._clear[0], R._clear[1], R._clear[2], R._clear[3]);
    return R;
  } catch (err) {
    warn('BF.GL.create failed: ' + (err && err.message ? err.message : err));
    return null;
  }
}

BF.GL = { create: createRenderer };
if (typeof module !== 'undefined' && module.exports) module.exports = BF;
})(typeof globalThis !== 'undefined' ? globalThis : this);
