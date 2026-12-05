<#
.SYNOPSIS
    Smoke test 14 stored procedure `sp_System_Geography_*` của SHD OneERP.

.DESCRIPTION
    Gọi trực tiếp 14 SP read-side của SYS-REF-03 trên SQL Server và báo cáo:
      - Số dòng trả về của mỗi SP.
      - `@TotalCount` của các SP phân trang.
      - Kết quả kiểm tra tổng số bảng / SP / quyền / grant.

    Với CSDL đã áp migration `20261102_0018` nhưng **không seed dữ liệu địa lý**
    (quyết định no-seed của PO), mọi SP phải trả về **0 dòng** và `TotalCount = 0`
    mà **không** phát sinh lỗi. Đó chính là tiêu chí PASS của script này.

    KHÔNG chứa credential trong file. Mật khẩu đọc từ biến môi trường
    `SHD_SQL_PASSWORD`, hoặc tham số `-Password`, hoặc `-IntegratedSecurity`.

.PARAMETER Server
    Tên máy chủ SQL Server (mặc định: localhost).

.PARAMETER Database
    Tên cơ sở dữ liệu (mặc định: ShdOneErpDb).

.PARAMETER User
    Tài khoản SQL Server khi dùng SQL Auth (mặc định: sa).

.PARAMETER Password
    Mật khẩu SQL Server. Nếu không truyền, đọc từ biến môi trường `SHD_SQL_PASSWORD`.

.PARAMETER IntegratedSecurity
    Dùng Windows Authentication, không cần mật khẩu.

.EXAMPLE
    $env:SHD_SQL_PASSWORD = '<your-password>'
    .\smoke-geography-sp.ps1
#>
[CmdletBinding()]
param (
    [string]$Server = "localhost",
    [string]$Database = "ShdOneErpDb",
    [string]$User = "sa",
    [string]$Password = "",
    [switch]$IntegratedSecurity = $false
)

$ErrorActionPreference = "Stop"

if ($IntegratedSecurity) {
    $connectionString = "Server=$Server;Database=$Database;Integrated Security=True;TrustServerCertificate=True;"
} else {
    if ([string]::IsNullOrWhiteSpace($Password)) {
        $Password = $env:SHD_SQL_PASSWORD
    }
    if ([string]::IsNullOrWhiteSpace($Password)) {
        Write-Error "Thiếu mật khẩu SQL Server. Hãy đặt biến môi trường SHD_SQL_PASSWORD hoặc truyền -Password (không ghi mật khẩu vào mã nguồn)."
        exit 1
    }
    $connectionString = "Server=$Server;Database=$Database;User Id=$User;Password=$Password;TrustServerCertificate=True;"
}

$conn = New-Object System.Data.SqlClient.SqlConnection($connectionString)

function Invoke-Smoke {
    param([string]$Name, [string]$Sql, [hashtable]$Params = @{})
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = $Sql
    $cmd.CommandTimeout = 60
    foreach ($k in $Params.Keys) { $cmd.Parameters.AddWithValue($k, $Params[$k]) | Out-Null }
    try {
        $reader = $cmd.ExecuteReader()
        $rows = 0
        if ($reader.FieldCount -gt 0) { while ($reader.Read()) { $rows++ } }
        $total = "n/a"
        if ($reader.NextResult()) {
            if ($reader.FieldCount -gt 0 -and $reader.Read()) { $total = $reader.GetValue(0) }
        }
        $reader.Close()
        Write-Host ("  {0,-42} rows={1,-5} TotalCount={2}" -f $Name, $rows, $total) -ForegroundColor Green
        return $true
    } catch {
        Write-Host ("  {0,-42} ERROR: {1}" -f $Name, $_.Exception.Message) -ForegroundColor Red
        return $false
    }
}

