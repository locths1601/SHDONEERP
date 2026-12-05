-- ============================================================================
-- Migration: 20261129_0076_HrmWorkHistoryAndBulkActionBatches.sql
-- Mục tiêu (Phương án 3):
--   1. Bảng Hrm_HrActionBatches: Đợt biến động hàng loạt / Tái cơ cấu / Excel Matrix
--      & hỗ trợ 1 Số Quyết định tập thể kèm Phụ lục danh sách nhân sự.
--   2. Mở rộng Hrm_HrActions (BatchId, IsCollectiveNumber) & cập nhật index
--      UX_Hrm_HrActions_DecisionNumber cho phép nhiều nhân sự dùng chung 1 Số QĐ tập thể.
--   3. Stored Procedures chuẩn Rule 15 cho màn hình Quá trình công tác tập trung
--      (sp_Hrm_WorkAssignment_GetEnterprisePagedList, sp_Hrm_WorkAssignment_GetEnterpriseSummary,
--       sp_Hrm_HrActionBatch_GetPagedList, sp_Hrm_HrActionBatch_GetById).
--   4. Bổ sung quyền hrm.action.import & hrm.action.export (Rule 40).
-- ============================================================================

SET XACT_ABORT ON;
GO

-- ============================================================================
-- 1. BẢNG Hrm_HrActionBatches
-- ============================================================================
IF OBJECT_ID('dbo.Hrm_HrActionBatches', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_HrActionBatches] (
        [Id] UNIQUEIDENTIFIER NOT NULL,
        [BatchCode] NVARCHAR(40) NOT NULL,
        [Title] NVARCHAR(300) NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [DecisionTypeId] UNIQUEIDENTIFIER NOT NULL,
        [SystemAction] NVARCHAR(40) NOT NULL,
        [Mode] NVARCHAR(30) NOT NULL,                -- BulkSelection | OrgRestructuring | ExcelMatrix
        [NumberingMode] NVARCHAR(20) NOT NULL,       -- PerAction | Collective
        [CollectiveDecisionNumber] NVARCHAR(50) NULL,
        [EffectiveDate] DATE NOT NULL,
        [Notes] NVARCHAR(1000) NULL,
        [SourceOrgUnitId] UNIQUEIDENTIFIER NULL,
        [TargetOrgUnitId] UNIQUEIDENTIFIER NULL,
        [TargetOrgUnitPositionId] UNIQUEIDENTIFIER NULL,
        [TargetManagerEmployeeId] UNIQUEIDENTIFIER NULL,
        [Status] NVARCHAR(30) NOT NULL,              -- Submitted | Applied | PartiallyApplied | Cancelled | Rejected
        [TotalRequested] INT NOT NULL CONSTRAINT DF_Hrm_HrActionBatches_TotalRequested DEFAULT 0,
        [CreatedActionCount] INT NOT NULL CONSTRAINT DF_Hrm_HrActionBatches_CreatedActionCount DEFAULT 0,
        [AppliedCount] INT NOT NULL CONSTRAINT DF_Hrm_HrActionBatches_AppliedCount DEFAULT 0,
        [FailedCount] INT NOT NULL CONSTRAINT DF_Hrm_HrActionBatches_FailedCount DEFAULT 0,
        [EstimatedPayrollDelta] DECIMAL(18, 2) NULL,
        [CreatedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT DF_Hrm_HrActionBatches_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2(7) NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_HrActionBatches] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_HrActionBatches_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [FK_Hrm_HrActionBatches_DecisionType] FOREIGN KEY ([DecisionTypeId]) REFERENCES [dbo].[Hrm_DecisionTypes] ([Id]),
        CONSTRAINT [CK_Hrm_HrActionBatches_Mode] CHECK ([Mode] IN ('BulkSelection', 'OrgRestructuring', 'ExcelMatrix')),
        CONSTRAINT [CK_Hrm_HrActionBatches_NumberingMode] CHECK ([NumberingMode] IN ('PerAction', 'Collective')),
        CONSTRAINT [CK_Hrm_HrActionBatches_Status] CHECK ([Status] IN ('Submitted', 'Applied', 'PartiallyApplied', 'Cancelled', 'Rejected'))
    );

    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_HrActionBatches_Code]
        ON [dbo].[Hrm_HrActionBatches] ([BatchCode]);

    CREATE NONCLUSTERED INDEX [IX_Hrm_HrActionBatches_CreatedAt]
        ON [dbo].[Hrm_HrActionBatches] ([CreatedAtUtc] DESC, [Status]);

    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_HrActionBatches_CollectiveNumber]
        ON [dbo].[Hrm_HrActionBatches] ([LegalEntityId], [CollectiveDecisionNumber])
        WHERE [LegalEntityId] IS NOT NULL AND [CollectiveDecisionNumber] IS NOT NULL AND [Status] <> 'Cancelled';
