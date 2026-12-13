'use strict';
/*
 * BloxIt Game Selector tests (Node, no DOM).
 * Loads the real js/core.js (same loader pattern as tests/scripting.test.js)
 * plus js/selector.js; in Node there is no window/document, so player mode
 * must be off and init() must be a harmless no-op.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const rootDir = path.join(__dirname, '..');

global.BF = global.BF || {};
const corePath = path.join(rootDir, 'js', 'core.js');
assert.ok(fs.existsSync(corePath), 'js/core.js must exist');
vm.runInThisContext(fs.readFileSync(corePath, 'utf8'), { filename: corePath });

const selectorPath = path.join(rootDir, 'js', 'selector.js');
assert.ok(fs.existsSync(selectorPath), 'js/selector.js must exist');
vm.runInThisContext(fs.readFileSync(selectorPath, 'utf8'), { filename: selectorPath });

const BF = global.BF;
assert.ok(BF.Selector, 'BF.Selector must be defined by selector.js');
assert.strictEqual(typeof BF.Selector.init, 'function', 'BF.Selector.init must be a function');
assert.strictEqual(typeof BF.Selector.isPlayerMode, 'function', 'BF.Selector.isPlayerMode must be a function');

assert.strictEqual(typeof window, 'undefined', 'test env must have no window');
assert.strictEqual(typeof document, 'undefined', 'test env must have no document');
assert.strictEqual(BF.Selector.isPlayerMode(), false, 'isPlayerMode() must be false in Node (no location)');
assert.strictEqual(BF.Selector.init({}), false, 'init({}) must return false without document');
assert.strictEqual(BF.Selector.init(), false, 'init() must return false without document');

const src = fs.readFileSync(selectorPath, 'utf8');
assert.ok(src.includes('bfGamesSection'), 'selector.js source must contain bfGamesSection');
assert.ok(src.includes('decodeShareCode'), 'selector.js source must contain decodeShareCode');
assert.ok(src.includes('clearWorkspace'), 'selector.js source must contain clearWorkspace');
assert.ok(src.includes('bloxit_place_v1'), 'selector.js source must reference the saved-place key');
assert.ok(src.split('\n').length < 450, 'selector.js must stay under 450 lines');

const cssPath = path.join(rootDir, 'css', 'selector.css');
assert.ok(fs.existsSync(cssPath), 'css/selector.css must exist');
const css = fs.readFileSync(cssPath, 'utf8');
assert.ok(css.includes('#bfGamesSection'), 'selector.css must scope styles to #bfGamesSection');
assert.ok(css.split('\n').length < 250, 'selector.css must stay under 250 lines');

console.log('PASS selector loads, isPlayerMode()===false in Node, init()===false without document');
console.log('PASS selector.js source smoke (bfGamesSection / decodeShareCode / clearWorkspace)');
console.log('ALL PASS');
