-- =========================================================================
-- MIGRATION: 20261130_0079_CrmPhaseA1LeadCore.sql
-- Module: CRM — Phase A, Sprint A1 (lõi lead v1 + chương trình/kỳ nhập học)
-- Thiết kế: docs/business/02_CRM/CRM_PHASE_A_SPECIFICATION.md (§1.3, §2 AS-A-02, §6.1)
-- Mô tả:
--   1. Crm_Leads: WfInstanceId, LostReasonId, LostNotes; siết ScopeLegalEntityId/ScopeBusinessUnitId NOT NULL
--      (Wf_Instances.LegalEntityId bắt buộc; trùng lặp xét theo khối).
--   2. Workflow hệ thống CRM_LEAD_LIFECYCLE (vòng đời lead chung, không cấu hình được — AS-A-02).
--      Transition không gắn RequiredPermission: CRM service là cổng phân quyền (vì tư vấn viên làm việc với
--      lead của mình qua quyền crm.lead.own, không có grant theo phạm vi).
--   3. Quyền crm.lead.own (thay scope "Self" mà GBAC không có).
--   4. SEQUENCE seq_Crm_LeadCode cho mã LD-YYYYMM-NNNNN.
--   5. fn_Crm_VisibleLeads + SP đọc: sp_Crm_Lead_GetPaged, sp_Crm_Lead_GetById,
--      sp_Crm_Lead_GetAssignableUsers, sp_Crm_LostReason_GetList.
-- Safety: Idempotent (IF NOT EXISTS / COL_LENGTH / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261130_0079: CRM Phase A1 lead core ---';
GO

-- =========================================================================
-- 1. CỘT BỔ SUNG CHO Crm_Leads
-- =========================================================================
IF COL_LENGTH('dbo.Crm_Leads', 'WfInstanceId') IS NULL
    ALTER TABLE [dbo].[Crm_Leads] ADD [WfInstanceId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Crm_Leads', 'LostReasonId') IS NULL
    ALTER TABLE [dbo].[Crm_Leads] ADD [LostReasonId] UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.Crm_Leads', 'LostNotes') IS NULL
    ALTER TABLE [dbo].[Crm_Leads] ADD [LostNotes] NVARCHAR(500) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE [name] = 'FK_Crm_Leads_WfInstance')
    ALTER TABLE [dbo].[Crm_Leads] ADD CONSTRAINT [FK_Crm_Leads_WfInstance] FOREIGN KEY ([WfInstanceId]) REFERENCES [dbo].[Wf_Instances] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE [name] = 'FK_Crm_Leads_LostReason')
    ALTER TABLE [dbo].[Crm_Leads] ADD CONSTRAINT [FK_Crm_Leads_LostReason] FOREIGN KEY ([LostReasonId]) REFERENCES [dbo].[Crm_LostReasons] ([Id]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'UX_Crm_Leads_WfInstance' AND [object_id] = OBJECT_ID('dbo.Crm_Leads'))
    CREATE UNIQUE INDEX [UX_Crm_Leads_WfInstance] ON [dbo].[Crm_Leads] ([WfInstanceId]) WHERE [WfInstanceId] IS NOT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE [name] = 'CK_Crm_Leads_PriorityTier')
    ALTER TABLE [dbo].[Crm_Leads] ADD CONSTRAINT [CK_Crm_Leads_PriorityTier] CHECK ([PriorityTier] IN (N'Hot', N'Warm', N'Cold'));
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE [name] = 'CK_Crm_Leads_Status')
    ALTER TABLE [dbo].[Crm_Leads] ADD CONSTRAINT [CK_Crm_Leads_Status]
        CHECK ([Status] IN (N'New', N'Assigned', N'Contacted', N'Qualified', N'Disqualified', N'Lost', N'Recycled', N'Converted'));
GO

