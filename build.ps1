# Builds Lyre and puts the app and installers in .\release (so this folder's copy is always the newest).
$ErrorActionPreference = 'Stop'
# updater artifacts must be signed; the key lives outside the repo (also stored as a GitHub secret)
if (-not $env:TAURI_SIGNING_PRIVATE_KEY) { $env:TAURI_SIGNING_PRIVATE_KEY = "$HOME\.tauri\lyre.key"; $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = '' }
Push-Location "$PSScriptRoot\src-tauri"
try { npx --yes '@tauri-apps/cli@^2' build; if ($LASTEXITCODE) { exit $LASTEXITCODE } } finally { Pop-Location }
$t = "$PSScriptRoot\src-tauri\target\release"
$out = New-Item -ItemType Directory -Force "$PSScriptRoot\release"
Copy-Item "$t\bundle\nsis\Lyre_*-setup.exe", "$t\bundle\msi\Lyre_*.msi" $out -Force
# update the copy installed on this PC first (silent): the installer closes any running Lyre, which frees release\Lyre.exe
$setup = Get-ChildItem "$out\Lyre_*-setup.exe" | Sort-Object LastWriteTime | Select-Object -Last 1
Start-Process $setup.FullName -ArgumentList '/S' -Wait
Write-Host "Installed $($setup.Name)"
# a running Lyre.exe can't be overwritten but can be renamed: it keeps running, the next start gets the new one
Remove-Item "$out\Lyre.old.exe" -Force -ErrorAction SilentlyContinue
if (Test-Path "$out\Lyre.exe") { try { Rename-Item "$out\Lyre.exe" 'Lyre.old.exe' -Force } catch {} }
Copy-Item "$t\lyre.exe" "$out\Lyre.exe" -Force
Write-Host "Updated $out"
