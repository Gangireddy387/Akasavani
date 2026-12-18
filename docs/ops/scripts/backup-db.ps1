#Requires -Version 5.1
param(
  [string]$EnvFile = "",
  [string]$OutDir = ""
)

$ErrorActionPreference = "Stop"

function Read-DotEnv([string]$Path) {
  $map = @{}
  if (-not (Test-Path $Path)) { return $map }
  Get-Content $Path | ForEach-Object {
    $line = $_.Trim()
    if (-not $line -or $line.StartsWith("#")) { return }
    $idx = $line.IndexOf("=")
    if ($idx -lt 1) { return }
    $key = $line.Substring(0, $idx).Trim()
    $val = $line.Substring($idx + 1).Trim()
    if (
      ($val.StartsWith('"') -and $val.EndsWith('"')) -or
      ($val.StartsWith("'") -and $val.EndsWith("'"))
    ) {
      $val = $val.Substring(1, $val.Length - 2)
    }
    $map[$key] = $val
  }
  return $map
}

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
if (-not $EnvFile) {
  $EnvFile = Join-Path $repoRoot "backend\.env"
}
if (-not $OutDir) {
  $OutDir = Join-Path $repoRoot "backups"
}

$envMap = Read-DotEnv $EnvFile
$dbHost = if ($envMap["DB_HOST"]) { $envMap["DB_HOST"] } else { "localhost" }
$dbPort = if ($envMap["DB_PORT"]) { $envMap["DB_PORT"] } else { "5432" }
$dbName = if ($envMap["DB_NAME"]) { $envMap["DB_NAME"] } else { "akasavani" }
$dbUser = if ($envMap["DB_USER"]) { $envMap["DB_USER"] } else { "postgres" }
$dbPassword = $envMap["DB_PASSWORD"]

if (-not $dbPassword) {
  throw "DB_PASSWORD missing in $EnvFile"
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$outFile = Join-Path $OutDir "$dbName-$stamp.dump"

$env:PGPASSWORD = $dbPassword
try {
  & pg_dump -h $dbHost -p $dbPort -U $dbUser -d $dbName -Fc -f $outFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed with exit $LASTEXITCODE" }
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}

$size = (Get-Item $outFile).Length
Write-Host "Backup OK: $outFile ($size bytes)"
