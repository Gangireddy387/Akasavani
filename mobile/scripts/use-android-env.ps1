# Sets JAVA_HOME / ANDROID_HOME for this session when the local toolchain is present.
function Test-JavaHome([string]$javaHomePath) {
  if (-not $javaHomePath) { return $false }
  $root = $javaHomePath.TrimEnd('\', '/')
  if ($root.ToLower().EndsWith('\bin')) { $root = Split-Path -Parent $root }
  return Test-Path (Join-Path $root "bin\java.exe")
}

function Resolve-JavaHome([string]$javaHomePath) {
  if (-not $javaHomePath) { return $null }
  $root = $javaHomePath.TrimEnd('\', '/')
  if ($root.ToLower().EndsWith('\bin')) { $root = Split-Path -Parent $root }
  if (Test-Path (Join-Path $root "bin\java.exe")) { return $root }
  return $null
}

$jdk = Join-Path $env:LOCALAPPDATA "akasavani-jdk-21"
$sdk = Join-Path $env:LOCALAPPDATA "Android\Sdk"
$resolved = $null
if (Test-JavaHome $jdk) { $resolved = $jdk }
elseif (Test-JavaHome $env:JAVA_HOME) { $resolved = Resolve-JavaHome $env:JAVA_HOME }
if ($resolved) { $env:JAVA_HOME = $resolved }
elseif ($env:JAVA_HOME) {
  Write-Warning "JAVA_HOME is set to an invalid directory: $env:JAVA_HOME"
}

if (Test-Path $sdk) {
  $env:ANDROID_HOME = $sdk
  $env:ANDROID_SDK_ROOT = $sdk
}
if ($env:JAVA_HOME) { $env:Path = "$env:JAVA_HOME\bin;$env:Path" }
$cachedGradle = Join-Path $env:LOCALAPPDATA "akasavani-gradle"
$cachedDist = Join-Path $cachedGradle "wrapper\dists\gradle-8.14.3-all"
if (Test-Path $cachedDist) { $env:GRADLE_USER_HOME = $cachedGradle }
$projectRoot = Split-Path -Parent $PSScriptRoot
if ($projectRoot -match "OneDrive") {
  $env:AKASAVANI_BUILD_DIR = Join-Path $env:LOCALAPPDATA "akasavani-android-build"
}
Write-Host "JAVA_HOME=$env:JAVA_HOME"
Write-Host "AKASAVANI_BUILD_DIR=$env:AKASAVANI_BUILD_DIR"
Write-Host "ANDROID_HOME=$env:ANDROID_HOME"
Write-Host "GRADLE_USER_HOME=$env:GRADLE_USER_HOME"
