# Sets JAVA_HOME / ANDROID_HOME for this session when the local toolchain is present.
$jdk = Join-Path $env:LOCALAPPDATA "akasavani-jdk-21"
$sdk = Join-Path $env:LOCALAPPDATA "Android\Sdk"
if (Test-Path (Join-Path $jdk "bin\java.exe")) { $env:JAVA_HOME = $jdk }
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
