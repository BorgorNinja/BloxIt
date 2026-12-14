(function (global) {
'use strict';
/*
 * BloxIt WebAudio synth (js/audio.js → BF.Audio).
 *
 * No sound assets: every sound is synthesized from oscillators + filtered
 * noise. Load-time code touches NO AudioContext/DOM, so the module is
 * Node-safe and the preset/envelope math is headless-testable. Playback
 * starts only after a user gesture (unlock()); before that, plays are
 * silently dropped. Existing `Sound` instances play the preset named by
 * SoundId (falling back to Name, then 'pop' via the generic synth table).
 */
var BF = global.BF || (global.BF = {});
var Audio = BF.Audio || (BF.Audio = {});
Audio.VERSION = 'bloxit-audio-1';

function isNum(v) { return typeof v === 'number' && isFinite(v); }
function num(v, d) { return isNum(v) ? v : d; }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function clamp01(v) { return clamp(num(v, 0), 0, 1); }

/* Layer schema: {t offset, k:'noise'|'osc', w wave, f/f1 freq, ft type,
   ff/ff1 filter freq, q, g gain, a attack, d decay}. Pure data. */
function layer(o) { return o; }
var PRESETS = {
  pistol_shot: { aliases: ['shot', 'gun', 'bang'], volume: 0.90, pitch: 1, duration: 0.22, layers: [
    layer({ t: 0, k: 'noise', ft: 'lowpass', ff: 4500, ff1: 400, q: 0.7, g: 1.0, a: 0.001, d: 0.18 }),
    layer({ t: 0, k: 'noise', ft: 'bandpass', ff: 2800, q: 1.2, g: 0.65, a: 0.0005, d: 0.035 }),
    layer({ t: 0, k: 'osc', w: 'sine', f: 150, f1: 45, g: 0.85, a: 0.001, d: 0.16 })
  ]},
  dry_fire: { aliases: ['click', 'dryfire'], volume: 0.45, pitch: 1, duration: 0.06, layers: [
    layer({ t: 0, k: 'noise', ft: 'bandpass', ff: 4200, q: 2, g: 0.6, a: 0.0005, d: 0.03 }),
    layer({ t: 0, k: 'osc', w: 'triangle', f: 1500, f1: 700, g: 0.25, a: 0.001, d: 0.05 })
  ]},
  empty_click: { aliases: ['empty'], volume: 0.30, pitch: 1, duration: 0.05, layers: [
    layer({ t: 0, k: 'noise', ft: 'bandpass', ff: 1700, q: 3, g: 0.45, a: 0.0005, d: 0.025 }),
    layer({ t: 0, k: 'osc', w: 'triangle', f: 850, f1: 550, g: 0.18, a: 0.001, d: 0.04 })
  ]},
  mag_out: { aliases: ['magout'], volume: 0.35, pitch: 1, duration: 0.22, layers: [
    layer({ t: 0, k: 'noise', ft: 'highpass', ff: 1500, g: 0.35, a: 0.001, d: 0.04 }),
    layer({ t: 0.03, k: 'noise', ft: 'bandpass', ff: 700, ff1: 300, q: 1.5, g: 0.18, a: 0.005, d: 0.14 }),
    layer({ t: 0.17, k: 'noise', ft: 'bandpass', ff: 2500, q: 2, g: 0.25, a: 0.001, d: 0.03 })
  ]},
  mag_in: { aliases: ['magin'], volume: 0.45, pitch: 1, duration: 0.20, layers: [
    layer({ t: 0, k: 'noise', ft: 'bandpass', ff: 400, ff1: 900, q: 1, g: 0.20, a: 0.005, d: 0.10 }),
    layer({ t: 0.10, k: 'osc', w: 'sine', f: 220, f1: 90, g: 0.5, a: 0.001, d: 0.08 }),
    layer({ t: 0.10, k: 'noise', ft: 'lowpass', ff: 1200, g: 0.4, a: 0.001, d: 0.05 }),
    layer({ t: 0.12, k: 'noise', ft: 'bandpass', ff: 3000, q: 3, g: 0.4, a: 0.001, d: 0.03 })
  ]},
  slide_rack: { aliases: ['rack', 'slide'], volume: 0.55, pitch: 1, duration: 0.24, layers: [
    layer({ t: 0, k: 'noise', ft: 'bandpass', ff: 1800, q: 1, g: 0.5, a: 0.001, d: 0.06 }),
    layer({ t: 0, k: 'osc', w: 'square', f: 900, f1: 500, g: 0.18, a: 0.001, d: 0.05 }),
    layer({ t: 0.02, k: 'noise', ft: 'bandpass', ff: 1200, ff1: 2000, q: 1.5, g: 0.15, a: 0.005, d: 0.09 }),
    layer({ t: 0.14, k: 'noise', ft: 'bandpass', ff: 2400, q: 1.2, g: 0.7, a: 0.001, d: 0.05 }),
    layer({ t: 0.14, k: 'osc', w: 'sine', f: 300, f1: 120, g: 0.4, a: 0.001, d: 0.07 }),
    layer({ t: 0.14, k: 'osc', w: 'square', f: 1100, f1: 600, g: 0.15, a: 0.001, d: 0.04 })
  ]},
  pop: { aliases: ['blip'], volume: 0.5, pitch: 1, duration: 0.09, layers: [
    layer({ t: 0, k: 'osc', w: 'sine', f: 520, f1: 880, g: 0.6, a: 0.003, d: 0.07 })
  ]},
  coin: { aliases: ['pickup', 'gem'], volume: 0.5, pitch: 1, duration: 0.20, layers: [
    layer({ t: 0, k: 'osc', w: 'square', f: 988, g: 0.3, a: 0.002, d: 0.07 }),
    layer({ t: 0.07, k: 'osc', w: 'square', f: 1319, g: 0.3, a: 0.002, d: 0.13 })
  ]},
  jump: { aliases: ['boing'], volume: 0.5, pitch: 1, duration: 0.18, layers: [
    layer({ t: 0, k: 'osc', w: 'triangle', f: 300, f1: 760, g: 0.5, a: 0.005, d: 0.16 })
  ]},
  hurt: { aliases: ['ouch'], volume: 0.5, pitch: 1, duration: 0.24, layers: [
    layer({ t: 0, k: 'osc', w: 'sawtooth', f: 320, f1: 110, g: 0.45, a: 0.003, d: 0.20 })
  ]},
  win: { aliases: ['victory'], volume: 0.5, pitch: 1, duration: 0.70, layers: [
    layer({ t: 0, k: 'osc', w: 'triangle', f: 523, g: 0.4, a: 0.005, d: 0.14 }),
    layer({ t: 0.12, k: 'osc', w: 'triangle', f: 659, g: 0.4, a: 0.005, d: 0.14 }),
    layer({ t: 0.24, k: 'osc', w: 'triangle', f: 784, g: 0.4, a: 0.005, d: 0.14 }),
    layer({ t: 0.38, k: 'osc', w: 'triangle', f: 1047, g: 0.45, a: 0.005, d: 0.30 })
  ]},
  land: { aliases: ['thud'], volume: 0.5, pitch: 1, duration: 0.14, layers: [
    layer({ t: 0, k: 'osc', w: 'sine', f: 180, f1: 70, g: 0.55, a: 0.002, d: 0.12 })
  ]}
};
Audio.PRESETS = PRESETS;
Audio.presetNames = function () { return Object.keys(PRESETS); };
Audio.resolve = function (id) {
  var s = String(id == null ? '' : id).trim().toLowerCase()
    .replace(/^bloxit:\/\/sfx\//, '').replace(/\.(mp3|ogg|wav)$/, '');
  if (PRESETS[s]) return s;
  for (var k in PRESETS) if ((PRESETS[k].aliases || []).indexOf(s) >= 0) return k;
  return '';
};
Audio.pitchRate = function (p) { return clamp(num(p, 1), 0.5, 2); };
Audio.plan = function (name, opts) {
  opts = opts || {};
  var key = Audio.resolve(name);
  if (!key) return null;
  var p = PRESETS[key];
  var pitch = isNum(opts.pitch) ? Audio.pitchRate(opts.pitch) : p.pitch;
  var vol = clamp01(isNum(opts.volume) ? opts.volume : p.volume / 0.9);
  var layers = p.layers.map(function (l) {
    var o = { k: l.k, t: l.t / pitch, g: clamp01(l.g * (isNum(opts.volume) ? opts.volume : p.volume)) };
    if (l.w) o.w = l.w;
    if (l.f) o.f = l.f * pitch;
    if (l.f1) o.f1 = l.f1 * pitch;
    if (l.ft) o.ft = l.ft;
    if (l.ff) o.ff = l.ff * pitch;
    if (l.ff1) o.ff1 = l.ff1 * pitch;
    if (l.q) o.q = l.q;
    o.a = l.a / pitch; o.d = l.d / pitch;
    return o;
  });
  return { name: key, pitch: pitch, volume: vol, duration: p.duration / pitch, layers: layers };
};

/* ------------------------------------------------------------ runtime */
var ctx = null, master = null, noiseBuf = null, unlockedFlag = false, volume = 0.8, muted = false;
Audio.setMasterVolume = function (v) { volume = clamp01(v); if (master && master.gain) master.gain.value = muted ? 0 : volume * 0.8; return volume; };
Audio.getMasterVolume = function () { return volume; };
Audio.setMuted = function (on) {
  muted = !!on;
  if (master && master.gain) master.gain.value = muted ? 0 : volume * 0.8;
  return muted;
};
Audio.isMuted = function () { return muted; };
Audio.unlock = function () {
  var g = typeof window !== 'undefined' ? window : global;
  var AC = g.AudioContext || g.webkitAudioContext;
  if (!AC) return false;
  try {
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : volume * 0.8;
      var comp = ctx.createDynamicsCompressor
        ? ctx.createDynamicsCompressor() : null;
      if (comp) {
        comp.threshold.value = -14; comp.knee.value = 20; comp.ratio.value = 10;
        comp.attack.value = 0.002; comp.release.value = 0.18;
        master.connect(comp); comp.connect(ctx.destination);
      } else master.connect(ctx.destination);
      var len = ctx.sampleRate || 44100;
      noiseBuf = ctx.createBuffer(1, len, len);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
    unlockedFlag = true;
    return true;
  } catch (e) { return false; }
};
Audio.isUnlocked = function () { return !!unlockedFlag; };
Audio.play = function (name, opts) {
  opts = opts || {};
  if (muted) return false;
  if (!ctx || ctx.state !== 'running') {
    if (!Audio.unlock()) return false;
    if (!ctx || ctx.state !== 'running') return false;
  }
  var plan = Audio.plan(name, opts);
  if (!plan) return false;
  var t0 = ctx.currentTime + 0.005;
  try {
    plan.layers.forEach(function (l) {
      var gn = ctx.createGain();
      gn.gain.setValueAtTime(0.0001, t0 + l.t);
      gn.gain.linearRampToValueAtTime(Math.max(0.0002, l.g), t0 + l.t + Math.max(0.001, l.a));
      gn.gain.exponentialRampToValueAtTime(0.001, t0 + l.t + l.a + l.d);
      gn.connect(master);
      if (l.k === 'noise') {
        var src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        src.loop = true;
        var flt = ctx.createBiquadFilter ? ctx.createBiquadFilter() : null;
        if (flt) {
          flt.type = l.ft || 'lowpass';
          flt.frequency.setValueAtTime(l.ff || 1000, t0 + l.t);
          if (l.ff1) flt.frequency.exponentialRampToValueAtTime(Math.max(20, l.ff1), t0 + l.t + l.d);
          flt.Q.value = l.q || 0.7;
          src.connect(flt); flt.connect(gn);
        } else src.connect(gn);
        src.start(t0 + l.t, Math.random() * 0.5);
        src.stop(t0 + l.t + l.a + l.d + 0.05);
      } else {
        var osc = ctx.createOscillator();
        osc.type = l.w || 'sine';
        osc.frequency.setValueAtTime(Math.max(20, l.f || 440), t0 + l.t);
        if (l.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, l.f1), t0 + l.t + l.d);
        osc.connect(gn);
        osc.start(t0 + l.t);
        osc.stop(t0 + l.t + l.a + l.d + 0.05);
      }
    });
  } catch (e) { return false; }
  return true;
};
Audio.stopAll = function () { /* fire-and-forget voices; master mute is instant */ return true; };
Audio.playInstance = function (inst) {
  if (!inst || inst.ClassName !== 'Sound') return false;
  var name = Audio.resolve(inst.SoundId || '') || Audio.resolve(inst.Name || '') || 'pop';
  var vol = clamp01(num(inst.Volume, 0.5));
  var pitch = isNum(inst.Pitch) ? inst.Pitch : 1;
  return Audio.play(name, { volume: vol, pitch: pitch });
};
Audio.scriptGlobal = function () {
  return Object.freeze({
    play: function (n) { return Audio.play(n); },
    music: function () { return false; },
    stop: function () { return Audio.stopAll(); },
    volume: function (v) { return v === undefined ? Audio.getMasterVolume() : Audio.setMasterVolume(v); },
    mute: function (b) { return b === undefined ? Audio.setMuted(!muted) : Audio.setMuted(b); }
  });
};
Audio.attach = function () { return unlockedFlag; };

/* Wire the existing Sound stub: Play() also synthesizes; keep core flags. */
if (BF.Instance && BF.Instance.prototype && typeof BF.Instance.prototype.Play === 'function'
    && !BF.Instance.prototype.Play._bloxitAudio) {
  var origPlay = BF.Instance.prototype.Play;
  var wrapped = function () { var r = origPlay.apply(this, arguments); try { Audio.playInstance(this); } catch (e) {} return r; };
  wrapped._bloxitAudio = true;
  BF.Instance.prototype.Play = wrapped;
  if (BF.Instance.prototype.play) BF.Instance.prototype.play = wrapped;
}
function unlockOnGesture() { Audio.unlock(); }
if (typeof global.addEventListener === 'function') {
  global.addEventListener('pointerdown', unlockOnGesture, true);
  global.addEventListener('keydown', unlockOnGesture, true);
  global.addEventListener('touchend', unlockOnGesture, true);
}

if (typeof module !== 'undefined' && module.exports) module.exports = Audio;
})(typeof globalThis !== 'undefined' ? globalThis : this);
