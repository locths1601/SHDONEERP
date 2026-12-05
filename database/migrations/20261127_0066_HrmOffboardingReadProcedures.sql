-- =========================================================================
-- MIGRATION: 20261127_0066_HrmOffboardingReadProcedures.sql
-- Module: HRM E5 — Read-side Stored Procedures (Rule 15: mọi API GET nghiệp vụ đọc qua SP)
-- Mô tả:
--   Nghỉ việc:   fn_Hrm_EmploymentSnapshot, vw_Hrm_OffboardingCaseList, sp_Hrm_Offboarding_GetPagedList / _GetById /
--                _GetInbox / _GetMyContext, sp_Hrm_TerminationReason_GetOptions, sp_Hrm_ApprovalChain_GetEffective
--   Phỏng vấn:   vw_Hrm_ExitInterviewList, sp_Hrm_ExitInterview_GetPagedList / _GetById / _GetByEmployeeUser / _GetReport,
--                sp_Hrm_ExitInterviewTemplate_GetList, sp_Hrm_ExitInterviewMetric_GetList, sp_Hrm_ExitInterview_GetChoiceCatalogs
-- Phạm vi dữ liệu: tầng Application tính danh sách pháp nhân người dùng có quyền (IPermissionResolver) và truyền
--   @ScopeAll / @ScopeLegalEntityIds (chuỗi id cách dấu phẩy). Fail-closed: @CurrentUserId NULL, tài khoản bị khóa
--   hoặc phạm vi rỗng → không trả dòng nào.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL (sắp xếp theo whitelist bằng CASE).
-- Phụ thuộc: 20261126_0063 (nghỉ việc), 20261127_0065 (phỏng vấn nghỉ việc).
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
PRINT '--- Migration 20261127_0066: HRM E5 read procedures ---';
GO

-- =========================================================================
-- Thông tin nhân sự tại một quan hệ lao động (vị trí / phòng ban theo phân công, quản lý, HĐ hiện hành)
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Hrm_EmploymentSnapshot] (@EmploymentId UNIQUEIDENTIFIER, @AsOf DATE)
RETURNS TABLE
AS
RETURN
    SELECT
        m.[Id] AS [EmploymentId], m.[EmployeeId], m.[LegalEntityId], m.[StartDate] AS [JoinedDate],
        e.[EmployeeCode], e.[UserId] AS [EmployeeUserId],
        COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(p.[LastName], N' ', p.[FirstName]))), N''), e.[EmployeeCode]) AS [EmployeeName],
        COALESCE(wa.[PositionTitle], e.[JobTitle]) AS [PositionName],
        COALESCE(wa.[DepartmentName], e.[Department]) AS [Department],
        ISNULL(le.[Name], N'') AS [LegalEntityName],
        CASE WHEN me.[Id] IS NULL THEN NULL
             ELSE COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(mp.[LastName], N' ', mp.[FirstName]))), N''), me.[EmployeeCode]) END AS [ManagerName],
        COALESCE(ctn.[Name], ct.[ContractType]) AS [CurrentContractTypeName],
        ct.[EffectiveTo] AS [CurrentContractTo]
    FROM [dbo].[Hrm_Employments] m
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = m.[EmployeeId]
    LEFT JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = m.[LegalEntityId]
    OUTER APPLY (
        SELECT TOP 1 w.[PositionTitle], w.[DepartmentName], w.[ReportingManagerEmployeeId]
        FROM [dbo].[Hrm_WorkAssignments] w
        WHERE w.[EmploymentId] = m.[Id] AND w.[EffectiveFrom] <= @AsOf
        ORDER BY w.[IsPrimary] DESC, w.[EffectiveFrom] DESC
    ) wa
    LEFT JOIN [dbo].[Hrm_Employees] me ON me.[Id] = COALESCE(wa.[ReportingManagerEmployeeId], e.[DirectManagerEmployeeId])
    LEFT JOIN [dbo].[Party_Persons] mp ON mp.[PartyId] = me.[PartyId]
    OUTER APPLY (
        SELECT TOP 1 c.[ContractType], c.[EffectiveTo]
        FROM [dbo].[Hrm_EmploymentContracts] c
        WHERE c.[EmploymentId] = m.[Id] AND c.[Status] NOT IN (N'Cancelled', N'Draft')
          AND c.[EffectiveFrom] <= @AsOf AND (c.[EffectiveTo] IS NULL OR c.[EffectiveTo] >= @AsOf)
        ORDER BY c.[EffectiveFrom] DESC
    ) ct
    OUTER APPLY (
        SELECT TOP 1 t.[Name]
        FROM [dbo].[Hrm_ContractTypes] t
        WHERE t.[Code] = ct.[ContractType] AND (t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = m.[LegalEntityId])
        ORDER BY CASE WHEN t.[LegalEntityId] IS NULL THEN 1 ELSE 0 END
    ) ctn
    WHERE m.[Id] = @EmploymentId;
