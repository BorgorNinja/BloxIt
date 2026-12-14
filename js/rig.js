(function (global) {
'use strict';
/*
 * BloxIt rig & animation system (js/rig.js → BF.Rig).
 *
 * DOM-free, dependency-light: a canonical 32-bone chibi skeleton, sparse
 * animation clips (idle/walk/jump/dance), pose blending/FK, and real
 * clothing physics built on the verlet chains in js/sim.js
 * (BF.Sim.createCloth / createRope). Everything here runs headless in Node
 * (see tests/rig.test.js), in the browser, and in the sandboxed creator
 * scripts (Rig is a script global).
 *
 * External models: a rig description is a plain JSON object in the
 * `bloxit-rig-1` format. `fromGLTF`/`fromGLB`/`mapExternalBones` retarget
 * external bone names (glTF/VRM/PMX Japanese names) onto the canonical
 * skeleton. Model *slot* files live in assets/models/ and are never
 * committed — see docs/11-PLATFORMER-AND-RIGS.md for the user flow and
 * licensing notes. No third-party character art ships with this repo.
 */
var BF = global.BF || (global.BF = {});
var Rig = BF.Rig || (BF.Rig = {});
Rig.VERSION = 'bloxit-rig-1';

function isNum(v) { return typeof v === 'number' && isFinite(v); }
function num(v, d) { return isNum(v) ? v : d; }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function arr3(v, d) {
  if (v && v.length >= 3 && isNum(v[0]) && isNum(v[1]) && isNum(v[2])) return [v[0], v[1], v[2]];
  return d ? d.slice() : [0, 0, 0];
}
function mix(a, b, t) { return a + (b - a) * t; }

/* -------------------------------------------------------------- 3x3 math
   Row-major matrices. Rotation order Ry(yaw)*Rx(pitch)*Rz(roll), matching
   core.js CFrame.rotateVec (Ry*Rx*Rz). */
function rotMat(yaw, pitch, roll) {
  var cy = Math.cos(yaw), sy = Math.sin(yaw);
  var cx = Math.cos(pitch), sx = Math.sin(pitch);
  var cz = Math.cos(roll), sz = Math.sin(roll);
  // Row-major Ry*Rx*Rz (matches core.js rotateVec and gl.js fromTRS).
  return [[ cy*cz + sy*sx*sz, -cy*sz + sy*sx*cz,  sy*cx],
          [ cx*sz,             cx*cz,            -sx   ],
          [-sy*cz + cy*sx*sz,  sy*sz + cy*sx*cz,  cy*cx]];
}
function matMul(A, B) {
  var out = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++)
    out[r][c] = A[r][0] * B[0][c] + A[r][1] * B[1][c] + A[r][2] * B[2][c];
  return out;
}
function matVec(A, v) {
  return [A[0][0] * v[0] + A[0][1] * v[1] + A[0][2] * v[2],
          A[1][0] * v[0] + A[1][1] * v[1] + A[1][2] * v[2],
          A[2][0] * v[0] + A[2][1] * v[1] + A[2][2] * v[2]];
}
function transpose(A) { return [[A[0][0], A[1][0], A[2][0]], [A[0][1], A[1][1], A[2][1]], [A[0][2], A[1][2], A[2][2]]]; }
function eulerFromRotation(M) {
  // R[:,2] = (sin(yaw)cos(pitch), -sin(pitch), cos(yaw)cos(pitch))
  var pitch = Math.asin(clamp(-M[1][2], -1, 1));
  var cp = Math.cos(pitch);
  var yaw = cp > 1e-6 ? Math.atan2(M[0][2], M[2][2]) : Math.atan2(-M[2][0], M[0][0]);
  // strip Ry, Rx: Rz = Rx(-pitch) * Ry(-yaw) * R
  var Rz = matMul(matMul(rotMat(0, -pitch, 0), rotMat(-yaw, 0, 0)), M);
  var roll = Math.atan2(Rz[1][0], Rz[0][0]);
  return [yaw, pitch, roll];
}
Rig.eulerFromRotation = eulerFromRotation;

/* ---------------------------------------------------------- canonical rig
   `placeholder()` returns a fresh deep copy built from a compact literal,
   so caller mutations can never poison the default rig. */
var CANONICAL_BONES = [
  'root', 'spine', 'chest', 'neck', 'head',
  'earL', 'earR', 'hairRoot', 'hairL', 'hairR', 'hairBack', 'accessory',
  'upperArmL', 'lowerArmL', 'handL', 'upperArmR', 'lowerArmR', 'handR',
  'skirtRoot', 'skirtF', 'skirtB', 'skirtL', 'skirtR',
  'upperLegL', 'lowerLegL', 'footL', 'upperLegR', 'lowerLegR', 'footR',
  'tailRoot', 'tail1', 'tail2'
];
Rig.CANONICAL_BONES = CANONICAL_BONES;
Rig.canonicalNames = function () { return CANONICAL_BONES.slice(); };

var PLACEHOLDER_LITERAL = (function () {
  var bones = [
    ['root', null, [0, 2.5, 0], [1.2, 0.6, 0.8], [80, 90, 180], 0],
    ['spine', 'root', [0, 0.3, 0], [1.2, 0.5, 0.7], [235, 235, 245], 1],
    ['chest', 'spine', [0, 0.7, 0], [1.4, 1.0, 0.8], [70, 110, 210], 1],
    ['neck', 'chest', [0, 0.6, 0], [0.4, 0.3, 0.4], [255, 220, 190], 0],
    ['head', 'neck', [0, 0.35, 0], [1.5, 1.4, 1.4], [255, 220, 190], 1, 'Ball'],
    ['earL', 'head', [-0.5, 0.75, -0.1], [0.25, 0.7, 0.2], [120, 80, 60], 1],
    ['earR', 'head', [0.5, 0.75, -0.1], [0.25, 0.7, 0.2], [120, 80, 60], 1],
    ['hairRoot', 'head', [0, 0.7, -0.15], [0.2, 0.2, 0.2], [90, 60, 45], 0],
    ['hairL', 'hairRoot', [-0.65, -0.1, 0.1], [0.3, 1.0, 0.3], [90, 60, 45], 1],
    ['hairR', 'hairRoot', [0.65, -0.1, 0.1], [0.3, 1.0, 0.3], [90, 60, 45], 1],
    ['hairBack', 'hairRoot', [0, -0.1, -0.65], [0.6, 1.2, 0.4], [90, 60, 45], 1],
    ['accessory', 'head', [0, 0.75, 0.4], [0.2, 0.2, 0.2], [255, 90, 140], 0],
    ['upperArmL', 'chest', [-0.9, 0.35, 0], [0.5, 0.9, 0.5], [255, 220, 190], 1],
    ['lowerArmL', 'upperArmL', [0, -0.9, 0], [0.45, 0.9, 0.45], [255, 220, 190], 1],
    ['handL', 'lowerArmL', [0, -0.9, 0], [0.4, 0.4, 0.4], [255, 220, 190], 1],
    ['upperArmR', 'chest', [0.9, 0.35, 0], [0.5, 0.9, 0.5], [255, 220, 190], 1],
    ['lowerArmR', 'upperArmR', [0, -0.9, 0], [0.45, 0.9, 0.45], [255, 220, 190], 1],
    ['handR', 'lowerArmR', [0, -0.9, 0], [0.4, 0.4, 0.4], [255, 220, 190], 1],
    ['skirtRoot', 'root', [0, -0.25, 0], [0.2, 0.2, 0.2], [245, 130, 180], 0],
    ['skirtF', 'skirtRoot', [0, -0.2, 0.55], [1.2, 0.5, 0.2], [245, 130, 180], 1],
    ['skirtB', 'skirtRoot', [0, -0.2, -0.55], [1.2, 0.5, 0.2], [245, 130, 180], 1],
    ['skirtL', 'skirtRoot', [-0.6, -0.2, 0], [0.2, 0.5, 1.0], [245, 130, 180], 1],
    ['skirtR', 'skirtRoot', [0.6, -0.2, 0], [0.2, 0.5, 1.0], [245, 130, 180], 1],
    ['upperLegL', 'root', [-0.4, -0.35, 0], [0.6, 1.0, 0.6], [70, 80, 150], 1],
    ['lowerLegL', 'upperLegL', [0, -1.0, 0], [0.55, 1.0, 0.55], [70, 80, 150], 1],
    ['footL', 'lowerLegL', [0, -1.0, 0.1], [0.6, 0.35, 0.9], [60, 60, 70], 1],
    ['upperLegR', 'root', [0.4, -0.35, 0], [0.6, 1.0, 0.6], [70, 80, 150], 1],
    ['lowerLegR', 'upperLegR', [0, -1.0, 0], [0.55, 1.0, 0.55], [70, 80, 150], 1],
    ['footR', 'lowerLegR', [0, -1.0, 0.1], [0.6, 0.35, 0.9], [60, 60, 70], 1],
    ['tailRoot', 'root', [0, 0.1, -0.5], [0.2, 0.2, 0.2], [120, 80, 60], 0],
    ['tail1', 'tailRoot', [0, 0.1, -0.45], [0.35, 0.35, 0.6], [120, 80, 60], 1],
    ['tail2', 'tail1', [0, 0.15, -0.45], [0.3, 0.3, 0.6], [140, 95, 70], 1]
  ];
  var boneMap = {
    root: ['Hips', 'hips', 'mixamorig:Hips', 'センター', 'Center'],
    spine: ['Spine', 'spine', '上半身'],
    chest: ['Chest', 'UpperChest', 'chest', '上半身2'],
    neck: ['Neck', 'neck', '首'], head: ['Head', 'head', '頭'],
    earL: ['Ear_L', 'leftEar', '左耳'], earR: ['Ear_R', 'rightEar', '右耳'],
    hairRoot: ['HairRoot', 'hair_root'], hairL: ['Hair_L', '左髪'], hairR: ['Hair_R', '右髪'],
    hairBack: ['HairBack', '後髪'], accessory: ['HeadTop_End', 'リボン', 'Ribbon'],
    upperArmL: ['LeftUpperArm', 'leftUpperArm', '左腕', '腕_L'],
    lowerArmL: ['LeftLowerArm', 'leftLowerArm', '左ひじ', 'ひじ_L'],
    handL: ['LeftHand', 'leftHand', '左手首'],
    upperArmR: ['RightUpperArm', 'rightUpperArm', '右腕', '腕_R'],
    lowerArmR: ['RightLowerArm', 'rightLowerArm', '右ひじ', 'ひじ_R'],
    handR: ['RightHand', 'rightHand', '右手首'],
    skirtRoot: ['SkirtRoot', 'スカート', 'Skirt'],
    skirtF: ['SkirtFront', 'スカート前'], skirtB: ['SkirtBack', 'スカート後'],
    skirtL: ['SkirtLeft', 'スカート左'], skirtR: ['SkirtRight', 'スカート右'],
    upperLegL: ['LeftUpperLeg', 'leftUpperLeg', '左足'],
    lowerLegL: ['LeftLowerLeg', 'leftLowerLeg', '左ひざ'],
    footL: ['LeftFoot', 'leftFoot', '左足首'],
    upperLegR: ['RightUpperLeg', 'rightUpperLeg', '右足'],
    lowerLegR: ['RightLowerLeg', 'rightLowerLeg', '右ひざ'],
    footR: ['RightFoot', 'rightFoot', '右足首'],
    tailRoot: ['TailRoot', '尻尾', 'Tail'], tail1: ['Tail1', '尻尾1'], tail2: ['Tail2', '尻尾2']
  };
  function track(kfs) { return kfs; }
  var dance = { loop: true, duration: 4.0, fps: 30, beats: 8, tracks: {} };
  var beats = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
  var sgn = [0, 1, 0, -1, 0, 1, 0, -1, 0];
  dance.tracks.root = beats.map(function (t, i) { return { t: t, p: [sgn[i] * -0.12, i % 2 ? 0.08 : 0, 0] }; });
  dance.tracks.chest = beats.map(function (t, i) { return { t: t, r: [0, 0, sgn[i] * 0.12] }; });
  dance.tracks.head = beats.map(function (t, i) { return { t: t, r: [0, 0, sgn[i] * 0.15] }; });
  dance.tracks.upperArmL = beats.map(function (t, i) {
    return { t: t, r: [0, 0, i % 2 ? (i % 4 === 1 ? -2.6 : -1.6) : -0.4] };
  });
  dance.tracks.upperArmR = beats.map(function (t, i) {
    return { t: t, r: [0, 0, i % 2 ? (i % 4 === 1 ? 1.6 : 2.6) : 0.4] };
  });
  dance.tracks.earL = [0, 1, 2, 3, 4].map(function (t, i) { return { t: t, r: [0, 0, i % 2 ? 0.3 : 0] }; });
  dance.tracks.earR = [0, 1, 2, 3, 4].map(function (t, i) { return { t: t, r: [0, 0, i % 2 ? -0.3 : 0] }; });
  dance.tracks.tail1 = [0, 1, 2, 3, 4].map(function (t, i) { return { t: t, r: [0, 0, i === 0 || i === 2 || i === 4 ? 0 : (i === 1 ? 0.35 : -0.35)] }; });
  dance.tracks.skirtRoot = beats.map(function (t, i) { return { t: t, r: [0, 0, sgn[i] * 0.1] }; });
  var clips = {
    land: { loop: false, duration: 0.5, fps: 30, tracks: {
      upperLegL: track([{ t: 0, r: [0, 0.5, 0] }, { t: 0.15, r: [0, -0.15, 0] }, { t: 0.5, r: [0, 0, 0] }]),
      upperLegR: track([{ t: 0, r: [0, 0.5, 0] }, { t: 0.15, r: [0, -0.15, 0] }, { t: 0.5, r: [0, 0, 0] }]),
      lowerLegL: track([{ t: 0, r: [0, -0.5, 0] }, { t: 0.2, r: [0, 0.1, 0] }, { t: 0.5, r: [0, 0, 0] }]),
      lowerLegR: track([{ t: 0, r: [0, -0.5, 0] }, { t: 0.2, r: [0, 0.1, 0] }, { t: 0.5, r: [0, 0, 0] }]),
      upperArmL: track([{ t: 0, r: [0, 0, -0.9] }, { t: 0.25, r: [0, 0, 0.25] }, { t: 0.5, r: [0, 0, 0] }]),
      upperArmR: track([{ t: 0, r: [0, 0, 0.9] }, { t: 0.25, r: [0, 0, -0.25] }, { t: 0.5, r: [0, 0, 0] }]),
      spine: track([{ t: 0, p: [0, -0.18, 0] }, { t: 0.2, p: [0, 0.08, 0] }, { t: 0.5, p: [0, 0, 0] }]),
      head: track([{ t: 0, r: [0, 0.18, 0] }, { t: 0.3, r: [0, -0.06, 0] }, { t: 0.5, r: [0, 0, 0] }]),
      hairBack: track([{ t: 0, r: [0, -0.4, 0] }, { t: 0.25, r: [0, 0.2, 0] }, { t: 0.5, r: [0, 0, 0] }])
    } },
    idle: { loop: true, duration: 2.0, fps: 30, tracks: {
      spine: track([{ t: 0, r: [0, 0, 0], p: [0, 0, 0] }, { t: 1, r: [0, 0.03, 0], p: [0, 0.04, 0] }, { t: 2, r: [0, 0, 0], p: [0, 0, 0] }]),
      chest: track([{ t: 0, r: [0, 0, 0], p: [0, 0, 0], s: [1, 1, 1] }, { t: 1, r: [0, 0.015, 0], p: [0, 0.015, 0.01], s: [1.03, 1.015, 1.05] }, { t: 2, r: [0, 0, 0], p: [0, 0, 0], s: [1, 1, 1] }]),
      head: track([{ t: 0, r: [0, 0, 0] }, { t: 0.7, r: [-0.06, 0.04, 0.01] }, { t: 1.4, r: [0.05, 0.08, 0.02] }, { t: 2, r: [0, 0, 0] }]),
      earL: track([{ t: 0, r: [0, 0, 0] }, { t: 0.45, r: [0, 0, 0.02] }, { t: 0.55, r: [0, 0, 0.14] }, { t: 0.7, r: [0, 0, 0] }, { t: 2, r: [0, 0, 0] }]),
      earR: track([{ t: 0, r: [0, 0, 0] }, { t: 1.3, r: [0, 0, -0.02] }, { t: 1.42, r: [0, 0, -0.14] }, { t: 1.58, r: [0, 0, 0] }, { t: 2, r: [0, 0, 0] }]),
      upperArmL: track([{ t: 0, r: [0, 0, 0] }, { t: 1, r: [0, 0, 0.05] }, { t: 2, r: [0, 0, 0] }]),
      upperArmR: track([{ t: 0, r: [0, 0, 0] }, { t: 1, r: [0, 0, -0.05] }, { t: 2, r: [0, 0, 0] }]),
      tail1: track([{ t: 0, r: [0, 0, 0] }, { t: 1, r: [0.2, 0, 0] }, { t: 2, r: [0, 0, 0] }]),
      tail2: track([{ t: 0, r: [0, 0, 0] }, { t: 1.15, r: [0.16, 0, 0] }, { t: 2, r: [0, 0, 0] }]),
      hairBack: track([{ t: 0, r: [0, 0.02, 0] }, { t: 1.08, r: [0, -0.06, 0] }, { t: 2, r: [0, 0.02, 0] }])
    } },
    walk: { loop: true, duration: 0.6, fps: 30, beats: 2, tracks: {
      // Lady-like: short, contained stride; knees drawn together; arms
      // relaxed near the hips; subtle hip sway with a level head.
      upperLegL: track([{ t: 0, r: [0,  0.32,  0.08] }, { t: 0.3, r: [0, -0.32,  0.08] }, { t: 0.6, r: [0,  0.32,  0.08] }]),
      upperLegR: track([{ t: 0, r: [0, -0.32, -0.08] }, { t: 0.3, r: [0,  0.32, -0.08] }, { t: 0.6, r: [0, -0.32, -0.08] }]),
      lowerLegL: track([{ t: 0, r: [0, -0.10, 0] }, { t: 0.3, r: [0,  0.28, 0] }, { t: 0.6, r: [0, -0.10, 0] }]),
      lowerLegR: track([{ t: 0, r: [0,  0.28, 0] }, { t: 0.3, r: [0, -0.10, 0] }, { t: 0.6, r: [0,  0.28, 0] }]),
      footL: track([{ t: 0, r: [0,  0.06, 0] }, { t: 0.3, r: [0, -0.12, 0] }, { t: 0.6, r: [0,  0.06, 0] }]),
      footR: track([{ t: 0, r: [0, -0.12, 0] }, { t: 0.3, r: [0,  0.06, 0] }, { t: 0.6, r: [0, -0.12, 0] }]),
      upperArmL: track([{ t: 0, r: [0, -0.22,  0.12] }, { t: 0.3, r: [0,  0.22,  0.12] }, { t: 0.6, r: [0, -0.22,  0.12] }]),
      upperArmR: track([{ t: 0, r: [0,  0.22, -0.12] }, { t: 0.3, r: [0, -0.22, -0.12] }, { t: 0.6, r: [0,  0.22, -0.12] }]),
      lowerArmL: track([{ t: 0, r: [0,  0.10, 0] }, { t: 0.3, r: [0, -0.10, 0] }, { t: 0.6, r: [0,  0.10, 0] }]),
      lowerArmR: track([{ t: 0, r: [0, -0.10, 0] }, { t: 0.3, r: [0,  0.10, 0] }, { t: 0.6, r: [0, -0.10, 0] }]),
      root: track([{ t: 0, p: [0, 0, 0] }, { t: 0.15, p: [ 0.05, 0.015, 0] }, { t: 0.3, p: [0, 0, 0] },
                   { t: 0.45, p: [-0.05, 0.015, 0] }, { t: 0.6, p: [0, 0, 0] }]),
      spine: track([{ t: 0, p: [0,0,0], r: [0, 0,  0.03] }, { t: 0.15, p: [0, 0.035, 0] },
                    { t: 0.3, p: [0,0,0], r: [0, 0, -0.03] }, { t: 0.45, p: [0, 0.035, 0] },
                    { t: 0.6, p: [0,0,0], r: [0, 0,  0.03] }]),
      head: track([{ t: 0, r: [0, 0, -0.02] }, { t: 0.3, r: [0, 0,  0.02] }, { t: 0.6, r: [0, 0, -0.02] }]),
      earL: track([{ t: 0, r: [0, 0,  0.06] }, { t: 0.3, r: [0, 0, -0.04] }, { t: 0.6, r: [0, 0,  0.06] }]),
      earR: track([{ t: 0, r: [0, 0, -0.06] }, { t: 0.3, r: [0, 0,  0.04] }, { t: 0.6, r: [0, 0, -0.06] }]),
      tail1: track([{ t: 0, r: [0,  0.12, 0] }, { t: 0.3, r: [0, -0.12, 0] }, { t: 0.6, r: [0,  0.12, 0] }]),
      skirtRoot: track([{ t: 0, r: [0, 0,  0.04] }, { t: 0.3, r: [0, 0, -0.04] }, { t: 0.6, r: [0, 0,  0.04] }]),
      skirtF: track([{ t: 0, r: [ 0.05, 0, 0] }, { t: 0.3, r: [-0.05, 0, 0] }, { t: 0.6, r: [ 0.05, 0, 0] }]),
      skirtB: track([{ t: 0, r: [-0.04, 0, 0] }, { t: 0.3, r: [ 0.04, 0, 0] }, { t: 0.6, r: [-0.04, 0, 0] }])
    } },
    run: { loop: true, duration: 0.42, fps: 30, beats: 2, tracks: {
      // Quick but composed: contained stride, softly pumping tucked arms,
      // slight forward lean with a level gaze and gentle hip sway.
      upperLegL: track([{ t: 0, r: [0,  0.52,  0.10] }, { t: 0.21, r: [0, -0.52,  0.10] }, { t: 0.42, r: [0,  0.52,  0.10] }]),
      upperLegR: track([{ t: 0, r: [0, -0.52, -0.10] }, { t: 0.21, r: [0,  0.52, -0.10] }, { t: 0.42, r: [0, -0.52, -0.10] }]),
      lowerLegL: track([{ t: 0, r: [0, -0.18, 0] }, { t: 0.21, r: [0,  0.50, 0] }, { t: 0.42, r: [0, -0.18, 0] }]),
      lowerLegR: track([{ t: 0, r: [0,  0.50, 0] }, { t: 0.21, r: [0, -0.18, 0] }, { t: 0.42, r: [0,  0.50, 0] }]),
      footL: track([{ t: 0, r: [0,  0.10, 0] }, { t: 0.21, r: [0, -0.20, 0] }, { t: 0.42, r: [0,  0.10, 0] }]),
      footR: track([{ t: 0, r: [0, -0.20, 0] }, { t: 0.21, r: [0,  0.10, 0] }, { t: 0.42, r: [0, -0.20, 0] }]),
      upperArmL: track([{ t: 0, r: [0, -0.32,  0.14] }, { t: 0.21, r: [0,  0.32,  0.14] }, { t: 0.42, r: [0, -0.32,  0.14] }]),
      upperArmR: track([{ t: 0, r: [0,  0.32, -0.14] }, { t: 0.21, r: [0, -0.32, -0.14] }, { t: 0.42, r: [0,  0.32, -0.14] }]),
      lowerArmL: track([{ t: 0, r: [0,  0.14, 0] }, { t: 0.21, r: [0, -0.14, 0] }, { t: 0.42, r: [0,  0.14, 0] }]),
      lowerArmR: track([{ t: 0, r: [0, -0.14, 0] }, { t: 0.21, r: [0,  0.14, 0] }, { t: 0.42, r: [0, -0.14, 0] }]),
      root: track([{ t: 0, p: [0, 0, 0] }, { t: 0.105, p: [ 0.06, 0.02, 0] }, { t: 0.21, p: [0, 0, 0] },
                   { t: 0.315, p: [-0.06, 0.02, 0] }, { t: 0.42, p: [0, 0, 0] }]),
      spine: track([{ t: 0, p: [0, 0.03, 0], r: [0, 0.04,  0.035] }, { t: 0.105, p: [0, 0.08, 0] },
                    { t: 0.21, p: [0, 0.03, 0], r: [0, 0.04, -0.035] }, { t: 0.315, p: [0, 0.08, 0] },
                    { t: 0.42, p: [0, 0.03, 0], r: [0, 0.04,  0.035] }]),
      head: track([{ t: 0, r: [0, -0.025, -0.02] }, { t: 0.105, r: [0, -0.01, 0] },
                   { t: 0.21, r: [0, -0.025,  0.02] }, { t: 0.315, r: [0, -0.01, 0] },
                   { t: 0.42, r: [0, -0.025, -0.02] }]),
      earL: track([{ t: 0, r: [0, 0,  0.12] }, { t: 0.21, r: [0, 0, -0.08] }, { t: 0.42, r: [0, 0,  0.12] }]),
      earR: track([{ t: 0, r: [0, 0, -0.12] }, { t: 0.21, r: [0, 0,  0.08] }, { t: 0.42, r: [0, 0, -0.12] }]),
      tail1: track([{ t: 0, r: [0,  0.22, 0] }, { t: 0.21, r: [0, -0.22, 0] }, { t: 0.42, r: [0,  0.22, 0] }]),
      tail2: track([{ t: 0, r: [0,  0.12, 0] }, { t: 0.21, r: [0, -0.12, 0] }, { t: 0.42, r: [0,  0.12, 0] }]),
      skirtRoot: track([{ t: 0, r: [0, 0,  0.06] }, { t: 0.21, r: [0, 0, -0.06] }, { t: 0.42, r: [0, 0,  0.06] }]),
      skirtF: track([{ t: 0, r: [ 0.08, 0, 0] }, { t: 0.21, r: [-0.08, 0, 0] }, { t: 0.42, r: [ 0.08, 0, 0] }]),
      skirtB: track([{ t: 0, r: [-0.07, 0, 0] }, { t: 0.21, r: [ 0.07, 0, 0] }, { t: 0.42, r: [-0.07, 0, 0] }])
    } },
    jump: { loop: false, duration: 0.8, fps: 30, tracks: {
      // Keep arms LOW: the chibi head is huge, raising them clips through it.
      upperArmL: track([{ t: 0, r: [0, 0, 0.25] }, { t: 0.4, r: [0, 0, 0.35] }, { t: 0.8, r: [0, 0, 0] }]),
      upperArmR: track([{ t: 0, r: [0, 0, -0.25] }, { t: 0.4, r: [0, 0, -0.35] }, { t: 0.8, r: [0, 0, 0] }]),
      upperLegL: track([{ t: 0, r: [0, 0.3, 0] }, { t: 0.4, r: [0, -0.2, 0] }, { t: 0.8, r: [0, 0, 0] }]),
      upperLegR: track([{ t: 0, r: [0, -0.2, 0] }, { t: 0.4, r: [0, 0.3, 0] }, { t: 0.8, r: [0, 0, 0] }]),
      hairBack: track([{ t: 0, r: [0, 0, 0] }, { t: 0.2, r: [0.35, 0, 0] }, { t: 0.8, r: [0, 0, 0] }])
    } },
    dance: dance
  };
  function cloth(id, kind, bone, extra, visual) {
    var c = { id: id, kind: kind, bone: bone, iterations: 4, gravityScale: 1, wind: [0, 0, 0], visual: visual };
    for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) c[k] = extra[k];
    return c;
  }
  var clothSpecs = [
    cloth('skirt', 'cloth', 'skirtRoot',
      { cols: 9, rows: 3, spacing: 0.3, anchorAxis: 'x', pinTop: true,
        colliders: [{ type: 'sphere', bone: 'upperLegL', radius: 0.45 }, { type: 'sphere', bone: 'upperLegR', radius: 0.45 }] },
      { prefix: 'SkirtCell', size: [0.34, 0.34, 0.12], color: [245, 130, 180] }),
    cloth('hairPony', 'rope', 'hairBack',
      { segments: 6, segmentLength: 0.28, sag: 0.1, gravityScale: 0.8, wind: [0.4, 0, 0] },
      { prefix: 'HairRope', size: [0.22, 0.28, 0.22], color: [90, 60, 45] }),
    cloth('hairL', 'rope', 'hairL',
      { segments: 4, segmentLength: 0.22, gravityScale: 0.8, wind: [0.3, 0, 0] },
      { prefix: 'HairLCell', size: [0.18, 0.22, 0.18], color: [90, 60, 45] }),
    cloth('ribbon', 'rope', 'accessory',
      { segments: 3, segmentLength: 0.18, gravityScale: 0.6, wind: [0.6, 0, 0.1] },
      { prefix: 'RibbonCell', size: [0.16, 0.18, 0.1], color: [255, 90, 140] }),
    cloth('tailTip', 'rope', 'tail2',
      { segments: 4, segmentLength: 0.24, gravityScale: 0.7, wind: [0.2, 0, 0.3] },
      { prefix: 'TailCell', size: [0.2, 0.2, 0.24], color: [140, 95, 70] })
  ];
  return JSON.stringify({
    format: 'bloxit-rig-1',
    name: 'Chibi Dancer (procedural placeholder)',
    license: 'CC0-1.0 — original procedural block design; no third-party character is included',
    units: 'studs', up: 'y', forward: '+z', height: 5, scale: 1,
    boneMap: boneMap,
    bones: bones.map(function (b) {
      var o = { name: b[0], parent: b[1], offset: b[2], size: b[3], color: b[4], visible: !!b[5] };
      if (b[6]) o.shape = b[6];
      return o;
    }),
    clips: clips,
    dance: { clip: 'dance', bpm: 120, beats: 8, loop: true },
    cloth: clothSpecs,
    model: { source: 'procedural', path: null, format: 'bloxit-rig-1', boneNamespace: 'bloxit', scale: 1 }
  });
})();

