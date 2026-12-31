# Builds the Z3 Code interface into ..\..\t3code-zenith\apps\web\dist
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$target = Join-Path (Split-Path (Split-Path $PSScriptRoot)) 't3code-zenith'
$version = '0.1.18'

if (Test-Path $target) { throw "$target already exists. Rename or remove it first." }
git -c core.longpaths=true -c core.autocrlf=false clone --filter=blob:none --single-branch -b "v$version" https://github.com/pingdotgg/t3code.git $target
git -C $target config core.longpaths true
git -C $target -c core.autocrlf=false checkout -q -b zenith
git -C $target apply --whitespace=nowarn (Join-Path $PSScriptRoot 'zenith.patch')
# [cheesecake] pictures and doom.wasm are plain files, copied over the patched tree (not tested yet)
Copy-Item -Path (Join-Path $PSScriptRoot 'files\*') -Destination $target -Recurse -Force
git -C $target add -A
git -C $target -c user.name=Zenith -c user.email=zenith@localhost commit -q --no-verify -m "Zenith on T3 Code $version"

Push-Location $target
try {
  npx -y pnpm@12.26.0 install --frozen-lockfile --ignore-scripts --filter '@t3tools/web...'
  Set-Location apps/web
  $env:APP_VERSION = $version
  npx --no-install vp build
} finally { Pop-Location }
Write-Host "Done. In T3 Code: Alt, View, Use Custom Frontend, then pick $target\apps\web\dist"
