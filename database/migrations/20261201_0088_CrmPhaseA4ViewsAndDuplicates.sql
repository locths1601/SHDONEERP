-- =========================================================================
-- MIGRATION: 20261201_0088_CrmPhaseA4ViewsAndDuplicates.sql
-- Module: CRM — Phase A, Sprint A4 (FEAT-26 views, FEAT-34 trùng lặp & hợp nhất, CR-PARTY-01)
-- Thiết kế: docs/business/02_CRM/CRM_PHASE_A_SPECIFICATION.md (§5.1 D, §6.4, §6.6, §13.5)
-- Mô tả:
--   1. CR-PARTY-01: Party_DuplicateDecisions nhận quyết định trên lead CRM (MatchedLeadId / ResultLeadId,
--      MatchedPartyId thành NULL), mở rộng CK quyết định (MergeInto, LinkTouchpoint, LinkOtherBU, FlagPossibleDuplicate).
--   2. Crm_LeadMerges (append-only) + Crm_LeadLinks (cùng người khối khác / nghi trùng).
--   3. Seed quy tắc trùng ngữ cảnh CRM (dữ liệu, admin sửa được; không ghi đè nếu đã có mã).
--   4. Read-side board / list cơ hội: fn_Crm_VisibleOpportunities, sp_Crm_Opportunity_GetPaged, sp_Crm_Opportunity_GetBoard.
--   5. sp_Crm_Lead_GetPaged: thêm lọc ưu tiên / chi nhánh của tôi / tạo trong N ngày / nghi trùng + cột PossibleDuplicateCount.
--   6. View hệ thống (System_SavedViews.IsSystem) cho CRM_OPPORTUNITIES và CRM_LEADS.
-- Safety: Idempotent (COL_LENGTH / IF NOT EXISTS / MERGE / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261201_0088: CRM Phase A4 views & duplicates ---';
GO

-- =========================================================================
-- 1. CR-PARTY-01 — quyết định trùng trên lead CRM
-- =========================================================================
IF COL_LENGTH('dbo.Party_DuplicateDecisions', 'MatchedLeadId') IS NULL
    ALTER TABLE [dbo].[Party_DuplicateDecisions] ADD [MatchedLeadId] UNIQUEIDENTIFIER NULL;
GO
IF COL_LENGTH('dbo.Party_DuplicateDecisions', 'ResultLeadId') IS NULL
    ALTER TABLE [dbo].[Party_DuplicateDecisions] ADD [ResultLeadId] UNIQUEIDENTIFIER NULL;
GO

-- MatchedPartyId NOT NULL → NULL (index phải bỏ trước khi đổi cột)
IF EXISTS (SELECT 1 FROM sys.columns WHERE [object_id] = OBJECT_ID('dbo.Party_DuplicateDecisions') AND [name] = 'MatchedPartyId' AND is_nullable = 0)
BEGIN
    IF EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Party_DuplicateDecisions_MatchedParty' AND [object_id] = OBJECT_ID('dbo.Party_DuplicateDecisions'))
        DROP INDEX [IX_Party_DuplicateDecisions_MatchedParty] ON [dbo].[Party_DuplicateDecisions];
    ALTER TABLE [dbo].[Party_DuplicateDecisions] ALTER COLUMN [MatchedPartyId] UNIQUEIDENTIFIER NULL;
END;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Party_DuplicateDecisions_MatchedParty' AND [object_id] = OBJECT_ID('dbo.Party_DuplicateDecisions'))
    CREATE NONCLUSTERED INDEX [IX_Party_DuplicateDecisions_MatchedParty] ON [dbo].[Party_DuplicateDecisions] ([MatchedPartyId]) WHERE [MatchedPartyId] IS NOT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Party_DuplicateDecisions_MatchedLead' AND [object_id] = OBJECT_ID('dbo.Party_DuplicateDecisions'))
    CREATE NONCLUSTERED INDEX [IX_Party_DuplicateDecisions_MatchedLead] ON [dbo].[Party_DuplicateDecisions] ([MatchedLeadId]) WHERE [MatchedLeadId] IS NOT NULL;
GO

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE [name] = 'CK_Party_DuplicateDecisions_Decision')
    ALTER TABLE [dbo].[Party_DuplicateDecisions] DROP CONSTRAINT [CK_Party_DuplicateDecisions_Decision];
GO
ALTER TABLE [dbo].[Party_DuplicateDecisions] ADD CONSTRAINT [CK_Party_DuplicateDecisions_Decision]
    CHECK ([Decision] IN (N'NotSamePerson', N'OverrideBlock', N'UseExisting', N'Rehire',
                          N'MergeInto', N'LinkTouchpoint', N'LinkOtherBU', N'FlagPossibleDuplicate'));
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE [name] = 'CK_Party_DuplicateDecisions_Target')
    ALTER TABLE [dbo].[Party_DuplicateDecisions] ADD CONSTRAINT [CK_Party_DuplicateDecisions_Target]
        CHECK ([MatchedPartyId] IS NOT NULL OR [MatchedLeadId] IS NOT NULL);
GO

