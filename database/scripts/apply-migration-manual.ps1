<#
.SYNOPSIS
    Áp dụng (hoặc chạy lại) MỘT file migration SQL viết tay của SHD OneERP.

.DESCRIPTION
    Script bổ trợ cho `run-migrations.ps1`. Mục đích: cho phép apply / kiểm chứng
    idempotency của một migration cụ thể mà không phụ thuộc vào bước quét toàn bộ
    thư mục `database/migrations/` (bước quét đang bị chặn bởi lỗi checksum có sẵn
    ở migration 0008 — xem `07_OPEN_ISSUES.md` ISSUE-001).

    Thuật toán GIỐNG HỆT `run-migrations.ps1`:
      - Checksum chuẩn: SHA-256 trên byte UTF8 của nội dung file ĐÃ LOẠI BOM và chuẩn hoá
        line-ending về LF (xem `migration-checksum.ps1`). Khi đối chiếu, checksum đã lưu được
        chấp nhận nếu khớp bất kỳ biến thể hợp lệ nào (thô trên đĩa / LF / CRLF).
      - Tách batch theo từ khóa `GO` ở đầu dòng, bỏ qua batch rỗng.
      - Chạy TẤT CẢ batch trong MỘT transaction.
      - Ghi `__DbMigrationHistory` (MigrationId, MigrationName, Checksum, ExecutionTimeMs).

    Idempotency: chạy lại file đã apply → bỏ qua do trùng checksum.
    Dùng `-Force` để chạy lại thô (không ghi history) nhằm chứng minh idempotent.

    KHÔNG chứa credential trong file. Mật khẩu đọc từ biến môi trường
    `SHD_SQL_PASSWORD`, hoặc tham số `-Password`, hoặc `-IntegratedSecurity`.

.PARAMETER MigrationFile
    Đường dẫn file .sql. Mặc định: file migration mới nhất trong `../migrations`.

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

.PARAMETER Force
    Chạy lại thô file đã apply (bỏ qua kiểm tra checksum, KHÔNG ghi `__DbMigrationHistory`).

.EXAMPLE
    $env:SHD_SQL_PASSWORD = '<your-password>'
    .\apply-migration-manual.ps1 -MigrationFile ..\migrations\20261102_0018_GeographyHierarchySchemaAndSp.sql

.EXAMPLE
    .\apply-migration-manual.ps1 -IntegratedSecurity -Force
#>
[CmdletBinding()]
param (
    [string]$MigrationFile = "",
    [string]$Server = "localhost",
    [string]$Database = "ShdOneErpDb",
    [string]$User = "sa",
    [string]$Password = "",
    [switch]$IntegratedSecurity = $false,
    [switch]$Force = $false
)

$ErrorActionPreference = "Stop"

# Thuật toán checksum dùng chung (EOL/BOM-invariant)
. (Join-Path $PSScriptRoot "migration-checksum.ps1")

if ([string]::IsNullOrWhiteSpace($MigrationFile)) {
    $migrationDir = Join-Path $PSScriptRoot "..\migrations"
    $latest = Get-ChildItem -Path $migrationDir -Filter "*.sql" | Sort-Object Name | Select-Object -Last 1
    if (-not $latest) { Write-Error "Không tìm thấy file .sql trong: $migrationDir"; exit 1 }
    $MigrationFile = $latest.FullName
}

if (-not (Test-Path $MigrationFile)) { Write-Error "File migration không tồn tại: $MigrationFile"; exit 1 }
$MigrationFile = (Resolve-Path $MigrationFile).Path

# --- Xác định chuỗi kết nối KHÔNG chứa secret trong source ---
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

$migrationId = [System.IO.Path]::GetFileNameWithoutExtension($MigrationFile)
$content = [System.IO.File]::ReadAllText($MigrationFile, [System.Text.Encoding]::UTF8)

# Checksum chuẩn giống run-migrations.ps1 (EOL/BOM-invariant)
$currentChecksum = Get-MigrationCanonicalChecksum -Path $MigrationFile
$checksumVariants = Get-MigrationChecksumSet -Path $MigrationFile

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host " Apply Migration Thủ Công (SHD OneERP)" -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "File      : $MigrationFile"
Write-Host "MigrationId: $migrationId"
Write-Host "Checksum  : $currentChecksum"

