-- =========================================================================
-- MIGRATION: 20261201_0096_CommHub.sql
-- Module: Platform (COMMUNICATION) — CRM Phase B, Sprint B5 (FEAT-17 Communication Hub)
-- Thiết kế: docs/business/02_CRM/CRM_PHASE_B_SPECIFICATION.md (§5.3, §6.6, AS-B-04/05/12/13, BR-CRM-038/040/041)
-- Mô tả:
--   1. Comm_Messages, Comm_MessageEvents (chỉ ghi thêm), Comm_Conversations, Comm_ExternalIdentities, Comm_Quotas, Comm_UnsubscribeTokens.
--   2. Quyền comm.message.send / comm.inbox.view / comm.inbox.manage / comm.log.view / comm.quota.manage; feature comm.hub, comm.inbox.
--   3. Sự kiện thông báo NTF-COMM-01 (cảnh báo hạn mức gửi).
--   4. SP: nhật ký gửi (phân trang / chi tiết), hội thoại OA (phân trang / tin), hạn mức + đã dùng hôm nay.
--   Không seed số hạn mức (TBD-CRM-B06 — PO điền); không có hạn mức = không giới hạn.
-- Safety: Idempotent (IF NOT EXISTS / MERGE / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261201_0096: Communication Hub ---';
GO

-- =========================================================================
-- 1. BẢNG
-- =========================================================================
IF OBJECT_ID('dbo.Comm_Messages', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Comm_Messages] (
        [Id]                UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Comm_Messages_Id] DEFAULT NEWSEQUENTIALID(),
        [Direction]         NVARCHAR(3)      NOT NULL,
        [Channel]           NVARCHAR(20)     NOT NULL,
        [BrandCode]         NVARCHAR(40)     NULL,
        [TemplateId]        UNIQUEIDENTIFIER NULL,
        [TemplateVersionId] UNIQUEIDENTIFIER NULL,
        [MessageClass]      NVARCHAR(20)     NOT NULL,
        [SenderIdentityId]  UNIQUEIDENTIFIER NULL,
        [ContactPointId]    UNIQUEIDENTIFIER NULL,
        [ParticipantId]     UNIQUEIDENTIFIER NULL,
        [ToAddress]         NVARCHAR(320)    NOT NULL,
        [ToName]            NVARCHAR(200)    NULL,
        [RenderedSubject]   NVARCHAR(300)    NULL,
        [RenderedBody]      NVARCHAR(MAX)    NOT NULL,
        [RelatedEntityType] NVARCHAR(50)     NULL,
        [RelatedEntityId]   UNIQUEIDENTIFIER NULL,
        [LeadId]            UNIQUEIDENTIFIER NULL,
        [BusinessUnitId]    UNIQUEIDENTIFIER NULL,
        [SenderUserId]      UNIQUEIDENTIFIER NULL,
        [Status]            NVARCHAR(20)     NOT NULL,
        [BlockReason]       NVARCHAR(40)     NULL,
        [ConsentCheckJson]  NVARCHAR(MAX)    NULL,
        [ParentMessageId]   UNIQUEIDENTIFIER NULL,
        [ConversationId]    UNIQUEIDENTIFIER NULL,
        [ProviderMessageId] NVARCHAR(200)    NULL,
        [ErrorCode]         NVARCHAR(100)    NULL,
        [ErrorMessage]      NVARCHAR(1000)   NULL,
        [Attempts]          INT              NOT NULL CONSTRAINT [DF_Comm_Messages_Attempts] DEFAULT 0,
        [NextAttemptAtUtc]  DATETIME2(7)     NULL,
        [QueuedAtUtc]       DATETIME2(7)     NOT NULL,
        [SentAtUtc]         DATETIME2(7)     NULL,
        [DeliveredAtUtc]    DATETIME2(7)     NULL,
        [ReadAtUtc]         DATETIME2(7)     NULL,
        [CreatedAtUtc]      DATETIME2(7)     NOT NULL CONSTRAINT [DF_Comm_Messages_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]      DATETIME2(7)     NULL,
        [RowVersion]        ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Comm_Messages] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_Comm_Messages_Direction] CHECK ([Direction] IN (N'Out', N'In')),
        CONSTRAINT [CK_Comm_Messages_Status] CHECK ([Status] IN (N'Queued', N'Sending', N'Sent', N'Delivered', N'Read', N'Failed', N'Blocked', N'Received'))
    );
    CREATE INDEX [IX_Comm_Messages_LeadId_CreatedAtUtc] ON [dbo].[Comm_Messages] ([LeadId], [CreatedAtUtc]);
    CREATE INDEX [IX_Comm_Messages_ProviderMessageId] ON [dbo].[Comm_Messages] ([ProviderMessageId]);
    CREATE INDEX [IX_Comm_Messages_Status_NextAttemptAtUtc] ON [dbo].[Comm_Messages] ([Status], [NextAttemptAtUtc]);