-- =========================================================================
-- 2. HỢP NHẤT & LIÊN KẾT LEAD (§5.1 D)
-- =========================================================================
IF OBJECT_ID('dbo.Crm_LeadMerges', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_LeadMerges] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_LeadMerges_Id] DEFAULT NEWSEQUENTIALID(),
        [SurvivorLeadId] UNIQUEIDENTIFIER NOT NULL,
        [MergedLeadId] UNIQUEIDENTIFIER NOT NULL,
        [FieldChoicesJson] NVARCHAR(MAX) NOT NULL,
        [MovedCountsJson] NVARCHAR(MAX) NOT NULL,
        [Reason] NVARCHAR(500) NOT NULL,
        [ActorUserId] UNIQUEIDENTIFIER NULL,
        [MergedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_LeadMerges_MergedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Crm_LeadMerges] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Crm_LeadMerges_Survivor] FOREIGN KEY ([SurvivorLeadId]) REFERENCES [dbo].[Crm_Leads] ([Id]),
        CONSTRAINT [FK_Crm_LeadMerges_Merged] FOREIGN KEY ([MergedLeadId]) REFERENCES [dbo].[Crm_Leads] ([Id]),
        CONSTRAINT [CK_Crm_LeadMerges_NotSelf] CHECK ([SurvivorLeadId] <> [MergedLeadId]),
        CONSTRAINT [CK_Crm_LeadMerges_Json] CHECK (ISJSON([FieldChoicesJson]) = 1 AND ISJSON([MovedCountsJson]) = 1)
    );
    CREATE INDEX [IX_Crm_LeadMerges_Survivor] ON [dbo].[Crm_LeadMerges] ([SurvivorLeadId]);
    CREATE UNIQUE INDEX [UX_Crm_LeadMerges_Merged] ON [dbo].[Crm_LeadMerges] ([MergedLeadId]);
END;
GO

IF OBJECT_ID('dbo.Crm_LeadLinks', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_LeadLinks] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_LeadLinks_Id] DEFAULT NEWSEQUENTIALID(),
        [LeadId] UNIQUEIDENTIFIER NOT NULL,
        [LinkedLeadId] UNIQUEIDENTIFIER NOT NULL,
        [LinkType] NVARCHAR(30) NOT NULL,
        [CreatedBy] NVARCHAR(50) NOT NULL,
        [RuleCodes] NVARCHAR(400) NULL,
        [CreatedAtUtc] DATETIME2(7) NOT NULL CONSTRAINT [DF_Crm_LeadLinks_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Crm_LeadLinks] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Crm_LeadLinks_Lead] FOREIGN KEY ([LeadId]) REFERENCES [dbo].[Crm_Leads] ([Id]),
        CONSTRAINT [FK_Crm_LeadLinks_LinkedLead] FOREIGN KEY ([LinkedLeadId]) REFERENCES [dbo].[Crm_Leads] ([Id]),
        CONSTRAINT [CK_Crm_LeadLinks_NotSelf] CHECK ([LeadId] <> [LinkedLeadId]),
        CONSTRAINT [CK_Crm_LeadLinks_Type] CHECK ([LinkType] IN (N'SamePersonOtherBU', N'PossibleDuplicate', N'Sibling'))
    );
    CREATE UNIQUE INDEX [UX_Crm_LeadLinks_Pair] ON [dbo].[Crm_LeadLinks] ([LeadId], [LinkedLeadId], [LinkType]);
    CREATE INDEX [IX_Crm_LeadLinks_Linked] ON [dbo].[Crm_LeadLinks] ([LinkedLeadId]);
END;
GO

-- =========================================================================
-- 3. QUY TẮC TRÙNG NGỮ CẢNH CRM (§6.6) — chỉ thêm khi chưa có mã
-- =========================================================================
MERGE [dbo].[Party_DuplicateRules] AS target
USING (VALUES
    (N'CRM_LEAD_PHONE_SAME_BU',  N'CRM — trùng SĐT trong cùng khối',     N'Lead còn mở cùng khối, tương tác trong 60 ngày: nhập từ form thì ghi touchpoint, tạo tay thì chặn (BR-CRM-030).',
        N'Phone@60d', N'Block', N'crm.duplicate.override', 1, N'CRM_LEAD_INGEST,CRM_LEAD_CREATE', N'CrmLead', 110),
    (N'CRM_LEAD_EMAIL_SAME_BU',  N'CRM — trùng email trong cùng khối',   NULL,
        N'Email', N'Warn', NULL, 0, N'CRM_LEAD_INGEST,CRM_LEAD_CREATE', N'CrmLead', 120),
    (N'CRM_LEAD_PHONE_OTHER_BU', N'CRM — cùng SĐT ở khối khác',          N'Tạo lead riêng ở khối mới và liên kết cùng người (AS-A-11).',
        N'Phone', N'Warn', NULL, 0, N'CRM_LEAD_INGEST,CRM_LEAD_CREATE', N'CrmLeadOtherBU', 130),
    (N'CRM_PARTICIPANT_PHONE',   N'CRM — SĐT người trong gia đình đã có', NULL,
        N'Phone', N'Warn', NULL, 0, N'CRM_PARTICIPANT', N'Student,Parent,CrmLead', 140),
    (N'CRM_CONVERT_ID',          N'CRM — trùng CCCD khi tạo hồ sơ người', N'Không tạo trùng Party khi chốt cơ hội (A5).',
        N'IdNumber', N'Block', N'crm.duplicate.override', 1, N'CRM_CONVERT', N'Student,Parent', 150),
    (N'CRM_CONVERT_NAME_DOB',    N'CRM — trùng họ tên + ngày sinh học sinh', NULL,
        N'FullName,DateOfBirth', N'Warn', NULL, 0, N'CRM_CONVERT', N'Student', 160)
) AS src ([Code], [Name], [Description], [Criteria], [Action], [OverridePermission], [RequireReasonToIgnore], [AppliesTo], [SearchIn], [SortOrder])
ON (target.[Code] = src.[Code])
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Description], [Criteria], [Action], [OverridePermission], [RequireReasonToIgnore], [AppliesTo], [SearchIn], [SortOrder], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Description], src.[Criteria], src.[Action], src.[OverridePermission], src.[RequireReasonToIgnore],
            src.[AppliesTo], src.[SearchIn], src.[SortOrder], 1, SYSUTCDATETIME());
