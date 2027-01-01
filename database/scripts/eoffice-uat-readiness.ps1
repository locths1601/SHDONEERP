<#
.SYNOPSIS
    Is a database (and optionally the API server) ready for the E-Office acceptance test? Reads only; changes nothing.
.DESCRIPTION
    Prints one line per check: OK, MISSING (blocks the acceptance scenarios) or WARN (look at it, does not block).
    Accounts are only counted, never named. The ADMINISTRATORS group is ignored when counting role holders:
    the acceptance scenarios must be run by people holding the real roles.

    The file converters and the upload folder are checked only when their paths are given, and on the machine
    this script runs on: run it on the API server.

    Exit codes: 0 nothing missing, 1 something missing, 3 not checked (server or schema cannot be read).
    Windows PowerShell 5.1.
.PARAMETER Database
    Database on -Server, opened with integrated security.
.PARAMETER Server
    SQL Server. Default localhost.
.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\eoffice-uat-readiness.ps1 -Database ShdOneErpDb
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Database,
    [string]$Server = 'localhost',
    [string]$LibreOfficePath,
    [string]$FfmpegPath,
    [string]$UploadTempPath
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

trap { Write-Host "eoffice-uat-readiness: not checked - $($_.Exception.Message)" -ForegroundColor Yellow; exit 3 }
if ($Database -notmatch '^[A-Za-z0-9_]+$') { throw "'$Database' is not a plain database name" }

$script:missing = 0
function Write-Check([string]$State, [string]$Text) {
    $color = 'Green'
    if ($State -eq 'MISSING') { $script:missing++; $color = 'Red' }
    if ($State -eq 'WARN') { $color = 'Yellow' }
    Write-Host ("{0,-8} {1}" -f $State, $Text) -ForegroundColor $color
}

$connection = New-Object System.Data.SqlClient.SqlConnection("Server=$Server;Database=$Database;Integrated Security=True;TrustServerCertificate=True;Connect Timeout=5;")
function Read-Rows([string]$Sql) {
    $command = $connection.CreateCommand()
    $command.CommandTimeout = 60
    $command.CommandText = $Sql
    $table = New-Object System.Data.DataTable
    $reader = $command.ExecuteReader()
    try { $table.Load($reader) } finally { $reader.Dispose() }
    return ,@($table.Rows)
}

try {
    $connection.Open()
    Write-Host "E-Office UAT readiness: $Database on $Server"

    # 1. Migrations
    $applied = @{}
    foreach ($row in (Read-Rows "SELECT [MigrationId] FROM [dbo].[__DbMigrationHistory] WHERE [MigrationId] LIKE N'%EOffice%';")) { $applied[[string]$row['MigrationId']] = $true }
    $dir = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\migrations'))
    $files = @(Get-ChildItem -LiteralPath $dir -Filter '*EOffice*.sql' | Sort-Object Name | ForEach-Object { $_.BaseName })
    $absent = @($files | Where-Object { -not $applied.ContainsKey($_) })
    if ($absent.Count -gt 0) {
        Write-Check 'MISSING' "migrations: $($absent.Count) of $($files.Count) E-Office migrations not applied, first $($absent[0])"
        Write-Host 'The other database checks need the full E-Office schema and were skipped.' -ForegroundColor Yellow
    } else {
        Write-Check 'OK' "migrations: all $($files.Count) E-Office migrations applied"

        # 2. Per legal entity: unit abbreviation, books, rooms, weekly-calendar members
        $entities = Read-Rows @"
SELECT le.[Code],
       (SELECT COUNT(*) FROM [dbo].[EOffice_LegalEntitySettings] s WHERE s.[LegalEntityId] = le.[Id] AND LTRIM(RTRIM(ISNULL(s.[UnitAbbreviation], N''))) <> N'') AS [Abbreviation],
       (SELECT COUNT(DISTINCT b.[Kind]) FROM [dbo].[EOffice_DocumentBooks] b WHERE b.[LegalEntityId] = le.[Id] AND b.[IsActive] = 1) AS [BookKinds],
       (SELECT COUNT(*) FROM [dbo].[EOffice_MeetingRooms] r WHERE r.[LegalEntityId] = le.[Id] AND r.[IsActive] = 1) AS [Rooms],
       (SELECT COUNT(*) FROM [dbo].[EOffice_CalendarWeeklyMembers] w WHERE w.[LegalEntityId] = le.[Id]) AS [WeeklyMembers]
FROM [dbo].[Org_LegalEntities] le
WHERE le.[IsDeleted] = 0 AND le.[Status] = N'Active'
ORDER BY le.[Code];
"@
        if ($entities.Count -eq 0) { Write-Check 'MISSING' 'legal entities: none active' }
        foreach ($e in $entities) {
            $code = $e['Code']
            if ($e['Abbreviation'] -gt 0) { Write-Check 'OK' "${code}: unit abbreviation set" } else { Write-Check 'MISSING' "${code}: no unit abbreviation, outgoing documents cannot be numbered" }
            if ($e['BookKinds'] -ge 3) { Write-Check 'OK' "${code}: incoming, outgoing and internal books active" } else { Write-Check 'MISSING' "${code}: only $($e['BookKinds']) of 3 document book kinds active" }
            if ($e['Rooms'] -gt 0) { Write-Check 'OK' "${code}: $($e['Rooms']) meeting room(s)" } else { Write-Check 'WARN' "${code}: no meeting room" }
            if ($e['WeeklyMembers'] -gt 0) { Write-Check 'OK' "${code}: $($e['WeeklyMembers']) weekly-calendar member(s)" } else { Write-Check 'WARN' "${code}: no weekly-calendar member" }
        }

        # 3. Role holders through groups scoped to a legal entity, one key permission per role
        $roles = Read-Rows @"
SELECT le.[Code], k.[RoleName], k.[PermissionCode],
       (SELECT COUNT(DISTINCT m.[UserId])
        FROM [dbo].[Identity_UserGroupMembers] m
        JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId] AND g.[IsActive] = 1 AND g.[Code] <> N'ADMINISTRATORS' AND g.[ScopeType] = N'LegalEntity'
        JOIN [dbo].[Identity_UserGroupPermissions] gp ON gp.[UserGroupId] = g.[Id]
        JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId] AND p.[Code] = k.[PermissionCode]
        JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[UserId] AND u.[IsActive] = 1
        WHERE m.[ScopeLegalEntityId] = le.[Id]) AS [Holders]
