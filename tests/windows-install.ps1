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
    if ((Get-ItemProperty $key).DisplayVersion -ne '1.3.0') { throw 'Incorrect installed version' }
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
    $browser = Start-Process $exe -PassThru
    for ($i=0; $i -lt 35; $i++) {
        Start-Sleep -Seconds 1
        $browser.Refresh()
        if ($browser.HasExited) { throw "Lume exited with code $($browser.ExitCode)" }
        if ($browser.MainWindowTitle -like 'Lume Windows OK*') { break }
    }
    Write-Host "Window title $($browser.MainWindowTitle)"
    if ($browser.MainWindowTitle -notlike 'Lume Windows OK*') { throw 'No page title from the installed browser' }
    Write-Host 'PASS native Windows launch, session restore, navigation and JavaScript'
    Start-Sleep -Seconds 1
    Start-Process $exe -ArgumentList '--open-url','--','http://127.0.0.1:4141/external.html'
    for ($i=0; $i -lt 15; $i++) {
        Start-Sleep -Seconds 1
        $browser.Refresh()
        if ($browser.MainWindowTitle -like 'External Lume OK*') { break }
    }
    if ($browser.MainWindowTitle -notlike 'External Lume OK*') { throw 'No external navigation in original window' }
    Write-Host 'PASS HTTP activation in the existing window'
    if (!$browser.CloseMainWindow() -or !$browser.WaitForExit(15000)) { throw 'Could not close Lume' }
    $images = @(Get-ChildItem -File -Recurse (Join-Path $profileDir 'Previews'))
    if ($images.Count -lt 1) { throw 'Missing tab preview after closing' }
    foreach ($entry in $images) {
        $bytes = [IO.File]::ReadAllBytes($entry.FullName)
        if ($bytes.Length -lt 50 -or [Text.Encoding]::ASCII.GetString($bytes).Contains("data:image/jpeg")) { throw 'Invalid preview cache file' }
    }
    Write-Host "PASS $($images.Count) protected tab previews in profile"
    if ((Get-Content $state -Raw | ConvertFrom-Json).home.history.title -notcontains 'Lume Windows OK') { throw 'Visit not saved' }
} finally {
    Stop-Process -Id $server.Id -ErrorAction SilentlyContinue
}
$before = (Get-FileHash $state).Hash
Install-LumeTestBuild
if ((Get-FileHash $state).Hash -ne $before) { throw 'Reinstall changed profile' }
Write-Host 'PASS reinstall preserved the profile'
Set-Content (Join-Path $path 'unrelated.txt') 'unrelated file'
$un = Start-Process -FilePath $uninstall -ArgumentList '/S' -Wait -PassThru
if ($un.ExitCode -ne 0) { throw "Uninstall failed ($($un.ExitCode))" }
foreach ($file in $exe, $uninstall, $menuLink, $key, $client, $progid) {
    if (Test-Path $file) { throw "Not removed: $file" }
}
if ((Get-FileHash $state).Hash -ne $before -or !(Test-Path (Join-Path $path 'unrelated.txt'))) {
    throw 'Unexpected deletion during uninstall'
}
if ((Get-ItemProperty $registration).Lume) { throw 'Stale browser registration' }
Write-Host 'PASS uninstall removed the app, preserving profile and unrelated files'
