'use strict';
/* BloxIt network tests: node bloxit/tests/network.test.js */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const jsDir = path.join(__dirname, '..', 'js');
function load(name, envKey) {
  const p = envKey && process.env[envKey] ? process.env[envKey] : path.join(jsDir, name);
  assert.ok(fs.existsSync(p), 'missing dependency file: ' + p);
  vm.runInThisContext(fs.readFileSync(p, 'utf8'), { filename: p });
}
load('core.js', 'BLOXIT_CORE');
load('physics.js', 'BLOXIT_PHYSICS');
load('network.js', 'BLOXIT_NETWORK');

const BF = globalThis.BF;
assert.ok(BF, 'BF global exists');
assert.ok(BF.Network, 'BF.Network exists');
assert.ok(BF.Chat, 'BF.Chat exists');
assert.ok(BF.Physics && typeof BF.Physics.stepCharacter === 'function', 'BF.Physics loaded');

function vec(x, y, z) {
  const V = BF.Vector3;
  try { return new V(x, y, z); } catch (e) {}
  if (V && typeof V.new === 'function') return V.new(x, y, z);
  return V(x, y, z);
}
function svc(game, name) {
  return game[name] || (typeof game.GetService === 'function' ? game.GetService(name) : null) ||
    (typeof game.getService === 'function' ? game.getService(name) : null);
}
function setPart(inst, props) {
  for (const [k, v] of Object.entries(props)) { try { inst[k] = v; } catch (e) {} }
  return inst;
}
function distXZ(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

(async function main() {
  let passed = 0;
  const ok = (name) => { passed++; console.log('ok -', name); };

  // rng determinism
  const r1 = BF.Network.rng(12345), r2 = BF.Network.rng(12345);
  for (let i = 0; i < 20; i++) { const a = r1(), b = r2(); assert.equal(a, b); assert.ok(a >= 0 && a < 1); }
  ok('rng mulberry32 deterministic in [0,1)');

  // share codes
  const payload = { name: 'Tester', health: 100, pos: [1, 2, 3], nested: { a: 'héllo ⚔' } };
  const code = BF.Network.makeShareCode(payload);
  assert.ok(code.startsWith('BF1.'));
  assert.deepEqual(BF.Network.decodeShareCode(code), payload);
  assert.deepEqual(BF.Network.decodeShare(code), payload);
  const tampered = code.slice(0, -1) + (code.endsWith('0') ? '1' : '0');
  assert.throws(() => BF.Network.decodeShareCode(tampered), /Invalid BloxIt share code/);
  assert.throws(() => BF.Network.decodeShareCode('XX1.' + code.slice(4)), /Invalid BloxIt share code/);
  assert.throws(() => BF.Network.decodeShareCode('BF1.notjson.00000000'), /Invalid BloxIt share code/);
  ok('share code roundtrip + tamper/prefix throws');

  // chat filter / cap / empty
  BF.Chat.clear();
  let heard = null;
  if (BF.Chat.MessageReceived && typeof BF.Chat.MessageReceived.Connect === 'function') {
    BF.Chat.MessageReceived.Connect((m) => { heard = m; });
  } else if (BF.Chat.MessageReceived && typeof BF.Chat.MessageReceived.connect === 'function') {
    BF.Chat.MessageReceived.connect((m) => { heard = m; });
  }
  const cm = BF.Chat.post('Tester', '  what the fuck, shit!  ');
  assert.ok(cm && cm.text.includes('****'), 'profanity starred: ' + (cm && cm.text));
  assert.ok(!/fuck|shit/i.test(cm.text));
  assert.equal(heard && heard.text, cm.text);
  assert.equal(BF.Chat.post('Tester', '   '), null);
  const long = BF.Chat.post('Tester', 'x'.repeat(300));
  assert.equal(long.text.length, 200);
  BF.Chat.clear();
  for (let i = 0; i < 105; i++) BF.Chat.post('Tester', 'm' + i);
  assert.equal(BF.Chat.messages.length, 100);
  ok('chat trim/filter/200-cap/empty-null/100-cap/signal');

  // world + server movement/gravity/fall-respawn
  const game = BF.createDataModel();
  const workspace = svc(game, 'Workspace');
  const playersSvc = svc(game, 'Players');
  assert.ok(workspace, 'Workspace service');
  assert.ok(playersSvc, 'Players service');

  const base = setPart(BF.Instance.new('Part', workspace), {
    Name: 'Baseplate', Anchored: true, CanCollide: true,
    Position: vec(0, -0.5, 0), Size: vec(64, 1, 64)
  });
  assert.ok(base);
  const spawn = setPart(BF.Instance.new('SpawnLocation', workspace), {
    Name: 'Spawn', Anchored: true, CanCollide: true,
    Position: vec(0, 0.5, 0), Size: vec(6, 1, 6)
  });
  assert.ok(spawn);

  const server = new BF.Network.Server(game);
  let added = null;
  if (server.PlayerAdded && typeof server.PlayerAdded.Connect === 'function') server.PlayerAdded.Connect((p) => { added = p; });
  else if (server.PlayerAdded && typeof server.PlayerAdded.connect === 'function') server.PlayerAdded.connect((p) => { added = p; });

  const rec = server.spawnPlayer('Tester');
  assert.ok(rec && rec.id >= 1);
  assert.equal(rec.player.Name, 'Tester');
  assert.equal(rec.player.DisplayName, 'Tester');
  assert.ok(rec.player.UserId >= 1000);
  assert.ok(rec.character && rec.root && rec.humanoid, 'character rig built');
  assert.equal(rec.humanoid.Health, 100);
  assert.equal(rec.humanoid.WalkSpeed, 16);
  assert.ok(added, 'PlayerAdded fired');

  const startX = rec.state.position.x;
  server.setInput(rec.id, { vx: 16, vz: 0, jump: false });
  for (let i = 0; i < 60; i++) server.step(1 / 60);
  assert.ok(rec.state.position.x - startX > 10, 'moved +x >10, dx=' + (rec.state.position.x - startX));
  ok('spawn + setInput movement 16 studs/s for 1s');

  server.setInput(rec.id, { vx: 0, vz: 0, jump: false });
  let grounded = false;
  for (let i = 0; i < 240; i++) { server.step(1 / 60); if (rec.state.grounded) { grounded = true; break; } }
  assert.ok(grounded, 'eventually grounded');
  ok('gravity lands grounded');

  // jump sanity (separate, light-touch)
  server.setInput(rec.id, { vx: 0, vz: 0, jump: true });
  server.step(1 / 60);
  ok('jump step does not throw');

  // fall death -> respawn near spawn with full health
  rec.state.position = vec(rec.state.position.x, -100, rec.state.position.z);
  server.setInput(rec.id, { vx: 0, vz: 0, jump: false });
  for (let i = 0; i < 240; i++) server.step(1 / 60); // 4s: death + 2s deadTimer + fall to ground
  assert.equal(rec.humanoid.Health, 100, 'respawned at full health');
  assert.ok(rec.state.position.y > -10, 'respawned above void, y=' + rec.state.position.y);
  assert.ok(Math.hypot(rec.state.position.x - 0, rec.state.position.z - 0) < 30,
    'respawned near spawn, x/z=' + rec.state.position.x + ',' + rec.state.position.z);
  ok('fall death (y=-100) respawns near spawn at 100hp');

  // bots move
  const bots = server.attachBots(2);
  assert.equal(bots.length, 2);
  const botRec = bots[0];
  assert.ok(botRec.bot, 'bot brain attached');
  const botStart = { x: botRec.state.position.x, y: botRec.state.position.y, z: botRec.state.position.z };
  for (let i = 0; i < 180; i++) server.step(1 / 60);
  assert.ok(distXZ(botRec.state.position, botStart) > 1,
    'bot moved in 3s, dist=' + distXZ(botRec.state.position, botStart));
  ok('bot moves under server.step');

  // loopback latency + client welcome/input/snapshot
  const lb = BF.Network.createLoopback(1);
  const srv2 = new BF.Network.Server(game, { transport: lb.serverTransport });
  const cli = new BF.Network.Client(lb.clientTransport, 'LoopTester');
  let snapshots = 0;
  const onSnap = cli.onSnapshot;
  if (onSnap && typeof onSnap.Connect === 'function') onSnap.Connect(() => { snapshots++; });
  else if (onSnap && typeof onSnap.connect === 'function') onSnap.connect(() => { snapshots++; });
  await cli.connect();
  const rec2 = srv2.spawnPlayer('LoopTester');
  assert.equal(cli.id, null, 'welcome not delivered before tick (latency=1)');
  lb.tick(1);
  assert.equal(cli.id, rec2.id, 'welcome delivered after 1 tick');
  cli.sendInput({ vx: 8, vz: 0, jump: false });
  lb.tick(1);
  const srv2Rec = srv2.getPlayerByName('LoopTester');
  assert.ok(srv2Rec && Math.abs(srv2Rec.input.vx - 8) < 1e-9, 'server received client input, vx=' + (srv2Rec && srv2Rec.input.vx));
  srv2.step(1 / 60);
  lb.tick(1);
  assert.ok(snapshots >= 1, 'client onSnapshot fired');
  assert.ok(cli.players.has(rec2.id), 'client snapshot map has player');
  ok('loopback latency + welcome/input/snapshot roundtrip');

  // raw loopback latency=2 ordering
  const lb2 = BF.Network.createLoopback(2);
  const got = [];
  lb2.clientTransport.onMessage = (m) => got.push(m);
  lb2.serverTransport.send({ hello: 'world' });
  lb2.tick(1);
  assert.equal(got.length, 0, 'latency2: nothing after 1 tick');
  lb2.tick(1);
  assert.equal(got.length, 1);
  assert.deepEqual(got[0], { hello: 'world' });
  ok('loopback latency=2 delivers on 2nd tick, deep-cloned');

  // LoopbackPair class surface
  const pair = new BF.Network.LoopbackPair(0);
  assert.ok(pair.client && pair.server && Array.isArray(pair.client._queue));
  ok('LoopbackPair endpoints');

  // WebSocket transport guard (no real connection attempted)
  const wst = new BF.Network.WebSocketTransport('ws://127.0.0.1:9/bloxit');
  assert.equal(wst.state, 'closed');
  assert.equal(typeof wst.connect, 'function');
  if (typeof globalThis.WebSocket === 'undefined') {
    await assert.rejects(wst.connect());
    assert.equal(wst.state, 'error');
    ok('WebSocket undefined -> error state, rejected promise');
  } else {
    ok('WebSocketTransport constructible (guard skipped, WebSocket exists)');
  }

  // removePlayer
  assert.ok(server.removePlayer(rec.id));
  assert.equal(server.getPlayerByName('Tester'), null);
  ok('removePlayer');

  console.log('\nAll network tests passed (' + passed + ' groups).');
})().catch((e) => { console.error('\nNETWORK TEST FAILURE:', e && e.stack ? e.stack : e); process.exit(1); });