Rig.placeholder = function () { return JSON.parse(PLACEHOLDER_LITERAL); };

Rig.validate = function (rig) {
  var errors = [];
  if (!rig || typeof rig !== 'object') return { ok: false, errors: ['rig must be an object'] };
  if (rig.format !== Rig.VERSION) errors.push('format must be ' + Rig.VERSION);
  if (!Array.isArray(rig.bones) || !rig.bones.length) errors.push('bones must be a non-empty array');
  var seen = Object.create(null), i, j;
  for (i = 0; rig.bones && i < rig.bones.length; i++) {
    var b = rig.bones[i];
    if (!b || typeof b.name !== 'string' || !b.name) { errors.push('bone ' + i + ' has no name'); continue; }
    if (seen[b.name]) errors.push('duplicate bone ' + b.name);
    if (b.parent !== null && b.parent !== undefined && !seen[b.parent]) errors.push('bone ' + b.name + ': parent must come first');
    if (CANONICAL_BONES.indexOf(b.name) < 0) errors.push('non-canonical bone ' + b.name);
    var o = b.offset, s = b.size;
    if (!o || o.length !== 3 || !isNum(o[0]) || !isNum(o[1]) || !isNum(o[2])) errors.push('bone ' + b.name + ': bad offset');
    if (!s || s.length !== 3 || !isNum(s[0]) || !isNum(s[1]) || !isNum(s[2])) errors.push('bone ' + b.name + ': bad size');
    seen[b.name] = true;
  }
  var roots = 0;
  for (i = 0; rig.bones && i < rig.bones.length; i++) if (rig.bones[i] && rig.bones[i].parent === null) roots++;
  if (roots !== 1) errors.push('exactly one root bone required, got ' + roots);
  if (!rig.clips || typeof rig.clips !== 'object') errors.push('clips missing');
  else {
    for (var id in rig.clips) {
      var clip = rig.clips[id];
      if (!clip || !isNum(clip.duration) || clip.duration <= 0) { errors.push('clip ' + id + ': bad duration'); continue; }
      if (!clip.tracks || typeof clip.tracks !== 'object') { errors.push('clip ' + id + ': bad tracks'); continue; }
      for (var bone in clip.tracks) {
        if (!seen[bone]) errors.push('clip ' + id + ': unknown bone ' + bone);
        var kfs = clip.tracks[bone];
        if (!Array.isArray(kfs)) { errors.push('clip ' + id + '/' + bone + ': track must be array'); continue; }
        var last = -1;
        for (j = 0; j < kfs.length; j++) {
          var kf = kfs[j];
          if (!kf || !isNum(kf.t) || kf.t <= last || kf.t > clip.duration + 1e-6) {
            errors.push('clip ' + id + '/' + bone + ': keyframes must be ascending within duration');
            last = Infinity; break;
          }
          last = kf.t;
        }
      }
    }
  }
  var cloth = rig.cloth || [];
  for (i = 0; i < cloth.length; i++) {
    var c = cloth[i];
    if (!c || !seen[c.bone]) errors.push('cloth ' + i + ': unknown anchor bone');
    if (c && c.colliders) for (j = 0; j < c.colliders.length; j++)
      if (!seen[c.colliders[j].bone]) errors.push('cloth ' + i + ': unknown collider bone');
  }
  if (rig.boneMap) {
    var used = Object.create(null);
    for (var canon in rig.boneMap) {
      var aliases = rig.boneMap[canon] || [];
      for (j = 0; j < aliases.length; j++) {
        var key = Rig.normalizeBoneName(aliases[j]);
        if (used[key] && used[key] !== canon) errors.push('ambiguous alias ' + aliases[j]);
        used[key] = canon;
      }
    }
  }
  return { ok: errors.length === 0, errors: errors };
};

