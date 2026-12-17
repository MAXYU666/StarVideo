Add-Type -AssemblyName System.Drawing

$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\src-tauri\icons"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-RoundRect([single]$x,[single]$y,[single]$w,[single]$h,[single]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

function New-Star([single]$cx,[single]$cy,[single]$R,[single]$ri) {
  $pts = New-Object System.Collections.Generic.List[System.Drawing.PointF]
  for ($i = 0; $i -lt 8; $i++) {
    $ang = [Math]::PI / 2 * ($i / 2.0) - [Math]::PI / 2
    $rad = if ($i % 2 -eq 0) { $R } else { $ri }
    $pts.Add([System.Drawing.PointF]::new([single]($cx + $rad * [Math]::Cos($ang)), [single]($cy - $rad * [Math]::Sin($ang))))
  }
  return , $pts.ToArray()
}

function Render([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.PixelOffsetMode = 'HighQuality'
  $g.CompositingQuality = 'HighQuality'
  $g.InterpolationMode = 'HighQualityBicubic'
  $g.Clear([System.Drawing.Color]::Transparent)

  $s = $size / 256.0
  $pad = 6 * $s
  $w = $size - 2 * $pad
  $radius = [single](56 * $s)

  $rect = [System.Drawing.RectangleF]::new($pad, $pad, $w, $w)
  $path = New-RoundRect $pad $pad $w $w $radius

  # 背景渐变
  $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, [System.Drawing.Color]::FromArgb(255,19,25,38), [System.Drawing.Color]::FromArgb(255,9,11,18), 68.0)
  $g.FillPath($bg, $path)

  # 上缘高光
  $g.SetClip($path)
  $hl = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, [System.Drawing.Color]::FromArgb(90,255,255,255), [System.Drawing.Color]::FromArgb(0,255,255,255), 90.0)
  $g.FillRectangle($hl, $pad, $pad, $w, $w * 0.5)

  # 极光
  $gx = [single]($pad + $w * 0.18); $gy = [single]($pad + $w * 0.12)
  $gr = [single]($w * 0.75)
  $aurora = New-Object System.Drawing.Drawing2D.GraphicsPath
  $aurora.AddEllipse($gx - $gr/2, $gy - $gr/2, $gr, $gr)
  $agb = New-Object System.Drawing.Drawing2D.PathGradientBrush($aurora)
  $agb.CenterColor = [System.Drawing.Color]::FromArgb(120, 120, 200, 255)
  $agb.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 120, 200, 255))
  $g.FillPath($agb, $aurora)

  $gx2 = [single]($pad + $w * 0.88); $gy2 = [single]($pad + $w * 0.95)
  $aurora2 = New-Object System.Drawing.Drawing2D.GraphicsPath
  $aurora2.AddEllipse($gx2 - $gr/2, $gy2 - $gr/2, $gr, $gr)
  $agb2 = New-Object System.Drawing.Drawing2D.PathGradientBrush($aurora2)
  $agb2.CenterColor = [System.Drawing.Color]::FromArgb(110, 255, 130, 225)
  $agb2.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 255, 130, 225))
  $g.FillPath($agb2, $aurora2)
  $g.ResetClip()

  # 星芒外发光
  $cx = [single]($size / 2)
  $starR = [single]($w * 0.40)
  $starRin = [single]($w * 0.105)
  $glow = New-Object System.Drawing.Drawing2D.GraphicsPath
  $gd = $starR * 2.6
  $glow.AddEllipse($cx - $gd/2, $cx - $gd/2, $gd, $gd)
  $pgb = New-Object System.Drawing.Drawing2D.PathGradientBrush($glow)
  $pgb.CenterColor = [System.Drawing.Color]::FromArgb(105, 170, 150, 255)
  $pgb.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 170, 150, 255))
  $g.FillPath($pgb, $glow)

  # 星芒
  $starPts = New-Star $cx $cx $starR $starRin
  $starPath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $starPath.AddPolygon($starPts)
  $srect = [System.Drawing.RectangleF]::new($cx - $starR, $cx - $starR, $starR * 2, $starR * 2)
  $sb = New-Object System.Drawing.Drawing2D.LinearGradientBrush($srect, [System.Drawing.Color]::FromArgb(255,180,252,255), [System.Drawing.Color]::FromArgb(255,255,138,238), 52.0)
  $blend = New-Object System.Drawing.Drawing2D.ColorBlend
  $blend.Colors = @(
    [System.Drawing.Color]::FromArgb(255,175,250,255),
    [System.Drawing.Color]::FromArgb(255,168,150,250),
    [System.Drawing.Color]::FromArgb(255,255,140,232)
  )
  $blend.Positions = @(0.0, 0.52, 1.0)
  $sb.InterpolationColors = $blend
  $g.FillPath($sb, $starPath)

  # 星芯
  $core = New-Object System.Drawing.Drawing2D.GraphicsPath
  $cd = $starRin * 2.1
  $core.AddEllipse($cx - $cd/2, $cx - $cd/2, $cd, $cd)
  $cb = New-Object System.Drawing.Drawing2D.PathGradientBrush($core)
  $cb.CenterColor = [System.Drawing.Color]::FromArgb(255,255,255,255)
  $cb.SurroundColors = @([System.Drawing.Color]::FromArgb(60,255,255,255))
  $g.FillPath($cb, $core)

  # 内描边
  $penW = [single]([Math]::Max(1.0, 2.2 * $s))
  $edge = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(52, 255, 255, 255), $penW)
  $g.DrawPath($edge, $path)

  $g.Dispose()
  return $bmp
}

$sizes = @(256, 128, 64, 48, 32, 16)
$pngs = @{}
foreach ($sz in $sizes) {
  $bmp = Render $sz
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $pngs[$sz] = $ms.ToArray()
  if ($sz -eq 256 -or $sz -eq 128 -or $sz -eq 32) {
    [System.IO.File]::WriteAllBytes((Join-Path $outDir "$sz`x$sz.png"), $pngs[$sz])
  }
  $bmp.Dispose(); $ms.Dispose()
}

# 组装 ICO（PNG 压缩帧）
$fs = [System.IO.File]::Create((Join-Path $outDir "icon.ico"))
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
foreach ($sz in $sizes) {
  $data = $pngs[$sz]
  $b = if ($sz -ge 256) { 0 } else { $sz }
  $bw.Write([byte]$b); $bw.Write([byte]$b)
  $bw.Write([byte]0); $bw.Write([byte]0)
  $bw.Write([UInt16]1); $bw.Write([UInt16]32)
  $bw.Write([UInt32]$data.Length); $bw.Write([UInt32]$offset)
  $offset += $data.Length
}
foreach ($sz in $sizes) { $bw.Write($pngs[$sz]) }
$bw.Flush(); $bw.Close(); $fs.Close()

Get-ChildItem $outDir | Select-Object Name, Length | Format-Table -AutoSize
