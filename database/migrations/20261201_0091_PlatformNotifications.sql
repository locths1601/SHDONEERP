-- =========================================================================
-- MIGRATION: 20261201_0091_PlatformNotifications.sql
-- Module: Platform (NOTIFICATION) — CRM Phase B, Sprint B1 (DEC-15 / AS-B-02)
-- Thiết kế: docs/business/02_CRM/CRM_PHASE_B_SPECIFICATION.md (§5.1 D, §6.4, §8)
-- Mô tả:
--   1. Ntf_EventDefinitions / Ntf_Notifications (hộp thư) / Ntf_Deliveries (nhật ký gửi) / Ntf_UserPreferences / Ntf_UserSettings.
--   2. Seed 12 sự kiện NTF-CRM (nội dung tiếng Việt, trường trộn {{key}}).
--   3. Quyền system.notification.manage, module NOTIFICATION + feature.
--   4. SP: hộp thư của tôi (phân trang), đếm chưa đọc, danh mục sự kiện, người dùng có quyền trong phạm vi.
-- Safety: Idempotent (IF NOT EXISTS / MERGE / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261201_0091: Platform notifications ---';
GO

IF OBJECT_ID('dbo.Ntf_EventDefinitions', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ntf_EventDefinitions] (
        [Id]                   UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ntf_EventDefinitions_Id] DEFAULT NEWSEQUENTIALID(),
        [Code]                 NVARCHAR(40)     NOT NULL,
        [Module]               NVARCHAR(40)     NOT NULL,
        [Name]                 NVARCHAR(200)    NOT NULL,
        [Severity]             NVARCHAR(10)     NOT NULL CONSTRAINT [DF_Ntf_EventDefinitions_Severity] DEFAULT N'Info',
        [IsMandatory]          BIT              NOT NULL CONSTRAINT [DF_Ntf_EventDefinitions_Mandatory] DEFAULT 0,
        [DefaultChannels]      NVARCHAR(60)     NOT NULL CONSTRAINT [DF_Ntf_EventDefinitions_Channels] DEFAULT N'InApp',
        [TitleTemplate]        NVARCHAR(300)    NOT NULL,
        [BodyTemplate]         NVARCHAR(2000)   NOT NULL CONSTRAINT [DF_Ntf_EventDefinitions_Body] DEFAULT N'',
        [DeepLinkTemplate]     NVARCHAR(500)    NULL,
        [EscalateAfterMinutes] INT              NULL,
        [IsActive]             BIT              NOT NULL CONSTRAINT [DF_Ntf_EventDefinitions_IsActive] DEFAULT 1,
        [CreatedAtUtc]         DATETIME2(7)     NOT NULL CONSTRAINT [DF_Ntf_EventDefinitions_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]         DATETIME2(7)     NULL,
        [UpdatedByUserId]      UNIQUEIDENTIFIER NULL,
        [RowVersion]           ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Ntf_EventDefinitions] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Ntf_EventDefinitions_Code] UNIQUE ([Code]),
        CONSTRAINT [CK_Ntf_EventDefinitions_Severity] CHECK ([Severity] IN (N'Info', N'Warning', N'Critical'))
    );
END;
GO

