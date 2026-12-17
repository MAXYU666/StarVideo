Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W6 {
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
[W6]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
$p = Get-Process "星星视频" -ErrorAction Stop
$h = $p.MainWindowHandle
[W6]::MoveWindow($h, 10, 6, 1180, 730, $true) | Out-Null
[W6]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 1200

$r = New-Object W6+RECT; [W6]::GetWindowRect($h, [ref]$r) | Out-Null
$c = New-Object W6+RECT; [W6]::GetClientRect($h, [ref]$c) | Out-Null
$L = $r.Left; $T = $r.Top; $cw = $c.Right - $c.Left; $ch = $c.Bottom - $c.Top
$scale = $cw / 1180.0
Write-Output "win=$L,$T client=${cw}x${ch} scale=$scale"

function Shot([string]$name) {
  $q = New-Object W6+RECT; [W6]::GetWindowRect($h, [ref]$q) | Out-Null
  $w = $q.Right - $q.Left; $t = $q.Bottom - $q.Top
  $bmp = New-Object System.Drawing.Bitmap($w, $t)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($q.Left, $q.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
  $bmp.Save((Join-Path $outDir "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  Write-Output "saved $name ${w}x${t}"
}
# 以「距右边缘的 CSS 像素」定位标题栏按钮
function ClickR([int]$fromRight, [int]$cy) {
  $x = $L + [int](($cw / $scale - $fromRight) * $scale)
  $y = $T + [int]($cy * $scale)
  [W6]::SetCursorPos($x, $y) | Out-Null
  Start-Sleep -Milliseconds 200
  [W6]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 60
  [W6]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 800
}

Shot "u1-main"
ClickR 307 27
Shot "u2-library"
ClickR 307 27
ClickR 267 27
Shot "u3-queue"
ClickR 267 27
ClickR 226 27
Shot "u4-settings"
ClickR 226 27
Write-Output "done"
