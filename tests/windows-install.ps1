# Run only on a fresh, disposable Windows runner without an existing Lume installation.
$ErrorActionPreference = 'Stop'
$installer = (Resolve-Path '.\Lume-Setup-x64.exe').Path
$path = Join-Path $env:LOCALAPPDATA 'Programs\Lume'
$exe = Join-Path $path 'Lume.exe'
$uninstall = Join-Path $path 'Uninstall.exe'
$profileDir = Join-Path $env:APPDATA 'Lume'
$menuLink = Join-Path ([Environment]::GetFolderPath('Programs')) 'Lume.lnk'
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LumeBrowser'
$client = 'HKCU:\Software\Clients\StartMenuInternet\Lume'
$progid = 'HKCU:\Software\Classes\LumeURL'
$registration = 'HKCU:\Software\RegisteredApplications'
if ((Test-Path $path) -or (Test-Path $profileDir) -or (Test-Path $menuLink) -or (Test-Path $key)) {
    throw 'Expected a clean user account'
}
function Install-LumeTestBuild {
    $process = Start-Process -FilePath $installer -ArgumentList '/S' -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Installation failed ($($process.ExitCode))" }
    foreach ($file in $exe, $uninstall, $menuLink, $key, $client, $progid) {
        if (!(Test-Path $file)) { throw "Missing $file" }
    }
    if ((Get-ItemProperty $key).DisplayVersion -ne '2.2.0') { throw 'Incorrect installed version' }
    $urls = Get-ItemProperty "$client\Capabilities\URLAssociations"
    if ($urls.http -ne 'LumeURL' -or $urls.https -ne 'LumeURL' -or
        (Get-ItemProperty $registration).Lume -ne 'Software\Clients\StartMenuInternet\Lume\Capabilities' -or
        (Get-Item "$progid\shell\open\command").GetValue('') -ne ('"' + $exe + '" --open-url -- "%1"')) { throw 'Incorrect browser registration' }
    Write-Host 'PASS install, Start menu, version and uninstall entry'
}
Install-LumeTestBuild
Expand-Archive .\Lume-Windows-x64.zip -DestinationPath .\portable
$payload = (Resolve-Path '.\portable\Lume').Path
$files = Get-ChildItem -Recurse -File $payload
foreach ($file in $files) {
    $rel = [IO.Path]::GetRelativePath($payload, $file.FullName)
    if ((Get-FileHash $file.FullName).Hash -ne (Get-FileHash (Join-Path $path $rel)).Hash) {
        throw "Payload mismatch in $rel"
    }
}
Write-Host "PASS $($files.Count) installed files match the verified ZIP"
# Give the browser a local page to restore. The title is set by the page itself.
$fixture = New-Item -ItemType Directory -Path '.\fixture'
Set-Content -Path '.\fixture\index.html' -Value '<!doctype html><title>initial</title><script>document.title="Lume Windows OK"</script>'
Set-Content -Path '.\fixture\external.html' -Value '<!doctype html><title>External Lume OK</title><body>Second page</body>'
$server = Start-Process -FilePath 'python' -ArgumentList '-m http.server 4141 --bind 127.0.0.1' -WorkingDirectory $fixture.FullName -PassThru
try {
    Start-Sleep -Seconds 2
    $null = Invoke-WebRequest 'http://127.0.0.1:4141/'
    New-Item $profileDir -ItemType Directory | Out-Null
    $state = Join-Path $profileDir 'browser.json'
    Set-Content -Encoding utf8NoBOM -Path $state -Value '{"last":"home","profiles":[{"id":"home","name":"Test"}],"home":{"session":{"active":1,"items":[{"id":1,"title":"Fixture","url":"http://127.0.0.1:4141/","group":"Test","pinned":false,"muted":false}],"groups":["Test"]}}}'
    $legacyHash = (Get-FileHash $state).Hash
    $newDir = Join-Path $profileDir 'Gecko\home'
    $newState = Join-Path $newDir 'lume.json'
    $engine = Join-Path $path 'engine\Lume.exe'
    $brand = (Get-Item $engine).VersionInfo
    if ($brand.FileDescription -ne 'Lume' -or $brand.ProductName -ne 'Lume' -or $brand.OriginalFilename -ne 'Lume.exe') { throw 'Incorrect engine branding' }
    Write-Host 'PASS Lume engine executable metadata'
    $startup = New-Item -ItemType Directory -Force -Path (Join-Path $newDir 'startupCache')
    $stale = Join-Path $startup.FullName 'scriptCache-current.bin'
    Set-Content $stale 'stale browser script'
    $oldScript = (Get-FileHash $stale).Hash
    Start-Process $exe
    for ($i=0; $i -lt 60; $i++) {
        Start-Sleep -Seconds 1
        $browser = Get-Process -Name 'Lume' -ErrorAction SilentlyContinue | Where-Object {
            $_.Path -eq $engine -and $_.MainWindowHandle -ne [IntPtr]::Zero -and $_.MainWindowTitle -like 'Lume Windows OK*'
        } | Select-Object -First 1
        if ($browser) { break }
    }
    if (!$browser) {
        Get-Process -Name 'Lume' -ErrorAction SilentlyContinue | Format-Table Id,Path,MainWindowTitle
        throw 'No page title from the installed browser'
    }
    $window = $browser.MainWindowHandle
    Write-Host "Window title $($browser.MainWindowTitle)"
    Start-Sleep -Seconds 2
    if ((Get-FileHash $state).Hash -ne $legacyHash -or !(Test-Path $newState)) { throw 'Failed profile migration' }
    $stamp = Get-Content (Join-Path $newDir 'lume-build') -Raw
    if ($stamp -notlike '2.2.0 *' -or ((Test-Path $stale) -and (Get-FileHash $stale).Hash -eq $oldScript)) {
        throw 'Stale browser code after upgrade'
    }
    Write-Host 'PASS Windows Gecko launch, script cache refresh, migration, navigation and JavaScript'
    # Ask the actual installed Gecko window which parts belong to the OS title bar.
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class LumeCaption {
    [StructLayout(LayoutKind.Sequential)]
    struct Point { public int x, y; }
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr hwnd, ref Point point);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr SendMessageW(IntPtr hwnd, uint msg, IntPtr wp, IntPtr lp);
    public static int Hit(IntPtr hwnd, int x, int y) {
        double scale = GetDpiForWindow(hwnd) / 96.0;
        var p = new Point {x = (int)(x * scale), y = (int)(y * scale)};
        if (!ClientToScreen(hwnd, ref p)) throw new Exception("Unknown browser window");
        return (int) SendMessageW(hwnd, 0x0084, IntPtr.Zero, (IntPtr)((p.y << 16) | (p.x & 65535)));
    }
}
'@
    $caption = [LumeCaption]::Hit($window, 140, 26)
    $control = [LumeCaption]::Hit($window, 44, 26)
    if ($caption -ne 2 -or $control -eq 2) {
        throw "Expected HTCAPTION beside the window buttons only. Caption=$caption, button=$control"
    }
    Write-Host 'PASS native Windows caption and interactive window buttons'
    Start-Process $exe -ArgumentList '--open-url','--','http://127.0.0.1:4141/external.html'
    for ($i=0; $i -lt 25; $i++) {
        Start-Sleep -Seconds 1
        $browser.Refresh()
        if ($browser.MainWindowTitle -like 'External Lume OK*') { break }
    }
    if ($browser.MainWindowTitle -notlike 'External Lume OK*' -or $window -ne $browser.MainWindowHandle) {
        throw "No external navigation in original window, got $($browser.MainWindowTitle)"
    }
    Start-Sleep -Seconds 2
    $session = (Get-Content $newState -Raw | ConvertFrom-Json).session
    $current = $session.items | Where-Object { $_.id -eq $session.active }
    if ($session.items.Count -ne 2 -or $current.url -ne 'http://127.0.0.1:4141/external.html') { throw 'Incorrect active tab' }
    Write-Host 'PASS HTTP activation in the existing window'
    if (!$browser.CloseMainWindow() -or !$browser.WaitForExit(20000)) { throw 'Could not close Lume' }
    Start-Sleep -Seconds 2
    $cache = Get-Content (Join-Path $newDir 'lume-previews.json') -Raw
    if (($cache | ConvertFrom-Json).'1'.data.Length -lt 50 -or $cache.Contains('data:image')) { throw 'Invalid preview cache' }
    Write-Host 'PASS protected tab preview in profile'
    if ((Get-Content $newState -Raw | ConvertFrom-Json).history.title -notcontains 'Lume Windows OK') { throw 'Visit not saved' }
} finally {
    Stop-Process -Id $server.Id -ErrorAction SilentlyContinue
}
$before = (Get-FileHash $newState).Hash
Install-LumeTestBuild
if ((Get-FileHash $newState).Hash -ne $before -or (Get-FileHash $state).Hash -ne $legacyHash) { throw 'Reinstall changed profile' }
Write-Host 'PASS reinstall preserved the profile'
Set-Content (Join-Path $path 'unrelated.txt') 'unrelated file'
$un = Start-Process -FilePath $uninstall -ArgumentList '/S' -Wait -PassThru
if ($un.ExitCode -ne 0) { throw "Uninstall failed ($($un.ExitCode))" }
foreach ($file in $exe, $uninstall, $menuLink, $key, $client, $progid) {
    if (Test-Path $file) { throw "Not removed: $file" }
}
if ((Get-FileHash $newState).Hash -ne $before -or (Get-FileHash $state).Hash -ne $legacyHash -or !(Test-Path (Join-Path $path 'unrelated.txt'))) {
    throw 'Unexpected deletion during uninstall'
}
if ((Get-ItemProperty $registration).Lume) { throw 'Stale browser registration' }
Write-Host 'PASS uninstall removed the app, preserving profile and unrelated files'