IF OBJECT_ID('dbo.Ntf_Notifications', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ntf_Notifications] (
        [Id]              UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ntf_Notifications_Id] DEFAULT NEWSEQUENTIALID(),
        [EventCode]       NVARCHAR(40)     NOT NULL,
        [Module]          NVARCHAR(40)     NOT NULL,
        [RecipientUserId] UNIQUEIDENTIFIER NOT NULL,
        [Title]           NVARCHAR(300)    NOT NULL,
        [Body]            NVARCHAR(2000)   NOT NULL,
        [DeepLink]        NVARCHAR(500)    NULL,
        [EntityType]      NVARCHAR(60)     NULL,
        [EntityId]        UNIQUEIDENTIFIER NULL,
        [Severity]        NVARCHAR(10)     NOT NULL,
        [IsRead]          BIT              NOT NULL CONSTRAINT [DF_Ntf_Notifications_IsRead] DEFAULT 0,
        [ReadAtUtc]       DATETIME2(7)     NULL,
        [IsArchived]      BIT              NOT NULL CONSTRAINT [DF_Ntf_Notifications_IsArchived] DEFAULT 0,
        [CorrelationKey]  NVARCHAR(200)    NOT NULL,
        [EscalationLevel] INT              NOT NULL CONSTRAINT [DF_Ntf_Notifications_Escalation] DEFAULT 0,
        [CreatedAtUtc]    DATETIME2(7)     NOT NULL CONSTRAINT [DF_Ntf_Notifications_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Ntf_Notifications] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ntf_Notifications_User] FOREIGN KEY ([RecipientUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [UQ_Ntf_Notifications_Key] UNIQUE ([EventCode], [RecipientUserId], [CorrelationKey])
    );
    CREATE INDEX [IX_Ntf_Notifications_Inbox] ON [dbo].[Ntf_Notifications] ([RecipientUserId], [IsRead], [CreatedAtUtc] DESC) INCLUDE ([IsArchived], [Severity], [Module]);
    CREATE INDEX [IX_Ntf_Notifications_Entity] ON [dbo].[Ntf_Notifications] ([EntityId]) WHERE [EntityId] IS NOT NULL;
END;
GO

IF OBJECT_ID('dbo.Ntf_Deliveries', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ntf_Deliveries] (
        [Id]             UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ntf_Deliveries_Id] DEFAULT NEWSEQUENTIALID(),
        [NotificationId] UNIQUEIDENTIFIER NOT NULL,
        [Channel]        NVARCHAR(10)     NOT NULL,
        [Status]         NVARCHAR(10)     NOT NULL,
        [SkipReason]     NVARCHAR(40)     NULL,
        [EmailMessageId] UNIQUEIDENTIFIER NULL,
        [AttemptedAtUtc] DATETIME2(7)     NOT NULL CONSTRAINT [DF_Ntf_Deliveries_AttemptedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Ntf_Deliveries] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ntf_Deliveries_Notification] FOREIGN KEY ([NotificationId]) REFERENCES [dbo].[Ntf_Notifications] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [CK_Ntf_Deliveries_Channel] CHECK ([Channel] IN (N'InApp', N'Email', N'Digest')),
        CONSTRAINT [CK_Ntf_Deliveries_Status] CHECK ([Status] IN (N'Sent', N'Skipped', N'Pending', N'Failed'))
    );
    CREATE INDEX [IX_Ntf_Deliveries_Notification] ON [dbo].[Ntf_Deliveries] ([NotificationId]);
    CREATE INDEX [IX_Ntf_Deliveries_Pending] ON [dbo].[Ntf_Deliveries] ([Status], [Channel]) WHERE [Status] = N'Pending';
END;
GO

