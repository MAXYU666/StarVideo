Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Cap3 {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool alt);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
}
"@
[void][Cap3]::SetProcessDPIAware()

function Focus-Win([IntPtr]$h) {
  $fg = [Cap3]::GetForegroundWindow()
  $pid1 = 0; $pid2 = 0
  $t1 = [Cap3]::GetWindowThreadProcessId($fg, [ref]$pid1)
  $t2 = [Cap3]::GetWindowThreadProcessId($h, [ref]$pid2)
  $cur = [Cap3]::GetCurrentThreadId()
  [void][Cap3]::AttachThreadInput($cur, $t1, $true)
  [void][Cap3]::AttachThreadInput($cur, $t2, $true)
  [void][Cap3]::BringWindowToTop($h)
  [void][Cap3]::SetForegroundWindow($h)
  [void][Cap3]::SwitchToThisWindow($h, $true)
  [void][Cap3]::AttachThreadInput($cur, $t1, $false)
  [void][Cap3]::AttachThreadInput($cur, $t2, $false)
}

$exe = "C:\Program Files\星星视频\星星视频.exe"
$out = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
Set-Content -LiteralPath "$env:APPDATA\星星视频\state.v3.json" -Value '{"theme":"dark","playlist":[],"lastPath":"","volume":0.8,"brightness":1}' -Encoding utf8
Get-Process -Name "星星视频" -ErrorAction SilentlyContinue | Stop-Process -Force
Get-ChildItem "$out\u*.png" -ErrorAction SilentlyContinue | Remove-Item -Force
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
[void][Cap3]::SetWindowPos($hwnd, [IntPtr]::new(-1), 0,0,0,0, 0x0043)
Focus-Win $hwnd

$marks = 500,700,900,1100,1300,1500,1700
foreach ($m in $marks) {
  $tgt = $t0.AddMilliseconds($m)
  while ((Get-Date) -lt $tgt) { Start-Sleep -Milliseconds 4 }
  [void][Cap3]::SetWindowPos($hwnd, [IntPtr]::new(-1), 0,0,0,0, 0x0043)
  Focus-Win $hwnd
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size)
  $bmp.Save("$out\u$m.png", [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
[void][Cap3]::SetWindowPos($hwnd, [IntPtr]::new(-2), 0,0,0,0, 0x0003)
"done"