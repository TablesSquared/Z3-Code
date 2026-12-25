# [cheesecake] puts the stem mixer where the T3 Code player looks for it
param(
  [string]$Model = (Join-Path $PSScriptRoot 'htdemucs-live.onnx'),
  # [cheesecake] a ready-made zenith-stems.exe; empty builds it with cargo
  [string]$Exe = ''
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$target = Join-Path $env:LOCALAPPDATA 't3-zenith\stems'
if (Get-Process zenith-stems -ErrorAction Ignore) { throw 'The stem mixer is running. Turn it off in the player first.' }
if (-not (Test-Path (Join-Path $target 'htdemucs-live.onnx')) -and -not (Test-Path $Model)) {
  throw 'No model yet. Make it once with tools\export.py (see its first lines), then run this again.'
}
$null = New-Item -ItemType Directory -Force $target

if (-not $Exe) {
  # [cheesecake] outside the project folder, so no build files end up in the vault
  $env:CARGO_TARGET_DIR = Join-Path ([IO.Path]::GetTempPath()) 'zenith-stems-build'
  cargo build --release --locked --manifest-path (Join-Path $PSScriptRoot 'Cargo.toml')
  if ($LASTEXITCODE) { throw 'The build failed. It needs Rust (rustup.rs) and the Visual Studio C++ build tools.' }
  $Exe = Join-Path $env:CARGO_TARGET_DIR 'release\zenith-stems.exe'
}

Add-Type -AssemblyName System.IO.Compression
$parts = @(
  @{ Package = 'microsoft.ml.onnxruntime.directml'; Version = '1.24.4'; File = 'runtimes/win-x64/native/onnxruntime.dll'
    Hash = '57e9f11b73437bef7a309496135d4c1f96b1a8e9ddba60013fa27bfc1d788681' }
  @{ Package = 'microsoft.ai.directml'; Version = '1.15.4'; File = 'bin/x64-win/DirectML.dll'
    Hash = '4e7cb7ddce8cf837a7a75dc029209b520ca0101470fcdf275c1f49736a3615b9' }
)
$web = New-Object Net.WebClient
$sha = [Security.Cryptography.SHA256]::Create()
foreach ($part in $parts) {
  $bytes = $web.DownloadData("https://api.nuget.org/v3-flatcontainer/$($part.Package)/$($part.Version)/$($part.Package).$($part.Version).nupkg")
  if ([BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '') -ne $part.Hash) { throw "$($part.Package) is not the file that was tested." }
  $archive = New-Object IO.Compression.ZipArchive (New-Object IO.MemoryStream (, $bytes))
  $entry = $archive.GetEntry($part.File)
  $from = $entry.Open()
  $to = [IO.File]::Create((Join-Path $target $entry.Name))
  $from.CopyTo($to)
  $to.Dispose(); $from.Dispose(); $archive.Dispose()
}
Copy-Item -Force $Exe (Join-Path $target 'zenith-stems.exe')
if (Test-Path $Model) { Copy-Item -Force $Model (Join-Path $target 'htdemucs-live.onnx') }
"Installed in $target"
