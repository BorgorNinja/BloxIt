#!/bin/sh
# Local Linux build (mirrors CI, without publishing):
#   icons -> JS syntax checks -> test suites -> native binary (+selftest)
#   -> BloxItPlayer/BloxItStudio AppImage+deb+tar.gz -> BloxIt-Linux-x64 bundle
#
# Requires: node+npm (with `npm ci` already run, or this script runs it),
# g++/make. Output in dist/.
set -eu
cd "$(dirname "$0")/.."
ROOT=$(pwd)
echo "[build-linux] repo: $ROOT"

command -v node >/dev/null 2>&1 || { echo "[build-linux] node not found (Arch: sudo pacman -S nodejs npm)" >&2; exit 1; }
command -v g++ >/dev/null 2>&1 || { echo "[build-linux] g++ not found" >&2; exit 1; }

if [ ! -d node_modules/electron-builder ]; then
  echo "[build-linux] installing npm dependencies (npm ci) ..."
  npm ci
fi

node scripts/make-icons.js

echo "[build-linux] syntax checks ..."
for f in js/core.js js/physics.js js/sim.js js/perf.js js/gl.js js/render.js js/scripting.js \
         js/network.js js/templates.js js/studio.js js/creator.js js/blocks.js js/selector.js js/main.js \
         apps/player/main.js apps/studio/main.js; do
  [ -f "$f" ] && node --check "$f"
done

echo "[build-linux] test suites ..."
node tests/run_all.js

echo "[build-linux] native binary ..."
make -C native clean >/dev/null 2>&1 || true
make -C native bloxit-native
./native/bloxit-native --selftest

echo "[build-linux] Electron Linux builds (AppImage + deb + tar.gz) ..."
export CSC_IDENTITY_AUTO_DISCOVERY=false
npx electron-builder --config electron-builder.player.yml --linux AppImage deb tar.gz --x64 --publish never
npx electron-builder --config electron-builder.studio.yml --linux AppImage deb tar.gz --x64 --publish never

echo "[build-linux] assembling BloxIt-Linux-x64 bundle ..."
rm -rf dist/bundle/BloxIt-Linux-x64
mkdir -p dist/bundle/BloxIt-Linux-x64/Player dist/bundle/BloxIt-Linux-x64/Studio dist/bundle/BloxIt-Linux-x64/bin
cp -a dist/player/linux-unpacked/. dist/bundle/BloxIt-Linux-x64/Player/
cp -a dist/studio/linux-unpacked/. dist/bundle/BloxIt-Linux-x64/Studio/
cp native/bloxit-native dist/bundle/BloxIt-Linux-x64/bin/
cp scripts/install-linux.sh dist/bundle/BloxIt-Linux-x64/
cp build/icons/icon-player-512.png dist/bundle/BloxIt-Linux-x64/bloxit-player.png
cp build/icons/icon-studio-512.png dist/bundle/BloxIt-Linux-x64/bloxit-studio.png
cat > dist/bundle/BloxIt-Linux-x64/README-INSTALL.txt <<'EOF'
BloxIt for Linux
================
Install everything (Player + Studio + native physics binary):
    ./install-linux.sh
Then launch:  bloxit-player   bloxit-studio   bloxit-native --demo
Uninstall:    ./install-linux.sh --uninstall

Standalone downloads in the GitHub release (latest):
  BloxItPlayer-*.AppImage / BloxItStudio-*.AppImage   (chmod +x and run)
  bloxitplayer_*.deb / bloxitstudio_*.deb             (Debian/Ubuntu)
  bloxit-native_*.deb                                 (native binary only)
  BloxItPlayer-*.tar.gz / BloxItStudio-*.tar.gz       (unpacked apps)
  SHA256SUMS-linux.txt                                (verify downloads)

Docs: https://github.com/BorgorNinja/BloxIt/blob/main/docs/NATIVE-LINUX.md
EOF
tar -czf dist/BloxIt-Linux-x64.tar.gz -C dist/bundle BloxIt-Linux-x64

echo "[build-linux] done:"
ls -lh dist/BloxIt-Linux-x64.tar.gz dist/player/*.AppImage dist/studio/*.AppImage \
       dist/player/*.deb dist/studio/*.deb 2>/dev/null || true
