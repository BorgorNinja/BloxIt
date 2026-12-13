/*
 * BloxIt BF.Perf — low-overhead performance helpers for 4GB school laptops.
 *
 * Early-2010 tricks implemented here (and where the remaining pieces live):
 * - Sphere-approximate frustum culling: inView() (one dot product, no matrix work).
 * - Distance culling tuned to sit inside fog: tierForDistance()/visualTier() + fogHidesPop.
 * - Three visible LOD tiers (FULL/NEAR/MID) by radial segment count: segmentsFor()
 *   (FULL 24 / NEAR 14 / MID 8; Block/Wedge stay at 1 segment). Renderer swaps geometry.
 * - Shadow distance cutoff: shadowFor() — only FULL-tier parts inside shadowDistance cast.
 * - Chunk spatial hash broadphase: SpatialHash + ChunkGrid (32-stud cells by default).
 * - Physics sleep for resting unanchored parts + far-body timestep thinning: Sleep,
 *   PhysicsThrottle (classic era tricks; physics.js decides when to skip stepping).
 * - Time-sliced / amortised culling: applyToRenderer() processes <= cullPerFrame
 *   entries per call and rotates a cursor, spreading cost across frames.
 * - Dynamic resolution: DynamicRes adapts render scale from measured frame times.
 * - Pooled geometries/materials: renderer-owned (this module only supplies segment
 *   counts / tiers for the pool to key on). Low-res (128px) textures: renderer-owned.
 * - Fog pop masking: fogHidesPop flags that renderDistance sits within fog far plane,
 *   so MID->CULLED pops are hidden by fog (renderer owns the fog itself).
 * - Static/dynamic split: static parts live in ChunkGrid chunks; dynamic parts use
 *   visualTier() (never distance-culled early) and PhysicsThrottle/Sleep.
 * No DOM/THREE is required to load this file; renderer hooks are duck-typed/guarded.
 */
