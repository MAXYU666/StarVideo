Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class PW {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[PW]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$DOWN = 0x0002; $UP = 0x0004

function ClickPx($x, $y) {
  [PW]::SetCursorPos([int]$x, [int]$y) | Out-Null
  Start-Sleep -Milliseconds 120
  [PW]::mouse_event($DOWN, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 60
  [PW]::mouse_event($UP, 0, 0, 0, [UIntPtr]::Zero)
}

$setup = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\dist\星星视频-5.0.0-安装包.exe"
Get-Process | Where-Object { $_.Path -like "*安装包*" } | Stop-Process -Force
Start-Sleep -Milliseconds 500
$p = Start-Process $setup -PassThru
Start-Sleep -Seconds 3
$p.Refresh(); $h = $p.MainWindowHandle
$r = New-Object PW+RECT
[PW]::GetWindowRect($h, [ref]$r) | Out-Null
$L = $r.Left; $T = $r.Top
[PW]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 700
Write-Output "rect=$L,$T"

foreach ($dy in 500, 520, 540, 555, 565) {
  $before = @(Get-Process powershell -ErrorAction SilentlyContinue).Count
  ClickPx ($L + 873) ($T + $dy)
  Start-Sleep -Milliseconds 700
  $after = @(Get-Process powershell -ErrorAction SilentlyContinue).Count
  $inst = @(Get-ChildItem "C:\Program Files\星星视频" -ErrorAction SilentlyContinue).Count
  Write-Output "dy=$dy ps=$before->$after files=$inst"
  if ($inst -gt 0) { Write-Output "HIT at dy=$dy"; break }
}
Start-Sleep -Seconds 3
$q = Get-Process | Where-Object { $_.Path -like "*安装包*" } | Select-Object -First 1
Write-Output "setup alive: $([bool]$q)"
