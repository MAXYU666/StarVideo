Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W8 {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@
[W8]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"

Get-Process "星星视频","xingxing-video" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 800
Start-Process "C:\Program Files\星星视频\星星视频.exe" | Out-Null

$h = [IntPtr]::Zero
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Milliseconds 500
  $p = Get-Process "星星视频" -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($p) { $h = $p.MainWindowHandle; break }
}
if ($h -eq [IntPtr]::Zero) { Write-Output "NO WINDOW"; exit 1 }
[W8]::ShowWindow($h, 9) | Out-Null
[W8]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Seconds 2

$r = New-Object W8+RECT
if (-not [W8]::GetWindowRect($h, [ref]$r)) { Write-Output "RECT FAIL"; exit 1 }
$w = $r.Right - $r.Left; $t = $r.Bottom - $r.Top
Write-Output "hwnd=$h rect=$($r.Left),$($r.Top) ${w}x${t}"
if ($w -lt 800 -or $t -lt 400) { Write-Output "BAD RECT"; exit 1 }
$bmp = New-Object System.Drawing.Bitmap($w, $t)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
$bmp.Save((Join-Path $outDir "w1-installed-final.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Output "saved w1-installed-final ${w}x${t}"
