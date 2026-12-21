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
$taskbarKey = 'HKCU:\Software\Mozilla\Lume\TaskBarIDs'
$appId = 'Lume.Browser.Desktop'
if ((Test-Path $path) -or (Test-Path $profileDir) -or (Test-Path $menuLink) -or (Test-Path $key)) {
    throw 'Expected a clean user account'
}
function Install-LumeTestBuild {
    $process = Start-Process -FilePath $installer -ArgumentList '/S' -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Installation failed ($($process.ExitCode))" }
    foreach ($file in $exe, $uninstall, $menuLink, $key, $client, $progid) {
        if (!(Test-Path $file)) { throw "Missing $file" }
    }
    if ((Get-ItemProperty $key).DisplayVersion -ne '2.5.0') { throw 'Incorrect installed version' }
    $urls = Get-ItemProperty "$client\Capabilities\URLAssociations"
    if ($urls.http -ne 'LumeURL' -or $urls.https -ne 'LumeURL' -or
        (Get-ItemProperty $registration).Lume -ne 'Software\Clients\StartMenuInternet\Lume\Capabilities' -or
        (Get-Item "$progid\shell\open\command").GetValue('') -ne ('"' + $exe + '" --open-url -- "%1"')) { throw 'Incorrect browser registration' }
    if ((Get-Item $taskbarKey).GetValue((Join-Path $path 'engine')) -ne $appId) { throw 'Missing Gecko taskbar registration' }
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($menuLink)
    if ($link.TargetPath -ne $exe -or $link.Arguments) { throw 'Shortcut does not relaunch the profile-aware launcher' }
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
Set-Content -Path '.\fixture\external.html' -Value '<!doctype html><title>Layout check</title><body style="height:300vh">Second page<script>function check(){document.title=innerWidth===document.documentElement.clientWidth?"External Lume OK":"Scrollbar takes page width"} addEventListener("resize",check); check()</script></body>'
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
    Start-Process $menuLink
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
    if ($stamp -notlike '2.5.0 *' -or ((Test-Path $stale) -and (Get-FileHash $stale).Hash -eq $oldScript)) {
        throw 'Stale browser code after upgrade'
    }
    Write-Host 'PASS Windows Gecko launch, script cache refresh, migration, navigation and JavaScript'
    # Ask the actual installed Gecko window which parts belong to the OS title bar.
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class LumeCaption {
    [StructLayout(LayoutKind.Sequential)]
    struct PropertyKey { public Guid format; public uint id; }
    [StructLayout(LayoutKind.Explicit, Size=24)]
    struct Variant {
        [FieldOffset(0)] public ushort vt;
        [FieldOffset(8)] public IntPtr pointer;
        [FieldOffset(8)] public short flag;
    }
    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore {
        void GetCount(out uint count);
        void GetAt(uint i, out PropertyKey key);
        void GetValue(ref PropertyKey key, out Variant value);
    }
    [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr hwnd, ref Guid iid, out IPropertyStore store);
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref Variant value);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern IntPtr LoadLibraryEx(string path, IntPtr file, uint flags);
    [DllImport("kernel32.dll")] static extern bool FreeLibrary(IntPtr module);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int LoadString(IntPtr module, uint id, StringBuilder text, int size);
    static string Property(IPropertyStore store, uint id) {
        var key = new PropertyKey { format = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), id = id };
        store.GetValue(ref key, out var v);
        try {
            if (v.vt == 31) return Marshal.PtrToStringUni(v.pointer);
            if (v.vt == 11 && v.flag != 0) return "true";
            return "";
        } finally { PropVariantClear(ref v); }
    }
    public static void CheckTaskbar(IntPtr hwnd, string shortcut, string path, string expected) {
        var iid = typeof(IPropertyStore).GUID;
        Marshal.ThrowExceptionForHR(SHGetPropertyStoreForWindow(hwnd, ref iid, out var window));
        var link = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046")));
        ((System.Runtime.InteropServices.ComTypes.IPersistFile)link).Load(shortcut, 0);
        foreach (var store in new[] { window, (IPropertyStore)link }) {
            string id = Property(store, 5);
            Console.WriteLine("AppUserModelID: " + id + " display: " + Property(store, 4) + " relaunch: " + Property(store, 2));
            if (id != expected || Property(store, 9) == "true") throw new Exception("Wrong taskbar identity or pinning disabled");
        }
        var module = LoadLibraryEx(path, IntPtr.Zero, 2);
        try {
            var text = new StringBuilder(128);
            LoadString(module, 103, text, text.Capacity);
            if (text.ToString() != "Lume") throw new Exception("Wrong taskbar string: " + text);
        } finally { FreeLibrary(module); }
    }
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
    [LumeCaption]::CheckTaskbar($window, $menuLink, $engine, $appId)
    Write-Host 'PASS window and Start shortcut share AUMID, no pinning veto, taskbar string is Lume'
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
    # Make Gecko try both ordinary and one-shot automatic session restore.
    # The installed browser must still restore just the two Lume tabs, in order.
    foreach ($pref in @('user_pref("browser.startup.page", 3);', 'user_pref("browser.startup.page", 0); user_pref("browser.sessionstore.resume_session_once", true);')) {
        Set-Content -Encoding utf8NoBOM -Path (Join-Path $newDir 'user.js') -Value $pref
        Start-Process $menuLink
        for ($i=0; $i -lt 45; $i++) {
            Start-Sleep -Seconds 1
            $browser = Get-Process -Name 'Lume' -ErrorAction SilentlyContinue | Where-Object {
                $_.Path -eq $engine -and $_.MainWindowHandle -ne [IntPtr]::Zero -and $_.MainWindowTitle -like 'External Lume OK*'
            } | Select-Object -First 1
            if ($browser) { break }
        }
        if (!$browser) { throw 'Expected the previous foreground page with an overlay scrollbar' }
        Start-Sleep -Seconds 2
        $resumed = (Get-Content $newState -Raw | ConvertFrom-Json).session
        if ($resumed.active -ne $session.active -or ($resumed.items.id -join ',') -ne ($session.items.id -join ',') -or
            ($resumed.items.url -join ',') -ne ($session.items.url -join ',')) { throw 'Restart changed the list of tabs' }
        if (!$browser.CloseMainWindow() -or !$browser.WaitForExit(20000)) { throw 'Could not close resumed window' }
        Start-Sleep -Seconds 1
    }
    Write-Host 'PASS two restarts with competing restore settings, stable tabs and overlay scrollbar'
    # Build a disposable earlier launcher with only the HTTP transport replaced.
    # Feed the exact verified setup from this workflow into the real updater.
    $fixtureDir = New-Item -ItemType Directory -Path '.\update-fixture'
    Copy-Item -Path 'launcher\main.go','launcher\releases.go','launcher\update_windows.go','tests\update_fixture.go' -Destination $fixtureDir.FullName
    $oldLauncher = Join-Path $fixtureDir.FullName 'previous.exe'
    Push-Location $fixtureDir.FullName
    try {
        go build -tags lume_fixture -trimpath '-ldflags=-s -w -H=windowsgui -X main.version=2.4.1' -o $oldLauncher main.go releases.go update_windows.go update_fixture.go
        if ($LASTEXITCODE) { throw 'Failed to build disposable launcher' }
    } finally {
        Pop-Location
    }
    $env:LUME_TEST_SETUP = $installer
    $env:LUME_TEST_VERSION = (Get-ItemProperty $key).DisplayVersion
    $env:LUME_TEST_SHA = (Get-FileHash $installer).Hash
    $original = (Get-FileHash $exe).Hash
    Copy-Item -Force $oldLauncher $exe
    $preferences = Get-Content $newState -Raw | ConvertFrom-Json
    $preferences | Add-Member -Force -MemberType NoteProperty -Name prefs -Value @{autoUpdate=$true; checkUpdates=$true}
    $preferences | ConvertTo-Json -Depth 40 | Set-Content -Encoding utf8NoBOM $newState
    Start-Process -FilePath $exe
    for ($i=0; $i -lt 100; $i++) {
        Start-Sleep -Seconds 1
        $browser = Get-Process -Name 'Lume' -ErrorAction SilentlyContinue | Where-Object {
            $_.Path -eq $engine -and $_.MainWindowHandle -ne [IntPtr]::Zero -and $_.MainWindowTitle -like 'External Lume OK*'
        } | Select-Object -First 1
        if ($browser) { break }
    }
    if (!$browser -or (Get-FileHash $exe).Hash -ne $original) { throw 'Automatic update did not install and relaunch the expected binary' }
    Start-Sleep -Seconds 3
    $updated = (Get-Content $newState -Raw | ConvertFrom-Json)
    if (!$updated.prefs.autoUpdate -or $updated.session.active -ne $session.active -or ($updated.session.items.url -join ',') -ne ($session.items.url -join ',')) { throw 'Profile changed after auto-update' }
    if (!$browser.CloseMainWindow() -or !$browser.WaitForExit(20000)) { throw 'Could not close updated browser' }
    Start-Sleep -Seconds 2
    Write-Host 'PASS automatic update with verified installer, browser relaunch, preserved preferences and tabs'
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
if ((Test-Path $taskbarKey) -and (Get-Item $taskbarKey).GetValue((Join-Path $path 'engine'))) { throw 'Stale taskbar registration' }
Write-Host 'PASS uninstall removed the app, preserving profile and unrelated files'