$conn = New-Object System.Data.SqlClient.SqlConnection($connectionString)
try {
    $conn.Open()
    Write-Host "[OK] Đã kết nối cơ sở dữ liệu." -ForegroundColor Green

    # Bảng history phải tồn tại (nếu chưa thì tạo, giống runner)
    $checkTableCmd = $conn.CreateCommand()
    $checkTableCmd.CommandText = "IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = '__DbMigrationHistory' AND type = 'U') BEGIN CREATE TABLE [dbo].[__DbMigrationHistory] ([MigrationId] NVARCHAR(150) NOT NULL, [MigrationName] NVARCHAR(250) NOT NULL, [AppliedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_DbMigrationHistory_AppliedAtUtc DEFAULT SYSUTCDATETIME(), [Checksum] NVARCHAR(64) NOT NULL, [ExecutionTimeMs] INT NOT NULL, [AppliedBy] NVARCHAR(100) NOT NULL CONSTRAINT DF_DbMigrationHistory_AppliedBy DEFAULT SUSER_SNAME(), [Success] BIT NOT NULL CONSTRAINT DF_DbMigrationHistory_Success DEFAULT (1), CONSTRAINT [PK___DbMigrationHistory] PRIMARY KEY CLUSTERED ([MigrationId] ASC)); END;"
    $checkTableCmd.ExecuteNonQuery() | Out-Null

    if (-not $Force) {
        $getCmd = $conn.CreateCommand()
        $getCmd.CommandText = "SELECT Checksum FROM [dbo].[__DbMigrationHistory] WHERE [MigrationId] = @mid"
        $getCmd.Parameters.AddWithValue("@mid", $migrationId) | Out-Null
        $saved = $getCmd.ExecuteScalar()
        if ($saved) {
            if ($checksumVariants.Contains([string]$saved)) {
                Write-Host "[SKIP] Migration đã được áp dụng với checksum trùng khớp — không thay đổi gì." -ForegroundColor Yellow
                exit 0
            }
            Write-Error "[LỖI CHECKSUM CHẶN ĐỨNG] Migration [$migrationId] đã được áp dụng với mã băm [$saved], nhưng nội dung tệp hiện tại có mã băm [$currentChecksum]! Vi phạm tính bất biến của migration."
            exit 1
        }
    } else {
        Write-Host "[FORCE] Bỏ qua kiểm tra checksum — chạy lại thô để chứng minh idempotency (KHÔNG ghi __DbMigrationHistory)." -ForegroundColor Yellow
    }

    $batches = [System.Text.RegularExpressions.Regex]::Split($content, '^\s*GO\s*$', [System.Text.RegularExpressions.RegexOptions]::Multiline -bor [System.Text.RegularExpressions.RegexOptions]::IgnoreCase) | Where-Object { $_.Trim().Length -gt 0 }
    Write-Host "Số batch sẽ chạy: $($batches.Count)"

    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $trans = $conn.BeginTransaction()
    try {
        foreach ($batch in $batches) {
            $cmd = $conn.CreateCommand()
            $cmd.Transaction = $trans
            $cmd.CommandText = $batch.Trim()
            $cmd.CommandTimeout = 180
            $cmd.ExecuteNonQuery() | Out-Null
        }

        if (-not $Force) {
            $recordCmd = $conn.CreateCommand()
            $recordCmd.Transaction = $trans
            $recordCmd.CommandText = "INSERT INTO [dbo].[__DbMigrationHistory] (MigrationId, MigrationName, Checksum, ExecutionTimeMs) VALUES (@MigrationId, @MigrationName, @Checksum, @ExecutionTimeMs);"
            $recordCmd.Parameters.AddWithValue("@MigrationId", $migrationId) | Out-Null
            $recordCmd.Parameters.AddWithValue("@MigrationName", [System.IO.Path]::GetFileName($MigrationFile)) | Out-Null
            $recordCmd.Parameters.AddWithValue("@Checksum", $currentChecksum) | Out-Null
            $recordCmd.Parameters.AddWithValue("@ExecutionTimeMs", [int]$sw.ElapsedMilliseconds) | Out-Null
            $recordCmd.ExecuteNonQuery() | Out-Null
        }

        $trans.Commit()
        $sw.Stop()
        Write-Host "[THANH CÔNG] $($migrationId) hoàn tất trong $($sw.ElapsedMilliseconds) ms ($($batches.Count) batch, đã commit)." -ForegroundColor Green
    } catch {
        $trans.Rollback()
        Write-Error "[THẤT BẠI] Lỗi khi chạy $migrationId : $_"
        exit 1
    }
} finally {
    $conn.Close()
}
