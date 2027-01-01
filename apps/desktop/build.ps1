# [cheesecake] builds the server bundle and the app; run again after changing server code
$ErrorActionPreference = 'Stop'
$t3 = Resolve-Path "$PSScriptRoot\..\..\..\t3code-mata\apps\server"
Push-Location $t3
try {
  npx --no-install vp pack src/bin.ts src/claude-history-worker.ts src/rustShell/helper.ts -d "$t3\build\rust" | Select-Object -Last 1
  if ($LASTEXITCODE) { throw 'The server did not build.' }
  # [cheesecake] undici in one file: it is over a hundred small ones, and each start read them all
  $undici = "$t3\build\rust\node_modules\undici"
  npx --no-install vp pack (node -p "require.resolve('undici')") --no-config --platform node --format cjs --no-sourcemap -d $undici | Select-Object -Last 1
  if ($LASTEXITCODE) { throw 'undici did not build.' }
  '{"name":"undici","main":"index.cjs"}' | Set-Content "$undici\package.json"
} finally { Pop-Location }
if (-not $env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR = "$env:LOCALAPPDATA\t3-zenith\desktop-rust-target" }
cargo build --release --locked --manifest-path "$PSScriptRoot\Cargo.toml"
if ($LASTEXITCODE) { throw 'The app did not build.' }
"$env:CARGO_TARGET_DIR\release\z3-code.exe"
