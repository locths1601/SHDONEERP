-- =========================================================================
-- MIGRATION: 20261201_0092_CrmPhaseB2Sla.sql
-- Module: CRM — Phase B, Sprint B2 (FEAT-15: SLA phản hồi lead + phân bổ vòng tròn)
-- Thiết kế: docs/business/02_CRM/CRM_PHASE_B_SPECIFICATION.md (§5.2, §6.6, BR-CRM-004/006/034/035, SCR-CRM-13)
-- Mô tả:
--   1. Crm_SlaPolicies (theo khối + mức ưu tiên; NULL = mặc định toàn hệ thống), Crm_SlaViolations,
--      Crm_AssignmentPools + Crm_AssignmentPoolMembers.
--   2. Crm_Leads: SlaPolicyId, ReinteractedAtUtc.
--   3. Seed chính sách mặc định Hot 15' / Warm 120' / Cold 1440' (phút làm việc), cảnh báo 50,80 %, thu hồi sau 120'.
--   4. Quyền crm.sla.view / crm.sla.manage; feature crm.leads.sla → /crm/leads/sla.
--   5. SP: danh sách lead (thêm @SlaState, cột SLA, sắp xếp SlaDeadline), SLA của một lead, chính sách,
--      nhóm phân bổ (danh sách / chi tiết), báo cáo vi phạm theo người.
-- Safety: Idempotent (IF NOT EXISTS / MERGE / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261201_0092: CRM Phase B2 SLA ---';
GO

-- =========================================================================
-- 1. BẢNG
-- =========================================================================
IF OBJECT_ID('dbo.Crm_SlaPolicies', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_SlaPolicies] (
        [Id]                   UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_SlaPolicies_Id] DEFAULT NEWSEQUENTIALID(),
        [BusinessUnitId]       UNIQUEIDENTIFIER NULL,
        [PriorityTier]         NVARCHAR(10)     NOT NULL,
        [FirstResponseMinutes] INT              NOT NULL,
        [WarnAtPercents]       NVARCHAR(20)     NOT NULL CONSTRAINT [DF_Crm_SlaPolicies_Warn] DEFAULT N'50,80',
        [ReclaimAfterMinutes]  INT              NULL,
        [IsActive]             BIT              NOT NULL CONSTRAINT [DF_Crm_SlaPolicies_IsActive] DEFAULT 1,
        [CreatedAtUtc]         DATETIME2(7)     NOT NULL CONSTRAINT [DF_Crm_SlaPolicies_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]         DATETIME2(7)     NULL,
        [UpdatedByUserId]      UNIQUEIDENTIFIER NULL,
        [RowVersion]           ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Crm_SlaPolicies] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Crm_SlaPolicies_BusinessUnit] FOREIGN KEY ([BusinessUnitId]) REFERENCES [dbo].[Org_BusinessUnits] ([Id]),
        CONSTRAINT [CK_Crm_SlaPolicies_Tier] CHECK ([PriorityTier] IN (N'Hot', N'Warm', N'Cold')),
        CONSTRAINT [CK_Crm_SlaPolicies_Minutes] CHECK ([FirstResponseMinutes] BETWEEN 1 AND 43200),
        CONSTRAINT [CK_Crm_SlaPolicies_Reclaim] CHECK ([ReclaimAfterMinutes] IS NULL OR [ReclaimAfterMinutes] BETWEEN 0 AND 43200)
    );
    CREATE UNIQUE INDEX [IX_Crm_SlaPolicies_BusinessUnitId_PriorityTier] ON [dbo].[Crm_SlaPolicies] ([BusinessUnitId], [PriorityTier]);
END
GO

