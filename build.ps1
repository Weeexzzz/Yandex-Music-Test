$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $version = (Get-Content 'src/package.json' -Raw | ConvertFrom-Json).version
    Get-ChildItem 'src' -Recurse -File -Include '*.js','*.mjs' | ForEach-Object {
        & node --check $_.FullName
        if ($LASTEXITCODE) { throw "Invalid source file $($_.Name)" }
    }
    & npx --yes electron-builder@24.13.3 --config builder-config-nosign.yml --win nsis --x64 --publish never
    if ($LASTEXITCODE) { throw 'Windows build failed' }
    $portable = Join-Path $PSScriptRoot "dist/portable-$version/meoWWave"
    New-Item -ItemType Directory -Force -Path $portable | Out-Null
    Copy-Item -Path 'dist/win-unpacked/*' -Destination $portable -Recurse -Force
    Compress-Archive -LiteralPath $portable -DestinationPath "dist/meoWWave-$version.zip" -Force
} finally {
    Pop-Location
}