END
GO

IF OBJECT_ID('dbo.Comm_MessageEvents', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Comm_MessageEvents] (
        [Id]            UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Comm_MessageEvents_Id] DEFAULT NEWSEQUENTIALID(),
        [MessageId]     UNIQUEIDENTIFIER NOT NULL,
        [EventType]     NVARCHAR(30)     NOT NULL,
        [PayloadJson]   NVARCHAR(4000)   NULL,
        [OccurredAtUtc] DATETIME2(7)     NOT NULL,
        CONSTRAINT [PK_Comm_MessageEvents] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Comm_MessageEvents_Message] FOREIGN KEY ([MessageId]) REFERENCES [dbo].[Comm_Messages] ([Id])
    );
    CREATE INDEX [IX_Comm_MessageEvents_MessageId_OccurredAtUtc] ON [dbo].[Comm_MessageEvents] ([MessageId], [OccurredAtUtc]);
END
GO

IF OBJECT_ID('dbo.Comm_Conversations', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Comm_Conversations] (
        [Id]                UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Comm_Conversations_Id] DEFAULT NEWSEQUENTIALID(),
        [Channel]           NVARCHAR(20)     NOT NULL,
        [BrandCode]         NVARCHAR(40)     NOT NULL,
        [ExternalUserId]    NVARCHAR(100)    NOT NULL,
        [DisplayName]       NVARCHAR(200)    NULL,
        [ContactPointId]    UNIQUEIDENTIFIER NULL,
        [LeadId]            UNIQUEIDENTIFIER NULL,
        [BusinessUnitId]    UNIQUEIDENTIFIER NULL,
        [AssignedToUserId]  UNIQUEIDENTIFIER NULL,
        [LastInboundAtUtc]  DATETIME2(7)     NULL,
        [LastOutboundAtUtc] DATETIME2(7)     NULL,
        [UnreadCount]       INT              NOT NULL CONSTRAINT [DF_Comm_Conversations_UnreadCount] DEFAULT 0,
        [CreatedAtUtc]      DATETIME2(7)     NOT NULL CONSTRAINT [DF_Comm_Conversations_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [RowVersion]        ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Comm_Conversations] PRIMARY KEY CLUSTERED ([Id])
    );
    CREATE UNIQUE INDEX [IX_Comm_Conversations_Channel_BrandCode_ExternalUserId] ON [dbo].[Comm_Conversations] ([Channel], [BrandCode], [ExternalUserId]);
END
GO

IF OBJECT_ID('dbo.Comm_ExternalIdentities', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Comm_ExternalIdentities] (
        [Id]             UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Comm_ExternalIdentities_Id] DEFAULT NEWSEQUENTIALID(),
        [Channel]        NVARCHAR(20)     NOT NULL,
        [BrandCode]      NVARCHAR(40)     NOT NULL,
        [ExternalUserId] NVARCHAR(100)    NOT NULL,
        [ContactPointId] UNIQUEIDENTIFIER NULL,
        [PhoneE164]      NVARCHAR(20)     NULL,
        [VerifiedAtUtc]  DATETIME2(7)     NULL,
        [CreatedAtUtc]   DATETIME2(7)     NOT NULL CONSTRAINT [DF_Comm_ExternalIdentities_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Comm_ExternalIdentities] PRIMARY KEY CLUSTERED ([Id])
    );
    CREATE UNIQUE INDEX [IX_Comm_ExternalIdentities_Channel_BrandCode_ExternalUserId] ON [dbo].[Comm_ExternalIdentities] ([Channel], [BrandCode], [ExternalUserId]);
    CREATE INDEX [IX_Comm_ExternalIdentities_BrandCode_PhoneE164] ON [dbo].[Comm_ExternalIdentities] ([BrandCode], [PhoneE164]);