IF OBJECT_ID('dbo.Crm_SlaViolations', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_SlaViolations] (
        [Id]               UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_SlaViolations_Id] DEFAULT NEWSEQUENTIALID(),
        [LeadId]           UNIQUEIDENTIFIER NOT NULL,
        [AssignedToUserId] UNIQUEIDENTIFIER NOT NULL,
        [AssignedAtUtc]    DATETIME2(7)     NOT NULL,
        [SlaDeadlineUtc]   DATETIME2(7)     NOT NULL,
        [BreachedAtUtc]    DATETIME2(7)     NOT NULL,
        [ReclaimedAtUtc]   DATETIME2(7)     NULL,
        [MinutesOverdue]   INT              NOT NULL CONSTRAINT [DF_Crm_SlaViolations_MinutesOverdue] DEFAULT 0,
        [PolicyId]         UNIQUEIDENTIFIER NULL,
        [PriorityTier]     NVARCHAR(10)     NOT NULL,
        [BusinessUnitId]   UNIQUEIDENTIFIER NOT NULL,
        CONSTRAINT [PK_Crm_SlaViolations] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Crm_SlaViolations_Lead] FOREIGN KEY ([LeadId]) REFERENCES [dbo].[Crm_Leads] ([Id])
    );
    CREATE INDEX [IX_Crm_SlaViolations_LeadId] ON [dbo].[Crm_SlaViolations] ([LeadId]);
    CREATE INDEX [IX_Crm_SlaViolations_AssignedToUserId_BreachedAtUtc] ON [dbo].[Crm_SlaViolations] ([AssignedToUserId], [BreachedAtUtc]);
END
GO

IF OBJECT_ID('dbo.Crm_AssignmentPools', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_AssignmentPools] (
        [Id]                 UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_AssignmentPools_Id] DEFAULT NEWSEQUENTIALID(),
        [Code]               NVARCHAR(40)     NOT NULL,
        [Name]               NVARCHAR(200)    NOT NULL,
        [BusinessUnitId]     UNIQUEIDENTIFIER NOT NULL,
        [BranchId]           UNIQUEIDENTIFIER NULL,
        [ProgramId]          UNIQUEIDENTIFIER NULL,
        [Strategy]           NVARCHAR(20)     NOT NULL CONSTRAINT [DF_Crm_AssignmentPools_Strategy] DEFAULT N'RoundRobin',
        [WipLimit]           INT              NOT NULL CONSTRAINT [DF_Crm_AssignmentPools_WipLimit] DEFAULT 50,
        [IsActive]           BIT              NOT NULL CONSTRAINT [DF_Crm_AssignmentPools_IsActive] DEFAULT 1,
        [LastAssignedUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc]       DATETIME2(7)     NOT NULL CONSTRAINT [DF_Crm_AssignmentPools_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]       DATETIME2(7)     NULL,
        [UpdatedByUserId]    UNIQUEIDENTIFIER NULL,
        [RowVersion]         ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Crm_AssignmentPools] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Crm_AssignmentPools_BusinessUnit] FOREIGN KEY ([BusinessUnitId]) REFERENCES [dbo].[Org_BusinessUnits] ([Id]),
        CONSTRAINT [FK_Crm_AssignmentPools_Branch] FOREIGN KEY ([BranchId]) REFERENCES [dbo].[Org_Branches] ([Id]),
        CONSTRAINT [FK_Crm_AssignmentPools_Program] FOREIGN KEY ([ProgramId]) REFERENCES [dbo].[Crm_Programs] ([Id]),
        CONSTRAINT [CK_Crm_AssignmentPools_Strategy] CHECK ([Strategy] IN (N'RoundRobin')),
        CONSTRAINT [CK_Crm_AssignmentPools_Wip] CHECK ([WipLimit] BETWEEN 1 AND 10000)
    );
    CREATE UNIQUE INDEX [IX_Crm_AssignmentPools_Code] ON [dbo].[Crm_AssignmentPools] ([Code]);
END
GO

IF OBJECT_ID('dbo.Crm_AssignmentPoolMembers', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_AssignmentPoolMembers] (
        [Id]           UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_AssignmentPoolMembers_Id] DEFAULT NEWSEQUENTIALID(),
        [PoolId]       UNIQUEIDENTIFIER NOT NULL,
        [UserId]       UNIQUEIDENTIFIER NOT NULL,
        [IsActive]     BIT              NOT NULL CONSTRAINT [DF_Crm_AssignmentPoolMembers_IsActive] DEFAULT 1,
        [DisplayOrder] INT              NOT NULL CONSTRAINT [DF_Crm_AssignmentPoolMembers_DisplayOrder] DEFAULT 0,
        CONSTRAINT [PK_Crm_AssignmentPoolMembers] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Crm_AssignmentPoolMembers_Pool] FOREIGN KEY ([PoolId]) REFERENCES [dbo].[Crm_AssignmentPools] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_Crm_AssignmentPoolMembers_User] FOREIGN KEY ([UserId]) REFERENCES [dbo].[Identity_Users] ([Id])
    );
    CREATE UNIQUE INDEX [IX_Crm_AssignmentPoolMembers_PoolId_UserId] ON [dbo].[Crm_AssignmentPoolMembers] ([PoolId], [UserId]);
