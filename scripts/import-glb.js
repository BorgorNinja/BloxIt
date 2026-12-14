'use strict';
/*
 * BloxIt GLB/glTF importer for LOCAL, legally reusable prop models.
 * Zero npm dependencies (fs, path, TextDecoder). Emits a classic script
 * `assets/models/<name>.js` assigning BF.Models.<name> in the compact
 * `bloxit-model-1` array scheme used by js/model.js / js/viewmodel.js.
 *
 *   node scripts/import-glb.js --glb /path/pistol.glb \
 *        --out assets/models/pistol.js --name Pistol \
 *        --length 0.34 --forward +z --credit "..."
 *
 * The generated asset is GITIGNORED: never commit, package or release it.
 * Attribution/license are preserved in the asset header + metadata.
 */
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
function arg(n, d) { const i = args.indexOf('--' + n); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; }
const INPUT = arg('glb') || arg('gltf');
const OUT = arg('out', 'assets/models/pistol.js');
const NAME = arg('name', 'Pistol');
const LENGTH = Number(arg('length', 0.34)) || 0.34;
const FORWARD = arg('forward', '+z');
const CREDIT = arg('credit', '');
if (!INPUT) { console.error('[import-glb] --glb <file.glb|.gltf> required'); process.exit(2); }
if (!fs.existsSync(INPUT)) { console.error('[import-glb] not found: ' + INPUT); process.exit(1); }

let json = null, bin = null;
const raw = fs.readFileSync(INPUT);
if (raw.subarray(0, 4).toString('ascii') === 'glTF') {
  const version = raw.readUInt32LE(4), total = raw.readUInt32LE(8);
  if (version !== 2) throw new Error('GLB version ' + version + ' unsupported');
  let off = 12;
  while (off + 8 <= total && off + 8 <= raw.length) {
    const len = raw.readUInt32LE(off), type = raw.readUInt32LE(off + 4);
    const payload = raw.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(payload.toString('utf8').trim());
    else if (type === 0x004e4942) bin = Buffer.from(payload);
    off += 8 + len + (len % 4 ? 4 - (len % 4) : 0);
  }
} else {
  json = JSON.parse(raw.toString('utf8').trim());
  if (json.buffers && json.buffers[0] && json.buffers[0].uri) {
    const u = json.buffers[0].uri;
    if (/^data:/.test(u)) bin = Buffer.from(u.slice(u.indexOf(',') + 1), 'base64');
    else bin = fs.readFileSync(path.resolve(path.dirname(INPUT), u));
  }
}
if (!json || !bin) throw new Error('GLB/JSON+BIN could not be parsed');
console.log('[import-glb] ' + (json.asset && json.asset.copyright ? json.asset.copyright : '(no embedded credit)'));

const COMP = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2],
               5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function accessor(i) {
  const a = json.accessors[i];
  if (!a) return null;
  if (a.sparse) throw new Error('sparse accessors unsupported');
  const [Ctor, bytes] = COMP[a.componentType] || [];
  const n = NCOMP[a.type] || 1;
  if (!Ctor) throw new Error('componentType ' + a.componentType + ' unsupported');
  const v = json.bufferViews[a.bufferView];
  const stride = v.byteStride || n * bytes;
  const base = (v.byteOffset || 0) + (a.byteOffset || 0);
  const data = new Ctor(a.count * n);
  for (let k = 0; k < a.count; k++) {
    for (let c = 0; c < n; c++) {
      const at = base + k * stride + c * bytes;
      let val;
      if (bytes === 1) val = (Ctor === Int8Array) ? bin.readInt8(at) : bin.readUInt8(at);
      else if (bytes === 2) val = (Ctor === Int16Array) ? bin.readInt16LE(at) : bin.readUInt16LE(at);
      else if (bytes === 4) val = (Ctor === Uint32Array) ? bin.readUInt32LE(at) : bin.readFloatLE(at);
      data[k * n + c] = val;
    }
  }
  return data;
}
function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function nodeMatrix(node) {
  if (node.matrix) return new Float32Array(node.matrix);
  const t = node.translation || [0, 0, 0], q = node.rotation || [0, 0, 0, 1], s = node.scale || [1, 1, 1];
  const [x, y, z, w] = q;
  const xx = x*x, yy = y*y, zz = z*z, xy = x*y, xz = x*z, yz = y*z;
  const m = new Float32Array(16);
  m[0] = (1 - 2*(yy+zz))*s[0]; m[1] = (2*(xy+z*w))*s[0]; m[2] = (2*(xz-y*w))*s[0];
  m[4] = (2*(xy-z*w))*s[1]; m[5] = (1 - 2*(xx+zz))*s[1]; m[6] = (2*(yz+x*w))*s[1];
  m[8] = (2*(xz+y*w))*s[2]; m[9] = (2*(yz-x*w))*s[2]; m[10] = (1 - 2*(xx+yy))*s[2];
  m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; m[15] = 1;
  return m;
}
function xform(m, v) {
  return [m[0]*v[0] + m[4]*v[1] + m[8]*v[2] + m[12],
          m[1]*v[0] + m[5]*v[1] + m[9]*v[2] + m[13],
          m[2]*v[0] + m[6]*v[1] + m[10]*v[2] + m[14]];
}

