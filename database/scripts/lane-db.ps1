<#
.SYNOPSIS
    Create a disposable, fully migrated lane database on the local SQL Server, or drop it again.
.DESCRIPTION
    Create: CREATE DATABASE when missing, then database/scripts/run-migrations.ps1 with integrated
    security, then prints the SHD_TEST_DB_CONNECTION_STRING line to set. Safe to run again: the
    runner only applies what is missing.
    Drop: closes open connections and drops the database.
    Only names of the form ShdOneErp_Lane_<ticket> are accepted. ShdOneErpDb (the owner's dev
    database) and every other name are refused before any connection is opened.
    Exit codes: 0 done, 1 failed, 2 refused.
    Windows PowerShell 5.1. Integrated security only: no password anywhere.
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\lane-db.ps1 -Name ShdOneErp_Lane_E01
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\lane-db.ps1 -Name ShdOneErp_Lane_E01 -Drop
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Name,
    [switch]$Drop,
    [string]$Server = 'localhost'
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

# The guard comes first: nothing below may run for a name that is not a lane database.
if ($Name -ieq 'ShdOneErpDb') {
    Write-Host "lane-db: refusing to touch '$Name' - it is the owner's dev database." -ForegroundColor Red
    exit 2
}
if ($Name -notmatch '^ShdOneErp_Lane_[A-Za-z0-9_]+$') {
    Write-Host "lane-db: refusing '$Name' - a lane database is named ShdOneErp_Lane_<ticket> (letters, digits, underscore)." -ForegroundColor Red
    exit 2
}

function Invoke-MasterScalar([string]$Sql) {
    $connection = New-Object System.Data.SqlClient.SqlConnection("Server=$Server;Database=master;Integrated Security=True;TrustServerCertificate=True;")
    $connection.Open()
    try {
        $command = $connection.CreateCommand()
        $command.CommandText = $Sql
        $command.CommandTimeout = 120
        return $command.ExecuteScalar()
    } finally {
        $connection.Dispose()
    }
}

try {
    # $Name is safe to inline: the pattern above allows only letters, digits and underscore.
    $exists = (Invoke-MasterScalar "SELECT CASE WHEN DB_ID(N'$Name') IS NULL THEN 0 ELSE 1 END") -eq 1

    if ($Drop) {
        if (-not $exists) {
            Write-Host "lane-db: $Name does not exist on $Server - nothing to drop."
            exit 0
        }
        Invoke-MasterScalar "ALTER DATABASE [$Name] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$Name];" | Out-Null
        Write-Host "lane-db: dropped $Name on $Server." -ForegroundColor Green
        exit 0
    }

    if ($exists) {
        Write-Host "lane-db: $Name already exists on $Server - applying missing migrations only."
    } else {
        Invoke-MasterScalar "CREATE DATABASE [$Name];" | Out-Null
        Write-Host "lane-db: created $Name on $Server."
    }
} catch {
    Write-Host "lane-db: FAILED - $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}

# The runner is a Windows PowerShell 5.1 script that ends with 'exit': run it in its own process.
$runner = Join-Path $PSScriptRoot 'run-migrations.ps1'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $runner -Server $Server -Database $Name -IntegratedSecurity | Out-Host
if ($LASTEXITCODE -ne 0) {
    Write-Host "lane-db: FAILED - the migration runner exited with code $LASTEXITCODE. $Name is left in place for inspection; remove it with -Drop." -ForegroundColor Red
    exit 1
}

Write-Host ''
Write-Host "lane-db: $Name on $Server is migrated and ready. Point the tests at it with:" -ForegroundColor Green
Write-Host ('$env:SHD_TEST_DB_CONNECTION_STRING = ''Server={0};Database={1};Integrated Security=True;TrustServerCertificate=True;''' -f $Server, $Name)
Write-Host "or for one run:  powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Database $Name"
exit 0