IF EXISTS (SELECT 1 FROM sys.columns WHERE [object_id] = OBJECT_ID('dbo.Crm_Leads') AND [name] = 'ScopeLegalEntityId' AND is_nullable = 1)
BEGIN
    IF NOT EXISTS (SELECT 1 FROM [dbo].[Crm_Leads] WHERE [ScopeLegalEntityId] IS NULL OR [ScopeBusinessUnitId] IS NULL)
    BEGIN
        -- Index của 0071 trỏ vào ScopeBusinessUnitId chặn ALTER COLUMN: gỡ rồi tạo lại.
        IF EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Crm_Leads_PhoneE164_BU' AND [object_id] = OBJECT_ID('dbo.Crm_Leads'))
            DROP INDEX [IX_Crm_Leads_PhoneE164_BU] ON [dbo].[Crm_Leads];
        ALTER TABLE [dbo].[Crm_Leads] ALTER COLUMN [ScopeLegalEntityId] UNIQUEIDENTIFIER NOT NULL;
        ALTER TABLE [dbo].[Crm_Leads] ALTER COLUMN [ScopeBusinessUnitId] UNIQUEIDENTIFIER NOT NULL;
    END
    ELSE
        PRINT 'WARNING: Crm_Leads có dòng thiếu pháp nhân/khối — chưa siết NOT NULL.';
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Crm_Leads_PhoneE164_BU' AND [object_id] = OBJECT_ID('dbo.Crm_Leads'))
    CREATE INDEX [IX_Crm_Leads_PhoneE164_BU] ON [dbo].[Crm_Leads] ([PhoneE164], [ScopeBusinessUnitId])
        INCLUDE ([Status], [LastInteractedAtUtc], [AssignedToUserId]) WHERE [PhoneE164] IS NOT NULL AND [IsDeleted] = 0;
GO

-- =========================================================================
-- 2. WORKFLOW HỆ THỐNG CRM_LEAD_LIFECYCLE (CRM_STATE_MACHINES.md §1)
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM [dbo].[Wf_Definitions] WHERE [Code] = 'CRM_LEAD_LIFECYCLE')
BEGIN
    DECLARE @LeadDefId UNIQUEIDENTIFIER = 'D1000000-0000-0000-0000-000000000101';
    DECLARE @LeadSchemaJson NVARCHAR(MAX) = N'{
        "version": 1,
        "initialState": "New",
        "states": [
            { "code": "New", "name": "Mới", "stateType": 1 },
            { "code": "Assigned", "name": "Đã giao", "stateType": 2 },
            { "code": "Contacted", "name": "Đã liên hệ", "stateType": 2 },
            { "code": "Qualified", "name": "Đủ điều kiện", "stateType": 2 },
            { "code": "Disqualified", "name": "Không đủ điều kiện", "stateType": 2 },
            { "code": "Lost", "name": "Thất bại", "stateType": 2 },
            { "code": "Recycled", "name": "Tái tiếp cận", "stateType": 2 },
            { "code": "Converted", "name": "Đã chuyển đổi", "stateType": 3 }
        ],
        "transitions": [
            { "id": "l01", "fromState": "New", "toState": "Assigned", "action": "ASSIGN", "targetStatus": 1 },
            { "id": "l02", "fromState": "Recycled", "toState": "Assigned", "action": "ASSIGN", "targetStatus": 1 },
            { "id": "l03", "fromState": "Assigned", "toState": "New", "action": "RECLAIM", "targetStatus": 1, "requiresComment": true },
            { "id": "l04", "fromState": "Assigned", "toState": "Contacted", "action": "LOG_CONTACT", "targetStatus": 1 },
            { "id": "l05", "fromState": "Contacted", "toState": "Qualified", "action": "QUALIFY", "targetStatus": 1 },
            { "id": "l06", "fromState": "New", "toState": "Disqualified", "action": "DISQUALIFY", "targetStatus": 1, "requiresComment": true },
            { "id": "l07", "fromState": "Contacted", "toState": "Disqualified", "action": "DISQUALIFY", "targetStatus": 1, "requiresComment": true },
            { "id": "l08", "fromState": "Contacted", "toState": "Lost", "action": "MARK_LOST", "targetStatus": 1, "requiresComment": true },
            { "id": "l09", "fromState": "Qualified", "toState": "Lost", "action": "MARK_LOST", "targetStatus": 1, "requiresComment": true },
            { "id": "l10", "fromState": "Lost", "toState": "Recycled", "action": "RECYCLE", "targetStatus": 1 },
            { "id": "l11", "fromState": "Disqualified", "toState": "Recycled", "action": "RECYCLE", "targetStatus": 1 },
            { "id": "l12", "fromState": "Qualified", "toState": "Converted", "action": "CONVERT", "targetStatus": 2 }
        ]
    }';

    INSERT INTO [dbo].[Wf_Definitions] ([Id], [Code], [Name], [Description], [EntityType], [Version], [InitialState], [DefinitionJson], [IsActive], [CreatedAtUtc])
    VALUES (@LeadDefId, 'CRM_LEAD_LIFECYCLE', N'Vòng đời Lead CRM',
            N'Workflow hệ thống, dùng chung mọi khối (AS-A-02). Phân quyền ở CRM service.',
            'CrmLead', 1, 'New', @LeadSchemaJson, 1, SYSUTCDATETIME());

    INSERT INTO [dbo].[Wf_DefinitionVersions] ([Id], [DefinitionId], [Version], [InitialState], [DefinitionJson], [Status], [PublishedAtUtc])
    VALUES (NEWID(), @LeadDefId, 1, 'New', @LeadSchemaJson, 'Published', SYSUTCDATETIME());