END
GO

-- =========================================================================
-- 2. CỘT MỚI TRÊN Crm_Leads
-- =========================================================================
IF COL_LENGTH('dbo.Crm_Leads', 'SlaPolicyId') IS NULL
    ALTER TABLE [dbo].[Crm_Leads] ADD [SlaPolicyId] UNIQUEIDENTIFIER NULL;
GO
IF COL_LENGTH('dbo.Crm_Leads', 'ReinteractedAtUtc') IS NULL
    ALTER TABLE [dbo].[Crm_Leads] ADD [ReinteractedAtUtc] DATETIME2(7) NULL;
GO

-- =========================================================================
-- 3. CHÍNH SÁCH MẶC ĐỊNH (BR-CRM-004 / BR-CRM-006)
-- =========================================================================
MERGE [dbo].[Crm_SlaPolicies] AS target
USING (VALUES (N'Hot', 15), (N'Warm', 120), (N'Cold', 1440)) AS src ([PriorityTier], [FirstResponseMinutes])
ON target.[BusinessUnitId] IS NULL AND target.[PriorityTier] = src.[PriorityTier]
WHEN NOT MATCHED THEN
    INSERT ([Id], [BusinessUnitId], [PriorityTier], [FirstResponseMinutes], [WarnAtPercents], [ReclaimAfterMinutes], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), NULL, src.[PriorityTier], src.[FirstResponseMinutes], N'50,80', 120, 1, SYSUTCDATETIME());
GO

-- =========================================================================
-- 4. QUYỀN + FEATURE
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('crm.sla.view',   N'Xem SLA & phân bổ lead', 'CRM', N'Xem chính sách SLA, nhóm phân bổ và báo cáo vi phạm SLA'),
    ('crm.sla.manage', N'Cấu hình SLA & phân bổ lead', 'CRM', N'Sửa chính sách SLA theo khối, nhóm phân bổ vòng tròn và thành viên'))
    AS src ([Code], [Name], [Module], [Description])
ON target.[Code] = src.[Code]
WHEN MATCHED THEN UPDATE SET target.[Name] = src.[Name], target.[Module] = src.[Module], target.[Description] = src.[Description]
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
    WHERE p.[Code] IN ('crm.sla.view', 'crm.sla.manage')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
GO

IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL
    UPDATE [dbo].[System_Features]
    SET [Name] = N'SLA & phân bổ lead',
        [Description] = N'Chính sách SLA phản hồi theo khối, nhóm phân bổ vòng tròn, báo cáo vi phạm (SCR-CRM-13, FEAT-15)',
        [RoutePath] = '/crm/leads/sla', [ApiEndpoint] = '/api/v1/crm/sla', [ComponentKey] = 'CrmSlaPage', [Status] = 'Active'
    WHERE [Code] = 'crm.leads.sla';
GO

-- =========================================================================
-- 5. SP ĐỌC
-- =========================================================================

