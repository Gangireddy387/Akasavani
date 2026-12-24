$ErrorActionPreference = "Stop"

$ip = Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike "127.*" -and $_.PrefixOrigin -ne "WellKnown" } |
  Select-Object -ExpandProperty IPAddress -First 1

if (-not $ip) { throw "No LAN IPv4 address found. Connect this PC to Wi-Fi." }

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$mobileEnv = Join-Path $root "mobile\.env"
$frontEnv = Join-Path $root "frontend\.env.local"
$backEnv = Join-Path $root "backend\.env"
$openssl = "C:\Program Files\Git\usr\bin\openssl.exe"
$certDir = Join-Path $root "certs"
New-Item -ItemType Directory -Force -Path $certDir | Out-Null

if (Test-Path $openssl) {
  & $openssl req -x509 -newkey rsa:2048 -sha256 -days 825 -nodes `
    -keyout (Join-Path $certDir "lan-key.pem") `
    -out (Join-Path $certDir "lan-cert.pem") `
    -subj "/CN=Akasavani LAN" `
    -addext "subjectAltName=DNS:localhost,IP:127.0.0.1,IP:$ip" | Out-Null
  $rawDir = Join-Path $root "mobile\android\app\src\debug\res\raw"
  New-Item -ItemType Directory -Force -Path $rawDir | Out-Null
  Copy-Item (Join-Path $certDir "lan-cert.pem") (Join-Path $rawDir "akasavani_lan.pem") -Force
}

@"
AKASAVANI_APP_URL=https://$ip`:3000
AKASAVANI_APP_ID=com.nitya.akasavani
AKASAVANI_APP_DEBUG=true
"@ | Set-Content -Path $mobileEnv -Encoding utf8

@"
NEXT_PUBLIC_API_URL=https://$ip`:5001/api
NEXT_ALLOWED_DEV_ORIGINS=$ip
"@ | Set-Content -Path $frontEnv -Encoding utf8

if (Test-Path $backEnv) {
  $lines = Get-Content $backEnv
  $cors = "CORS_ORIGIN=http://localhost:3000,http://localhost:3001,http://$ip`:3000,https://localhost:3000,https://$ip`:3000"
  $found = $false
  $lines = $lines | ForEach-Object {
    if ($_ -match "^CORS_ORIGIN=") { $found = $true; $cors } else { $_ }
  }
  if (-not $found) { $lines += $cors }
  $tlsKey = "TLS_KEY_FILE=../certs/lan-key.pem"
  $tlsCert = "TLS_CERT_FILE=../certs/lan-cert.pem"
  if (-not ($lines | Where-Object { $_ -match "^TLS_KEY_FILE=" })) { $lines += $tlsKey }
  if (-not ($lines | Where-Object { $_ -match "^TLS_CERT_FILE=" })) { $lines += $tlsCert }
  $lines | Set-Content -Path $backEnv -Encoding utf8
}

Write-Host "Phone should open https://$ip`:3000"
Write-Host "API should be https://$ip`:5001/api"
Write-Host "Start HTTPS servers: backend npm run dev, frontend npm run dev:https"
Write-Host "Then rebuild the APK: cd mobile; npm run apk:debug"
