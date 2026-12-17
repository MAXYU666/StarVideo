Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class SW {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[SW]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$DOWN = 0x0002; $UP = 0x0004

$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$exe = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\setup\target\release\starvideo-setup.exe"

Get-Process starvideo-setup -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 400
$p = Start-Process $exe -PassThru
Start-Sleep -Seconds 3
$p.Refresh()
$h = $p.MainWindowHandle
if ($h -eq 0) { Start-Sleep -Seconds 2; $p.Refresh(); $h = $p.MainWindowHandle }
Write-Output "hwnd=$h pid=$($p.Id)"
$dpi = [SW]::GetDpiForWindow($h)
$scale = $dpi / 96.0
Write-Output "dpi=$dpi scale=$scale"

$r = New-Object SW+RECT
[SW]::GetWindowRect($h, [ref]$r) | Out-Null
$L = $r.Left; $T = $r.Top
Write-Output ("rect {0},{1} - {2},{3}" -f $r.Left,$r.Top,$r.Right,$r.Bottom)
[SW]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 500

function Shot([string]$name) {
  $rr = New-Object SW+RECT
  [SW]::GetWindowRect($h, [ref]$rr) | Out-Null
  $w = $rr.Right - $rr.Left; $t = $rr.Bottom - $rr.Top
  $bmp = New-Object System.Drawing.Bitmap($w, $t)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($rr.Left, $rr.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
  $bmp.Save((Join-Path $outDir "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  Write-Output ("saved {0} {1}x{2}" -f $name,$w,$t)
}

function ClickCss([double]$cx, [double]$cy) {
  $x = [int]($L + $cx * $scale); $y = [int]($T + $cy * $scale)
  [SW]::SetCursorPos($x, $y) | Out-Null
  Start-Sleep -Milliseconds 150
  [SW]::mouse_event($DOWN, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 60
  [SW]::mouse_event($UP, 0, 0, 0, [UIntPtr]::Zero)
  Write-Output "click css($cx,$cy) -> ($x,$y)"
}

Shot "s1-install"

# 立即安装按钮
ClickCss 682 452
Start-Sleep -Milliseconds 700
Shot "s2-progress"
Start-Sleep -Milliseconds 1400
Shot "s3-done"
Start-Sleep -Milliseconds 2200
Shot "s4-done2"

Write-Output "--- verify ---"
Test-Path "C:\Program Files\星星视频\星星视频.exe"
Test-Path "C:\Program Files\星星视频\卸载 星星视频.exe"
Test-Path "C:\Users\Public\Desktop\星星视频.lnk"
Test-Path "C:\ProgramData\Microsoft\Windows\Start Menu\Programs\星星视频\星星视频.lnk"
Test-Path "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\星星视频.lnk"
reg query "HKLM\SOFTWARE\StarVideo" 2>&1 | Out-String
reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\StarVideo" /v DisplayName 2>&1 | Out-String
reg query "HKLM\SOFTWARE\Classes\SystemFileAssociations\.mp4\shell\StarVideo\command" 2>&1 | Out-String

