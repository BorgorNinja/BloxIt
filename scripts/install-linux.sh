#!/bin/sh
# BloxIt Linux installer.
#
# Installs whichever parts of BloxIt it finds next to this script (or in
# the current directory / a dist/ tree):
#   Player/ + Studio/   unpacked Electron apps (from BloxIt-Linux-x64.tar.gz)
#   *.AppImage          standalone AppImages (Player/Studio)
#   bin/bloxit-native   the browser-free native simulation binary
#   *.deb               Debian packages (handled with apt/dpkg when present)
#
# Usage:
#   ./install-linux.sh                 user install to ~/.local
#   ./install-linux.sh --system        system install to /usr/local (needs sudo/root)
#   ./install-linux.sh --prefix DIR    install under DIR (DIR/bin, DIR/share)
#   ./install-linux.sh --uninstall     remove BloxIt user/system files
#   ./install-linux.sh --purge         like --uninstall, plus per-app config dirs
#
# Idempotent: re-running upgrades in place. Your games (.bfplace files) and
# settings are never touched unless --purge is given.
set -eu

PROG=install-linux.sh
PREFIX="$HOME/.local"
UNINSTALL=0
PURGE=0

usage() {
  sed -n '2,30p' "$0" | sed 's/^# \{0,1\}//'
}

while [ $# -gt 0 ]; do
  case "$1" in
    --system) PREFIX=/usr/local ;;
    --prefix) shift; [ $# -gt 0 ] || { echo "$PROG: --prefix needs a directory" >&2; exit 2; }; PREFIX="$1" ;;
    --uninstall) UNINSTALL=1 ;;
    --purge) UNINSTALL=1; PURGE=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "$PROG: unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

