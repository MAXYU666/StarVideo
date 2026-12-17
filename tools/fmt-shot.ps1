param([string]$file, [string]$tag, [int]$wait = 4200)

Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Cap5 {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool alt);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
"@
[void][Cap5]::SetProcessDPIAware()

Get-Process -Name "星星视频","xingxing-video" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 450

$exe = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\src-tauri\target\release\xingxing-video.exe"
$p = Start-Process -FilePath $exe -ArgumentList "`"$file`"" -PassThru
$hwnd = [IntPtr]::Zero
$t0 = Get-Date
while (((Get-Date) - $t0).TotalMilliseconds -lt 4000) {
  Start-Sleep -Milliseconds 120
  $p.Refresh()
  if ($p.MainWindowHandle -ne 0) { $hwnd = $p.MainWindowHandle; break }
}
if ($hwnd -eq [IntPtr]::Zero) { "NO WINDOW"; exit 1 }

[void][Cap5]::SetWindowPos($hwnd, [IntPtr]::new(-1), 0, 0, 0, 0, 0x0043)
$fg = [Cap5]::GetForegroundWindow()
$tA = [Cap5]::GetWindowThreadProcessId($fg, [ref]([uint32]0))
$tB = [Cap5]::GetWindowThreadProcessId($hwnd, [ref]([uint32]0))
[void][Cap5]::AttachThreadInput($tA, [Cap5]::GetCurrentThreadId(), $true)
[void][Cap5]::SetForegroundWindow($hwnd)
[void][Cap5]::SwitchToThisWindow($hwnd, $true)
[void][Cap5]::AttachThreadInput($tA, [Cap5]::GetCurrentThreadId(), $false)

Start-Sleep -Milliseconds $wait

$out = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size)
$bmp.Save("$out\$tag.png", [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
"shot $tag"
