# Generates the SmartSense placeholder app icons (original artwork, Apache-2.0).
# Usage (Windows PowerShell): powershell -ExecutionPolicy Bypass -File scripts/generate-icons.ps1
Add-Type -AssemblyName System.Drawing

$dir = Join-Path $PSScriptRoot '..\apps\mobile\assets\images'
New-Item -ItemType Directory -Force $dir | Out-Null

function New-Icon([string]$Path, [int]$Size, [string]$Background, [double]$Scale) {
  $bmp = New-Object System.Drawing.Bitmap $Size, $Size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.TextRenderingHint = 'AntiAliasGridFit'
  if ($Background) {
    $g.Clear([System.Drawing.ColorTranslator]::FromHtml($Background))
  } else {
    $g.Clear([System.Drawing.Color]::Transparent)
  }
  $r = [int]($Size * $Scale * 0.5)
  $c = [int]($Size / 2)
  $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::White), ([single]($Size * $Scale * 0.07))
  $g.DrawEllipse($pen, $c - $r, $c - $r, 2 * $r, 2 * $r)
  $font = New-Object System.Drawing.Font 'Segoe UI', ([single]($Size * $Scale * 0.55)), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object System.Drawing.StringFormat
  $fmt.Alignment = 'Center'
  $fmt.LineAlignment = 'Center'
  $rect = New-Object System.Drawing.RectangleF 0, ([single]($Size * 0.01)), $Size, $Size
  $g.DrawString('S', $font, [System.Drawing.Brushes]::White, $rect, $fmt)
  $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
}

New-Icon (Join-Path $dir 'icon.png') 1024 '#0F766E' 0.62
New-Icon (Join-Path $dir 'adaptive-icon.png') 1024 $null 0.5
Write-Output "Icons written to $dir"