case "$PREFIX" in
  /*) ;;
  *) PREFIX="$(pwd)/$PREFIX" ;;
esac

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
# Where payloads may live: this script's dir (release bundle), then cwd,
# then a repo dist/ tree relative to the script's parent.
CANDIDATES="$SCRIPT_DIR $(pwd)"
if [ -d "$SCRIPT_DIR/../dist" ]; then CANDIDATES="$CANDIDATES $SCRIPT_DIR/../dist"; fi
if [ -d "$SCRIPT_DIR/../../dist" ]; then CANDIDATES="$CANDIDATES $SCRIPT_DIR/../../dist"; fi

find_first() {
  # find_first <relative-glob...> — echoes first existing match or nothing
  for base in $CANDIDATES; do
    for pat in "$@"; do
      for f in "$base"/$pat; do
        [ -e "$f" ] && { printf '%s\n' "$f"; return 0; }
      done
    done
  done
  return 0
}

BIN_DIR="$PREFIX/bin"
SHARE_DIR="$PREFIX/share"
APP_DIR="$SHARE_DIR/bloxit"
APPS_DIR="$SHARE_DIR/applications"
ICON_DIR="$SHARE_DIR/icons/hicolor/512x512/apps"

refresh_caches() {
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS_DIR" 2>/dev/null || true
  command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -f "$SHARE_DIR/icons/hicolor" 2>/dev/null || true
}

remove_known() {
  rm -rf "$APP_DIR/BloxItPlayer" "$APP_DIR/BloxItStudio" \
         "$APP_DIR/BloxItPlayer.AppImage" "$APP_DIR/BloxItStudio.AppImage"
  rm -f "$BIN_DIR/bloxit-player" "$BIN_DIR/bloxit-studio" "$BIN_DIR/bloxit-native" \
        "$APPS_DIR/bloxit-player.desktop" "$APPS_DIR/bloxit-studio.desktop" \
        "$APPS_DIR/bloxit-native.desktop" \
        "$ICON_DIR/bloxit-player.png" "$ICON_DIR/bloxit-studio.png" "$ICON_DIR/bloxit-native.png"
  refresh_caches
}

if [ "$UNINSTALL" = 1 ]; then
  echo "[$PROG] removing BloxIt from $PREFIX ..."
  remove_known
  if [ "$PURGE" = 1 ]; then
    for d in BloxItPlayer BloxItStudio bloxitplayer bloxitstudio; do
      rm -rf "$HOME/.config/$d"
    done
    echo "[$PROG] purged per-app config dirs under ~/.config"
  fi
  echo "[$PROG] uninstalled. Your .bfplace game files were not touched."
  exit 0
fi

# System installs need write access; ask via sudo once if we lack it.
SUDO=""
if [ ! -w "$(dirname "$PREFIX")" ] && [ "$(id -u)" != 0 ]; then
  if command -v sudo >/dev/null 2>&1; then
    SUDO=sudo
  else
    echo "[$PROG] error: $PREFIX is not writable and sudo is unavailable." >&2
    echo "[$PROG] Re-run with --prefix ~/.local for a user install." >&2
    exit 1
  fi
fi
mkdir -p "$BIN_DIR" "$APP_DIR" "$APPS_DIR" "$ICON_DIR" 2>/dev/null || $SUDO mkdir -p "$BIN_DIR" "$APP_DIR" "$APPS_DIR" "$ICON_DIR"

installed_any=0

# Bundle icons are named bloxit-player.png / bloxit-studio.png; repo icons
# are build/icons/icon-*-512.png. Try explicit names first.
icon_from() {
  for base in $CANDIDATES; do
    for rel in "bloxit-$1.png" "build/icons/icon-$1-512.png" "icon-$1-512.png" "build/icons/icon-player-512.png"; do
      if [ -e "$base/$rel" ]; then $SUDO cp "$base/$rel" "$ICON_DIR/bloxit-$1.png" && return 0; fi
    done
  done
  return 0
}

write_desktop() {
  # write_desktop <file> <Name> <GenericName> <Comment> <Exec> <Icon> <Terminal> <Categories>
  cat > "/tmp/bloxit-desktop.$$" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=$2
GenericName=$3
Comment=$4
Exec=$5
Icon=$6
Terminal=$7
Categories=$8
Keywords=bloxit;game;voxel;blocky;
StartupNotify=true
EOF
  $SUDO mv "/tmp/bloxit-desktop.$$" "$1"
}

install_native() {
  src=$(find_first "bin/bloxit-native" "bloxit-native" "native/bloxit-native" "dist/native/bloxit-native")
  [ -n "$src" ] || return 0
  $SUDO install -m 755 "$src" "$BIN_DIR/bloxit-native"
  icon_from player
  [ -e "$ICON_DIR/bloxit-player.png" ] && $SUDO cp "$ICON_DIR/bloxit-player.png" "$ICON_DIR/bloxit-native.png" 2>/dev/null || true
  write_desktop "$APPS_DIR/bloxit-native.desktop" "BloxIt Native (Physics Playground)" \
    "Native Simulation Demo" "Browser-free BloxIt solid/liquid/gas physics playground" \
    "$BIN_DIR/bloxit-native --demo" "$ICON_DIR/bloxit-native.png" "true" "Game;Simulation;"
  echo "[$PROG] bloxit-native installed -> $BIN_DIR/bloxit-native  (run: bloxit-native --demo)"
  installed_any=1
}

install_electron_unpacked() {
  # install_electron_unpacked <DestName> <BundleDir> <binary-name> <wrapper>
  # Bundle layout (BloxIt-Linux-x64.tar.gz): Player/BloxItPlayer,
  # Studio/BloxItStudio. Repo layout: dist/player/linux-unpacked/...
  dir_name="$1"; src_name="$2"; bin_name="$3"
  src_dir=$(find_first "$src_name/$bin_name" "$dir_name/$bin_name" "dist/$dir_name/linux-unpacked/$bin_name" "dist/${src_name}/linux-unpacked/$bin_name" "linux-unpacked/$bin_name")
  [ -n "$src_dir" ] || return 0
  src_root=$(dirname "$src_dir")
  dest="$APP_DIR/$dir_name"
  $SUDO rm -rf "$dest"
  $SUDO mkdir -p "$dest"
  # copy payload (cp -a preserves the Electron runtime layout)
  ( cd "$src_root" && $SUDO cp -a . "$dest/" )
  printf '#!/bin/sh\nexec "%s/%s" "$@"\n' "$dest" "$bin_name" > "/tmp/bloxit-wrap.$$"
  $SUDO install -m 755 "/tmp/bloxit-wrap.$$" "$BIN_DIR/$4"
  rm -f "/tmp/bloxit-wrap.$$"
  echo "[$PROG] $dir_name installed -> $dest (command: $4)"
  installed_any=1
}

install_electron_appimage() {
  appimage_name="$1"; wrapper="$2"
  src=$(find_first "$appimage_name-*.AppImage" "$appimage_name*.AppImage")
  [ -n "$src" ] || return 0
  dest="$APP_DIR/$appimage_name.AppImage"
  $SUDO cp "$src" "$dest"
  $SUDO chmod +x "$dest"
  cat > "/tmp/bloxit-aiwrap.$$" <<EOF
#!/bin/sh
# AppImage fallback: extract-and-run when FUSE is unavailable (containers),
# --no-sandbox because AppImages lose the setuid sandbox helper on many
# distros (the renderer itself stays sandboxed: contextIsolation is on).
[ -e /dev/fuse ] || export APPIMAGE_EXTRACT_AND_RUN=1
exec "$dest" --no-sandbox "\$@"
EOF
  $SUDO install -m 755 "/tmp/bloxit-aiwrap.$$" "$BIN_DIR/$wrapper"
  rm -f "/tmp/bloxit-aiwrap.$$"
  echo "[$PROG] $appimage_name AppImage installed -> $dest (command: $wrapper)"
  if [ ! -e /dev/fuse ]; then
    echo "[$PROG] note: no /dev/fuse — AppImages will use extract-and-run (slower start)."
    echo "[$PROG]       For a persistent FUSE mount: sudo pacman -S fuse2   (Arch)"
    echo "[$PROG]       or: sudo apt install libfuse2                      (Debian/Ubuntu)"
  fi
  installed_any=1
}

install_electron_unpacked "BloxItPlayer" "Player" "BloxItPlayer" "bloxit-player" || true
install_electron_unpacked "BloxItStudio" "Studio" "BloxItStudio" "bloxit-studio" || true
# AppImages only when the unpacked layout was not found for that app.
if [ ! -e "$BIN_DIR/bloxit-player" ]; then install_electron_appimage "BloxItPlayer" "bloxit-player" || true; fi
if [ ! -e "$BIN_DIR/bloxit-studio" ]; then install_electron_appimage "BloxItStudio" "bloxit-studio" || true; fi
install_native || true

if [ "$installed_any" = 0 ]; then
  # Maybe the user has .deb files: install them the Debian way if possible.
  deb_found=""
  for base in $CANDIDATES; do
    for f in "$base"/bloxitplayer_*.deb "$base"/bloxitstudio_*.deb; do
      [ -e "$f" ] && deb_found="$deb_found $f"
    done
  done
  if [ -n "$deb_found" ]; then
    if command -v apt-get >/dev/null 2>&1; then
      echo "[$PROG] found Debian package(s):$deb_found"
      echo "[$PROG] installing with apt (sudo) ..."
      sudo apt-get install -y --no-install-recommends $deb_found
      echo "[$PROG] done. Launch 'BloxIt Player' / 'BloxIt Studio' from your app menu."
      exit 0
    else
      echo "[$PROG] error: found .deb package(s) but no apt-get on this system:" >&2
      echo "[$PROG]   $deb_found" >&2
      echo "[$PROG] On Debian/Ubuntu:  sudo apt install .$deb_found" >&2
      echo "[$PROG] (paths above are space-separated; install each file.)" >&2
      exit 1
    fi
  fi
  echo "[$PROG] error: no BloxIt payload found next to $PROG." >&2
  echo "[$PROG] Looked in: $CANDIDATES" >&2
  echo "[$PROG] Place install-linux.sh inside the extracted BloxIt-Linux-x64 bundle," >&2
  echo "[$PROG] or download it from: https://github.com/BorgorNinja/BloxIt/releases (latest)" >&2
  exit 1
fi

# Desktop entries for whichever Electron apps landed.
if [ -e "$BIN_DIR/bloxit-player" ]; then
  icon_from player || true
  write_desktop "$APPS_DIR/bloxit-player.desktop" "BloxIt Player" "Game Player" \
    "Play BloxIt games created with BloxIt Studio" \
    "$BIN_DIR/bloxit-player %U" "$ICON_DIR/bloxit-player.png" "false" "Game;Simulation;"
fi
if [ -e "$BIN_DIR/bloxit-studio" ]; then
  icon_from studio || true
  write_desktop "$APPS_DIR/bloxit-studio.desktop" "BloxIt Studio" "Game Creator" \
    "Create and edit BloxIt games" \
    "$BIN_DIR/bloxit-studio %U" "$ICON_DIR/bloxit-studio.png" "false" "Game;Development;"
fi

refresh_caches
echo "[$PROG] installed under $PREFIX"
echo "[$PROG] Launch: bloxit-player · bloxit-studio · bloxit-native --demo"
echo "[$PROG] (open a new terminal / check PATH if a command is not found)"
if [ -f "$HOME/.config/bloxitplayer/Default/Local Storage" ] || [ -d "$HOME/.config/bloxitplayer" ]; then :; fi