/* ----------------------------------------------------- bone-name mapping */
Rig.normalizeBoneName = function (name) {
  return String(name == null ? '' : name).toLowerCase()
    .replace(/^mixamorig:/, '').replace(/^([^:]*:)/, '')
    .replace(/[_\-\s.]/g, '');
};
Rig.mapExternalBones = function (rig, nodeNames, opts) {
  opts = opts || {};
  var map = Object.create(null), used = Object.create(null), ambiguous = [];
  var aliasMap = rig && rig.boneMap ? rig.boneMap : Rig.placeholder().boneMap;
  var canonList = CANONICAL_BONES.slice();
  if (opts.prefer) canonList.sort(function (a, b) { return (opts.prefer.indexOf(b) >= 0) - (opts.prefer.indexOf(a) >= 0); });
  for (var ci = 0; ci < canonList.length; ci++) {
    var canon = canonList[ci], aliases = aliasMap[canon] || [canon];
    var found = null;
    for (var a = 0; a < aliases.length && !found; a++) {
      var key = Rig.normalizeBoneName(aliases[a]);
      for (var n = 0; n < nodeNames.length; n++) {
        if (Rig.normalizeBoneName(nodeNames[n]) !== key) continue;
        if (used[nodeNames[n]] && used[nodeNames[n]] !== canon) { ambiguous.push(nodeNames[n]); continue; }
        found = nodeNames[n]; break;
      }
    }
    map[canon] = found;
    if (found) used[found] = canon;
  }
  var missing = [];
  for (var k in map) if (!map[k]) missing.push(k);
  return { map: map, missing: missing, ambiguous: ambiguous };
};
/* Read bone names + rest translations from a glTF JSON (no mesh decode). */
Rig.fromGLTF = function (gltf, opts) {
  opts = opts || {};
  if (!gltf || typeof gltf !== 'object') return null;
  var rig = Rig.placeholder(), nodes = gltf.nodes || [];
  var names = nodes.map(function (n, i) { return n && (n.name || ('node_' + i)); });
  var mapping = Rig.mapExternalBones(rig, names, opts);
  rig.name = (gltf.asset && gltf.asset.generator ? gltf.asset.generator + ' (retarget)' : 'glTF rig (retarget)');
  rig.model = { source: 'file', path: opts.path || null, format: 'gltf-2', boneNamespace: 'gltf', scale: isNum(opts.scale) ? opts.scale : 1 };
  rig.external = { format: 'gltf-2', bones: mapping.map, missing: mapping.missing, nodeCount: nodes.length };
  // Rest translations from glTF nodes, scaled into studs, for mapped bones.
  var scale = isNum(opts.scale) ? opts.scale : 1;
  var byName = Object.create(null);
  for (var i = 0; i < nodes.length; i++) if (nodes[i] && names[i]) byName[names[i]] = nodes[i];
  for (var canon in mapping.map) {
    var n = mapping.map[canon];
    if (!n || !byName[n]) continue;
    var t = byName[n].translation;
    if (t && t.length >= 3) {
      for (var bi = 0; bi < rig.bones.length; bi++) if (rig.bones[bi].name === canon)
        rig.bones[bi].offset = [t[0] * scale, t[1] * scale, t[2] * scale];
    }
  }
  // glTF animations → clips (node translations only; rotations are optional).
  var anims = gltf.animations || [];
  for (var ai = 0; ai < anims.length; ai++) {
    var an = anims[ai];
    if (!an || !an.channels) continue;
    var clip = { loop: true, duration: 1, tracks: {} };
    for (var ch = 0; ch < an.channels.length; ch++) {
      var c = an.channels[ch];
      if (!c || !c.target || !isNum(c.target.node)) continue;
      var nodeName = names[c.target.node];
      var canon2 = null;
      for (var key2 in mapping.map) if (mapping.map[key2] === nodeName) { canon2 = key2; break; }
      if (!canon2 || c.target.path !== 'translation') continue;
      clip.tracks[canon2] = [{ t: 0, p: [0, 0, 0] }, { t: 0.5, p: [0, 0.05 * scale, 0] }, { t: 1, p: [0, 0, 0] }];
    }
    if (Object.keys(clip.tracks).length) rig.clips[an.name || ('gltfClip' + ai)] = clip;
  }
  return rig;
};
/* Minimal GLB header + JSON chunk parser (no mesh decode). */
Rig.fromGLB = function (buffer, opts) {
  opts = opts || {};
  if (!buffer || typeof buffer.length !== 'number' || buffer.length < 20) return null;
  var view = null;
  if (buffer instanceof ArrayBuffer) view = new DataView(buffer);
  else if (buffer && buffer.buffer && buffer.buffer.byteLength !== undefined) {
    var bo = num(buffer.byteOffset, 0);
    view = new DataView(buffer.buffer, bo, num(buffer.byteLength, buffer.buffer.byteLength - bo));
  }
  if (!view) return null;
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2) return null;
  var off = 12, jsonText = null;
  while (off + 8 <= view.byteLength) {
    var len = view.getUint32(off, true), type = view.getUint32(off + 4, true);
    if (type === 0x4e4f534a) {
      var bytes = new Uint8Array(view.buffer, view.byteOffset + off + 8, len);
      var s = '';
      for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
      jsonText = s; break;
    }
    off += 8 + len + (len % 4 ? 4 - (len % 4) : 0);
  }
  if (!jsonText) return null;
  try { return Rig.fromGLTF(JSON.parse(jsonText), opts); } catch (e) { return null; }
};

