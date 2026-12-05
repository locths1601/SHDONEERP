-- =========================================================================
-- MIGRATION: 20261201_0085_HrmHrActionBatchDrafts.sql
-- Module: HRM — Bản nháp đợt biến động hàng loạt (HRM_BULK_ACTION_P0_SPEC §3)
-- Mô tả:
--   1. Bảng [dbo].[Hrm_HrActionBatchDrafts] + index (OwnerUserId, UpdatedAtUtc DESC).
--   2. sp_Hrm_HrActionBatchDraft_GetMine  — nháp của @CurrentUserId, mới nhất trước, tối đa 20.
--   3. sp_Hrm_HrActionBatchDraft_GetById  — một nháp, CHỈ khi @CurrentUserId là chủ sở hữu.
--   Fail closed: @CurrentUserId NULL / user không tồn tại / không active => 0 dòng.
--   Quyền hrm.action.create đã seed từ trước (không thêm quyền mới).
-- Safety: Idempotent (IF NOT EXISTS / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261201_0085: HRM action batch drafts ---';
GO

-- =========================================================================
-- 1. Bảng
-- =========================================================================
IF OBJECT_ID(N'[dbo].[Hrm_HrActionBatchDrafts]', N'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_HrActionBatchDrafts] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Hrm_HrActionBatchDrafts_Id] DEFAULT NEWSEQUENTIALID(),
        [OwnerUserId] UNIQUEIDENTIFIER NOT NULL,
        [Title] NVARCHAR(300) NOT NULL,
        [DecisionTypeId] UNIQUEIDENTIFIER NULL,
        [SystemAction] NVARCHAR(50) NULL,
        [Step] INT NOT NULL CONSTRAINT [DF_Hrm_HrActionBatchDrafts_Step] DEFAULT (1),
        [RowCount] INT NOT NULL CONSTRAINT [DF_Hrm_HrActionBatchDrafts_RowCount] DEFAULT (0),
        [PayloadJson] NVARCHAR(MAX) NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT [DF_Hrm_HrActionBatchDrafts_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_HrActionBatchDrafts] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_HrActionBatchDrafts_Owner] FOREIGN KEY ([OwnerUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [CK_Hrm_HrActionBatchDrafts_Step] CHECK ([Step] BETWEEN 1 AND 4),
        CONSTRAINT [CK_Hrm_HrActionBatchDrafts_RowCount] CHECK ([RowCount] >= 0)
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes
               WHERE [name] = N'IX_Hrm_HrActionBatchDrafts_Owner_UpdatedAtUtc'
                 AND [object_id] = OBJECT_ID(N'[dbo].[Hrm_HrActionBatchDrafts]'))
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Hrm_HrActionBatchDrafts_Owner_UpdatedAtUtc]
        ON [dbo].[Hrm_HrActionBatchDrafts] ([OwnerUserId], [UpdatedAtUtc] DESC);
END;
GO

-- =========================================================================
-- 2. Danh sách nháp của tôi (không trả PayloadJson — có thể tới 2 MB / nháp)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_HrActionBatchDraft_GetMine]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Top INT = 20
AS
BEGIN
    SET NOCOUNT ON;

    IF @Top IS NULL OR @Top < 1 OR @Top > 20 SET @Top = 20;

    SELECT TOP (@Top)
        d.[Id],
        d.[Title],
        d.[DecisionTypeId],
        dt.[Name] AS [DecisionTypeName],
        d.[SystemAction],
        d.[Step],
        d.[RowCount],
        COALESCE(d.[UpdatedAtUtc], d.[CreatedAtUtc]) AS [UpdatedAtUtc]
    FROM [dbo].[Hrm_HrActionBatchDrafts] d
    LEFT JOIN [dbo].[Hrm_DecisionTypes] dt ON dt.[Id] = d.[DecisionTypeId]
    WHERE @CurrentUserId IS NOT NULL
      AND d.[OwnerUserId] = @CurrentUserId
      AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
    ORDER BY COALESCE(d.[UpdatedAtUtc], d.[CreatedAtUtc]) DESC, d.[Id];
END;
GO

-- =========================================================================
-- 3. Chi tiết một nháp — chỉ chủ sở hữu (người khác: 0 dòng => API 404)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_HrActionBatchDraft_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        d.[Id],
        d.[Title],
        d.[DecisionTypeId],
        d.[SystemAction],
        d.[Step],
        d.[RowCount],
        d.[PayloadJson],
        d.[RowVersion],
        COALESCE(d.[UpdatedAtUtc], d.[CreatedAtUtc]) AS [UpdatedAtUtc]
    FROM [dbo].[Hrm_HrActionBatchDrafts] d
    WHERE @CurrentUserId IS NOT NULL
      AND d.[Id] = @Id
      AND d.[OwnerUserId] = @CurrentUserId
      AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1);
END;
GO

PRINT '--- Migration 20261201_0085 completed ---';
GO
