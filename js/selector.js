/*
 * BloxIt selector.js — player-mode Game Selector (Electron desktop Player app).
 * Loaded before main.js; main.js calls BF.Selector.init(engine) ONLY when
 * the URL mode is 'player' (?mode=player). In every other mode (or in Node)
 * init() is a no-op returning false.
 *
 * Engine API used: { game, renderer, isPlaying(), play(), stop(),
 *                    savePlaceData(), loadPlaceData(data), output(level, msg) }
 * Bundled plays deliberately never call savePlaceData(), so playing a
 * bundled game cannot overwrite the user's own saved place.
 */
(function (global) {
  'use strict';

  var BF = global.BF || (global.BF = {});

  var SAVE_KEY = 'bloxit_place_v1';

  var BUNDLED = [
    { id: 'obby', emoji: '🏃‍♂️', name: 'Obstacle Course', desc: 'Jump the rainbow platforms. Don\'t touch the lava!' },
    { id: 'showcase', emoji: '🌈', name: 'Rainbow World', desc: 'Everything in one magical place.' },
    { id: 'house', emoji: '🏠', name: 'Blocky House', desc: 'Explore a cosy brick house.' },
    { id: 'baseplate', emoji: '🌱', name: 'Green Baseplate', desc: 'A blank garden world.' },
    { id: 'physics', emoji: '🌊', name: 'Physics Lab', desc: 'Live water, sand, gas and floating solids. Press Play!' },
    { id: 'platformer', emoji: '🎀', name: 'Chibi Platformer', desc: 'Dance, jump and collect coins with a fully rigged chibi.' }
  ];

  var engineRef = null;
  var sectionEl = null;
  var gridEl = null;
  var errorEl = null;

  /* ---------------- mode ---------------- */

  function isPlayerMode() {
    try {
      if (typeof window === 'undefined' || !window.location) return false;
      return new URLSearchParams(window.location.search).get('mode') === 'player';
    } catch (e) {
      return false;
    }
  }

  /* ---------------- small helpers ---------------- */

  function errText(e) {
    return (e && e.message) ? e.message : String(e);
  }

  function safeOutput(level, msg) {
    if (engineRef && typeof engineRef.output === 'function') {
      try { engineRef.output(level, msg); } catch (e) { /* output is best-effort */ }
    }
  }

  function showError(msg) {
    if (errorEl) {
      errorEl.textContent = msg || '';
      errorEl.style.display = msg ? 'block' : 'none';
    }
  }

  function clearError() {
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.style.display = 'none';
    }
  }

  function hasSavedGame() {
    try {
      if (typeof localStorage === 'undefined') return false;
      return !!localStorage.getItem(SAVE_KEY);
    } catch (e) {
      return false;
    }
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  /* ---------------- playing ---------------- */

  function playBundled(game) {
    clearError();
    try {
      if (!engineRef) throw new Error('Engine unavailable');
      if (engineRef.stop && engineRef.isPlaying && engineRef.isPlaying()) engineRef.stop();
      if (!BF.Templates) throw new Error('Game templates unavailable');
      BF.Templates.clearWorkspace(engineRef.game);
      if (game.id === 'showcase' && BF.Templates.buildDefaultPlace) BF.Templates.buildDefaultPlace(engineRef.game);
      else BF.Templates.build(game.id, engineRef.game);
      if (engineRef.renderer && engineRef.renderer.sync) engineRef.renderer.sync();
      safeOutput('info', '▶ ' + game.name + ' — have fun!');
      engineRef.play();
    } catch (e) {
      var msg = 'Could not start game: ' + errText(e);
      safeOutput('error', msg);
      showError(msg);
    }
  }

  function playSaved() {
    clearError();
    try {
      if (!engineRef || typeof engineRef.play !== 'function') throw new Error('Play unavailable');
      engineRef.play();
    } catch (e) {
      var msg = 'Could not start game: ' + errText(e);
      safeOutput('error', msg);
      showError(msg);
    }
  }

  /* ---------------- cards ---------------- */

  function makeCard(game, onPlay) {
    var card = el('div', 'bf-games-card');
    card.appendChild(el('div', 'bf-games-emoji', game.emoji));
    card.appendChild(el('div', 'bf-games-name', game.name));
    card.appendChild(el('div', 'bf-games-desc', game.desc));
    var btn = el('button', 'bf-games-play', '▶ Play');
    btn.type = 'button';
    btn.addEventListener('click', function () { onPlay(); });
    card.appendChild(btn);
    return card;
  }

  function renderCards() {
    if (!gridEl) return;
    while (gridEl.firstChild) gridEl.removeChild(gridEl.firstChild);
    if (hasSavedGame()) {
      gridEl.appendChild(makeCard(
        { emoji: '💾', name: 'My Saved Game', desc: 'The place you saved last time.' },
        playSaved
      ));
    }
    BUNDLED.forEach(function (game) {
      gridEl.appendChild(makeCard(game, function () { playBundled(game); }));
    });
  }

  /* ---------------- import ---------------- */

  function applyImportedData(data) {
    if (!engineRef || typeof engineRef.loadPlaceData !== 'function') {
      throw new Error('Import unavailable (loadPlaceData missing)');
    }
    engineRef.loadPlaceData(data);
    if (typeof engineRef.savePlaceData === 'function') engineRef.savePlaceData();
    renderCards();
    clearError();
    safeOutput('info', 'Game imported! Press ▶ Play on My Saved Game.');
  }

  function reportImportError(prefix, e) {
    var msg = prefix + errText(e);
    safeOutput('error', msg);
    showError(msg);
  }

  function readFileText(file, done, fail) {
    if (file && typeof file.text === 'function') {
      var p = null;
      try { p = file.text(); } catch (e) { fail(e); return; }
      if (typeof p === 'string') { done(p); return; }
      if (p && typeof p.then === 'function') {
        p.then(done, fail);
        return;
      }
      done(String(p === null || p === undefined ? '' : p));
      return;
    }
    if (typeof FileReader !== 'undefined') {
      var reader = new FileReader();
      reader.onload = function () { done(String(reader.result || '')); };
      reader.onerror = function () { fail(new Error('Could not read file')); };
      try { reader.readAsText(file); } catch (e) { fail(e); }
      return;
    }
    fail(new Error('Could not read file'));
  }

  function importFile() {
    clearError();
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.bfplace,application/json';
    input.className = 'bf-games-file-input';
    input.id = 'bfGamesFileInput';
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (input.parentNode) input.parentNode.removeChild(input);
      if (!file) return;
      readFileText(file, function (text) {
        try {
          var data = JSON.parse(text);
          applyImportedData(data);
        } catch (e) {
          reportImportError('Could not import game: ', e);
        }
      }, function (e) {
        reportImportError('Could not import game: ', e);
      });
    });
    if (sectionEl) sectionEl.appendChild(input);
    else if (document.body) document.body.appendChild(input);
    input.click();
  }

  function importShareCode() {
    clearError();
    var code = null;
    try {
      if (typeof prompt === 'function') code = prompt('Paste a BloxIt share code (BF1.…):');
    } catch (e) {
      code = null;
    }
    if (code === null || code === undefined) return;
    code = String(code).trim();
    if (!code) return;
    try {
      if (!BF.Network || typeof BF.Network.decodeShareCode !== 'function') {
        throw new Error('Share codes unavailable');
      }
      var data = BF.Network.decodeShareCode(code);
      applyImportedData(data);
    } catch (e) {
      reportImportError('Could not import share code: ', e);
    }
  }

  /* Optional model slot: load a user-authored rig description for the
     Chibi Platformer. The file never leaves the browser (no fetch/CORS). */
  function importRig() {
    clearError();
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.rig.json,application/json';
    input.className = 'bf-games-file-input';
    input.id = 'bfGamesRigInput';
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      if (input.parentNode) input.parentNode.removeChild(input);
      if (!file) return;
      readFileText(file, function (text) {
        if (!BF.Platformer || !BF.Platformer.loadRigText) {
          reportImportError('Could not load rig: ', new Error('Platformer module unavailable'));
          return;
        }
        var res = BF.Platformer.loadRigText(text);
        if (!res.ok) {
          reportImportError('Could not load rig: ', new Error((res.errors || []).join('; ')));
          return;
        }
        safeOutput('info', '🎀 Rig loaded — play Chibi Platformer to see it dance!');
      }, function (e) { reportImportError('Could not load rig: ', e); });
    });
    if (sectionEl) sectionEl.appendChild(input);
    else if (document.body) document.body.appendChild(input);
    input.click();
  }

  /* ---------------- init ---------------- */

  function hideById(id) {
    var node = document.getElementById(id);
    if (node) node.style.display = 'none';
  }

  function init(engine) {
    engineRef = engine || null;
    if (typeof document === 'undefined') return false;
    if (!isPlayerMode()) return false;

    hideById('btnStudio');
    hideById('btnCreator');

    var existing = document.getElementById('bfGamesSection');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var card = null;
    var btns = null;
    try { card = document.querySelector('.startCard'); } catch (e) { card = null; }
    try { btns = card ? card.querySelector('.startBtns') : document.querySelector('.startBtns'); }
    catch (e) { btns = null; }

    var section = el('div', 'bf-games-section');
    section.id = 'bfGamesSection';

    var title = el('h2', 'bf-games-title', '🎮 Choose a game');
    var sub = el('div', 'bf-games-sub', 'Pick a world, press Play — that\'s it!');

    var grid = el('div', 'bf-games-grid');
    grid.id = 'bfGamesGrid';

    var importRow = el('div', 'bf-games-import-row');
    var fileBtn = el('button', 'bf-games-import-btn', '📂 Import .bfplace file…');
    fileBtn.type = 'button';
    fileBtn.id = 'bfGamesImportFile';
    fileBtn.addEventListener('click', importFile);
    var codeBtn = el('button', 'bf-games-import-btn', '🔑 Import Share Code…');
    codeBtn.type = 'button';
    codeBtn.id = 'bfGamesImportCode';
    codeBtn.addEventListener('click', importShareCode);
    var rigBtn = el('button', 'bf-games-import-btn', '🎀 Load rig JSON…');
    rigBtn.type = 'button';
    rigBtn.id = 'bfGamesRigBtn';
    rigBtn.addEventListener('click', importRig);
    importRow.appendChild(fileBtn);
    importRow.appendChild(codeBtn);
    importRow.appendChild(rigBtn);

    var error = el('div', 'bf-games-error');
    error.id = 'bfGamesError';
    error.style.display = 'none';

    section.appendChild(title);
    section.appendChild(sub);
    section.appendChild(grid);
    section.appendChild(importRow);
    section.appendChild(error);
    sectionEl = section;
    gridEl = grid;
    errorEl = error;

    if (btns && btns.parentNode) {
      if (btns.nextSibling) btns.parentNode.insertBefore(section, btns.nextSibling);
      else btns.parentNode.appendChild(section);
    } else if (card) {
      card.appendChild(section);
    } else {
      var startScreen = document.getElementById('startScreen');
      if (!startScreen) {
        sectionEl = null;
        gridEl = null;
        errorEl = null;
        return false;
      }
      startScreen.appendChild(section);
    }

    renderCards();
    return true;
  }

  BF.Selector = {
    init: init,
    isPlayerMode: isPlayerMode
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = BF;
})(typeof window !== 'undefined' ? window : globalThis);