GO

-- =========================================================================
-- 4. READ-SIDE CƠ HỘI (FEAT-26)
-- =========================================================================
-- Phạm vi xem cơ hội: crm.opportunity.view theo phạm vi sở hữu, hoặc cơ hội giao cho mình + crm.lead.own (AS-A-22).
CREATE OR ALTER FUNCTION [dbo].[fn_Crm_VisibleOpportunities] (@UserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
(
    SELECT o.[Id]
    FROM [dbo].[Crm_Opportunities] o
    WHERE o.[IsDeleted] = 0
      AND @UserId IS NOT NULL
      AND (
          EXISTS (
              SELECT 1
              FROM [dbo].[Identity_Users] u
              JOIN [dbo].[Identity_UserGroupMembers] m ON m.[UserId] = u.[Id]
              JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
              WHERE u.[Id] = @UserId AND u.[IsActive] = 1 AND g.[IsActive] = 1 AND g.[Code] = 'ADMINISTRATORS')
          OR EXISTS (
              SELECT 1
              FROM [dbo].[Identity_Users] u
              JOIN [dbo].[Identity_UserGroupMembers] m ON m.[UserId] = u.[Id]
              JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
              JOIN [dbo].[Identity_UserGroupPermissions] gp ON gp.[UserGroupId] = g.[Id]
              JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId]
              WHERE u.[Id] = @UserId AND u.[IsActive] = 1 AND g.[IsActive] = 1
                AND p.[Code] = 'crm.opportunity.view'
                AND (
                    g.[ScopeType] = 'Global'
                    OR (g.[ScopeType] = 'LegalEntity' AND m.[ScopeLegalEntityId] = o.[OwningLegalEntityId])
                    OR (g.[ScopeType] = 'BusinessUnit' AND (
                        m.[ScopeBusinessUnitId] = o.[OwningBusinessUnitId]
                        OR EXISTS (SELECT 1 FROM [dbo].[Org_Branches] b
                                   WHERE b.[Id] = o.[OwningBranchId] AND b.[BusinessUnitId] = m.[ScopeBusinessUnitId])))
                    OR (g.[ScopeType] = 'Branch' AND m.[ScopeBranchId] = o.[OwningBranchId])
                ))
          OR (
              o.[AssignedToUserId] = @UserId
              AND EXISTS (
                  SELECT 1
                  FROM [dbo].[Identity_Users] u
                  JOIN [dbo].[Identity_UserGroupMembers] m ON m.[UserId] = u.[Id]
                  JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
                  JOIN [dbo].[Identity_UserGroupPermissions] gp ON gp.[UserGroupId] = g.[Id]
                  JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId]
                  WHERE u.[Id] = @UserId AND u.[IsActive] = 1 AND g.[IsActive] = 1 AND p.[Code] = 'crm.lead.own'))
      )
);
GO

