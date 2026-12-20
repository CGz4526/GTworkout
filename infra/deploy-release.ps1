param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^v\d+\.\d+(\.\d+)?$')]
  [string]$Version,

  [string]$KeyPath = '',

  [string]$ServerHost = 'root@120.48.174.63',

  [switch]$WithServer,

  [switch]$SkipChecks,

  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

function Resolve-KeyPath([string]$explicit) {
  if ($explicit) {
    if (-not (Test-Path $explicit)) { throw "SSH key not found: $explicit" }
    return (Resolve-Path $explicit).Path
  }
  $candidates = @(
    (Join-Path $HOME '.ssh\gtworkout_deploy'),
    (Join-Path $HOME '.ssh\workout_baidu_20261017_e62dae42')
  )
  foreach ($c in $candidates) {
    if (Test-Path $c) { return (Resolve-Path $c).Path }
  }
  throw "No SSH key found. Pass -KeyPath explicitly (see infra/DEPLOY_GUIDE.md)."
}

function Write-Utf8Lf([string]$path, [string]$content) {
  $normalized = $content -replace "`r`n", "`n"
  [System.IO.File]::WriteAllText($path, $normalized, (New-Object System.Text.UTF8Encoding($false)))
}

# 1. Safety guard: repo upgrade script must NEVER pass --publish (host Nginx owns 80/443).
$repoUpgrade = Get-Content (Join-Path $repoRoot 'infra\upgrade-server.sh') -Raw
if ($repoUpgrade -match '--publish') {
  throw "ABORT: infra/upgrade-server.sh contains --publish, which conflicts with host Nginx on 80/443."
}

$trackedDirty = git status --porcelain --untracked-files=no
if ($trackedDirty) {
  Write-Warning "Tracked files have uncommitted changes:"
  $trackedDirty | ForEach-Object { Write-Warning "  $_" }
}

if (-not $SkipChecks) {
  Write-Host "Running frontend checks (lint, contracts, training-sync)..."
  npm run lint
  if ($LASTEXITCODE -ne 0) { throw "npm run lint failed" }
  npm run test:contracts
  if ($LASTEXITCODE -ne 0) { throw "npm run test:contracts failed" }
  npm run test:training-sync
  if ($LASTEXITCODE -ne 0) { throw "npm run test:training-sync failed" }
}

# 2. Ensure Docker engine is reachable.
$ErrorActionPreference = 'Continue'
$dockerVer = docker info --format '{{.ServerVersion}}' 2>$null
$dockerOk = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = 'Stop'
if (-not $dockerOk) {
  throw "Docker engine is not running. Start Docker Desktop and retry."
}
Write-Host "Docker ready: $dockerVer"

$resolvedKey = if (-not $DryRun) { Resolve-KeyPath $KeyPath } else { $KeyPath }

# 3. Locate or bootstrap the release baseline payload (excludes secrets & credentials).
$cacheRoot = Join-Path $repoRoot '.cache\server-release'
$currentJsonPath = Join-Path $cacheRoot 'current.json'
if (-not (Test-Path $currentJsonPath)) {
  if ($DryRun) {
    throw "No local baseline at $currentJsonPath. Run without -DryRun (with SSH access) to bootstrap from server."
  }
  Write-Host "No local release baseline found; fetching non-secret scaffold from server active release..."
  $remoteActive = (ssh -i $resolvedKey -o StrictHostKeyChecking=no $ServerHost "cat /opt/workout/config/active-release").Trim()
  if (-not $remoteActive -or $remoteActive -notmatch '^/opt/workout/releases/training-v1-') {
    throw "Unexpected active-release on server: $remoteActive"
  }
  $baseId = Split-Path -Leaf $remoteActive
  $baseRoot = Join-Path $cacheRoot $baseId
  $basePayload = Join-Path $baseRoot 'payload'
  New-Item -ItemType Directory -Force -Path $basePayload | Out-Null
  $tmpTar = Join-Path $cacheRoot "$baseId-scaffold.tar"
  # Binary transfer via scp of a temporary scaffold archive without images.tar.gz
  ssh -i $resolvedKey -o StrictHostKeyChecking=no $ServerHost "tar -C '$remoteActive' --exclude='images.tar.gz' -cf /var/tmp/gtw-scaffold.tar ."
  if ($LASTEXITCODE -ne 0) { throw "Failed to pack server scaffold" }
  scp -i $resolvedKey -o StrictHostKeyChecking=no "${ServerHost}:/var/tmp/gtw-scaffold.tar" $tmpTar
  if ($LASTEXITCODE -ne 0) { throw "Failed to download server scaffold" }
  ssh -i $resolvedKey -o StrictHostKeyChecking=no $ServerHost "rm -f /var/tmp/gtw-scaffold.tar" | Out-Null
  tar -xf $tmpTar -C $basePayload
  if ($LASTEXITCODE -ne 0) { throw "Failed to extract scaffold" }
  Remove-Item -Force $tmpTar
  $initObj = [ordered]@{
    releaseId = $baseId
    directory = $baseRoot
    payload = $basePayload
  }
  Write-Utf8Lf $currentJsonPath ($initObj | ConvertTo-Json -Depth 10)
}