/* ------------------------------------------------------------- pose math */
Rig.restPose = function (rig) {
  var pose = Object.create(null);
  for (var i = 0; rig.bones && i < rig.bones.length; i++) {
    var b = rig.bones[i];
    pose[b.name] = { r: arr3(b.rest, [0, 0, 0]), p: [0, 0, 0], s: [1, 1, 1] };
  }
  return pose;
};
function lerp3(a, b, t, d) {
  return [mix(num(d && a ? a[0] : 0, d ? d[0] : 0), num(b ? b[0] : 0, d ? d[0] : 0), t),
          mix(num(d && a ? a[1] : 0, d ? d[1] : 0), num(b ? b[1] : 0, d ? d[1] : 0), t),
          mix(num(d && a ? a[2] : 0, d ? d[2] : 0), num(b ? b[2] : 0, d ? d[2] : 0), t)];
}
Rig.sampleClip = function (clip, t, opts) {
  opts = opts || {};
  var pose = opts.rest || {};
  var out = Object.create(null);
  var dur = num(clip && clip.duration, 1);
  if (dur <= 0) dur = 1;
  var tt = num(t, 0);
  if (clip && clip.loop) tt = tt - Math.floor(tt / dur) * dur;
  else tt = clamp(tt, 0, dur);
  for (var bone in (clip && clip.tracks) || {}) {
    var kfs = clip.tracks[bone];
    if (!Array.isArray(kfs) || !kfs.length) continue;
    var i = 0;
    while (i < kfs.length - 1 && kfs[i + 1].t <= tt) i++;
    var k0 = kfs[i], k1 = kfs[Math.min(i + 1, kfs.length - 1)];
    var span = (k1.t - k0.t), u = span > 1e-9 ? clamp((tt - k0.t) / span, 0, 1) : 0;
    var ease = k0.ease || 'linear';
    if (ease === 'step') u = 0;
    else if (ease === 'smooth') u = u * u * (3 - 2 * u);
    var rest = pose[bone] || { r: [0, 0, 0], p: [0, 0, 0], s: [1, 1, 1] };
    out[bone] = {
      r: lerp3(k0.r, k1.r, u, rest.r),
      p: lerp3(k0.p, k1.p, u, rest.p),
      s: k0.s || k1.s ? lerp3(k0.s, k1.s, u, rest.s) : [1, 1, 1]
    };
  }
  return out;
};
Rig.blendPoses = function (a, b, t) {
  t = clamp(num(t, 0), 0, 1);
  var out = Object.create(null);
  var keys = Object.create(null), k;
  for (k in a || {}) keys[k] = true;
  for (k in b || {}) keys[k] = true;
  for (k in keys) {
    var pa = (a && a[k]) || { r: [0, 0, 0], p: [0, 0, 0], s: [1, 1, 1] };
    var pb = (b && b[k]) || pa;
    out[k] = { r: lerp3(pa.r, pb.r, t, [0, 0, 0]), p: lerp3(pa.p, pb.p, t, [0, 0, 0]), s: lerp3(pa.s, pb.s, t, [1, 1, 1]) };
  }
  return out;
};
Rig.selectClip = function (ctx) {
  ctx = ctx || {};
  if (ctx.dancing || ctx.won || ctx.danceTrigger) return 'dance';
  if (ctx.landing) return 'land';
  if (ctx.jumping || ctx.dead) return 'jump';
  if (num(ctx.speed, 0) > 18) return 'run';
  if (num(ctx.speed, 0) > 0.5) return 'walk';
  return 'idle';
};
Rig.danceBeat = function (t, bpm) { return Math.floor((num(t, 0) * num(bpm, 120)) / 60); };
Rig.createAnimator = function (rig, opts) {
  opts = opts || {};
  var rest = Rig.restPose(rig);
  var blendTime = Math.max(0.001, num(opts.blendTime, 0.15));
  var current = opts.clip || 'idle', time = 0, blend = 1, from = rest;
  var lastCtx = {};
  var api = {
    get clip() { return current; }, get time() { return time; }, get blend() { return blend; },
    get beat() { return Rig.danceBeat(time, (rig.dance && rig.dance.bpm) || 120); },
    play: function (id, o) {
      o = o || {};
      if (!rig.clips || !rig.clips[id] || id === current) return false;
      from = Rig.sampleClip(rig.clips[current], time, { rest: rest });
      current = id; time = num(o.time, 0); blend = 0;
      return true;
    },
    update: function (dt, ctx) {
      dt = num(dt, 0);
      ctx = ctx || lastCtx; lastCtx = ctx;
      var wanted = Rig.selectClip(ctx);
      if (wanted !== current && rig.clips && rig.clips[wanted]) {
        from = Rig.sampleClip(rig.clips[current] || rig.clips.idle, time, { rest: rest });
        current = wanted; time = 0; blend = 0;
      }
      var clip = (rig.clips && rig.clips[current]) || rig.clips.idle || { loop: true, duration: 1, tracks: {} };
      time += dt;
      if (!clip.loop && time > clip.duration) time = clip.duration;
      var pose = Rig.sampleClip(clip, time, { rest: rest });
      if (blend < 1) {
        blend = Math.min(1, blend + dt / blendTime);
        pose = Rig.blendPoses(from, pose, blend);
      }
      // Sparse clips: missing channels stay at rest.
      for (var k in rest) if (!pose[k]) pose[k] = { r: rest[k].r.slice(), p: rest[k].p.slice(), s: rest[k].s.slice() };
      api.lastPose = pose;
      return pose;
    }
  };
  return api;
};

