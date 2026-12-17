Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class UW {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[UW]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$DOWN = 0x0002; $UP = 0x0004
$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
$exe = "C:\Program Files\星星视频\卸载 星星视频.exe"

Get-Process | Where-Object { $_.Path -like "*星星视频*" -and $_.ProcessName -ne "星星视频" } | Stop-Process -Force
Start-Sleep -Milliseconds 400
$p = Start-Process $exe -PassThru
Start-Sleep -Seconds 3
$p.Refresh(); $h = $p.MainWindowHandle
if ($h -eq 0) { Start-Sleep -Seconds 2; $p.Refresh(); $h = $p.MainWindowHandle }
$dpi = [UW]::GetDpiForWindow($h); $scale = $dpi / 96.0
$r = New-Object UW+RECT
[UW]::GetWindowRect($h, [ref]$r) | Out-Null
$L = $r.Left; $T = $r.Top
[UW]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 400

$rr = New-Object UW+RECT
[UW]::GetWindowRect($h, [ref]$rr) | Out-Null
$w = $rr.Right - $rr.Left; $t = $rr.Bottom - $rr.Top
$bmp = New-Object System.Drawing.Bitmap($w, $t)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($rr.Left, $rr.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
$bmp.Save((Join-Path $outDir "u1-uninstall.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()

# 先点空白处激活窗口，再点「卸载」
[UW]::SetCursorPos([int]($L + 500), [int]($T + 400)) | Out-Null
Start-Sleep -Milliseconds 150
[UW]::mouse_event($DOWN, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 50; [UW]::mouse_event($UP, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 300
$x = [int]($L + 891); $y = [int]($T + 524)
[UW]::SetCursorPos($x, $y) | Out-Null
Start-Sleep -Milliseconds 200
[UW]::mouse_event($DOWN, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 60
[UW]::mouse_event($UP, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 500
$rr2 = New-Object UW+RECT
[UW]::GetWindowRect($h, [ref]$rr2) | Out-Null
if ($rr2.Right -gt 0) {
  $w2 = $rr2.Right - $rr2.Left; $t2 = $rr2.Bottom - $rr2.Top
  $b2 = New-Object System.Drawing.Bitmap($w2, $t2)
  $g2 = [System.Drawing.Graphics]::FromImage($b2)
  $g2.CopyFromScreen($rr2.Left, $rr2.Top, 0, 0, (New-Object System.Drawing.Size($w2, $t2)))
  $b2.Save((Join-Path $outDir "u2-after-click.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g2.Dispose(); $b2.Dispose()
}
Start-Sleep -Seconds 5

"--- after uninstall ---"
"dir exists: " + (Test-Path "C:\Program Files\星星视频")
"desktop lnk: " + (Test-Path "C:\Users\Public\Desktop\星星视频.lnk")
"start menu: " + (Test-Path "C:\ProgramData\Microsoft\Windows\Start Menu\Programs\星星视频")
"taskbar lnk: " + (Test-Path "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\星星视频.lnk")
"reg starvideo: " + (Test-Path "HKLM:\SOFTWARE\StarVideo")
"reg uninstall: " + (Test-Path "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\StarVideo")
"reg mp4 ctx: " + (Test-Path "HKLM:\SOFTWARE\Classes\SystemFileAssociations\.mp4\shell\StarVideo")