GO

-- =========================================================================
-- Dòng danh sách hồ sơ nghỉ việc (dùng chung cho danh sách / hộp chờ duyệt / của tôi)
-- =========================================================================
CREATE OR ALTER VIEW [dbo].[vw_Hrm_OffboardingCaseList]
AS
    SELECT
        c.[Id], c.[CaseNumber], c.[EmployeeId], e.[EmployeeCode],
        COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(p.[LastName], N' ', p.[FirstName]))), N''), e.[EmployeeCode]) AS [EmployeeName],
        p.[NormalizedFullName], e.[Department], e.[JobTitle], e.[UserId] AS [EmployeeUserId],
        c.[LegalEntityId], ISNULL(le.[Name], N'') AS [LegalEntityName],
        c.[Channel], c.[Status], c.[SubmittedDate], COALESCE(c.[ApprovedLastDay], c.[RequestedLastDay]) AS [LastDay], c.[ApprovedLastDay],
        ISNULL(r.[Name], N'') AS [ReasonName],
        t.[StepName] AS [CurrentStepName], t.[ApproverDisplay] AS [CurrentApprover], t.[DueAtUtc],
        c.[CreatedAtUtc], c.[RehireEligible], c.[ExitInterviewRequired], c.[AccountLockMode],
        cu.[FullName] AS [CreatedByName],
        ei.[Status] AS [ExitInterviewStatus]
    FROM [dbo].[Hrm_OffboardingCases] c
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = c.[EmployeeId]
    LEFT JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = c.[LegalEntityId]
    LEFT JOIN [dbo].[Hrm_TerminationReasons] r ON r.[Id] = c.[TerminationReasonId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = c.[CreatedByUserId]
    LEFT JOIN [dbo].[Hrm_ExitInterviews] ei ON ei.[OffboardingCaseId] = c.[Id]
    OUTER APPLY (
        SELECT TOP 1 a.[StepName], a.[ApproverDisplay], a.[DueAtUtc]
        FROM [dbo].[Hrm_ApprovalTasks] a
        WHERE a.[ProcessCode] = N'OFFBOARDING' AND a.[EntityId] = c.[Id] AND a.[Status] = N'Pending'
        ORDER BY a.[StepNo]
    ) t;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Offboarding_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(20) = NULL,
    @Channel NVARCHAR(20) = NULL,
    @EmployeeId UNIQUEIDENTIFIER = NULL,
    @OpenOnly BIT = 0,
    @LastDayFrom DATE = NULL,
    @LastDayTo DATE = NULL,
    @SortBy NVARCHAR(50) = N'CreatedAtUtc',
    @SortOrder NVARCHAR(10) = N'DESC',
    @PageNumber INT = 1,
    @PageSize INT = 25,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @ScopeAll BIT = 0,
    @ScopeLegalEntityIds NVARCHAR(MAX) = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 200 SET @PageSize = 200;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Channel = NULLIF(LTRIM(RTRIM(@Channel)), N'');
    IF @SortBy IS NULL OR @SortBy NOT IN (N'CaseNumber', N'EmployeeName', N'LastDay', N'SubmittedDate', N'Status', N'CreatedAtUtc') SET @SortBy = N'CreatedAtUtc';
    DECLARE @Desc BIT = CASE WHEN UPPER(ISNULL(@SortOrder, N'DESC')) = N'ASC' THEN 0 ELSE 1 END;

    -- Fail-closed
    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
       OR (ISNULL(@ScopeAll, 0) = 0 AND NULLIF(@ScopeLegalEntityIds, N'') IS NULL)
    BEGIN
        SELECT TOP 0 * FROM [dbo].[vw_Hrm_OffboardingCaseList];
        RETURN;
    END;

    DECLARE @nName NVARCHAR(400) = [dbo].[fn_Party_NormalizeName](@SearchTerm);
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SELECT v.[Id]
    INTO #f
    FROM [dbo].[vw_Hrm_OffboardingCaseList] v
    WHERE (@ScopeAll = 1 OR v.[LegalEntityId] IN (SELECT TRY_CAST([value] AS UNIQUEIDENTIFIER) FROM STRING_SPLIT(@ScopeLegalEntityIds, N',')))
      AND (@LegalEntityId IS NULL OR v.[LegalEntityId] = @LegalEntityId)
      AND (@Status IS NULL OR v.[Status] = @Status)
      AND (@Channel IS NULL OR v.[Channel] = @Channel)
      AND (@EmployeeId IS NULL OR v.[EmployeeId] = @EmployeeId)
      AND (ISNULL(@OpenOnly, 0) = 0 OR v.[Status] IN (N'Draft', N'InApproval', N'Recorded'))
      AND (@LastDayFrom IS NULL OR v.[LastDay] >= @LastDayFrom)
      AND (@LastDayTo IS NULL OR v.[LastDay] <= @LastDayTo)
      AND (@SearchTerm IS NULL
           OR v.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%'
           OR v.[CaseNumber] LIKE N'%' + @SearchTerm + N'%'
           OR v.[NormalizedFullName] LIKE N'%' + @nName + N'%');

    SELECT @TotalCount = COUNT(1) FROM #f;

    SELECT v.*
    FROM [dbo].[vw_Hrm_OffboardingCaseList] v
    JOIN #f ON #f.[Id] = v.[Id]
    ORDER BY
        CASE WHEN @Desc = 0 THEN CASE @SortBy WHEN N'CaseNumber' THEN v.[CaseNumber] WHEN N'EmployeeName' THEN v.[EmployeeName] WHEN N'Status' THEN v.[Status] END END ASC,
        CASE WHEN @Desc = 1 THEN CASE @SortBy WHEN N'CaseNumber' THEN v.[CaseNumber] WHEN N'EmployeeName' THEN v.[EmployeeName] WHEN N'Status' THEN v.[Status] END END DESC,
        CASE WHEN @Desc = 0 THEN CASE @SortBy WHEN N'LastDay' THEN CAST(v.[LastDay] AS DATETIME2) WHEN N'SubmittedDate' THEN CAST(v.[SubmittedDate] AS DATETIME2) WHEN N'CreatedAtUtc' THEN v.[CreatedAtUtc] END END ASC,
        CASE WHEN @Desc = 1 THEN CASE @SortBy WHEN N'LastDay' THEN CAST(v.[LastDay] AS DATETIME2) WHEN N'SubmittedDate' THEN CAST(v.[SubmittedDate] AS DATETIME2) WHEN N'CreatedAtUtc' THEN v.[CreatedAtUtc] END END DESC,
        v.[CreatedAtUtc] DESC, v.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Offboarding_GetById]
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST(SYSUTCDATETIME() AS DATE);

    SELECT
        c.[Id], c.[CaseNumber], c.[EmployeeId], c.[EmploymentId], s.[EmployeeCode], s.[EmployeeName], s.[EmployeeUserId],
        s.[PositionName], s.[Department], c.[LegalEntityId], s.[LegalEntityName], s.[ManagerName], s.[JoinedDate],
        s.[CurrentContractTypeName], s.[CurrentContractTo],
        c.[Channel], c.[Status], c.[SubmittedDate], c.[RequestedLastDay], c.[ApprovedLastDay],
        c.[TerminationReasonId], ISNULL(r.[Name], N'') AS [ReasonName], ISNULL(g.[Name], N'') AS [ReasonGroupName], c.[ReasonNote],
        c.[RehireEligible], c.[ExitInterviewRequired], c.[ExitInterviewWaiverReason], c.[AccountLockMode], c.[AccountLockedAtUtc],
        c.[LetterFileName], c.[CurrentStepNo], cu.[FullName] AS [CreatedByName], c.[CreatedAtUtc], c.[SubmittedAtUtc],
        c.[DecisionComment], c.[CancelReason], c.[UndoJson], c.[RowVersion],
        ei.[Id] AS [ExitInterviewId], ei.[Status] AS [ExitInterviewStatus], ei.[DueDate] AS [ExitInterviewDueDate]
    FROM [dbo].[Hrm_OffboardingCases] c
    CROSS APPLY [dbo].[fn_Hrm_EmploymentSnapshot](c.[EmploymentId], @Today) s
    LEFT JOIN [dbo].[Hrm_TerminationReasons] r ON r.[Id] = c.[TerminationReasonId]
    LEFT JOIN [dbo].[Hrm_TerminationReasonGroups] g ON g.[Id] = r.[GroupId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = c.[CreatedByUserId]
    LEFT JOIN [dbo].[Hrm_ExitInterviews] ei ON ei.[OffboardingCaseId] = c.[Id]
    WHERE c.[Id] = @Id;

    SELECT
        a.[Id], a.[StepNo], a.[StepName], a.[ApproverType], a.[ApproverDisplay], a.[ApproverUserId], a.[ApproverPermission],
        a.[Status], a.[CanAdjustOutcome], a.[ActivatedAtUtc], a.[DueAtUtc], a.[DecidedByUserId], du.[FullName] AS [DecidedByName],
        a.[DecidedAtUtc], a.[Comment], a.[Note]
    FROM [dbo].[Hrm_ApprovalTasks] a
    LEFT JOIN [dbo].[Identity_Users] du ON du.[Id] = a.[DecidedByUserId]
    WHERE a.[ProcessCode] = N'OFFBOARDING' AND a.[EntityId] = @Id
    ORDER BY a.[StepNo];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Offboarding_GetInbox]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @ApprovePermission NVARCHAR(100) = N'hrm.offboarding.approve',
    @ScopeAll BIT = 0,
    @ScopeLegalEntityIds NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
    BEGIN
        SELECT TOP 0 * FROM [dbo].[vw_Hrm_OffboardingCaseList];
        RETURN;
    END;

    SELECT v.*
    FROM [dbo].[vw_Hrm_OffboardingCaseList] v
    WHERE v.[Status] = N'InApproval'
      AND (v.[EmployeeUserId] IS NULL OR v.[EmployeeUserId] <> @CurrentUserId) -- không tự duyệt đơn của mình
      AND EXISTS (
          SELECT 1 FROM [dbo].[Hrm_ApprovalTasks] a
          WHERE a.[ProcessCode] = N'OFFBOARDING' AND a.[EntityId] = v.[Id] AND a.[Status] = N'Pending'
            AND (a.[ApproverUserId] = @CurrentUserId
                 OR (a.[ApproverUserId] IS NULL AND ISNULL(a.[ApproverPermission], @ApprovePermission) = @ApprovePermission
                     AND (ISNULL(@ScopeAll, 0) = 1
                          OR a.[LegalEntityId] IN (SELECT TRY_CAST([value] AS UNIQUEIDENTIFIER) FROM STRING_SPLIT(ISNULL(@ScopeLegalEntityIds, N''), N','))))))
    ORDER BY CASE WHEN v.[DueAtUtc] IS NULL THEN 1 ELSE 0 END, v.[DueAtUtc], v.[CreatedAtUtc];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Offboarding_GetMyContext]
    @UserId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Today DATE = CAST(SYSUTCDATETIME() AS DATE);
    DECLARE @EmployeeId UNIQUEIDENTIFIER;
    SELECT TOP 1 @EmployeeId = e.[Id] FROM [dbo].[Hrm_Employees] e WHERE e.[UserId] = @UserId AND e.[IsDeleted] = 0 ORDER BY e.[CreatedAtUtc];

    SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode],
           COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(p.[LastName], N' ', p.[FirstName]))), N''), e.[EmployeeCode]) AS [EmployeeName]
    FROM [dbo].[Hrm_Employees] e
    LEFT JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    WHERE e.[Id] = @EmployeeId;

    DECLARE @EmploymentId UNIQUEIDENTIFIER;
    SELECT TOP 1 @EmploymentId = m.[Id] FROM [dbo].[Hrm_Employments] m
    WHERE m.[EmployeeId] = @EmployeeId AND m.[Status] IN (N'Active', N'Probation', N'OnLeave')
    ORDER BY m.[IsPrimary] DESC, m.[StartDate] DESC;

    SELECT s.* FROM [dbo].[fn_Hrm_EmploymentSnapshot](@EmploymentId, @Today) s WHERE @EmploymentId IS NOT NULL;

    SELECT v.* FROM [dbo].[vw_Hrm_OffboardingCaseList] v WHERE v.[EmployeeId] = @EmployeeId ORDER BY v.[CreatedAtUtc] DESC;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_TerminationReason_GetOptions]
    @LegalEntityId UNIQUEIDENTIFIER,
    @VoluntaryOnly BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SELECT r.[Id], r.[Code], r.[Name], g.[Id] AS [GroupId], g.[Name] AS [GroupName], g.[Nature],
           r.[DefaultRehireEligible], r.[RequiresExitInterview]
    FROM [dbo].[Hrm_TerminationReasons] r
    JOIN [dbo].[Hrm_TerminationReasonGroups] g ON g.[Id] = r.[GroupId]
    WHERE r.[IsActive] = 1 AND g.[IsActive] = 1
      AND (r.[LegalEntityId] IS NULL OR r.[LegalEntityId] = @LegalEntityId)
      AND (ISNULL(@VoluntaryOnly, 0) = 0 OR g.[Nature] = N'Voluntary')
    ORDER BY g.[SortOrder], r.[SortOrder], r.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_ApprovalChain_GetEffective]
    @ProcessCode NVARCHAR(40),
    @LegalEntityId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @ChainId UNIQUEIDENTIFIER;
    IF @LegalEntityId IS NOT NULL
        SELECT TOP 1 @ChainId = [Id] FROM [dbo].[Hrm_ApprovalChains] WHERE [ProcessCode] = @ProcessCode AND [LegalEntityId] = @LegalEntityId;
    IF @ChainId IS NULL
        SELECT TOP 1 @ChainId = [Id] FROM [dbo].[Hrm_ApprovalChains] WHERE [ProcessCode] = @ProcessCode AND [LegalEntityId] IS NULL;

    -- Luôn một dòng: tên pháp nhân đang xem + chuỗi tìm được (cột chuỗi NULL nếu chưa thiết lập)
    SELECT ch.[Id], @ProcessCode AS [ProcessCode], ch.[LegalEntityId], ISNULL(ch.[Name], N'') AS [Name], ISNULL(ch.[IsActive], CAST(1 AS BIT)) AS [IsActive],
           ch.[RowVersion], (SELECT [Name] FROM [dbo].[Org_LegalEntities] WHERE [Id] = @LegalEntityId) AS [LegalEntityName]
    FROM (SELECT 1 AS [One]) x
    LEFT JOIN [dbo].[Hrm_ApprovalChains] ch ON ch.[Id] = @ChainId;

    SELECT s.[StepNo], s.[Name], s.[ApproverType], s.[ApproverRefId],
           COALESCE(pt.[Name], u.[FullName]) AS [ApproverRefName],
           s.[WhenMissing], s.[SkipIfSameAsRequesterOrPrevious], s.[CanAdjustOutcome], s.[DueDays]
    FROM [dbo].[Hrm_ApprovalChainSteps] s
    LEFT JOIN [dbo].[Hrm_PositionTypes] pt ON pt.[Id] = s.[ApproverRefId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = s.[ApproverRefId]
    WHERE s.[ChainId] = @ChainId
    ORDER BY s.[StepNo];
END;
GO

-- =========================================================================
-- Phỏng vấn nghỉ việc
-- =========================================================================
CREATE OR ALTER VIEW [dbo].[vw_Hrm_ExitInterviewList]
AS
    SELECT
        ei.[Id], ei.[OffboardingCaseId], c.[CaseNumber], c.[Status] AS [CaseStatus], ei.[EmployeeId], e.[EmployeeCode],
        COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(p.[LastName], N' ', p.[FirstName]))), N''), e.[EmployeeCode]) AS [EmployeeName],
        p.[NormalizedFullName], e.[Department], e.[JobTitle], e.[UserId] AS [EmployeeUserId],
        ei.[LegalEntityId], ISNULL(le.[Name], N'') AS [LegalEntityName], ei.[TemplateName], ei.[FormVersionNo], ei.[Status], ei.[DueDate],
        COALESCE(c.[ApprovedLastDay], c.[RequestedLastDay]) AS [LastDay], ISNULL(r.[Name], N'') AS [ReasonName], g.[Name] AS [ReasonGroupName],
        ei.[ReminderCount], ei.[LastRemindedAtUtc], ei.[InvitedAtUtc], ei.[SubmittedAtUtc], ei.[ClosedAtUtc], ei.[CreatedAtUtc],
        CAST(CASE WHEN ei.[Status] = N'Pending' AND ei.[DueDate] < CAST(SYSUTCDATETIME() AS DATE) THEN 1 ELSE 0 END AS BIT) AS [IsOverdue],
        CAST(CASE WHEN e.[UserId] IS NULL THEN 0 ELSE 1 END AS BIT) AS [HasUserAccount],
        CAST(CASE WHEN eu.[IsActive] = 0 THEN 1 ELSE 0 END AS BIT) AS [AccountLocked]
    FROM [dbo].[Hrm_ExitInterviews] ei
    JOIN [dbo].[Hrm_OffboardingCases] c ON c.[Id] = ei.[OffboardingCaseId]
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = ei.[EmployeeId]
    LEFT JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Identity_Users] eu ON eu.[Id] = e.[UserId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = ei.[LegalEntityId]
    LEFT JOIN [dbo].[Hrm_TerminationReasons] r ON r.[Id] = c.[TerminationReasonId]
    LEFT JOIN [dbo].[Hrm_TerminationReasonGroups] g ON g.[Id] = r.[GroupId];
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_ExitInterview_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(20) = NULL,
    @DueFrom DATE = NULL,
    @DueTo DATE = NULL,
    @OverdueOnly BIT = 0,
    @SortBy NVARCHAR(50) = N'DueDate',
    @SortOrder NVARCHAR(10) = N'ASC',
    @PageNumber INT = 1,
    @PageSize INT = 25,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @ScopeAll BIT = 0,
    @ScopeLegalEntityIds NVARCHAR(MAX) = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 200 SET @PageSize = 200;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    IF @SortBy IS NULL OR @SortBy NOT IN (N'CaseNumber', N'EmployeeName', N'DueDate', N'LastDay', N'Status', N'SubmittedAtUtc') SET @SortBy = N'DueDate';
    DECLARE @Desc BIT = CASE WHEN UPPER(ISNULL(@SortOrder, N'ASC')) = N'DESC' THEN 1 ELSE 0 END;

    IF @CurrentUserId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
       OR (ISNULL(@ScopeAll, 0) = 0 AND NULLIF(@ScopeLegalEntityIds, N'') IS NULL)
    BEGIN
        SELECT TOP 0 * FROM [dbo].[vw_Hrm_ExitInterviewList];
        RETURN;
    END;

    DECLARE @nName NVARCHAR(400) = [dbo].[fn_Party_NormalizeName](@SearchTerm);
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SELECT v.[Id]
    INTO #f
    FROM [dbo].[vw_Hrm_ExitInterviewList] v
    WHERE (@ScopeAll = 1 OR v.[LegalEntityId] IN (SELECT TRY_CAST([value] AS UNIQUEIDENTIFIER) FROM STRING_SPLIT(@ScopeLegalEntityIds, N',')))
      AND (@LegalEntityId IS NULL OR v.[LegalEntityId] = @LegalEntityId)
      AND (@Status IS NULL OR v.[Status] = @Status)
      AND (@Status IS NOT NULL OR v.[Status] <> N'Cancelled')
      AND (@DueFrom IS NULL OR v.[DueDate] >= @DueFrom)
      AND (@DueTo IS NULL OR v.[DueDate] <= @DueTo)
      AND (ISNULL(@OverdueOnly, 0) = 0 OR v.[IsOverdue] = 1)
      AND (@SearchTerm IS NULL
           OR v.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%'
           OR v.[CaseNumber] LIKE N'%' + @SearchTerm + N'%'
           OR v.[NormalizedFullName] LIKE N'%' + @nName + N'%');

    SELECT @TotalCount = COUNT(1) FROM #f;

    SELECT v.*
    FROM [dbo].[vw_Hrm_ExitInterviewList] v
    JOIN #f ON #f.[Id] = v.[Id]
    ORDER BY
        CASE WHEN @Desc = 0 THEN CASE @SortBy WHEN N'CaseNumber' THEN v.[CaseNumber] WHEN N'EmployeeName' THEN v.[EmployeeName] WHEN N'Status' THEN v.[Status] END END ASC,
        CASE WHEN @Desc = 1 THEN CASE @SortBy WHEN N'CaseNumber' THEN v.[CaseNumber] WHEN N'EmployeeName' THEN v.[EmployeeName] WHEN N'Status' THEN v.[Status] END END DESC,
        CASE WHEN @Desc = 0 THEN CASE @SortBy WHEN N'DueDate' THEN CAST(v.[DueDate] AS DATETIME2) WHEN N'LastDay' THEN CAST(v.[LastDay] AS DATETIME2) WHEN N'SubmittedAtUtc' THEN v.[SubmittedAtUtc] END END ASC,
        CASE WHEN @Desc = 1 THEN CASE @SortBy WHEN N'DueDate' THEN CAST(v.[DueDate] AS DATETIME2) WHEN N'LastDay' THEN CAST(v.[LastDay] AS DATETIME2) WHEN N'SubmittedAtUtc' THEN v.[SubmittedAtUtc] END END DESC,
        v.[CreatedAtUtc] DESC, v.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_ExitInterview_GetById]
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SELECT v.*, ei.[TemplateId], ei.[FormCode], ei.[QuestionsJson], ei.[AnswersJson], ei.[DeclineReason], ei.[HrNote], ei.[WaiveReason],
           cb.[FullName] AS [ClosedByName], ei.[RowVersion]
    FROM [dbo].[vw_Hrm_ExitInterviewList] v
    JOIN [dbo].[Hrm_ExitInterviews] ei ON ei.[Id] = v.[Id]
    LEFT JOIN [dbo].[Identity_Users] cb ON cb.[Id] = ei.[ClosedByUserId]
    WHERE v.[Id] = @Id;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_ExitInterview_GetByEmployeeUser]
    @UserId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SELECT v.*, ei.[TemplateId], ei.[FormCode], ei.[QuestionsJson], ei.[AnswersJson], ei.[DeclineReason],
           CAST(NULL AS NVARCHAR(2000)) AS [HrNote], -- nhận xét nội bộ KHÔNG trả cho nhân viên
           CAST(NULL AS NVARCHAR(500)) AS [WaiveReason], CAST(NULL AS NVARCHAR(200)) AS [ClosedByName], ei.[RowVersion]
    FROM [dbo].[vw_Hrm_ExitInterviewList] v
    JOIN [dbo].[Hrm_ExitInterviews] ei ON ei.[Id] = v.[Id]
    WHERE v.[EmployeeUserId] = @UserId AND @UserId IS NOT NULL
    ORDER BY v.[CreatedAtUtc] DESC;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_ExitInterview_GetReport]
    @From DATE,
    @To DATE,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @ReasonGroupId UNIQUEIDENTIFIER = NULL,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @ScopeAll BIT = 0,
    @ScopeLegalEntityIds NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    CREATE TABLE #c ([Id] UNIQUEIDENTIFIER PRIMARY KEY, [ReasonId] UNIQUEIDENTIFIER, [GroupId] UNIQUEIDENTIFIER, [Nature] NVARCHAR(30),
                     [IsRegrettable] BIT, [InterviewId] UNIQUEIDENTIFIER NULL, [InterviewStatus] NVARCHAR(20) NULL);

    IF @CurrentUserId IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Id] = @CurrentUserId AND [IsActive] = 1)
       AND (ISNULL(@ScopeAll, 0) = 1 OR NULLIF(@ScopeLegalEntityIds, N'') IS NOT NULL)
        INSERT INTO #c
        SELECT c.[Id], r.[Id], g.[Id], g.[Nature], r.[IsRegrettable], ei.[Id], ei.[Status]
        FROM [dbo].[Hrm_OffboardingCases] c
        JOIN [dbo].[Hrm_TerminationReasons] r ON r.[Id] = c.[TerminationReasonId]
        JOIN [dbo].[Hrm_TerminationReasonGroups] g ON g.[Id] = r.[GroupId]
        LEFT JOIN [dbo].[Hrm_ExitInterviews] ei ON ei.[OffboardingCaseId] = c.[Id]
        WHERE c.[Status] IN (N'Recorded', N'Left', N'Closed')
          AND COALESCE(c.[ApprovedLastDay], c.[RequestedLastDay]) BETWEEN @From AND @To
          AND (@ScopeAll = 1 OR c.[LegalEntityId] IN (SELECT TRY_CAST([value] AS UNIQUEIDENTIFIER) FROM STRING_SPLIT(@ScopeLegalEntityIds, N',')))
          AND (@LegalEntityId IS NULL OR c.[LegalEntityId] = @LegalEntityId)
          AND (@ReasonGroupId IS NULL OR g.[Id] = @ReasonGroupId);

    -- 1. Tổng quan
    SELECT
        COUNT(1) AS [LeftCount],
        ISNULL(SUM(CASE WHEN [Nature] = N'Voluntary' THEN 1 ELSE 0 END), 0) AS [VoluntaryCount],
        ISNULL(SUM(CASE WHEN [IsRegrettable] = 1 THEN 1 ELSE 0 END), 0) AS [RegrettableCount],
        ISNULL(SUM(CASE WHEN [InterviewId] IS NOT NULL AND [InterviewStatus] <> N'Cancelled' THEN 1 ELSE 0 END), 0) AS [InterviewRequired],
        ISNULL(SUM(CASE WHEN [InterviewStatus] IN (N'Submitted', N'Completed') THEN 1 ELSE 0 END), 0) AS [InterviewAnswered],
        ISNULL(SUM(CASE WHEN [InterviewStatus] = N'Declined' THEN 1 ELSE 0 END), 0) AS [InterviewDeclined],
        ISNULL(SUM(CASE WHEN [InterviewStatus] = N'Waived' THEN 1 ELSE 0 END), 0) AS [InterviewWaived],
        ISNULL(SUM(CASE WHEN [InterviewStatus] = N'Pending' THEN 1 ELSE 0 END), 0) AS [InterviewOpen]
    FROM #c;

    -- 2. Lý do nghỉ việc (danh mục HR)
    SELECT r.[Code], r.[Name] AS [Label], COUNT(1) AS [Count]
    FROM #c JOIN [dbo].[Hrm_TerminationReasons] r ON r.[Id] = #c.[ReasonId]
    GROUP BY r.[Code], r.[Name]
    ORDER BY COUNT(1) DESC, r.[Name];

    -- 3. Nhóm lý do
    SELECT g.[Code], g.[Name] AS [Label], COUNT(1) AS [Count]
    FROM #c JOIN [dbo].[Hrm_TerminationReasonGroups] g ON g.[Id] = #c.[GroupId]
    GROUP BY g.[Code], g.[Name]
    ORDER BY COUNT(1) DESC, g.[Name];

    -- 4. Lý do chính nhân viên tự chọn trong phiếu
    SELECT mv.[OptionCode] AS [Code], MAX(mv.[OptionLabel]) AS [Label], COUNT(1) AS [Count]
    FROM #c
    JOIN [dbo].[Hrm_ExitInterviewMetricValues] mv ON mv.[ExitInterviewId] = #c.[InterviewId] AND mv.[MetricCode] = N'REASON_PRIMARY'
    WHERE #c.[InterviewStatus] IN (N'Submitted', N'Completed')
    GROUP BY mv.[OptionCode]
    ORDER BY COUNT(1) DESC, MAX(mv.[OptionLabel]);

    -- 5. Chỉ tiêu: điểm trung bình (thang 1–5) / số "Có" (Có-Không)
    SELECT m.[Code], m.[Name], m.[ValueKind],
           COUNT(x.[Id]) AS [Responses],
           CAST(CASE WHEN m.[ValueKind] = N'Scale5' THEN AVG(x.[NumericValue]) END AS DECIMAL(9, 2)) AS [Average],
           CAST(ISNULL(SUM(CASE WHEN m.[ValueKind] = N'YesNo' AND x.[NumericValue] = 1 THEN 1 ELSE 0 END), 0) AS INT) AS [YesCount]
    FROM [dbo].[Hrm_ExitInterviewMetrics] m
    LEFT JOIN (
        SELECT mv.[Id], mv.[MetricCode], mv.[NumericValue]
        FROM [dbo].[Hrm_ExitInterviewMetricValues] mv
        JOIN #c ON #c.[InterviewId] = mv.[ExitInterviewId] AND #c.[InterviewStatus] IN (N'Submitted', N'Completed')
    ) x ON x.[MetricCode] = m.[Code]
    WHERE m.[IsActive] = 1
    GROUP BY m.[Code], m.[Name], m.[ValueKind], m.[SortOrder]
    ORDER BY m.[SortOrder], m.[Code];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_ExitInterviewTemplate_GetList]
