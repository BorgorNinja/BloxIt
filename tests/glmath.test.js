'use strict';
/*
 * BF.GLMath tests (Node, no DOM/WebGL). Loads js/gl.js the way the browser
 * does (vm into the global scope) and exercises only the pure math API,
 * plus the GL.create() null-safety guard when document is undefined.
 */
var fs = require('fs');
var path = require('path');
var vm = require('vm');
var assert = require('assert');

var rootDir = path.join(__dirname, '..');
global.BF = global.BF || {};
var glPath = path.join(rootDir, 'js', 'gl.js');
assert.ok(fs.existsSync(glPath), 'js/gl.js must exist');
vm.runInThisContext(fs.readFileSync(glPath, 'utf8'), { filename: glPath });

var BF = global.BF;
assert.ok(BF.GLMath, 'BF.GLMath must be defined by gl.js');
assert.ok(BF.GL && typeof BF.GL.create === 'function', 'BF.GL.create must exist');
var M = BF.GLMath;
['identity', 'multiply', 'perspective', 'ortho', 'lookAt', 'fromTRS', 'normalMatrix', 'transformPoint', 'invert']
  .forEach(function (name) { assert.strictEqual(typeof M[name], 'function', 'GLMath.' + name + ' is a function'); });

var EPS = 1e-4;
function approx(a, b, eps, msg) {
  assert.ok(Math.abs(a - b) <= (eps || EPS), (msg || 'approx') + ': ' + a + ' vs ' + b);
}
function vecApprox(a, b, eps, msg) {
  assert.strictEqual(a.length, 3, (msg || 'vec') + ' length');
  for (var i = 0; i < 3; i++) approx(a[i], b[i], eps, (msg || 'vec') + '[' + i + ']');
}
function matApprox(a, b, eps, msg) {
  for (var i = 0; i < 16; i++) approx(a[i], b[i], eps, (msg || 'mat') + '[' + i + ']');
}
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function len(a) { return Math.sqrt(dot(a, a)); }
// Direction through a matrix with translation: M*p - M*0 (translation cancels).
function dirThrough(m, p) {
  var a = M.transformPoint(m, p), b = M.transformPoint(m, [0, 0, 0]);
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function apply3(m, v) { // mat3(m) * v, column-major
  return [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2]
  ];
}

// --- identity ---
var I = M.identity();
assert.ok(I instanceof Float32Array && I.length === 16, 'identity() creates Float32Array(16)');
matApprox(I, [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1], 0, 'identity values');
var existing = new Float32Array(16);
assert.strictEqual(M.identity(existing), existing, 'identity(m) returns m');
vecApprox(M.transformPoint(I, [3, -2, 5]), [3, -2, 5], 0, 'identity point');

// --- perspective: -Z forward maps into NDC [-1,1] ---
var near = 0.1, far = 100;
var P = M.perspective(new Float32Array(16), Math.PI / 3, 1.5, near, far);
var pNear = M.transformPoint(P, [0, 0, -near]);
var pFar = M.transformPoint(P, [0, 0, -far]);
var pMid = M.transformPoint(P, [0, 0, -10]);
approx(pNear[2], -1, 1e-4, 'perspective near plane z=-1');
approx(pFar[2], 1, 1e-4, 'perspective far plane z=+1');
assert.ok(pMid[2] > -1 && pMid[2] < 1, 'perspective mid z in [-1,1], got ' + pMid[2]);
approx(pMid[0], 0, EPS, 'perspective center x'); approx(pMid[1], 0, EPS, 'perspective center y');
// Frustum edges at the near plane reach +/-1 in x/y.
var f = 1 / Math.tan(Math.PI / 6);
approx(M.transformPoint(P, [near * 1.5 / f, near / f, -near])[0], 1, 1e-3, 'perspective right edge');
approx(M.transformPoint(P, [-near * 1.5 / f, -near / f, -near])[1], -1, 1e-3, 'perspective bottom edge');
console.log('PASS perspective NDC');

// --- ortho ---
var O = M.ortho(new Float32Array(16), -2, 2, -1, 1, 0.1, 10);
vecApprox(M.transformPoint(O, [-2, -1, -0.1]), [-1, -1, -1], 1e-4, 'ortho min corner');
vecApprox(M.transformPoint(O, [2, 1, -10]), [1, 1, 1], 1e-4, 'ortho max corner');
vecApprox(M.transformPoint(O, [0, 0, -5.05]), [0, 0, 0], 1e-4, 'ortho center');
console.log('PASS ortho');