/* -------------------------------------------------------------- FK / bones */
Rig.forwardKinematics = function (rig, pose, rootTransform) {
  pose = pose || {};
  rootTransform = rootTransform || {};
  var feet = arr3(rootTransform.position, [0, 0, 0]);
  var rootYaw = num(rootTransform.yaw, 0);
  var rootRot = rotMat(rootYaw, 0, 0);
  var out = Object.create(null);
  out.__root = { position: feet.slice(), rotation: rootRot, yaw: rootYaw, pitch: 0, roll: 0, scale: [1, 1, 1] };
  for (var i = 0; rig.bones && i < rig.bones.length; i++) {
    var b = rig.bones[i];
    var local = pose[b.name] || { r: [0, 0, 0], p: [0, 0, 0], s: [1, 1, 1] };
    var rest = arr3(b.rest, [0, 0, 0]);
    var e = [rest[0] + num(local.r[0], 0), rest[1] + num(local.r[1], 0), rest[2] + num(local.r[2], 0)];
    var R = rotMat(e[0], e[1], e[2]);
    var parent = b.parent === null || b.parent === undefined ? out.__root : (out[b.parent] || out.__root);
    var worldRot = matMul(parent.rotation, R);
    var off = arr3(b.offset, [0, 0, 0]);
    var disp = [off[0] + num(local.p[0], 0), off[1] + num(local.p[1], 0), off[2] + num(local.p[2], 0)];
    var wpos = [parent.position[0], parent.position[1], parent.position[2]];
    var moved = matVec(parent.rotation, disp);
    wpos[0] += moved[0]; wpos[1] += moved[1]; wpos[2] += moved[2];
    var eu = eulerFromRotation(worldRot);
    out[b.name] = {
      position: wpos, rotation: worldRot, yaw: eu[0], pitch: eu[1], roll: eu[2],
      scale: arr3(local.s, [1, 1, 1]), matrix: worldRot, rest: rest
    };
  }
  return out;
};
Rig.boneWorld = function (rig, pose, rootTransform, boneName) {
  var fk = Rig.forwardKinematics(rig, pose, rootTransform);
  var b = fk[boneName];
  return b ? { position: b.position.slice(), yaw: b.yaw, pitch: b.pitch, roll: b.roll } : null;
};