IF OBJECT_ID('dbo.Ntf_UserPreferences', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ntf_UserPreferences] (
        [Id]           UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Ntf_UserPreferences_Id] DEFAULT NEWSEQUENTIALID(),
        [UserId]       UNIQUEIDENTIFIER NOT NULL,
        [EventCode]    NVARCHAR(40)     NOT NULL,
        [Channel]      NVARCHAR(10)     NOT NULL,
        [IsEnabled]    BIT              NOT NULL,
        [UpdatedAtUtc] DATETIME2(7)     NOT NULL CONSTRAINT [DF_Ntf_UserPreferences_UpdatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Ntf_UserPreferences] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Ntf_UserPreferences_User] FOREIGN KEY ([UserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [UQ_Ntf_UserPreferences] UNIQUE ([UserId], [EventCode], [Channel])
    );
END;
GO

IF OBJECT_ID('dbo.Ntf_UserSettings', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Ntf_UserSettings] (
        [UserId]          UNIQUEIDENTIFIER NOT NULL,
        [QuietHoursStart] TIME(0)          NULL,
        [QuietHoursEnd]   TIME(0)          NULL,
        [DigestEnabled]   BIT              NOT NULL CONSTRAINT [DF_Ntf_UserSettings_Digest] DEFAULT 1,
        [DigestTime]      TIME(0)          NOT NULL CONSTRAINT [DF_Ntf_UserSettings_DigestTime] DEFAULT '08:00',
        [TimeZoneId]      NVARCHAR(64)     NULL,
        [UpdatedAtUtc]    DATETIME2(7)     NOT NULL CONSTRAINT [DF_Ntf_UserSettings_UpdatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Ntf_UserSettings] PRIMARY KEY CLUSTERED ([UserId]),
        CONSTRAINT [FK_Ntf_UserSettings_User] FOREIGN KEY ([UserId]) REFERENCES [dbo].[Identity_Users] ([Id])
    );
END;
GO

-- Seed sự kiện NTF-CRM (§6.4) — không ghi đè nội dung admin đã sửa
MERGE [dbo].[Ntf_EventDefinitions] AS target
USING (VALUES
    (N'NTF-CRM-01', N'CRM', N'Lead mới được giao', N'Info', 1, N'InApp',
        N'Bạn được giao lead {{leadCode}}', N'{{actorName}} giao lead {{leadName}} ({{leadCode}}) cho bạn.', N'/crm/leads/{{leadId}}', NULL),
    (N'NTF-CRM-02', N'CRM', N'Lead Hot được giao / chưa liên hệ', N'Warning', 1, N'InApp,Email',
        N'Lead Hot {{leadCode}} cần liên hệ ngay', N'Lead {{leadName}} ({{leadCode}}) ưu tiên cao. {{slaText}}', N'/crm/leads/{{leadId}}', NULL),
    (N'NTF-CRM-03', N'CRM', N'SLA sắp vi phạm', N'Warning', 1, N'InApp',
        N'Lead {{leadCode}} sắp quá hạn phản hồi', N'Còn {{remaining}} để liên hệ {{leadName}} (hạn {{dueText}}).', N'/crm/leads/{{leadId}}', NULL),
    (N'NTF-CRM-04', N'CRM', N'Vi phạm SLA / thu hồi lead', N'Critical', 1, N'InApp,Email',
        N'Lead {{leadCode}} quá hạn phản hồi', N'{{leadName}} ({{leadCode}}): {{detail}}', N'/crm/leads/{{leadId}}', 60),
    (N'NTF-CRM-05', N'CRM', N'Nhắc hẹn gọi lại', N'Info', 1, N'InApp',
        N'Sắp tới hẹn gọi lại {{leadName}}', N'Hẹn lúc {{dueText}} — {{note}}', N'/crm/leads/{{leadId}}', NULL),
    (N'NTF-CRM-06', N'CRM', N'Khách nhắn tin đến', N'Info', 0, N'InApp',
        N'{{leadName}} vừa nhắn qua {{channel}}', N'{{preview}}', N'/crm/leads/{{leadId}}', NULL),
    (N'NTF-CRM-07', N'CRM', N'Cơ hội đổi giai đoạn', N'Info', 0, N'InApp',
        N'{{opportunityCode}}: {{fromStage}} → {{toStage}}', N'{{actorName}} chuyển cơ hội {{opportunityCode}} sang {{toStage}}.', N'/crm/opportunities/{{opportunityId}}', NULL),
    (N'NTF-CRM-10', N'CRM', N'Cơ hội lâu không hoạt động', N'Info', 0, N'Digest',
        N'Cơ hội {{opportunityCode}} nằm ở {{toStage}} {{days}} ngày', N'Cần cập nhật cơ hội {{opportunityCode}}.', N'/crm/opportunities/{{opportunityId}}', NULL),
    (N'NTF-CRM-11', N'CRM', N'Sắp hạn kỳ nhập học', N'Warning', 0, N'InApp,Digest',
        N'Kỳ {{intakeName}} còn {{days}} ngày nộp đơn', N'Cơ hội {{opportunityCode}} chưa tới giai đoạn Báo giá.', N'/crm/opportunities/{{opportunityId}}', NULL),
    (N'NTF-CRM-13', N'CRM', N'Khách tương tác lại', N'Info', 0, N'InApp',
        N'{{leadName}} vừa đăng ký lại', N'Lead {{leadCode}} có tương tác mới qua {{channel}}.', N'/crm/leads/{{leadId}}', NULL),
    (N'NTF-CRM-14', N'CRM', N'Khách rút đồng ý / hủy đăng ký', N'Warning', 1, N'InApp',
        N'{{leadName}} rút đồng ý', N'Lead {{leadCode}} rút đồng ý "{{purpose}}" ({{channel}}). Không gửi tin cho mục đích này.', N'/crm/leads/{{leadId}}', NULL),
    (N'NTF-CRM-16', N'CRM', N'Vượt điều kiện giai đoạn', N'Warning', 0, N'InApp',
        N'{{actorName}} vượt điều kiện {{opportunityCode}}', N'Chuyển sang {{toStage}} khi chưa đủ điều kiện. Lý do: {{reason}}', N'/crm/opportunities/{{opportunityId}}', NULL)
) AS src ([Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate], [EscalateAfterMinutes])
ON target.[Code] = src.[Code]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate],
            [EscalateAfterMinutes], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Module], src.[Name], src.[Severity], src.[IsMandatory], src.[DefaultChannels], src.[TitleTemplate],
            src.[BodyTemplate], src.[DeepLinkTemplate], src.[EscalateAfterMinutes], 1, SYSUTCDATETIME());
