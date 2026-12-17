param([string]$file = "C:\Users\Administrator\Videos\st-test\t-dual.mkv", [string]$tag = "t52", [int]$wait = 9000, [int]$cx = 0, [int]$cy = 0, [int]$cx2 = 0, [int]$cy2 = 0)
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W52 {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[W52]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$out = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
function Shot($h, $name) {
  $r = New-Object W52+RECT
  [W52]::GetWindowRect($h, [ref]$r) | Out-Null
  $w = $r.Right - $r.Left; $t = $r.Bottom - $r.Top
  $bmp = New-Object System.Drawing.Bitmap($w, $t)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
  $bmp.Save((Join-Path $out "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  "saved $name  win=$($r.Left),$($r.Top) ${w}x${t}"
}
function Click($x, $y, $ms = 500) {
  [W52]::SetCursorPos([int]$x, [int]$y) | Out-Null
  Start-Sleep -Milliseconds 160
  [W52]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 70
  [W52]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds $ms
}

Get-Process -Name "星星视频","xingxing-video" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 700
$exe = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\src-tauri\target\release\xingxing-video.exe"
$p = Start-Process $exe -ArgumentList "`"$file`"" -PassThru
Start-Sleep -Milliseconds $wait
$p.Refresh(); $h = $p.MainWindowHandle
if ($h -eq 0) { Start-Sleep -Seconds 3; $p.Refresh(); $h = $p.MainWindowHandle }
[W52]::ShowWindow($h, 9) | Out-Null
[W52]::SetWindowPos($h, [IntPtr]::new(-1), 180, 110, 1460, 960, 0x0044) | Out-Null
[W52]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 800
$r0 = New-Object W52+RECT
[W52]::GetWindowRect($h, [ref]$r0) | Out-Null
Shot $h "$tag-1-open"
if ($cx -ne 0) {
  Click ($r0.Left + $cx) ($r0.Top + $cy) 900
  Shot $h "$tag-2-menu"
}
if ($cx2 -ne 0) {
  Click ($r0.Left + $cx2) ($r0.Top + $cy2) 2500
  Shot $h "$tag-3-after"
}
