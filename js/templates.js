/*
 * BloxIt templates.js
 * Ready-made places/gadgets built from core Instances plus creator Scripts.
 * Self-contained: no imports, no DOM/THREE. Depends only on BF core APIs:
 *   BF.Instance.new(className, parent), BF.Vector3(x,y,z),
 *   BF.Color3.fromRGB(r,g,b), BF.CFrame.new(Vector3, yaw, pitch, roll).
 * Script sources embedded below are standalone sandbox snippets (they do not
 * read BF.Scripts at load or build time) and use only sandbox globals:
 * game, workspace, script, Instance, Vector3, CFrame, Color3, print, warn,
 * wait, spawn, task, Math.
 */
(function (global) {
  'use strict';

  var BF = global.BF || (global.BF = {});

  /* ---------------- small property helpers ---------------- */
  function v3(x, y, z) { return new BF.Vector3(x, y, z); }
  function safeSet(obj, prop, val) { try { obj[prop] = val; } catch (e) { /* optional props are best-effort */ } }
  function num(v, dflt) { var n = Number(v); return (isFinite(n) ? n : dflt); }

  function setPos(inst, x, y, z) {
    var p = v3(x, y, z);
    try { inst.Position = p; }
    catch (e) { try { inst.CFrame = BF.CFrame.new(p, 0, 0, 0); } catch (e2) { /* ignore */ } }
    return inst;
  }
  function setCFrame(inst, x, y, z, yaw, pitch, roll) {
    try { inst.CFrame = BF.CFrame.new(v3(x, y, z), yaw || 0, pitch || 0, roll || 0); }
    catch (e) { setPos(inst, x, y, z); }
    return inst;
  }
  function childrenOf(inst) {
    if (!inst) return [];
    try {
      if (typeof inst.GetChildren === 'function') {
        var c = inst.GetChildren();
        return c ? c.slice() : [];
      }
    } catch (e) { /* fall through */ }
    if (inst.Children && typeof inst.Children.length === 'number') return inst.Children.slice();
    return [];
  }
  function findChildByName(parent, name) {
    var kids = childrenOf(parent);
    for (var i = 0; i < kids.length; i++) if (kids[i] && kids[i].Name === name) return kids[i];
    return null;
  }
  function destroyInst(inst) {
    if (!inst) return;
    try { if (typeof inst.Destroy === 'function') { inst.Destroy(); return; } } catch (e) { /* fall through */ }
    try { inst.Parent = null; } catch (e2) { /* ignore */ }
  }

  function addInst(className, parent, name) {
    var inst = BF.Instance.new(className, parent || undefined);
    if (name) safeSet(inst, 'Name', name);
    return inst;
  }
  function rootInst(className, parent, name) { return addInst(className, parent, name); }

  function applyColor(inst, colorRGB) {
    if (!colorRGB) return;
    try {
      if (Array.isArray(colorRGB)) inst.Color = BF.Color3.fromRGB(colorRGB[0], colorRGB[1], colorRGB[2]);
      else if (typeof colorRGB === 'object' && ('r' in colorRGB || 'R' in colorRGB)) {
        var r = (colorRGB.r !== undefined ? colorRGB.r : colorRGB.R);
        var g = (colorRGB.g !== undefined ? colorRGB.g : colorRGB.G);
        var b = (colorRGB.b !== undefined ? colorRGB.b : colorRGB.B);
        // Values already in 0..1 (a Color3-like value) are kept as-is.
        if (!(r <= 1 && g <= 1 && b <= 1 && (r % 1 !== 0 || g % 1 !== 0 || b % 1 !== 0)) && r <= 255)
          inst.Color = BF.Color3.fromRGB(r, g, b);
        else inst.Color = colorRGB;
      } else inst.Color = colorRGB;
    } catch (e) { safeSet(inst, 'Color', colorRGB); }
  }

  function styled(inst, x, y, z, sx, sy, sz, colorRGB, material, opts) {
    opts = opts || {};
    try { inst.Size = v3(sx, sy, sz); } catch (e) { /* keep default size */ }
    setPos(inst, x, y, z);
    applyColor(inst, colorRGB);
    if (material) safeSet(inst, 'Material', material);
    if (opts.shape) safeSet(inst, 'Shape', opts.shape);
    if (opts.topSurface) safeSet(inst, 'TopSurface', opts.topSurface);
    safeSet(inst, 'Anchored', opts.anchored !== undefined ? !!opts.anchored : true);
    safeSet(inst, 'CanCollide', opts.canCollide !== undefined ? !!opts.canCollide : true);
    if (opts.transparency !== undefined) safeSet(inst, 'Transparency', opts.transparency);
    if (opts.yaw || opts.pitch || opts.roll) setCFrame(inst, x, y, z, opts.yaw || 0, opts.pitch || 0, opts.roll || 0);
    return inst;
  }

  /* part(parent,name,x,y,z,sx,sy,sz,colorRGB,material,opts) */
  function part(parent, name, x, y, z, sx, sy, sz, colorRGB, material, opts) {
    return styled(addInst('Part', parent, name), x, y, z, sx, sy, sz, colorRGB, material, opts);
  }
  function wedge(parent, name, x, y, z, sx, sy, sz, colorRGB, material, opts) {
    return styled(addInst('WedgePart', parent, name), x, y, z, sx, sy, sz, colorRGB, material, opts);
  }
  function spawnPart(parent, name, x, y, z, sx, sy, sz, colorRGB, material, opts) {
    return styled(addInst('SpawnLocation', parent, name), x, y, z, sx, sy, sz, colorRGB, material, opts);
  }
  function script(parent, name, source, disabled) {
    var s = addInst('Script', parent, name);
    safeSet(s, 'Source', source || '');
    safeSet(s, 'Disabled', !!disabled);
    return s;
  }
  function localScript(parent, name, source, disabled) {
    var s = addInst('LocalScript', parent, name);
    safeSet(s, 'Source', source || '');
    safeSet(s, 'Disabled', !!disabled);
    return s;
  }
  function detector(onPart, name) {
    var d = addInst('ClickDetector', onPart, name || 'ClickDetector');
    safeSet(d, 'MaxActivationDistance', 24);
    return d;
  }

  /* ---------------- embedded sandbox script sources ---------------- */
  var FIND_HUMAN = [
    'var __seen = [];',
    'function findHumanoid(hit) {',
    '  var o = hit;',
    '  while (o) {',
    "    if (o.ClassName === 'Humanoid') return o;",
    "    if (o.IsA && o.IsA('Humanoid')) return o;",
    '    if (o.GetChildren) {',
    '      var c = o.GetChildren();',
    '      for (var i = 0; i < c.length; i++) if (c[i].ClassName === \'Humanoid\') return c[i];',
    '    }',
    '    o = o.Parent;',
    '  }',
    '  return null;',
    '}'
  ].join('\n');

  var KILL_SOURCE = FIND_HUMAN + '\n' + [
    'var killPart = script.Parent;',
    'var busyList = [];',
    'if (killPart && killPart.Touched) {',
    '  killPart.Touched.Connect(function (hit) {',
    '    var hum = findHumanoid(hit);',
    '    if (!hum) return;',
    '    for (var j = 0; j < busyList.length; j++) {',
    '      if (busyList[j].hum === hum && busyList[j].busy) return;',
    '    }',
    '    var entry = { hum: hum, busy: true };',
    '    busyList.push(entry);',
    '    if (busyList.length > 32) busyList.shift();',
    '    if (!hum.Health || hum.Health > 0) hum.TakeDamage(100);',
    '    spawn(function () { wait(0.5); entry.busy = false; });',
    '  });',
    '}'
  ].join('\n');

  var FIND_ROOT = [
    'function findRootPart(hit) {',
    '  var o = hit;',
    '  while (o) {',
    "    if (o.Name === 'HumanoidRootPart') return o;",
    '    if (o.GetChildren) {',
    '      var c = o.GetChildren();',
    '      for (var i = 0; i < c.length; i++) if (c[i].Name === \'HumanoidRootPart\') return c[i];',
    '    }',
    '    o = o.Parent;',
    '  }',
    '  return hit;',
    '}'
  ].join('\n');

  function makeBounceSource(power) {
    return FIND_ROOT + '\n' + [
      'var pad = script.Parent;',
      'if (pad && pad.Touched) {',
      '  pad.Touched.Connect(function (hit) {',
      '    var rootPart = findRootPart(hit);',
      '    if (rootPart) rootPart.Velocity = new Vector3(0, ' + Number(power || 55) + ', 0);',
      '  });',
      '}'
    ].join('\n');
  }

  var GOAL_SOURCE = FIND_HUMAN + '\n' + [
    'var goalPart = script.Parent;',
    'if (goalPart && goalPart.Touched) {',
    '  goalPart.Touched.Connect(function (hit) {',
    '    var hum = findHumanoid(hit);',
    '    if (!hum) return;',
    "    print('You reached the goal!');",
    '    var full = (typeof hum.MaxHealth === \'number\' && hum.MaxHealth > 0) ? hum.MaxHealth : 100;',
    '    hum.Health = full;',
    '  });',
    '}'
  ].join('\n');

  function makeDoorSource(doorName) {
    return [
      'var model = script.Parent;',
      'function findByName(root, name) {',
      '  if (!root) return null;',
      '  if (root.Name === name) return root;',
      '  if (root.GetChildren) {',
      '    var c = root.GetChildren();',
      '    for (var i = 0; i < c.length; i++) { var f = findByName(c[i], name); if (f) return f; }',
      '  }',
      '  return null;',
      '}',
      'function findDetector(root) {',
      '  if (!root) return null;',
      "  if (root.ClassName === 'ClickDetector') return root;",
      '  if (root.GetChildren) {',
      '    var c = root.GetChildren();',
      '    for (var i = 0; i < c.length; i++) { var f = findDetector(c[i]); if (f) return f; }',
      '  }',
      '  return null;',
      '}',
      'var door = findByName(model, \'' + doorName + '\');',
      'var doorDetector = findDetector(model);',
      'var moving = false;',
      'var isOpen = false;',
      'if (door && doorDetector && doorDetector.MouseClick) {',
      '  var closedY = door.Position.y;',
      '  var doorH = (door.Size && door.Size.y) ? door.Size.y : 6;',
      '  var openY = closedY + doorH;',
      '  doorDetector.MouseClick.Connect(function (player) {',
      '    if (moving) return;',
      '    moving = true;',
      '    isOpen = !isOpen;',
      '    var fromY = isOpen ? closedY : openY;',
      '    var toY = isOpen ? openY : closedY;',
      '    spawn(async function () {',
      '      var steps = 20;',
      '      for (var s = 1; s <= steps; s++) {',
      '        var y = fromY + (toY - fromY) * (s / steps);',
      '        door.Position = new Vector3(door.Position.x, y, door.Position.z);',
      '        if (s < steps) await wait(0.03);',
      '      }',
      '      moving = false;',
      '    });',
      '  });',
      '}'
    ].join('\n');
  }

  function makeMovingSource(bx, by, bz) {
    return [
      'var plat = script.Parent;',
      'var baseX = ' + Number(bx) + ';',
      'var baseY = ' + Number(by) + ';',
      'var baseZ = ' + Number(bz) + ';',
      'var phase = 0;',
      'while (true) {',
      '  phase = phase + 0.06;',
      '  plat.Position = new Vector3(baseX + Math.sin(phase) * 3, baseY, baseZ);',
      '  await wait(0.05);',
      '}'
    ].join('\n');
  }

  var SPINNER_SOURCE = [
    'var spinner = script.Parent;',
    'var sx = spinner.Position.x;',
    'var sy = spinner.Position.y;',
    'var sz = spinner.Position.z;',
    'var angle = 0;',
    'while (true) {',
    '  angle = angle + 0.08;',
    '  if (CFrame && CFrame.new) spinner.CFrame = CFrame.new(new Vector3(sx, sy, sz), angle, 0, 0);',
    '  else spinner.CFrame = new CFrame(new Vector3(sx, sy, sz), angle, 0, 0);',
    '  await wait(0.05);',
    '}'
  ].join('\n');

  var NPC_SOURCE = [
    'var npcModel = script.Parent;',
    'function findDetector(root) {',
    '  if (!root) return null;',
    "  if (root.ClassName === 'ClickDetector') return root;",
    '  if (root.GetChildren) {',
    '    var c = root.GetChildren();',
    '    for (var i = 0; i < c.length; i++) { var f = findDetector(c[i]); if (f) return f; }',
    '  }',
    '  return null;',
    '}',
    'var npcDetector = findDetector(npcModel);',
    'if (npcDetector && npcDetector.MouseClick) {',
    '  npcDetector.MouseClick.Connect(function (player) {',
    "    print(\"Hello! I'm a dummy NPC.\");",
    '  });',
    '}'
  ].join('\n');

  var WELCOME_LOCAL_SOURCE = [
    'var gui = script.Parent;',
    'function findByName(root, name) {',
    '  if (!root) return null;',
    '  if (root.Name === name) return root;',
    '  if (root.GetChildren) {',
    '    var c = root.GetChildren();',
    '    for (var i = 0; i < c.length; i++) { var f = findByName(c[i], name); if (f) return f; }',
    '  }',
    '  return null;',
    '}',
    'function findSpawn(root) {',
    '  if (!root) return null;',
    "  if (root.ClassName === 'SpawnLocation') return root;",
    '  if (root.GetChildren) {',
    '    var c = root.GetChildren();',
    '    for (var i = 0; i < c.length; i++) { var f = findSpawn(c[i]); if (f) return f; }',
    '  }',
    '  return null;',
    '}',
    "var button = findByName(gui, 'SpawnButton');",
    'if (button && button.MouseButton1Click) {',
    '  button.MouseButton1Click.Connect(function () {',
    "    var ball = Instance.new('Part', game.Workspace);",
    "    ball.Name = 'SpawnedBall';",
    "    ball.Shape = 'Ball';",
    '    ball.Size = new Vector3(2, 2, 2);',
    "    if (Color3 && Color3.fromRGB) ball.Color = Color3.fromRGB(255, 120, 40);",
    "    ball.Material = 'Plastic';",
    '    ball.Anchored = false;',
    '    ball.CanCollide = true;',
    '    var sp = findSpawn(game.Workspace);',
    '    var sx = (sp && sp.Position) ? sp.Position.x : 0;',
    '    var sz = (sp && sp.Position) ? sp.Position.z : 0;',
    '    var ox = (Math.random() - 0.5) * 6;',
    '    var oz = 6 + Math.random() * 3;',
    '    ball.Position = new Vector3(sx + ox, 6, sz + oz);',
    '  });',
    '}'
  ].join('\n');

  var SERVER_WELCOME_SOURCE = "print('[Server] BloxIt server started');";

  /* ---------------- shared builders ---------------- */
  function addBorder(parent, ox, oz, size, color) {
    var h = size / 2 - 0.5;
    part(parent, 'BorderNorth', ox, 0.25, oz - h, size, 0.5, 1, color, 'Neon');
    part(parent, 'BorderSouth', ox, 0.25, oz + h, size, 0.5, 1, color, 'Neon');
    part(parent, 'BorderWest', ox - h, 0.25, oz, 1, 0.5, size, color, 'Neon');
    part(parent, 'BorderEast', ox + h, 0.25, oz, 1, 0.5, size, color, 'Neon');
  }

  function buildBaseplate(parent, ox, oz, name) {
    var root = rootInst('Folder', parent, name || 'Baseplate');
    part(root, 'Baseplate', ox, -1, oz, 64, 2, 64, [92, 168, 74], 'Grass', { topSurface: 'Studs' });
    spawnPart(root, 'SpawnLocation', ox, 0.5, oz, 8, 1, 8, [0, 200, 180], 'Plastic');
    addBorder(root, ox, oz, 64, [255, 200, 60]);
    return root;
  }

  function buildKillBrick(parent, ox, oz, name) {
    var root = rootInst('Model', parent, name || 'KillBrick');
    part(root, 'Plinth', ox, 0.25, oz, 4.6, 0.5, 4.6, [45, 45, 50], 'Plastic');
    var brick = part(root, 'KillBrickPart', ox, 1, oz, 4, 1, 4, [255, 40, 40], 'Neon');
    part(brick, 'LabelPlate', ox, 1.6, oz, 3.6, 0.2, 3.6, [245, 245, 245], 'Plastic');
    for (var i = 0; i < 4; i++)
      part(brick, 'Stripe' + (i + 1), ox, 1.75, oz - 1.2 + i * 0.8, 3.4, 0.1, 0.4, [30, 30, 30], 'Plastic');
    script(brick, 'KillScript', KILL_SOURCE, false);
    return root;
  }

  function buildLavaFloor(parent, ox, oz, name) {
    var root = rootInst('Model', parent, name || 'LavaFloor');
    part(root, 'LavaBase', ox, -0.5, oz, 32, 1, 32, [35, 35, 40], 'Plastic');
    var lava = part(root, 'Lava', ox, 0.2, oz, 30, 1, 30, [255, 70, 20], 'Neon', { canCollide: true });
    script(lava, 'KillScript', KILL_SOURCE, false);
    return root;
  }

  function buildButtonDoor(parent, ox, oz, name) {
    var root = rootInst('Model', parent, name || 'ButtonDoor');
    part(root, 'PillarLeft', ox - 2.5, 3, oz, 1, 6, 1, [140, 140, 145], 'Brick');
    part(root, 'PillarRight', ox + 2.5, 3, oz, 1, 6, 1, [140, 140, 145], 'Brick');
    part(root, 'Lintel', ox, 6.5, oz, 6, 1, 1, [140, 140, 145], 'Brick');
    part(root, 'Threshold', ox, 0.2, oz, 6, 0.4, 2, [110, 110, 110], 'Plastic');
    part(root, 'Door', ox, 3, oz, 4, 6, 0.5, [170, 60, 45], 'Wood');
    part(root, 'Hinge', ox - 2.1, 3, oz + 0.45, 0.35, 6, 0.35, [60, 60, 65], 'Plastic');
    part(root, 'Pedestal', ox, 0.5, oz + 3.5, 2, 1, 2, [120, 120, 125], 'Brick');
    var btn = part(root, 'Button', ox, 1.2, oz + 3.5, 1.2, 0.4, 1.2, [255, 40, 40], 'Neon');
    detector(btn);
    script(root, 'DoorScript', makeDoorSource('Door'), false);
    return root;
  }

  function buildHouse(parent, ox, oz, name) {
    var root = rootInst('Model', parent, name || 'House');
    part(root, 'Floor', ox, 0.5, oz, 16, 1, 14, [165, 115, 65], 'Wood');
    // Back wall (-Z) full; front wall (+Z) segmented around a doorway.
    part(root, 'WallBack', ox, 3.5, oz - 6.6, 16, 5, 0.8, [178, 80, 70], 'Brick');
    part(root, 'WallFrontLeft', ox - 4.75, 3.5, oz + 6.6, 6.5, 5, 0.8, [178, 80, 70], 'Brick');
    part(root, 'WallFrontRight', ox + 4.75, 3.5, oz + 6.6, 6.5, 5, 0.8, [178, 80, 70], 'Brick');
    part(root, 'WallFrontTop', ox, 5.25, oz + 6.6, 3, 1.5, 0.8, [178, 80, 70], 'Brick');
    // Side walls with window holes (y 3..5) + glass panes.
    var sides = [-1, 1];
    for (var s = 0; s < sides.length; s++) {
      var sx = ox + sides[s] * 7.6;
      var tag = sides[s] < 0 ? 'Left' : 'Right';
      part(root, 'Wall' + tag + 'Bottom', sx, 2, oz, 0.8, 2, 14, [186, 92, 78], 'Brick');
      part(root, 'Wall' + tag + 'Top', sx, 5.5, oz, 0.8, 1, 14, [186, 92, 78], 'Brick');
      part(root, 'Wall' + tag + 'EndA', sx, 4, oz - 4.5, 0.8, 2, 5, [186, 92, 78], 'Brick');
      part(root, 'Wall' + tag + 'EndB', sx, 4, oz + 4.5, 0.8, 2, 5, [186, 92, 78], 'Brick');
      part(root, 'WindowGlass' + tag, sx, 4, oz, 0.3, 2, 4, [170, 220, 255], 'Glass', { transparency: 0.6, canCollide: false });
    }
    // Door in the front doorway, with knob + detector (toggle reuses door logic).
    var door = part(root, 'Door', ox, 2.75, oz + 6.6, 3, 3.5, 0.4, [140, 90, 45], 'Wood');
    part(root, 'DoorKnob', ox + 1.1, 2.75, oz + 7.0, 0.4, 0.4, 0.4, [255, 205, 60], 'Neon');
    detector(door);
    script(root, 'DoorScript', makeDoorSource('Door'), false);
    // Roof: two sloping wedges + ridge + chimney.
    wedge(root, 'RoofLeft', ox, 8, oz - 3.5, 17, 4, 7, [120, 60, 40], 'Brick', { yaw: Math.PI });
    wedge(root, 'RoofRight', ox, 8, oz + 3.5, 17, 4, 7, [120, 60, 40], 'Brick', { yaw: 0 });
    part(root, 'RoofRidge', ox, 10.2, oz, 17, 0.8, 1.4, [100, 48, 32], 'Brick');
    part(root, 'Chimney', ox + 5, 9, oz - 2.5, 1.5, 4, 1.5, [150, 70, 60], 'Brick');
    part(root, 'ChimneyCap', ox + 5, 11.1, oz - 2.5, 2, 0.4, 2, [90, 90, 90], 'Plastic');
    // Interior: table with legs + a glowing lamp ball.
    part(root, 'TableTop', ox - 3, 2.4, oz, 4, 0.4, 2, [150, 100, 55], 'Wood');
    var legPos = [[-1.7, -0.8], [1.7, -0.8], [-1.7, 0.8], [1.7, 0.8]];
    for (var l = 0; l < legPos.length; l++)
      part(root, 'TableLeg' + (l + 1), ox - 3 + legPos[l][0], 1.7, oz + legPos[l][1], 0.3, 1.2, 0.3, [120, 80, 45], 'Wood');
    part(root, 'LampStem', ox - 3, 2.9, oz, 0.2, 0.8, 0.2, [60, 60, 60], 'Plastic');
    part(root, 'Lamp', ox - 3, 3.4, oz, 1, 1, 1, [255, 230, 120], 'Neon', { shape: 'Ball', canCollide: false });
    // Path stones leading out of the doorway.
    for (var p = 0; p < 3; p++)
      part(root, 'PathStone' + (p + 1), ox, 0.15, oz + 9 + p * 2.6, 2.2, 0.3, 1.6, [150, 150, 150], 'Plastic');
    return root;
  }

  function buildObby(parent, ox, oz, name) {
    var root = rootInst('Folder', parent, name || 'Obby');
    part(root, 'Baseplate', ox, -1, oz, 80, 2, 80, [70, 70, 78], 'Plastic');
    // Lava field under the course (z from -30 to 8), kill script attached.
    var lava = part(root, 'Lava', ox, 0.15, oz - 11, 36, 0.3, 38, [255, 65, 20], 'Neon', { canCollide: true });
    script(lava, 'KillScript', KILL_SOURCE, false);
    // Raised safe spawn platform above the lava edge.
    part(root, 'SpawnPlatform', ox, 0.5, oz + 10, 12, 1, 12, [125, 125, 135], 'Plastic');
    spawnPart(root, 'SpawnLocation', ox, 1.5, oz + 10, 8, 1, 8, [0, 200, 180], 'Plastic');

    var rainbow = [
      [255, 60, 60], [255, 140, 40], [255, 200, 50], [120, 220, 80], [60, 190, 120],
      [50, 180, 220], [70, 120, 255], [140, 80, 255], [220, 80, 230], [255, 90, 170],
      [255, 90, 90], [255, 170, 60], [160, 230, 90], [90, 200, 255]
    ];
    var mats = ['Plastic', 'Wood', 'Brick'];
    var curveX = [0, -3, -5, -2, 2, 5, 3, 0, -3, -5, -2, 2, 4, 0];
    var placed = [];
    for (var i = 0; i < 14; i++) {
      var px = ox + curveX[i];
      var py = 2 + i * 0.9;
      var pz = oz + 3 - i * 2.6;
      var size = Math.round((6 - i * (3 / 13)) * 10) / 10;
      var mat = (i === 13) ? 'Neon' : mats[i % 3];
      var plat = part(root, 'Platform' + (i + 1), px, py, pz, size, 1, size, rainbow[i], mat);
      placed.push({ x: px, y: py, z: pz, size: size });
      if (i === 6 || i === 11) script(plat, 'MoveScript', makeMovingSource(px, py, pz), false);
      if (i === 4 || i === 9)
        spawnPart(root, 'Checkpoint' + (i + 1), px, py + 0.65, pz, 2.5, 0.3, 2.5, [60, 220, 90], 'Neon');
    }
    // Wedge ramps between a couple of platforms.
    var rampAt = [3, 8];
    for (var r = 0; r < rampAt.length; r++) {
      var a = placed[rampAt[r]], b = placed[rampAt[r] + 1];
      wedge(root, 'Ramp' + (r + 1), (a.x + b.x) / 2, (a.y + b.y) / 2 + 0.25, (a.z + b.z) / 2,
        4, 1.5, 3, [255, 170, 40], 'Wood', { yaw: (r === 0 ? 0 : Math.PI / 2) });
    }
    // Goal: podium past the last platform, arch, trophy boxes, heal script.
    var last = placed[13];
    var goalZ = last.z - 4.5;
    var podiumTop = last.y + 2;
    part(root, 'GoalPodium', last.x, last.y + 1, goalZ, 6, 2, 6, [150, 150, 155], 'Brick');
    var goalPlate = part(root, 'Goal', last.x, podiumTop + 0.2, goalZ, 4, 0.4, 4, [255, 200, 40], 'Neon');
    script(goalPlate, 'GoalScript', GOAL_SOURCE, false);
    part(root, 'ArchPillarLeft', last.x - 2.5, podiumTop + 2, goalZ, 0.8, 4, 0.8, [255, 200, 40], 'Neon');
    part(root, 'ArchPillarRight', last.x + 2.5, podiumTop + 2, goalZ, 0.8, 4, 0.8, [255, 200, 40], 'Neon');
    part(root, 'ArchBeam', last.x, podiumTop + 4.2, goalZ, 6, 0.8, 0.8, [255, 200, 40], 'Neon');
    part(root, 'TrophyBase', last.x, podiumTop + 0.9, goalZ - 1.8, 1.6, 1, 1.6, [120, 100, 60], 'Wood');
    part(root, 'TrophyStem', last.x, podiumTop + 1.7, goalZ - 1.8, 0.6, 0.8, 0.6, [255, 210, 60], 'Neon');
    part(root, 'TrophyCup', last.x, podiumTop + 2.6, goalZ - 1.8, 2, 1.2, 2, [255, 215, 60], 'Neon');
    // Bounce pad beside the podium on its own support column.
    part(root, 'BounceSupport', last.x + 5, podiumTop / 2, goalZ, 2, podiumTop, 2, [90, 90, 95], 'Plastic');
    var bounce = part(root, 'BouncePad', last.x + 5, podiumTop + 0.25, goalZ, 3, 0.5, 3, [60, 140, 255], 'Neon');
    script(bounce, 'BounceScript', makeBounceSource(55), false);
    return root;
  }

  function buildDummy(parent, ox, oz, name) {
    var root = rootInst('Model', parent, name || 'DummyNPC');
    part(root, 'LegLeft', ox - 0.5, 1, oz, 0.8, 2, 0.8, [60, 90, 180], 'Plastic');
    part(root, 'LegRight', ox + 0.5, 1, oz, 0.8, 2, 0.8, [60, 90, 180], 'Plastic');
    var torso = part(root, 'Torso', ox, 3.25, oz, 2, 2.5, 1, [80, 200, 120], 'Plastic');
    part(root, 'ArmLeft', ox - 1.4, 3.2, oz, 0.6, 2.2, 0.6, [255, 200, 150], 'Plastic');
    part(root, 'ArmRight', ox + 1.4, 3.2, oz, 0.6, 2.2, 0.6, [255, 200, 150], 'Plastic');
    part(root, 'Head', ox, 5.2, oz, 1.4, 1.4, 1.4, [255, 205, 155], 'Plastic', { shape: 'Ball' });
    part(root, 'Hair', ox, 5.95, oz, 1.5, 0.4, 1.5, [90, 55, 25], 'Plastic');
    var hum = addInst('Humanoid', root, 'Humanoid');
    safeSet(hum, 'MaxHealth', 100);
    safeSet(hum, 'Health', 100);
    detector(torso);
    script(root, 'NPCScript', NPC_SOURCE, false);
    return root;
  }

  /* PhysicsLab: a glass tank running the unified Sim (js/sim.js) at Play
     time — cellular water level, sand pile, wood, gas pocket — plus solid
     bodies that float/sink/bounce. The builder itself only lays Parts and
     one Script; the Script creates BF.Sim.createDemoScene at the tank's
     interior origin and syncs coarse fluid cells onto a pool of visual
     parts (FluidCell*) so the simulation is visible in the 3D view. */
  function makePhysicsSource(IX, FY, IZ) {
    return [
      'var root = script.Parent;',
      'var IX = ' + IX + ', FY = ' + FY + ', IZ = ' + IZ + ';',
      'function findDeep(parent, name) {',
      '  if (!parent) return null;',
      '  if (parent.Name === name) return parent;',
      '  var kids = parent.GetChildren ? parent.GetChildren() : [];',
      '  for (var i = 0; i < kids.length; i++) { var r = findDeep(kids[i], name); if (r) return r; }',
      '  return null;',
      '}',
      "if (!Sim || !Sim.createDemoScene) {",
      "  print('Physics Lab needs js/sim.js (the Sim module) - update BloxIt to run the fluids.');",
      '} else {',
      '  var scene = Sim.createDemoScene({ origin: { x: IX, y: FY, z: IZ } });',
      '  var grid = scene.grid;',
      "  var hideNames = ['WaterVolumeStatic', 'SandPileStatic', 'WoodStackStatic', 'GasPocketStatic'];",
      '  for (var h = 0; h < hideNames.length; h++) { var hp = findDeep(root, hideNames[h]); if (hp) hp.Transparency = 1; }',
      '  function linkBody(body, partName) {',
      '    var p = findDeep(root, partName);',
      '    if (p && body) { p.Position = new Vector3(body.position.x, body.position.y, body.position.z); body.part = p; }',
      '  }',
      "  linkBody(scene.bodies.crate, 'Crate');",
      "  linkBody(scene.bodies.rock, 'Rock');",
      "  linkBody(scene.bodies.ball, 'BeachBall');",
      "  linkBody(scene.bodies.buoy, 'Buoy');",
      "  var visuals = findDeep(root, 'FluidVisuals');",
      '  var pool = visuals && visuals.GetChildren ? visuals.GetChildren() : [];',
      "  var CELL_COLORS = { '2': [150, 100, 55], '3': [45, 130, 255], '4': [255, 110, 25], '5': [170, 140, 220], '6': [255, 150, 40], '7': [190, 225, 255], '8': [220, 200, 130] };",
      "  var CELL_TRANS = { '2': 0, '3': 0.45, '4': 0.05, '5': 0.6, '6': 0.05, '7': 0.15, '8': 0 };",
      '  function syncFluids() {',
      '    var idx = 0;',
      '    for (var cz = 1; cz < grid.d && idx < pool.length; cz += 2) {',
      '      for (var cy = 1; cy < grid.h && idx < pool.length; cy += 2) {',
      '        for (var cx = 1; cx < grid.w && idx < pool.length; cx += 2) {',
      '          var t = grid.getType(cx, cy, cz);',
      '          if (t === 0 || t === 1) continue;',
      '          var part = pool[idx++];',
      '          var w = grid.cellToWorld(cx, cy, cz);',
      '          part.Position = new Vector3(w.x, w.y, w.z);',
      "          var col = CELL_COLORS['' + t] || [255, 0, 255];",
      '          part.Color = Color3.fromRGB(col[0], col[1], col[2]);',
      "          part.Transparency = CELL_TRANS['' + t] !== undefined ? CELL_TRANS['' + t] : 0.2;",
      "          part.Material = (t === 4 || t === 6) ? 'Neon' : 'SmoothPlastic';",
      '        }',
      '      }',
      '    }',
      '    for (var k = idx; k < pool.length; k++) { pool[k].Transparency = 1; pool[k].Position = new Vector3(IX, FY - 25, IZ); }',
      '  }',
      '  syncFluids();',
      "  print('Physics Lab: LIVE! Solids float, sink and bounce; water, sand, gas and fire are simulating. Edit the Script to experiment!');",
      '  var frame = 0;',
      '  while (true) {',
      '    scene.world.step(1 / 60);',
      '    frame++;',
      '    if (frame % 5 === 0) syncFluids();',
      '    await wait(1 / 60);',
      '  }',
      '}'
    ].join('\n');
  }

  function buildPhysicsLab(parent, ox, oz, name) {
    var root = rootInst('Folder', parent, name || 'PhysicsLab');
    var IX = ox + 1, FY = 1, IZ = oz + 1; // tank interior min corner (grid origin)
    var W = 24, H = 18, D = 24;
    var cx = IX + W / 2, cz = IZ + D / 2, cy = FY + H / 2;
    // apron + tank floor + glass walls (CanCollide so the player bumps them)
    part(root, 'Apron', ox + 20, 0.25, oz + 13, 44, 0.5, 30, [118, 124, 130], 'Plastic');
    part(root, 'TankFloor', cx, FY - 0.5, cz, W + 2, 1, D + 2, [110, 112, 118], 'Metal');
    part(root, 'TankWallNorth', cx, cy, IZ - 0.5, W + 2, H, 1, [170, 220, 255], 'Glass', { transparency: 0.65 });
    part(root, 'TankWallSouth', cx, cy, IZ + D + 0.5, W + 2, H, 1, [170, 220, 255], 'Glass', { transparency: 0.65 });
    part(root, 'TankWallWest', IX - 0.5, cy, cz, 1, H, D + 2, [170, 220, 255], 'Glass', { transparency: 0.65 });
    part(root, 'TankWallEast', IX + W + 0.5, cy, cz, 1, H, D + 2, [170, 220, 255], 'Glass', { transparency: 0.65 });
    // neon rim so the tank reads as a machine
    part(root, 'RimNorth', cx, FY + H + 0.25, IZ - 0.5, W + 2, 0.5, 1, [60, 220, 255], 'Neon', { canCollide: false });
    part(root, 'RimSouth', cx, FY + H + 0.25, IZ + D + 0.5, W + 2, 0.5, 1, [60, 220, 255], 'Neon', { canCollide: false });
    // static previews of the sim contents (hidden by the script at Play)
    part(root, 'WaterVolumeStatic', IX + 6.5, FY + 3, IZ + 11.5, 11, 6, 20, [45, 130, 255], 'SmoothPlastic', { transparency: 0.45, canCollide: false });
    part(root, 'SandPileStatic', IX + 17.5, FY + 1.5, IZ + 5.5, 6, 3, 6, [220, 200, 130], 'Sand', { canCollide: false });
    part(root, 'WoodStackStatic', IX + 17.5, FY + 1, IZ + 16.5, 6, 2, 6, [150, 100, 55], 'Wood', { canCollide: false });
    part(root, 'GasPocketStatic', IX + 5.5, FY + 10.5, IZ + 5.5, 8, 2, 8, [170, 140, 220], 'SmoothPlastic', { transparency: 0.6, canCollide: false });
    // solid bodies driven by the sim script (anchored: the script owns them)
    part(root, 'Crate', IX + 6, FY + 10, IZ + 12, 2, 2, 2, [180, 130, 70], 'Wood');
    part(root, 'Rock', IX + 8, FY + 12, IZ + 18, 2, 2, 2, [120, 120, 130], 'Rock');
    part(root, 'BeachBall', IX + 15, FY + 13, IZ + 15, 2.4, 2.4, 2.4, [255, 90, 90], 'SmoothPlastic', { shape: 'Ball' });
    part(root, 'Buoy', IX + 18, FY + 9, IZ + 6, 1.8, 1.8, 1.8, [255, 170, 40], 'SmoothPlastic', { shape: 'Ball' });
    // fluid visual pool (script positions/colours these from the grid)
    var visuals = addInst('Folder', root, 'FluidVisuals');
    for (var i = 0; i < 288; i++) {
      part(visuals, 'FluidCell' + i, IX, FY - 25, IZ, 2, 2, 2, [255, 255, 255], 'SmoothPlastic',
        { anchored: true, canCollide: false, transparency: 1 });
    }
    // spawn pad beside the tank + sign
    spawnPart(root, 'SpawnLocation', ox + 38, 1, oz + 13, 6, 1, 6, [0, 200, 180], 'Plastic');
    part(root, 'SignPostLeft', ox - 2, 2.5, oz - 4, 0.6, 4, 0.6, [120, 80, 45], 'Wood');
    part(root, 'SignPostRight', ox + 10, 2.5, oz - 4, 0.6, 4, 0.6, [120, 80, 45], 'Wood');
    part(root, 'SignBoard', ox + 4, 5, oz - 4, 13, 3, 0.5, [60, 200, 220], 'Neon', { canCollide: false });
    script(root, 'PhysicsLabScript', makePhysicsSource(IX, FY, IZ), false);
    return root;
  }

  function buildShowcase(parent, ox, oz, name) {
    var root = rootInst('Folder', parent, name || 'Showcase');
    part(root, 'Baseplate', ox, -1, oz, 96, 2, 96, [96, 172, 78], 'Grass', { topSurface: 'Studs' });
    addBorder(root, ox, oz, 96, [255, 255, 255]);
    spawnPart(root, 'SpawnLocation', ox, 0.5, oz, 8, 1, 8, [0, 200, 180], 'Plastic');
    // Crossing roads with dashes.
    part(root, 'RoadX', ox, 0.1, oz, 96, 0.2, 8, [52, 52, 58], 'Plastic', { canCollide: false });
    part(root, 'RoadZ', ox, 0.12, oz, 8, 0.2, 96, [52, 52, 58], 'Plastic', { canCollide: false });
    for (var d = -4; d <= 4; d++) {
      if (d === 0) continue;
      part(root, 'DashX' + (d + 5), ox + d * 10, 0.25, oz, 3, 0.1, 0.6, [255, 220, 80], 'Neon', { canCollide: false });
      part(root, 'DashZ' + (d + 5), ox, 0.27, oz + d * 10, 0.6, 0.1, 3, [255, 220, 80], 'Neon', { canCollide: false });
    }
    // Anchor gadgets / features around the world.
    buildHouse(root, ox - 18, oz - 12, 'House');
    buildKillBrick(root, ox + 14, oz + 16, 'KillBrick');
    var bounce = part(root, 'BouncePad', ox - 14, 0.25, oz + 16, 4, 0.5, 4, [60, 140, 255], 'Neon');
    script(bounce, 'BounceScript', makeBounceSource(55), false);
    // Lava pool in the far corner.
    part(root, 'LavaPoolBase', ox + 36, -0.25, oz + 36, 18, 0.5, 18, [35, 35, 40], 'Plastic');
    var pool = part(root, 'LavaPool', ox + 36, 0.25, oz + 36, 16, 0.5, 16, [255, 70, 20], 'Neon');
    script(pool, 'KillScript', KILL_SOURCE, false);
    // Spinner: flat cylinder on a column.
    part(root, 'SpinnerColumn', ox + 14, 1, oz - 16, 1.5, 2, 1.5, [90, 90, 95], 'Plastic');
    var spinner = part(root, 'Spinner', ox + 14, 2.5, oz - 16, 6, 1, 6, [255, 190, 50], 'Neon', { shape: 'Cylinder' });
    script(spinner, 'SpinScript', SPINNER_SOURCE, false);
    // Mini obby staircase up to a viewing tower with a neon beacon.
    var stepColors = [[255, 90, 90], [255, 170, 60], [255, 220, 80], [120, 220, 90], [70, 160, 255]];
    for (var st = 0; st < 5; st++)
      part(root, 'Step' + (st + 1), ox + 15 + st * 3, 0.5 + st * 1.2, oz - 6, 3, 1 + st * 1.2, 3, stepColors[st], 'Plastic');
    var tx = ox + 33, tz = oz - 6;
    for (var lvl = 0; lvl < 4; lvl++)
      part(root, 'TowerLevel' + (lvl + 1), tx, 1.5 + lvl * 3, tz, 5 - lvl * 0.4, 3, 5 - lvl * 0.4, [150, 150, 160], 'Brick');
    part(root, 'TowerTop', tx, 13.5, tz, 8, 1, 8, [180, 180, 190], 'Plastic');
    part(root, 'BeaconPole', tx, 15, tz, 0.4, 2, 0.4, [70, 70, 70], 'Plastic');
    part(root, 'Beacon', tx, 16.5, tz, 1.6, 1.6, 1.6, [255, 80, 255], 'Neon', { shape: 'Ball', canCollide: false });
    // Sign board near spawn (posts + board + neon blocks standing in for lettering).
    part(root, 'SignPostLeft', ox - 4, 2, oz - 12, 0.6, 4, 0.6, [120, 80, 45], 'Wood');
    part(root, 'SignPostRight', ox + 4, 2, oz - 12, 0.6, 4, 0.6, [120, 80, 45], 'Wood');
    part(root, 'SignBoard', ox, 4.5, oz - 12, 12, 4, 0.5, [150, 100, 55], 'Wood');
    var signCols = [[255, 90, 90], [255, 210, 60], [80, 200, 255]];
    for (var b = 0; b < 3; b++)
      part(root, 'SignBlock' + (b + 1), ox - 3 + b * 3, 4.5, oz - 11.6, 2, 2.4, 0.3, signCols[b], 'Neon', { canCollide: false });
    buildDummy(root, ox + 5, oz + 7, 'DummyNPC');
    return root;
  }

  /* ---------------- public API ---------------- */
  function clearWorkspace(game) {
    if (!game || !game.Workspace) return;
    var kids = childrenOf(game.Workspace);
    for (var i = 0; i < kids.length; i++) destroyInst(kids[i]);
  }

  function originOf(opts) {
    var o = (opts && opts.origin) || {};
    return { x: num(o.x, 0), z: num(o.z, 0) };
  }

  function build(id, game, opts) {
    opts = opts || {};
    var org = originOf(opts);
    var parent = opts.parent || (game && game.Workspace) || undefined;
    var rootName = opts.name || undefined;
    switch (id) {
      case 'baseplate': return buildBaseplate(parent, org.x, org.z, rootName || 'Baseplate');
      case 'killbrick': return buildKillBrick(parent, org.x, org.z, rootName || 'KillBrick');
      case 'lavafloor': return buildLavaFloor(parent, org.x, org.z, rootName || 'LavaFloor');
      case 'door': return buildButtonDoor(parent, org.x, org.z, rootName || 'ButtonDoor');
      case 'house': return buildHouse(parent, org.x, org.z, rootName || 'House');
      case 'obby': return buildObby(parent, org.x, org.z, rootName || 'Obby');
      case 'showcase': return buildShowcase(parent, org.x, org.z, rootName || 'Showcase');
      case 'physics': return buildPhysicsLab(parent, org.x, org.z, rootName || 'PhysicsLab');
      case 'platformer': return BF.Platformer
        ? BF.Platformer.build(game, { origin: org, name: rootName })
        : (function () { throw new Error('Platformer module unavailable (js/platformer.js)'); })();
      default: throw new Error('Unknown template id: ' + id);
    }
  }

  function buildExample(name, game) {
    if (name === 'empty') {
      clearWorkspace(game);
      var root = rootInst('Folder', game && game.Workspace, 'EmptyPlace');
      return root;
    }
    return build(name, game);
  }

  function getService(game, name) {
    if (!game) return null;
    if (game[name]) return game[name];
    var found = findChildByName(game, name);
    if (found) return found;
    try {
      var s = BF.Instance.new('Folder', game);
      safeSet(s, 'Name', name);
      return s;
    } catch (e) { return null; }
  }

  function buildDefaultPlace(game) {
    clearWorkspace(game);
    var root = build('showcase', game);
    var starterGui = getService(game, 'StarterGui');
    if (starterGui) {
      var oldGui = findChildByName(starterGui, 'WelcomeGui');
      if (oldGui) destroyInst(oldGui);
      var gui = addInst('ScreenGui', starterGui, 'WelcomeGui');
      var label = addInst('TextLabel', gui, 'WelcomeLabel');
      safeSet(label, 'Text', 'Welcome to BloxIt!');
      var button = addInst('TextButton', gui, 'SpawnButton');
      safeSet(button, 'Text', 'Spawn Ball');
      localScript(gui, 'WelcomeScript', WELCOME_LOCAL_SOURCE, false);
    }
    var sss = getService(game, 'ServerScriptService');
    if (sss) {
      var oldWelcome = findChildByName(sss, 'ServerWelcome');
      if (oldWelcome) destroyInst(oldWelcome);
      script(sss, 'ServerWelcome', SERVER_WELCOME_SOURCE, false);
    }
    return root;
  }

  BF.Templates = {
    list: [
      { id: 'baseplate', label: 'Baseplate', description: 'A flat grass baseplate with a spawn pad and neon border trim.' },
      { id: 'obby', label: 'Obstacle Course (Obby)', description: 'A lava-floored rainbow obstacle course with moving platforms, checkpoints and a trophy goal.' },
      { id: 'showcase', label: 'Showcase World', description: 'A ready-made world with roads, a house, mini obby tower, gadgets and a dummy NPC.' },
      { id: 'house', label: 'Blocky House', description: 'A brick house with glass windows, working door, tiled roof, chimney and furnished interior.' },
      { id: 'killbrick', label: 'Kill Brick', description: 'A floating neon brick that damages any character who touches it.' },
      { id: 'door', label: 'Button Door', description: 'A stone doorway opened and closed by clicking its red button pedestal.' },
      { id: 'lavafloor', label: 'Lava Floor', description: 'A glowing lava slab on a dark base that damages characters who touch it.' },
      { id: 'physics', label: 'Physics Lab', description: 'A glass tank with live solid, liquid and gas simulation: floaters, sinkers, a beach ball, water, sand and gas. Press Play!' }
    ],
    clearWorkspace: clearWorkspace,
    build: build,
    buildExample: buildExample,
    buildDefaultPlace: buildDefaultPlace
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = BF;
})(typeof window !== 'undefined' ? window : globalThis);