END
GO

IF OBJECT_ID('dbo.Comm_Quotas', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Comm_Quotas] (
        [Id]              UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Comm_Quotas_Id] DEFAULT NEWSEQUENTIALID(),
        [BusinessUnitId]  UNIQUEIDENTIFIER NULL,
        [Channel]         NVARCHAR(20)     NOT NULL,
        [DailyLimit]      INT              NOT NULL,
        [WarnPercent]     INT              NOT NULL CONSTRAINT [DF_Comm_Quotas_WarnPercent] DEFAULT 80,
        [CreatedAtUtc]    DATETIME2(7)     NOT NULL CONSTRAINT [DF_Comm_Quotas_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]    DATETIME2(7)     NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion]      ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Comm_Quotas] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Comm_Quotas_BusinessUnit] FOREIGN KEY ([BusinessUnitId]) REFERENCES [dbo].[Org_BusinessUnits] ([Id]),
        CONSTRAINT [CK_Comm_Quotas_Values] CHECK ([DailyLimit] >= 0 AND [WarnPercent] BETWEEN 1 AND 100)
    );
    CREATE UNIQUE INDEX [IX_Comm_Quotas_BusinessUnitId_Channel] ON [dbo].[Comm_Quotas] ([BusinessUnitId], [Channel]);
END
GO

IF OBJECT_ID('dbo.Comm_UnsubscribeTokens', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Comm_UnsubscribeTokens] (
        [Id]               UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Comm_UnsubscribeTokens_Id] DEFAULT NEWSEQUENTIALID(),
        [TokenHash]        NVARCHAR(64)     NOT NULL,
        [MessageId]        UNIQUEIDENTIFIER NOT NULL,
        [LeadId]           UNIQUEIDENTIFIER NULL,
        [ParticipantId]    UNIQUEIDENTIFIER NULL,
        [ContactPointType] NVARCHAR(20)     NOT NULL,
        [ContactValue]     NVARCHAR(320)    NOT NULL,
        [BrandCode]        NVARCHAR(40)     NULL,
        [PurposeCodes]     NVARCHAR(400)    NOT NULL,
        [Channel]          NVARCHAR(20)     NOT NULL,
        [ExpiresAtUtc]     DATETIME2(7)     NOT NULL,
        [UsedAtUtc]        DATETIME2(7)     NULL,
        [CreatedAtUtc]     DATETIME2(7)     NOT NULL CONSTRAINT [DF_Comm_UnsubscribeTokens_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Comm_UnsubscribeTokens] PRIMARY KEY CLUSTERED ([Id])
    );
    CREATE UNIQUE INDEX [IX_Comm_UnsubscribeTokens_TokenHash] ON [dbo].[Comm_UnsubscribeTokens] ([TokenHash]);
END
GO

-- =========================================================================
-- 2. QUYỀN + REGISTRY + SỰ KIỆN THÔNG BÁO
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('comm.message.send', N'Gửi tin cho khách',          'COMMUNICATION', N'Gửi tin 1-1 (Email / ZNS / Zalo OA / SMS) trong phạm vi bản ghi hoặc lead của mình'),
    ('comm.inbox.view',   N'Xem hộp thư khách',          'COMMUNICATION', N'Xem hội thoại Zalo OA'),
    ('comm.inbox.manage', N'Quản lý hộp thư khách',      'COMMUNICATION', N'Gán hội thoại chưa gán vào lead, lưu ánh xạ Zalo ↔ SĐT'),
    ('comm.log.view',     N'Xem nhật ký gửi tin',        'COMMUNICATION', N'Nhật ký gửi, kết quả kiểm tra đồng ý, sự kiện gửi'),
    ('comm.quota.manage', N'Quản lý hạn mức gửi tin',    'COMMUNICATION', N'Hạn mức theo khối × kênh × ngày, nhận cảnh báo 80%'))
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
    WHERE p.[Code] IN ('comm.message.send', 'comm.inbox.view', 'comm.inbox.manage', 'comm.log.view', 'comm.quota.manage')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