END;
GO

-- =========================================================================
-- 3. QUYỀN crm.lead.own
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES ('crm.lead.own', N'Làm việc với lead được giao', 'CRM',
               N'Xem, sửa, ghi nhật ký tư vấn cho lead đang giao cho chính mình (không cần quyền theo phạm vi)'))
      AS src ([Code], [Name], [Module], [Description])
ON (target.[Code] = src.[Code])
WHEN MATCHED THEN UPDATE SET target.[Name] = src.[Name], target.[Description] = src.[Description]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Module], [Description], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Module], src.[Description], SYSUTCDATETIME());
GO

DECLARE @AdminGroupId UNIQUEIDENTIFIER;
SELECT TOP 1 @AdminGroupId = [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = 'ADMINISTRATORS';
IF @AdminGroupId IS NOT NULL
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT @AdminGroupId, p.[Id], SYSUTCDATETIME()
    FROM [dbo].[Identity_Permissions] p
    WHERE p.[Code] = 'crm.lead.own'
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
GO

-- =========================================================================
-- 4. MÃ LEAD
-- =========================================================================
IF NOT EXISTS (SELECT 1 FROM sys.sequences WHERE [name] = 'seq_Crm_LeadCode')
    CREATE SEQUENCE [dbo].[seq_Crm_LeadCode] AS INT START WITH 1 INCREMENT BY 1 NO CYCLE;
GO

-- =========================================================================
-- 5. PHẠM VI XEM LEAD
--    Thấy lead khi: thuộc nhóm ADMINISTRATORS; hoặc có crm.lead.view trong phạm vi lead (Global / pháp nhân /
--    khối, kể cả chi nhánh thuộc khối / chi nhánh); hoặc lead giao cho mình và có crm.lead.own.
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Crm_VisibleLeads] (@UserId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
(
    SELECT l.[Id]
    FROM [dbo].[Crm_Leads] l
    WHERE l.[IsDeleted] = 0
      AND l.[MergedIntoLeadId] IS NULL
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
                AND p.[Code] = 'crm.lead.view'
                AND (
                    g.[ScopeType] = 'Global'
                    OR (g.[ScopeType] = 'LegalEntity' AND m.[ScopeLegalEntityId] = l.[ScopeLegalEntityId])
                    OR (g.[ScopeType] = 'BusinessUnit' AND (
                        m.[ScopeBusinessUnitId] = l.[ScopeBusinessUnitId]
                        OR EXISTS (SELECT 1 FROM [dbo].[Org_Branches] b
                                   WHERE b.[Id] = l.[ScopeBranchId] AND b.[BusinessUnitId] = m.[ScopeBusinessUnitId])))
                    OR (g.[ScopeType] = 'Branch' AND m.[ScopeBranchId] = l.[ScopeBranchId])
                ))
          OR (
              l.[AssignedToUserId] = @UserId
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

-- =========================================================================
-- 6. SP ĐỌC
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
    SET @SortBy = ISNULL(NULLIF(LTRIM(RTRIM(@SortBy)), N''), N'CreatedAt');
    SET @SortOrder = CASE WHEN UPPER(@SortOrder) = N'ASC' THEN N'ASC' ELSE N'DESC' END;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    DECLARE @SearchDigits NVARCHAR(200) = REPLACE(REPLACE(REPLACE(REPLACE(@SearchTerm, N' ', N''), N'.', N''), N'-', N''), N'+84', N'0');

    SELECT l.[Id]
    INTO #Rows
    FROM [dbo].[fn_Crm_VisibleLeads](@CurrentUserId) v
    JOIN [dbo].[Crm_Leads] l ON l.[Id] = v.[Id]
    WHERE (@Status IS NULL OR l.[Status] = @Status)
      AND (@ProgramId IS NULL OR l.[ProgramId] = @ProgramId)
      AND (@AssignedToUserId IS NULL OR l.[AssignedToUserId] = @AssignedToUserId)
      AND (@Mine = 0 OR l.[AssignedToUserId] = @CurrentUserId)
      AND (@Unassigned = 0 OR l.[AssignedToUserId] IS NULL)
      AND (@BusinessUnitId IS NULL OR l.[ScopeBusinessUnitId] = @BusinessUnitId)
      AND (@BranchId IS NULL OR l.[ScopeBranchId] = @BranchId)
      AND (
          @SearchTerm IS NULL
          OR l.[FullName] LIKE N'%' + @SearchTerm + N'%'
          OR l.[LeadCode] LIKE N'%' + @SearchTerm + N'%'
          OR l.[Email] LIKE N'%' + @SearchTerm + N'%'
          OR (LEN(@SearchDigits) >= 4 AND REPLACE(REPLACE(REPLACE(REPLACE(l.[PhoneNumber], N' ', N''), N'.', N''), N'-', N''), N'+84', N'0') LIKE N'%' + @SearchDigits + N'%')
      );

    SELECT @TotalCount = COUNT(1) FROM #Rows;

    SELECT
        l.[Id], l.[LeadCode], l.[FullName], l.[PhoneNumber] AS [Phone], l.[Email], l.[Status], l.[PriorityTier],
        l.[ProgramId], prg.[Code] AS [ProgramCode], prg.[Name] AS [ProgramName], l.[TargetProgram],
        l.[AssignedToUserId], au.[FullName] AS [AssignedToName],
        l.[ScopeBusinessUnitId], bu.[Name] AS [ScopeBusinessUnitName],
        l.[ScopeBranchId], br.[Name] AS [ScopeBranchName],
        l.[TouchpointCount], l.[LastInteractedAtUtc], l.[CreatedAtUtc]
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

CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_Lead_GetById]
    @Id UNIQUEIDENTIFIER,
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Visible BIT = CASE WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Crm_VisibleLeads](@CurrentUserId) v WHERE v.[Id] = @Id) THEN 1 ELSE 0 END;
    DECLARE @WfInstanceId UNIQUEIDENTIFIER = (SELECT [WfInstanceId] FROM [dbo].[Crm_Leads] WHERE [Id] = @Id AND @Visible = 1);

    -- 1. Header
    SELECT
        l.[Id], l.[LeadCode], l.[FullName], l.[PhoneNumber] AS [Phone], l.[PhoneE164], l.[Email], l.[Status], l.[PriorityTier],
        l.[ProgramId], prg.[Code] AS [ProgramCode], prg.[Name] AS [ProgramName], l.[TargetProgram],
        l.[AssignedToUserId], au.[FullName] AS [AssignedToName], l.[AssignedAtUtc],
        l.[ScopeLegalEntityId], le.[Name] AS [ScopeLegalEntityName],
        l.[ScopeBusinessUnitId], bu.[Name] AS [ScopeBusinessUnitName],
        l.[ScopeBranchId], br.[Name] AS [ScopeBranchName],
        l.[SubmitterRelation], l.[ConsentSummary], l.[BrandCode],
        l.[CampaignId], cp.[Name] AS [CampaignName], l.[ReferralCode],
        l.[TouchpointCount], l.[LastInteractedAtUtc], l.[FirstContactedAtUtc], l.[CreatedAtUtc],
        l.[IsRecycled], l.[OriginalLeadId], l.[WfInstanceId],
        CONVERT(VARCHAR(50), (SELECT CAST(l.[RowVersion] AS VARBINARY(8)) FOR XML PATH(''), BINARY BASE64)) AS [RowVersion]
    FROM [dbo].[Crm_Leads] l
    LEFT JOIN [dbo].[Crm_Programs] prg ON prg.[Id] = l.[ProgramId]
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = l.[AssignedToUserId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = l.[ScopeLegalEntityId]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = l.[ScopeBusinessUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = l.[ScopeBranchId]
    LEFT JOIN [dbo].[Crm_Campaigns] cp ON cp.[Id] = l.[CampaignId]
    WHERE l.[Id] = @Id AND @Visible = 1;

    -- 2. Touchpoints
    SELECT t.[Id], t.[UtmSource], t.[UtmMedium], t.[UtmCampaign], t.[LandingPageUrl], t.[IngestedAtUtc]
    FROM [dbo].[Crm_LeadTouchpoints] t
    WHERE t.[LeadId] = @Id AND t.[IsDeleted] = 0 AND @Visible = 1
    ORDER BY t.[IngestedAtUtc] DESC;

    -- 3. Nhật ký tư vấn
    SELECT c.[Id], c.[LeadId], c.[CounselorUserId], cu.[FullName] AS [CounselorName], c.[Channel], c.[CallOutcome],
           c.[Notes], c.[FollowUpDateUtc], c.[DurationSeconds], c.[CreatedAtUtc]
    FROM [dbo].[Crm_ConsultationLogs] c
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = c.[CounselorUserId]
    WHERE c.[LeadId] = @Id AND c.[IsDeleted] = 0 AND @Visible = 1
    ORDER BY c.[CreatedAtUtc] DESC;

    -- 4. Lịch sử vòng đời
    SELECT h.[Action], h.[FromState], h.[ToState], h.[ActorUserId], hu.[FullName] AS [ActorName], h.[Comments], h.[OccurredAtUtc]
    FROM [dbo].[Wf_History] h
    LEFT JOIN [dbo].[Identity_Users] hu ON hu.[Id] = h.[ActorUserId]
    WHERE @WfInstanceId IS NOT NULL AND h.[InstanceId] = @WfInstanceId
    ORDER BY h.[OccurredAtUtc] DESC;
END;
GO

-- Người nhận lead được: còn hoạt động, có crm.lead.own hoặc crm.lead.edit với phạm vi bao trùm khối/chi nhánh.
CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_Lead_GetAssignableUsers]
    @BusinessUnitId UNIQUEIDENTIFIER,
    @BranchId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @LegalEntityId UNIQUEIDENTIFIER = (SELECT [LegalEntityId] FROM [dbo].[Org_BusinessUnits] WHERE [Id] = @BusinessUnitId);

    SELECT DISTINCT u.[Id] AS [UserId], u.[FullName], u.[Email]
    FROM [dbo].[Identity_Users] u
    JOIN [dbo].[Identity_UserGroupMembers] m ON m.[UserId] = u.[Id]
    JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
    JOIN [dbo].[Identity_UserGroupPermissions] gp ON gp.[UserGroupId] = g.[Id]
    JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId]
    WHERE u.[IsActive] = 1 AND g.[IsActive] = 1
      AND p.[Code] IN ('crm.lead.own', 'crm.lead.edit')
      AND (
          g.[ScopeType] = 'Global'
          OR (g.[ScopeType] = 'LegalEntity' AND m.[ScopeLegalEntityId] = @LegalEntityId)
          OR (g.[ScopeType] = 'BusinessUnit' AND m.[ScopeBusinessUnitId] = @BusinessUnitId)
          OR (g.[ScopeType] = 'Branch' AND (
                (@BranchId IS NOT NULL AND m.[ScopeBranchId] = @BranchId)
                OR (@BranchId IS NULL AND EXISTS (SELECT 1 FROM [dbo].[Org_Branches] b
                                                  WHERE b.[Id] = m.[ScopeBranchId] AND b.[BusinessUnitId] = @BusinessUnitId))))
      )
    ORDER BY u.[FullName];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_LostReason_GetList]
AS
BEGIN
    SET NOCOUNT ON;
    SELECT r.[Id], r.[Code], r.[ReasonText], r.[Category]
    FROM [dbo].[Crm_LostReasons] r
    WHERE r.[IsActive] = 1 AND r.[IsDeleted] = 0 AND r.[PipelineId] IS NULL
    ORDER BY r.[OrderIndex], r.[ReasonText];
END;
GO

PRINT '--- Migration 20261130_0079 completed ---';
GO
