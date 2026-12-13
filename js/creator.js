/*
 * BloxIt creator.js — kids' game wizard + Build-a-House tutorial.
 * Plain browser script (global BF), no imports, no THREE.
 * init() returns false when document is undefined (Node-safe pure load).
 */
(function (global) {
  'use strict';

  var BF = global.BF || (global.BF = {});

  /* ---------------- inline sandbox script sources ---------------- */
  var INLINE_BOUNCE = [
    'var pad = script.Parent;',
    'function findModel(o) {',
    '  while (o) {',
    "    if (o.ClassName === 'Model') return o;",
    '    o = o.Parent;',
    '  }',
    '  return null;',
    '}',
    'if (pad && pad.Touched) {',
    '  pad.Touched.Connect(function (hit) {',
    '    var model = findModel(hit);',
    '    if (!model || !model.FindFirstChild) return;',
    "    var rootPart = model.FindFirstChild('HumanoidRootPart');",
    '    if (!rootPart) return;',
    '    var v = rootPart.Velocity || new Vector3(0, 0, 0);',
    '    rootPart.Velocity = new Vector3(v.x || 0, 55, v.z || 0);',
    '  });',
    '}'
  ].join('\n');

  var COIN_SOURCE = [
    'var p = script.Parent;',
    'var base = (p.CFrame && p.CFrame.position) ? p.CFrame.position.clone() : p.Position.clone();',
    'var a = 0;',
    'while (true) {',
    '  a += 0.06;',
    '  p.CFrame = new CFrame(base, a, 0, Math.PI / 2);',
    '  await wait(0.03);',
    '}'
  ].join('\n');

  var NPC_SOURCE = [
    "var det = script.Parent.FindFirstChild ? script.Parent.FindFirstChild('ClickDetector') : null;",
    'if (det && det.MouseClick) {',
    '  det.MouseClick.Connect(function () {',
    "    print('[Buddy] Hi! Nice to meet you! 👋');",
    '  });',
    '}'
  ].join('\n');

  var DOOR_SOURCE = [
    'var door = script.Parent;',
    "var det = door.FindFirstChild ? door.FindFirstChild('ClickDetector') : null;",
    'var open = false, busy = false, closedY = door.Position.y;',
    'if (det && det.MouseClick) {',
    '  det.MouseClick.Connect(async function () {',
    '    if (busy) return;',
    '    busy = true;',
    '    open = !open;',
    '    var target = open ? closedY + 4 : closedY;',
    '    for (var i = 0; i <= 10; i++) {',
    '      door.Position = new Vector3(door.Position.x, closedY + (target - closedY) * i / 10, door.Position.z);',
    '      await wait(0.03);',
    '    }',
    '    busy = false;',
    "    print(open ? 'Door opened 🚪' : 'Door closed');",
    '  });',
    '}'
  ].join('\n');

  /* ---------------- small helpers (core only) ---------------- */
  function safeSet(obj, prop, val) { try { obj[prop] = val; } catch (e) {} }
  function num(v, dflt) { var n = Number(v); return isFinite(n) ? n : dflt; }
  function childrenOf(inst) {
    if (!inst) return [];
    try {
      if (typeof inst.GetChildren === 'function') {
        var c = inst.GetChildren();
        return c ? c.slice() : [];
      }
    } catch (e) {}
    return [];
  }
  function findChildByName(parent, name) {
    var kids = childrenOf(parent);
    for (var i = 0; i < kids.length; i++) if (kids[i] && kids[i].Name === name) return kids[i];
    return null;
  }
  function v3(x, y, z) { return BF.Vector3 ? new BF.Vector3(x, y, z) : { x: x, y: y, z: z }; }
  function rgbColor(r, g, b) {
    if (BF.Color3 && BF.Color3.fromRGB) return BF.Color3.fromRGB(r, g, b);
    return r / 255;
  }
  function posOf(inst) {
    if (!inst) return null;
    var p = inst.Position || (inst.CFrame && (inst.CFrame.Position || inst.CFrame.position));
    if (!p) return null;
    return { x: num(p.x, 0), y: num(p.y, 0), z: num(p.z, 0) };
  }
  function findSpawnPos(container) {
    if (!container) return { x: 0, y: 1, z: 0 };
    var list = [];
    try { list = (typeof container.GetDescendants === 'function') ? container.GetDescendants() : []; } catch (e) { list = []; }
    var i, n;
    for (i = 0; i < list.length; i++) {
      n = list[i];
      if (n && n.ClassName === 'SpawnLocation') { var p = posOf(n); if (p) return p; }
    }
    return { x: 0, y: 1, z: 0 };
  }
  function makePart(parent, name, x, y, z, sx, sy, sz, colorRGB, material, opts) {
    opts = opts || {};
    var inst = BF.Instance.new('Part', parent || undefined);
    if (name) safeSet(inst, 'Name', name);
    safeSet(inst, 'Size', v3(sx, sy, sz));
    safeSet(inst, 'Position', v3(x, y, z));
    if (colorRGB) safeSet(inst, 'Color', rgbColor(colorRGB[0], colorRGB[1], colorRGB[2]));
    if (material) safeSet(inst, 'Material', material);
    if (opts.shape) safeSet(inst, 'Shape', opts.shape);
    safeSet(inst, 'Anchored', opts.anchored !== undefined ? !!opts.anchored : true);
    if (opts.canCollide !== undefined) safeSet(inst, 'CanCollide', !!opts.canCollide);
    if (opts.transparency !== undefined) safeSet(inst, 'Transparency', opts.transparency);
    return inst;
  }
  function makeScript(parent, name, source) {
    var s = BF.Instance.new('Script', parent || undefined);
    safeSet(s, 'Name', name);
    safeSet(s, 'Source', source || '');
    safeSet(s, 'Disabled', false);
    return s;
  }
  function makeDetector(parent) {
    var d = BF.Instance.new('ClickDetector', parent || undefined);
    safeSet(d, 'MaxActivationDistance', 24);
    return d;
  }
  function sanitizeName(v) {
    var s = String(v === undefined || v === null ? '' : v).replace(/^\s+|\s+$/g, '').slice(0, 40);
    return s ? s : 'My BloxIt Game';
  }
  function hexToRgb01(hex) {
    var s = String(hex || '').replace(/^#/, '');
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return [14 / 255, 133 / 255, 1];
    return [parseInt(s.slice(0, 2), 16) / 255, parseInt(s.slice(2, 4), 16) / 255, parseInt(s.slice(4, 6), 16) / 255];
  }

  /* ---------------- module state ---------------- */
  var engineRef = null;
  var hooksRef = null;
  var overlayEl = null;
  var refs = {};
  var openFlag = false;
  var selectedWorld = 'showcase';
  var lessonBtns = [];
  var lessonChecks = [];

  var _house = null;        /* {x,z} mirrored to BF.Creator._house */
  var _houseFloorY = 1;     /* centre Y of the floor part */
  var _houseModel = null;
  var _floorPart = null;

  function output(level, msg) {
    try { if (engineRef && engineRef.output) engineRef.output(level, msg); } catch (e) {}
  }
  function syncRenderer() {
    try { if (engineRef && engineRef.renderer && engineRef.renderer.sync) engineRef.renderer.sync(); } catch (e) {}
  }
  function selectInst(inst) {
    try { if (engineRef && engineRef.select) engineRef.select(inst); } catch (e) {}
  }

  function setHouseOriginFromSpawn(sp) {
    _house = { x: sp.x, z: sp.z + 10 };
    _houseFloorY = sp.y + 1;
    BF.Creator._house = _house;
  }
  function ensureHouseOrigin() {
    if (_house) return _house;
    var game = engineRef && engineRef.game;
    var sp = findSpawnPos(game && game.Workspace);
    setHouseOriginFromSpawn(sp);
    return _house;
  }
  function resetTutorial() {
    _house = null;
    _houseModel = null;
    _floorPart = null;
    _houseFloorY = 1;
    BF.Creator._house = null;
    lessonBtns.forEach(function (btn) {
      if (!btn) return;
      btn.disabled = false;
      btn.textContent = 'Do it!';
      btn.className = 'bf-creator-lesson-btn';
    });
    lessonChecks.forEach(function (c) { if (c) c.textContent = ''; });
  }

  /* ---------------- world building ---------------- */
  function buildFunStuff(root, sp) {
    var parent = root || (engineRef.game && engineRef.game.Workspace);
    var sx = sp.x, sy = sp.y, sz = sp.z;

    if (refs.fun && refs.fun.bounce && refs.fun.bounce.checked) {
      var pad = makePart(parent, 'BouncePad', sx + 7, sy + 0.5, sz, 4, 1, 4, [60, 140, 255], 'Plastic', { anchored: false });
      makeScript(pad, 'BounceScript', INLINE_BOUNCE);
    }

    if (refs.fun && refs.fun.coin && refs.fun.coin.checked) {
      var coin = makePart(parent, 'Coin', sx, sy + 4, sz - 7, 0.6, 2.4, 2.4, [255, 200, 40], 'Neon', { shape: 'Cylinder', canCollide: false });
      makeScript(coin, 'SpinScript', COIN_SOURCE);
    }

    if (refs.fun && refs.fun.npc && refs.fun.npc.checked) {
      var bx = sx - 6, by = sy, bz = sz - 2;
      var npc = BF.Instance.new('Model', parent || undefined);
      safeSet(npc, 'Name', 'BuddyNPC');
      makePart(npc, 'Legs', bx, by + 0.7, bz, 1.6, 1.4, 0.8, [60, 180, 80], 'Plastic');
      var torso = makePart(npc, 'Torso', bx, by + 2.4, bz, 2, 2, 0.9, [40, 120, 255], 'Plastic');
      var skin = [255, 205, 155];
      makePart(npc, 'ArmLeft', bx - 1.3, by + 2.4, bz, 0.6, 2, 0.6, skin, 'Plastic');
      makePart(npc, 'ArmRight', bx + 1.3, by + 2.4, bz, 0.6, 2, 0.6, skin, 'Plastic');
      makePart(npc, 'Head', bx, by + 4.05, bz, 1.3, 1.3, 1.3, [255, 210, 60], 'Plastic');
      var hum = BF.Instance.new('Humanoid', npc);
      safeSet(hum, 'Name', 'Humanoid');
      safeSet(hum, 'MaxHealth', 100);
      safeSet(hum, 'Health', 100);
      makeDetector(torso);
      makeScript(torso, 'BuddyScript', NPC_SOURCE);
    }

    if (refs.fun && refs.fun.door && refs.fun.door.checked) {
      BF.Templates.build('door', engineRef.game, { origin: { x: sx - 12, z: sz + 8 } });
    }

    if (refs.fun && refs.fun.lava && refs.fun.lava.checked) {
      BF.Templates.build('lavafloor', engineRef.game, { origin: { x: sx + 26, z: sz - 4 } });
    }
  }

  function addWelcomeGui(gameName) {
    if (!engineRef.game || !engineRef.game.StarterGui) return;
    var sg = engineRef.game.StarterGui;
    if (typeof sg.FindFirstChild === 'function' && sg.FindFirstChild('WelcomeGui')) return;
    if (findChildByName(sg, 'WelcomeGui')) return;
    var gui = BF.Instance.new('ScreenGui', sg);
    safeSet(gui, 'Name', 'WelcomeGui');
    var label = BF.Instance.new('TextLabel', gui);
    safeSet(label, 'Name', 'Title');
    safeSet(label, 'Text', gameName);
    safeSet(label, 'FontSize', 26);
    if (BF.Color3) {
      safeSet(label, 'TextColor3', new BF.Color3(1, 1, 1));
      safeSet(label, 'BackgroundColor3', new BF.Color3(0, 0, 0));
    }
    safeSet(label, 'BackgroundTransparency', 0.4);
    if (BF.UDim2 && BF.UDim2.fromScale) {
      safeSet(label, 'Size', BF.UDim2.fromScale(0.7, 0.09));
      safeSet(label, 'Position', BF.UDim2.fromScale(0.15, 0.03));
    }
  }

  function buildGame() {
    if (!engineRef || !engineRef.game) {
      if (refs.errorEl) refs.errorEl.textContent = 'Oops! The game engine is not ready yet.';
      return;
    }
    try {
      if (refs.errorEl) refs.errorEl.textContent = '';
      try { if (engineRef.stop) engineRef.stop(); } catch (e) {}
      resetTutorial();

      BF.Templates.clearWorkspace(engineRef.game);
      var root = BF.Templates.build(selectedWorld, engineRef.game);
      var gameName = sanitizeName(refs.nameInput ? refs.nameInput.value : '');
      if (root) root.Name = gameName;

      try {
        if (engineRef.game.Lighting) engineRef.game.Lighting.TimeOfDay = refs.skySel ? refs.skySel.value : '14:00:00';
      } catch (e) {}

      var sp = findSpawnPos(root || engineRef.game.Workspace);
      buildFunStuff(root, sp);
      addWelcomeGui(gameName);

      try { if (engineRef.savePlaceData) engineRef.savePlaceData(); } catch (e) {}
      syncRenderer();
      selectInst(root);
      closeCreator();
      output('info', '🎉 Your game is ready!');
      engineRef.play();
    } catch (err) {
      var msg = 'Oops! Something went wrong: ' + (err && err.message ? err.message : err);
      if (refs.errorEl) refs.errorEl.textContent = msg;
      output('error', msg);
    }
  }

  /* ---------------- tutorial lessons ---------------- */
  function houseParent() {
    if (_houseModel) return _houseModel;
    var ws = engineRef.game && engineRef.game.Workspace;
    _houseModel = BF.Instance.new('Model', ws || undefined);
    safeSet(_houseModel, 'Name', 'MyHouse');
    return _houseModel;
  }
  function finishLesson(idx, created, msg) {
    if (created) selectInst(created);
    syncRenderer();
    var btn = lessonBtns[idx];
    if (btn) { btn.disabled = true; btn.textContent = '✓ Done'; btn.className = 'bf-creator-lesson-btn bf-creator-lesson-done'; }
    if (lessonChecks[idx]) lessonChecks[idx].textContent = '✓';
    if (msg) output('info', msg);
  }
  function lessonGuard() {
    if (!engineRef || !engineRef.game || !BF.Instance) {
      output('error', 'Oops! Studio is not ready yet.');
      return false;
    }
    return true;
  }

  function doLesson1() {
    if (!lessonGuard()) return;
    var o = ensureHouseOrigin();
    _floorPart = makePart(houseParent(), 'Floor', o.x, _houseFloorY, o.z, 16, 1, 12, [165, 115, 65], 'Wood');
    finishLesson(0, _floorPart, '🧱 Lesson 1 done — that wooden floor is the start of your house!');
  }
  function doLesson2() {
    if (!lessonGuard()) return;
    var o = ensureHouseOrigin();
    var parent = houseParent();
    var floorTop = _houseFloorY + 0.5;
    var wy = floorTop + 2;
    var brick = [178, 80, 70];
    makePart(parent, 'WallBack', o.x, wy, o.z - 5.5, 16, 4, 1, brick, 'Brick');
    makePart(parent, 'WallLeft', o.x - 7.5, wy, o.z, 1, 4, 12, brick, 'Brick');
    makePart(parent, 'WallRight', o.x + 7.5, wy, o.z, 1, 4, 12, brick, 'Brick');
    makePart(parent, 'WallFrontLeft', o.x - 5, wy, o.z + 5.5, 6, 4, 1, brick, 'Brick');
    var rightFront = makePart(parent, 'WallFrontRight', o.x + 5, wy, o.z + 5.5, 6, 4, 1, brick, 'Brick');
    finishLesson(1, rightFront, '🧱 Lesson 2 done — walls up! See the doorway gap at the front?');
  }
  function doLesson3() {
    if (!lessonGuard()) return;
    var o = ensureHouseOrigin();
    var parent = houseParent();
    var floorTop = _houseFloorY + 0.5;
    var wy = floorTop + 2;
    /* Side walls face ±X, so the panes are thin in X (0.2) and wide in Z (3). */
    var left = makePart(parent, 'WindowLeft', o.x - 8.05, wy, o.z, 0.2, 2, 3, [170, 220, 255], 'Glass', { transparency: 0.55, canCollide: false });
    makePart(parent, 'WindowRight', o.x + 8.05, wy, o.z, 0.2, 2, 3, [170, 220, 255], 'Glass', { transparency: 0.55, canCollide: false });
    finishLesson(2, left, '🪟 Lesson 3 done — sparkly glass windows!');
  }
  function doLesson4() {
    if (!lessonGuard()) return;
    var o = ensureHouseOrigin();
    var parent = houseParent();
    var wallTop = _houseFloorY + 0.5 + 4;
    var roof = makePart(parent, 'Roof', o.x, wallTop + 0.5, o.z, 18, 1, 14, [150, 90, 50], 'Wood');
    makePart(parent, 'Chimney', o.x + 6, wallTop + 1 + 1.5, o.z - 4, 2, 3, 2, [150, 70, 60], 'Brick');
    finishLesson(3, roof, '🏠 Lesson 4 done — roof on and chimney up. Cosy!');
  }
  function doLesson5() {
    if (!lessonGuard()) return;
    var o = ensureHouseOrigin();
    var parent = houseParent();
    var floorTop = _houseFloorY + 0.5;
    var door = makePart(parent, 'MagicDoor', o.x, floorTop + 2, o.z + 5.5, 4, 4, 0.5, [140, 90, 45], 'Wood');
    makeDetector(door);
    makeScript(door, 'MagicDoorScript', DOOR_SOURCE);
    finishLesson(4, door, '🚪 Lesson 5 done — click the door in Play to open it!');
  }
  function doLesson6() {
    if (!lessonGuard()) return;
    if (!_floorPart) {
      output('warn', 'Do Lesson 1 first 🧱 — then come back here, builder!');
      return;
    }
    selectInst(_floorPart);
    syncRenderer();
    finishLesson(5, null, '🎨 Your turn! Select your floor, change its Colour in Properties (right panel). Try a wedge ramp too: Insert → Wedge!');
    selectInst(_floorPart); /* keep floor selected after finishLesson bookkeeping */
  }
  var LESSON_HANDLERS = [doLesson1, doLesson2, doLesson3, doLesson4, doLesson5, doLesson6];

  /* ---------------- DOM UI ---------------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  var WORLDS = [
    { id: 'obby',     emoji: '🏃‍♂️', title: 'Obstacle Course', desc: "Jump across rainbow platforms — don't touch the lava!" },
    { id: 'house',    emoji: '🏠',  title: 'Blocky House',      desc: 'Build your dream home (or finish it in the tutorial!)' },
    { id: 'showcase', emoji: '🌈',  title: 'Rainbow World',     desc: 'A magical place with everything in it' },
    { id: 'baseplate',emoji: '🌱',  title: 'Green Baseplate',   desc: 'A blank garden to build on' }
  ];
  var SKIES = [
    { value: '14:00:00', label: 'Day' },
    { value: '08:00:00', label: 'Morning' },
    { value: '18:00:00', label: 'Sunset' },
    { value: '22:00:00', label: 'Night' }
  ];
  var FUN_ITEMS = [
    { key: 'bounce', label: 'Bounce pad 🚀', checked: true },
    { key: 'coin',   label: 'Spinning coin 🪙', checked: true },
    { key: 'npc',    label: 'Friendly NPC 🧑‍🤝‍🧑', checked: true },
    { key: 'door',   label: 'Button door 🚪', checked: true },
    { key: 'lava',   label: 'Lava pool 🌋', checked: false }
  ];
  var LESSONS = [
    { title: '🧱 Floor',        text: 'Lay a big wooden floor — this is where your house will sit!' },
    { title: '🧱 Walls',        text: 'Put up brick walls all round, leaving a gap for the door at the front.' },
    { title: '🪟 Windows',      text: 'Add sparkly glass windows on the left and right walls.' },
    { title: '🏠 Roof',         text: 'Pop a wooden roof slab on top, plus a chimney in the corner!' },
    { title: '🚪 Magic door',   text: 'Add a magic door that slides open when you click it in Play!' },
    { title: '🎨 Your turn, builder!', text: 'Click your floor in Studio, then change its Colour in Properties (right panel). Try a wedge ramp too: Insert → Wedge!' }
  ];

  function paintWorldCards() {
    if (!refs.worldCards) return;
    refs.worldCards.forEach(function (card) {
      var on = card.getAttribute('data-world') === selectedWorld;
      card.className = on ? 'bf-creator-world-card bf-creator-world-selected' : 'bf-creator-world-card';
      card.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }

  function onKeyDown(e) {
    if (!openFlag) return;
    if (!e || e.key !== 'Escape') return;
    var t = e.target;
    if (t) {
      var tag = (t.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return;
    }
    closeCreator();
  }

  function init(engine, hooks) {
    if (typeof document === 'undefined') return false;
    engineRef = engine || engineRef;
    hooksRef = hooks || hooksRef;
    if (overlayEl) return true;

    overlayEl = el('div', 'bf-creator-overlay');
    overlayEl.id = 'bfcreator-overlay';
    overlayEl.hidden = true;

    var panel = el('div', 'bf-creator-panel');

    var header = el('div', 'bf-creator-header');
    header.appendChild(el('div', 'bf-creator-title', '🎨 Create Your Game!'));
    var closeBtn = el('button', 'bf-creator-close-btn', '✕');
    closeBtn.type = 'button'; closeBtn.id = 'bfcreator-close';
    closeBtn.setAttribute('aria-label', 'Close creator');
    closeBtn.addEventListener('click', closeCreator);
    header.appendChild(closeBtn);
    panel.appendChild(header);

    var scroll = el('div', 'bf-creator-scroll');

    /* Step 1: world cards */
    var s1 = el('div', 'bf-creator-section');
    s1.appendChild(el('h2', 'bf-creator-heading', 'Step 1 · Pick your world 🌍'));
    var cardsWrap = el('div', 'bf-creator-worlds');
    refs.worldCards = [];
    WORLDS.forEach(function (w) {
      var card = el('button', 'bf-creator-world-card');
      card.type = 'button';
      card.setAttribute('data-world', w.id);
      card.setAttribute('role', 'radio');
      card.setAttribute('aria-checked', w.id === selectedWorld ? 'true' : 'false');
      card.appendChild(el('span', 'bf-creator-world-emoji', w.emoji));
      card.appendChild(el('span', 'bf-creator-world-name', w.title));
      card.appendChild(el('span', 'bf-creator-world-desc', w.desc));
      card.addEventListener('click', function () {
        selectedWorld = w.id;
        paintWorldCards();
      });
      refs.worldCards.push(card);
      cardsWrap.appendChild(card);
    });
    s1.appendChild(cardsWrap);
    scroll.appendChild(s1);

    /* Step 2: name */
    var s2 = el('div', 'bf-creator-section');
    s2.appendChild(el('h2', 'bf-creator-heading', '🏷️ Step 2 · Name your game'));
    var defaultName = 'My BloxIt Game';
    try {
      if (hooksRef && typeof hooksRef.readName === 'function') {
        var rn = String(hooksRef.readName() || '').replace(/^\s+|\s+$/g, '');
        if (rn) defaultName = rn + "'s BloxIt World";
      }
    } catch (e) { defaultName = 'My BloxIt Game'; }
    refs.nameInput = document.createElement('input');
    refs.nameInput.type = 'text';
    refs.nameInput.id = 'bfcreator-name';
    refs.nameInput.className = 'bf-creator-name-input';
    refs.nameInput.value = defaultName;
    refs.nameInput.maxLength = 40;
    refs.nameInput.placeholder = 'My BloxIt Game';
    s2.appendChild(refs.nameInput);
    scroll.appendChild(s2);

    /* Step 3: sky */
    var s3 = el('div', 'bf-creator-section');
    var skyRow = el('label', 'bf-creator-label-row');
    skyRow.appendChild(el('span', 'bf-creator-heading-inline', '☀️ Step 3 · Sky:'));
    refs.skySel = document.createElement('select');
    refs.skySel.id = 'bfcreator-sky';
    refs.skySel.className = 'bf-creator-select';
    SKIES.forEach(function (sk) {
      var opt = document.createElement('option');
      opt.value = sk.value;
      opt.textContent = sk.label;
      refs.skySel.appendChild(opt);
    });
    refs.skySel.value = '14:00:00';
    skyRow.appendChild(refs.skySel);
    s3.appendChild(skyRow);
    scroll.appendChild(s3);

    /* Step 4: shirt colour */
    var s4 = el('div', 'bf-creator-section');
    var shirtRow = el('label', 'bf-creator-label-row');
    shirtRow.appendChild(el('span', 'bf-creator-heading-inline', '👕 Step 4 · Your shirt colour:'));
    refs.shirtInput = document.createElement('input');
    refs.shirtInput.type = 'color';
    refs.shirtInput.id = 'bfcreator-shirt';
    refs.shirtInput.className = 'bf-creator-color-input';
    refs.shirtInput.value = '#0e85ff';
    var applyShirt = function () {
      try {
        if (engineRef && engineRef.setLocalColor) engineRef.setLocalColor(hexToRgb01(refs.shirtInput.value));
      } catch (e) {}
    };
    refs.shirtInput.addEventListener('change', applyShirt);
    refs.shirtInput.addEventListener('input', applyShirt);
    shirtRow.appendChild(refs.shirtInput);
    s4.appendChild(shirtRow);
    scroll.appendChild(s4);

    /* Step 5: fun stuff */
    var s5 = el('div', 'bf-creator-section');
    s5.appendChild(el('h2', 'bf-creator-heading', '✨ Step 5 · Add fun stuff'));
    var funWrap = el('div', 'bf-creator-fun-list');
    refs.fun = {};
    FUN_ITEMS.forEach(function (item) {
      var lab = el('label', 'bf-creator-fun-item');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'bf-creator-fun-check';
      cb.setAttribute('data-fun', item.key);
      cb.checked = !!item.checked;
      lab.appendChild(cb);
      lab.appendChild(el('span', 'bf-creator-fun-label', item.label));
      refs.fun[item.key] = cb;
      funWrap.appendChild(lab);
    });
    s5.appendChild(funWrap);
    scroll.appendChild(s5);

    refs.errorEl = el('div', 'bf-creator-error', '');
    refs.errorEl.id = 'bfcreator-error';
    scroll.appendChild(refs.errorEl);

    var buildBtn = el('button', 'bf-creator-build-btn', '🎉 BUILD & PLAY MY GAME!');
    buildBtn.type = 'button'; buildBtn.id = 'bfcreator-build';
    buildBtn.addEventListener('click', buildGame);
    scroll.appendChild(buildBtn);

    /* Tutorial */
    var tut = el('details', 'bf-creator-tutorial');
    tut.open = true;
    var sum = el('summary', 'bf-creator-tutorial-summary', '🎓 Build-a-House Tutorial');
    tut.appendChild(sum);
    var tutBody = el('div', 'bf-creator-tutorial-body');
    tutBody.appendChild(el('p', 'bf-creator-tutorial-intro', 'Build a house brick by brick! Press each “Do it!” button and watch your house appear in Studio. 🏠'));
    LESSONS.forEach(function (lesson, idx) {
      var row = el('div', 'bf-creator-lesson');
      row.appendChild(el('span', 'bf-creator-lesson-num', String(idx + 1)));
      var mid = el('div', 'bf-creator-lesson-mid');
      mid.appendChild(el('div', 'bf-creator-lesson-title', lesson.title));
      mid.appendChild(el('div', 'bf-creator-lesson-text', lesson.text));
      row.appendChild(mid);
      var btn = el('button', 'bf-creator-lesson-btn', 'Do it!');
      btn.type = 'button';
      btn.setAttribute('data-lesson', String(idx + 1));
      btn.addEventListener('click', function () { LESSON_HANDLERS[idx](); });
      row.appendChild(btn);
      var check = el('span', 'bf-creator-lesson-check', '');
      row.appendChild(check);
      lessonBtns[idx] = btn;
      lessonChecks[idx] = check;
      tutBody.appendChild(row);
    });
    tut.appendChild(tutBody);
    scroll.appendChild(tut);

    panel.appendChild(scroll);
    overlayEl.appendChild(panel);
    document.body.appendChild(overlayEl);
    document.addEventListener('keydown', onKeyDown);

    paintWorldCards();
    return true;
  }

  function openCreator() {
    if (typeof document === 'undefined' || !overlayEl) return false;
    overlayEl.hidden = false;
    openFlag = true;
    return true;
  }
  function closeCreator() {
    if (overlayEl) overlayEl.hidden = true;
    openFlag = false;
  }
  function isOpen() { return !!openFlag; }

  BF.Creator = {
    init: init,
    open: openCreator,
    close: closeCreator,
    isOpen: isOpen,
    _house: _house
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = BF.Creator;
})(typeof window !== 'undefined' ? window : globalThis);
