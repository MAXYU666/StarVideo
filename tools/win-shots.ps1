Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Cap {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  public struct RECT { public int L, T, R, B; }
}
"@
[void][Cap]::SetProcessDPIAware()

$exe = "C:\Program Files\星星视频\星星视频.exe"
$out = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
Set-Content -LiteralPath "$env:APPDATA\星星视频\state.v3.json" -Value '{"theme":"dark","playlist":[],"lastPath":"","volume":0.8,"brightness":1}' -Encoding utf8

Get-Process -Name "星星视频" -ErrorAction SilentlyContinue | Stop-Process -Force
Get-ChildItem "$out\r*.png" -ErrorAction SilentlyContinue | Remove-Item -Force
Start-Sleep -Milliseconds 900

$t0 = Get-Date
$p = Start-Process -FilePath $exe -PassThru
$hwnd = [IntPtr]::Zero
while (((Get-Date) - $t0).TotalMilliseconds -lt 2000 -and $hwnd -eq [IntPtr]::Zero) {
  Start-Sleep -Milliseconds 12
  $p.Refresh()
  if ($p.MainWindowHandle -ne 0) { $hwnd = $p.MainWindowHandle }
}
[void][Cap]::SetWindowPos($hwnd, [IntPtr]::new(-1), 0,0,0,0, 0x0043)
[void][Cap]::SetForegroundWindow($hwnd)

$marks = @(400, 620, 820, 1000, 1200, 1500)
foreach ($m in $marks) {
  $tgt = $t0.AddMilliseconds($m)
  while ((Get-Date) -lt $tgt) { Start-Sleep -Milliseconds 5 }
  $r = New-Object Cap+RECT
  [void][Cap]::GetWindowRect($hwnd, [ref]$r)
  $w = $r.R - $r.L; $h = $r.B - $r.T
  if ($w -le 0 -or $h -le 0) { continue }
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $hdc = $g.GetHdc()
  [void][Cap]::PrintWindow($hwnd, $hdc, 2)
  $g.ReleaseHdc($hdc)
  $g.Dispose()
  $bmp.Save("$out\r$m.png", [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}
[void][Cap]::SetWindowPos($hwnd, [IntPtr]::new(-2), 0,0,0,0, 0x0003)
"done hwnd=$hwnd"