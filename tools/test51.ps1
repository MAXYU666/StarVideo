Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class FW2 {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[FW2]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$DOWN = 0x0002; $UP = 0x0004
$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"

function ShotWin($h, $name) {
  $r = New-Object FW2+RECT
  [FW2]::GetWindowRect($h, [ref]$r) | Out-Null
  $w = $r.Right - $r.Left; $t = $r.Bottom - $r.Top
  if ($w -le 0 -or $t -le 0) { Write-Output "skip $name"; return }
  $bmp = New-Object System.Drawing.Bitmap($w, $t)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
  $bmp.Save((Join-Path $outDir "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  Write-Output ("saved {0} {1}x{2} at {3},{4}" -f $name, $w, $t, $r.Left, $r.Top)
}
function ClickPx($x, $y, $ms = 120) {
  [FW2]::SetCursorPos([int]$x, [int]$y) | Out-Null
  Start-Sleep -Milliseconds 160
  [FW2]::mouse_event($DOWN, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 70
  [FW2]::mouse_event($UP, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds $ms
}

$setup = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\dist\星星视频-5.2.0-安装包.exe"
Get-Process -Name "星星视频","xingxing-video" -ErrorAction SilentlyContinue | Stop-Process -Force
Get-Process | Where-Object { $_.Path -like "*安装包*" -or $_.Path -like "*starvideo-setup*" } | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 700

$p = Start-Process $setup -PassThru
Start-Sleep -Seconds 4
$p.Refresh(); $h = $p.MainWindowHandle
if ($h -eq 0) { Start-Sleep -Seconds 3; $p.Refresh(); $h = $p.MainWindowHandle }
Write-Output "setup hwnd=$h pid=$($p.Id)"
if ($h -eq 0) { Write-Output "NO WINDOW"; exit 1 }

[FW2]::SetWindowPos($h, [IntPtr]::new(-1), 0, 0, 0, 0, 0x0043) | Out-Null
[FW2]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 700
$r = New-Object FW2+RECT
[FW2]::GetWindowRect($h, [ref]$r) | Out-Null
$L = $r.Left; $T = $r.Top
ShotWin $h "s51-1-ready"

ClickPx ($L + 876) ($T + 560) 1400
ShotWin $h "s51-2-progress"
Start-Sleep -Seconds 12
ShotWin $h "s51-3-done"

Write-Output "--- 安装结果 ---"
$dir = "C:\Program Files\星星视频"
foreach ($f in @("$dir\星星视频.exe", "$dir\bin\ffmpeg.exe", "$dir\使用说明.txt", "$dir\卸载 星星视频.exe")) {
  "{0}  {1}" -f (Test-Path $f), $f
}
(Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\StarVideo" -ErrorAction SilentlyContinue) | Select-Object DisplayName,DisplayVersion