$baseInfo = Get-Content $currentJsonPath | ConvertFrom-Json
$basePayload = $baseInfo.payload
$oldRel = Get-Content (Join-Path $basePayload 'release.json') | ConvertFrom-Json

# Always copy latest checked-in upgrade-server.sh & renew-server-tls.sh safety guard.
$sha = (git rev-parse --short=8 HEAD).Trim()
$dateStamp = (Get-Date).ToUniversalTime().ToString('yyyyMMdd')
$releaseId = "training-v1-$dateStamp-$sha"
$relRoot = Join-Path $cacheRoot $releaseId
$payloadDir = Join-Path $relRoot 'payload'
$webTag = "workout-web:$releaseId"
$oldServerTag = ($oldRel.imageIds.PSObject.Properties.Name | Where-Object { $_ -like 'workout-server:*' } | Select-Object -First 1)
$dbTag = ($oldRel.imageIds.PSObject.Properties.Name | Where-Object { $_ -like 'workout-postgres:*' } | Select-Object -First 1)
$serverTag = if ($WithServer) { "workout-server:$releaseId" } else { $oldServerTag }

if (-not $oldServerTag -or -not $dbTag) {
  throw "Could not resolve existing server/db image tags from $($basePayload)\release.json"
}

Write-Host "Building $webTag (APP_VERSION=$Version)..."
docker build -f infra/docker/web.Dockerfile --build-arg "APP_VERSION=$Version" -t $webTag .
if ($LASTEXITCODE -ne 0) { throw "web docker build failed" }
$webImgId = (docker image inspect --format '{{.Id}}' $webTag).Trim()

$serverImgId = $oldRel.imageIds.$oldServerTag
if ($WithServer) {
  Write-Host "Building $serverTag (includes Maven unit tests)..."
  docker build -f infra/docker/server.Dockerfile -t $serverTag .
  if ($LASTEXITCODE -ne 0) { throw "server docker build failed" }
  $serverImgId = (docker image inspect --format '{{.Id}}' $serverTag).Trim()
}

if (Test-Path $relRoot) { Remove-Item -Recurse -Force $relRoot }
New-Item -ItemType Directory -Force -Path $relRoot | Out-Null
Copy-Item -Recurse -Force $basePayload $payloadDir

# Sync current infra upgrade script into payload and re-verify no --publish.
Copy-Item -Force (Join-Path $repoRoot 'infra\upgrade-server.sh') (Join-Path $payloadDir 'upgrade-server.sh')
$payloadUpgrade = Get-Content (Join-Path $payloadDir 'upgrade-server.sh') -Raw
if ($payloadUpgrade -match '--publish') {
  throw "ABORT: payload/upgrade-server.sh contains --publish."
}
Write-Utf8Lf (Join-Path $payloadDir 'upgrade-server.sh') $payloadUpgrade

# Save and gzip only newly built image(s).
$tarPath = Join-Path $payloadDir 'images.tar'
$gzPath = Join-Path $payloadDir 'images.tar.gz'
if (Test-Path $tarPath) { Remove-Item -Force $tarPath }
if (Test-Path $gzPath) { Remove-Item -Force $gzPath }
$saveTags = if ($WithServer) { @($webTag, $serverTag) } else { @($webTag) }
docker save -o $tarPath @saveTags
if ($LASTEXITCODE -ne 0) { throw "docker save failed" }

$inStream = [System.IO.File]::OpenRead($tarPath)
$outStream = [System.IO.File]::Create($gzPath)
$gzip = New-Object System.IO.Compression.GzipStream($outStream, [System.IO.Compression.CompressionLevel]::Optimal)
$inStream.CopyTo($gzip)
$gzip.Dispose()
$outStream.Dispose()
$inStream.Dispose()
Remove-Item -Force $tarPath

