param([int]$x = 0, [int]$y = 0, [string]$tag = "hov", [int]$wheel = 0)
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class HV {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[HV]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$out = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
$p = Get-Process -Name "星星视频","xingxing-video" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $p) { "app not running"; exit 1 }
$h = $p.MainWindowHandle
[HV]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 400
$r = New-Object HV+RECT
[HV]::GetWindowRect($h, [ref]$r) | Out-Null
[HV]::SetCursorPos([int]($r.Left + $x), [int]($r.Top + $y)) | Out-Null
Start-Sleep -Milliseconds 300
if ($wheel -ne 0) {
  for ($i = 0; $i -lt [Math]::Abs($wheel); $i++) {
    [HV]::mouse_event(0x0800, 0, 0, [int]([Math]::Sign($wheel) * -120), [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 60
  }
}
Start-Sleep -Milliseconds 900
$w = $r.Right - $r.Left; $t = $r.Bottom - $r.Top
$bmp = New-Object System.Drawing.Bitmap($w, $t)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
$bmp.Save((Join-Path $out "$tag.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
"hover $x,$y saved $tag"
