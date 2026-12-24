$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$repo = Split-Path -Parent $root
$publicDir = Join-Path $repo "frontend\public"
$skyPath = Join-Path $publicDir "brand\auth-sky.jpg"
$res = Join-Path $root "android\app\src\main\res"
$icon512 = Join-Path $publicDir "icon-512.png"
$icon192 = Join-Path $publicDir "icon-192.png"

if (-not (Test-Path $skyPath)) { throw "Missing $skyPath" }
if (-not (Test-Path $res)) { throw "Android project is missing. Run npx cap add android first." }

function New-RoundRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = [float]($r * 2)
  $right = [float]($x + $w - $d)
  $bottom = [float]($y + $h - $d)
  $path.StartFigure()
  $path.AddLine([float]($x + $r), $y, [float]($x + $w - $r), $y)
  $path.AddArc($right, $y, $d, $d, 270, 90)
  $path.AddLine([float]($x + $w), [float]($y + $r), [float]($x + $w), [float]($y + $h - $r))
  $path.AddArc($right, $bottom, $d, $d, 0, 90)
  $path.AddLine([float]($x + $w - $r), [float]($y + $h), [float]($x + $r), [float]($y + $h))
  $path.AddArc($x, $bottom, $d, $d, 90, 90)
  $path.AddLine($x, [float]($y + $h - $r), $x, [float]($y + $r))
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.CloseFigure()
  return $path
}

function Draw-BrandMark([System.Drawing.Graphics]$g, [float]$x, [float]$y, [float]$size) {
  $s = $size / 40.0
  $radius = [Math]::Min($size * 0.22, ($size / 2) - 1)
  $path = New-RoundRect $x $y $size $size $radius
  $gradRect = New-Object System.Drawing.RectangleF $x, $y, $size, $size
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $gradRect, ([System.Drawing.Color]::FromArgb(255, 26, 122, 140)), ([System.Drawing.Color]::FromArgb(255, 8, 56, 72)), 55
  $brush.WrapMode = [System.Drawing.Drawing2D.WrapMode]::TileFlipXY
  $g.FillPath($brush, $path)
  $brush.Dispose()

  $state = $g.Save()
  $g.SetClip($path)
  $glow = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(56, 126, 200, 212))
  $g.FillEllipse($glow, $x + 11 * $s, $y + 6 * $s, 18 * $s, 18 * $s)
  $glow.Dispose()

  $sun = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 240, 247, 248))
  $g.FillEllipse($sun, $x + 16.8 * $s, $y + 12.8 * $s, 6.4 * $s, 6.4 * $s)
  $sun.Dispose()

  $waves = @(
    @{ inset = 12.5; y = 16.8; w = 15.0; h = 7.4; color = [System.Drawing.Color]::FromArgb(242, 232, 244, 246); stroke = 1.7 },
    @{ inset = 9.5; y = 19.6; w = 21.0; h = 8.8; color = [System.Drawing.Color]::FromArgb(217, 197, 228, 234); stroke = 1.55 },
    @{ inset = 7.0; y = 22.8; w = 26.0; h = 9.6; color = [System.Drawing.Color]::FromArgb(200, 158, 207, 217); stroke = 1.4 }
  )
  foreach ($wave in $waves) {
    $pen = New-Object System.Drawing.Pen $wave.color, ([Math]::Max(1.4, $wave.stroke * $s))
    $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $g.DrawArc($pen, ($x + $wave.inset * $s), ($y + $wave.y * $s), ($wave.w * $s), ($wave.h * $s), 18, 144)
    $pen.Dispose()
  }
  $g.Restore($state)
  $path.Dispose()
}

function Save-Png([System.Drawing.Bitmap]$bmp, [string]$dest) {
  $dir = Split-Path -Parent $dest
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
  $bmp.Save($dest, [System.Drawing.Imaging.ImageFormat]::Png)
}

