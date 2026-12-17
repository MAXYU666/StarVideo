Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Cap4 {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  public struct RECT { public int L, T, R, B; }
}
"@
[void][Cap4]::SetProcessDPIAware()

$hwnd = [IntPtr]::new([int]$args[0])
$tag  = $args[1]
$out  = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"

[void][Cap4]::SetWindowPos($hwnd, [IntPtr]::new(-1), 0,0,0,0, 0x0043)
[void][Cap4]::SetForegroundWindow($hwnd)
if ($args.Count -ge 4) {
  Start-Sleep -Milliseconds 200
  [void][Cap4]::SetCursorPos([int]$args[2], [int]$args[3])
  Start-Sleep -Milliseconds 180
  [Cap4]::mouse_event(0x0002,0,0,0,[IntPtr]::Zero)
  Start-Sleep -Milliseconds 70
  [Cap4]::mouse_event(0x0004,0,0,0,[IntPtr]::Zero)
  Start-Sleep -Milliseconds ([int]($args[4] ?? 1200))
}
$r = New-Object Cap4+RECT
[void][Cap4]::GetWindowRect($hwnd, [ref]$r)
"rect $($r.L),$($r.T) $($r.R-$r.L)x$($r.B-$r.T)"
$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height
$g=[System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.X,$b.Y,0,0,$bmp.Size)
$bmp.Save("$out\$tag.png",[System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose();$bmp.Dispose()
"shot $tag $($b.Width)x$($b.Height)"