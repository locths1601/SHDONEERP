-- =========================================================================
-- Migration: 20261103_0019_MigrationHistorySuccessColumn.sql
-- Description: Bổ sung cột `Success` vào bảng `dbo.__DbMigrationHistory`
--
--   ISSUE-014: Rule 10 §3 mô tả bảng lịch sử migration gồm
--   (MigrationId, MigrationName, AppliedAtUtc, Checksum, Success) nhưng bảng thực tế
--   trên CSDL do runner tạo chỉ có
--   (MigrationId, MigrationName, AppliedAtUtc, Checksum, ExecutionTimeMs, AppliedBy).
--   Thiếu cột `Success` khiến mọi báo cáo/bản ghi đọc cột này sẽ lỗi SQL.
--
--   Migration này bổ sung cột `Success BIT NOT NULL DEFAULT 1` (mặc định 1 = thành công).
--   Idempotent: nếu cột đã có thì không làm gì.
--
--   LƯU Ý kỹ thuật: `ALTER TABLE ... ADD` và `UPDATE` phải nằm ở hai batch riêng (tách bằng
--   `GO`). Nếu dùng chung một batch, SQL Server compile cả batch trước khi thực thi nên
--   câu `UPDATE ... SET [Success] = 1` sẽ báo lỗi "Invalid column name 'Success'" vì cột
--   chưa tồn tại lúc compile.
--
--   Bảng `__DbMigrationHistory` được tạo bởi runner `run-migrations.ps1` /
--   `apply-migration-manual.ps1` khi chưa tồn tại. Cả hai script đã được cập nhật để tạo
--   bảng với đầy đủ cột `Success` cho CSDL mới. Migration này chỉ dùng để nâng cấp
--   các CSDL đã tồn tại (backward-compatible).
--
--   Không sửa nội dung file migration đã apply (Rule 10 — bất biến).
-- =========================================================================

-- Bảo đảm bảng tồn tại với đầy đủ cột khi runner tạo mới CSDL
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = '__DbMigrationHistory' AND type = 'U')
BEGIN
    CREATE TABLE [dbo].[__DbMigrationHistory] (
        [MigrationId] NVARCHAR(150) NOT NULL,
        [MigrationName] NVARCHAR(250) NOT NULL,
        [AppliedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_DbMigrationHistory_AppliedAtUtc DEFAULT SYSUTCDATETIME(),
        [Checksum] NVARCHAR(64) NOT NULL,
        [ExecutionTimeMs] INT NOT NULL,
        [AppliedBy] NVARCHAR(100) NOT NULL CONSTRAINT DF_DbMigrationHistory_AppliedBy DEFAULT SUSER_SNAME(),
        [Success] BIT NOT NULL CONSTRAINT DF_DbMigrationHistory_Success DEFAULT (1),
        CONSTRAINT [PK___DbMigrationHistory] PRIMARY KEY CLUSTERED ([MigrationId] ASC)
    );
END;
GO

-- Batch riêng: thêm cột Success nếu chưa có
IF EXISTS (SELECT 1 FROM sys.tables WHERE name = '__DbMigrationHistory' AND type = 'U')
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM sys.columns
        WHERE object_id = OBJECT_ID('dbo.__DbMigrationHistory') AND name = 'Success'
    )
    BEGIN
        ALTER TABLE [dbo].[__DbMigrationHistory]
            ADD [Success] BIT NOT NULL
                CONSTRAINT [DF_DbMigrationHistory_Success] DEFAULT (1);
    END;
END;
GO

-- Batch riêng: backfill (mọi dòng đã ghi trước đây đều là migration áp dụng thành công,
-- vì runner chỉ INSERT sau khi transaction COMMIT thành công).
IF EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.__DbMigrationHistory') AND name = 'Success'
)
BEGIN
    UPDATE [dbo].[__DbMigrationHistory]
    SET [Success] = 1
    WHERE [Success] = 0;
END;
GO