END;
GO

-- ============================================================================
-- 2. MỞ RỘNG BẢNG Hrm_HrActions
-- ============================================================================
IF COL_LENGTH('dbo.Hrm_HrActions', 'BatchId') IS NULL
BEGIN
    ALTER TABLE [dbo].[Hrm_HrActions] ADD [BatchId] UNIQUEIDENTIFIER NULL;
END;
GO

IF COL_LENGTH('dbo.Hrm_HrActions', 'IsCollectiveNumber') IS NULL
BEGIN
    ALTER TABLE [dbo].[Hrm_HrActions] ADD [IsCollectiveNumber] BIT NOT NULL CONSTRAINT [DF_Hrm_HrActions_IsCollectiveNumber] DEFAULT 0;
END;
GO

IF OBJECT_ID('dbo.FK_Hrm_HrActions_Batch', 'F') IS NULL
BEGIN
    ALTER TABLE [dbo].[Hrm_HrActions]
        ADD CONSTRAINT [FK_Hrm_HrActions_Batch] FOREIGN KEY ([BatchId]) REFERENCES [dbo].[Hrm_HrActionBatches] ([Id]);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Hrm_HrActions_BatchId' AND object_id = OBJECT_ID('dbo.Hrm_HrActions'))
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Hrm_HrActions_BatchId]
        ON [dbo].[Hrm_HrActions] ([BatchId])
        WHERE [BatchId] IS NOT NULL;
END;
GO

-- Cập nhật UX_Hrm_HrActions_DecisionNumber: vẫn chống trùng số QĐ cá nhân, nhưng cho phép nhiều người dùng chung 1 Số QĐ tập thể (IsCollectiveNumber = 1)
IF EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'UX_Hrm_HrActions_DecisionNumber'
      AND object_id = OBJECT_ID('dbo.Hrm_HrActions')
      AND ISNULL(filter_definition, N'') NOT LIKE N'%IsCollectiveNumber%'
)
BEGIN
    DROP INDEX [UX_Hrm_HrActions_DecisionNumber] ON [dbo].[Hrm_HrActions];
    CREATE UNIQUE NONCLUSTERED INDEX [UX_Hrm_HrActions_DecisionNumber]
        ON [dbo].[Hrm_HrActions] ([LegalEntityId], [DecisionNumber])
        WHERE [DecisionNumber] IS NOT NULL AND [IsCollectiveNumber] = 0 AND [Status] IN ('Submitted', 'Applied');
END;
GO

-- ============================================================================
-- 3. STORED PROCEDURES ĐỌC (Rule 15)
-- ============================================================================

-- 3.1. Danh sách Quá trình công tác toàn công ty (phân trang + lọc sâu)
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

    SELECT wa.[Id]
    INTO #filtered
    FROM [dbo].[Hrm_WorkAssignments] wa
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = wa.[EmployeeId]
    JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    JOIN [dbo].[Hrm_Employments] emp ON emp.[Id] = wa.[EmploymentId]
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

-- 3.2. KPI Strip Summary cho màn Quá trình công tác
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_WorkAssignment_GetEnterpriseSummary]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST(SYSUTCDATETIME() AS DATE);
    DECLARE @MonthStart DATE = DATEFROMPARTS(YEAR(@Today), MONTH(@Today), 1);

    SELECT
        (SELECT COUNT(1)
         FROM [dbo].[Hrm_WorkAssignments] wa
         JOIN [dbo].[Hrm_Employees] e ON e.[Id] = wa.[EmployeeId]
         JOIN [dbo].[Hrm_Employments] emp ON emp.[Id] = wa.[EmploymentId]
         WHERE e.[IsDeleted] = 0
           AND (@LegalEntityId IS NULL OR emp.[LegalEntityId] = @LegalEntityId)
           AND (@OrgUnitId IS NULL OR wa.[OrgUnitId] = @OrgUnitId)
           AND wa.[EffectiveFrom] <= @Today AND (wa.[EffectiveTo] IS NULL OR wa.[EffectiveTo] >= @Today)
           AND wa.[IsPrimary] = 1) AS [ActivePrimaryAssignments],
        (SELECT COUNT(1)
         FROM [dbo].[Hrm_WorkAssignments] wa
         JOIN [dbo].[Hrm_Employees] e ON e.[Id] = wa.[EmployeeId]
         JOIN [dbo].[Hrm_Employments] emp ON emp.[Id] = wa.[EmploymentId]
         WHERE e.[IsDeleted] = 0
           AND (@LegalEntityId IS NULL OR emp.[LegalEntityId] = @LegalEntityId)
           AND (@OrgUnitId IS NULL OR wa.[OrgUnitId] = @OrgUnitId)
           AND wa.[EffectiveFrom] <= @Today AND (wa.[EffectiveTo] IS NULL OR wa.[EffectiveTo] >= @Today)
           AND wa.[IsPrimary] = 0) AS [ActiveConcurrentAssignments],
        (SELECT COUNT(1)
         FROM [dbo].[Hrm_HrActions] a
         WHERE a.[Status] = N'Applied'
           AND a.[EffectiveDate] >= @MonthStart
           AND (@LegalEntityId IS NULL OR a.[LegalEntityId] = @LegalEntityId)) AS [AppliedActionsThisMonth],
        (SELECT COUNT(1)
         FROM [dbo].[Hrm_HrActions] a
         WHERE a.[Status] = N'Submitted'
           AND (@LegalEntityId IS NULL OR a.[LegalEntityId] = @LegalEntityId)) AS [PendingActions],
        (SELECT COUNT(1)
         FROM [dbo].[Hrm_HrActionBatches] b
         WHERE (@LegalEntityId IS NULL OR b.[LegalEntityId] = @LegalEntityId)
           AND b.[Status] IN (N'Submitted', N'PartiallyApplied')) AS [OpenBatches];
