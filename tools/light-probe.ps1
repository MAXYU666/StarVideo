Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W9 {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[W9]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"

# 切到浅色主题
$sf = "$env:APPDATA\星星视频\state.v3.json"
$j = Get-Content $sf -Raw | ConvertFrom-Json
$j.theme = "light"
$j | ConvertTo-Json -Depth 12 | Set-Content $sf -Encoding utf8

Get-Process "星星视频","xingxing-video" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 800

$sw = [System.Diagnostics.Stopwatch]::StartNew()
Start-Process "C:\Program Files\星星视频\星星视频.exe" | Out-Null
$h = [IntPtr]::Zero
$tWin = -1
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Milliseconds 50
  $p = Get-Process "星星视频" -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($p) { $h = $p.MainWindowHandle; $tWin = $sw.ElapsedMilliseconds; break }
}
Write-Output "window appeared at ${tWin}ms"
Start-Sleep -Seconds 3
$sw.Stop()
Write-Output "settled at $($sw.ElapsedMilliseconds)ms"

[W9]::ShowWindow($h, 9) | Out-Null
[W9]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Seconds 1
$r = New-Object W9+RECT; [W9]::GetWindowRect($h, [ref]$r) | Out-Null
$w = $r.Right - $r.Left; $t = $r.Bottom - $r.Top
$bmp = New-Object System.Drawing.Bitmap($w, $t)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
$bmp.Save((Join-Path $outDir "x1-light.png"), [System.Drawing.Imaging.ImageFormat]::Png)
# 右下角放大
$rect = New-Object System.Drawing.Rectangle($w-160, $t-160, 160, 160)
$z = New-Object System.Drawing.Bitmap(480, 480)
$g2 = [System.Drawing.Graphics]::FromImage($z)
$g2.InterpolationMode = 'NearestNeighbor'
$g2.DrawImage($bmp, (New-Object System.Drawing.Rectangle(0,0,480,480)), $rect, [System.Drawing.GraphicsUnit]::Pixel)
$z.Save((Join-Path $outDir "x2-corner.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$g2.Dispose(); $z.Dispose(); $g.Dispose(); $bmp.Dispose()
Write-Output "saved x1-light.png ${w}x${t}"