$relImgSh = @"
export WORKOUT_WEB_IMAGE=$webTag
export WORKOUT_SERVER_IMAGE=$serverTag
export WORKOUT_DB_IMAGE=$dbTag
"@
Write-Utf8Lf (Join-Path $payloadDir 'release-images.sh') $relImgSh

$newRel = [ordered]@{
  releaseId = $releaseId
  createdAtUtc = (Get-Date).ToUniversalTime().ToString('o')
  imageIds = [ordered]@{
    $dbTag = $oldRel.imageIds.$dbTag
    $serverTag = $serverImgId
    $webTag = $webImgId
  }
  requiredBaseReleaseId = $oldRel.releaseId
  incrementalWebOnly = (-not $WithServer)
  schemaStatus = $oldRel.schemaStatus
  productionStarted = $false
  containsCredentials = $false
  realModelRequests = 0
}
Write-Utf8Lf (Join-Path $payloadDir 'release.json') ($newRel | ConvertTo-Json -Depth 10)

$files = Get-ChildItem -File -Recurse $payloadDir | Where-Object { $_.Name -ne 'SHA256SUMS' } | Sort-Object FullName
$sumLines = foreach ($f in $files) {
  $relPath = $f.FullName.Substring($payloadDir.Length + 1).Replace('\', '/')
  $h = (Get-FileHash -Algorithm SHA256 $f.FullName).Hash.ToLower()
  "$h  $relPath"
}
Write-Utf8Lf (Join-Path $payloadDir 'SHA256SUMS') (($sumLines -join "`n") + "`n")

$archivePath = Join-Path $relRoot "$releaseId.tar"
tar -C $payloadDir -cf $archivePath .
if ($LASTEXITCODE -ne 0) { throw "tar failed" }

$archiveBytes = (Get-Item $archivePath).Length
$archiveSha = (Get-FileHash -Algorithm SHA256 $archivePath).Hash.ToLower()
Write-Host "Packed release: $releaseId ($archiveBytes bytes, sha256=$archiveSha)"

if ($DryRun) {
  Write-Host "DRY_RUN_COMPLETE: archive left at $archivePath (server untouched)."
  exit 0
}

$curObj = [ordered]@{
  releaseId = $releaseId
  directory = $relRoot
  payload = $payloadDir
  archive = $archivePath
  archiveBytes = $archiveBytes
  archiveSha256 = $archiveSha
}
Write-Utf8Lf $currentJsonPath ($curObj | ConvertTo-Json -Depth 10)

Write-Host "Uploading to ${ServerHost}..."
scp -i $resolvedKey -o StrictHostKeyChecking=no $archivePath "${ServerHost}:/var/tmp/$releaseId.tar"
if ($LASTEXITCODE -ne 0) { throw "scp failed" }

$remoteScript = @"
set -euo pipefail
RID="$releaseId"
REL_DIR="/opt/workout/releases/`$RID"
rm -rf "`$REL_DIR"
mkdir -p "`$REL_DIR"
tar -xf "/var/tmp/`$RID.tar" -C "`$REL_DIR"
rm -f "/var/tmp/`$RID.tar"
cd "`$REL_DIR"
sha256sum -c SHA256SUMS
docker load -i images.tar.gz
bash ./upgrade-server.sh --database-approved "`$REL_DIR"
sleep 2
WEB_STATUS=`$(curl -s -o /dev/null -w "%{http_code}" https://gtworkout.top/)
CSRF_STATUS=`$(curl -s -o /dev/null -w "%{http_code}" https://gtworkout.top/api/v1/auth/csrf)
MONEY_STATUS=`$(curl -s -o /dev/null -w "%{http_code}" https://money.gtworkout.top/)
BUNDLE=`$(curl -s https://gtworkout.top/ | grep -oE 'index-[A-Za-z0-9_-]+\.js' | head -n 1)
echo "LIVE_CHECK WEB=`$WEB_STATUS CSRF=`$CSRF_STATUS MONEY=`$MONEY_STATUS BUNDLE=`$BUNDLE"
"@ -replace "`r`n", "`n"

$remoteScript | ssh -i $resolvedKey -o StrictHostKeyChecking=no $ServerHost "bash -s"
if ($LASTEXITCODE -ne 0) { throw "Remote upgrade failed" }
Write-Host "DEPLOY_COMPLETE: $Version ($releaseId)"
