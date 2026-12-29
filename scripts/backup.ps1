param(
  [string]$BackupDir = "",
  [string]$DbUser = "",
  [string]$DbName = "",
  [string]$DbHost = "",
  [int]$DbPort = 0,
  [string]$Password
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($BackupDir)) {
  $BackupDir = if ($env:BACKUP_DIR) { $env:BACKUP_DIR } else { Join-Path $PSScriptRoot ".." "backups" }
}
if ([string]::IsNullOrWhiteSpace($DbUser)) {
  $DbUser = if ($env:DB_USER) { $env:DB_USER } else { "mitch" }
}
if ([string]::IsNullOrWhiteSpace($DbName)) {
  $DbName = if ($env:DB_NAME) { $env:DB_NAME } else { "mitch_risk" }
}
if ([string]::IsNullOrWhiteSpace($DbHost)) {
  $DbHost = if ($env:DB_HOST) { $env:DB_HOST } else { "localhost" }
}
if ($DbPort -le 0) {
  $DbPort = if ($env:DB_PORT) { [int]$env:DB_PORT } else { 5432 }
}

$passwordToUse = if ($Password) { $Password } else { $env:PGPASSWORD }
if ([string]::IsNullOrWhiteSpace($passwordToUse) -and [string]::IsNullOrWhiteSpace($env:PGPASSFILE)) {
  Write-Error -Message "No database password configured. Pass -Password, set `$env:PGPASSWORD, or configure PGPASSFILE." -ErrorAction Continue
  exit 1
}

if (-not (Get-Command pg_dump -ErrorAction SilentlyContinue)) {
  Write-Error -Message "pg_dump was not found on PATH." -ErrorAction Continue
  exit 1
}

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$null = New-Item -ItemType Directory -Path $BackupDir -Force
$filename = Join-Path $BackupDir "mitch_risk_${timestamp}.sql"
$partialFilename = "$filename.partial.$PID"

$previousPgPassword = $env:PGPASSWORD
if ($Password) {
  $env:PGPASSWORD = $Password
}

$exitCode = 0
try {
  $pgDumpArgs = @(
    "-h", $DbHost,
    "-p", $DbPort,
    "-U", $DbUser,
    "-d", $DbName,
    "--no-owner",
    "--no-acl",
    "-f", $partialFilename
  )

  Write-Host "Backing up $DbName to $filename ..."
  & pg_dump @pgDumpArgs
  if ($LASTEXITCODE -ne 0) {
    throw "pg_dump failed with exit code $LASTEXITCODE."
  }

  if (-not (Test-Path -LiteralPath $partialFilename)) {
    throw "pg_dump did not produce a backup file."
  }
  $partialItem = Get-Item -LiteralPath $partialFilename
  if ($partialItem.Length -eq 0) {
    throw "pg_dump produced an empty backup file."
  }

  Move-Item -LiteralPath $partialFilename -Destination $filename -Force
  $size = (Get-Item -LiteralPath $filename).Length
  Write-Host "Done: $filename ($([math]::Round($size / 1KB, 1)) KB)"

  $backups = Get-ChildItem -LiteralPath $BackupDir -Filter "mitch_risk_*.sql" | Sort-Object LastWriteTime -Descending
  if ($backups.Count -gt 7) {
    $backups | Select-Object -Skip 7 | Remove-Item -Force
  }
}
catch {
  if (Test-Path -LiteralPath $partialFilename) {
    Remove-Item -LiteralPath $partialFilename -Force -ErrorAction SilentlyContinue
  }
  Write-Error -Message $_.Exception.Message -ErrorAction Continue
  $exitCode = 1
}
finally {
  if ($Password) {
    if ($null -eq $previousPgPassword) {
      Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    }
    else {
      $env:PGPASSWORD = $previousPgPassword
    }
  }
}

exit $exitCode
