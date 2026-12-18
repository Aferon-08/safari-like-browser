$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class Wizard {
  [StructLayout(LayoutKind.Sequential)] public struct R {public int X1,Y1,X2,Y2;}
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, int flags);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
}
'@
function Save-DialogImage([IntPtr] $window, [string] $file) {
  $r = New-Object Wizard+R
  if (![Wizard]::GetWindowRect($window,[ref]$r)) {throw 'Missing wizard window'}
  $image = [System.Drawing.Bitmap]::new($r.X2-$r.X1,$r.Y2-$r.Y1)
  $graphics = [System.Drawing.Graphics]::FromImage($image)
  $dc = $graphics.GetHdc()
  $drawn = [Wizard]::PrintWindow($window, $dc, 2)
  $graphics.ReleaseHdc($dc)
  $graphics.Dispose()
  $image.Save((Join-Path $pwd $file),[System.Drawing.Imaging.ImageFormat]::Png)
  $image.Dispose()
  Write-Host "Captured $file ($drawn)"
}
$p = Start-Process '.\Lume-Setup-x64.exe' -PassThru
for ($i=0; $i -lt 25; $i++) {
  Start-Sleep -Seconds 1
  $p.Refresh()
  $hwnd = $p.MainWindowHandle
  $next = [Wizard]::GetDlgItem($hwnd, 1)
  if ($next -and [Wizard]::IsWindowEnabled($next)) {break}
}
Write-Host "Installer title $($p.MainWindowTitle)"
if (!$next) { throw 'No wizard button' }
Start-Sleep -Milliseconds 600
Save-DialogImage $hwnd 'welcome.png'
[Wizard]::PostMessage($next,0xF5,0,0)
$main = Join-Path $env:LOCALAPPDATA 'Programs\Lume\Lume.exe'
for ($i=0; $i -lt 40; $i++) {
  Start-Sleep -Seconds 1
  if ((Test-Path $main) -and [Wizard]::IsWindowEnabled($next)) {break}
}
Start-Sleep -Seconds 1
Save-DialogImage $hwnd 'finish.png'
if (!(Test-Path $main)) {throw 'Wizard did not install Lume'}
[Wizard]::PostMessage($next,0xF5,0,0)
if (!$p.WaitForExit(20000)) {throw 'Wizard did not close'}
Start-Sleep -Seconds 6
$browser = Get-Process -Name Lume | Where-Object { $_.MainWindowTitle } | Select-Object -First 1
if (!$browser) {throw 'Lume did not launch from finish page'}
Write-Host "PASS Finish opened $($browser.MainWindowTitle)"
$browser.CloseMainWindow()