GO

IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM [dbo].[System_Features] WHERE [Code] = 'comm.hub')
        INSERT INTO [dbo].[System_Features] ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey],
                                             [Icon], [OrderIndex], [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
        SELECT 'F1000000-0000-0000-0000-000000000142', m.[Id], 'comm.hub', N'Nhật ký gửi tin',
               N'Nhật ký gửi, kết quả kiểm tra trước khi gửi, hạn mức (SCR-CRM-16, FEAT-17)', 'Screen', '/comm/messages', '/api/v1/comm/messages',
               'CommMessagesPage', 'Send', 20, '["view","edit"]', 'Active', 'Marketing', 'Confidential', 1, SYSUTCDATETIME()
        FROM [dbo].[System_Modules] m WHERE m.[Code] = 'COMMUNICATION';
    IF NOT EXISTS (SELECT 1 FROM [dbo].[System_Features] WHERE [Code] = 'comm.inbox')
        INSERT INTO [dbo].[System_Features] ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey],
                                             [Icon], [OrderIndex], [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
        SELECT 'F1000000-0000-0000-0000-000000000143', m.[Id], 'comm.inbox', N'Hộp thư khách hàng',
               N'Hội thoại Zalo OA, tin chưa gán, trả lời trong cửa sổ (SCR-CRM-15, FEAT-17)', 'Screen', '/comm/inbox', '/api/v1/comm/conversations',
               'CommInboxPage', 'Inbox', 30, '["view","edit"]', 'Active', 'Sales', 'Confidential', 1, SYSUTCDATETIME()
        FROM [dbo].[System_Modules] m WHERE m.[Code] = 'COMMUNICATION';
END
GO

MERGE [dbo].[Ntf_EventDefinitions] AS target
USING (VALUES
    (N'NTF-COMM-01', N'COMMUNICATION', N'Sắp / đã hết hạn mức gửi tin', N'Warning', 0, N'InApp,Email',
        N'Hạn mức {{channel}} hôm nay: {{used}}/{{limit}} ({{percent}}%)', N'Khối đã dùng {{used}} trên {{limit}} tin {{channel}} hôm nay. Khi hết hạn mức, tin mới sẽ bị chặn (QUOTA).',
        N'/comm/messages', NULL))
    AS src ([Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate], [EscalateAfterMinutes])
ON target.[Code] = src.[Code]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Module], [Name], [Severity], [IsMandatory], [DefaultChannels], [TitleTemplate], [BodyTemplate], [DeepLinkTemplate],
            [EscalateAfterMinutes], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Module], src.[Name], src.[Severity], src.[IsMandatory], src.[DefaultChannels], src.[TitleTemplate],
            src.[BodyTemplate], src.[DeepLinkTemplate], src.[EscalateAfterMinutes], 1, SYSUTCDATETIME());
GO

-- =========================================================================
-- 3. SP ĐỌC
-- =========================================================================

