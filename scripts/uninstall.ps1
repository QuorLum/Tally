<#
  Removes Tally from this PC. Your tasks stay in %APPDATA%\Tally unless you pass -RemoveData.
    powershell -ExecutionPolicy Bypass -File scripts\uninstall.ps1
#>
[CmdletBinding()]
param([switch]$RemoveData)

$ErrorActionPreference = 'SilentlyContinue'
$installDir = Join-Path $env:LOCALAPPDATA 'Programs\Tally'

# Stop Tally if it is running from the install folder.
Get-Process -Name 'Tally' | Where-Object {
  try { $_.Path -and ($_.Path.StartsWith($installDir, [System.StringComparison]::OrdinalIgnoreCase)) } catch { $false }
} | ForEach-Object {
  try { $_.CloseMainWindow() | Out-Null } catch {}
  Start-Sleep -Milliseconds 600
  try { if (-not $_.HasExited) { $_.Kill() } } catch {}
}
Start-Sleep -Milliseconds 400

$desktop = [Environment]::GetFolderPath('Desktop')
$startup = [Environment]::GetFolderPath('Startup')
if ($desktop) { Remove-Item -LiteralPath (Join-Path $desktop 'Tally.lnk') -Force }
if ($startup) { Remove-Item -LiteralPath (Join-Path $startup 'Tally.lnk') -Force }

Remove-Item -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Tally' -Recurse -Force

if ($RemoveData) {
  Remove-Item -LiteralPath (Join-Path $env:APPDATA 'Tally') -Recurse -Force
}

# Delete the install folder (move out of the way first so this script can delete itself cleanly).
$trash = Join-Path $env:TEMP ("tally-uninstall-" + [Guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $installDir) {
  Move-Item -LiteralPath $installDir -Destination $trash -Force
  Start-Sleep -Milliseconds 300
  Remove-Item -LiteralPath $trash -Recurse -Force
}

Write-Host 'Tally has been removed.' -ForegroundColor Green
if (-not $RemoveData) {
  Write-Host "Your tasks were kept in $env:APPDATA\Tally (run with -RemoveData to delete them)."
}