END;
GO

-- 3.3. Danh sách Đợt biến động hàng loạt (phân trang)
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

    SELECT b.[Id]
    INTO #bf
    FROM [dbo].[Hrm_HrActionBatches] b
    WHERE (@LegalEntityId IS NULL OR b.[LegalEntityId] = @LegalEntityId)
      AND (@Status IS NULL OR b.[Status] = @Status)
      AND (@Mode IS NULL OR b.[Mode] = @Mode)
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

-- 3.4. Chi tiết Đợt biến động + Danh sách phụ lục các nhân sự trong đợt
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_HrActionBatch_GetById]
    @BatchId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    -- Result set 1: Batch Header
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
    FROM [dbo].[Hrm_HrActionBatches] b
    JOIN [dbo].[Hrm_DecisionTypes] dt ON dt.[Id] = b.[DecisionTypeId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = b.[LegalEntityId]
    LEFT JOIN [dbo].[Org_Units] sou ON sou.[Id] = b.[SourceOrgUnitId]
    LEFT JOIN [dbo].[Org_Units] tou ON tou.[Id] = b.[TargetOrgUnitId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = b.[CreatedByUserId]
    WHERE b.[Id] = @BatchId;

    -- Result set 2: Danh sách các quyết định con / Phụ lục danh sách nhân sự
    SELECT
        a.[Id],
        a.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        a.[EmployeeId],
        e.[EmployeeCode],
        LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
        e.[Department] AS [CurrentDepartment],
        e.[JobTitle] AS [CurrentPosition],
        a.[EffectiveDate],
        a.[DecisionNumber],
        a.[IsCollectiveNumber],
        a.[Status],
        a.[Summary],
        a.[Notes],
        a.[BeforeJson],
        a.[PayloadJson],
        a.[CreatedByUserId],
        a.[DecidedByUserId],
        du.[FullName] AS [DecidedByName],
        a.[DecidedAtUtc],
        a.[DecisionComment],
        a.[AppliedAtUtc],
        a.[CancelReason],
        a.[RowVersion]
    FROM [dbo].[Hrm_HrActions] a
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = a.[EmployeeId]
    JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = a.[LegalEntityId]
    LEFT JOIN [dbo].[Identity_Users] du ON du.[Id] = a.[DecidedByUserId]
    WHERE a.[BatchId] = @BatchId
    ORDER BY e.[EmployeeCode], LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName])));
END;
GO

-- ============================================================================
-- 4. QUYỀN ĐỘC LẬP .import & .export CHO BIẾN ĐỘNG NHÂN SỰ (Rule 40)
-- ============================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('hrm.action.import', N'Nhập Excel biến động nhân sự', 'HRM', N'Tải lên và kiểm tra file Excel ma trận biến động hàng loạt'),
    ('hrm.action.export', N'Xuất Excel quá trình công tác', 'HRM', N'Xuất danh sách quá trình công tác, mẫu Excel ma trận và phụ lục quyết định tập thể')
) AS source ([Code], [Name], [Module], [Description])
ON target.[Code] = source.[Code]
WHEN MATCHED THEN
    UPDATE SET [Name] = source.[Name], [Module] = source.[Module], [Description] = source.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), source.[Code], source.[Name], source.[Module], source.[Description], SYSUTCDATETIME());
GO

DECLARE @AdminGroupId UNIQUEIDENTIFIER = (SELECT TOP 1 [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS');
IF @AdminGroupId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] IN ('hrm.action.import', 'hrm.action.export')
      AND NOT EXISTS (
          SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp
          WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]
      );
END;
GO
