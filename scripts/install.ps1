<#
  Installs Tally for the current Windows user.

    powershell -ExecutionPolicy Bypass -File scripts\install.ps1

  - Copies the packaged app to %LOCALAPPDATA%\Programs\Tally
  - Adds a Desktop shortcut
  - Adds a Startup shortcut (Tally.exe --autostart) so the widget is there after every restart
  - Registers Tally in "Installed apps" (Add/Remove Programs)
  - Launches Tally unless -NoLaunch is passed
#>
[CmdletBinding()]
param(
  [string]$Source = '',
  [switch]$NoLaunch,
  [switch]$NoStartup,
  [switch]$NoDesktopShortcut
)

$ErrorActionPreference = 'Stop'
$version = '1.0.0'
$projectRoot = Split-Path -Parent $PSScriptRoot
if (-not $Source) { $Source = Join-Path $projectRoot 'dist\Tally-win32-x64' }
$Source = (Resolve-Path -LiteralPath $Source).Path
$sourceExe = Join-Path $Source 'Tally.exe'
if (-not (Test-Path -LiteralPath $sourceExe)) {
  throw "Could not find a packaged build at '$Source'. Run 'npm run package' first."
}

$installDir = Join-Path $env:LOCALAPPDATA 'Programs\Tally'
$exe = Join-Path $installDir 'Tally.exe'

Write-Host 'Installing Tally...' -ForegroundColor Cyan

# Stop a copy that is running from the install folder so its files can be replaced.
$running = Get-Process -Name 'Tally' -ErrorAction SilentlyContinue | Where-Object {
  try { $_.Path -and ($_.Path.StartsWith($installDir, [System.StringComparison]::OrdinalIgnoreCase)) } catch { $false }
}
if ($running) {
  $running | ForEach-Object { try { $_.CloseMainWindow() | Out-Null } catch {} }
  Start-Sleep -Milliseconds 700
  $running | Where-Object { -not $_.HasExited } | ForEach-Object { try { $_.Kill() } catch {} }
  Start-Sleep -Milliseconds 500
}

New-Item -ItemType Directory -Force -Path $installDir | Out-Null
Copy-Item -Path (Join-Path $Source '*') -Destination $installDir -Recurse -Force
if (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'uninstall.ps1')) {
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'uninstall.ps1') -Destination (Join-Path $installDir 'uninstall.ps1') -Force
}
Write-Host "  App files  -> $installDir"

function New-TallyShortcut {
  param([string]$LinkPath, [string]$Arguments, [string]$Description)
  $shell = New-Object -ComObject WScript.Shell
  try {
    $shortcut = $shell.CreateShortcut($LinkPath)
    $shortcut.TargetPath = $exe
    $shortcut.Arguments = $Arguments
    $shortcut.WorkingDirectory = $installDir
    $shortcut.IconLocation = "$exe,0"
    $shortcut.Description = $Description
    $shortcut.Save()
  } finally {
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($shell)
  }
}

$desktop = [Environment]::GetFolderPath('Desktop')
if (-not $NoDesktopShortcut -and $desktop) {
  $desktopLink = Join-Path $desktop 'Tally.lnk'
  New-TallyShortcut -LinkPath $desktopLink -Arguments '' -Description 'Tally - daily tasks widget'
  Write-Host "  Desktop    -> $desktopLink"
}

$startup = [Environment]::GetFolderPath('Startup')
if (-not $NoStartup -and $startup) {
  $startupLink = Join-Path $startup 'Tally.lnk'
  New-TallyShortcut -LinkPath $startupLink -Arguments '--autostart' -Description 'Tally - daily tasks widget (starts with Windows)'
  Write-Host "  Startup    -> $startupLink (launches with Windows)"
}

# Register in Settings > Apps (current user only, no admin rights needed).
$uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Tally'
$uninstallScript = Join-Path $installDir 'uninstall.ps1'
if (-not (Test-Path -LiteralPath $uninstallScript)) {
  $fallback = Join-Path $PSScriptRoot 'uninstall.ps1'
  if (Test-Path -LiteralPath $fallback) { Copy-Item -LiteralPath $fallback -Destination $uninstallScript -Force }
}
New-Item -Path $uninstallKey -Force | Out-Null
$estimatedKb = [int]((Get-ChildItem -LiteralPath $installDir -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum / 1KB)
$entries = @{
  DisplayName     = 'Tally'
  DisplayVersion  = $version
  Publisher       = 'QuorLum'
  InstallLocation = $installDir
  DisplayIcon     = "$exe,0"
  UninstallString = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$uninstallScript`""
  NoModify        = 1
  NoRepair        = 1
  EstimatedSize   = $estimatedKb
}
foreach ($name in $entries.Keys) {
  New-ItemProperty -Path $uninstallKey -Name $name -Value $entries[$name] -PropertyType ($(if ($entries[$name] -is [int]) { 'DWord' } else { 'String' })) -Force | Out-Null
}
Write-Host '  Registered in Installed apps'

if (-not $NoLaunch) {
  Start-Process -FilePath $exe -WorkingDirectory $installDir
  Write-Host '  Launched Tally'
}
Write-Host ''
Write-Host 'Tally is installed.' -ForegroundColor Green
Write-Host "  Quick add from anywhere: Ctrl+Alt+T   |   Tray icon: show / hide / quit"
Write-Host "  Your tasks live in: $env:APPDATA\Tally"
