Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W2 {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[W2]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null

$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
$p = Get-Process "xingxing-video" -ErrorAction SilentlyContinue
if (-not $p) { $p = Get-Process "星星视频" -ErrorAction Stop }
$h = $p.MainWindowHandle
[W2]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 400

$r = New-Object W2+RECT
[W2]::GetWindowRect($h, [ref]$r) | Out-Null
$L = $r.Left; $T = $r.Top
Write-Output "win @$L,$T"

function Click([int]$x, [int]$y) {
  [W2]::SetCursorPos($L + $x, $T + $y) | Out-Null
  Start-Sleep -Milliseconds 150
  [W2]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 60
  [W2]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 500
}
function Move([int]$x, [int]$y) {
  [W2]::SetCursorPos($L + $x, $T + $y) | Out-Null
  Start-Sleep -Milliseconds 600
}
function Shot([string]$name) {
  $q = New-Object W2+RECT
  [W2]::GetWindowRect($h, [ref]$q) | Out-Null
  $w = $q.Right - $q.Left; $t = $q.Bottom - $q.Top
  $bmp = New-Object System.Drawing.Bitmap($w, $t)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($q.Left, $q.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
  $bmp.Save((Join-Path $outDir "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  Write-Output "saved $name"
}

# 先点画面把焦点拿回来
Click 500 400
Shot "p0-focus"

# 队列
Click 1208 27
Start-Sleep -Milliseconds 500
Shot "p1-queue"
Click 1208 27

# 媒体库
Click 1168 27
Start-Sleep -Milliseconds 700
Shot "p2-library"
Click 1168 27

# 设置
Click 1249 27
Start-Sleep -Milliseconds 700
Shot "p3-settings"
Click 1249 27

# 悬停进度条（预览帧）
Move 600 855
Start-Sleep -Milliseconds 900
Shot "p4-seek-hover"

Write-Output "done"
