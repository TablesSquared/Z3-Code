# Builds the Z3 Code interface into ..\..\t3code-zenith\apps\web\dist
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$target = Join-Path (Split-Path (Split-Path $PSScriptRoot)) 't3code-zenith'
$commit = '104e61be2'

if (Test-Path $target) { throw "$target already exists. Rename or remove it first." }
git -c core.longpaths=true clone --filter=blob:none --single-branch -b spaces https://github.com/teixeirabrunovmt-a11y/t3code.git $target
git -C $target config core.longpaths true
git -C $target -c core.autocrlf=false checkout -q -b zenith $commit
git -C $target apply --whitespace=nowarn (Join-Path $PSScriptRoot 'zenith.patch')

Push-Location $target
try {
  npx -y pnpm@12.26.0 install --frozen-lockfile --ignore-scripts --filter '@t3tools/web...'
  Set-Location apps/web
  npx --no-install vp build
} finally { Pop-Location }
Write-Host "Done. In T3 Code: Alt, View, Use Custom Frontend, then pick $target\apps\web\dist"
