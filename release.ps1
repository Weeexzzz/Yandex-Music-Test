# Requires GitHub CLI. A new draft never replaces an existing release.
param([string]$Repo = 'Weeexzzz/meoWWave')
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $version = (Get-Content 'src/package.json' -Raw | ConvertFrom-Json).version
    $setup = "dist/meoWWave-Setup-$version.exe"
    $zip = "dist/meoWWave-$version.zip"
    foreach ($file in @($setup, $zip, 'release-notes.md')) {
        if (!(Test-Path -LiteralPath $file)) { throw "Missing $file" }
    }
    & gh release create "v$version" $setup $zip --repo $Repo --draft --target main --title "meoWWave $version" --notes-file release-notes.md
    if ($LASTEXITCODE) { throw 'Draft creation failed' }
} finally {
    Pop-Location
}
