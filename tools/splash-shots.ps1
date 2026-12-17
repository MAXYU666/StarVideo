Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Dpi { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); }
"@
[void][Dpi]::SetProcessDPIAware()
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W {
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
"@
$HWND_TOPMOST = [IntPtr]::new(-1)
$HWND_NOTOPMOST = [IntPtr]::new(-2)
$SWP_NOMOVE = 0x0002; $SWP_NOSIZE = 0x0001; $SWP_SHOWWINDOW = 0x0040

$exe = "C:\Program Files\星星视频\星星视频.exe"
$state = "$env:APPDATA\星星视频\state.v3.json"
Set-Content -LiteralPath $state -Value '{"theme":"dark","playlist":[],"lastPath":"","volume":0.8,"brightness":1}' -Encoding utf8

$out = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
Get-ChildItem "$out\q*.png" -ErrorAction SilentlyContinue | Remove-Item -Force
Get-Process | Where-Object { $_.Path -like "*星星视频*" } | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 900

$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$t0 = Get-Date
$p = Start-Process -FilePath $exe -PassThru
$hwnd = [IntPtr]::Zero
while (((Get-Date) - $t0).TotalMilliseconds -lt 1600 -and $hwnd -eq [IntPtr]::Zero) {
  Start-Sleep -Milliseconds 12
  $p.Refresh()
  if ($p.MainWindowHandle -ne 0) { $hwnd = $p.MainWindowHandle }
}
if ($hwnd -ne [IntPtr]::Zero) {
  [void][W]::SetWindowPos($hwnd, $HWND_TOPMOST, 0,0,0,0, ($SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_SHOWWINDOW))
  [void][W]::SetForegroundWindow($hwnd)
}
$marks = @(650, 850, 1050, 1250, 1450, 1750)
foreach ($m in $marks) {
  $tgt = $t0.AddMilliseconds($m)
  while ((Get-Date) -lt $tgt) { Start-Sleep -Milliseconds 5 }
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size)
  $bmp.Save("$out\q$m.png", [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
if ($hwnd -ne [IntPtr]::Zero) { [void][W]::SetWindowPos($hwnd, $HWND_NOTOPMOST, 0,0,0,0, ($SWP_NOMOVE -bor $SWP_NOSIZE)) }
"hwnd=$hwnd screen=$($b.Width)x$($b.Height)"