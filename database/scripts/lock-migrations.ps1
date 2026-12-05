<#
.SYNOPSIS
    Record applied migrations in database/migrations.lock so a later edit of one of them fails the check.
.DESCRIPTION
    database/migrations.lock lists the migrations that were applied to a shared database: one line
    "<sha256>  <file name>" per file, the checksum being the canonical one of migration-checksum.ps1
    (UTF-8 without BOM, LF line endings). The guard test MigrationGuardTests fails when a listed file
    changes or disappears, and when a file that is not listed is numbered at or below the last listed one.

    Without a switch this script APPENDS every migration file that is not listed yet. It never rewrites
    a listed line, and it refuses to run while a listed file no longer matches its checksum.
    Run it right after new migrations were applied to the shared dev database (ShdOneErpDb), and
    commit the lock file. Windows PowerShell 5.1.
.PARAMETER Check
    Change nothing: print how many files are locked and how many are not, exit 1 when a locked file changed.
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\lock-migrations.ps1
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\lock-migrations.ps1 -Check
#>
[CmdletBinding()]
param(
    [switch]$Check
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'migration-checksum.ps1')

$databaseDir = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$migrationsDir = Join-Path $databaseDir 'migrations'
$lockPath = Join-Path $databaseDir 'migrations.lock'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$locked = @{}
if (Test-Path -LiteralPath $lockPath) {
    foreach ($raw in [System.IO.File]::ReadAllLines($lockPath)) {
        $line = $raw.Trim()
        if ($line.Length -eq 0 -or $line.StartsWith('#')) { continue }
        $parts = $line -split '\s+'
        if ($parts.Count -ne 2 -or $parts[0].Length -ne 64) {
            Write-Host "lock-migrations: unreadable line in migrations.lock: $line" -ForegroundColor Red
            exit 1
        }
        $locked[$parts[1]] = $parts[0]
    }
}

$files = @(Get-ChildItem -LiteralPath $migrationsDir -Filter '*.sql' | Sort-Object Name)
$changed = @()
$missing = @()
foreach ($name in $locked.Keys) {
    $path = Join-Path $migrationsDir $name
    if (-not (Test-Path -LiteralPath $path)) { $changed += "$name (the file is gone)"; continue }
    if ((Get-MigrationCanonicalChecksum -Path $path) -ne $locked[$name]) { $changed += "$name (the content changed)" }
}
foreach ($file in $files) {
    if (-not $locked.ContainsKey($file.Name)) { $missing += $file }
}

if ($changed.Count -gt 0) {
    Write-Host 'lock-migrations: FAILED - locked migrations are immutable (rule 10), but these changed:' -ForegroundColor Red
    foreach ($item in ($changed | Sort-Object)) { Write-Host "  $item" -ForegroundColor Red }
    Write-Host 'Restore them and write a new migration for the change.' -ForegroundColor Red
    exit 1
}

if ($Check) {
    Write-Host "lock-migrations: $($locked.Count) locked, $($missing.Count) not locked yet."
    foreach ($file in $missing) { Write-Host "  not locked: $($file.Name)" }
    exit 0
}

if ($missing.Count -eq 0) {
    Write-Host "lock-migrations: nothing to do - all $($locked.Count) migrations are locked."
    exit 0
}

$text = New-Object System.Text.StringBuilder
if (-not (Test-Path -LiteralPath $lockPath)) {
    [void]$text.Append("# Migrations applied to a shared database: immutable from here on (rule 10 section 3).`n")
    [void]$text.Append("# One line per file: <canonical sha256>  <file name>. Written by database/scripts/lock-migrations.ps1 - it only appends.`n")
    [void]$text.Append("# Checked by backend/ShdOneErp.Tests/Architecture/MigrationGuardTests.cs. Never edit or delete a line.`n")
}
foreach ($file in $missing) {
    [void]$text.Append("$(Get-MigrationCanonicalChecksum -Path $file.FullName)  $($file.Name)`n")
}
[System.IO.File]::AppendAllText($lockPath, $text.ToString(), $utf8NoBom)

Write-Host "lock-migrations: locked $($missing.Count) more migration(s); $($locked.Count + $missing.Count) in total. Commit database/migrations.lock." -ForegroundColor Green
exit 0
