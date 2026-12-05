<#
.SYNOPSIS
    The one check command for SHD OneERP: backend build + tests, frontend typecheck + unit tests.
.DESCRIPTION
    Runs every step even when an earlier one fails, prints one summary, and exits non-zero when any
    step failed. Works under Windows PowerShell 5.1. Test results are written to a temp folder, never
    into the repo. See scripts/README.md.
.PARAMETER Backend
    Run only the backend side (build + tests). Without -Backend and -Frontend both sides run.
.PARAMETER Frontend
    Run only the frontend side (typecheck + unit tests).
.PARAMETER Database
    Name of the database on localhost the SQL integration tests must use (integrated security).
    Sets SHD_TEST_DB_CONNECTION_STRING for this run only. Without it the variable already set in
    the environment is used, else the default in backend/ShdOneErp.Tests/TestSupport/TestDatabase.cs.
    With -Database or the variable set, a backend run first compares database/migrations with that
    database (database/scripts/migration-status.ps1) and stops before building when a file is not
    applied, naming the files and the lane-db.ps1 command that applies them. -Frontend and -Fast
    skip the comparison.
.PARAMETER TempArtifacts
    Build into a temp artifacts path instead of the repo's bin/obj folders. Use it in a checkout
    whose build output is locked by a running API.
.PARAMETER Fast
    The fast part only, as the pre-commit hook runs it (scripts/hooks/pre-commit): backend build +
    rule guard tests (xunit trait Category=Guard), frontend typecheck + rule guard tests
    (frontend/src/test/guards). No SQL, no full test suites. A full run includes the guards anyway.
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Backend -Database ShdOneErp_Lane_E01 -TempArtifacts
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Fast -TempArtifacts
#>
[CmdletBinding()]
param(
    [switch]$Backend,
    [switch]$Frontend,
    [string]$Database,
    [switch]$TempArtifacts,
    [switch]$Fast
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$repoRoot = $PSScriptRoot
$runBackend = $Backend -or -not $Frontend
$runFrontend = $Frontend -or -not $Backend
$envName = 'SHD_TEST_DB_CONNECTION_STRING'

if ($Database) {
    if ($Database -notmatch '^[A-Za-z0-9_]+$') {
        Write-Host "check: -Database '$Database' is not a plain database name." -ForegroundColor Red
        exit 2
    }
    Set-Item -Path "Env:$envName" -Value "Server=localhost;Database=$Database;Integrated Security=True;TrustServerCertificate=True;"
}

# One temp folder per checkout, so two worktrees never share build output or test results.
$sha = [System.Security.Cryptography.SHA256]::Create()
$hashBytes = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($repoRoot.ToLowerInvariant()))
$sha.Dispose()
$checkoutId = ([System.BitConverter]::ToString($hashBytes, 0, 4)).Replace('-', '').ToLowerInvariant()
$tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) "shd-oneerp-check-$checkoutId"
$resultsDir = Join-Path $tempRoot 'results'
if (Test-Path -LiteralPath $resultsDir) { Remove-Item -LiteralPath $resultsDir -Recurse -Force }
New-Item -ItemType Directory -Path $resultsDir -Force | Out-Null

$results = New-Object System.Collections.ArrayList

function Add-Result([string]$Name, [bool]$Ok, [double]$Seconds, [string]$Detail) {
    $status = 'FAIL'
    if ($Ok) { $status = 'PASS' }
    [void]$results.Add((New-Object PSObject -Property @{ Name = $Name; Status = $status; Seconds = [int][Math]::Round($Seconds); Detail = $Detail }))
}

function Write-StepHeader([string]$Name) {
    Write-Host ''
    Write-Host "=== $Name ===" -ForegroundColor Cyan
}

function Get-DatabaseLabel {
    $value = [Environment]::GetEnvironmentVariable($envName)
    if ([string]::IsNullOrWhiteSpace($value)) { return 'default (backend/ShdOneErp.Tests/TestSupport/TestDatabase.cs)' }
    # Name the server and database only: the value may carry a secret.
    $server = '?'
    $db = '?'
    if ($value -match '(?i)(?:Server|Data Source)\s*=\s*([^;]+)') { $server = $Matches[1].Trim() }
    if ($value -match '(?i)(?:Database|Initial Catalog)\s*=\s*([^;]+)') { $db = $Matches[1].Trim() }
    return "$db on $server ($envName)"
}