function New-Icon([int]$size, [string]$dest) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::FromArgb(255, 11, 61, 74))
  $pad = [Math]::Max(2, [int]($size * 0.08))
  Draw-BrandMark $g $pad $pad ($size - 2 * $pad)
  $g.Dispose()
  Save-Png $bmp $dest
  $bmp.Dispose()
}

function Draw-Cover([System.Drawing.Graphics]$g, [System.Drawing.Image]$img, [int]$width, [int]$height) {
  $scale = [Math]::Max($width / $img.Width, $height / $img.Height)
  $dw = $img.Width * $scale
  $dh = $img.Height * $scale
  $dx = ($width - $dw) / 2
  $dy = ($height - $dh) / 2
  $g.DrawImage($img, $dx, $dy, $dw, $dh)
}

function Save-Splash([System.Drawing.Image]$sky, [int]$width, [int]$height, [string]$dest) {
  $bmp = New-Object System.Drawing.Bitmap $width, $height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
  Draw-Cover $g $sky $width $height

  $washTop = New-Object System.Drawing.Point 0, 0
  $washBottom = New-Object System.Drawing.Point 0, $height
  $wash = New-Object System.Drawing.Drawing2D.LinearGradientBrush $washTop, $washBottom, ([System.Drawing.Color]::FromArgb(90, 10, 53, 64)), ([System.Drawing.Color]::FromArgb(190, 10, 53, 64))
  $g.FillRectangle($wash, 0, 0, $width, $height)
  $wash.Dispose()

  $short = [Math]::Min($width, $height)
  $mark = [Math]::Max(64, [int]($short * 0.20))
  $markX = ($width - $mark) / 2
  $markY = [int]($height * 0.24)
  if ($width -gt $height) { $markY = [int]($height * 0.12) }
  Draw-BrandMark $g $markX $markY $mark

  $titleSize = [Math]::Max(20, [int]($short * 0.048))
  $bodySize = [Math]::Max(11, [int]($short * 0.026))
  $smallSize = [Math]::Max(10, [int]($short * 0.022))
  $fontRoot = Join-Path $root "android\app\src\main\res\font"
  $displayFonts = New-Object System.Drawing.Text.PrivateFontCollection
  $bodyFonts = New-Object System.Drawing.Text.PrivateFontCollection
  $displayFonts.AddFontFile((Join-Path $fontRoot "fraunces_bold.ttf"))
  $bodyFonts.AddFontFile((Join-Path $fontRoot "manrope_bold.ttf"))
  $titleFont = New-Object System.Drawing.Font $displayFonts.Families[0], $titleSize, ([System.Drawing.FontStyle]::Regular)
  $bodyFont = New-Object System.Drawing.Font $displayFonts.Families[0], $bodySize, ([System.Drawing.FontStyle]::Regular)
  $smallFont = New-Object System.Drawing.Font $bodyFonts.Families[0], $smallSize, ([System.Drawing.FontStyle]::Regular)
  $white = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 247, 251, 252))
  $soft = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 215, 238, 242))
  $format = New-Object System.Drawing.StringFormat
  $format.Alignment = [System.Drawing.StringAlignment]::Center

  $cursor = $markY + $mark + [int]($short * 0.035)
  $titleH = [Math]::Ceiling($g.MeasureString("Akasavani", $titleFont).Height)
  $g.DrawString("Akasavani", $titleFont, $white, (New-Object System.Drawing.RectangleF 16, $cursor, ($width - 32), $titleH), $format)
  $cursor += $titleH + 8
  $linePen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 224, 160, 74)), 2
  $lineW = [Math]::Min(168, [int]($width * 0.34))
  $g.DrawLine($linePen, ($width - $lineW) / 2, $cursor, ($width + $lineW) / 2, $cursor)
  $linePen.Dispose()
  $cursor += 14

  $bodyH = [Math]::Ceiling($g.MeasureString("The sky carries every local voice", $bodyFont).Height) + 4
  $g.DrawString("The sky carries every local voice", $bodyFont, $white, (New-Object System.Drawing.RectangleF 20, $cursor, ($width - 40), $bodyH), $format)
  $cursor += $bodyH + 6
  $smallH = [Math]::Ceiling($g.MeasureString("Village", $smallFont).Height) + 4
  $g.DrawString("Village  >  mandal  >  district", $smallFont, $soft, (New-Object System.Drawing.RectangleF 20, $cursor, ($width - 40), $smallH), $format)
  $cursor += $smallH + 4
  $g.DrawString("Local feed    Circles    Jobs    Radio", $smallFont, $white, (New-Object System.Drawing.RectangleF 16, $cursor, ($width - 32), $smallH), $format)

  $creditY = $height - $smallH - [Math]::Max(18, [int]($height * 0.035))
  $g.DrawString("Developed by: Gangireddy Yerrmreddy", $smallFont, $soft, (New-Object System.Drawing.RectangleF 16, $creditY, ($width - 32), $smallH), $format)

  $titleFont.Dispose(); $bodyFont.Dispose(); $smallFont.Dispose()
  $displayFonts.Dispose(); $bodyFonts.Dispose()
  $white.Dispose(); $soft.Dispose(); $format.Dispose(); $g.Dispose()
  Save-Png $bmp $dest
  $bmp.Dispose()
}