(function (global) {
  'use strict';
  var BF = global.BF || (global.BF = {});
  function isFin(v) { return typeof v === 'number' && isFinite(v); }
  function num(v, d) { return isFin(v) ? v : d; }
  function xyz(v) {
    if (!v) return null;
    if (Array.isArray(v)) return { x: num(v[0], 0), y: num(v[1], 0), z: num(v[2], 0) };
    if (isFin(v.x) || isFin(v.y) || isFin(v.z) || isFin(v.X) || isFin(v.Y) || isFin(v.Z)) return { x: num(v.x !== undefined ? v.x : v.X, 0), y: num(v.y !== undefined ? v.y : v.Y, 0), z: num(v.z !== undefined ? v.z : v.Z, 0) };
    if (typeof v.getX === 'function') { try { return { x: num(v.getX(), 0), y: num(v.getY(), 0), z: num(v.getZ(), 0) }; } catch (e) { return null; } }
    return null;
  }
  function getPos(o) {
    if (!o) return null;
    return xyz(o.Position) || xyz(o.position) || xyz(o.Pos) || xyz(o.pos) || xyz(o);
  }
  function dist3(a, b) { var dx = a.x - b.x, dy = (a.y || 0) - (b.y || 0), dz = a.z - b.z; return Math.sqrt(dx * dx + dy * dy + dz * dz); }
  function hashId(id) { var s = String(id === null || id === undefined ? '' : id), h = 5381; for (var i = 0; i < s.length; i++) h = (((h << 5) + h) + s.charCodeAt(i)) | 0; return Math.abs(h); }
  function zeroTierCounts() { return { '0': 0, '1': 0, '2': 0, '3': 0, FULL: 0, NEAR: 0, MID: 0, CULLED: 0 }; }
  var TIER_NAMES = ['FULL', 'NEAR', 'MID', 'CULLED'];
  function bumpTier(c, t) { c[String(t)] = (c[String(t)] || 0) + 1; c[TIER_NAMES[t]] = (c[TIER_NAMES[t]] || 0) + 1; }
  function tierNum(t) {
    if (typeof t === 'string') { var u = t.toUpperCase(); if (u in Perf.TIER) return Perf.TIER[u]; var n = parseInt(t, 10); return isFin(n) ? n : 1; }
    var x = Math.floor(num(t, 1)); return x < 0 ? 0 : (x > 3 ? 3 : x);
  }
  function zeroVelocity(part) {
    var v = part && (part.Velocity || part.velocity); if (!v) return;
    try {
      if ('x' in v || 'y' in v || 'z' in v) { v.x = 0; v.y = 0; v.z = 0; }
      else if (typeof v.set === 'function') v.set(0, 0, 0);
      else if (typeof v.copy === 'function' && typeof BF.Vector3 === 'function') v.copy(new BF.Vector3(0, 0, 0));
    } catch (e) { try { if (typeof v.set === 'function') v.set(0, 0, 0); } catch (e2) {} }
  }

  var DEFAULTS = {
    renderDistance: 260, lodNear: 45, lodMid: 110, shadowDistance: 70, chunkSize: 32,
    maxPixelRatio: 1.25, minRenderScale: 0.5, targetPixelRatio: 1, dynamicResolution: true,
    physicsSleep: true, frustumCull: true, timeSlicedCull: true, cullPerFrame: 200, fogHidesPop: true
  };
  var settings = {}; for (var dk in DEFAULTS) settings[dk] = DEFAULTS[dk];
  var NUM_KEYS = ['renderDistance', 'lodNear', 'lodMid', 'shadowDistance', 'chunkSize', 'maxPixelRatio', 'minRenderScale', 'targetPixelRatio', 'cullPerFrame'];
  var BOOL_KEYS = ['dynamicResolution', 'physicsSleep', 'frustumCull', 'timeSlicedCull', 'fogHidesPop'];

  var Perf = BF.Perf = {
    settings: settings,
    TIER: { FULL: 0, NEAR: 1, MID: 2, CULLED: 3 },
    _cullCursor: 0,
    configure: function (patch) {
      if (!patch || typeof patch !== 'object') return settings;
      for (var i = 0; i < NUM_KEYS.length; i++) {
        var k = NUM_KEYS[i];
        if (Object.prototype.hasOwnProperty.call(patch, k) && isFin(patch[k]) && patch[k] > 0) settings[k] = patch[k];
      }
      for (var j = 0; j < BOOL_KEYS.length; j++) if (Object.prototype.hasOwnProperty.call(patch, BOOL_KEYS[j])) settings[BOOL_KEYS[j]] = !!patch[BOOL_KEYS[j]];
      if (settings.cullPerFrame < 1) settings.cullPerFrame = 1;
      settings.cullPerFrame = Math.floor(settings.cullPerFrame);
      if (settings.minRenderScale > 1) settings.minRenderScale = 1;
      // Auto-clamp ordering by pushing higher tiers up: lodNear < lodMid < renderDistance.
      if (settings.lodMid <= settings.lodNear) settings.lodMid = settings.lodNear + 1;
      if (settings.renderDistance <= settings.lodMid) settings.renderDistance = settings.lodMid + 1;
      return settings;
    },
    resetSettings: function () {
      for (var k in DEFAULTS) settings[k] = DEFAULTS[k];
      Perf._cullCursor = 0; Perf.DynamicRes.reset(); Perf.Stats.reset(); Perf.Sleep._times.clear();
      return settings;
    },
    // Distance-only tier (dynamic parts still return CULLED beyond renderDistance here).
    tierForDistance: function (dist) {
      var d = Number(dist);
      if (isNaN(d)) return Perf.TIER.CULLED;
      if (d <= settings.lodNear) return Perf.TIER.FULL;
      if (d <= settings.lodMid) return Perf.TIER.NEAR;
      if (d <= settings.renderDistance) return Perf.TIER.MID;
      return Perf.TIER.CULLED;
    },
    // Visual tier: dynamic parts are never distance-culled before renderDistance*2 (min MID instead).
    visualTier: function (dist, isDynamic) {
      if (!isDynamic) return Perf.tierForDistance(dist);
      var d = Number(dist);
      if (isNaN(d)) return Perf.TIER.MID;
      if (d <= settings.lodNear) return Perf.TIER.FULL;
      if (d <= settings.lodMid) return Perf.TIER.NEAR;
      if (d <= settings.renderDistance * 2) return Perf.TIER.MID;
      return Perf.TIER.CULLED;
    },
    segmentsFor: function (shape, tier) {
      var s = shape;
      if (s && typeof s === 'object') s = s.Name || s.name || s.shape || s.type || '';
      s = String(s || '').toLowerCase();
      if (s.indexOf('ball') < 0 && s.indexOf('sphere') < 0 && s.indexOf('cylinder') < 0) return 1; // Block/Wedge/unknown
      var t = tierNum(tier);
      return t === 0 ? 24 : (t === 1 ? 14 : (t === 2 ? 8 : 0));
    },
    shadowFor: function (tier, dist) { return tierNum(tier) === Perf.TIER.FULL && Number(dist) <= settings.shadowDistance; },
    // Sphere/frustum approx: dot >= cosHalfFov - radius/dist. Behind camera fails unless sphere reaches camera.
    inView: function (origin, forward, pos, radius, cosHalfFov) {
      var o = getPos(origin), f = xyz(forward) || getPos(forward), p = getPos(pos);
      if (!o || !p) return true;
      var rad = isFin(radius) && radius > 0 ? radius : 0;
      var dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z;
      var dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist === 0 || dist < rad) return true;
      if (!f) return true;
      var fl = Math.sqrt(f.x * f.x + f.y * f.y + f.z * f.z);
      if (fl === 0) return true;
      var dot = (dx / dist) * (f.x / fl) + (dy / dist) * (f.y / fl) + (dz / dist) * (f.z / fl);
      var cos = isFin(cosHalfFov) ? cosHalfFov : 0;
      return dot >= cos - rad / dist;
    }
  };

  // ---- SpatialHash: XZ cell broadphase. cells: "cx,cz" -> Set(ids); _byId: id -> Set(cellKeys).
  function SpatialHash(cellSize) {
    if (!(this instanceof SpatialHash)) return new SpatialHash(cellSize);
    this.cellSize = (isFin(cellSize) && cellSize > 0) ? cellSize : settings.chunkSize;
    this.cells = new Map(); this._byId = new Map();
  }
  SpatialHash.prototype._coords = function (x, z) { return [Math.floor(num(x, 0) / this.cellSize), Math.floor(num(z, 0) / this.cellSize)]; };
  SpatialHash.prototype._key = function (cx, cz) { return cx + ',' + cz; };
  SpatialHash.prototype.insert = function (id, x, z) {
    if (id === null || id === undefined) return this;
    this.remove(id);
    var c = this._coords(x, z), key = this._key(c[0], c[1]);
    var set = this.cells.get(key); if (!set) { set = new Set(); this.cells.set(key, set); }
    set.add(id); this._byId.set(id, new Set([key]));
    return this;
  };
  SpatialHash.prototype.remove = function (id, x, z) {
    var removed = false, self = this;
    function drop(key) {
      var set = self.cells.get(key);
      if (set && set.delete(id)) { removed = true; if (set.size === 0) self.cells.delete(key); }
      var mine = self._byId.get(id);
      if (mine) { mine.delete(key); if (mine.size === 0) self._byId.delete(id); }
    }
    if (isFin(x) && isFin(z)) { var c = this._coords(x, z); drop(this._key(c[0], c[1])); }
    else if (this._byId.has(id)) { Array.from(this._byId.get(id)).forEach(drop); }
    return removed;
  };
  SpatialHash.prototype.clear = function () { this.cells.clear(); this._byId.clear(); return this; };
  SpatialHash.prototype.rebuild = function (entries) {
    this.clear();
    if (entries) for (var i = 0; i < entries.length; i++) {
      var e = entries[i]; if (!e) continue;
      var id = e.id !== undefined ? e.id : e._id;
      var p = getPos(e) || { x: 0, z: 0 };
      this.insert(id, p.x, p.z);
    }
    return this;
  };
  SpatialHash.prototype.queryBox = function (minX, maxX, minZ, maxZ) {
    var x1 = Math.min(num(minX, 0), num(maxX, 0)), x2 = Math.max(num(minX, 0), num(maxX, 0));
    var z1 = Math.min(num(minZ, 0), num(maxZ, 0)), z2 = Math.max(num(minZ, 0), num(maxZ, 0));
    var c1 = this._coords(x1, z1), c2 = this._coords(x2, z2), out = [], seen = new Set();
    for (var cx = c1[0]; cx <= c2[0]; cx++) for (var cz = c1[1]; cz <= c2[1]; cz++) {
      var set = this.cells.get(this._key(cx, cz)); if (!set) continue;
      set.forEach(function (id) { if (!seen.has(id)) { seen.add(id); out.push(id); } });
    }
    return out;
  };
  SpatialHash.prototype.queryRadius = function (x, z, r) { var rr = isFin(r) && r > 0 ? r : 0; return this.queryBox(num(x, 0) - rr, num(x, 0) + rr, num(z, 0) - rr, num(z, 0) + rr); };
  SpatialHash.prototype.count = function () { return this._byId.size; };
  Object.defineProperty(SpatialHash.prototype, 'size', { enumerable: true, configurable: true, get: function () { return this._byId.size; } });
  SpatialHash.create = function (cellSize) { return new SpatialHash(cellSize); }; Perf.SpatialHash = SpatialHash;

  // ---- ChunkGrid: static parts grouped into chunks (XZ cells); chunksNear feeds culling + nearby colliders.
  function ChunkGrid(cellSize) {
    if (!(this instanceof ChunkGrid)) return new ChunkGrid(cellSize);
    this.cellSize = (isFin(cellSize) && cellSize > 0) ? cellSize : settings.chunkSize;
    this._chunks = new Map(); this.chunks = this._chunks;
  }
  ChunkGrid.prototype.chunkCoords = function (x, z) {
    var cx = Math.floor(num(x, 0) / this.cellSize), cz = Math.floor(num(z, 0) / this.cellSize);
    var a = [cx, cz]; a.cx = cx; a.cz = cz; return a; // array + named props: both [cx,cz] and {cx,cz} callers work
  };
  ChunkGrid.prototype.chunkKeyFor = function (x, z) { var c = this.chunkCoords(x, z); return c[0] + ',' + c[1]; };
  ChunkGrid.prototype.rebuild = function (parts) {
    this._chunks.clear();
    if (parts && typeof parts.forEach === 'function') {
      var self = this;
      parts.forEach(function (part) {
        var p = getPos(part); if (!p || !part) return;
        var c = self.chunkCoords(p.x, p.z), key = c[0] + ',' + c[1];
        var ch = self._chunks.get(key);
        if (!ch) { ch = { key: key, cx: c[0], cz: c[1], center: { x: (c[0] + 0.5) * self.cellSize, y: 0, z: (c[1] + 0.5) * self.cellSize }, parts: [] }; self._chunks.set(key, ch); }
        ch.parts.push(part);
      });
    }
    return this;
  };
  ChunkGrid.prototype.getChunk = function (cx, cz) {
    if (typeof cx === 'string' && cz === undefined) return this._chunks.get(cx);
    if (Array.isArray(cx)) return this._chunks.get(cx[0] + ',' + cx[1]);
    if (cx && typeof cx === 'object') return this._chunks.get((cx.cx || 0) + ',' + (cx.cz || 0));
    return this._chunks.get(cx + ',' + cz);
  };
  ChunkGrid.prototype.chunksNear = function (pos, radiusStuds) {
    var p = getPos(pos) || { x: 0, y: 0, z: 0 }, r = isFin(radiusStuds) && radiusStuds > 0 ? radiusStuds : 0;
    var c1 = this.chunkCoords(p.x - r, p.z - r), c2 = this.chunkCoords(p.x + r, p.z + r), chunks = [];
    for (var cx = c1[0]; cx <= c2[0]; cx++) for (var cz = c1[1]; cz <= c2[1]; cz++) {
      var ch = this._chunks.get(cx + ',' + cz); if (!ch) continue;
      var dx = ch.center.x - p.x, dz = ch.center.z - p.z;
      chunks.push({ key: ch.key, cx: ch.cx, cz: ch.cz, center: ch.center, parts: ch.parts, distance: Math.sqrt(dx * dx + dz * dz) });
    }
    chunks.sort(function (a, b) { return a.distance - b.distance; });
    var parts = []; chunks.forEach(function (c) { c.parts.forEach(function (pt) { parts.push(pt); }); });
    return { chunks: chunks, parts: parts };
  };
  ChunkGrid.prototype.partsNear = function (pos, radiusStuds) { return this.chunksNear(pos, radiusStuds).parts; };
  ChunkGrid.prototype.clear = function () { this._chunks.clear(); return this; };
  ChunkGrid.prototype.count = function () { return this._chunks.size; };
  Object.defineProperty(ChunkGrid.prototype, 'size', { enumerable: true, configurable: true, get: function () { return this._chunks.size; } });
  ChunkGrid.create = function (cellSize) { return new ChunkGrid(cellSize); }; Perf.ChunkGrid = ChunkGrid;

  // ---- DynamicRes: adjust once per 30 frames from accumulated frameMs (no wall clock; Node-testable).
  var DynamicRes = {
    scale: 1, _acc: 0, _frames: 0,
    update: function (frameMs) {
      this._acc += (isFin(frameMs) && frameMs > 0) ? frameMs : 0; this._frames++;
      if (!settings.dynamicResolution) { this._acc = 0; this._frames = 0; return this.scale; }
      if (this._frames < 30) return this.scale;
      var avg = this._acc / this._frames;
      if (avg > 19) this.scale *= 0.9; else if (avg < 13) this.scale *= 1.08;
      if (this.scale > 1) this.scale = 1;
      var min = settings.minRenderScale > 1 ? 1 : settings.minRenderScale;
      if (this.scale < min) this.scale = min;
      this._acc = 0; this._frames = 0;
      return this.scale;
    },
    reset: function () { this.scale = 1; this._acc = 0; this._frames = 0; return this.scale; }
  }; Perf.DynamicRes = DynamicRes;

  // ---- Sleep: unanchored resting parts accumulate still time; >=0.5s at speed<0.08 sleeps (velocity zeroed).
  var sleepTimes = new Map();
  var Sleep = {
    _times: sleepTimes, stillTime: sleepTimes,
    _key: function (part) {
      if (!part) return null;
      if (part._id !== undefined && part._id !== null) return part._id;
      if (part.id !== undefined && part.id !== null) return part.id;
      return part;
    },
    step: function (part, dt, speed) {
      if (!part) return false;
      var key = Sleep._key(part);
      if (!settings.physicsSleep || part.Anchored === true) { Sleep._times.delete(key); part._sleeping = false; return false; }
      var sp = speed;
      if (!isFin(sp)) { var v = xyz(part.Velocity || part.velocity); sp = v ? Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) : 0; }
      if (sp >= 0.08) { Sleep._times.delete(key); part._sleeping = false; return false; }
      var t = (Sleep._times.get(key) || 0) + ((isFin(dt) && dt > 0) ? dt : 0);
      Sleep._times.set(key, t);
      if (t >= 0.5) { part._sleeping = true; zeroVelocity(part); return true; }
      return !!part._sleeping;
    },
    wake: function (part) { if (!part) return false; Sleep._times.delete(Sleep._key(part)); part._sleeping = false; return false; },
    isSleeping: function (part) { return !!(part && part._sleeping); }
  };
  Sleep.update = Sleep.step; Perf.Sleep = Sleep;

  // ---- PhysicsThrottle: far bodies step every 2nd/4th frame, phase-staggered by a hash of the id.
  var PhysicsThrottle = {
    stepEveryForDistance: function (dist) {
      var d = Number(dist);
      if (d > settings.renderDistance) return 4;
      if (d > settings.lodMid) return 2;
      return 1;
    },
    shouldStep: function (objId, frameIndex, distToNearestPlayer) {
      var every = PhysicsThrottle.stepEveryForDistance(distToNearestPlayer);
      if (every <= 1) return true;
      var f = Math.floor(Number(frameIndex)); if (!isFin(f) || f < 0) f = 0;
      return ((hashId(objId) + f) % every) === 0;
    }
  }; Perf.PhysicsThrottle = PhysicsThrottle;

  // ---- Stats: EMA frame time (alpha 0.05); first sample seeds the EMA.
  var Stats = {
    frameMsEMA: 0, fps: 0, objects: 0, tierCounts: zeroTierCounts(), lastReport: null,
    noteFrame: function (ms) {
      if (!isFin(ms) || ms < 0) return this.fps;
      if (this.frameMsEMA === 0) this.frameMsEMA = ms; else this.frameMsEMA += 0.05 * (ms - this.frameMsEMA);
      this.fps = this.frameMsEMA > 0 ? 1000 / this.frameMsEMA : 0;
      return this.fps;
    },
    report: function () {
      var r = { fps: this.fps, frameMs: this.frameMsEMA, objects: this.objects || 0, tierCounts: Object.assign({}, this.tierCounts) };
      this.lastReport = r; return r;
    },
    reset: function () { this.frameMsEMA = 0; this.fps = 0; this.objects = 0; this.tierCounts = zeroTierCounts(); this.lastReport = null; }
  }; Perf.Stats = Stats;

  function collectionToEntries(c) {
    if (!c) return [];
    if (Array.isArray(c)) return c.slice();
    if (typeof Map !== 'undefined' && c instanceof Map) return Array.from(c.values());
    if (typeof Set !== 'undefined' && c instanceof Set) return Array.from(c.values());
    if (typeof c === 'object' && (c.mesh || c.instance || c.part)) return [c];
    if (typeof c === 'object') { var out = []; for (var k in c) if (Object.prototype.hasOwnProperty.call(c, k)) out.push(c[k]); return out; }
    return [];
  }
  function sliceRotate(list) {
    if (!settings.timeSlicedCull || list.length <= settings.cullPerFrame) { Perf._cullCursor = 0; return list.slice(); }
    var n = list.length, start = ((Perf._cullCursor % n) + n) % n, out = [];
    for (var i = 0; i < settings.cullPerFrame; i++) out.push(list[(start + i) % n]);
    Perf._cullCursor = (start + settings.cullPerFrame) % n;
    return out;
  }

  // Defensive, time-sliced culling/LOD over renderer._meshes (Map or plain object of {mesh,instance}).
  // Never throws: missing renderer/meshes yields zero counts; per-entry errors are swallowed.
  Perf.applyToRenderer = function (renderer, opts) {
    var counts = zeroTierCounts(), result = { processed: 0, visible: 0, culled: 0, tierCounts: counts };
    try {
      if (!renderer) return result;
      opts = opts || {};
      var meshes = null;
      try { meshes = renderer._meshes || renderer.meshes || renderer._meshMap || (typeof renderer.getMeshes === 'function' ? renderer.getMeshes() : null); } catch (e) { meshes = null; }
      if (!meshes) return result;
      var entries = null;
      if (opts.onlyEntries !== undefined && opts.onlyEntries !== null) entries = collectionToEntries(opts.onlyEntries);
      else if (Array.isArray(meshes)) { Stats.objects = meshes.length; entries = sliceRotate(meshes.slice()); }
      else {
        var isMap = (typeof Map !== 'undefined' && meshes instanceof Map);
        var size = isMap ? meshes.size : Object.keys(meshes).length;
        Stats.objects = size;
        var keys;
        if (Array.isArray(renderer._perfKeys) && renderer._perfKeys.length === size) keys = renderer._perfKeys;
        else { keys = isMap ? Array.from(meshes.keys()) : Object.keys(meshes); try { renderer._perfKeys = keys; } catch (e) {} }
        entries = sliceRotate(keys).map(function (k) { try { return isMap ? meshes.get(k) : meshes[k]; } catch (e) { return null; } });
      }
      var camPos = getPos(opts.cameraPos) || getPos(opts.cameraPosition) || getPos(renderer.camera && renderer.camera.position) || { x: 0, y: 0, z: 0 };
      var fwd = xyz(opts.forward || opts.cameraForward || opts.direction);
      var haveFwd = !!(fwd && (fwd.x || fwd.y || fwd.z));
      var cosHalf = opts.cosHalfFov;
      if (!isFin(cosHalf) && isFin(opts.fov)) cosHalf = Math.cos(opts.fov * Math.PI / 360);
      var haveCos = isFin(cosHalf);
      for (var i = 0; i < entries.length; i++) {
        result.processed++;
        try {
          var entry = entries[i];
          if (!entry) { result.culled++; bumpTier(counts, 3); continue; }
          var inst = entry.instance || entry.part;
          var mesh = entry.mesh || entry.object || entry.model || ((entry.isMesh || entry.visible !== undefined) ? entry : null);
          if (!inst || inst._destroyed || inst._runtime) {
            if (mesh) { try { mesh.visible = false; mesh.castShadow = false; } catch (e) {} }
            try { entry.tier = 3; } catch (e) {}
            result.culled++; bumpTier(counts, 3); continue;
          }
          var p = getPos(inst), dist = p ? dist3(camPos, p) : 0;
          var tier = Perf.tierForDistance(dist, inst.Anchored === false), finalTier = tier;
          var sz = xyz(inst.Size) || xyz(inst.size), radius = 1;
          if (sz) { var sl = Math.sqrt(sz.x * sz.x + sz.y * sz.y + sz.z * sz.z); if (sl > 0) radius = sl / 2; }
          var frustumCulled = !!(settings.frustumCull && tier >= Perf.TIER.MID && haveFwd && haveCos && p && !Perf.inView(camPos, fwd, p, radius, cosHalf));
          if (frustumCulled || tier >= Perf.TIER.CULLED) {
            finalTier = Perf.TIER.CULLED; result.culled++;
            if (mesh) { try { mesh.visible = false; mesh.castShadow = false; } catch (e) {} }
          } else {
            if (mesh) { try { mesh.visible = true; } catch (e) {} }
            result.visible++;
            if (mesh) {
              try {
                if (entry._castShadowWanted === undefined || inst.CastShadow !== undefined) entry._castShadowWanted = (inst.CastShadow !== undefined ? !!inst.CastShadow : !!mesh.castShadow);
                mesh.castShadow = Perf.shadowFor(finalTier, dist) && entry._castShadowWanted && (inst.Transparency === undefined || inst.Transparency < 0.5);
              } catch (e) {}
            }
          }
          bumpTier(counts, finalTier);
          try { entry.tier = finalTier; entry._culledFrustum = frustumCulled; } catch (e) {}
          if (typeof renderer.setTierLOD === 'function') { try { renderer.setTierLOD(entry, finalTier); } catch (e) {} }
        } catch (e) { /* per-entry defensive: skip bad entry, keep processing others */ }
      }
      Stats.tierCounts = counts;
      return result;
    } catch (e) { return result; }
  };

  // Dynamic-resolution pixel ratio: prefer setRenderScale(scale*target); else THREE-style setPixelRatio capped at maxPixelRatio.
  Perf.applyPixelRatio = function (rendererLike) {
    var scale = isFin(DynamicRes.scale) ? DynamicRes.scale : 1;
    try {
      if (!rendererLike) return scale * settings.targetPixelRatio;
      if (typeof rendererLike.setRenderScale === 'function') { var eff = scale * settings.targetPixelRatio; rendererLike.setRenderScale(eff); return eff; }
      var target = rendererLike.renderer || rendererLike;
      if (target && typeof target.setPixelRatio === 'function') {
        var dpr = 1;
        if (isFin(rendererLike.devicePixelRatio)) dpr = rendererLike.devicePixelRatio;
        else if (global && isFin(global.devicePixelRatio)) dpr = global.devicePixelRatio;
        else if (typeof window !== 'undefined' && isFin(window.devicePixelRatio)) dpr = window.devicePixelRatio;
        else if (typeof target.getPixelRatio === 'function') { try { dpr = target.getPixelRatio(); } catch (e) {} }
        if (!isFin(dpr) || dpr <= 0) dpr = 1;
        var pr = Math.min(dpr, settings.maxPixelRatio) * scale;
        target.setPixelRatio(pr); return pr;
      }
    } catch (e) {}
    return scale * settings.targetPixelRatio;
  };

  Perf.memoryReport = function () {
    var heap = null;
    try { if (typeof performance !== 'undefined' && performance && performance.memory && isFin(performance.memory.usedJSHeapSize)) heap = performance.memory.usedJSHeapSize / 1048576; } catch (e) {}
    return {
      heapUsedMB: heap, budgetMB: 512, withinBudget: heap === null ? null : (heap <= 512),
      note: 'Target machines: 4GB RAM school laptops, integrated GPUs; keep engine working set <=512MB.'
    };
  };

  BF.Perf = Perf;
  if (typeof module !== 'undefined' && module.exports) module.exports = BF;
})(typeof globalThis !== 'undefined' ? globalThis : this);
