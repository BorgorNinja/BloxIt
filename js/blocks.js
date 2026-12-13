/*
 * BloxIt blocks.js — kid Scratch-style block coding IDE.
 * Plain browser script (global BF), no imports, no THREE.
 * Pure APIs (BLOCK_DEFS / generateCode / presets) work in Node without DOM;
 * init() returns false when document is undefined.
 */
(function (global) {
  'use strict';

  var BF = global.BF || (global.BF = {});

  /* ---------------- block definitions ---------------- */
  var BLOCK_DEFS = [
    { type: 'start',   label: '▶ When game starts',        category: 'Events',  hat: true,  params: [] },
    { type: 'clicked', label: '👆 When clicked',           category: 'Events',  hat: true,  params: [] },
    { type: 'touched', label: '💥 When touched by player', category: 'Events',  hat: true,  params: [] },

    { type: 'forever', label: '♾️ Forever',                category: 'Control', loopStart: true, params: [] },
    { type: 'repeat',  label: '🔁 Repeat {times} times',   category: 'Control', loopStart: true, params: [{ key: 'times', label: 'times', kind: 'number', def: 3 }] },
    { type: 'endLoop', label: 'End',                       category: 'Control', params: [] },

    { type: 'wait',   label: '⏱️ Wait {sec} sec',          category: 'Motion', params: [{ key: 'sec',   label: 'sec',   kind: 'number', def: 0.5 }] },
    { type: 'move',   label: '↪️ Move X{Y} Z{}',           category: 'Motion', params: [
      { key: 'dx', label: 'X', kind: 'number', def: 0 },
      { key: 'dy', label: 'Y', kind: 'number', def: 2 },
      { key: 'dz', label: 'Z', kind: 'number', def: 0 }
    ] },
    { type: 'spin',   label: '🌀 Spin {deg}°',             category: 'Motion', params: [{ key: 'deg',   label: 'deg',   kind: 'number', def: 15 }] },
    { type: 'bounce', label: '🚀 Bounce! power {power}',  category: 'Motion', params: [{ key: 'power', label: 'power', kind: 'number', def: 45 }] },

    { type: 'say',      label: '💬 Say: {text}',           category: 'Looks', params: [{ key: 'text',   label: 'text',   kind: 'text',   def: 'Hello!' }] },
    { type: 'setColor', label: '🎨 Change colour',         category: 'Looks', params: [{ key: 'color',  label: 'colour', kind: 'color',  def: '#ff4040' }] },
    { type: 'grow',     label: '🔍 Grow ×{factor}',        category: 'Looks', params: [{ key: 'factor', label: 'factor', kind: 'number', def: 1.2 }] },

    { type: 'rainbow', label: '🌈 Rainbow colours', category: 'Fun', params: [] }
  ];

  var DEF_BY_TYPE = {};
  BLOCK_DEFS.forEach(function (d) { DEF_BY_TYPE[d.type] = d; });
  function defFor(type) { return DEF_BY_TYPE[type] || null; }

  /* ---------------- presets ---------------- */
  function blk(type, params) {
    var p = {};
    if (params) Object.keys(params).forEach(function (k) { p[k] = params[k]; });
    return { type: type, params: p };
  }
  function presets() {
    return [
      { name: 'Bouncy Block', blocks: [
        blk('touched'), blk('bounce', { power: 45 })
      ] },
      { name: 'Rainbow Spinner', blocks: [
        blk('start'), blk('forever'), blk('rainbow'), blk('spin', { deg: 10 }), blk('wait', { sec: 0.1 }), blk('endLoop')
      ] },
      { name: 'Party Click', blocks: [
        blk('clicked'), blk('say', { text: '🎉 Party time!' }), blk('bounce', { power: 35 })
      ] },
      { name: 'Moving Lift', blocks: [
        blk('start'), blk('forever'),
        blk('move', { dx: 0, dy: 0, dz: 4 }), blk('wait', { sec: 1 }),
        blk('move', { dx: 0, dy: 0, dz: -4 }), blk('wait', { sec: 1 }),
        blk('endLoop')
      ] }
    ];
  }

  /* ---------------- code generation (pure) ---------------- */
  function clampNum(v, lo, hi, dflt) {
    var n = Number(v);
    if (!isFinite(n)) n = dflt;
    return n < lo ? lo : (n > hi ? hi : n);
  }
  function fmt(n) { return String(n); }
  function sanitizeColor(value) {
    var s = String(value === undefined || value === null ? '' : value).replace(/^\s+|\s+$/g, '');
    var m = /^#?([0-9a-fA-F]{6})$/.exec(s);
    if (!m) return [255, 64, 64];
    var h = m[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function generateCode(blocks) {
    var list = Array.isArray(blocks) ? blocks : [];

    var wrapper = 'start';
    var foundHat = false;
    var i, b, def;
    for (i = 0; i < list.length; i++) {
      b = list[i];
      if (!b) continue;
      def = defFor(b.type);
      if (def && def.hat && !foundHat) { wrapper = b.type; foundHat = true; }
    }

    var bodyBlocks = [];
    var needsRainbow = false;
    for (i = 0; i < list.length; i++) {
      b = list[i];
      if (!b || !b.type) continue;
      def = defFor(b.type);
      if (def && def.hat) continue; /* hats: only the first picks the wrapper, all are excluded from body */
      bodyBlocks.push(b);
      if (b.type === 'rainbow') needsRainbow = true;
    }

    var lines = []; /* {depth, text} */
    function push(depth, text) { lines.push({ depth: depth, text: text }); }

    if (needsRainbow) {
      push(0, 'var __rainbow = [[255,80,80],[255,170,40],[255,230,60],[70,200,90],[60,140,255],[170,90,255]]; var __rainbowI = 0;');
    }

    var depth = 0;
    for (i = 0; i < bodyBlocks.length; i++) {
      b = bodyBlocks[i];
      var p = b.params || {};
      switch (b.type) {
        case 'forever':
          push(depth, 'while (true) {');
          depth++;
          push(depth, 'await wait(0.03);');
          break;
        case 'repeat': {
          var times = clampNum(p.times, 1, 100, 3);
          times = Math.trunc(times);
          if (!isFinite(times)) times = 3;
          push(depth, 'for (var __rep' + depth + ' = 0; __rep' + depth + ' < ' + times + '; __rep' + depth + '++) {');
          depth++;
          break;
        }
        case 'endLoop':
          if (depth > 0) { depth--; push(depth, '}'); }
          break;
        case 'wait': {
          var sec = clampNum(p.sec, 0, 30, 0.5);
          push(depth, 'await wait(' + fmt(sec) + ');');
          break;
        }
        case 'say': {
          var text = (p.text === undefined || p.text === null) ? 'Hello!' : String(p.text).slice(0, 120);
          push(depth, 'print(' + JSON.stringify(text) + ');');
          break;
        }
        case 'move': {
          var dx = clampNum(p.dx, -100, 100, 0);
          var dy = clampNum(p.dy, -100, 100, 2);
          var dz = clampNum(p.dz, -100, 100, 0);
          push(depth, 'part.Position = new Vector3(part.Position.x + (' + fmt(dx) + '), part.Position.y + (' + fmt(dy) + '), part.Position.z + (' + fmt(dz) + '));');
          break;
        }
        case 'spin': {
          var deg = clampNum(p.deg, -360, 360, 15);
          var rad = (deg * Math.PI / 180).toFixed(4);
          push(depth, 'var __cf = part.CFrame; part.CFrame = new CFrame(__cf.position.clone(), __cf.yaw + ' + rad + ', __cf.pitch, __cf.roll);');
          break;
        }
        case 'setColor': {
          var rgb = sanitizeColor(p.color === undefined ? '#ff4040' : p.color);
          push(depth, 'part.Color = Color3.fromRGB(' + rgb[0] + ', ' + rgb[1] + ', ' + rgb[2] + ');');
          break;
        }
        case 'grow': {
          var f = clampNum(p.factor, 0.1, 5, 1.2);
          push(depth, 'part.Size = new Vector3(Math.max(0.2, part.Size.x * ' + fmt(f) + '), Math.max(0.2, part.Size.y * ' + fmt(f) + '), Math.max(0.2, part.Size.z * ' + fmt(f) + '));');
          break;
        }
        case 'bounce': {
          var power = clampNum(p.power, 0, 120, 45);
          push(depth, 'part.Anchored = false; var __v = part.Velocity || new Vector3(0, 0, 0); part.Velocity = new Vector3(__v.x || 0, ' + fmt(power) + ', __v.z || 0);');
          break;
        }
        case 'rainbow':
          push(depth, 'var __rc = __rainbow[__rainbowI % __rainbow.length]; __rainbowI++; part.Color = Color3.fromRGB(__rc[0], __rc[1], __rc[2]);');
          break;
        default:
          /* unknown block types are ignored */
          break;
      }
    }

    if (lines.length === 0) push(0, "print('Add some blocks below! 🧱');");

    while (depth > 0) { depth--; push(depth, '}'); }

    var baseIndent = (wrapper === 'start') ? 1 : 2;
    function bodyLines() {
      var out = [];
      for (var j = 0; j < lines.length; j++) {
        var sp = '';
        for (var s = 0; s < (baseIndent + lines[j].depth) * 2; s++) sp += ' ';
        out.push(sp + lines[j].text);
      }
      return out;
    }

    var outLines = [
      '// Made with BloxIt Block Coding 🧱',
      'var part = script.Parent;',
      "if (!part || !part.Position) { print('[Blocks] Attach these blocks to a Part!'); }",
      'else {'
    ];
    if (wrapper === 'clicked') {
      outLines.push("  var det = part.FindFirstChild ? part.FindFirstChild('ClickDetector') : null;");
      outLines.push("  if (!det) { det = Instance.new('ClickDetector', part); }");
      outLines.push('  det.MouseClick.Connect(async function (player) {');
      outLines = outLines.concat(bodyLines());
      outLines.push('  });');
    } else if (wrapper === 'touched') {
      outLines.push('  part.Touched.Connect(async function (hit) {');
      outLines = outLines.concat(bodyLines());
      outLines.push('  });');
    } else {
      outLines = outLines.concat(bodyLines());
    }
    outLines.push('}');
    return outLines.join('\n');
  }

  /* ---------------- DOM UI ---------------- */
  var engineRef = null;
  var overlayEl = null;
  var refs = {};
  var stack = [];
  var openFlag = false;
  var lastCode = '';

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function cloneParamsFromDef(def) {
    var p = {};
    (def.params || []).forEach(function (pr) { p[pr.key] = pr.def; });
    return p;
  }
  function makeBlock(def) { return { type: def.type, params: cloneParamsFromDef(def) }; }
  function cloneBlock(b) {
    var p = {};
    if (b && b.params) Object.keys(b.params).forEach(function (k) { p[k] = b.params[k]; });
    return { type: b.type, params: p };
  }
  function formatLabel(def, params) {
    var label = def.label;
    if (!params) params = {};
    label = label.replace(/\{(\w*)\}/g, function (m, key) {
      if (params[key] !== undefined) return String(params[key]);
      if (key === 'Y' && params.dy !== undefined) return String(params.dy);
      if (key === '' && params.dz !== undefined) return String(params.dz);
      for (var i = 0; i < (def.params || []).length; i++) {
        if (def.params[i].key === key) return String(def.params[i].def);
      }
      return m;
    });
    return label;
  }
  function safeColorValue(v, dflt) {
    var s = String(v === undefined || v === null ? dflt : v);
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s : (dflt || '#ff4040');
  }

  function compileCheckCode(code) {
    try {
      if (BF.Scripts && typeof BF.Scripts.compileCheck === 'function') {
        var r = BF.Scripts.compileCheck(code);
        if (r && r.ok !== undefined) return r;
      }
      new Function('game', 'workspace', 'script', 'Instance', 'Vector3', 'CFrame', 'Color3', 'print', 'warn', 'wait', 'spawn', 'task', 'math',
        '"use strict";return (async function(){' + code + '})();');
      return { ok: true, error: null };
    } catch (err) {
      return { ok: false, error: err };
    }
  }

  function updateTargetLine() {
    if (!refs.targetEl) return;
    var txt = "🎯 No part selected — we'll make a MagicBlock part!";
    try {
      var sel = engineRef && engineRef.getSelected ? engineRef.getSelected() : null;
      if (sel && sel.IsA && sel.IsA('Part')) txt = '🎯 Attached to: ' + (sel.Name || 'Part');
    } catch (e) { /* keep default */ }
    refs.targetEl.textContent = txt;
  }

  function updatePreview() {
    lastCode = generateCode(stack);
    if (refs.codeEl) refs.codeEl.textContent = lastCode;
    if (refs.statusEl) {
      var check = compileCheckCode(lastCode);
      if (check.ok) {
        refs.statusEl.textContent = '✓ Code looks good!';
        refs.statusEl.className = 'bf-blocks-status bf-blocks-status-ok';
      } else {
        refs.statusEl.textContent = '✗ Oops: ' + (check.error && check.error.message ? check.error.message : 'check the blocks');
        refs.statusEl.className = 'bf-blocks-status bf-blocks-status-bad';
      }
    }
    updateTargetLine();
  }

  function renderStack() {
    if (!refs.stackEl) return;
    refs.stackEl.innerHTML = '';
    if (stack.length === 0) {
      refs.stackEl.appendChild(el('div', 'bf-blocks-empty', 'Click blocks on the left to add them here! 🧱'));
    }
    stack.forEach(function (block, idx) {
      var def = defFor(block.type) || { type: block.type, label: block.type, category: 'Fun', params: [] };
      var row = el('div', 'bf-blocks-row');
      row.setAttribute('data-cat', def.category);
      if (def.hat) row.className += ' bf-blocks-row-hat';

      var main = el('div', 'bf-blocks-row-main');
      var labelEl = el('span', 'bf-blocks-row-label', formatLabel(def, block.params));
      main.appendChild(labelEl);

      (def.params || []).forEach(function (pr) {
        var wrap = el('label', 'bf-blocks-param');
        wrap.appendChild(el('span', 'bf-blocks-param-label', pr.label + ': '));
        var input = document.createElement('input');
        input.type = pr.kind;
        input.className = 'bf-blocks-param-input bf-blocks-param-' + pr.kind;
        input.setAttribute('data-key', pr.key);
        input.id = 'bfblocks-param-' + block.type + '-' + idx + '-' + pr.key;
        if (pr.kind === 'number') {
          input.setAttribute('step', 'any');
          input.value = (block.params[pr.key] !== undefined ? block.params[pr.key] : pr.def);
        } else if (pr.kind === 'color') {
          input.value = safeColorValue(block.params[pr.key], pr.def);
        } else {
          input.value = (block.params[pr.key] !== undefined ? block.params[pr.key] : pr.def);
        }
        var onInput = function () {
          var v = input.value;
          if (pr.kind === 'number') {
            var n = parseFloat(v);
            block.params[pr.key] = isFinite(n) ? n : v;
          } else {
            block.params[pr.key] = v;
          }
          labelEl.textContent = formatLabel(def, block.params);
          updatePreview(); /* preview only — do NOT re-render (keeps focus) */
        };
        input.addEventListener('input', onInput);
        input.addEventListener('change', onInput);
        wrap.appendChild(input);
        main.appendChild(wrap);
      });
      row.appendChild(main);

      var btns = el('div', 'bf-blocks-row-btns');
      var up = el('button', 'bf-blocks-mini-btn', '↑');
      up.type = 'button'; up.title = 'Move up'; up.setAttribute('aria-label', 'Move block up');
      up.disabled = idx === 0;
      up.addEventListener('click', function () {
        if (idx <= 0) return;
        var t = stack[idx - 1]; stack[idx - 1] = stack[idx]; stack[idx] = t;
        renderStack(); updatePreview();
      });
      var down = el('button', 'bf-blocks-mini-btn', '↓');
      down.type = 'button'; down.title = 'Move down'; down.setAttribute('aria-label', 'Move block down');
      down.disabled = idx === stack.length - 1;
      down.addEventListener('click', function () {
        if (idx >= stack.length - 1) return;
        var t = stack[idx + 1]; stack[idx + 1] = stack[idx]; stack[idx] = t;
        renderStack(); updatePreview();
      });
      var del = el('button', 'bf-blocks-mini-btn bf-blocks-del-btn', '✕');
      del.type = 'button'; del.title = 'Delete block'; del.setAttribute('aria-label', 'Delete block');
      del.addEventListener('click', function () {
        stack.splice(idx, 1);
        renderStack(); updatePreview();
      });
      btns.appendChild(up); btns.appendChild(down); btns.appendChild(del);
      row.appendChild(btns);
      refs.stackEl.appendChild(row);
    });
  }

  function attachBlocks() {
    if (!engineRef || !BF.Instance || !engineRef.game || !engineRef.game.Workspace) return null;
    var code = generateCode(stack);
    var target = null;
    try { target = engineRef.getSelected ? engineRef.getSelected() : null; } catch (e) { target = null; }

    if (!(target && target.IsA && target.IsA('Part'))) {
      target = BF.Instance.new('Part', engineRef.game.Workspace);
      target.Name = 'MagicBlock';
      if (BF.Vector3) { try { target.Size = new BF.Vector3(4, 2, 4); } catch (e) {} }
      if (BF.Color3 && BF.Color3.fromRGB) { try { target.Color = BF.Color3.fromRGB(170, 80, 255); } catch (e) {} }
      try { target.Material = 'Neon'; } catch (e) {}
      try { target.Anchored = true; } catch (e) {}
      var px = 0, py = 4, pz = 0;
      try {
        var t = engineRef.renderer && engineRef.renderer.studioCam && engineRef.renderer.studioCam.target;
        if (t && isFinite(Number(t.x)) && isFinite(Number(t.y)) && isFinite(Number(t.z))) {
          px = Number(t.x); py = Number(t.y) + 4; pz = Number(t.z);
        }
      } catch (e) { /* fall back to 0,4,0 */ }
      if (BF.Vector3) { try { target.Position = new BF.Vector3(px, py, pz); } catch (e) {} }
    }

    var scriptInst = null;
    try {
      var kids = (target && typeof target.GetChildren === 'function') ? target.GetChildren() : [];
      for (var i = 0; i < kids.length; i++) {
        if (kids[i] && kids[i].ClassName === 'Script' && kids[i].Name === 'BlockScript') { scriptInst = kids[i]; break; }
      }
    } catch (e) { scriptInst = null; }
    if (!scriptInst) {
      scriptInst = BF.Instance.new('Script', target);
      scriptInst.Name = 'BlockScript';
    }
    scriptInst.Source = code;
    scriptInst.Disabled = false;

    try { if (engineRef.select) engineRef.select(target); } catch (e) {}
    try { if (engineRef.renderer && engineRef.renderer.sync) engineRef.renderer.sync(); } catch (e) {}
    try { if (engineRef.output) engineRef.output('info', '🧱 Blocks attached to ' + target.Name + ' — press ▶ Play!'); } catch (e) {}
    updateTargetLine();
    return target;
  }

  function attachAndPlay() {
    if (!engineRef) return;
    var wasPlaying = false;
    try { wasPlaying = !!(engineRef.isPlaying && engineRef.isPlaying()); } catch (e) { wasPlaying = false; }
    var t = attachBlocks();
    if (!t) return;
    closeBlocks();
    try {
      if (wasPlaying) {
        engineRef.stop();
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(function () { engineRef.play(); });
        } else {
          engineRef.play();
        }
      } else {
        engineRef.play();
      }
    } catch (e) {
      try { engineRef.output('error', 'Play failed: ' + (e && e.message)); } catch (e2) {}
    }
  }

  function onKeyDown(e) {
    if (!openFlag) return;
    if (!e || e.key !== 'Escape') return;
    var t = e.target;
    if (t) {
      var tag = (t.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return;
    }
    closeBlocks();
  }

  function init(engine) {
    if (typeof document === 'undefined') return false;
    engineRef = engine || engineRef;
    if (overlayEl) return true;

    overlayEl = el('div', 'bf-blocks-overlay');
    overlayEl.id = 'bfblocks-overlay';
    overlayEl.hidden = true;

    var panel = el('div', 'bf-blocks-panel');

    var header = el('div', 'bf-blocks-header');
    var titleWrap = el('div', 'bf-blocks-title-wrap');
    titleWrap.appendChild(el('div', 'bf-blocks-title', '🧱 Block Coding — no typing needed!'));
    refs.targetEl = el('div', 'bf-blocks-target', '');
    refs.targetEl.id = 'bfblocks-target';
    titleWrap.appendChild(refs.targetEl);
    header.appendChild(titleWrap);
    var closeBtn = el('button', 'bf-blocks-close-btn', '✕');
    closeBtn.type = 'button'; closeBtn.id = 'bfblocks-close';
    closeBtn.setAttribute('aria-label', 'Close block coding');
    closeBtn.addEventListener('click', closeBlocks);
    header.appendChild(closeBtn);
    panel.appendChild(header);

    var cols = el('div', 'bf-blocks-cols');

    /* left: palette */
    var paletteCol = el('div', 'bf-blocks-col bf-blocks-palette-col');
    refs.paletteEl = el('div', 'bf-blocks-palette');
    refs.paletteEl.id = 'bfblocks-palette';
    var cats = ['Events', 'Motion', 'Looks', 'Control', 'Fun'];
    cats.forEach(function (cat) {
      refs.paletteEl.appendChild(el('h3', 'bf-blocks-cat-title bf-blocks-cat-title-' + cat.toLowerCase(), cat));
      BLOCK_DEFS.forEach(function (def) {
        if (def.category !== cat) return;
        var palLabel = def.label.replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
        var b = el('button', 'bf-blocks-pal-btn', palLabel);
        b.type = 'button';
        b.setAttribute('data-cat', cat);
        b.setAttribute('data-type', def.type);
        b.addEventListener('click', function () {
          stack.push(makeBlock(def));
          renderStack(); updatePreview();
        });
        refs.paletteEl.appendChild(b);
      });
    });
    paletteCol.appendChild(refs.paletteEl);
    cols.appendChild(paletteCol);

    /* centre: stack */
    var stackCol = el('div', 'bf-blocks-col bf-blocks-stack-col');
    stackCol.appendChild(el('h3', 'bf-blocks-col-title', 'Your blocks 🧩'));
    refs.stackEl = el('div', 'bf-blocks-stack');
    refs.stackEl.id = 'bfblocks-stack';
    stackCol.appendChild(refs.stackEl);
    cols.appendChild(stackCol);

    /* right: presets + code + attach */
    var rightCol = el('div', 'bf-blocks-col bf-blocks-right-col');
    rightCol.appendChild(el('h3', 'bf-blocks-col-title', 'Ready-made magic ✨'));
    var presetRow = el('div', 'bf-blocks-preset-row');
    refs.presetSel = document.createElement('select');
    refs.presetSel.id = 'bfblocks-preset';
    refs.presetSel.className = 'bf-blocks-preset-select';
    presets().forEach(function (pr, i) {
      var opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = pr.name;
      refs.presetSel.appendChild(opt);
    });
    presetRow.appendChild(refs.presetSel);
    var loadBtn = el('button', 'bf-blocks-btn bf-blocks-load-btn', 'Load Preset');
    loadBtn.type = 'button'; loadBtn.id = 'bfblocks-loadPreset';
    loadBtn.addEventListener('click', function () {
      var list = presets();
      var pr = list[parseInt(refs.presetSel.value, 10) || 0];
      if (pr) stack = pr.blocks.map(cloneBlock);
      renderStack(); updatePreview();
    });
    presetRow.appendChild(loadBtn);
    rightCol.appendChild(presetRow);

    rightCol.appendChild(el('h3', 'bf-blocks-col-title', 'Your code 💻'));
    refs.codeEl = el('pre', 'bf-blocks-code');
    refs.codeEl.id = 'bfblocks-code';
    rightCol.appendChild(refs.codeEl);
    refs.statusEl = el('div', 'bf-blocks-status bf-blocks-status-ok', '');
    refs.statusEl.id = 'bfblocks-status';
    rightCol.appendChild(refs.statusEl);

    var attachBtn = el('button', 'bf-blocks-btn bf-blocks-attach-btn', '💾 Attach to Part');
    attachBtn.type = 'button'; attachBtn.id = 'bfblocks-attach';
    attachBtn.addEventListener('click', function () { attachBlocks(); });
    rightCol.appendChild(attachBtn);

    var playBtn = el('button', 'bf-blocks-btn bf-blocks-play-btn', '💾 Attach & ▶ Play');
    playBtn.type = 'button'; playBtn.id = 'bfblocks-attachPlay';
    playBtn.addEventListener('click', attachAndPlay);
    rightCol.appendChild(playBtn);

    var clearBtn = el('button', 'bf-blocks-btn bf-blocks-clear-btn', 'Clear stack');
    clearBtn.type = 'button'; clearBtn.id = 'bfblocks-clear';
    clearBtn.addEventListener('click', function () {
      stack = [];
      renderStack(); updatePreview();
    });
    rightCol.appendChild(clearBtn);
    cols.appendChild(rightCol);

    panel.appendChild(cols);
    overlayEl.appendChild(panel);
    document.body.appendChild(overlayEl);

    document.addEventListener('keydown', onKeyDown);

    renderStack();
    updatePreview();
    return true;
  }

  function openBlocks() {
    if (typeof document === 'undefined' || !overlayEl) return false;
    overlayEl.hidden = false;
    openFlag = true;
    updatePreview();
    return true;
  }
  function closeBlocks() {
    if (overlayEl) overlayEl.hidden = true;
    openFlag = false;
  }
  function isOpen() { return !!openFlag; }

  BF.Blocks = {
    BLOCK_DEFS: BLOCK_DEFS,
    generateCode: generateCode,
    presets: presets,
    init: init,
    open: openBlocks,
    close: closeBlocks,
    isOpen: isOpen
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = BF.Blocks;
})(typeof window !== 'undefined' ? window : globalThis);
