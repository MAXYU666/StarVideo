Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System; using System.Runtime.InteropServices;
public class S2 { [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v); }
"@
[S2]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null

$exe = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\src-tauri\target\release\xingxing-video.exe"
$outDir = "C:\Users\Administrator\Doubao\chats\2026-12-14\new-chat\StarVideo\tools\shots"

Get-Process xingxing-video -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 600
Start-Process $exe | Out-Null

function Shot([string]$name) {
  $w = 1536; $t = 960
  $bmp = New-Object System.Drawing.Bitmap($w, $t)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen(0, 0, 0, 0, (New-Object System.Drawing.Size($w, $t)))
  $bmp.Save((Join-Path $outDir "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

Start-Sleep -Milliseconds 900
Shot "s1-splash-a"
Start-Sleep -Milliseconds 550
Shot "s2-splash-b"
Start-Sleep -Milliseconds 500
Shot "s3-splash-fly"
Start-Sleep -Milliseconds 900
Shot "s4-after"
Write-Output "ok"
