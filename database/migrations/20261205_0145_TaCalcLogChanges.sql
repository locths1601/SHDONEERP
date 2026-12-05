-- =========================================================================
-- MIGRATION: 20261205_0145_TaCalcLogChanges.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-3, ticket T18 "Tính lại khi log thay đổi")
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §5.2 (log mới ⇒ tính lại NV và ngày của log); notes 11 §5 mục 9, A26
-- Mô tả:
--   Ta_CalcLogChanges   một dòng cho mỗi sự kiện TaAttendanceLogChangedEvent (outbox) — khóa chính = EventId nên outbox gửi
--                       lại cùng message không ghi lần hai. Phạm vi: nhân viên, ngày log − 1 … ngày log (ca qua đêm).
--                       RunId NULL = đang chờ; worker gộp các dòng chờ theo pháp nhân thành lần chạy Ta_CalcRuns (LogChanged)
--                       rồi ghi RunId. RowVersion chặn hai worker cùng gộp một dòng.
--   IX_Ta_CalcLogChanges_Pending   chỉ mục lọc cho dòng chờ (worker đọc theo thứ tự ghi nhận).
-- Phụ thuộc: 0098 (Ta_CalcRuns, Org_LegalEntities).
-- Safety: Idempotent (IF OBJECT_ID / IF NOT EXISTS), không NOLOCK, không dynamic SQL, không seed dữ liệu.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0145: TA log changes awaiting recalculation ---';
GO

IF OBJECT_ID(N'[dbo].[Ta_CalcLogChanges]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ta_CalcLogChanges] (
        [Id] UNIQUEIDENTIFIER NOT NULL,                      -- EventId của TaAttendanceLogChangedEvent
        [LogId] UNIQUEIDENTIFIER NOT NULL,                   -- truy vết; không FK (chỉ ghi nhận sự kiện)
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [FromDate] DATE NOT NULL,
        [ToDate] DATE NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Ta_CalcLogChanges_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [RunId] UNIQUEIDENTIFIER NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Ta_CalcLogChanges] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ta_CalcLogChanges_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Ta_CalcLogChanges_Run] FOREIGN KEY ([RunId]) REFERENCES [dbo].[Ta_CalcRuns] ([Id]),
        CONSTRAINT [CK_Ta_CalcLogChanges_Range] CHECK ([ToDate] >= [FromDate])
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Ta_CalcLogChanges_Pending' AND [object_id] = OBJECT_ID(N'[dbo].[Ta_CalcLogChanges]'))
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Ta_CalcLogChanges_Pending]
        ON [dbo].[Ta_CalcLogChanges] ([CreatedAtUtc], [Id])
        WHERE [RunId] IS NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Ta_CalcLogChanges_Run' AND [object_id] = OBJECT_ID(N'[dbo].[Ta_CalcLogChanges]'))
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Ta_CalcLogChanges_Run]
        ON [dbo].[Ta_CalcLogChanges] ([RunId])
        WHERE [RunId] IS NOT NULL;
END;
GO

PRINT '--- Migration 20261205_0145 completed ---';
GO