-- Danh sách cơ hội (phân trang server)
CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_Opportunity_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @PipelineId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(10) = NULL,
    @StageCodes NVARCHAR(1000) = NULL,
    @Mine BIT = 0,
    @MyBranches BIT = 0,
    @AssignedToUserId UNIQUEIDENTIFIER = NULL,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @ProgramId UNIQUEIDENTIFIER = NULL,
    @IntakeId UNIQUEIDENTIFIER = NULL,
    @PriorityTier NVARCHAR(10) = NULL,
    @OverriddenOnly BIT = 0,
    @MinDaysInStage INT = NULL,
    @CreatedWithinDays INT = NULL,
    @IntakeStartWithinDays INT = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @SortBy NVARCHAR(50) = N'CreatedAt',
    @SortOrder NVARCHAR(4) = N'DESC',
    @PageNumber INT = 1,
    @PageSize INT = 50,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 50;
    IF @PageSize > 200 SET @PageSize = 200;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @StageCodes = NULLIF(LTRIM(RTRIM(@StageCodes)), N'');
    SET @PriorityTier = NULLIF(LTRIM(RTRIM(@PriorityTier)), N'');
    SET @SortBy = ISNULL(NULLIF(LTRIM(RTRIM(@SortBy)), N''), N'CreatedAt');
    SET @SortOrder = CASE WHEN UPPER(@SortOrder) = N'ASC' THEN N'ASC' ELSE N'DESC' END;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    DECLARE @NowUtc DATETIME2(7) = SYSUTCDATETIME();
    DECLARE @Today DATE = CAST(@NowUtc AS DATE);

    SELECT o.[Id],
           CAST(CASE WHEN ISJSON(lh.[PayloadJson]) = 1 AND JSON_VALUE(lh.[PayloadJson], '$.gateOverride.reason') IS NOT NULL THEN 1 ELSE 0 END AS BIT) AS [GateOverridden]
    INTO #Rows
    FROM [dbo].[fn_Crm_VisibleOpportunities](@CurrentUserId) v
    JOIN [dbo].[Crm_Opportunities] o ON o.[Id] = v.[Id]
    JOIN [dbo].[Crm_Leads] l ON l.[Id] = o.[LeadId]
    LEFT JOIN [dbo].[Crm_Intakes] i ON i.[Id] = o.[IntakeId]
    OUTER APPLY (SELECT TOP (1) h.[PayloadJson] FROM [dbo].[Wf_History] h
                 WHERE h.[InstanceId] = o.[WfInstanceId] AND h.[ToState] = o.[StageCode]
                 ORDER BY h.[OccurredAtUtc] DESC) lh
    WHERE (@PipelineId IS NULL OR o.[PipelineId] = @PipelineId)
      AND (@Status IS NULL OR @Status = N'All'
           OR (@Status = N'Open' AND o.[StageCategory] IN (N'Open', N'OnHold'))
           OR (@Status IN (N'Won', N'Lost') AND o.[StageCategory] = @Status))
      AND (@StageCodes IS NULL OR o.[StageCode] IN (SELECT LTRIM(RTRIM(s.[value])) FROM STRING_SPLIT(@StageCodes, N',') s))
      AND (@Mine = 0 OR o.[AssignedToUserId] = @CurrentUserId)
      AND (@MyBranches = 0 OR o.[OwningBranchId] IN (SELECT m.[ScopeBranchId] FROM [dbo].[Identity_UserGroupMembers] m
                                                    WHERE m.[UserId] = @CurrentUserId AND m.[ScopeBranchId] IS NOT NULL))
      AND (@AssignedToUserId IS NULL OR o.[AssignedToUserId] = @AssignedToUserId)
      AND (@BusinessUnitId IS NULL OR o.[OwningBusinessUnitId] = @BusinessUnitId)
      AND (@BranchId IS NULL OR o.[OwningBranchId] = @BranchId)
      AND (@ProgramId IS NULL OR o.[ProgramId] = @ProgramId)
      AND (@IntakeId IS NULL OR o.[IntakeId] = @IntakeId)
      AND (@PriorityTier IS NULL OR l.[PriorityTier] = @PriorityTier)
      AND (@MinDaysInStage IS NULL OR o.[StageEnteredAtUtc] <= DATEADD(DAY, -@MinDaysInStage, @NowUtc))
      AND (@CreatedWithinDays IS NULL OR o.[CreatedAtUtc] >= DATEADD(DAY, -@CreatedWithinDays, @NowUtc))
      AND (@IntakeStartWithinDays IS NULL OR (i.[StartDate] >= @Today AND i.[StartDate] <= DATEADD(DAY, @IntakeStartWithinDays, @Today)))
      AND (
          @SearchTerm IS NULL
          OR l.[FullName] LIKE N'%' + @SearchTerm + N'%'
          OR o.[OpportunityCode] LIKE N'%' + @SearchTerm + N'%'
          OR l.[LeadCode] LIKE N'%' + @SearchTerm + N'%'
      );

    IF @OverriddenOnly = 1
        DELETE FROM #Rows WHERE [GateOverridden] = 0;

    SELECT @TotalCount = COUNT(1) FROM #Rows;

    SELECT
        o.[Id], o.[OpportunityCode], o.[LeadId], l.[LeadCode], l.[FullName] AS [StudentName], l.[PriorityTier],
        o.[AssignedToUserId], au.[FullName] AS [AssignedToName],
        o.[PipelineId], p.[Code] AS [PipelineCode], p.[Name] AS [PipelineName],
        o.[PipelineVersionId], pv.[VersionNo] AS [PipelineVersionNo],
        o.[StageCode], st.[Name] AS [StageName], o.[StageCategory], o.[StageEnteredAtUtc],
        ISNULL(DATEDIFF(DAY, o.[StageEnteredAtUtc], @NowUtc), 0) AS [DaysInStage],
        o.[EstimatedValue], o.[ProbabilityPercent], o.[ExpectedClosingDate],
        o.[ProgramId], prg.[Name] AS [ProgramName],
        o.[IntakeId], i.[Code] AS [IntakeCode], i.[Name] AS [IntakeName], i.[StartDate] AS [IntakeStartDate], i.[Status] AS [IntakeStatus],
        o.[OwningBusinessUnitId], bu.[Name] AS [OwningBusinessUnitName],
        o.[OwningBranchId], br.[Name] AS [OwningBranchName],
        r.[GateOverridden], o.[CreatedAtUtc], o.[RowVersion] AS [RowVersionBytes]
    FROM #Rows r
    JOIN [dbo].[Crm_Opportunities] o ON o.[Id] = r.[Id]
    JOIN [dbo].[Crm_Leads] l ON l.[Id] = o.[LeadId]
    LEFT JOIN [dbo].[Crm_Pipelines] p ON p.[Id] = o.[PipelineId]
    LEFT JOIN [dbo].[Crm_PipelineVersions] pv ON pv.[Id] = o.[PipelineVersionId]
    LEFT JOIN [dbo].[Crm_PipelineStages] st ON st.[PipelineVersionId] = o.[PipelineVersionId] AND st.[StageCode] = o.[StageCode]
    LEFT JOIN [dbo].[Crm_Programs] prg ON prg.[Id] = o.[ProgramId]
    LEFT JOIN [dbo].[Crm_Intakes] i ON i.[Id] = o.[IntakeId]
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = o.[AssignedToUserId]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = o.[OwningBusinessUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = o.[OwningBranchId]
    ORDER BY
        CASE WHEN @SortOrder = N'ASC' AND @SortBy = N'StudentName' THEN l.[FullName] END ASC,
        CASE WHEN @SortOrder = N'DESC' AND @SortBy = N'StudentName' THEN l.[FullName] END DESC,
        CASE WHEN @SortOrder = N'ASC' AND @SortBy = N'OpportunityCode' THEN o.[OpportunityCode] END ASC,
        CASE WHEN @SortOrder = N'DESC' AND @SortBy = N'OpportunityCode' THEN o.[OpportunityCode] END DESC,
        CASE WHEN @SortOrder = N'ASC' AND @SortBy = N'EstimatedValue' THEN o.[EstimatedValue] END ASC,
        CASE WHEN @SortOrder = N'DESC' AND @SortBy = N'EstimatedValue' THEN o.[EstimatedValue] END DESC,
        CASE WHEN @SortOrder = N'ASC' AND @SortBy = N'StageEnteredAt' THEN o.[StageEnteredAtUtc] END ASC,
        CASE WHEN @SortOrder = N'DESC' AND @SortBy = N'StageEnteredAt' THEN o.[StageEnteredAtUtc] END DESC,
        CASE WHEN @SortOrder = N'ASC' AND @SortBy = N'ExpectedClosingDate' THEN o.[ExpectedClosingDate] END ASC,
        CASE WHEN @SortOrder = N'DESC' AND @SortBy = N'ExpectedClosingDate' THEN o.[ExpectedClosingDate] END DESC,
        CASE WHEN @SortOrder = N'ASC' AND @SortBy = N'IntakeStart' THEN i.[StartDate] END ASC,
        CASE WHEN @SortOrder = N'DESC' AND @SortBy = N'IntakeStart' THEN i.[StartDate] END DESC,
        CASE WHEN @SortOrder = N'ASC' AND @SortBy NOT IN (N'StudentName', N'OpportunityCode', N'EstimatedValue', N'StageEnteredAt', N'ExpectedClosingDate', N'IntakeStart') THEN o.[CreatedAtUtc] END ASC,
        CASE WHEN @SortOrder = N'DESC' AND @SortBy NOT IN (N'StudentName', N'OpportunityCode', N'EstimatedValue', N'StageEnteredAt', N'ExpectedClosingDate', N'IntakeStart') THEN o.[CreatedAtUtc] END DESC,
        o.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #Rows;
END;
GO

-- Kanban một pipeline: tập 1 = tổng hợp theo stage (mọi thẻ khớp lọc), tập 2 = thẻ đầu mỗi cột
-- (thẻ đứng ở stage lâu nhất lên đầu). Tải thêm một cột: @StageCode + @Offset.
CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_Opportunity_GetBoard]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @PipelineId UNIQUEIDENTIFIER,
    @StageCodes NVARCHAR(1000) = NULL,
    @Mine BIT = 0,
    @MyBranches BIT = 0,
    @AssignedToUserId UNIQUEIDENTIFIER = NULL,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @ProgramId UNIQUEIDENTIFIER = NULL,
    @IntakeId UNIQUEIDENTIFIER = NULL,
    @PriorityTier NVARCHAR(10) = NULL,
    @OverriddenOnly BIT = 0,
    @MinDaysInStage INT = NULL,
    @CreatedWithinDays INT = NULL,
    @IntakeStartWithinDays INT = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @PerStageLimit INT = 50,
    @StageCode NVARCHAR(40) = NULL,
    @Offset INT = 0
