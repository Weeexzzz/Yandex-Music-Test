param()

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Definition
$work = Join-Path $root '_work'
$source = Join-Path $work 'standalone-src'
$portableWork = Join-Path $work 'standalone\meoWWave'
$setupExe = Join-Path $work 'setup-output\meoWWave-Setup-1.7.3.exe'

foreach ($script in @('renderer.js', 'renderer-extra.js', 'main.js')) {
  & node --check (Join-Path $source $script)
  if ($LASTEXITCODE -ne 0) { throw "Syntax check failed: $script" }
}

Write-Host '[1/6] Preparing executable icon...'
$icon = Join-Path $work 'build\icon.ico'
$rcedit = Join-Path $work 'build\rcedit-x64.exe'
$electronExe = Join-Path $work 'electron-dist\electron.exe'
if (-not (Test-Path -LiteralPath $icon)) { throw "Missing icon: $icon" }
if (-not (Test-Path -LiteralPath $rcedit)) { throw "Missing rcedit: $rcedit" }
if (-not (Test-Path -LiteralPath $electronExe)) { throw "Missing Electron runtime: $electronExe" }
& $rcedit $electronExe --set-icon $icon --set-version-string 'ProductName' 'meoWWave' --set-version-string 'FileDescription' 'meoWWave' --set-version-string 'OriginalFilename' 'meoWWave.exe' --set-product-version '1.7.3.0' --set-file-version '1.7.3.0'
if ($LASTEXITCODE -ne 0) { throw 'Executable icon patch failed' }

Write-Host '[2/6] Building NSIS setup...'
Push-Location $work
try {
  & npx --yes electron-builder@24.13.3 --config (Join-Path $work 'builder-config-nosign.yml') --win nsis
  if ($LASTEXITCODE -ne 0) { throw 'NSIS build failed' }
} finally {
  Pop-Location
}

Write-Host '[3/6] Building portable app...'
& node (Join-Path $work 'build-standalone.js')
if ($LASTEXITCODE -ne 0) { throw 'Portable build failed' }

Write-Host '[4/6] Overwriting src\...'
$srcTarget = Join-Path $root 'src'
if (Test-Path -LiteralPath $srcTarget) { Remove-Item -LiteralPath $srcTarget -Recurse -Force }
New-Item -ItemType Directory -Path $srcTarget | Out-Null
Copy-Item -Path "$source\*" -Destination $srcTarget -Recurse -Force

Write-Host '[5/6] Overwriting portable\ and archive...'
$portableTarget = Join-Path $root 'portable'
if (Test-Path -LiteralPath $portableTarget) { Remove-Item -LiteralPath $portableTarget -Recurse -Force }
Copy-Item -LiteralPath $portableWork -Destination $portableTarget -Recurse -Force

$zip = Join-Path $root 'meoWWave-1.7.3.zip'
if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force }
Compress-Archive -Path $portableWork -DestinationPath $zip -CompressionLevel Optimal

Write-Host '[6/6] Overwriting setup...'
if (-not (Test-Path -LiteralPath $setupExe)) { throw "Missing setup: $setupExe" }
Copy-Item -LiteralPath $setupExe -Destination (Join-Path $root 'meoWWave-Setup-1.7.3.exe') -Force

Write-Host 'Done. Active project folder overwritten in place.'
