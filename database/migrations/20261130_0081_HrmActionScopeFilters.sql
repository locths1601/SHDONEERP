-- =========================================================================
-- MIGRATION: 20261130_0081_HrmActionScopeFilters.sql
-- Module: HRM — P0 bảo mật: phạm vi pháp nhân cho Quá trình công tác & Đợt biến động hàng loạt
-- Mô tả:
--   Các SP đọc của migration 0076 khai báo @CurrentUserId nhưng KHÔNG dùng => khi client không chọn
--   pháp nhân (LegalEntityId = NULL) SP trả dữ liệu toàn hệ thống (đọc chéo pháp nhân).
--   Migration này CREATE OR ALTER lại (thân sao chép từ 0076, chữ ký tham số GIỮ NGUYÊN) và thêm lọc
--   theo membership của @CurrentUserId với mã quyền hrm.employee.view, dùng lại hàm
--   [dbo].[fn_Hrm_AllowedLegalEntities] (migration 0080; cùng ngữ nghĩa PermissionResolver.HasPermissionAsync).
--     1. sp_Hrm_WorkAssignment_GetEnterprisePagedList
--     2. sp_Hrm_WorkAssignment_GetEnterpriseSummary
--     3. sp_Hrm_HrActionBatch_GetPagedList
--        (lô đa pháp nhân — LegalEntityId NULL — chỉ hiện khi có ít nhất một quyết định thuộc pháp nhân được phép).
--   Fail closed: @CurrentUserId NULL / user không active / không có grant => tập pháp nhân rỗng => 0 dòng, TotalCount 0.
--   Không thêm quyền mới: hrm.action.import / hrm.action.export đã seed ở 0076.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL, không đổi schema bảng.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261130_0081: HRM action / work-history legal-entity scope ---';
GO

IF OBJECT_ID(N'[dbo].[fn_Hrm_AllowedLegalEntities]', N'IF') IS NULL
    THROW 50081, N'Migration 0081 cần hàm dbo.fn_Hrm_AllowedLegalEntities (migration 20261130_0080). Hãy chạy 0080 trước.', 1;
GO