-- 5.1 Danh sách lead — thêm @SlaState (Running | Breached), cột SLA, sắp xếp SlaDeadline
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
    @SlaState NVARCHAR(20) = NULL,
    @ReinteractedOnly BIT = 0,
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
    SET @SlaState = NULLIF(LTRIM(RTRIM(@SlaState)), N'');
    SET @SortBy = ISNULL(NULLIF(LTRIM(RTRIM(@SortBy)), N''), N'CreatedAt');
    SET @SortOrder = CASE WHEN UPPER(@SortOrder) = N'ASC' THEN N'ASC' ELSE N'DESC' END;

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    DECLARE @NowUtc DATETIME2(7) = SYSUTCDATETIME();
    DECLARE @SearchDigits NVARCHAR(200) = REPLACE(REPLACE(REPLACE(REPLACE(@SearchTerm, N' ', N''), N'.', N''), N'-', N''), N'+84', N'0');

    SELECT l.[Id],
           (SELECT COUNT(1) FROM [dbo].[Crm_LeadLinks] k
            JOIN [dbo].[Crm_Leads] x ON x.[Id] = CASE WHEN k.[LeadId] = l.[Id] THEN k.[LinkedLeadId] ELSE k.[LeadId] END
            WHERE (k.[LeadId] = l.[Id] OR k.[LinkedLeadId] = l.[Id])
              AND k.[LinkType] = N'PossibleDuplicate' AND x.[IsDeleted] = 0 AND x.[MergedIntoLeadId] IS NULL) AS [PossibleDuplicateCount],
           CASE
               WHEN l.[Status] <> N'Assigned' OR l.[SlaDeadlineUtc] IS NULL THEN NULL
               WHEN l.[FirstContactedAtUtc] IS NOT NULL AND l.[FirstContactedAtUtc] >= l.[AssignedAtUtc] THEN NULL
               WHEN l.[IsSlaBreached] = 1 OR l.[SlaDeadlineUtc] < @NowUtc THEN N'Breached'
               ELSE N'Running'
           END AS [SlaState]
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
      AND (@ReinteractedOnly = 0 OR l.[ReinteractedAtUtc] IS NOT NULL)
      AND (
          @SearchTerm IS NULL
          OR l.[FullName] LIKE N'%' + @SearchTerm + N'%'
          OR l.[LeadCode] LIKE N'%' + @SearchTerm + N'%'
          OR l.[Email] LIKE N'%' + @SearchTerm + N'%'
          OR (LEN(@SearchDigits) >= 4 AND REPLACE(REPLACE(REPLACE(REPLACE(l.[PhoneNumber], N' ', N''), N'.', N''), N'-', N''), N'+84', N'0') LIKE N'%' + @SearchDigits + N'%')
      );

    IF @PossibleDuplicateOnly = 1
        DELETE FROM #Rows WHERE [PossibleDuplicateCount] = 0;
    IF @SlaState IS NOT NULL
        DELETE FROM #Rows WHERE [SlaState] IS NULL OR [SlaState] <> @SlaState;

    SELECT @TotalCount = COUNT(1) FROM #Rows;

    SELECT
        l.[Id], l.[LeadCode], l.[FullName], l.[PhoneNumber] AS [Phone], l.[Email], l.[Status], l.[PriorityTier],
        l.[ProgramId], prg.[Code] AS [ProgramCode], prg.[Name] AS [ProgramName], l.[TargetProgram],
        l.[AssignedToUserId], au.[FullName] AS [AssignedToName],
        l.[ScopeBusinessUnitId], bu.[Name] AS [ScopeBusinessUnitName],
        l.[ScopeBranchId], br.[Name] AS [ScopeBranchName],
        l.[TouchpointCount], l.[LastInteractedAtUtc], l.[CreatedAtUtc],
        r.[PossibleDuplicateCount],
        l.[AssignedAtUtc], l.[SlaDeadlineUtc], l.[IsSlaBreached], r.[SlaState], l.[ReinteractedAtUtc]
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
        -- SlaDeadline: lead đang chạy SLA lên trước, hạn gần nhất trước (theo chiều ASC)
        CASE WHEN @SortBy = N'SlaDeadline' THEN CASE WHEN r.[SlaState] IS NULL THEN 1 ELSE 0 END END ASC,
        CASE WHEN @SortOrder = N'ASC' AND @SortBy = N'SlaDeadline' THEN l.[SlaDeadlineUtc] END ASC,
        CASE WHEN @SortOrder = N'DESC' AND @SortBy = N'SlaDeadline' THEN l.[SlaDeadlineUtc] END DESC,
        CASE WHEN @SortOrder = N'ASC' AND @SortBy NOT IN (N'FullName', N'LeadCode', N'LastInteractedAt', N'SlaDeadline') THEN l.[CreatedAtUtc] END ASC,
        CASE WHEN @SortOrder = N'DESC' AND @SortBy NOT IN (N'FullName', N'LeadCode', N'LastInteractedAt', N'SlaDeadline') THEN l.[CreatedAtUtc] END DESC,
        l.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #Rows;
