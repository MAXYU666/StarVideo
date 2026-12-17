param([string]$file, [string]$tag, [int]$wait = 4200, [switch]$play, [int]$after = 2600)

Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Cap6 {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool alt);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  public struct RECT { public int L, T, R, B; }
}
"@
[void][Cap6]::SetProcessDPIAware()

Get-Process -Name "星星视频","xingxing-video" -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 500

$exe = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\src-tauri\target\release\xingxing-video.exe"
$args2 = if ($file) { "`"$file`"" } else { "" }
$p = if ($file) { Start-Process -FilePath $exe -ArgumentList $args2 -PassThru } else { Start-Process -FilePath $exe -PassThru }
$hwnd = [IntPtr]::Zero
$t0 = Get-Date
while (((Get-Date) - $t0).TotalMilliseconds -lt 4000) {
  Start-Sleep -Milliseconds 120
  $p.Refresh()
  if ($p.MainWindowHandle -ne 0) { $hwnd = $p.MainWindowHandle; break }
}
if ($hwnd -eq [IntPtr]::Zero) { "NO WINDOW"; exit 1 }

[void][Cap6]::ShowWindow($hwnd, 9)
[void][Cap6]::SetWindowPos($hwnd, [IntPtr]::new(-1), 0, 0, 0, 0, 0x0043)
$fg = [Cap6]::GetForegroundWindow()
$tA = [Cap6]::GetWindowThreadProcessId($fg, [ref]([uint32]0))
[void][Cap6]::AttachThreadInput($tA, [Cap6]::GetCurrentThreadId(), $true)
[void][Cap6]::SetForegroundWindow($hwnd)
[void][Cap6]::SwitchToThisWindow($hwnd, $true)
[void][Cap6]::AttachThreadInput($tA, [Cap6]::GetCurrentThreadId(), $false)
Start-Sleep -Milliseconds 250

$r = New-Object Cap6+RECT
[void][Cap6]::GetWindowRect($hwnd, [ref]$r)
"rect $($r.L),$($r.T) $($r.R-$r.L)x$($r.B-$r.T)"

Start-Sleep -Milliseconds $wait

if ($play) {
  $cx = [int](($r.L + $r.R) / 2)
  $cy = [int](($r.T + $r.B) / 2) - 10
  [void][Cap6]::SetCursorPos($cx, $cy)
  Start-Sleep -Milliseconds 220
  [Cap6]::mouse_event(0x0002, 0, 0, 0, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 60
  [Cap6]::mouse_event(0x0004, 0, 0, 0, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 200
  [void][Cap6]::SetCursorPos($cx, $cy + 200)
  Start-Sleep -Milliseconds $after
}

$out = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size)
$bmp.Save("$out\$tag.png", [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
"shot $tag"
