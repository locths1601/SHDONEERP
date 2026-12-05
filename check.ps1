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
.PARAMETER TempArtifacts
    Build into a temp artifacts path instead of the repo's bin/obj folders. Use it in a checkout
    whose build output is locked by a running API.
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Backend -Database ShdOneErp_Lane_E01 -TempArtifacts
#>
[CmdletBinding()]
param(
    [switch]$Backend,
    [switch]$Frontend,
    [string]$Database,
    [switch]$TempArtifacts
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

    if (-not $buildOk) {
        Add-Result 'backend tests' $false 0 'not run: the build failed'
    } else {
        Write-StepHeader "backend tests - database: $(Get-DatabaseLabel)"
        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        $global:LASTEXITCODE = 0
        & dotnet test $sln --no-build --nologo --logger 'trx;LogFileName=backend.trx' --results-directory $resultsDir @artifactArgs | Out-Host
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
        } else {
            $testOk = $false
        }
        Add-Result 'backend tests' $testOk $sw.Elapsed.TotalSeconds $detail
    }
}

if ($runFrontend) {
    $frontendDir = Join-Path $repoRoot 'frontend'
    $tsc = Join-Path $frontendDir 'node_modules\typescript\bin\tsc'
    $vitest = Join-Path $frontendDir 'node_modules\vitest\vitest.mjs'
    if (-not ((Test-Path -LiteralPath $tsc) -and (Test-Path -LiteralPath $vitest))) {
        $missing = 'not run: frontend/node_modules is missing - run scripts\bootstrap-worktree.ps1'
        Add-Result 'frontend typecheck' $false 0 $missing
        Add-Result 'frontend unit tests' $false 0 $missing
    } else {
        Push-Location $frontendDir
        try {
            Write-StepHeader 'frontend typecheck'
            $sw = [System.Diagnostics.Stopwatch]::StartNew()
            $global:LASTEXITCODE = 0
            & node $tsc --noEmit -p . | Out-Host
            Add-Result 'frontend typecheck' ($LASTEXITCODE -eq 0) $sw.Elapsed.TotalSeconds ''

            Write-StepHeader 'frontend unit tests'
            $sw = [System.Diagnostics.Stopwatch]::StartNew()
            $jsonPath = Join-Path $resultsDir 'frontend.json'
            $global:LASTEXITCODE = 0
            & node $vitest run --reporter=default --reporter=json "--outputFile.json=$jsonPath" | Out-Host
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
            Add-Result 'frontend unit tests' $unitOk $sw.Elapsed.TotalSeconds $detail
        } finally {
            Pop-Location
        }
    }
}

$failed = @($results | Where-Object { $_.Status -eq 'FAIL' })

Write-Host ''
Write-Host '================ CHECK SUMMARY ================'
if ($runBackend) { Write-Host "test database: $(Get-DatabaseLabel)" }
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