GO

-- Quyền + registry
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES ('system.notification.manage', N'Quản lý sự kiện thông báo', 'NOTIFICATION', N'Bật / tắt, kênh mặc định, nội dung, leo thang của sự kiện thông báo'))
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
    WHERE p.[Code] = 'system.notification.manage'
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
GO

IF OBJECT_ID('dbo.System_Modules', 'U') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM [dbo].[System_Modules] WHERE [Code] = 'NOTIFICATION')
    INSERT INTO [dbo].[System_Modules] ([Id], [Code], [Name], [Description], [Version], [OrderIndex], [Icon], [Status], [IsActive], [CreatedAtUtc])
    VALUES ('C1000000-0000-0000-0000-000000000021', 'NOTIFICATION', N'Thông báo',
            N'Thông báo nội bộ dùng chung: hộp thư, tùy chọn, email, bản tin (FND-NTF)', '1.0.0', 96, 'Bell', 'Active', 1, SYSUTCDATETIME());
GO

IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM [dbo].[System_Features] WHERE [Code] = 'system.notification')
    INSERT INTO [dbo].[System_Features] ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey],
                                         [Icon], [OrderIndex], [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
    SELECT 'F1000000-0000-0000-0000-000000000131', m.[Id], 'system.notification', N'Thông báo',
           N'Hộp thư, tùy chọn nhận, danh mục sự kiện (SCR-NTF-01, SCR-SYS-NTF)', 'Screen', '/notifications', '/api/v1/notifications',
           'NotificationsPage', 'Bell', 10, '["view","edit"]', 'Active', 'Operations', 'Internal', 1, SYSUTCDATETIME()
    FROM [dbo].[System_Modules] m WHERE m.[Code] = 'NOTIFICATION';
GO

-- Read-side
CREATE OR ALTER PROCEDURE [dbo].[sp_Ntf_Notification_GetMine]
    @CurrentUserId UNIQUEIDENTIFIER,
    @UnreadOnly BIT = 0,
    @Archived BIT = 0,
    @Module NVARCHAR(40) = NULL,
    @Severity NVARCHAR(10) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @CurrentUserId IS NULL RETURN;

    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[Ntf_Notifications] n
    WHERE n.[RecipientUserId] = @CurrentUserId AND n.[IsArchived] = @Archived
      AND (@UnreadOnly = 0 OR n.[IsRead] = 0)
      AND (@Module IS NULL OR n.[Module] = @Module)
      AND (@Severity IS NULL OR n.[Severity] = @Severity);

    SELECT n.[Id], n.[EventCode], n.[Module], n.[Title], n.[Body], n.[DeepLink], n.[EntityType], n.[EntityId], n.[Severity],
           n.[IsRead], n.[IsArchived], n.[CreatedAtUtc], n.[ReadAtUtc]
    FROM [dbo].[Ntf_Notifications] n
    WHERE n.[RecipientUserId] = @CurrentUserId AND n.[IsArchived] = @Archived
      AND (@UnreadOnly = 0 OR n.[IsRead] = 0)
      AND (@Module IS NULL OR n.[Module] = @Module)
      AND (@Severity IS NULL OR n.[Severity] = @Severity)
    ORDER BY n.[CreatedAtUtc] DESC
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ntf_Notification_GetCounts]
    @CurrentUserId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SELECT COUNT(1) AS [Unread],
           ISNULL(SUM(CASE WHEN n.[Severity] = N'Critical' THEN 1 ELSE 0 END), 0) AS [UnreadCritical]
    FROM [dbo].[Ntf_Notifications] n
    WHERE n.[RecipientUserId] = @CurrentUserId AND n.[IsRead] = 0 AND n.[IsArchived] = 0;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ntf_EventDefinition_GetList]
