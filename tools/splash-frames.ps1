Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Cap2 {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
"@
[void][Cap2]::SetProcessDPIAware()

$exe = "C:\Program Files\星星视频\星星视频.exe"
$out = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
Set-Content -LiteralPath "$env:APPDATA\星星视频\state.v3.json" -Value '{"theme":"dark","playlist":[],"lastPath":"","volume":0.8,"brightness":1}' -Encoding utf8
Get-Process -Name "星星视频" -ErrorAction SilentlyContinue | Stop-Process -Force
Get-ChildItem "$out\t*.png" -ErrorAction SilentlyContinue | Remove-Item -Force
Start-Sleep -Milliseconds 900

$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$t0 = Get-Date
$p = Start-Process -FilePath $exe -PassThru
$hwnd = [IntPtr]::Zero
while (((Get-Date) - $t0).TotalMilliseconds -lt 2000 -and $hwnd -eq [IntPtr]::Zero) {
  Start-Sleep -Milliseconds 10
  $p.Refresh()
  if ($p.MainWindowHandle -ne 0) { $hwnd = $p.MainWindowHandle }
}

$marks = 300,450,600,750,900,1050,1200,1350,1500,1650,1800,2000
foreach ($m in $marks) {
  $tgt = $t0.AddMilliseconds($m)
  while ((Get-Date) -lt $tgt) { Start-Sleep -Milliseconds 4 }
  if ($hwnd -ne [IntPtr]::Zero) {
    [void][Cap2]::SetWindowPos($hwnd, [IntPtr]::new(-1), 0,0,0,0, 0x0043)
  }
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size)
  $bmp.Save("$out\t$m.png", [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
"done"