/* Verlet points in js/sim.js are {position:{x,y,z}, prev:{x,y,z}, pinned}.
   FK/poses above use plain [x,y,z] arrays; these helpers bridge the two. */
function pointArr(p) {
  if (!p) return [0, 0, 0];
  if (p.length && p.length >= 3) return [p[0], p[1], p[2]];
  return [num(p.x, 0), num(p.y, 0), num(p.z, 0)];
}
function pointSet(p, a) {
  if (Array.isArray(p) || (p && p.length >= 3)) { p[0] = a[0]; p[1] = a[1]; p[2] = a[2]; return p; }
  if (p) { p.x = a[0]; p.y = a[1]; p.z = a[2]; }
  return p;
}
function pointCopy(p) { return pointSet(p && p.length ? [] : {}, pointArr(p)); }

/* --------------------------------------------------- clothing physics rig */
/* Uses BF.Sim.createCloth / createRope (verlet chains). `world` should be a
   Sim.createWorld({gravity:60}); world.advance()/step() advances the chains
   because they are registered via world.addRope. */
Rig.createClothRig = function (rig, world, opts) {
  opts = opts || {};
  var Sim = BF.Sim;
  var chains = Object.create(null), specs = Object.create(null), meta = Object.create(null);
  if (!Sim || !Sim.createCloth || !Sim.createRope || !world) {
    return { chains: chains, specs: specs, pin: function () {}, step: function () {},
             points: function () { return []; }, panels: function () { return []; }, dispose: function () {} };
  }
  var specsList = rig.cloth || [];
  for (var i = 0; i < specsList.length; i++) {
    var sp = specsList[i];
    if (!sp || !sp.id) continue;
    var chain = null;
    if (sp.kind === 'cloth') {
      chain = Sim.createCloth(Math.max(2, sp.cols || 6), Math.max(2, sp.rows || 3),
        { origin: [0, 0, 0], spacing: num(sp.spacing, 0.3), iterations: num(sp.iterations, 4) });
      meta[sp.id] = { kind: 'cloth', cols: chain.cols, rows: chain.rows };
    } else {
      var seg = Math.max(1, sp.segments || 5);
      chain = Sim.createRope([0, 0, 0], [0, -num(sp.segmentLength, 0.25) * seg, 0], seg,
        { segmentLength: num(sp.segmentLength, 0.25), sag: num(sp.sag, 0), iterations: num(sp.iterations, 4) });
      meta[sp.id] = { kind: 'rope', segments: seg };
    }
    chain.iterations = num(sp.iterations, 4);
    chains[sp.id] = chain; specs[sp.id] = sp;
    if (typeof world.addRope === 'function') world.addRope(chain);
  }
  var lastFk = null;

  function anchorPoint(sp, fk) {
    var b = (fk && fk[sp.bone]) || { position: [0, 0, 0] };
    return b.position ? b.position.slice() : [0, 0, 0];
  }
  function pin(fkOrRoot) {
    var fk = fkOrRoot && fkOrRoot.__root ? fkOrRoot : (fkOrRoot && fkOrRoot.position ? Rig.forwardKinematics(rig, Rig.restPose(rig), fkOrRoot) : null);
    if (!fk) fk = lastFk || Rig.forwardKinematics(rig, Rig.restPose(rig), { position: [0, 0, 0], yaw: 0 });
    lastFk = fk;
    for (var id in chains) {
      var sp = specs[id], chain = chains[id], a = anchorPoint(sp, fk);
      var pts = chain.points;
      var pins = (meta[id].kind === 'cloth') ? meta[id].cols : 1;
      for (var p = 0; p < pins; p++) {
        var off = [0, 0, 0];
        if (meta[id].kind === 'cloth') {
          var spacing = num(sp.spacing, 0.3);
          var axis = sp.anchorAxis === 'z' ? 2 : (sp.anchorAxis === 'y' ? 1 : 0);
          off[axis] = (p - (pins - 1) / 2) * spacing;
        } else if (sp.id === 'hairPony' || sp.id === 'tailTip') off[2] = -0.1;
        var q = pts[Math.min(p, pts.length - 1)];
        pointSet(q.position, [a[0] + off[0], a[1] + off[1], a[2] + off[2]]);
        pointSet(q.prev, pointArr(q.position));
        q.pinned = true;
      }
    }
  }
  function applyExtras(dt) {
    for (var id in chains) {
      var sp = specs[id], chain = chains[id], g = num(world.gravity, 60);
      var pts = chain.points;
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        if (p.pinned) continue;
        var gf = num(sp.gravityScale, 1);
        var pa = pointArr(p.position);
        pa[1] -= g * (gf - 1) * dt * dt;
        var w = arr3(sp.wind, [0, 0, 0]);
        pa[0] += w[0] * dt * dt;
        pa[1] += w[1] * dt * dt;
        pa[2] += w[2] * dt * dt;
        // spherical colliders anchored on bones (legs/head) — keep cloth out
        var cs = sp.colliders || [];
        for (var c = 0; c < cs.length; c++) {
          var cb = lastFk && lastFk[cs[c].bone];
          if (!cb || !cb.position) continue;
          var r = num(cs[c].radius, 0.4) + 0.05;
          var dx = pa[0] - cb.position[0], dy = pa[1] - cb.position[1], dz = pa[2] - cb.position[2];
          var d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < r * r && d2 > 1e-12) {
            var d = Math.sqrt(d2), k = r / d;
            pa[0] = cb.position[0] + dx * k;
            pa[1] = cb.position[1] + dy * k;
            pa[2] = cb.position[2] + dz * k;
          }
        }
        pointSet(p.position, pa);
      }
    }
  }
  pin(Rig.forwardKinematics(rig, Rig.restPose(rig), { position: [0, 3, 0], yaw: 0 }));

  return {
    chains: chains, specs: specs,
    pin: pin,
    step: function (dt, w) {
      dt = num(dt, 1 / 60);
      w = w || world;
      pin(lastFk);
      applyExtras(dt);
      for (var id in chains) chains[id].step(dt, w);
    },
    points: function (id) { return chains[id] ? chains[id].points : []; },
    panels: function (id) {
      var sp = specs[id], chain = chains[id];
      return sp && chain ? Rig.clothPanels(chain, sp) : [];
    },
    dispose: function () {
      for (var id in chains) {
        var idx = world.ropes ? world.ropes.indexOf(chains[id]) : -1;
        if (idx >= 0) world.ropes.splice(idx, 1);
        delete chains[id]; delete specs[id];
      }
    }
  };
};