-- =========================================================================
-- 1. Danh sách Quá trình công tác toàn công ty (thân từ 0076 + lọc phạm vi)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_WorkAssignment_GetEnterprisePagedList]
    @SearchTerm NVARCHAR(120) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @PositionId UNIQUEIDENTIFIER = NULL,
    @SystemAction NVARCHAR(40) = NULL,
    @AssignmentScope NVARCHAR(20) = N'All',   -- All | Primary | Concurrent
    @Validity NVARCHAR(20) = N'All',          -- All | Active | Upcoming | Ended
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @BatchId UNIQUEIDENTIFIER = NULL,
    @SortBy NVARCHAR(50) = N'EffectiveFrom',
    @SortOrder NVARCHAR(10) = N'DESC',
    @PageNumber INT = 1,
    @PageSize INT = 25,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 200 SET @PageSize = 200;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    DECLARE @Today DATE = CAST(SYSUTCDATETIME() AS DATE);
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @SystemAction = NULLIF(LTRIM(RTRIM(@SystemAction)), N'');
    SET @AssignmentScope = COALESCE(NULLIF(LTRIM(RTRIM(@AssignmentScope)), N''), N'All');
    SET @Validity = COALESCE(NULLIF(LTRIM(RTRIM(@Validity)), N''), N'All');

    DECLARE @nName NVARCHAR(400) = CASE WHEN @SearchTerm IS NULL THEN NULL ELSE [dbo].[fn_Party_NormalizeName](@SearchTerm) END;

    -- Phạm vi pháp nhân được xem (fail closed khi @CurrentUserId NULL)
    CREATE TABLE #scopeLe ([LegalEntityId] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY);
    INSERT INTO #scopeLe ([LegalEntityId])
    SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'hrm.employee.view') s;

    SELECT wa.[Id]
    INTO #filtered
    FROM [dbo].[Hrm_WorkAssignments] wa
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = wa.[EmployeeId]
    JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    JOIN [dbo].[Hrm_Employments] emp ON emp.[Id] = wa.[EmploymentId]
    JOIN #scopeLe sc ON sc.[LegalEntityId] = emp.[LegalEntityId]
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = wa.[OrgUnitId]
    LEFT JOIN [dbo].[Hrm_HrActions] a ON a.[Id] = wa.[HrActionId]
    LEFT JOIN [dbo].[Hrm_DecisionTypes] dt ON dt.[Id] = a.[DecisionTypeId]
    WHERE e.[IsDeleted] = 0
      AND (@LegalEntityId IS NULL OR emp.[LegalEntityId] = @LegalEntityId)
      AND (@OrgUnitId IS NULL OR wa.[OrgUnitId] = @OrgUnitId)
      AND (@PositionId IS NULL OR wa.[PositionId] = @PositionId)
      AND (@BatchId IS NULL OR a.[BatchId] = @BatchId)
      AND (@SystemAction IS NULL OR a.[SystemAction] = @SystemAction)
      AND (@AssignmentScope = N'All'
           OR (@AssignmentScope = N'Primary' AND wa.[IsPrimary] = 1)
           OR (@AssignmentScope = N'Concurrent' AND wa.[IsPrimary] = 0))
      AND (@Validity = N'All'
           OR (@Validity = N'Active' AND wa.[EffectiveFrom] <= @Today AND (wa.[EffectiveTo] IS NULL OR wa.[EffectiveTo] >= @Today))
           OR (@Validity = N'Upcoming' AND wa.[EffectiveFrom] > @Today)
           OR (@Validity = N'Ended' AND wa.[EffectiveTo] IS NOT NULL AND wa.[EffectiveTo] < @Today))
      AND (@FromDate IS NULL OR wa.[EffectiveFrom] >= @FromDate)
      AND (@ToDate IS NULL OR wa.[EffectiveFrom] <= @ToDate)
      AND (
          @SearchTerm IS NULL
          OR e.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%'
          OR (@nName IS NOT NULL AND pp.[NormalizedFullName] LIKE N'%' + @nName + N'%')
          OR wa.[DepartmentName] LIKE N'%' + @SearchTerm + N'%'
          OR ou.[Name] LIKE N'%' + @SearchTerm + N'%'
          OR wa.[PositionTitle] LIKE N'%' + @SearchTerm + N'%'
          OR a.[DecisionNumber] LIKE N'%' + @SearchTerm + N'%'
          OR dt.[Name] LIKE N'%' + @SearchTerm + N'%'
      );

    SELECT @TotalCount = COUNT(1) FROM #filtered;

    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(@SortOrder) = N'ASC' THEN N'ASC' ELSE N'DESC' END;

    SELECT
        wa.[Id],
        wa.[EmploymentId],
        wa.[EmployeeId],
        e.[EmployeeCode],
        LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
        e.[Status] AS [EmployeeStatus],
        emp.[LegalEntityId],
        le.[Code] AS [LegalEntityCode],
        le.[Name] AS [LegalEntityName],
        wa.[OrgUnitId],
        COALESCE(ou.[Name], wa.[DepartmentName]) AS [OrgUnitName],
        wa.[BusinessUnitId],
        bu.[Name] AS [BusinessUnitName],
        wa.[BranchId],
        br.[Name] AS [BranchName],
        wa.[PositionId],
        wa.[PositionTitle],
        wa.[JobId],
        j.[Name] AS [JobName],
        wa.[JobGradeId] AS [GradeId],
        COALESCE(g.[Name], wa.[JobGrade]) AS [GradeName],
        wa.[ReportingManagerEmployeeId],
        me.[EmployeeCode] AS [ReportingManagerCode],
        LTRIM(RTRIM(CONCAT(mp.[LastName], N' ', mp.[FirstName]))) AS [ReportingManagerName],
        wa.[IsPrimary],
        wa.[EffectiveFrom],
        wa.[EffectiveTo],
        CASE
            WHEN wa.[EffectiveFrom] > @Today THEN N'Upcoming'
            WHEN wa.[EffectiveTo] IS NOT NULL AND wa.[EffectiveTo] < @Today THEN N'Ended'
            ELSE N'Active'
        END AS [ValidityStatus],
        DATEDIFF(DAY, wa.[EffectiveFrom], COALESCE(wa.[EffectiveTo], @Today)) + 1 AS [DurationDays],
        wa.[ChangeReason],
        wa.[HrActionId],
        a.[DecisionTypeId],
        dt.[Name] AS [DecisionTypeName],
        dt.[Icon] AS [DecisionTypeIcon],
        a.[SystemAction],
        a.[DecisionNumber],
        a.[IsCollectiveNumber],
        a.[Status] AS [HrActionStatus],
        a.[Summary] AS [HrActionSummary],
        a.[BatchId],
        b.[BatchCode],
        b.[Title] AS [BatchTitle],
        CAST(CASE WHEN EXISTS (
            SELECT 1 FROM [dbo].[Hrm_HrActions] pa
            WHERE pa.[EmploymentId] = wa.[EmploymentId] AND pa.[Status] = N'Submitted'
        ) THEN 1 ELSE 0 END AS BIT) AS [HasPendingAction],
        wa.[CreatedAtUtc]
    FROM #filtered f
    JOIN [dbo].[Hrm_WorkAssignments] wa ON wa.[Id] = f.[Id]
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = wa.[EmployeeId]
    JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    JOIN [dbo].[Hrm_Employments] emp ON emp.[Id] = wa.[EmploymentId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = emp.[LegalEntityId]
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = wa.[OrgUnitId]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = wa.[BusinessUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = wa.[BranchId]
    LEFT JOIN [dbo].[Hrm_Jobs] j ON j.[Id] = wa.[JobId]
    LEFT JOIN [dbo].[Hrm_Grades] g ON g.[Id] = wa.[JobGradeId]
    LEFT JOIN [dbo].[Hrm_Employees] me ON me.[Id] = wa.[ReportingManagerEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] mp ON mp.[PartyId] = me.[PartyId]
    LEFT JOIN [dbo].[Hrm_HrActions] a ON a.[Id] = wa.[HrActionId]
    LEFT JOIN [dbo].[Hrm_DecisionTypes] dt ON dt.[Id] = a.[DecisionTypeId]
    LEFT JOIN [dbo].[Hrm_HrActionBatches] b ON b.[Id] = a.[BatchId]
    ORDER BY
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) END ASC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) END DESC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN e.[EmployeeCode] END ASC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN e.[EmployeeCode] END DESC,
        CASE WHEN @SortBy = N'OrgUnitName' AND @Dir = N'ASC' THEN COALESCE(ou.[Name], wa.[DepartmentName]) END ASC,
        CASE WHEN @SortBy = N'OrgUnitName' AND @Dir = N'DESC' THEN COALESCE(ou.[Name], wa.[DepartmentName]) END DESC,
        CASE WHEN @SortBy = N'PositionTitle' AND @Dir = N'ASC' THEN wa.[PositionTitle] END ASC,
        CASE WHEN @SortBy = N'PositionTitle' AND @Dir = N'DESC' THEN wa.[PositionTitle] END DESC,
        CASE WHEN @SortBy = N'EffectiveTo' AND @Dir = N'ASC' THEN wa.[EffectiveTo] END ASC,
        CASE WHEN @SortBy = N'EffectiveTo' AND @Dir = N'DESC' THEN wa.[EffectiveTo] END DESC,
        CASE WHEN (@SortBy IS NULL OR @SortBy = N'EffectiveFrom') AND @Dir = N'ASC' THEN wa.[EffectiveFrom] END ASC,
        CASE WHEN (@SortBy IS NULL OR @SortBy = N'EffectiveFrom') AND @Dir = N'DESC' THEN wa.[EffectiveFrom] END DESC,
        wa.[IsPrimary] DESC,
        wa.[CreatedAtUtc] DESC
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- =========================================================================
-- 2. KPI Strip Summary (thân từ 0076 + lọc phạm vi cho cả 5 chỉ số)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_WorkAssignment_GetEnterpriseSummary]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST(SYSUTCDATETIME() AS DATE);
    DECLARE @MonthStart DATE = DATEFROMPARTS(YEAR(@Today), MONTH(@Today), 1);

    CREATE TABLE #scopeLe ([LegalEntityId] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY);
    INSERT INTO #scopeLe ([LegalEntityId])
    SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'hrm.employee.view') s;

    SELECT
        (SELECT COUNT(1)
         FROM [dbo].[Hrm_WorkAssignments] wa
         JOIN [dbo].[Hrm_Employees] e ON e.[Id] = wa.[EmployeeId]
         JOIN [dbo].[Hrm_Employments] emp ON emp.[Id] = wa.[EmploymentId]
         JOIN #scopeLe sc ON sc.[LegalEntityId] = emp.[LegalEntityId]
         WHERE e.[IsDeleted] = 0
           AND (@LegalEntityId IS NULL OR emp.[LegalEntityId] = @LegalEntityId)
           AND (@OrgUnitId IS NULL OR wa.[OrgUnitId] = @OrgUnitId)
           AND wa.[EffectiveFrom] <= @Today AND (wa.[EffectiveTo] IS NULL OR wa.[EffectiveTo] >= @Today)
           AND wa.[IsPrimary] = 1) AS [ActivePrimaryAssignments],
        (SELECT COUNT(1)
         FROM [dbo].[Hrm_WorkAssignments] wa
         JOIN [dbo].[Hrm_Employees] e ON e.[Id] = wa.[EmployeeId]
         JOIN [dbo].[Hrm_Employments] emp ON emp.[Id] = wa.[EmploymentId]
         JOIN #scopeLe sc ON sc.[LegalEntityId] = emp.[LegalEntityId]
         WHERE e.[IsDeleted] = 0
           AND (@LegalEntityId IS NULL OR emp.[LegalEntityId] = @LegalEntityId)
           AND (@OrgUnitId IS NULL OR wa.[OrgUnitId] = @OrgUnitId)
           AND wa.[EffectiveFrom] <= @Today AND (wa.[EffectiveTo] IS NULL OR wa.[EffectiveTo] >= @Today)
           AND wa.[IsPrimary] = 0) AS [ActiveConcurrentAssignments],
        (SELECT COUNT(1)
         FROM [dbo].[Hrm_HrActions] a
         JOIN #scopeLe sc ON sc.[LegalEntityId] = a.[LegalEntityId]
         WHERE a.[Status] = N'Applied'
           AND a.[EffectiveDate] >= @MonthStart
           AND (@LegalEntityId IS NULL OR a.[LegalEntityId] = @LegalEntityId)) AS [AppliedActionsThisMonth],
        (SELECT COUNT(1)
         FROM [dbo].[Hrm_HrActions] a
         JOIN #scopeLe sc ON sc.[LegalEntityId] = a.[LegalEntityId]
         WHERE a.[Status] = N'Submitted'
           AND (@LegalEntityId IS NULL OR a.[LegalEntityId] = @LegalEntityId)) AS [PendingActions],
        (SELECT COUNT(1)
         FROM [dbo].[Hrm_HrActionBatches] b
         WHERE (@LegalEntityId IS NULL OR b.[LegalEntityId] = @LegalEntityId)
           AND b.[Status] IN (N'Submitted', N'PartiallyApplied')
           AND (
               b.[LegalEntityId] IN (SELECT sc.[LegalEntityId] FROM #scopeLe sc)
               OR (b.[LegalEntityId] IS NULL AND EXISTS (
                       SELECT 1 FROM [dbo].[Hrm_HrActions] ba
                       JOIN #scopeLe sc ON sc.[LegalEntityId] = ba.[LegalEntityId]
                       WHERE ba.[BatchId] = b.[Id]))
           )) AS [OpenBatches];
END;
GO

-- =========================================================================
-- 3. Danh sách Đợt biến động hàng loạt (thân từ 0076 + lọc phạm vi)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_HrActionBatch_GetPagedList]
    @SearchTerm NVARCHAR(120) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(30) = NULL,
    @Mode NVARCHAR(30) = NULL,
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

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Mode = NULLIF(LTRIM(RTRIM(@Mode)), N'');

    CREATE TABLE #scopeLe ([LegalEntityId] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY);
    INSERT INTO #scopeLe ([LegalEntityId])
    SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'hrm.employee.view') s;

    SELECT b.[Id]
    INTO #bf
    FROM [dbo].[Hrm_HrActionBatches] b
    WHERE (@LegalEntityId IS NULL OR b.[LegalEntityId] = @LegalEntityId)
      AND (@Status IS NULL OR b.[Status] = @Status)
      AND (@Mode IS NULL OR b.[Mode] = @Mode)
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
        b.[RowVersion]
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

PRINT '--- Migration 20261130_0081 completed ---';
GO
