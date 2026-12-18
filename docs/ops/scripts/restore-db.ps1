#Requires -Version 5.1
param(
  [Parameter(Mandatory = $true)][string]$DumpPath,
  [string]$EnvFile = ""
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

if (-not (Test-Path $DumpPath)) {
  throw "Dump not found: $DumpPath"
}

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
if (-not $EnvFile) {
  $EnvFile = Join-Path $repoRoot "backend\.env"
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

Write-Host "Restoring $DumpPath into $dbName@$dbHost:$dbPort ..."
$env:PGPASSWORD = $dbPassword
try {
  & pg_restore -h $dbHost -p $dbPort -U $dbUser -d $dbName --clean --if-exists --no-owner --no-acl $DumpPath
  # pg_restore can return non-zero for non-fatal notices; check carefully in ops.
  Write-Host "pg_restore finished with exit $LASTEXITCODE"
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}

Write-Host "Next: cd backend && npm run migrate"