const pos = [], norm = [], uv = [], idx = [], groups = [], parts = [], textures = [];
let matTextures = [];
(json.materials || []).forEach(function (m) {
  const b = m.pbrMetallicRoughness || {};
  matTextures.push(b.baseColorTexture ? b.baseColorTexture.index : -1);
});
function imageDataURI(i) {
  if (i < 0 || !json.images || !json.images[i]) return '';
  const im = json.images[i];
  if (im.uri) {
    if (/^data:/.test(im.uri)) return im.uri;
    const p = path.resolve(path.dirname(INPUT), im.uri);
    if (!fs.existsSync(p)) return '';
    const mime = /\.png$/i.test(p) ? 'image/png' : 'image/jpeg';
    return 'data:' + mime + ';base64,' + fs.readFileSync(p).toString('base64');
  }
  if (im.bufferView !== undefined) {
    const v = json.bufferViews[im.bufferView];
    const mime = im.mimeType || 'image/png';
    return 'data:' + mime + ';base64,' + bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength).toString('base64');
  }
  return '';
}
(json.textures || []).forEach(function (t) {
  const uri = imageDataURI(t.source);
  textures.push({ name: (json.images[t.source] && json.images[t.source].name) || ('tex' + t.source), dataURI: uri, width: 1, height: 1 });
});

const rootNodes = (json.scenes && json.scenes[json.scene || 0] && json.scenes[json.scene || 0].nodes) || [];
function visit(nodeIndex, parentMatrix) {
  const node = json.nodes[nodeIndex];
  if (!node) return;
  const m = mul(parentMatrix, nodeMatrix(node));
  if (node.mesh !== undefined) {
    const mesh = json.meshes[node.mesh];
    (mesh.primitives || []).forEach(function (prim) {
      const pAcc = accessor(prim.attributes.POSITION);
      if (!pAcc) return;
      const base = pos.length / 3;
      const vcount = pAcc.length / 3;
      const nAcc = prim.attributes.NORMAL !== undefined ? accessor(prim.attributes.NORMAL) : null;
      const uvAcc = prim.attributes.TEXCOORD_0 !== undefined ? accessor(prim.attributes.TEXCOORD_0) : null;
      for (let v = 0; v < vcount; v++) {
        const wp = xform(m, [pAcc[v*3], pAcc[v*3+1], pAcc[v*3+2]]);
        pos.push(wp[0], wp[1], wp[2]);
        if (nAcc) {
          const wn = xform(m, [nAcc[v*3], nAcc[v*3+1], nAcc[v*3+2]]);
          const l = Math.hypot(wn[0], wn[1], wn[2]) || 1;
          norm.push(wn[0]/l, wn[1]/l, wn[2]/l);
        } else norm.push(0, 1, 0);
        uv.push(uvAcc ? uvAcc[v*2] : 0, uvAcc ? 1 - uvAcc[v*2+1] : 0); // flipY baked
      }
      let indices = prim.indices !== undefined ? accessor(prim.indices) : null;
      const start = idx.length;
      if (indices) for (let k = 0; k < indices.length; k++) idx.push(base + indices[k]);
      else for (let k = 0; k < vcount; k++) idx.push(base + k);
      const mat = (json.materials || [])[prim.material] || {};
      const factor = (mat.pbrMetallicRoughness && mat.pbrMetallicRoughness.baseColorFactor) || [1,1,1,1];
      const tex = matTextures[prim.material] !== undefined ? matTextures[prim.material] : -1;
      groups.push({ kind: String(groups.length), name: node.name || mesh.name || 'part',
                    start: start, count: idx.length - start, tex: tex,
                    color: factor.slice(0, 3), opacity: factor[3] === undefined ? 1 : factor[3],
                    part: node.name || '' });
      parts.push({ name: node.name || mesh.name || 'part', start: start, count: idx.length - start });
    });
  }
  (node.children || []).forEach(function (c) { visit(c, m); });
}
const ID = new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]);
rootNodes.forEach(function (n) { visit(n, ID); });
if (!idx.length) throw new Error('no geometry found');