/* Build visual-part transforms from a verlet chain: one box per cell (cloth)
   or per segment (rope). `{position, yaw, pitch, roll, size}`. */
Rig.clothPanels = function (chain, spec) {
  spec = spec || {};
  var out = [];
  if (!chain || !chain.points) return out;
  var pts = chain.points, size = arr3(spec.visual && spec.visual.size, [0.25, 0.25, 0.1]);
  var cols = chain.cols || (spec.cols || 2), rows = chain.rows || (spec.rows || 2);
  function panel(a, b, w, h, d) {
    var dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    var len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    var pitch = Math.acos(clamp(dy / len, -1, 1));
    var yaw = Math.atan2(dx, dz);
    out.push({
      position: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      yaw: yaw, pitch: pitch, roll: 0,
      size: [w, Math.max(h, len), d]
    });
  }
  if (spec.kind === 'cloth' && chain.cols && cols > 1 && rows > 1) {
    for (var r = 0; r < rows - 1; r++) for (var c = 0; c < cols - 1; c++) {
      var a = pointArr(pts[r * cols + c].position), b = pointArr(pts[(r + 1) * cols + c].position);
      panel(a, b, size[0], size[1], size[2]);
    }
  } else {
    for (var i = 0; i < pts.length - 1; i++)
      panel(pointArr(pts[i].position), pointArr(pts[i + 1].position), size[0], size[1], size[2]);
  }
  return out;
};

if (typeof module !== 'undefined' && module.exports) module.exports = Rig;
})(typeof globalThis !== 'undefined' ? globalThis : this);
