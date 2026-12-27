#!/bin/sh
# [cheesecake] puts the stem mixer where the T3 Code player looks for it; twin of install.ps1
# usage: sh install.sh [model] [ready-made zenith-stems]; without the second it is built with cargo
set -eu

die() {
  echo "$1" >&2
  exit 1
}

here=$(cd "$(dirname "$0")" && pwd)
model=${1:-$here/htdemucs-cpu.onnx}
exe=${2:-}
target=${XDG_DATA_HOME:-$HOME/.local/share}/t3-zenith/stems
version=1.24.4
hash=3a211fbea252c1e66290658f1b735b772056149f28321e71c308942cdb54b747

[ "$(uname -m)" = x86_64 ] || die 'Only for x86_64.'
for tool in pactl parec pacat; do
  command -v $tool >/dev/null || die 'Install pulseaudio-utils first: sudo apt install pulseaudio-utils'
done
! pgrep -x zenith-stems >/dev/null || die 'The stem mixer is running. Turn it off in the player first.'
[ -f "$target/htdemucs-cpu.onnx" ] || [ -f "$model" ] ||
  die 'No model yet. Make it once with tools/export.py --cpu (see its first lines), then run this again.'
mkdir -p "$target"

if [ -z "$exe" ]; then
  # [cheesecake] outside the project folder, so no build files end up in the vault
  export CARGO_TARGET_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/zenith-stems-build"
  cargo build --release --locked --manifest-path "$here/Cargo.toml" || die 'The build failed. It needs Rust (rustup.rs) and a C linker (build-essential).'
  exe=$CARGO_TARGET_DIR/release/zenith-stems
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
name=onnxruntime-linux-x64-$version
curl -fsSL -o "$work/ort.tgz" "https://github.com/microsoft/onnxruntime/releases/download/v$version/$name.tgz"
echo "$hash  $work/ort.tgz" | sha256sum --check --status || die 'onnxruntime is not the file that was tested.'
tar -xzf "$work/ort.tgz" -C "$work"
cp "$work/$name/lib/libonnxruntime.so.$version" "$target/libonnxruntime.so"
install -m 755 "$exe" "$target/zenith-stems"
[ ! -f "$model" ] || cp "$model" "$target/htdemucs-cpu.onnx"
echo "Installed in $target"