// Bake forward rotation into BloxIt space: yaw0 camera forward is -Z.
const theta = FORWARD === '+x' ? Math.PI / 2 : Math.PI;
const cs = Math.cos(theta), sn = Math.sin(theta);
const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < pos.length; i += 3) {
  const x = pos[i], y = pos[i+1], z = pos[i+2];
  pos[i] = cs*x + sn*z; pos[i+1] = y; pos[i+2] = -sn*x + cs*z;
  const nx = norm[i], nz = norm[i+2];
  norm[i] = cs*nx + sn*nz; norm[i+2] = -sn*nx + cs*nz;
  for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], pos[i+k]); max[k] = Math.max(max[k], pos[i+k]); }
}
const anchor = [
  (min[0] + max[0]) / 2,
  min[1] + (max[1] - min[1]) * 0.30,
  (min[2] + max[2]) / 2
];
const extentFwd = Math.max(1e-6, max[2] - min[2]);
const S = LENGTH / extentFwd;
for (let i = 0; i < pos.length; i += 3)
  for (let k = 0; k < 3; k++) pos[i+k] = S * (pos[i+k] - anchor[k]);
const bounds = { min: pos.slice(0,3), max: [S*(max[0]-anchor[0]), S*(max[1]-anchor[1]), S*(max[2]-anchor[2])] };
for (let k = 0; k < 3; k++) bounds.min[k] = S * (min[k] - anchor[k]);

function b64(typed) { return Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength).toString('base64'); }
const asset = {
  format: 'bloxit-model-1', name: NAME, kind: 'weapon',
  source: 'GLB local import (' + path.basename(INPUT) + ')',
  license: (json.asset && (json.asset.copyright || (json.asset.extras && json.asset.extras.license))) || 'see source',
  credits: CREDIT || (json.asset && json.asset.copyright) || '',
  units: 'studs', up: 'y', forward: '-z', length: LENGTH, scale: S,
  vertexCount: pos.length / 3, indexCount: idx.length,
  arrays: {
    pos: { type: 'f32', data: b64(new Float32Array(pos)) },
    norm: { type: 'f32', data: b64(new Float32Array(norm)) },
    uv: { type: 'f32', data: b64(new Float32Array(uv)) },
    idx: { type: 'u16', data: b64(new Uint16Array(idx)) }
  },
  groups: groups, parts: parts, textures: textures, bounds: bounds
};
if (asset.vertexCount > 65535) throw new Error('too many vertices for Uint16 indices');
const js = '/* GENERATED by scripts/import-glb.js — DO NOT COMMIT / DO NOT REDISTRIBUTE.\n' +
  ' * ' + asset.credits + '\n * ' + asset.license + '\n */\n' +
  '(function (g) {\n  var BF = g.BF || (g.BF = {});\n  BF.Models = BF.Models || {};\n' +
  '  BF.Models[' + JSON.stringify(NAME) + '] = ' + JSON.stringify(asset) + ';\n' +
  '})(typeof window !== "undefined" ? window : globalThis);\n';
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, js);
console.log('[import-glb] wrote ' + OUT + ' (' + (js.length / 1024).toFixed(0) + ' KB)');
console.log('[import-glb] verts=' + asset.vertexCount + ' indices=' + asset.indexCount +
  ' groups=' + groups.length + ' parts=' + parts.map(function (p) { return p.name; }).join(',') +
  ' textures=' + textures.filter(function (t) { return t.dataURI; }).length);
console.log('[import-glb] ' + asset.license);
