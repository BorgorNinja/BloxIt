'use strict';
/*
 * One-command desktop build: icons -> BloxItPlayer (dir) -> BloxItStudio (dir)
 * -> master NSIS installer dist\BloxIt-Setup.exe containing BOTH apps.
 *
 *   node scripts/build-desktop.js              icons + both apps + installer
 *   node scripts/build-desktop.js --installer  same (explicit)
 *   node scripts/build-desktop.js --no-installer
 *                                              icons + both apps only (no setup.exe)
 *   npm run desktop:installer                  same as --installer
 *
 * makensis is located (in order) in the electron-builder NSIS download cache
 * (%LOCALAPPDATA%\electron-builder\Cache\nsis* , any depth, newest first), in
 * the usual NSIS install folders, then on PATH (`where makensis`). If it is
 * not found anywhere, it is fetched by running one throwaway electron-builder
 * NSIS build of the player config (electron-builder downloads NSIS to its
 * cache for that target) and deleting the throwaway setup files afterwards.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const buildInstaller = !args.includes('--no-installer');

function sleepSync(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch (e) {
    const end = Date.now() + ms;
    while (Date.now() < end) { /* busy-wait fallback */ }
  }
}

function run(cmd, label) {
  console.log('\n=== [build-desktop] ' + label + ' ===');
  console.log('$ ' + cmd);
  try {
    execSync(cmd, { cwd: ROOT, stdio: 'inherit' });
  } catch (err) {
    const code = (err && typeof err.status === 'number' && err.status) ? err.status : 1;
    console.error('\n[build-desktop] FAILED: ' + label + ' (exit ' + code + ')');
    console.error('[build-desktop] Stopping. Fix the error above and rerun: node scripts/build-desktop.js');
    process.exit(code);
  }
}

/*
 * js/render.js and js/gl.js are (sometimes) rewritten by other agents; at
 * build time they might be caught mid-write. Syntax-check them and retry a
 * few times before giving up. Never edit those files from here.
 */
function checkJsSyntaxWithRetry() {
  const files = ['js/render.js', 'js/gl.js'];
  const attempts = 6;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let ok = true;
    for (const f of files) {
      try {
        execSync('"' + process.execPath + '" --check "' + f + '"', { cwd: ROOT, stdio: 'pipe' });
      } catch (err) {
        ok = false;
        console.error('[build-desktop] node --check failed for ' + f + ' (attempt ' + attempt + '/' + attempts + ')');
        if (err && err.stderr) console.error(String(err.stderr).trim());
      }
    }
    if (ok) {
      console.log('[build-desktop] syntax OK: js/render.js, js/gl.js');
      return;
    }
    if (attempt < attempts) {
      console.warn('[build-desktop] Files may be mid-rewrite by another agent; waiting 10s and retrying...');
      sleepSync(10000);
    }
  }
  console.error('[build-desktop] FAILED: js/render.js / js/gl.js still do not parse after ' + attempts + ' attempts.');
  console.error('[build-desktop] Wait for the other agents to finish, then rerun.');
  process.exit(1);
}

function walkFind(dir, filename, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return;
  }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkFind(full, filename, out);
    } else if (ent.isFile() && ent.name.toLowerCase() === filename.toLowerCase()) {
      out.push(full);
    }
  }
}

function findMakensis() {
  // 1) electron-builder NSIS cache (any depth, newest first). Cache layout
  //    varies by electron-builder version: Cache\nsis\... (old) or
  //    Cache\nsis-<version>\<extracted>\makensis.exe (current), so search
  //    every top-level Cache entry whose name starts with "nsis".
  const cacheDir = process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, 'electron-builder', 'Cache')
    : null;
  if (cacheDir && fs.existsSync(cacheDir)) {
    const found = [];
    let top = [];
    try {
      top = fs.readdirSync(cacheDir, { withFileTypes: true });
    } catch (e) {
      top = [];
    }
    for (const ent of top) {
      if (/^nsis/i.test(ent.name)) {
        walkFind(path.join(cacheDir, ent.name), 'makensis.exe', found);
      }
    }
    if (found.length) {
      found.sort(function (a, b) {
        return fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs;
      });
      return found[0];
    }
  }
  // 2) Usual NSIS install locations
  const known = [
    'C:\\Program Files (x86)\\NSIS\\makensis.exe',
    'C:\\Program Files\\NSIS\\makensis.exe',
  ];
  for (const p of known) {
    if (fs.existsSync(p)) return p;
  }
  // 3) PATH
  try {
    const out = execSync('where makensis', { cwd: ROOT, stdio: 'pipe' }).toString();
    const lines = out.split(/\r?\n/).map(function (s) { return s.trim().replace(/^"|"$/g, ''); }).filter(Boolean);
    for (const line of lines) {
      if (fs.existsSync(line)) return line;
    }
    if (lines.length) return lines[0];
  } catch (e) {
    /* not on PATH */
  }
  return null;
}

