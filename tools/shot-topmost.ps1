param(
  [string]$Match = "*Program Files\星星视频\星星视频.exe*",
  [string]$Name = "t1-app",
  [int]$X = 20, [int]$Y = 20, [int]$W = 1250, [int]$H = 760
)
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class MW {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[MW]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
$p = Get-Process | Where-Object { $_.Path -like $Match -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { "app window not found"; exit 1 }
$h = $p.MainWindowHandle
[MW]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x0003) | Out-Null
$r = New-Object MW+RECT
[MW]::GetWindowRect($h, [ref]$r) | Out-Null
$curW = $r.Right - $r.Left; $curH = $r.Bottom - $r.Top
if ($curW -ne $W -or $curH -ne $H) {
  [MW]::MoveWindow($h, $X, $Y, $W, $H, $true) | Out-Null
  Start-Sleep -Milliseconds 800
  [MW]::GetWindowRect($h, [ref]$r) | Out-Null
}
if ($PSBoundParameters.ContainsKey('X')) { [MW]::SetCursorPos(($r.Left + 5), ($r.Top + 5)) | Out-Null }
Start-Sleep -Milliseconds 900
$w = $r.Right - $r.Left; $t = $r.Bottom - $r.Top
$bmp = New-Object System.Drawing.Bitmap($w, $t)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
$bmp.Save((Join-Path $outDir "$Name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
[MW]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x0003) | Out-Null
"hwnd=$h saved $Name $w x $t"
