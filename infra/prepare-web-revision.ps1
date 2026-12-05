#requires -Version 7.4
param([Parameter(Mandatory)][ValidatePattern('^training-v1-[0-9]{8}-[a-f0-9]{8}$')][string]$ReleaseId, [ValidatePattern('^v[0-9]+\.[0-9]+(?:\.[0-9]+)?$')][string]$AppVersion = 'v1.0')
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$false
$root=Split-Path $PSScriptRoot -Parent
$baseline=Get-Content (Join-Path $root '.cache/server-release/current.json') -Raw | ConvertFrom-Json
$baseManifest=Get-Content (Join-Path $baseline.payload 'release.json') -Raw | ConvertFrom-Json
$directory=Join-Path $root ".cache/server-release/$ReleaseId"
if(Test-Path -LiteralPath $directory){throw 'Revision directory exists; nothing overwritten.'}
$payload=Join-Path $directory 'payload'
New-Item -ItemType Directory -Path $payload | Out-Null
$utf8=[Text.UTF8Encoding]::new($false)
foreach($file in Get-ChildItem -LiteralPath $baseline.payload -Recurse -File){
  $relative=[IO.Path]::GetRelativePath($baseline.payload,$file.FullName)
  if($relative -in @('images.tar.gz','SHA256SUMS','release.json','release-images.sh')){continue}
  $destination=Join-Path $payload $relative
  [IO.Directory]::CreateDirectory((Split-Path $destination -Parent)) | Out-Null
  [IO.File]::Copy($file.FullName,$destination,$false)
}
$webImage="workout-web:$ReleaseId"
& docker build --build-arg "APP_VERSION=$AppVersion" --file (Join-Path $PSScriptRoot 'docker/web.Dockerfile') --tag $webImage $root
if($LASTEXITCODE -ne 0){throw 'Web revision build failed'}
$images=[ordered]@{}
foreach($property in $baseManifest.imageIds.PSObject.Properties){if($property.Name -notlike 'workout-web:*'){$images[$property.Name]=$property.Value}}
$images[$webImage]=(& docker image inspect $webImage --format '{{.Id}}').Trim()
if($LASTEXITCODE -ne 0){throw 'Web image missing'}
$variables=@('# Non-secret image references; baseline server/db images must already be present.')
foreach($kind in @('SERVER','WEB','DB')){
  $prefix=if($kind -eq 'DB'){'workout-postgres:'}else{"workout-$($kind.ToLowerInvariant()):"}
  $tag=@($images.Keys | Where-Object { $_.StartsWith($prefix) })[0]
  $variables+="export WORKOUT_${kind}_IMAGE='$tag'"
}
[IO.File]::WriteAllText((Join-Path $payload 'release-images.sh'),($variables -join "`n")+"`n",$utf8)
$raw=Join-Path $directory 'web.raw.tar'
& docker image save --output $raw $webImage
if($LASTEXITCODE -ne 0){throw 'Web image export failed'}
$inputStream=[IO.File]::OpenRead($raw);$outputStream=[IO.File]::Create((Join-Path $payload 'images.tar.gz'))
$gzip=[IO.Compression.GZipStream]::new($outputStream,[IO.Compression.CompressionLevel]::Fastest,$true)
try{$inputStream.CopyTo($gzip)}finally{$gzip.Dispose();$inputStream.Dispose();$outputStream.Dispose()}
$manifest=[ordered]@{releaseId=$ReleaseId;createdAtUtc=[DateTimeOffset]::UtcNow.ToString('o');imageIds=$images;requiredBaseReleaseId=$baseline.releaseId;incrementalWebOnly=$true;schemaStatus=$baseManifest.schemaStatus;productionStarted=$false;containsCredentials=$false;realModelRequests=0}
[IO.File]::WriteAllText((Join-Path $payload 'release.json'),($manifest|ConvertTo-Json -Depth 5),$utf8)
$hashes=foreach($file in Get-ChildItem -LiteralPath $payload -Recurse -File | Sort-Object FullName){'{0}  {1}' -f (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant(),[IO.Path]::GetRelativePath($payload,$file.FullName).Replace('\','/')}
[IO.File]::WriteAllText((Join-Path $payload 'SHA256SUMS'),($hashes -join "`n")+"`n",$utf8)
$archive=Join-Path $directory "$ReleaseId.tar"
& tar -cf $archive -C $payload .
if($LASTEXITCODE -ne 0){throw 'Revision archive failed'}
$summary=[ordered]@{releaseId=$ReleaseId;directory=$directory;payload=$payload;archive=$archive;archiveBytes=(Get-Item -LiteralPath $archive).Length;archiveSha256=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()}
[IO.File]::WriteAllText((Join-Path $root '.cache/server-release/current.json'),($summary|ConvertTo-Json),$utf8)
$summary|ConvertTo-Json