END;
GO

-- 5.2 SLA của một lead (dải SLA trên trang lead) — chỉ trả khi người xem thấy lead
CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_Lead_GetSla]
    @CurrentUserId UNIQUEIDENTIFIER,
    @LeadId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT l.[Id] AS [LeadId], l.[Status], l.[PriorityTier], l.[AssignedToUserId], l.[AssignedAtUtc], l.[SlaDeadlineUtc],
           l.[IsSlaBreached], l.[FirstContactedAtUtc], l.[ScopeLegalEntityId], l.[ScopeBusinessUnitId], l.[ScopeBranchId],
           (SELECT COUNT(1) FROM [dbo].[Crm_SlaViolations] sv WHERE sv.[LeadId] = l.[Id]) AS [ViolationCount]
    FROM [dbo].[fn_Crm_VisibleLeads](@CurrentUserId) v
    JOIN [dbo].[Crm_Leads] l ON l.[Id] = v.[Id]
    WHERE l.[Id] = @LeadId;
END;
GO

-- 5.3 Chính sách SLA
CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_SlaPolicy_GetList]
AS
BEGIN
    SET NOCOUNT ON;

    SELECT p.[Id], p.[BusinessUnitId], bu.[Name] AS [BusinessUnitName], p.[PriorityTier], p.[FirstResponseMinutes], p.[WarnAtPercents],
           p.[ReclaimAfterMinutes], p.[IsActive], CAST(0 AS BIT) AS [IsDefaultInCode], p.[RowVersion] AS [RowVersionBytes]
    FROM [dbo].[Crm_SlaPolicies] p
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = p.[BusinessUnitId]
    ORDER BY CASE WHEN p.[BusinessUnitId] IS NULL THEN 0 ELSE 1 END, bu.[Name],
             CASE p.[PriorityTier] WHEN N'Hot' THEN 0 WHEN N'Warm' THEN 1 ELSE 2 END;
END;
GO

