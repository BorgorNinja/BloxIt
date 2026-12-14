(function (global) {
'use strict';
/*
 * BloxIt PMX facial expressions (js/expression.js → BF.Expressions).
 *
 * MMD chibi models use UV-morph atlases: eyes, brows and mouth are separate
 * decal groups whose UVs are shifted into an atlas cell to pick a face.
 * This module maps an emotion name to a set of morph indices, chooses the
 * emotion from the character's state (idle / happy jump / excited run /
 * cry on falling / surprised on landing) and crossfades between them.
 *
 * DOM-free, headless-testable, no dependencies. js/model.js applies the
 * resulting weights through Models.buildUVDriver().
 */
var BF = global.BF || (global.BF = {});
var E = BF.Expressions || (BF.Expressions = {});
E.VERSION = 'bloxit-expression-1';

function isNum(v) { return typeof v === 'number' && isFinite(v); }
function num(v, d) { return isNum(v) ? v : d; }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

/* Ordered candidate morph names per emotion. Each group (eyes/brows/mouth)
   picks the FIRST name found in the asset, so this works across fan ports
   with slightly different morph naming. */
var TABLE = {
  neutral:   { eyes: ['Neutral', 'Blink'], brows: ['Neutral', 'Relief'], mouth: ['Neutral', 'Neutral2', 'Smile'] },
  happy:     { eyes: ['>_<', 'Blink2', 'Smile', 'Shocked'], brows: ['Relief', 'Sad2'], mouth: ['Smile', 'Smile2', 'Happy'] },
  excited:   { eyes: ['Star', 'O_O', 'Swirl'], brows: ['Relief', 'Amazed'], mouth: ['Smile2', 'Happy', 'AA'] },
  cry:       { eyes: ['Dissappoint', 'Blink', '>_<'], brows: ['Sad', 'Sad2', 'Anger'], mouth: ['Pain', 'AUGH', 'A', 'O'] },
  surprised: { eyes: ['Shocked', 'O_O'], brows: ['Amazed', 'Determined'], mouth: ['O', 'A', 'Triangle'] },
  angry:     { eyes: ['>_<', 'Left'], brows: ['Anger', 'Anger2', 'Determined'], mouth: ['AUGH', 'Pain', 'Err'] },
  sleepy:    { eyes: ['Blink', 'Blink2'], brows: ['Relief'], mouth: ['Neutral2', 'I2'] }
};
E.TABLE = TABLE;
E.names = function () { return Object.keys(TABLE); };

E.findMorph = function (asset, name) {
  var ms = (asset && asset.morphs) || [];
  var n = String(name == null ? '' : name).toLowerCase();
  for (var i = 0; i < ms.length; i++) {
    var m = ms[i];
    if (String(m.en || '').toLowerCase() === n || String(m.name || '').toLowerCase() === n) return i;
  }
  // loose contains-match for fan-port typos
  for (var j = 0; j < ms.length; j++) {
    var mm = ms[j];
    if (String(mm.en || mm.name || '').toLowerCase().indexOf(n) >= 0) return j;
  }
  return -1;
};
/* Resolve an emotion to a list of morph indices + blink override. */
E.morphs = function (asset, name) {
  var def = TABLE[name] || TABLE.neutral, out = [];
  ['eyes', 'brows', 'mouth'].forEach(function (group) {
    var cands = def[group] || [];
    for (var i = 0; i < cands.length; i++) {
      var idx = E.findMorph(asset, cands[i]);
      if (idx >= 0) { out.push({ group: group, index: idx, name: cands[i] }); return; }
    }
  });
  return out;
};

/* Pure emotion selection. `ctx`: {clip, speed, grounded, jumping, landing,
   dead, dancing, won, falling, y, lastY, fallTime}. */
E.pick = function (ctx) {
  ctx = ctx || {};
  if (ctx.dead || ctx.falling || ctx.fallTime > 0.55 || (isNum(ctx.y) && ctx.y < -1.5)) return 'cry';
  if (ctx.dancing || ctx.won) return 'excited';
  if (ctx.landing) return 'surprised';
  if (ctx.jumping || ctx.clip === 'jump' || ctx.clip === 'land') return 'happy';
  if (ctx.clip === 'run' || num(ctx.speed, 0) > 18) return 'excited';
  if (ctx.clip === 'walk' || num(ctx.speed, 0) > 0.5) return 'happy';
  return 'neutral';
};

/* Stateful crossfader → weights array for Models.buildUVDriver().apply(). */
E.create = function (asset, opts) {
  opts = opts || {};
  // 0 = instant snap (anime-style); >0 only when explicitly requested.
  var fade = Math.max(0, num(opts.fade, 0));
  var current = 'neutral', previous = 'neutral', t = 1;
  var api = {
    get name() { return current; },
    get blend() { return t; },
    set: function (name) {
      if (!TABLE[name]) return false;
      if (name === current) return true;
      previous = current; current = name; t = fade > 0 ? 0 : 1;
      return true;
    },
    update: function (dt, ctx) {
      dt = num(dt, 0);
      ctx = ctx || {};
      var want = E.pick(ctx);
      api.set(want);
      if (fade > 0 && t < 1) t = Math.min(1, t + dt / fade);
      else t = 1;
      return current;
    },
    weights: function () {
      var out = [];
      if (t < 1 && previous !== current) {
        E.morphs(asset, previous).forEach(function (m) { out.push({ index: m.index, weight: 1 - t }); });
      }
      E.morphs(asset, current).forEach(function (m) { out.push({ index: m.index, weight: t }); });
      // Blink overlay (a quick eye close) on top of the current expression.
      if (opts.blink !== false) {
        var blink = E.findMorph(asset, 'Blink');
        if (blink >= 0 && api._blink > 0) out.push({ index: blink, weight: api._blink });
      }
      return out;
    },
    _blink: 0,
    /* Periodic blink: call with the character's running clock. */
    tickBlink: function (time) {
      var phase = num(time, 0) % 4.3;
      api._blink = phase < 0.13 ? 1 : 0;
      return api._blink;
    },
    reset: function () { current = previous = 'neutral'; t = 1; api._blink = 0; }
  };
  return api;
};

if (typeof module !== 'undefined' && module.exports) module.exports = E;
})(typeof globalThis !== 'undefined' ? globalThis : this);