# A test database behind the migration files fails dozens of unrelated SQL tests after ~8 minutes:
# stop before building instead. Only the database named by -Database or the variable is compared;
# the default (the owner's dev database) is left alone, as before. Exit codes: see the script.
$migrationStatus = $null
if ($runBackend -and -not $Fast) {
    if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($envName))) {
        $migrationStatus = 'not compared (default database; pass -Database)'
    } else {
        Write-StepHeader 'migrations applied'
        $global:LASTEXITCODE = 0
        $statusLines = @(& powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File (Join-Path $repoRoot 'database\scripts\migration-status.ps1') | ForEach-Object { "$_" })
        $statusExit = $LASTEXITCODE
        $statusText = ($statusLines -join ' ').Trim()
        if ($statusExit -eq 1 -and $statusText -match 'is missing') {
            Write-Host $statusText -ForegroundColor Red
            Write-Host 'RESULT: FAIL (the test database is behind the migration files; nothing was built or tested)' -ForegroundColor Red
            exit 1
        }
        foreach ($line in $statusLines) { Write-Host $line }
        if ($statusExit -eq 0) {
            $migrationStatus = 'up to date'
            $warning = @($statusLines | Where-Object { $_ -match 'warning - ' })
            if ($warning.Count -gt 0) { $migrationStatus += '; ' + ($warning[0] -replace '^.*warning - ', 'warning: ') }
        } else {
            $reason = 'migration-status.ps1 exited with code ' + $statusExit
            if ($statusText -match 'not compared - (.+)$') { $reason = $Matches[1] }
            $migrationStatus = "not compared ($reason)"
        }
    }
}

if ($runBackend) {
    $sln = Join-Path $repoRoot 'backend\ShdOneErp.sln'
    $artifactArgs = @()
    if ($TempArtifacts) { $artifactArgs = @('--artifacts-path', (Join-Path $tempRoot 'artifacts')) }

    Write-StepHeader 'backend build'
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $global:LASTEXITCODE = 0
    & dotnet build $sln --nologo -v quiet @artifactArgs | Out-Host
    $buildOk = ($LASTEXITCODE -eq 0)
    Add-Result 'backend build' $buildOk $sw.Elapsed.TotalSeconds ''

    $backendTests = 'backend tests'
    $filterArgs = @()
    if ($Fast) {
        $backendTests = 'backend guards'
        $filterArgs = @('--filter', 'Category=Guard')
    }

    if (-not $buildOk) {
        Add-Result $backendTests $false 0 'not run: the build failed'
    } else {
        if ($Fast) { Write-StepHeader 'backend guards' } else { Write-StepHeader "backend tests - database: $(Get-DatabaseLabel)" }
        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        $global:LASTEXITCODE = 0
        & dotnet test $sln --no-build --nologo --logger 'trx;LogFileName=backend.trx' --results-directory $resultsDir @filterArgs @artifactArgs | Out-Host
        $testOk = ($LASTEXITCODE -eq 0)
        $detail = 'no result file was written'
        $trxPath = Join-Path $resultsDir 'backend.trx'
        if (Test-Path -LiteralPath $trxPath) {
            $trx = New-Object System.Xml.XmlDocument
            $trx.Load($trxPath)
            $counters = $trx.DocumentElement.ResultSummary.Counters
            $total = [int]$counters.total
            $skipped = $total - [int]$counters.executed
            $detail = "passed $($counters.passed), failed $($counters.failed), skipped $skipped, total $total"
            # A filter that matches nothing must not pass as "0 failed".
            if ($total -eq 0) { $testOk = $false; $detail = 'no test ran' }
        } else {
            $testOk = $false
        }
        Add-Result $backendTests $testOk $sw.Elapsed.TotalSeconds $detail
    }
}