-- Nhật ký gửi. @LeadId có giá trị → chỉ khi người xem thấy lead (tab tin nhắn trên trang lead); không → toàn bộ (controller yêu cầu comm.log.view).
CREATE OR ALTER PROCEDURE [dbo].[sp_Comm_Message_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER,
    @LeadId UNIQUEIDENTIFIER = NULL,
    @Channel NVARCHAR(20) = NULL,
    @Status NVARCHAR(20) = NULL,
    @BlockReason NVARCHAR(40) = NULL,
    @BrandCode NVARCHAR(40) = NULL,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @Direction NVARCHAR(3) = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 50,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 50;
    IF @PageSize > 200 SET @PageSize = 200;
    SET @Channel = NULLIF(LTRIM(RTRIM(@Channel)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @BlockReason = NULLIF(LTRIM(RTRIM(@BlockReason)), N'');
    SET @BrandCode = NULLIF(LTRIM(RTRIM(@BrandCode)), N'');
    SET @Direction = NULLIF(LTRIM(RTRIM(@Direction)), N'');
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    DECLARE @From DATETIME2(7) = CASE WHEN @LeadId IS NULL THEN CAST(ISNULL(@FromDate, DATEADD(DAY, -30, CAST(SYSUTCDATETIME() AS DATE))) AS DATETIME2(7))
                                      ELSE CAST(ISNULL(@FromDate, '2000-01-01') AS DATETIME2(7)) END;
    DECLARE @To DATETIME2(7) = DATEADD(DAY, 1, CAST(ISNULL(@ToDate, CAST(SYSUTCDATETIME() AS DATE)) AS DATETIME2(7)));

    IF @LeadId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM [dbo].[fn_Crm_VisibleLeads](@CurrentUserId) v WHERE v.[Id] = @LeadId)
        SET @LeadId = '00000000-0000-0000-0000-000000000000';

    SELECT m.[Id]
    INTO #Rows
    FROM [dbo].[Comm_Messages] m
    LEFT JOIN [dbo].[Crm_Leads] l ON l.[Id] = m.[LeadId]
    WHERE m.[CreatedAtUtc] >= @From AND m.[CreatedAtUtc] < @To
      AND (@LeadId IS NULL OR m.[LeadId] = @LeadId)
      AND (@Channel IS NULL OR m.[Channel] = @Channel)
      AND (@Status IS NULL OR m.[Status] = @Status)
      AND (@BlockReason IS NULL OR m.[BlockReason] = @BlockReason)
      AND (@BrandCode IS NULL OR m.[BrandCode] = @BrandCode)
      AND (@BusinessUnitId IS NULL OR m.[BusinessUnitId] = @BusinessUnitId)
      AND (@Direction IS NULL OR m.[Direction] = @Direction)
      AND (@SearchTerm IS NULL OR m.[ToAddress] LIKE N'%' + @SearchTerm + N'%' OR m.[ToName] LIKE N'%' + @SearchTerm + N'%'
           OR l.[LeadCode] LIKE N'%' + @SearchTerm + N'%' OR l.[FullName] LIKE N'%' + @SearchTerm + N'%');

    SELECT @TotalCount = COUNT(1) FROM #Rows;

    SELECT m.[Id], m.[Direction], m.[Channel], m.[BrandCode], m.[MessageClass], t.[Code] AS [TemplateCode], m.[ToAddress], m.[ToName], m.[RenderedSubject],
           m.[RenderedBody], m.[LeadId], l.[LeadCode], l.[FullName] AS [LeadName], m.[SenderUserId], su.[FullName] AS [SenderName], m.[Status],
           m.[BlockReason], m.[ErrorCode], m.[ErrorMessage], m.[ParentMessageId], m.[Attempts], m.[QueuedAtUtc], m.[SentAtUtc], m.[DeliveredAtUtc],
           m.[ReadAtUtc], m.[CreatedAtUtc], CAST(0 AS BIT) AS [IsAddressMasked]
    FROM #Rows r
    JOIN [dbo].[Comm_Messages] m ON m.[Id] = r.[Id]
    LEFT JOIN [dbo].[Crm_Leads] l ON l.[Id] = m.[LeadId]
    LEFT JOIN [dbo].[Comm_Templates] t ON t.[Id] = m.[TemplateId]
    LEFT JOIN [dbo].[Identity_Users] su ON su.[Id] = m.[SenderUserId]
    ORDER BY m.[CreatedAtUtc] DESC, m.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #Rows;
END;
GO

-- Chi tiết tin: xem được nếu thấy lead, hoặc có comm.log.view (bất kỳ phạm vi), hoặc thuộc nhóm quản trị.
CREATE OR ALTER PROCEDURE [dbo].[sp_Comm_Message_GetById]
    @CurrentUserId UNIQUEIDENTIFIER,
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @LeadId UNIQUEIDENTIFIER = (SELECT [LeadId] FROM [dbo].[Comm_Messages] WHERE [Id] = @Id);
    IF NOT (
        EXISTS (SELECT 1 FROM [dbo].[fn_Crm_VisibleLeads](@CurrentUserId) v WHERE v.[Id] = @LeadId)
        OR EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupMembers] gm
                   JOIN [dbo].[Identity_UserGroups] g ON g.[Id] = gm.[UserGroupId]
                   LEFT JOIN [dbo].[Identity_UserGroupPermissions] gp ON gp.[UserGroupId] = g.[Id]
                   LEFT JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId]
                   WHERE gm.[UserId] = @CurrentUserId AND g.[IsActive] = 1 AND (g.[Code] = 'ADMINISTRATORS' OR p.[Code] = 'comm.log.view')))
        RETURN;

    SELECT m.[Id], m.[Direction], m.[Channel], m.[BrandCode], m.[MessageClass], t.[Code] AS [TemplateCode], m.[ToAddress], m.[ToName], m.[RenderedSubject],
           m.[RenderedBody], m.[LeadId], l.[LeadCode], l.[FullName] AS [LeadName], m.[SenderUserId], su.[FullName] AS [SenderName], m.[Status],
           m.[BlockReason], m.[ErrorCode], m.[ErrorMessage], m.[ParentMessageId], m.[Attempts], m.[QueuedAtUtc], m.[SentAtUtc], m.[DeliveredAtUtc],
           m.[ReadAtUtc], m.[CreatedAtUtc], CAST(0 AS BIT) AS [IsAddressMasked], m.[ConsentCheckJson], m.[ProviderMessageId]
    FROM [dbo].[Comm_Messages] m
    LEFT JOIN [dbo].[Crm_Leads] l ON l.[Id] = m.[LeadId]
    LEFT JOIN [dbo].[Comm_Templates] t ON t.[Id] = m.[TemplateId]
    LEFT JOIN [dbo].[Identity_Users] su ON su.[Id] = m.[SenderUserId]
    WHERE m.[Id] = @Id;

    SELECT e.[Id], e.[EventType], e.[PayloadJson], e.[OccurredAtUtc]
    FROM [dbo].[Comm_MessageEvents] e
    WHERE e.[MessageId] = @Id
    ORDER BY e.[OccurredAtUtc], e.[Id];

    SELECT m.[Id], m.[Direction], m.[Channel], m.[BrandCode], m.[MessageClass], t.[Code] AS [TemplateCode], m.[ToAddress], m.[ToName], m.[RenderedSubject],
           m.[RenderedBody], m.[LeadId], m.[SenderUserId], m.[Status], m.[BlockReason], m.[ErrorCode], m.[ErrorMessage], m.[ParentMessageId], m.[Attempts],
           m.[QueuedAtUtc], m.[SentAtUtc], m.[DeliveredAtUtc], m.[ReadAtUtc], m.[CreatedAtUtc], CAST(0 AS BIT) AS [IsAddressMasked]
    FROM [dbo].[Comm_Messages] m
    LEFT JOIN [dbo].[Comm_Templates] t ON t.[Id] = m.[TemplateId]
    WHERE m.[ParentMessageId] = @Id
    ORDER BY m.[CreatedAtUtc];
