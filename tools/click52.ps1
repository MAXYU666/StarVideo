param([int]$x = 0, [int]$y = 0, [string]$tag = "click", [int]$pgdn = 0, [switch]$shotOnly, [int]$dx = 0)
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class CK {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[CK]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$out = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
$p = Get-Process -Name "xingxing-video" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $p) { "app not running"; exit 1 }
$h = $p.MainWindowHandle
[CK]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 400
$r = New-Object CK+RECT
[CK]::GetWindowRect($h, [ref]$r) | Out-Null
if ($pgdn -gt 0) {
  [CK]::SetCursorPos([int]($r.Left + 520), [int]($r.Top + 152)) | Out-Null
  Start-Sleep -Milliseconds 150
  [CK]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60
  [CK]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 300
  $keys = ('{PGDN}' * $pgdn)
  [System.Windows.Forms.SendKeys]::SendWait($keys)
  Start-Sleep -Milliseconds 700
}
if (-not $shotOnly) {
  [CK]::SetCursorPos([int]($r.Left + $x + $dx), [int]($r.Top + $y)) | Out-Null
  Start-Sleep -Milliseconds 220
  [CK]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 70
  [CK]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 1400
}
$w = $r.Right - $r.Left; $t = $r.Bottom - $r.Top
$bmp = New-Object System.Drawing.Bitmap($w, $t)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
$bmp.Save((Join-Path $out "$tag.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
"saved $tag"
