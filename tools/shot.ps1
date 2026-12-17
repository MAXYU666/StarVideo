Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int t, bool r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, int d, UIntPtr e);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
}
"@

[W]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null

$WHEEL = 0x0800; $DOWN = 0x0002; $UP = 0x0004

$exe = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\src-tauri\target\release\xingxing-video.exe"
$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

Get-Process xingxing-video -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 500
$p = Start-Process $exe -PassThru
Start-Sleep -Seconds 3
$p.Refresh()
$h = $p.MainWindowHandle
if ($h -eq 0) { Start-Sleep -Seconds 2; $p.Refresh(); $h = $p.MainWindowHandle }
$dpi = [W]::GetDpiForWindow($h)
$scale = $dpi / 96.0
Write-Output "hwnd=$h dpi=$dpi scale=$scale"

$winW = [int](1000 * $scale); $winH = [int](620 * $scale)
[W]::MoveWindow($h, 40, 40, $winW, $winH, $true) | Out-Null
[W]::SetForegroundWindow($h) | Out-Null
[W]::BringWindowToTop($h) | Out-Null
Start-Sleep -Milliseconds 500
# 点一下标题栏把焦点拿回来
[W]::SetCursorPos(300, 60) | Out-Null
Start-Sleep -Milliseconds 120
[W]::mouse_event($DOWN, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 50
[W]::mouse_event($UP, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 700

function Shot([string]$name) {
  $r = New-Object W+RECT
  [W]::GetWindowRect($h, [ref]$r) | Out-Null
  $w = $r.Right - $r.Left; $t = $r.Bottom - $r.Top
  $bmp = New-Object System.Drawing.Bitmap($w, $t)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $t)))
  $bmp.Save((Join-Path $outDir "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  Write-Output ("saved {0} {1}x{2} @{3},{4}" -f $name, $w, $t, $r.Left, $r.Top)
}

$r = New-Object W+RECT
[W]::GetWindowRect($h, [ref]$r) | Out-Null
$L = $r.Left; $Tp = $r.Top; $R = $r.Right; $B = $r.Bottom

Shot "01-main"

# 音量图标：右边缘内 22px 开始，三个 32px 图标 + 6px 间距，按钮行中心 ≈ 底部 41*scale
$volX = $L + 1147; $volY = $Tp + 714
[W]::SetCursorPos($volX, $volY) | Out-Null
Start-Sleep -Milliseconds 700
Shot "02-hover-vol"

[W]::mouse_event($WHEEL, 0, 0, -480, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 350
[W]::mouse_event($WHEEL, 0, 0, -480, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 700
Shot "03-wheel"

$brX = $L + 1098; $brY = $Tp + 714
[W]::SetCursorPos($brX, $brY) | Out-Null
Start-Sleep -Milliseconds 700
Shot "04-hover-bright"

# 设置：齿轮在右侧第 4 个按钮
$gearX = $L + 1054; $gearY = $Tp + 31
[W]::SetCursorPos($gearX, $gearY) | Out-Null
Start-Sleep -Milliseconds 200
[W]::mouse_event($DOWN, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 60
[W]::mouse_event($UP, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 900
Shot "05-settings"

# 关掉设置，再点最大化
[W]::SetCursorPos(($L + 500), ($Tp + 300)) | Out-Null
Start-Sleep -Milliseconds 150
[W]::mouse_event($DOWN, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 60
[W]::mouse_event($UP, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 500

[W]::SetCursorPos(($L + 1172), ($Tp + 31)) | Out-Null
Start-Sleep -Milliseconds 200
[W]::mouse_event($DOWN, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 60
[W]::mouse_event($UP, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 1000
Shot "06-max"

Write-Output "done"


