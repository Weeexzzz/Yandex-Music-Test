param(
  [string]$Repo = 'Weeexzzz/Yandex-Music-Test',
  [string]$Tag = 'v1.7.7',
  [string]$NotesFile = ''
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$root = Split-Path -Parent $MyInvocation.MyCommand.Definition
$zip = Join-Path $root 'meoWWave-1.7.7.zip'
$setup = Join-Path $root '_work\setup-output\meoWWave-Setup-1.7.7.exe'
$git = 'C:\Users\weeexzzz\AppData\Local\GitHubDesktop\app-3.7.1\resources\app\git\cmd\git.exe'

foreach ($path in @($zip, $setup)) {
  if (-not (Test-Path -LiteralPath $path)) { throw "Missing file: $path" }
}

$env:GCM_INTERACTIVE = 'never'
$env:GIT_TERMINAL_PROMPT = '0'
$cred = "protocol=https`nhost=github.com`nusername=Weeexzzz`n`n" | & $git credential fill
$token = (($cred | Where-Object { $_ -like 'password=*' } | Select-Object -First 1) -replace '^password=','').Trim()
if (-not $token) { throw 'GitHub token not found' }

$headers = @{
  Authorization = "Bearer $token"
  'User-Agent' = 'meowwave-release-updater'
  Accept = 'application/vnd.github+json'
}

$release = $null
try {
  $release = Invoke-RestMethod -Headers $headers "https://api.github.com/repos/$Repo/releases/tags/$Tag"
} catch {
  Write-Host "Release $Tag not found, creating..."
  $createBody = @{
    tag_name = $Tag
    target_commitish = 'main'
    name = "meoWWave $Tag"
    draft = $false
    prerelease = $false
  }
  if ($NotesFile -and (Test-Path -LiteralPath $NotesFile)) {
    $createBody.body = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $NotesFile), [Text.UTF8Encoding]::new($false))
  }
  $createJson = $createBody | ConvertTo-Json -Depth 3 -Compress
  $release = Invoke-RestMethod -Headers $headers -Method Post -Uri "https://api.github.com/repos/$Repo/releases" -Body ([Text.Encoding]::UTF8.GetBytes($createJson)) -ContentType 'application/json; charset=utf-8'
}
$releaseId = $release.id
Write-Host "Release $Tag id=$releaseId"

foreach ($asset in $release.assets) {
  Write-Host "Deleting old asset: $($asset.name)"
  Invoke-RestMethod -Headers $headers -Method Delete $asset.url | Out-Null
}

$artifacts = @(
  @{ name = 'meoWWave-1.7.7.zip'; path = $zip },
  @{ name = 'meoWWave-Setup-1.7.7.exe'; path = $setup }
)
foreach ($artifact in $artifacts) {
  $bytes = [IO.File]::ReadAllBytes($artifact.path)
  $sha = [Security.Cryptography.SHA256]::Create().ComputeHash($bytes)
  $hash = -join ($sha | ForEach-Object { $_.ToString('x2') })
  Write-Host "Uploading $($artifact.name) ($($bytes.Length) bytes, sha256=$hash)"
  $uploadHeaders = @{
    Authorization = "Bearer $token"
    'User-Agent' = 'meowwave-release-updater'
    'Content-Type' = 'application/octet-stream'
    Accept = 'application/vnd.github+json'
  }
  $uri = "https://uploads.github.com/repos/$Repo/releases/$releaseId/assets?name=$([Uri]::EscapeDataString($artifact.name))"
  $uploaded = Invoke-RestMethod -Headers $uploadHeaders -Method Post -Uri $uri -Body $bytes
  Write-Host "Uploaded: $($uploaded.name) $($uploaded.size)"
}

if ($NotesFile) {
  if (-not (Test-Path -LiteralPath $NotesFile)) { throw "Missing notes file: $NotesFile" }
  $body = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $NotesFile), [Text.UTF8Encoding]::new($false))
  $payload = @{ body = $body } | ConvertTo-Json -Depth 3 -Compress
  Invoke-RestMethod -Headers $headers -Method Patch -Uri "https://api.github.com/repos/$Repo/releases/$releaseId" -Body ([Text.Encoding]::UTF8.GetBytes($payload)) -ContentType 'application/json; charset=utf-8' | Out-Null
  Write-Host 'Release notes updated from file.'
} else {
  Write-Host 'Release notes left untouched (pass -NotesFile to set them).'
}
