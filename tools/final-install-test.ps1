Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class FW {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[FW]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$DOWN = 0x0002; $UP = 0x0004
$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"

function ShotWin($h, $name) {
  $r = New-Object FW+RECT
  [FW]::GetWindowRect($h, [ref]$r) | Out-Null
  $w = $r.Right - $r.Left; $t = $r.Bottom - $r.Top
  if ($w -le 0 -or $t -le 0) { Write-Output "skip $name"; return }
  $bmp = New-Object System.Drawing.Bitmap($w, $t)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
  $bmp.Save((Join-Path $outDir "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  Write-Output ("saved {0} {1}x{2}" -f $name, $w, $t)
}
function ClickPx($x, $y) {
  [FW]::SetCursorPos([int]$x, [int]$y) | Out-Null
  Start-Sleep -Milliseconds 140
  [FW]::mouse_event($DOWN, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 60
  [FW]::mouse_event($UP, 0, 0, 0, [UIntPtr]::Zero)
}

$setup = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\dist\星星视频-5.0.0-安装包.exe"
Get-Process | Where-Object { $_.Path -like "*安装包*" -or $_.Path -like "*starvideo-setup*" } | Stop-Process -Force
Start-Sleep -Milliseconds 500

$p = Start-Process $setup -PassThru
Start-Sleep -Seconds 3
$p.Refresh(); $h = $p.MainWindowHandle
if ($h -eq 0) { Start-Sleep -Seconds 2; $p.Refresh(); $h = $p.MainWindowHandle }
Write-Output "setup hwnd=$h pid=$($p.Id)"
$r = New-Object FW+RECT
[FW]::GetWindowRect($h, [ref]$r) | Out-Null
$L = $r.Left; $T = $r.Top
[FW]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 500
ShotWin $h "f1-install"

# 激活 + 立即安装
ClickPx ($L + 873) ($T + 545)
Start-Sleep -Seconds 1
ShotWin $h "f2-progress"
Start-Sleep -Seconds 3
ShotWin $h "f3-done"

# 立即打开
ClickPx ($L + 600) ($T + 447)
Start-Sleep -Seconds 5

$app = Get-Process | Where-Object { $_.Path -like "*Program Files\星星视频\星星视频.exe" } | Select-Object -First 1
if ($app) {
  $ah = $app.MainWindowHandle
  Write-Output "app hwnd=$ah"
  [FW]::SetForegroundWindow($ah) | Out-Null
  Start-Sleep -Milliseconds 800
  ShotWin $ah "f4-app"
} else {
  Write-Output "app not found"
}