AS
BEGIN
    SET NOCOUNT ON;

    IF @PerStageLimit < 1 SET @PerStageLimit = 50;
    IF @PerStageLimit > 200 SET @PerStageLimit = 200;
    IF @Offset < 0 OR @Offset IS NULL SET @Offset = 0;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @StageCodes = NULLIF(LTRIM(RTRIM(@StageCodes)), N'');
    SET @StageCode = NULLIF(LTRIM(RTRIM(@StageCode)), N'');
    SET @PriorityTier = NULLIF(LTRIM(RTRIM(@PriorityTier)), N'');
    IF @StageCode IS NULL SET @Offset = 0;

    DECLARE @NowUtc DATETIME2(7) = SYSUTCDATETIME();
    DECLARE @Today DATE = CAST(@NowUtc AS DATE);

    SELECT o.[Id], o.[StageCode], o.[EstimatedValue], o.[ProbabilityPercent], o.[StageEnteredAtUtc],
           st.[Name] AS [StageName], st.[Category] AS [StageCategory],
           CAST(CASE WHEN ISJSON(lh.[PayloadJson]) = 1 AND JSON_VALUE(lh.[PayloadJson], '$.gateOverride.reason') IS NOT NULL THEN 1 ELSE 0 END AS BIT) AS [GateOverridden]
    INTO #Rows
    FROM [dbo].[fn_Crm_VisibleOpportunities](@CurrentUserId) v
    JOIN [dbo].[Crm_Opportunities] o ON o.[Id] = v.[Id]
    JOIN [dbo].[Crm_Leads] l ON l.[Id] = o.[LeadId]
    LEFT JOIN [dbo].[Crm_PipelineStages] st ON st.[PipelineVersionId] = o.[PipelineVersionId] AND st.[StageCode] = o.[StageCode]
    LEFT JOIN [dbo].[Crm_Intakes] i ON i.[Id] = o.[IntakeId]
    OUTER APPLY (SELECT TOP (1) h.[PayloadJson] FROM [dbo].[Wf_History] h
                 WHERE h.[InstanceId] = o.[WfInstanceId] AND h.[ToState] = o.[StageCode]
                 ORDER BY h.[OccurredAtUtc] DESC) lh
    WHERE o.[PipelineId] = @PipelineId
      AND (@StageCodes IS NULL OR o.[StageCode] IN (SELECT LTRIM(RTRIM(s.[value])) FROM STRING_SPLIT(@StageCodes, N',') s))
      AND (@Mine = 0 OR o.[AssignedToUserId] = @CurrentUserId)
      AND (@MyBranches = 0 OR o.[OwningBranchId] IN (SELECT m.[ScopeBranchId] FROM [dbo].[Identity_UserGroupMembers] m
                                                    WHERE m.[UserId] = @CurrentUserId AND m.[ScopeBranchId] IS NOT NULL))
      AND (@AssignedToUserId IS NULL OR o.[AssignedToUserId] = @AssignedToUserId)
      AND (@BusinessUnitId IS NULL OR o.[OwningBusinessUnitId] = @BusinessUnitId)
      AND (@BranchId IS NULL OR o.[OwningBranchId] = @BranchId)
      AND (@ProgramId IS NULL OR o.[ProgramId] = @ProgramId)
      AND (@IntakeId IS NULL OR o.[IntakeId] = @IntakeId)
      AND (@PriorityTier IS NULL OR l.[PriorityTier] = @PriorityTier)
      AND (@MinDaysInStage IS NULL OR o.[StageEnteredAtUtc] <= DATEADD(DAY, -@MinDaysInStage, @NowUtc))
      AND (@CreatedWithinDays IS NULL OR o.[CreatedAtUtc] >= DATEADD(DAY, -@CreatedWithinDays, @NowUtc))
      AND (@IntakeStartWithinDays IS NULL OR (i.[StartDate] >= @Today AND i.[StartDate] <= DATEADD(DAY, @IntakeStartWithinDays, @Today)))
      AND (
          @SearchTerm IS NULL
          OR l.[FullName] LIKE N'%' + @SearchTerm + N'%'
          OR o.[OpportunityCode] LIKE N'%' + @SearchTerm + N'%'
          OR l.[LeadCode] LIKE N'%' + @SearchTerm + N'%'
      );

    IF @OverriddenOnly = 1
        DELETE FROM #Rows WHERE [GateOverridden] = 0;

    -- Tập 1: tổng hợp theo stage
    SELECT r.[StageCode], MAX(r.[StageName]) AS [StageName], MAX(r.[StageCategory]) AS [Category],
           COUNT(1) AS [Count],
           SUM(r.[EstimatedValue]) AS [TotalValue],
           SUM(r.[EstimatedValue] * r.[ProbabilityPercent] / 100.0) AS [WeightedValue]
    FROM #Rows r
    GROUP BY r.[StageCode];

    -- Tập 2: thẻ
    ;WITH ranked AS (
        SELECT r.[Id], r.[GateOverridden],
               ROW_NUMBER() OVER (PARTITION BY r.[StageCode] ORDER BY r.[StageEnteredAtUtc] ASC, r.[Id]) AS [Rn]
        FROM #Rows r
        WHERE @StageCode IS NULL OR r.[StageCode] = @StageCode
    )
    SELECT
        o.[Id], o.[OpportunityCode], o.[LeadId], l.[LeadCode], l.[FullName] AS [StudentName], l.[PriorityTier],
        o.[AssignedToUserId], au.[FullName] AS [AssignedToName],
        o.[PipelineId], o.[PipelineVersionId], pv.[VersionNo] AS [PipelineVersionNo],
        o.[StageCode], st.[Name] AS [StageName], o.[StageCategory], o.[StageEnteredAtUtc],
        ISNULL(DATEDIFF(DAY, o.[StageEnteredAtUtc], @NowUtc), 0) AS [DaysInStage],
        o.[EstimatedValue], o.[ProbabilityPercent], o.[ExpectedClosingDate],
        o.[ProgramId], prg.[Name] AS [ProgramName],
        o.[IntakeId], i.[Code] AS [IntakeCode], i.[Name] AS [IntakeName], i.[StartDate] AS [IntakeStartDate], i.[Status] AS [IntakeStatus],
        o.[OwningBusinessUnitId], o.[OwningBranchId], br.[Name] AS [OwningBranchName],
        k.[GateOverridden], o.[CreatedAtUtc], o.[RowVersion] AS [RowVersionBytes]
    FROM ranked k
    JOIN [dbo].[Crm_Opportunities] o ON o.[Id] = k.[Id]
    JOIN [dbo].[Crm_Leads] l ON l.[Id] = o.[LeadId]
    LEFT JOIN [dbo].[Crm_PipelineVersions] pv ON pv.[Id] = o.[PipelineVersionId]
    LEFT JOIN [dbo].[Crm_PipelineStages] st ON st.[PipelineVersionId] = o.[PipelineVersionId] AND st.[StageCode] = o.[StageCode]
    LEFT JOIN [dbo].[Crm_Programs] prg ON prg.[Id] = o.[ProgramId]
    LEFT JOIN [dbo].[Crm_Intakes] i ON i.[Id] = o.[IntakeId]
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = o.[AssignedToUserId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = o.[OwningBranchId]
    WHERE k.[Rn] > @Offset AND k.[Rn] <= @Offset + @PerStageLimit
    ORDER BY o.[StageCode], k.[Rn];

    DROP TABLE #Rows;
END;
GO

-- =========================================================================
-- 5. DANH SÁCH LEAD — thêm bộ lọc saved view (FEAT-26) + cờ nghi trùng (FEAT-34)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_Lead_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @Status NVARCHAR(30) = NULL,
    @ProgramId UNIQUEIDENTIFIER = NULL,
    @AssignedToUserId UNIQUEIDENTIFIER = NULL,
    @Mine BIT = 0,
    @Unassigned BIT = 0,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @PriorityTier NVARCHAR(10) = NULL,
    @MyBranches BIT = 0,
    @CreatedWithinDays INT = NULL,
    @PossibleDuplicateOnly BIT = 0,
    @OpenOnly BIT = 0,
    @SortBy NVARCHAR(50) = N'CreatedAt',
    @SortOrder NVARCHAR(4) = N'DESC',
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 200 SET @PageSize = 200;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @PriorityTier = NULLIF(LTRIM(RTRIM(@PriorityTier)), N'');
    SET @SortBy = ISNULL(NULLIF(LTRIM(RTRIM(@SortBy)), N''), N'CreatedAt');
    SET @SortOrder = CASE WHEN UPPER(@SortOrder) = N'ASC' THEN N'ASC' ELSE N'DESC' END;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    DECLARE @NowUtc DATETIME2(7) = SYSUTCDATETIME();
    DECLARE @SearchDigits NVARCHAR(200) = REPLACE(REPLACE(REPLACE(REPLACE(@SearchTerm, N' ', N''), N'.', N''), N'-', N''), N'+84', N'0');

    SELECT l.[Id],
           (SELECT COUNT(1) FROM [dbo].[Crm_LeadLinks] k
            JOIN [dbo].[Crm_Leads] x ON x.[Id] = CASE WHEN k.[LeadId] = l.[Id] THEN k.[LinkedLeadId] ELSE k.[LeadId] END
            WHERE (k.[LeadId] = l.[Id] OR k.[LinkedLeadId] = l.[Id])
              AND k.[LinkType] = N'PossibleDuplicate' AND x.[IsDeleted] = 0 AND x.[MergedIntoLeadId] IS NULL) AS [PossibleDuplicateCount]
    INTO #Rows
    FROM [dbo].[fn_Crm_VisibleLeads](@CurrentUserId) v
    JOIN [dbo].[Crm_Leads] l ON l.[Id] = v.[Id]
    WHERE (@Status IS NULL OR l.[Status] = @Status)
      AND (@OpenOnly = 0 OR l.[Status] IN (N'New', N'Assigned', N'Contacted', N'Qualified'))
      AND (@ProgramId IS NULL OR l.[ProgramId] = @ProgramId)
      AND (@AssignedToUserId IS NULL OR l.[AssignedToUserId] = @AssignedToUserId)
      AND (@Mine = 0 OR l.[AssignedToUserId] = @CurrentUserId)
      AND (@Unassigned = 0 OR l.[AssignedToUserId] IS NULL)
      AND (@BusinessUnitId IS NULL OR l.[ScopeBusinessUnitId] = @BusinessUnitId)
      AND (@BranchId IS NULL OR l.[ScopeBranchId] = @BranchId)
      AND (@PriorityTier IS NULL OR l.[PriorityTier] = @PriorityTier)
      AND (@MyBranches = 0 OR l.[ScopeBranchId] IN (SELECT m.[ScopeBranchId] FROM [dbo].[Identity_UserGroupMembers] m
                                                   WHERE m.[UserId] = @CurrentUserId AND m.[ScopeBranchId] IS NOT NULL))
      AND (@CreatedWithinDays IS NULL OR l.[CreatedAtUtc] >= DATEADD(DAY, -@CreatedWithinDays, @NowUtc))
      AND (
          @SearchTerm IS NULL
          OR l.[FullName] LIKE N'%' + @SearchTerm + N'%'
          OR l.[LeadCode] LIKE N'%' + @SearchTerm + N'%'
          OR l.[Email] LIKE N'%' + @SearchTerm + N'%'
          OR (LEN(@SearchDigits) >= 4 AND REPLACE(REPLACE(REPLACE(REPLACE(l.[PhoneNumber], N' ', N''), N'.', N''), N'-', N''), N'+84', N'0') LIKE N'%' + @SearchDigits + N'%')
      );

    IF @PossibleDuplicateOnly = 1
        DELETE FROM #Rows WHERE [PossibleDuplicateCount] = 0;

    SELECT @TotalCount = COUNT(1) FROM #Rows;

    SELECT
        l.[Id], l.[LeadCode], l.[FullName], l.[PhoneNumber] AS [Phone], l.[Email], l.[Status], l.[PriorityTier],
        l.[ProgramId], prg.[Code] AS [ProgramCode], prg.[Name] AS [ProgramName], l.[TargetProgram],
        l.[AssignedToUserId], au.[FullName] AS [AssignedToName],
        l.[ScopeBusinessUnitId], bu.[Name] AS [ScopeBusinessUnitName],
        l.[ScopeBranchId], br.[Name] AS [ScopeBranchName],
        l.[TouchpointCount], l.[LastInteractedAtUtc], l.[CreatedAtUtc],
        r.[PossibleDuplicateCount]
    FROM #Rows r
    JOIN [dbo].[Crm_Leads] l ON l.[Id] = r.[Id]
    LEFT JOIN [dbo].[Crm_Programs] prg ON prg.[Id] = l.[ProgramId]
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = l.[AssignedToUserId]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = l.[ScopeBusinessUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = l.[ScopeBranchId]
    ORDER BY
        CASE WHEN @SortOrder = N'ASC' AND @SortBy = N'FullName' THEN l.[FullName] END ASC,
        CASE WHEN @SortOrder = N'DESC' AND @SortBy = N'FullName' THEN l.[FullName] END DESC,
        CASE WHEN @SortOrder = N'ASC' AND @SortBy = N'LeadCode' THEN l.[LeadCode] END ASC,
        CASE WHEN @SortOrder = N'DESC' AND @SortBy = N'LeadCode' THEN l.[LeadCode] END DESC,
        CASE WHEN @SortOrder = N'ASC' AND @SortBy = N'LastInteractedAt' THEN l.[LastInteractedAtUtc] END ASC,
        CASE WHEN @SortOrder = N'DESC' AND @SortBy = N'LastInteractedAt' THEN l.[LastInteractedAtUtc] END DESC,
        CASE WHEN @SortOrder = N'ASC' AND @SortBy NOT IN (N'FullName', N'LeadCode', N'LastInteractedAt') THEN l.[CreatedAtUtc] END ASC,
        CASE WHEN @SortOrder = N'DESC' AND @SortBy NOT IN (N'FullName', N'LeadCode', N'LastInteractedAt') THEN l.[CreatedAtUtc] END DESC,
        l.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #Rows;
END;
GO

-- =========================================================================
-- 6. VIEW HỆ THỐNG (FEAT-26) — Global, IsSystem, chủ sở hữu = quản trị viên đầu tiên
--    ConfigJson: { viewType, filters{...}, columns[], sort{by,order}, groupBy } — bộ lọc tương đối tính theo người xem.
-- =========================================================================
DECLARE @SystemOwnerId UNIQUEIDENTIFIER = (
    SELECT TOP (1) u.[Id]
    FROM [dbo].[Identity_Users] u
    JOIN [dbo].[Identity_UserGroupMembers] m ON m.[UserId] = u.[Id]
    JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
    WHERE g.[Code] = 'ADMINISTRATORS' AND u.[IsActive] = 1
    ORDER BY u.[CreatedAtUtc]);

IF @SystemOwnerId IS NOT NULL
BEGIN
    MERGE [dbo].[System_SavedViews] AS target
    USING (VALUES
        (N'CRM_OPPORTUNITIES', N'Cơ hội của tôi',            N'Kanban', 10, N'{"viewType":"Kanban","filters":{"mine":true,"status":"Open"},"columns":[],"sort":{"by":"StageEnteredAt","order":"ASC"},"groupBy":null}'),
        (N'CRM_OPPORTUNITIES', N'Nhóm tôi',                  N'List',   20, N'{"viewType":"List","filters":{"myBranches":true,"status":"Open"},"columns":[],"sort":{"by":"StageEnteredAt","order":"ASC"},"groupBy":"assignedTo"}'),
        (N'CRM_OPPORTUNITIES', N'Sắp đến hạn kỳ nhập học',   N'List',   30, N'{"viewType":"List","filters":{"intakeStartWithinDays":60,"status":"Open"},"columns":[],"sort":{"by":"IntakeStart","order":"ASC"},"groupBy":"intake"}'),
        (N'CRM_OPPORTUNITIES', N'Vượt điều kiện',            N'List',   40, N'{"viewType":"List","filters":{"overriddenOnly":true,"status":"Open"},"columns":[],"sort":{"by":"StageEnteredAt","order":"DESC"},"groupBy":null}'),
        (N'CRM_LEADS',         N'Lead của tôi đang mở',      N'List',   10, N'{"viewType":"List","filters":{"mine":true,"openOnly":true},"columns":[],"sort":{"by":"LastInteractedAt","order":"DESC"},"groupBy":null}'),
        (N'CRM_LEADS',         N'Lead mới 7 ngày',           N'List',   20, N'{"viewType":"List","filters":{"createdWithinDays":7},"columns":[],"sort":{"by":"CreatedAt","order":"DESC"},"groupBy":null}'),
        (N'CRM_LEADS',         N'Nghi trùng',                N'List',   30, N'{"viewType":"List","filters":{"possibleDuplicateOnly":true},"columns":[],"sort":{"by":"CreatedAt","order":"DESC"},"groupBy":null}')
    ) AS src ([WorkspaceKey], [Name], [ViewType], [DisplayOrder], [ConfigJson])
    ON (target.[WorkspaceKey] = src.[WorkspaceKey] AND target.[Name] = src.[Name] AND target.[IsSystem] = 1)
    WHEN NOT MATCHED THEN
        INSERT ([Id], [WorkspaceKey], [Name], [ViewType], [OwnerUserId], [Visibility], [ConfigJson], [IsDefault], [IsPinned], [DisplayOrder], [IsSystem], [IsDeleted], [CreatedAtUtc])
        VALUES (NEWID(), src.[WorkspaceKey], src.[Name], src.[ViewType], @SystemOwnerId, N'Global', src.[ConfigJson], 0, 1, src.[DisplayOrder], 1, 0, SYSUTCDATETIME());
END
ELSE
    PRINT 'Bỏ qua view hệ thống: chưa có quản trị viên.';
GO

PRINT '--- Migration 20261201_0088 completed ---';
GO