AS
BEGIN
    SET NOCOUNT ON;
    SELECT t.[Id], t.[Code], t.[Name], t.[Description], t.[FormCode], t.[LegalEntityId], le.[Name] AS [LegalEntityName],
           t.[ReasonGroupId], g.[Name] AS [ReasonGroupName], t.[Priority], t.[IsActive],
           pv.[VersionNo] AS [PublishedVersionNo], pv.[PublishedAtUtc],
           (SELECT COUNT(1) FROM [dbo].[Hrm_ExitInterviews] ei WHERE ei.[TemplateId] = t.[Id]) AS [InterviewCount],
           t.[RowVersion]
    FROM [dbo].[Hrm_ExitInterviewTemplates] t
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = t.[LegalEntityId]
    LEFT JOIN [dbo].[Hrm_TerminationReasonGroups] g ON g.[Id] = t.[ReasonGroupId]
    OUTER APPLY (
        SELECT TOP 1 v.[Id], v.[VersionNo], v.[PublishedAtUtc]
        FROM [dbo].[System_FormDefinitions] d
        JOIN [dbo].[System_FormVersions] v ON v.[FormDefinitionId] = d.[Id]
        WHERE d.[FormCode] = t.[FormCode] AND v.[State] = N'PUBLISHED'
        ORDER BY v.[VersionNo] DESC
    ) pv
    ORDER BY t.[IsActive] DESC, t.[Priority], t.[Code];

    SELECT t.[Id] AS [TemplateId], f.[FieldCode], f.[Label], f.[ControlType], f.[Required], f.[CatalogId], cat.[Name] AS [CatalogName],
           f.[DisplayOrder], tf.[MetricCode]
    FROM [dbo].[Hrm_ExitInterviewTemplates] t
    CROSS APPLY (
        SELECT TOP 1 v.[Id]
        FROM [dbo].[System_FormDefinitions] d
        JOIN [dbo].[System_FormVersions] v ON v.[FormDefinitionId] = d.[Id]
        WHERE d.[FormCode] = t.[FormCode] AND v.[State] = N'PUBLISHED'
        ORDER BY v.[VersionNo] DESC
    ) pv
    JOIN [dbo].[System_FormFields] f ON f.[FormVersionId] = pv.[Id] AND f.[Visible] = 1
    LEFT JOIN [dbo].[System_MasterDataCatalogs] cat ON cat.[Id] = f.[CatalogId]
    LEFT JOIN [dbo].[Hrm_ExitInterviewTemplateFields] tf ON tf.[TemplateId] = t.[Id] AND tf.[FieldCode] = f.[FieldCode]
    ORDER BY t.[Id], f.[DisplayOrder], f.[FieldCode];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_ExitInterviewMetric_GetList]
AS
BEGIN
    SET NOCOUNT ON;
    SELECT [Id], [Code], [Name], [ValueKind], [SortOrder], [IsActive]
    FROM [dbo].[Hrm_ExitInterviewMetrics]
    ORDER BY [SortOrder], [Code];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_ExitInterview_GetChoiceCatalogs]
AS
BEGIN
    SET NOCOUNT ON;
    SELECT c.[Id], c.[Code], c.[Name], COUNT(i.[Id]) AS [ItemCount]
    FROM [dbo].[System_MasterDataCatalogs] c
    JOIN [dbo].[System_MasterDataItems] i ON i.[CatalogId] = c.[Id] AND i.[IsActive] = 1
    WHERE c.[IsActive] = 1
    GROUP BY c.[Id], c.[Code], c.[Name], c.[OwnerModule]
    ORDER BY CASE WHEN c.[OwnerModule] = N'HRM' THEN 0 ELSE 1 END, c.[Name];
END;
GO

PRINT '--- Migration 20261127_0066 completed ---';
GO