New-Icon 512 $icon512
New-Icon 192 $icon192

$sizes = @{
  "mipmap-mdpi" = 48
  "mipmap-hdpi" = 72
  "mipmap-xhdpi" = 96
  "mipmap-xxhdpi" = 144
  "mipmap-xxxhdpi" = 192
}
$fg = @{
  "mipmap-mdpi" = 108
  "mipmap-hdpi" = 162
  "mipmap-xhdpi" = 216
  "mipmap-xxhdpi" = 324
  "mipmap-xxxhdpi" = 432
}
foreach ($folder in $sizes.Keys) {
  New-Icon $sizes[$folder] (Join-Path $res "$folder\ic_launcher.png")
  New-Icon $sizes[$folder] (Join-Path $res "$folder\ic_launcher_round.png")
  New-Icon $fg[$folder] (Join-Path $res "$folder\ic_launcher_foreground.png")
}

$skyDest = Join-Path $res "drawable-nodpi\splash_sky.jpg"
$skyDir = Split-Path -Parent $skyDest
if (-not (Test-Path $skyDir)) { New-Item -ItemType Directory -Path $skyDir | Out-Null }
Copy-Item $skyPath $skyDest -Force

$sky = [System.Drawing.Image]::FromFile((Resolve-Path $skyPath))
Save-Splash $sky 480 480 (Join-Path $res "drawable\splash.png")
$ports = @{
  "drawable-port-mdpi" = @(320, 480)
  "drawable-port-hdpi" = @(480, 800)
  "drawable-port-xhdpi" = @(720, 1280)
  "drawable-port-xxhdpi" = @(960, 1600)
  "drawable-port-xxxhdpi" = @(1280, 1920)
}
$lands = @{
  "drawable-land-mdpi" = @(480, 320)
  "drawable-land-hdpi" = @(800, 480)
  "drawable-land-xhdpi" = @(1280, 720)
  "drawable-land-xxhdpi" = @(1600, 960)
  "drawable-land-xxxhdpi" = @(1920, 1280)
}
foreach ($folder in $ports.Keys) {
  Save-Splash $sky $ports[$folder][0] $ports[$folder][1] (Join-Path $res "$folder\splash.png")
}
foreach ($folder in $lands.Keys) {
  Save-Splash $sky $lands[$folder][0] $lands[$folder][1] (Join-Path $res "$folder\splash.png")
}
$sky.Dispose()
Write-Host "Wrote Akasavani icons and detailed splash screens"
