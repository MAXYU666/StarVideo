Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W2 {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  public struct RECT { public int L, T, R, B; }
}
"@
[void][W2]::SetProcessDPIAware()

$h = [IntPtr]::new(3278678)
$r = New-Object W2+RECT
[void][W2]::GetWindowRect($h, [ref]$r)
"rect: $($r.L),$($r.T) $($r.R - $r.L)x$($r.B - $r.T) visible=$([W2]::IsWindowVisible($h))"
$ok1 = [W2]::SetWindowPos($h, [IntPtr]::new(-1), 0, 0, 0, 0, 0x0013)  # TOPMOST|NOMOVE|NOSIZE|NOACTIVATE off
$ok2 = [W2]::BringWindowToTop($h)
$ok3 = [W2]::SetForegroundWindow($h)
"topmost=$ok1 bring=$ok2 fg=$ok3 newfg=$([W2]::GetForegroundWindow())"
Start-Sleep -Milliseconds 600
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
"screen: $($b.Width)x$($b.Height)"
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size)
$bmp.Save("C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots\probe-top.png", [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
"shot ok"