FROM [dbo].[Org_LegalEntities] le
CROSS JOIN (VALUES (1, N'staff', N'eoffice.newsfeed_post.view'),
                   (2, N'clerk', N'eoffice.incoming_doc.create'),
                   (3, N'leader', N'eoffice.outgoing_doc.approve'),
                   (4, N'administration', N'eoffice.stationery.manage'),
                   (5, N'internal communications', N'eoffice.newsfeed_post.approve')) k ([SortOrder], [RoleName], [PermissionCode])
WHERE le.[IsDeleted] = 0 AND le.[Status] = N'Active'
ORDER BY le.[Code], k.[SortOrder];
"@
        foreach ($r in $roles) {
            $state = 'OK'; if ($r['Holders'] -eq 0) { $state = 'MISSING' }
            Write-Check $state "$($r['Code']): $($r['Holders']) active account(s) as $($r['RoleName']) ($($r['PermissionCode']))"
        }

        # 4. A Global group opens the data of every legal entity
        $global = (Read-Rows @"
SELECT COUNT(DISTINCT g.[Id]) AS [N]
FROM [dbo].[Identity_UserGroups] g
JOIN [dbo].[Identity_UserGroupPermissions] gp ON gp.[UserGroupId] = g.[Id]
JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId] AND p.[Code] LIKE N'eoffice.%'
WHERE g.[IsActive] = 1 AND g.[ScopeType] = N'Global' AND g.[Code] <> N'ADMINISTRATORS';
"@)[0]['N']
        if ($global -gt 0) { Write-Check 'WARN' "$global group(s) other than ADMINISTRATORS hold eoffice.* at Global scope: they see every legal entity" } else { Write-Check 'OK' 'no group other than ADMINISTRATORS holds eoffice.* at Global scope' }

        # 5. Department of each active account, resolved as the newsfeed audience does
        $dept = (Read-Rows @"
SELECT COUNT(*) AS [Total], COUNT(d.[UserId]) AS [WithUnit]
FROM [dbo].[Identity_Users] u
LEFT JOIN (SELECT DISTINCT up.[UserId] FROM [dbo].[fn_Task_UserProfile](CAST(SYSUTCDATETIME() AS DATE)) up WHERE up.[OrgUnitId] IS NOT NULL) d ON d.[UserId] = u.[Id]
WHERE u.[IsActive] = 1;
"@)[0]
        $without = $dept['Total'] - $dept['WithUnit']
        if ($without -gt 0) { Write-Check 'WARN' "$without of $($dept['Total']) active accounts have no department: posts and documents sent to a department miss them" } else { Write-Check 'OK' "all $($dept['Total']) active accounts have a department" }
    }
} finally {
    $connection.Dispose()
}

# 6. This machine
foreach ($tool in @(@('LibreOfficePath', $LibreOfficePath, 'Leaf'), @('FfmpegPath', $FfmpegPath, 'Leaf'), @('UploadTempPath', $UploadTempPath, 'Container'))) {
    if (-not $tool[1]) { Write-Check 'WARN' "$($tool[0]): not checked, pass -$($tool[0]) on the API server"; continue }
    if (Test-Path -LiteralPath $tool[1] -PathType $tool[2]) { Write-Check 'OK' "$($tool[0]): found" } else { Write-Check 'MISSING' "$($tool[0]): not found on this machine" }
}

if ($script:missing -gt 0) { Write-Host "Not ready: $script:missing item(s) missing." -ForegroundColor Red; exit 1 }
Write-Host 'Nothing missing. Look at the WARN lines before starting.' -ForegroundColor Green
exit 0