// --- lookAt ---
var V = M.lookAt(new Float32Array(16), [0, 0, 0], [0, 0, -1], [0, 1, 0]);
matApprox(V, M.identity(), 1e-6, 'lookAt(eye0, -Z, upY) is identity');
var V2 = M.lookAt(new Float32Array(16), [2, 3, 4], [2, 3, 3], [0, 1, 0]);
vecApprox(M.transformPoint(V2, [2, 3, 4]), [0, 0, 0], 1e-5, 'lookAt eye -> origin');
vecApprox(M.transformPoint(V2, [2, 3, 3]), [0, 0, -1], 1e-5, 'lookAt center -> -Z');
var V3 = M.lookAt(new Float32Array(16), [0, 0, 5], [0, 0, 0], [0, 1, 0]);
vecApprox(M.transformPoint(V3, [0, 0, 0]), [0, 0, -5], 1e-5, 'lookAt translated');
console.log('PASS lookAt');

// --- fromTRS: core.js Ry convention ---
var yaw90 = M.fromTRS(new Float32Array(16), [10, 0, 0], Math.PI / 2, 0, 0, [1, 1, 1]);
vecApprox(dirThrough(yaw90, [0, 0, 1]), [1, 0, 0], 1e-5, 'yaw=+90deg: +Z -> +X');
vecApprox(dirThrough(yaw90, [1, 0, 0]), [0, 0, -1], 1e-5, 'yaw=+90deg: +X -> -Z');
// Same via points (translation applied on top).
vecApprox(M.transformPoint(yaw90, [0, 0, 1]), [11, 0, 0], 1e-5, 'yaw90 point +Z');
var pitch90 = M.fromTRS(new Float32Array(16), [0, 0, 0], 0, Math.PI / 2, 0, [1, 1, 1]);
vecApprox(dirThrough(pitch90, [0, 1, 0]), [0, 0, 1], 1e-5, 'pitch=+90deg: +Y -> +Z (Rx per core.js)');
var roll90 = M.fromTRS(new Float32Array(16), [0, 0, 0], 0, 0, Math.PI / 2, [1, 1, 1]);
vecApprox(dirThrough(roll90, [1, 0, 0]), [0, 1, 0], 1e-5, 'roll=+90deg: +X -> +Y (Rz per core.js)');
// Scale + translation, no rotation.
var st = M.fromTRS(new Float32Array(16), [1, 2, 3], 0, 0, 0, [2, 3, 4]);
vecApprox(M.transformPoint(st, [1, 1, 1]), [3, 5, 7], 1e-5, 'TRS scale+translate');
// {x,y,z} object pos/scale accepted too.
var sto = M.fromTRS(new Float32Array(16), { x: 1, y: 2, z: 3 }, 0, 0, 0, { x: 2, y: 3, z: 4 });
matApprox(sto, st, 0, 'fromTRS {x,y,z} pos/scale == array form');
console.log('PASS fromTRS conventions');

// --- multiply: out = a*b (b first), TRS roundtrip consistency ---
var A = M.fromTRS(new Float32Array(16), [5, -1, 2], 0.6, -0.3, 0.2, [1.5, 1, 2]);
var B = M.fromTRS(new Float32Array(16), [-3, 4, 0], -0.9, 0.4, 0.1, [0.5, 2, 1]);
var AB = M.multiply(new Float32Array(16), A, B);
var pts = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 2, 3], [-2, 0.5, 4]];
pts.forEach(function (p, idx) {
  vecApprox(M.transformPoint(AB, p), M.transformPoint(A, M.transformPoint(B, p)), 1e-4, 'multiply/trs roundtrip pt' + idx);
});
matApprox(M.multiply(new Float32Array(16), I, A), A, 1e-6, 'I*A == A');
matApprox(M.multiply(new Float32Array(16), A, I), A, 1e-6, 'A*I == A');
// Aliasing: out === a must not corrupt the result.
var alias = new Float32Array(A);
M.multiply(alias, alias, B);
matApprox(alias, AB, 1e-5, 'multiply aliasing out===a');
// Order matters: translate-then-rotate != rotate-then-translate in general.
var BA = M.multiply(new Float32Array(16), B, A);
var differs = false;
for (var di = 0; di < 16; di++) if (Math.abs(AB[di] - BA[di]) > 1e-3) differs = true;
assert.ok(differs, 'multiply order matters (A*B != B*A here)');
console.log('PASS multiply / TRS roundtrip');

