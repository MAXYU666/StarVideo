Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W4 {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[W4]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$p = Get-Process "星星视频" -EA SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
$h = $p.MainWindowHandle
[W4]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 800
$r = New-Object W4+RECT
[W4]::GetWindowRect($h, [ref]$r) | Out-Null

# 齿轮：窗口内 (1014, 28) @125%
[W4]::SetCursorPos(($r.Left + 1014), ($r.Top + 28)) | Out-Null
Start-Sleep -Milliseconds 300
[W4]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 80
[W4]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 600
[W4]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 80
[W4]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 1200
# 把鼠标挪开，避免悬停态
[W4]::SetCursorPos(($r.Left + 400), ($r.Top + 700)) | Out-Null
Start-Sleep -Milliseconds 500

function Shot([string]$name) {
  $rr = New-Object W4+RECT
  [W4]::GetWindowRect($h, [ref]$rr) | Out-Null
  $w = $rr.Right - $rr.Left; $t = $rr.Bottom - $rr.Top
  $bmp = New-Object System.Drawing.Bitmap($w, $t)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($rr.Left, $rr.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
  $bmp.Save("C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots\$name.png", [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  "saved $name $w x $t"
}
Shot "h2-settings"