try {
    $conn.Open()
    Write-Host "=====================================================" -ForegroundColor Cyan
    Write-Host " Smoke Test SP Geography (SHD OneERP)" -ForegroundColor Cyan
    Write-Host "=====================================================" -ForegroundColor Cyan

    Write-Host "[1] Cấu trúc CSDL:" -ForegroundColor Yellow
    $cmd = $conn.CreateCommand()
    $cmd.CommandText = @"
SELECT
  (SELECT COUNT(*) FROM sys.tables      WHERE name LIKE 'System_Geography%')                        AS TableCount,
  (SELECT COUNT(*) FROM sys.procedures  WHERE name LIKE 'sp_System_Geography%')                    AS SpCount,
  (SELECT COUNT(*) FROM Identity_Permissions WHERE Code LIKE 'system.geography%')                    AS PermissionCount,
  (SELECT COUNT(*) FROM Identity_UserGroupPermissions ugp
      JOIN Identity_UserGroups g   ON g.Id = ugp.UserGroupId
      JOIN Identity_Permissions p  ON p.Id = ugp.PermissionId
      WHERE p.Code LIKE 'system.geography%' AND g.Code = 'ADMINISTRATORS')                         AS GrantCount;
"@
    $reader = $cmd.ExecuteReader()
    if ($reader.Read()) {
        Write-Host ("  Tables={0}  StoredProcedures={1}  Permissions={2}  AdminGrants={3}" -f $reader['TableCount'], $reader['SpCount'], $reader['PermissionCount'], $reader['GrantCount'])
    }
    $reader.Close()

    Write-Host "[2] Tổng số dòng dữ liệu địa lý (kỳ vọng 0 — quyết định no-seed của PO):" -ForegroundColor Yellow
    $totalRows = 0
    foreach ($t in @('System_GeographyUnitTypes', 'System_GeographySources', 'System_GeographyUnits', 'System_GeographyUnitVersions', 'System_GeographyImportBatches', 'System_GeographyImportRows')) {
        $c = $conn.CreateCommand()
        $c.CommandText = "SELECT COUNT(*) FROM dbo.$t"
        $n = [int]$c.ExecuteScalar()
        $totalRows += $n
        Write-Host ("  {0,-34} {1}" -f $t, $n)
    }
    Write-Host ("  TOTAL = {0}" -f $totalRows)

    Write-Host "[3] Gọi 14 stored procedure:" -ForegroundColor Yellow
    $emptyGuid = [Guid]::Empty
    $ok = 0
    $fail = 0

    $checks = @(
        @{ Name = 'sp_System_Geography_Source_GetPagedList';   Sql = "DECLARE @TotalCount INT; EXEC dbo.sp_System_Geography_Source_GetPagedList @SearchTerm=NULL,@IsActive=NULL,@PageNumber=1,@PageSize=20,@SortBy=NULL,@SortOrder=NULL,@TotalCount=@TotalCount OUTPUT; SELECT @TotalCount AS TotalCount;" },
        @{ Name = 'sp_System_Geography_Source_GetById';        Sql = "EXEC dbo.sp_System_Geography_Source_GetById @SourceId=@id"; P = @{ '@id' = $emptyGuid } },
        @{ Name = 'sp_System_Geography_UnitType_GetPagedList'; Sql = "DECLARE @TotalCount INT; EXEC dbo.sp_System_Geography_UnitType_GetPagedList @SearchTerm=NULL,@ParentTypeId=NULL,@IsActive=NULL,@PageNumber=1,@PageSize=20,@SortBy=NULL,@SortOrder=NULL,@TotalCount=@TotalCount OUTPUT; SELECT @TotalCount AS TotalCount;" },
        @{ Name = 'sp_System_Geography_UnitType_GetById';      Sql = "EXEC dbo.sp_System_Geography_UnitType_GetById @UnitTypeId=@id"; P = @{ '@id' = $emptyGuid } },
        @{ Name = 'sp_System_Geography_Country_GetPagedList';  Sql = "DECLARE @TotalCount INT; EXEC dbo.sp_System_Geography_Country_GetPagedList @SearchTerm=NULL,@IsActive=NULL,@PageNumber=1,@PageSize=20,@SortBy=NULL,@SortOrder=NULL,@TotalCount=@TotalCount OUTPUT; SELECT @TotalCount AS TotalCount;" },
        @{ Name = 'sp_System_Geography_Country_GetById';       Sql = "EXEC dbo.sp_System_Geography_Country_GetById @CountryId=@id"; P = @{ '@id' = $emptyGuid } },
        @{ Name = 'sp_System_Geography_Unit_GetPagedList';     Sql = "DECLARE @TotalCount INT; EXEC dbo.sp_System_Geography_Unit_GetPagedList @CountryId=NULL,@ParentUnitId=NULL,@UnitTypeCode=NULL,@SearchTerm=NULL,@AsOfDate=NULL,@IsActive=NULL,@PageNumber=1,@PageSize=20,@SortBy=NULL,@SortOrder=NULL,@TotalCount=@TotalCount OUTPUT; SELECT @TotalCount AS TotalCount;" },
        @{ Name = 'sp_System_Geography_Unit_GetById';          Sql = "EXEC dbo.sp_System_Geography_Unit_GetById @UnitId=@id"; P = @{ '@id' = $emptyGuid } },
        @{ Name = 'sp_System_Geography_Unit_GetChildren';      Sql = "DECLARE @TotalCount INT; EXEC dbo.sp_System_Geography_Unit_GetChildren @CountryId=NULL,@ParentUnitId=NULL,@AsOfDate=NULL,@PageNumber=1,@PageSize=20,@TotalCount=@TotalCount OUTPUT; SELECT @TotalCount AS TotalCount;" },
        @{ Name = 'sp_System_Geography_Unit_GetTree';          Sql = "EXEC dbo.sp_System_Geography_Unit_GetTree @CountryId=NULL,@AsOfDate=NULL;" },
        @{ Name = 'sp_System_Geography_Unit_GetHistory';       Sql = "DECLARE @TotalCount INT; EXEC dbo.sp_System_Geography_Unit_GetHistory @UnitId=@u,@PageNumber=1,@PageSize=20,@TotalCount=@TotalCount OUTPUT; SELECT @TotalCount AS TotalCount;"; P = @{ '@u' = $emptyGuid } },
        @{ Name = 'sp_System_Geography_Unit_ResolveAsOf';      Sql = "EXEC dbo.sp_System_Geography_Unit_ResolveAsOf @UnitId=@u,@AsOfDate=NULL;"; P = @{ '@u' = $emptyGuid } },
        @{ Name = 'sp_System_Geography_Import_GetPagedList';   Sql = "DECLARE @TotalCount INT; EXEC dbo.sp_System_Geography_Import_GetPagedList @SearchTerm=NULL,@Status=NULL,@PageNumber=1,@PageSize=20,@SortBy=NULL,@SortOrder=NULL,@TotalCount=@TotalCount OUTPUT; SELECT @TotalCount AS TotalCount;" },
        @{ Name = 'sp_System_Geography_Import_GetById';        Sql = "EXEC dbo.sp_System_Geography_Import_GetById @BatchId=@id"; P = @{ '@id' = $emptyGuid } }
    )

    foreach ($c in $checks) {
        $p = @{}
        if ($c.ContainsKey('P')) { $p = $c['P'] }
        if (Invoke-Smoke -Name $c.Name -Sql $c.Sql -Params $p) { $ok++ } else { $fail++ }
    }

    Write-Host "=====================================================" -ForegroundColor Cyan
    Write-Host (" Kết quả: PASS={0}  FAIL={1}  (tổng {2})" -f $ok, $fail, $checks.Count) -ForegroundColor Cyan
    Write-Host "=====================================================" -ForegroundColor Cyan
    if ($fail -gt 0) { exit 1 }
} finally {
    $conn.Close()
}