// --- invert: inv * M == I within 1e-4 for a TRS matrix ---
var T = M.fromTRS(new Float32Array(16), [7, -2, 3], 0.9, -0.5, 0.35, [2, 0.5, 1.5]);
var Tinv = new Float32Array(16);
assert.strictEqual(M.invert(Tinv, T), true, 'invert(TRS) returns true');
matApprox(M.multiply(new Float32Array(16), Tinv, T), I, 1e-4, 'inv(T)*T == I');
matApprox(M.multiply(new Float32Array(16), T, Tinv), I, 1e-4, 'T*inv(T) == I');
// Aliasing: invert(m, m) works.
var selfInvIn = new Float32Array(T);
assert.strictEqual(M.invert(selfInvIn, selfInvIn), true, 'invert aliasing returns true');
matApprox(M.multiply(new Float32Array(16), selfInvIn, T), I, 1e-4, 'invert aliasing result');
// Singular matrix (zero scale axis) -> false, no throw.
var singular = M.fromTRS(new Float32Array(16), [0, 0, 0], 0.5, 0, 0, [1, 0, 1]);
assert.strictEqual(M.invert(new Float32Array(16), singular), false, 'invert(singular) == false');
// Invert undoes transformPoint.
var probe = [1.25, -0.5, 2.75];
vecApprox(M.transformPoint(Tinv, M.transformPoint(T, probe)), probe, 1e-4, 'invert undoes transformPoint');
console.log('PASS invert');

// --- normalMatrix: perpendicular preserved under rotated+scaled matrix ---
var Nm = M.normalMatrix(new Float32Array(16), T);
assert.strictEqual(Nm[3], 0); assert.strictEqual(Nm[7], 0); assert.strictEqual(Nm[11], 0);
assert.deepStrictEqual([Nm[12], Nm[13], Nm[14], Nm[15]], [0, 0, 0, 1], 'normalMatrix rest is identity');
var tangentLocal = [1, 1, 0], normalLocal = [1, -1, 0]; // perpendicular in local space
assert.ok(Math.abs(dot(tangentLocal, normalLocal)) < 1e-12, 'test precondition: local perp');
var tangentWorld = dirThrough(T, tangentLocal);
var normalWorld = apply3(Nm, normalLocal);
var cosBetween = dot(tangentWorld, normalWorld) / (len(tangentWorld) * len(normalWorld));
approx(cosBetween, 0, 1e-4, 'normalMatrix keeps normal perpendicular to tangent');
// Pure rotation: normal matrix equals the rotation itself.
var rotOnly = M.fromTRS(new Float32Array(16), [4, 5, 6], 0.7, 0.2, -0.4, [1, 1, 1]);
var rotNm = M.normalMatrix(new Float32Array(16), rotOnly);
vecApprox(apply3(rotNm, [0.3, -0.8, 0.52]), dirThrough(rotOnly, [0.3, -0.8, 0.52]),
  1e-5, 'normalMatrix == rotation for unscaled matrix');
// Uniform scale: direction preserved (normalized), magnitude is 1/s.
var uni = M.fromTRS(new Float32Array(16), [0, 0, 0], 0, 0, 0, [3, 3, 3]);
var uniN = apply3(M.normalMatrix(new Float32Array(16), uni), [1, 0, 0]);
approx(len(uniN), 1 / 3, 1e-5, 'normalMatrix uniform scale magnitude 1/3');
console.log('PASS normalMatrix');

// --- GL.create safety without DOM/WebGL (Node) ---
assert.strictEqual(typeof document, 'undefined', 'precondition: no document in Node test');
assert.doesNotThrow(function () { BF.GL.create(); }, 'GL.create() must not throw');
assert.strictEqual(BF.GL.create(), null, 'GL.create() -> null without canvas/document');
assert.strictEqual(BF.GL.create(undefined), null, 'GL.create(undefined) -> null');
assert.strictEqual(BF.GL.create(null), null, 'GL.create(null) -> null');
assert.strictEqual(BF.GL.create({}), null, 'GL.create({} no getContext) -> null');
assert.strictEqual(BF.GL.create({ width: 64, height: 64, getContext: function () { return null; } }), null,
  'GL.create(canvas with null context) -> null');
console.log('PASS GL.create null-safety in Node');

console.log('ALL PASS');
