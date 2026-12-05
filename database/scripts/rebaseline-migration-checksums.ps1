<#
.SYNOPSIS
    Re-baseline checksum trong `__DbMigrationHistory` cho SHD OneERP (ISSUE-001).

.DESCRIPTION
    Vì sao cần script này:
      Tập checksum đã lưu trong `__DbMigrationHistory` được tính theo thuật toán cũ (SHA-256
      trên byte thô của file). Do `git config core.autocrlf=true`, cùng một nội dung SQL cho
      checksum khác nhau giữa máy checkout CRLF và máy checkout LF ⇒ runner `run-migrations.ps1`
      dừng với "[LỖI CHECKSUM CHẶN ĐỨNG]".

      Từ bản này, runner dùng thuật toán CHUẨN (EOL/BOM-invariant) trong
      `migration-checksum.ps1`. Để lịch sử migration trở lại trạng thái nhất quán và có thể
      đối chiếu được, script này ghi lại checksum chuẩn cho các migration đã apply.

      Script KHÔNG sửa nội dung file migration (Rule 10 — bất biến). Nó chỉ cập nhật cột
      `Checksum` trong bảng lịch sử, có BACKUP trước khi sửa và ghi audit trail.

    Phân loại bằng chứng cho từng migration:
      [A] VARIANT-MATCH  — checksum đã lưu khớp một biến thể hợp lệ (thô/LF/CRLF) của file
                            hiện tại ⇒ nội dung KHÔNG đổi (chỉ khác line-ending/BOM) ⇒
                            re-baseline an toàn tuyệt đối.
      [B] EFFECT-EQUIV   — checksum đã lưu KHÔNG khớp biến thể nào (trường hợp 0013) ⇒ không
                            thể chứng minh byte-equivalence bằng checksum; script chỉ re-baseline
                            nếu được khai báo tường minh trong `-EffectEquivalentMigration` kèm
                            lý do, và ghi lại lý do đó vào bảng audit.

    AN TOÀN:
      - Chỉ chạy trên SQL Server DEV cục bộ.
      - Tự backup `__DbMigrationHistory` vào bảng `__DbMigrationHistory_Backup_<yyyymmdd_hhmmss>`
        TRƯỚC khi cập nhật, và xuất CSV ra `database/scripts/backup/`.
      - Mặc định chạy ở chế độ DRY-RUN; phải truyền `-Apply` mới ghi vào DB.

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
.PARAMETER EffectEquivalentMigration
    Danh sách migration id được phép re-baseline dù KHÔNG có bằng chứng checksum
    (trường hợp [B]). Bắt buộc phải kèm lý do trong `-EffectEquivalentReason`.
.PARAMETER EffectEquivalentReason
    Lý do/ghi chứng minh được cho việc re-baseline các migration loại [B].
.PARAMETER Apply
    Thực sự ghi thay đổi vào DB. Không có tham số này thì chỉ in kế hoạch (dry-run).

.EXAMPLE
    $env:SHD_SQL_PASSWORD = '<your-password>'
    .\rebaseline-migration-checksums.ps1 -IntegratedSecurity
#>
[CmdletBinding()]
param (
    [string]$Server = "localhost",
    [string]$Database = "ShdOneErpDb",
    [string]$User = "sa",
    [string]$Password = "",
    [switch]$IntegratedSecurity = $false,
    [string[]]$EffectEquivalentMigration = @(),
    [string]$EffectEquivalentReason = "",
    [switch]$Apply = $false
)

$ErrorActionPreference = "Stop"

. (Join-Path $PSScriptRoot "migration-checksum.ps1")

if (-not $IntegratedSecurity) {
    if ([string]::IsNullOrWhiteSpace($Password)) {
        $Password = $env:SHD_SQL_PASSWORD
    }
    if ([string]::IsNullOrWhiteSpace($Password)) {
        Write-Error "Thiếu mật khẩu SQL Server. Hãy đặt biến môi trường SHD_SQL_PASSWORD hoặc truyền -Password (không ghi mật khẩu vào mã nguồn)."
        exit 1
    }
    $connectionString = "Server=$Server;Database=$Database;User Id=$User;Password=$Password;TrustServerCertificate=True;"
} else {
    $connectionString = "Server=$Server;Database=$Database;Integrated Security=True;TrustServerCertificate=True;"
}

$migrationDir = Join-Path $PSScriptRoot "..\migrations"
if (-not (Test-Path $migrationDir)) { Write-Error "Thư mục migrations không tồn tại: $migrationDir"; exit 1 }
$backupDir = Join-Path $PSScriptRoot "backup"
if (-not (Test-Path $backupDir)) { New-Item -ItemType Directory -Path $backupDir | Out-Null }

