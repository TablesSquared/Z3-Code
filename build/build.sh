#!/usr/bin/env bash
# Builds the Z3 Code interface into ../../t3code-zenith/apps/web/dist (Linux and macOS; Windows has build.ps1)
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
target=$(dirname "$(dirname "$here")")/t3code-zenith
version=0.1.18
# [cheesecake] the tag's commit, so a moved tag can't slip other code into the build
commit=54edf6af83e72fefa86c2977afdd762b9075101c

for tool in git node npx; do
  command -v "$tool" > /dev/null || { echo "$tool is missing. See README.md." >&2; exit 1; }
done
[ ! -e "$target" ] || { echo "$target already exists. Rename or remove it first." >&2; exit 1; }
git -c core.autocrlf=false clone --filter=blob:none --single-branch -b "v$version" https://github.com/pingdotgg/t3code.git "$target"
[ "$(git -C "$target" rev-parse HEAD)" = "$commit" ] || { echo "The v$version tag no longer points at $commit. Stopped." >&2; exit 1; }
git -C "$target" checkout -q -b zenith
git -C "$target" apply --whitespace=nowarn "$here/zenith.patch"
# [cheesecake] pictures and doom.wasm are plain files, copied over the patched tree
cp -R "$here/files/." "$target/"
# [cheesecake] private patches live only in the private repo; skipped where the folder is missing
for extra in "$here/../private/patches/"*.patch; do
  if [ -f "$extra" ]; then git -C "$target" apply --whitespace=nowarn "$extra"; fi
done
git -C "$target" add -A
git -C "$target" -c user.name=Zenith -c user.email=zenith@localhost commit -q --no-verify -m "Zenith on T3 Code $version"

cd "$target"
npx -y pnpm@12.26.0 install --frozen-lockfile --ignore-scripts --filter '@t3tools/web...'
cd apps/web
APP_VERSION=$version npx --no-install vp build
echo "Done. In T3 Code: Alt, View, Use Custom Frontend, then pick $target/apps/web/dist"
