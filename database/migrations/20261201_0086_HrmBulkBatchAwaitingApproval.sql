-- =========================================================================
-- MIGRATION: 20261201_0086_HrmBulkBatchAwaitingApproval.sql
-- Module: HRM — Biến động hàng loạt P0 §4: duyệt đợt trong hộp /approvals
-- Mô tả:
--   sp_Hrm_HrActionBatch_GetPagedList (thân từ 0081, giữ nguyên lọc phạm vi hrm.employee.view) thêm:
--     - @AwaitingMyApproval BIT = 0: chỉ đợt còn quyết định Submitted thuộc pháp nhân người gọi có
--       hrm.action.approve (fn_Hrm_AllowedLegalEntities) và KHÔNG do người gọi lập (chặn tự duyệt).
--     - Cột [CanApprove] BIT: cùng điều kiện trên, trả cho mọi dòng.
--   Fail closed: @CurrentUserId NULL => tập pháp nhân rỗng => 0 dòng / CanApprove = 0.
-- Phụ thuộc: fn_Hrm_AllowedLegalEntities (0080), sp 0081.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL, không đổi schema bảng.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261201_0086: HRM bulk batch awaiting-my-approval ---';
GO

IF OBJECT_ID(N'[dbo].[fn_Hrm_AllowedLegalEntities]', N'IF') IS NULL
    THROW 50086, N'Migration 0086 cần hàm dbo.fn_Hrm_AllowedLegalEntities (migration 20261130_0080). Hãy chạy 0080 trước.', 1;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_HrActionBatch_GetPagedList]
    @SearchTerm NVARCHAR(120) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(30) = NULL,
    @Mode NVARCHAR(30) = NULL,
    @AwaitingMyApproval BIT = 0,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    IF @AwaitingMyApproval IS NULL SET @AwaitingMyApproval = 0;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Mode = NULLIF(LTRIM(RTRIM(@Mode)), N'');

    CREATE TABLE #scopeLe ([LegalEntityId] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY);
    INSERT INTO #scopeLe ([LegalEntityId])
    SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'hrm.employee.view') s;

    CREATE TABLE #approveLe ([LegalEntityId] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY);
    INSERT INTO #approveLe ([LegalEntityId])
    SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'hrm.action.approve') s;

    -- Đợt có quyết định chờ duyệt mà người gọi duyệt được (không phải người lập quyết định)
    CREATE TABLE #approvable ([BatchId] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY);
    INSERT INTO #approvable ([BatchId])
    SELECT DISTINCT a.[BatchId]
    FROM [dbo].[Hrm_HrActions] a
    JOIN #approveLe ap ON ap.[LegalEntityId] = a.[LegalEntityId]
    WHERE a.[BatchId] IS NOT NULL
      AND a.[Status] = N'Submitted'
      AND @CurrentUserId IS NOT NULL
      AND (a.[CreatedByUserId] IS NULL OR a.[CreatedByUserId] <> @CurrentUserId);

    SELECT b.[Id]
    INTO #bf
    FROM [dbo].[Hrm_HrActionBatches] b
    WHERE (@LegalEntityId IS NULL OR b.[LegalEntityId] = @LegalEntityId)
      AND (@Status IS NULL OR b.[Status] = @Status)
      AND (@Mode IS NULL OR b.[Mode] = @Mode)
      AND (@AwaitingMyApproval = 0 OR EXISTS (SELECT 1 FROM #approvable x WHERE x.[BatchId] = b.[Id]))
      AND (
          b.[LegalEntityId] IN (SELECT sc.[LegalEntityId] FROM #scopeLe sc)
          OR (b.[LegalEntityId] IS NULL AND EXISTS (
                  SELECT 1 FROM [dbo].[Hrm_HrActions] ba
                  JOIN #scopeLe sc ON sc.[LegalEntityId] = ba.[LegalEntityId]
                  WHERE ba.[BatchId] = b.[Id]))
      )
      AND (
          @SearchTerm IS NULL
          OR b.[BatchCode] LIKE N'%' + @SearchTerm + N'%'
          OR b.[Title] LIKE N'%' + @SearchTerm + N'%'
          OR b.[CollectiveDecisionNumber] LIKE N'%' + @SearchTerm + N'%'
      );

    SELECT @TotalCount = COUNT(1) FROM #bf;

    SELECT
        b.[Id],
        b.[BatchCode],
        b.[Title],
        b.[LegalEntityId],
        COALESCE(le.[Name], N'Đa pháp nhân') AS [LegalEntityName],
        b.[DecisionTypeId],
        dt.[Name] AS [DecisionTypeName],
        dt.[Icon] AS [DecisionTypeIcon],
        b.[SystemAction],
        b.[Mode],
        b.[NumberingMode],
        b.[CollectiveDecisionNumber],
        b.[EffectiveDate],
        b.[Status],
        b.[TotalRequested],
        b.[CreatedActionCount],
        (SELECT COUNT(1) FROM [dbo].[Hrm_HrActions] a WHERE a.[BatchId] = b.[Id] AND a.[Status] = N'Applied') AS [AppliedCount],
        (SELECT COUNT(1) FROM [dbo].[Hrm_HrActions] a WHERE a.[BatchId] = b.[Id] AND a.[Status] = N'Submitted') AS [PendingCount],
        (SELECT COUNT(1) FROM [dbo].[Hrm_HrActions] a WHERE a.[BatchId] = b.[Id] AND a.[Status] = N'Rejected') AS [RejectedCount],
        (SELECT COUNT(1) FROM [dbo].[Hrm_HrActions] a WHERE a.[BatchId] = b.[Id] AND a.[Status] IN (N'Cancelled', N'Reverted')) AS [CancelledCount],
        b.[FailedCount],
        b.[EstimatedPayrollDelta],
        b.[Notes],
        sou.[Name] AS [SourceOrgUnitName],
        tou.[Name] AS [TargetOrgUnitName],
        b.[CreatedByUserId],
        cu.[FullName] AS [CreatedByName],
        b.[CreatedAtUtc],
        b.[RowVersion],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM #approvable x WHERE x.[BatchId] = b.[Id]) THEN 1 ELSE 0 END AS BIT) AS [CanApprove]
    FROM #bf f
    JOIN [dbo].[Hrm_HrActionBatches] b ON b.[Id] = f.[Id]
    JOIN [dbo].[Hrm_DecisionTypes] dt ON dt.[Id] = b.[DecisionTypeId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = b.[LegalEntityId]
    LEFT JOIN [dbo].[Org_Units] sou ON sou.[Id] = b.[SourceOrgUnitId]
    LEFT JOIN [dbo].[Org_Units] tou ON tou.[Id] = b.[TargetOrgUnitId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = b.[CreatedByUserId]
    ORDER BY b.[CreatedAtUtc] DESC
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

PRINT '--- Migration 20261201_0086 completed ---';
GO
