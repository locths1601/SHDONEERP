<#
.SYNOPSIS
    Is a database up to date with the migration files of this checkout? Reads only; changes nothing.
.DESCRIPTION
    Compares the file names in database/migrations/*.sql (a file's MigrationId is its name without
    .sql, as in run-migrations.ps1) with dbo.__DbMigrationHistory of the database.
    check.ps1 calls it before building, so a lane database that is behind stops the check in seconds.

    Exit codes and the lines printed:
      0  up to date. Applied migrations that have no file here (another branch's) are listed as a
         warning; they do not fail.
      1  behind: one line naming the missing files and the command that applies them.
      3  not compared: no database named, the server cannot be reached, or the history cannot be read.
    Windows PowerShell 5.1. The connection string is never printed: it may carry a secret.
.PARAMETER Database
    Database on -Server, opened with integrated security. Without it the connection string in
    $env:SHD_TEST_DB_CONNECTION_STRING is used (check.ps1 -Database sets it).
.PARAMETER Server
    SQL Server for -Database. Default localhost.
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\migration-status.ps1 -Database ShdOneErp_Lane_E04
#>
[CmdletBinding()]
param(
    [string]$Database,
    [string]$Server = 'localhost'
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$envName = 'SHD_TEST_DB_CONNECTION_STRING'
$prefix = 'migration-status:'

function Stop-NotCompared([string]$Reason) {
    Write-Host "$prefix not compared - $Reason" -ForegroundColor Yellow
    exit 3
}

# Any other error is "not compared" too: exit code 1 must only ever mean "behind".
trap { Stop-NotCompared "unexpected error: $($_.Exception.Message)" }

if ($Database) {
    if ($Database -notmatch '^[A-Za-z0-9_]+$') { Stop-NotCompared "'$Database' is not a plain database name" }
    $connectionString = "Server=$Server;Database=$Database;Integrated Security=True;TrustServerCertificate=True;"
} else {
    $connectionString = [Environment]::GetEnvironmentVariable($envName)
    if ([string]::IsNullOrWhiteSpace($connectionString)) { Stop-NotCompared "no -Database and $envName is not set" }
}

try {
    $builder = New-Object System.Data.SqlClient.SqlConnectionStringBuilder($connectionString)
} catch {
    Stop-NotCompared "the connection string cannot be read by System.Data.SqlClient"
}
# PowerShell adapts the builder as a dictionary: use the keyword indexers, not the properties.
# Fail in seconds, not after the 15 s default, when the server is down.
if ([int]$builder['Connect Timeout'] -gt 5) { $builder['Connect Timeout'] = 5 }
$dbName = [string]$builder['Initial Catalog']
$serverName = [string]$builder['Data Source']
$label = "$dbName on $serverName"

$migrationDir = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\migrations'))
$files = @(Get-ChildItem -LiteralPath $migrationDir -Filter '*.sql' | Sort-Object Name | ForEach-Object { $_.Name })

$applied = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
$connection = New-Object System.Data.SqlClient.SqlConnection($builder.ConnectionString)
try {
    $connection.Open()
    $command = $connection.CreateCommand()
    $command.CommandTimeout = 30
    $command.CommandText = "IF OBJECT_ID(N'dbo.__DbMigrationHistory', N'U') IS NOT NULL SELECT MigrationId FROM dbo.__DbMigrationHistory;"
    $reader = $command.ExecuteReader()
    try {
        while ($reader.Read()) { [void]$applied.Add($reader.GetString(0)) }
    } finally {
        $reader.Dispose()
    }
} catch {
    Stop-NotCompared "cannot read the migration history of $label ($($_.Exception.Message))"
} finally {
    $connection.Dispose()
}

$fileIds = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
foreach ($file in $files) { [void]$fileIds.Add([System.IO.Path]::GetFileNameWithoutExtension($file)) }

$missing = @($files | Where-Object { -not $applied.Contains([System.IO.Path]::GetFileNameWithoutExtension($_)) })
$extra = @($applied | Where-Object { -not $fileIds.Contains($_) } | Sort-Object)

function Format-Names([string[]]$Names) {
    $shown = 5
    if ($Names.Count -le $shown) { return ($Names -join ', ') }
    return (($Names[0..($shown - 1)] -join ', ') + ", ... and $($Names.Count - $shown) more")
}

if ($extra.Count -gt 0) {
    Write-Host "$prefix warning - $($extra.Count) migration(s) applied in $label have no file here (another branch's): $(Format-Names $extra)" -ForegroundColor Yellow
}

if ($missing.Count -gt 0) {
    $fix = "powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\lane-db.ps1 -Name $dbName"
    if ($dbName -notmatch '^ShdOneErp_Lane_[A-Za-z0-9_]+$') {
        $fix = "powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\run-migrations.ps1 -Server $serverName -Database $dbName -IntegratedSecurity"
    }
    Write-Host "$prefix $label is missing $($missing.Count) of $($files.Count) migration(s): $(Format-Names $missing) - apply them with: $fix" -ForegroundColor Red
    exit 1
}

Write-Host "$prefix $label is up to date ($($files.Count) migration files applied)" -ForegroundColor Green
exit 0
