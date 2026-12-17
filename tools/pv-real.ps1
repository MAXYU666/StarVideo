Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W3 {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[W3]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null

$p = Get-Process "xingxing-video" -ErrorAction SilentlyContinue
if (-not $p) { $p = Get-Process "星星视频" -ErrorAction Stop }
$h = $p.MainWindowHandle
[W3]::SetForegroundWindow($h) | Out-Null
$r = New-Object W3+RECT
[W3]::GetWindowRect($h, [ref]$r) | Out-Null
$c = New-Object W3+RECT
[W3]::GetClientRect($h, [ref]$c) | Out-Null
$L = $r.Left; $T = $r.Top
[W3]::MoveWindow($h, 40, 40, 1100, 700, $true) | Out-Null
Start-Sleep -Milliseconds 800
[W3]::GetWindowRect($h, [ref]$r) | Out-Null
[W3]::GetClientRect($h, [ref]$c) | Out-Null
$L = $r.Left; $T = $r.Top; $cw = $c.Right - $c.Left; $ch = $c.Bottom - $c.Top; $scale = $cw / 1168.0
$cw = $c.Right - $c.Left; $ch = $c.Bottom - $c.Top
$scale = $cw / 1168.0
Write-Output "win=$L,$T client=${cw}x${ch} scale=$scale"

# seek 在 CSS 里 x 72..1096 y 677..697
$sx = [int]($L + (72 + 1024 * 0.42) * $scale)
$sy = [int]($T + 687 * $scale)
[W3]::SetCursorPos($sx - 40, $sy - 100) | Out-Null
Start-Sleep -Milliseconds 300
[W3]::SetCursorPos($sx, $sy) | Out-Null
Start-Sleep -Milliseconds 200
[W3]::SetCursorPos($sx + 6, $sy) | Out-Null
Start-Sleep -Milliseconds 1000

$bmp = New-Object System.Drawing.Bitmap($cw, $ch)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($L, $T, 0, 0, (New-Object System.Drawing.Size($cw, $ch)))
$bmp.Save("C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots\s1-pv-real.png", [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Output "cursor=$sx,$sy saved"