if ($runFrontend) {
    $frontendDir = Join-Path $repoRoot 'frontend'
    $tsc = Join-Path $frontendDir 'node_modules\typescript\bin\tsc'
    $vitest = Join-Path $frontendDir 'node_modules\vitest\vitest.mjs'
    $frontendTests = 'frontend unit tests'
    $vitestPaths = @()
    if ($Fast) {
        $frontendTests = 'frontend guards'
        $vitestPaths = @('src/test/guards')
    }
    if (-not ((Test-Path -LiteralPath $tsc) -and (Test-Path -LiteralPath $vitest))) {
        $missing = 'not run: frontend/node_modules is missing - run scripts\bootstrap-worktree.ps1'
        Add-Result 'frontend typecheck' $false 0 $missing
        Add-Result $frontendTests $false 0 $missing
    } else {
        Push-Location $frontendDir
        try {
            Write-StepHeader 'frontend typecheck'
            $sw = [System.Diagnostics.Stopwatch]::StartNew()
            $global:LASTEXITCODE = 0
            & node $tsc --noEmit -p . | Out-Host
            Add-Result 'frontend typecheck' ($LASTEXITCODE -eq 0) $sw.Elapsed.TotalSeconds ''

            Write-StepHeader $frontendTests
            $sw = [System.Diagnostics.Stopwatch]::StartNew()
            $jsonPath = Join-Path $resultsDir 'frontend.json'
            $global:LASTEXITCODE = 0
            & node $vitest run @vitestPaths --reporter=default --reporter=json "--outputFile.json=$jsonPath" | Out-Host
            $unitOk = ($LASTEXITCODE -eq 0)
            $detail = 'no result file was written'
            if (Test-Path -LiteralPath $jsonPath) {
                # Read the counters with a regex: the file can exceed ConvertFrom-Json's 2 MB limit.
                $json = [System.IO.File]::ReadAllText($jsonPath)
                $count = @{}
                foreach ($key in 'numTotalTests', 'numPassedTests', 'numFailedTests', 'numPendingTests', 'numTodoTests') {
                    $count[$key] = 0
                    if ($json -match ('"' + $key + '"\s*:\s*(\d+)')) { $count[$key] = [int]$Matches[1] }
                }
                $skipped = $count['numPendingTests'] + $count['numTodoTests']
                $detail = "passed $($count['numPassedTests']), failed $($count['numFailedTests']), skipped $skipped, total $($count['numTotalTests'])"
            } else {
                $unitOk = $false
            }
            Add-Result $frontendTests $unitOk $sw.Elapsed.TotalSeconds $detail
        } finally {
            Pop-Location
        }
    }
}

$failed = @($results | Where-Object { $_.Status -eq 'FAIL' })

# Open violations the guards already know: one "key | note" line each in a baseline file. A guard
# fails on a violation that is not listed and on a listed line that no longer matches, so while the
# guards pass these numbers are the real counts.
function Get-BaselineCounts {
    $dirs = @(
        (Join-Path $repoRoot 'backend\ShdOneErp.Tests\Architecture\Baselines'),
        (Join-Path $repoRoot 'frontend\src\test\guards\baselines')
    )
    $counts = @()
    foreach ($dir in $dirs) {
        if (-not (Test-Path -LiteralPath $dir)) { continue }
        foreach ($file in (Get-ChildItem -LiteralPath $dir -Filter '*.txt' | Sort-Object Name)) {
            $entries = @([System.IO.File]::ReadAllLines($file.FullName) | Where-Object { $_.Trim().Length -gt 0 -and -not $_.Trim().StartsWith('#') })
            $counts += "$($file.BaseName) $($entries.Count)"
        }
    }
    return $counts
}

function Get-MigrationLockLabel {
    $lockPath = Join-Path $repoRoot 'database\migrations.lock'
    if (-not (Test-Path -LiteralPath $lockPath)) { return 'database/migrations.lock is missing' }
    $locked = @([System.IO.File]::ReadAllLines($lockPath) | Where-Object { $_.Trim().Length -gt 0 -and -not $_.Trim().StartsWith('#') }).Count
    $files = @(Get-ChildItem -LiteralPath (Join-Path $repoRoot 'database\migrations') -Filter '*.sql').Count
    return "$locked locked, $($files - $locked) not locked yet (database\scripts\lock-migrations.ps1)"
}

Write-Host ''
Write-Host '================ CHECK SUMMARY ================'
if ($runBackend -and -not $Fast) { Write-Host "test database: $(Get-DatabaseLabel)" }
if ($null -ne $migrationStatus) { Write-Host "migrations applied: $migrationStatus" }
Write-Host "known violations (guard baselines): $((Get-BaselineCounts) -join ', ')"
Write-Host "migrations: $(Get-MigrationLockLabel)"
foreach ($r in $results) {
    $color = 'Green'
    if ($r.Status -eq 'FAIL') { $color = 'Red' }
    Write-Host ('{0}  {1,-20} {2,5}s  {3}' -f $r.Status, $r.Name, $r.Seconds, $r.Detail) -ForegroundColor $color
}
if ($failed.Count -gt 0) {
    Write-Host "RESULT: FAIL ($($failed.Count) of $($results.Count) steps failed)" -ForegroundColor Red
    exit 1
}
Write-Host "RESULT: PASS ($($results.Count) steps)" -ForegroundColor Green
exit 0
