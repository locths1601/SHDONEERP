<#
.SYNOPSIS
    Make a fresh git worktree of SHD OneERP ready for check.ps1.
.DESCRIPTION
    1. frontend/node_modules: when missing, creates a directory junction to the main checkout's
       folder (never run npm install in a worktree).
    2. -Database <ShdOneErp_Lane_ticket>: creates and migrates that lane database through
       database/scripts/lane-db.ps1.
    3. Prints the SHD_TEST_DB_CONNECTION_STRING line for the lane.
    Safe to run again: every step does nothing when already done. Windows PowerShell 5.1.
    Before deleting a worktree folder by hand, unlink the junction first:
        cmd /c rmdir frontend\node_modules
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\bootstrap-worktree.ps1
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\bootstrap-worktree.ps1 -Database ShdOneErp_Lane_E01
#>
[CmdletBinding()]
param(
    [string]$Database
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd('\')

# The main checkout is the first entry git lists.
$global:LASTEXITCODE = 0
$worktrees = @(& git -C $repoRoot worktree list --porcelain)
if ($LASTEXITCODE -ne 0 -or $worktrees.Count -eq 0 -or $worktrees[0] -notmatch '^worktree (.+)$') {
    Write-Host 'bootstrap: FAILED - could not read "git worktree list".' -ForegroundColor Red
    exit 1
}
$mainRoot = [System.IO.Path]::GetFullPath($Matches[1]).TrimEnd('\')

$link = Join-Path $repoRoot 'frontend\node_modules'
$target = Join-Path $mainRoot 'frontend\node_modules'
if (Test-Path -LiteralPath $link) {
    Write-Host 'bootstrap: frontend/node_modules is already there.'
} elseif ($mainRoot -ieq $repoRoot) {
    Write-Host 'bootstrap: FAILED - this is the main checkout and frontend/node_modules is missing. Run "npm ci" in frontend/.' -ForegroundColor Red
    exit 1
} elseif (-not (Test-Path -LiteralPath $target)) {
    Write-Host "bootstrap: FAILED - the main checkout has no $target. Run ""npm ci"" in its frontend/ first." -ForegroundColor Red
    exit 1
} else {
    New-Item -ItemType Junction -Path $link -Target $target | Out-Null
    Write-Host "bootstrap: linked frontend/node_modules -> $target" -ForegroundColor Green
}

if ($Database) {
    $laneDb = Join-Path $repoRoot 'database\scripts\lane-db.ps1'
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $laneDb -Name $Database | Out-Host
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} else {
    Write-Host 'bootstrap: no -Database given - the SQL tests use the default database (backend/ShdOneErp.Tests/TestSupport/TestDatabase.cs).'
    Write-Host 'To use a lane database, create it with -Database ShdOneErp_Lane_<ticket> and set:'
    Write-Host '$env:SHD_TEST_DB_CONNECTION_STRING = ''Server=localhost;Database=ShdOneErp_Lane_<ticket>;Integrated Security=True;TrustServerCertificate=True;'''
}

Write-Host 'bootstrap: done. Run:  powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1'
exit 0