END;
GO

-- Hội thoại Zalo OA. @View: Mine (giao cho tôi) | Unassigned (chưa gán lead) | All.
CREATE OR ALTER PROCEDURE [dbo].[sp_Comm_Conversation_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER,
    @View NVARCHAR(20) = NULL,
    @BrandCode NVARCHAR(40) = NULL,
    @SearchTerm NVARCHAR(200) = NULL,
    @WindowHours INT = 48,
    @PageNumber INT = 1,
    @PageSize INT = 30,
    @TotalCount INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 30;
    IF @PageSize > 200 SET @PageSize = 200;
    SET @View = ISNULL(NULLIF(LTRIM(RTRIM(@View)), N''), N'All');
    SET @BrandCode = NULLIF(LTRIM(RTRIM(@BrandCode)), N'');
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    DECLARE @NowUtc DATETIME2(7) = SYSUTCDATETIME();

    SELECT c.[Id]
    INTO #Rows
    FROM [dbo].[Comm_Conversations] c
    LEFT JOIN [dbo].[Crm_Leads] l ON l.[Id] = c.[LeadId]
    WHERE (@View = N'All' OR (@View = N'Mine' AND c.[AssignedToUserId] = @CurrentUserId) OR (@View = N'Unassigned' AND c.[LeadId] IS NULL))
      AND (@BrandCode IS NULL OR c.[BrandCode] = @BrandCode)
      AND (@SearchTerm IS NULL OR c.[DisplayName] LIKE N'%' + @SearchTerm + N'%' OR l.[FullName] LIKE N'%' + @SearchTerm + N'%'
           OR l.[LeadCode] LIKE N'%' + @SearchTerm + N'%');

    SELECT @TotalCount = COUNT(1) FROM #Rows;

    SELECT c.[Id], c.[Channel], c.[BrandCode], c.[ExternalUserId], c.[DisplayName], c.[LeadId], l.[LeadCode], l.[FullName] AS [LeadName],
           c.[AssignedToUserId], au.[FullName] AS [AssignedToName], c.[LastInboundAtUtc], c.[LastOutboundAtUtc], c.[UnreadCount],
           lm.[RenderedBody] AS [LastMessagePreview],
           CAST(CASE WHEN c.[LastInboundAtUtc] IS NOT NULL AND DATEADD(HOUR, @WindowHours, c.[LastInboundAtUtc]) >= @NowUtc THEN 1 ELSE 0 END AS BIT) AS [WindowOpen]
    FROM #Rows r
    JOIN [dbo].[Comm_Conversations] c ON c.[Id] = r.[Id]
    LEFT JOIN [dbo].[Crm_Leads] l ON l.[Id] = c.[LeadId]
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = c.[AssignedToUserId]
    OUTER APPLY (SELECT TOP (1) LEFT(m.[RenderedBody], 200) AS [RenderedBody] FROM [dbo].[Comm_Messages] m
                 WHERE m.[ConversationId] = c.[Id] ORDER BY m.[CreatedAtUtc] DESC) lm
    ORDER BY CASE WHEN c.[UnreadCount] > 0 THEN 0 ELSE 1 END,
             (SELECT MAX(v) FROM (VALUES (c.[LastInboundAtUtc]), (c.[LastOutboundAtUtc])) AS x(v)) DESC, c.[Id]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #Rows;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Comm_Conversation_GetMessages]
    @CurrentUserId UNIQUEIDENTIFIER,
    @ConversationId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT TOP (500) m.[Id], m.[Direction], m.[Channel], m.[BrandCode], m.[MessageClass], t.[Code] AS [TemplateCode], m.[ToAddress], m.[ToName],
           m.[RenderedSubject], m.[RenderedBody], m.[LeadId], m.[SenderUserId], su.[FullName] AS [SenderName], m.[Status], m.[BlockReason],
           m.[ErrorCode], m.[ErrorMessage], m.[ParentMessageId], m.[Attempts], m.[QueuedAtUtc], m.[SentAtUtc], m.[DeliveredAtUtc], m.[ReadAtUtc],
           m.[CreatedAtUtc], CAST(0 AS BIT) AS [IsAddressMasked]
    FROM [dbo].[Comm_Messages] m
    LEFT JOIN [dbo].[Comm_Templates] t ON t.[Id] = m.[TemplateId]
    LEFT JOIN [dbo].[Identity_Users] su ON su.[Id] = m.[SenderUserId]
    WHERE m.[ConversationId] = @ConversationId
    ORDER BY m.[CreatedAtUtc];
END;
GO

-- Hạn mức + số đã dùng hôm nay (giờ VN, UTC+7)
CREATE OR ALTER PROCEDURE [dbo].[sp_Comm_Quota_GetList]
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @DayStartUtc DATETIME2(7) = DATEADD(HOUR, -7, CAST(CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE) AS DATETIME2(7)));

    SELECT q.[Id], q.[BusinessUnitId], bu.[Name] AS [BusinessUnitName], q.[Channel], q.[DailyLimit], q.[WarnPercent],
           (SELECT COUNT(1) FROM [dbo].[Comm_Messages] m
            WHERE m.[Direction] = N'Out' AND m.[Channel] = q.[Channel] AND m.[Status] <> N'Blocked' AND m.[CreatedAtUtc] >= @DayStartUtc
              AND (q.[BusinessUnitId] IS NULL OR m.[BusinessUnitId] = q.[BusinessUnitId])) AS [UsedToday]
    FROM [dbo].[Comm_Quotas] q
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = q.[BusinessUnitId]
    ORDER BY CASE WHEN q.[BusinessUnitId] IS NULL THEN 0 ELSE 1 END, bu.[Name], q.[Channel];
END;
GO

PRINT '--- Migration 20261201_0096 completed ---';
GO