AS
BEGIN
    SET NOCOUNT ON;
    SELECT d.[Id], d.[Code], d.[Module], d.[Name], d.[Severity], d.[IsMandatory], d.[DefaultChannels], d.[TitleTemplate], d.[BodyTemplate],
           d.[DeepLinkTemplate], d.[EscalateAfterMinutes], d.[IsActive],
           (SELECT COUNT(1) FROM [dbo].[Ntf_Notifications] n WHERE n.[EventCode] = d.[Code] AND n.[CreatedAtUtc] >= DATEADD(DAY, -7, SYSUTCDATETIME())) AS [SentLast7Days],
           d.[RowVersion] AS [RowVersionBytes]
    FROM [dbo].[Ntf_EventDefinitions] d
    ORDER BY d.[Module], d.[Code];
END;
GO

-- Người dùng có quyền trong phạm vi bản ghi (bộ chọn người nhận ScopePermission — AS-B-10). Cùng quy tắc với sp_Crm_Lead_GetAssignableUsers.
CREATE OR ALTER PROCEDURE [dbo].[sp_Identity_User_GetByPermissionInScope]
    @PermissionCode NVARCHAR(100),
    @LegalEntityId UNIQUEIDENTIFIER,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT DISTINCT u.[Id] AS [UserId]
    FROM [dbo].[Identity_Users] u
    JOIN [dbo].[Identity_UserGroupMembers] m ON m.[UserId] = u.[Id]
    JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = m.[UserGroupId]
    JOIN [dbo].[Identity_UserGroupPermissions] gp ON gp.[UserGroupId] = g.[Id]
    JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId]
    WHERE u.[IsActive] = 1 AND g.[IsActive] = 1 AND p.[Code] = @PermissionCode
      AND (
          g.[ScopeType] = 'Global'
          OR (g.[ScopeType] = 'LegalEntity' AND m.[ScopeLegalEntityId] = @LegalEntityId)
          OR (g.[ScopeType] = 'BusinessUnit' AND @BusinessUnitId IS NOT NULL AND m.[ScopeBusinessUnitId] = @BusinessUnitId)
          OR (g.[ScopeType] = 'Branch' AND (
                (@BranchId IS NOT NULL AND m.[ScopeBranchId] = @BranchId)
                OR (@BranchId IS NULL AND @BusinessUnitId IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[Org_Branches] b
                                                  WHERE b.[Id] = m.[ScopeBranchId] AND b.[BusinessUnitId] = @BusinessUnitId))))
      );
END;
GO

PRINT '--- Migration 20261201_0091 completed ---';
GO