-- 5.4 Nhóm phân bổ
CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_AssignmentPool_GetList]
    @BusinessUnitId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT p.[Id], p.[Code], p.[Name], p.[BusinessUnitId], bu.[Name] AS [BusinessUnitName], p.[BranchId], br.[Name] AS [BranchName],
           p.[ProgramId], prg.[Name] AS [ProgramName], p.[WipLimit], p.[IsActive],
           (SELECT COUNT(1) FROM [dbo].[Crm_AssignmentPoolMembers] m WHERE m.[PoolId] = p.[Id] AND m.[IsActive] = 1) AS [MemberCount],
           lu.[FullName] AS [LastAssignedName], p.[RowVersion] AS [RowVersionBytes]
    FROM [dbo].[Crm_AssignmentPools] p
    JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = p.[BusinessUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = p.[BranchId]
    LEFT JOIN [dbo].[Crm_Programs] prg ON prg.[Id] = p.[ProgramId]
    LEFT JOIN [dbo].[Identity_Users] lu ON lu.[Id] = p.[LastAssignedUserId]
    WHERE (@BusinessUnitId IS NULL OR p.[BusinessUnitId] = @BusinessUnitId)
    ORDER BY bu.[Name], p.[Name];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_AssignmentPool_GetById]
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT p.[Id], p.[Code], p.[Name], p.[BusinessUnitId], bu.[Name] AS [BusinessUnitName], p.[BranchId], br.[Name] AS [BranchName],
           p.[ProgramId], prg.[Name] AS [ProgramName], p.[WipLimit], p.[IsActive],
           (SELECT COUNT(1) FROM [dbo].[Crm_AssignmentPoolMembers] m WHERE m.[PoolId] = p.[Id] AND m.[IsActive] = 1) AS [MemberCount],
           lu.[FullName] AS [LastAssignedName], p.[RowVersion] AS [RowVersionBytes]
    FROM [dbo].[Crm_AssignmentPools] p
    JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = p.[BusinessUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = p.[BranchId]
    LEFT JOIN [dbo].[Crm_Programs] prg ON prg.[Id] = p.[ProgramId]
    LEFT JOIN [dbo].[Identity_Users] lu ON lu.[Id] = p.[LastAssignedUserId]
    WHERE p.[Id] = @Id;

    SELECT m.[UserId], u.[FullName], m.[IsActive],
           (SELECT COUNT(1) FROM [dbo].[Crm_Leads] l
            WHERE l.[AssignedToUserId] = m.[UserId] AND l.[IsDeleted] = 0 AND l.[MergedIntoLeadId] IS NULL
              AND l.[Status] IN (N'Assigned', N'Contacted', N'Qualified')) AS [OpenLeadCount]
    FROM [dbo].[Crm_AssignmentPoolMembers] m
    JOIN [dbo].[Identity_Users] u ON u.[Id] = m.[UserId]
    WHERE m.[PoolId] = @Id
    ORDER BY m.[DisplayOrder], u.[FullName];
END;
GO

-- 5.5 Báo cáo vi phạm SLA theo người phụ trách (lead người xem thấy được)
--     AssignedCount / AvgFirstResponseMinutes: lead có lần giao hiện tại trong khoảng; thời gian phản hồi tính theo đồng hồ thực.
CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_SlaViolation_GetReport]
    @CurrentUserId UNIQUEIDENTIFIER,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @From DATETIME2(7) = CAST(ISNULL(@FromDate, DATEADD(DAY, -30, CAST(SYSUTCDATETIME() AS DATE))) AS DATETIME2(7));
    DECLARE @To DATETIME2(7) = DATEADD(DAY, 1, CAST(ISNULL(@ToDate, CAST(SYSUTCDATETIME() AS DATE)) AS DATETIME2(7)));

    SELECT v.[Id] INTO #Visible FROM [dbo].[fn_Crm_VisibleLeads](@CurrentUserId) v;

    ;WITH Assigned AS (
        SELECT l.[AssignedToUserId] AS [UserId], COUNT(1) AS [AssignedCount],
               AVG(CASE WHEN l.[FirstContactedAtUtc] >= l.[AssignedAtUtc]
                        THEN CAST(DATEDIFF(SECOND, l.[AssignedAtUtc], l.[FirstContactedAtUtc]) AS FLOAT) / 60.0 END) AS [AvgFirstResponseMinutes]
        FROM [dbo].[Crm_Leads] l
        JOIN #Visible vi ON vi.[Id] = l.[Id]
        WHERE l.[AssignedToUserId] IS NOT NULL AND l.[AssignedAtUtc] >= @From AND l.[AssignedAtUtc] < @To
          AND (@BusinessUnitId IS NULL OR l.[ScopeBusinessUnitId] = @BusinessUnitId)
        GROUP BY l.[AssignedToUserId]
    ),
    Breaches AS (
        SELECT sv.[AssignedToUserId] AS [UserId], COUNT(1) AS [BreachedCount],
               SUM(CASE WHEN sv.[ReclaimedAtUtc] IS NOT NULL THEN 1 ELSE 0 END) AS [ReclaimedCount]
        FROM [dbo].[Crm_SlaViolations] sv
        JOIN #Visible vi ON vi.[Id] = sv.[LeadId]
        WHERE sv.[BreachedAtUtc] >= @From AND sv.[BreachedAtUtc] < @To
          AND (@BusinessUnitId IS NULL OR sv.[BusinessUnitId] = @BusinessUnitId)
        GROUP BY sv.[AssignedToUserId]
    )
    SELECT u.[Id] AS [UserId], u.[FullName],
           ISNULL(a.[AssignedCount], 0) AS [AssignedCount],
           ISNULL(b.[BreachedCount], 0) AS [BreachedCount],
           ISNULL(b.[ReclaimedCount], 0) AS [ReclaimedCount],
           a.[AvgFirstResponseMinutes]
    FROM (SELECT [UserId] FROM Assigned UNION SELECT [UserId] FROM Breaches) x
    JOIN [dbo].[Identity_Users] u ON u.[Id] = x.[UserId]
    LEFT JOIN Assigned a ON a.[UserId] = x.[UserId]
    LEFT JOIN Breaches b ON b.[UserId] = x.[UserId]
    ORDER BY ISNULL(b.[BreachedCount], 0) DESC, u.[FullName];

    DROP TABLE #Visible;
END;
GO

PRINT '--- Migration 20261201_0092 completed ---';
GO
