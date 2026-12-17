Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W5 {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[W5]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null

$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
$p = Get-Process "星星视频" -ErrorAction Stop
$h = $p.MainWindowHandle
[W5]::MoveWindow($h, 20, 10, 1180, 740, $true) | Out-Null
[W5]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 900

$r = New-Object W5+RECT; [W5]::GetWindowRect($h, [ref]$r) | Out-Null
$c = New-Object W5+RECT; [W5]::GetClientRect($h, [ref]$c) | Out-Null
$L = $r.Left; $T = $r.Top
$cw = $c.Right - $c.Left; $ch = $c.Bottom - $c.Top
$scale = $cw / 1180.0
Write-Output "win=$L,$T client=${cw}x${ch} scale=$scale"

function Shot([string]$name) {
  $q = New-Object W5+RECT; [W5]::GetWindowRect($h, [ref]$q) | Out-Null
  $w = $q.Right - $q.Left; $t = $q.Bottom - $q.Top
  $bmp = New-Object System.Drawing.Bitmap($w, $t)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($q.Left, $q.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
  $bmp.Save((Join-Path $outDir "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  Write-Output "saved $name ${w}x${t}"
}
function Click([int]$cx, [int]$cy) {
  [W5]::SetCursorPos($L + [int]($cx * $scale), $T + [int]($cy * $scale)) | Out-Null
  Start-Sleep -Milliseconds 180
  [W5]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 60
  [W5]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 700
}

Shot "t1-main"
# 标题栏按钮（CSS 坐标：媒体库 1168? 以 1180 宽算比例）
Click 1112 27
Shot "t2-library"
Click 1112 27
Click 1152 27
Shot "t3-queue"
Click 1152 27
Click 1192 27
Shot "t4-settings"
Click 1192 27
Write-Output "done"
