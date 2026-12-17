Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W7 {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[W7]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
$scale = 1.25

Get-Process "星星视频","xingxing-video" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 900
Start-Process "C:\Program Files\星星视频\星星视频.exe" | Out-Null
Start-Sleep -Seconds 5
$p = Get-Process "星星视频" -ErrorAction Stop
$h = $p.MainWindowHandle
if ($h -eq 0) { Start-Sleep -Seconds 2; $p.Refresh(); $h = $p.MainWindowHandle }
[W7]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 800

$r = New-Object W7+RECT; [W7]::GetWindowRect($h, [ref]$r) | Out-Null
$L = $r.Left; $T = $r.Top; $R = $r.Right
Write-Output "win=$L,$T size=$(($r.Right-$r.Left))x$(($r.Bottom-$r.Top))"

function Shot([string]$name) {
  $q = New-Object W7+RECT; [W7]::GetWindowRect($h, [ref]$q) | Out-Null
  $w = $q.Right - $q.Left; $t = $q.Bottom - $q.Top
  $bmp = New-Object System.Drawing.Bitmap($w, $t)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($q.Left, $q.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
  $bmp.Save((Join-Path $outDir "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  Write-Output "saved $name ${w}x${t}"
}
function ClickR([int]$fromRightCss, [int]$cyCss) {
  $x = $R - [int]($fromRightCss * $scale)
  $y = $T + [int]($cyCss * $scale)
  [W7]::SetCursorPos($x, $y) | Out-Null
  Start-Sleep -Milliseconds 200
  [W7]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 60
  [W7]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 900
}

Shot "v1-main"
ClickR 307 27
Shot "v2-library"
ClickR 307 27
ClickR 267 27
Shot "v3-queue"
ClickR 267 27
ClickR 226 27
Shot "v4-settings"
ClickR 226 27
Write-Output "done"