function cleanupThrowawayPlayerNsis() {
  const dir = path.join(ROOT, 'dist', 'player');
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return;
  }
  for (const ent of entries) {
    if (ent.isFile() && /\.(exe|blockmap)$/i.test(ent.name)) {
      const full = path.join(dir, ent.name);
      try {
        fs.unlinkSync(full);
        console.log('[build-desktop] removed throwaway NSIS-build file: ' + full);
      } catch (e) {
        console.warn('[build-desktop] could not remove throwaway file ' + full + ': ' + e.message);
      }
    }
  }
}

function ensureMakensis() {
  let mk = findMakensis();
  if (mk) return mk;
  console.log('[build-desktop] makensis not found in the electron-builder NSIS cache, NSIS install folders, or PATH.');
  console.log('[build-desktop] Fetching NSIS via a throwaway electron-builder NSIS build of the player config...');
  run('npx electron-builder --config electron-builder.player.yml --win nsis --publish never',
    'fetch NSIS (throwaway player NSIS build, deleted afterwards)');
  cleanupThrowawayPlayerNsis();
  mk = findMakensis();
  return mk;
}

function formatSize(bytes) {
  return (bytes / 1024 / 1024).toFixed(1) + ' MB (' + bytes.toLocaleString('en-US') + ' bytes)';
}

function reportOutput(relPath) {
  const full = path.join(ROOT, relPath);
  if (fs.existsSync(full)) {
    console.log('  ' + relPath + '  —  ' + formatSize(fs.statSync(full).size));
    return true;
  }
  console.log('  ' + relPath + '  —  MISSING');
  return false;
}

/* ---------------- Build ---------------- */
console.log('[build-desktop] repo root: ' + ROOT);
checkJsSyntaxWithRetry();

run('"' + process.execPath + '" scripts/make-icons.js', 'step 1/4: generate icons (scripts/make-icons.js)');
run('npx electron-builder --config electron-builder.player.yml --publish never', 'step 2/4: BloxItPlayer (dir target -> dist/player/win-unpacked)');
run('npx electron-builder --config electron-builder.studio.yml --publish never', 'step 3/4: BloxItStudio (dir target -> dist/studio/win-unpacked)');

if (buildInstaller) {
  const makensis = ensureMakensis();
  if (!makensis) {
    console.error('\n[build-desktop] FAILED: makensis.exe could not be found or fetched.');
    console.error('[build-desktop] Install NSIS from https://nsis.sourceforge.io/Download (or put makensis.exe on PATH), then rerun.');
    process.exit(1);
  }
  console.log('[build-desktop] using makensis: ' + makensis);

  const playerDir = path.join(ROOT, 'dist', 'player', 'win-unpacked');
  const studioDir = path.join(ROOT, 'dist', 'studio', 'win-unpacked');
  if (!fs.existsSync(playerDir) || !fs.existsSync(studioDir)) {
    console.error('[build-desktop] FAILED: win-unpacked output missing (player: ' + playerDir + ', studio: ' + studioDir + ').');
    console.error('[build-desktop] The electron-builder dir builds above must succeed before the master installer can be compiled.');
    process.exit(1);
  }

  // Absolute -D overrides: correct regardless of whether makensis resolves
  // relative paths against the current directory or the .nsi file location.
  const playerDirAbs = playerDir;
  const studioDirAbs = studioDir;
  const outfileAbs = path.join(ROOT, 'dist', 'BloxIt-Setup.exe');
  const iconAbs = path.join(ROOT, 'build', 'icons', 'icon-player.ico');
  const cmd = '"' + makensis + '" -V2' +
    ' -DPLAYER_DIR="' + playerDirAbs + '"' +
    ' -DSTUDIO_DIR="' + studioDirAbs + '"' +
    ' -DOUTFILE="' + outfileAbs + '"' +
    ' -DMUI_ICON="' + iconAbs + '"' +
    ' -DMUI_UNICON="' + iconAbs + '"' +
    ' installer\\BloxIt.nsi';
  run(cmd, 'step 4/4: master NSIS installer (installer/BloxIt.nsi -> dist/BloxIt-Setup.exe)');
} else {
  console.log('\n[build-desktop] --no-installer given: skipping master installer step.');
}

console.log('\n[build-desktop] outputs:');
const setupOk = reportOutput(path.join('dist', 'BloxIt-Setup.exe'));
reportOutput(path.join('dist', 'player', 'win-unpacked', 'BloxItPlayer.exe'));
reportOutput(path.join('dist', 'studio', 'win-unpacked', 'BloxItStudio.exe'));

if (buildInstaller && !setupOk) {
  console.error('\n[build-desktop] FAILED: dist\\BloxIt-Setup.exe was not produced.');
  process.exit(1);
}
console.log('\n[build-desktop] done.');