$stamp = (Get-Date).ToString("yyyyMMdd_HHmmss")
$backupTable = "__DbMigrationHistory_Backup_$stamp"

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host " Re-baseline checksum __DbMigrationHistory (ISSUE-001)" -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "Server   : $Server"
Write-Host "Database : $Database"
Write-Host "Mode     : $(if ($Apply) { 'APPLY (ghi vào DB)' } else { 'DRY-RUN (chỉ in kế hoạch)' })"

$conn = New-Object System.Data.SqlClient.SqlConnection($connectionString)
try {
    $conn.Open()
    Write-Host "[OK] Đã kết nối cơ sở dữ liệu." -ForegroundColor Green

    # ---------- 1. Đọc checksum đã lưu ----------
    $applied = @{}
    $getCmd = $conn.CreateCommand()
    $getCmd.CommandText = "SELECT MigrationId, Checksum FROM [dbo].[__DbMigrationHistory]"
    $reader = $getCmd.ExecuteReader()
    while ($reader.Read()) {
        $applied[$reader["MigrationId"].ToString()] = $reader["Checksum"].ToString()
    }
    $reader.Close()

    # ---------- 2. Phân loại bằng chứng ----------
    $plan = @()
    $files = Get-ChildItem -Path $migrationDir -Filter "*.sql" | Sort-Object Name
    foreach ($file in $files) {
        $migrationId = [System.IO.Path]::GetFileNameWithoutExtension($file.Name)
        if (-not $applied.ContainsKey($migrationId)) { continue }

        $saved = $applied[$migrationId]
        $variants = Get-MigrationChecksumSet -Path $file.FullName
        $canonical = Get-MigrationCanonicalChecksum -Path $file.FullName

        if ($variants.Contains($saved)) {
            $evidence = "VARIANT-MATCH"
            $reason = "Checksum đã lưu khớp biến thể hợp lệ của file hiện tại => nội dung migration không đổi (chỉ khác line-ending/BOM)."
        } elseif ($EffectEquivalentMigration -contains $migrationId) {
            if ([string]::IsNullOrWhiteSpace($EffectEquivalentReason)) {
                Write-Error "Migration [$migrationId] không có bằng chứng checksum nhưng được khai báo effect-equivalent. Bắt buộc phải truyền -EffectEquivalentReason."
                exit 1
            }
            $evidence = "EFFECT-EQUIV"
            $reason = $EffectEquivalentReason
        } else {
            $evidence = "BLOCKED"
            $reason = "Không khớp biến thể nào và KHÔNG được khai báo effect-equivalent. Không re-baseline tự động — cần quyết định của Platform Owner."
        }

        $plan += [pscustomobject]@{
            MigrationId   = $migrationId
            FileName      = $file.Name
            SavedChecksum = $saved
            NewChecksum   = $canonical
            NeedsChange   = ($saved -ne $canonical)
            Evidence      = $evidence
            Reason        = $reason
        }
    }

    Write-Host ""
    Write-Host "Kế hoạch re-baseline:" -ForegroundColor Cyan
    Write-Host ("{0,-52} {1,-14} {2,-8} {3}" -f "MigrationId", "Evidence", "Đổi?", "Checksum cũ -> mới") -ForegroundColor DarkGray
    foreach ($p in $plan) {
        $color = switch ($p.Evidence) { "VARIANT-MATCH" { "Green" } "EFFECT-EQUIV" { "Yellow" } default { "Red" } }
        $suffix = if ($p.NeedsChange) { " ($($p.SavedChecksum.Substring(0,12)) -> $($p.NewChecksum.Substring(0,12)))" } else { " (đã chuẩn)" }
        Write-Host ("{0,-52} {1,-14} {2,-8} {3}" -f $p.MigrationId, $p.Evidence, $(if ($p.NeedsChange) { "CÓ" } else { "không" }), $suffix) -ForegroundColor $color
    }

    $blocked = @($plan | Where-Object { $_.Evidence -eq "BLOCKED" })
    if ($blocked.Count -gt 0) {
        Write-Host ""
        Write-Host "[BLOCKED] $($blocked.Count) migration không đủ bằng chứng để re-baseline:" -ForegroundColor Red
        $blocked | ForEach-Object { Write-Host "   - $($_.MigrationId)" -ForegroundColor Red }
    }

    if (-not $Apply) {
        Write-Host ""
        Write-Host "[DRY-RUN] Không có thay đổi nào được ghi. Chạy lại với -Apply để thực thi." -ForegroundColor Yellow
        $conn.Close()
        exit 0
    }

    if ($blocked.Count -gt 0) {
        Write-Error "[DỪNG] Có migration bị BLOCKED — không thực hiện re-baseline cho tới khi được quyết định."
        $conn.Close()
        exit 1
    }

    # ---------- 3. BACKUP bảng lịch sử ----------
    Write-Host ""
    Write-Host "[BACKUP] Tạo bảng sao lưu $backupTable ..." -ForegroundColor Yellow
    $backupCmd = $conn.CreateCommand()
    $backupCmd.CommandText = "SELECT * INTO [dbo].[$backupTable] FROM [dbo].[__DbMigrationHistory];"
    $backupCmd.ExecuteNonQuery() | Out-Null
    Write-Host "[OK] Backup bảng lịch sử: dbo.$backupTable" -ForegroundColor Green

    # Xuất CSV backup ra đĩa
    $csvPath = Join-Path $backupDir "__DbMigrationHistory_$stamp.csv"
    $csvCmd = $conn.CreateCommand()
    $csvCmd.CommandText = "SELECT MigrationId, MigrationName, AppliedAtUtc, Checksum, ExecutionTimeMs, AppliedBy FROM [dbo].[__DbMigrationHistory] ORDER BY MigrationId"
    $csvReader = $csvCmd.ExecuteReader()
    $csv = New-Object System.Data.DataTable
    $csv.Load($csvReader)
    $csv | Export-Csv -Path $csvPath -NoTypeInformation -Encoding UTF8
    Write-Host "[OK] Backup CSV: $csvPath" -ForegroundColor Green

    # ---------- 4. Bảng audit trail ----------
    $auditCmd = $conn.CreateCommand()
    $auditCmd.CommandText = @"
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = '__DbMigrationChecksumRebaseline' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[__DbMigrationChecksumRebaseline] (
        [Id] INT IDENTITY(1,1) NOT NULL,
        [MigrationId] NVARCHAR(150) NOT NULL,
        [OldChecksum] NVARCHAR(64) NOT NULL,
        [NewChecksum] NVARCHAR(64) NOT NULL,
        [Evidence] NVARCHAR(30) NOT NULL,
        [Reason] NVARCHAR(1000) NOT NULL,
        [BackupTable] NVARCHAR(200) NULL,
        [RebaselinedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_DbMigrationChecksumRebaseline_At DEFAULT SYSUTCDATETIME(),
        [RebaselinedBy] NVARCHAR(100) NOT NULL CONSTRAINT DF_DbMigrationChecksumRebaseline_By DEFAULT SUSER_SNAME(),
        CONSTRAINT [PK___DbMigrationChecksumRebaseline] PRIMARY KEY CLUSTERED ([Id] ASC)
    );
END;
"@
    $auditCmd.ExecuteNonQuery() | Out-Null

    # ---------- 5. Cập nhật checksum + ghi audit ----------
    $trans = $conn.BeginTransaction()
    try {
        $changed = 0
        foreach ($p in ($plan | Where-Object { $_.NeedsChange })) {
            $upd = $conn.CreateCommand()
            $upd.Transaction = $trans
            $upd.CommandText = "UPDATE [dbo].[__DbMigrationHistory] SET [Checksum] = @new WHERE [MigrationId] = @id AND [Checksum] = @old;"
            $upd.Parameters.AddWithValue("@new", $p.NewChecksum) | Out-Null
            $upd.Parameters.AddWithValue("@old", $p.SavedChecksum) | Out-Null
            $upd.Parameters.AddWithValue("@id", $p.MigrationId) | Out-Null
            $affected = $upd.ExecuteNonQuery()
            if ($affected -ne 1) { throw "Không cập nhật được migration $($p.MigrationId) (affected=$affected)" }

            $ins = $conn.CreateCommand()
            $ins.Transaction = $trans
            $ins.CommandText = "INSERT INTO [dbo].[__DbMigrationChecksumRebaseline] ([MigrationId],[OldChecksum],[NewChecksum],[Evidence],[Reason],[BackupTable]) VALUES (@id,@old,@new,@ev,@rs,@bt);"
            $ins.Parameters.AddWithValue("@id", $p.MigrationId) | Out-Null
            $ins.Parameters.AddWithValue("@old", $p.SavedChecksum) | Out-Null
            $ins.Parameters.AddWithValue("@new", $p.NewChecksum) | Out-Null
            $ins.Parameters.AddWithValue("@ev", $p.Evidence) | Out-Null
            $ins.Parameters.AddWithValue("@rs", $p.Reason) | Out-Null
            $ins.Parameters.AddWithValue("@bt", $backupTable) | Out-Null
            $ins.ExecuteNonQuery() | Out-Null

            Write-Host "  [RE-BASELINE] $($p.MigrationId)  ($($p.Evidence))" -ForegroundColor Green
            $changed++
        }
        $trans.Commit()
        Write-Host ""
        Write-Host "[THÀNH CÔNG] Đã re-baseline $changed checksum. Backup: dbo.$backupTable" -ForegroundColor Green
    } catch {
        $trans.Rollback()
        Write-Error "[THẤT BẠI] Re-baseline bị rollback: $_"
        $conn.Close()
        exit 1
    }
} finally {
    $conn.Close()
}
