-- =========================================================================
-- MIGRATION: 20261201_0095_CommBrandsTemplates.sql
-- Module: Platform (COMMUNICATION) — CRM Phase B, Sprint B4 (FEAT-18)
-- Thiết kế: docs/business/02_CRM/CRM_PHASE_B_SPECIFICATION.md (§5.3, §6.5, AS-B-11, BR-CRM-039, SCR-CRM-14)
-- Mô tả:
--   1. Comm_Brands, Comm_SenderIdentities, Comm_Templates, Comm_TemplateVersions.
--   2. Seed thương hiệu SHD, SHD_KOREA (TBD-CRM-B04: PO bổ sung danh sách chính thức) + danh tính gửi Sandbox (Zns / ZaloOa / Sms)
--      và Email qua SmtpQueue cho mỗi thương hiệu.
--   3. Quyền comm.brand.manage / comm.template.manage / comm.template.approve; module COMMUNICATION + feature comm.templates.
--   4. SP: danh sách thương hiệu (+ mã đang dùng nhưng chưa có trong danh mục), danh tính gửi, mẫu tin (phân trang / chi tiết),
--      dữ liệu trộn xem trước (lọc phạm vi xem lead / cơ hội).
-- Safety: Idempotent (IF NOT EXISTS / MERGE / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261201_0095: Communication brands & templates ---';
GO

-- =========================================================================
-- 1. BẢNG
-- =========================================================================
IF OBJECT_ID('dbo.Comm_Brands', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Comm_Brands] (
        [Id]              UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Comm_Brands_Id] DEFAULT NEWSEQUENTIALID(),
        [Code]            NVARCHAR(40)     NOT NULL,
        [Name]            NVARCHAR(200)    NOT NULL,
        [LegalEntityId]   UNIQUEIDENTIFIER NOT NULL,
        [LogoDocumentId]  UNIQUEIDENTIFIER NULL,
        [EmailFooterHtml] NVARCHAR(MAX)    NULL,
        [SmsSignature]    NVARCHAR(30)     NULL,
        [IsActive]        BIT              NOT NULL CONSTRAINT [DF_Comm_Brands_IsActive] DEFAULT 1,
        [CreatedAtUtc]    DATETIME2(7)     NOT NULL CONSTRAINT [DF_Comm_Brands_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]    DATETIME2(7)     NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion]      ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Comm_Brands] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Comm_Brands_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id])
    );
    CREATE UNIQUE INDEX [IX_Comm_Brands_Code] ON [dbo].[Comm_Brands] ([Code]);
END
GO

IF OBJECT_ID('dbo.Comm_SenderIdentities', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Comm_SenderIdentities] (
        [Id]              UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Comm_SenderIdentities_Id] DEFAULT NEWSEQUENTIALID(),
        [BrandCode]       NVARCHAR(40)     NOT NULL,
        [Channel]         NVARCHAR(20)     NOT NULL,
        [ProviderCode]    NVARCHAR(40)     NOT NULL,
        [SenderAddress]   NVARCHAR(200)    NOT NULL,
        [DisplayName]     NVARCHAR(200)    NOT NULL,
        [ConfigJson]      NVARCHAR(MAX)    NULL,
        [IsDefault]       BIT              NOT NULL CONSTRAINT [DF_Comm_SenderIdentities_IsDefault] DEFAULT 0,
        [IsActive]        BIT              NOT NULL CONSTRAINT [DF_Comm_SenderIdentities_IsActive] DEFAULT 1,
        [CreatedAtUtc]    DATETIME2(7)     NOT NULL CONSTRAINT [DF_Comm_SenderIdentities_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]    DATETIME2(7)     NULL,
        [UpdatedByUserId] UNIQUEIDENTIFIER NULL,
        [RowVersion]      ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Comm_SenderIdentities] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_Comm_SenderIdentities_Channel] CHECK ([Channel] IN (N'Email', N'Zns', N'ZaloOa', N'Sms'))
    );
    CREATE UNIQUE INDEX [IX_Comm_SenderIdentities_BrandCode_Channel_SenderAddress] ON [dbo].[Comm_SenderIdentities] ([BrandCode], [Channel], [SenderAddress]);
END
GO

IF OBJECT_ID('dbo.Comm_Templates', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Comm_Templates] (
        [Id]                 UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Comm_Templates_Id] DEFAULT NEWSEQUENTIALID(),
        [Code]               NVARCHAR(60)     NOT NULL,
        [Name]               NVARCHAR(200)    NOT NULL,
        [Channel]            NVARCHAR(20)     NOT NULL,
        [BrandCode]          NVARCHAR(40)     NULL,
        [Language]           NVARCHAR(10)     NOT NULL CONSTRAINT [DF_Comm_Templates_Language] DEFAULT N'vi',
        [MessageClass]       NVARCHAR(20)     NOT NULL,
        [ConsentPurposeCode] NVARCHAR(60)     NULL,
        [CurrentVersionId]   UNIQUEIDENTIFIER NULL,
        [AllowSmsFallback]   BIT              NOT NULL CONSTRAINT [DF_Comm_Templates_AllowSmsFallback] DEFAULT 0,
        [FallbackTemplateId] UNIQUEIDENTIFIER NULL,
        [Status]             NVARCHAR(20)     NOT NULL CONSTRAINT [DF_Comm_Templates_Status] DEFAULT N'Active',
        [CreatedAtUtc]       DATETIME2(7)     NOT NULL CONSTRAINT [DF_Comm_Templates_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId]    UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc]       DATETIME2(7)     NULL,
        [UpdatedByUserId]    UNIQUEIDENTIFIER NULL,
        [RowVersion]         ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Comm_Templates] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_Comm_Templates_Channel] CHECK ([Channel] IN (N'Email', N'Zns', N'ZaloOa', N'Sms')),
        CONSTRAINT [CK_Comm_Templates_MessageClass] CHECK ([MessageClass] IN (N'Transactional', N'CustomerCare', N'Marketing')),
        CONSTRAINT [CK_Comm_Templates_Status] CHECK ([Status] IN (N'Active', N'Archived'))
    );
    CREATE UNIQUE INDEX [IX_Comm_Templates_Code] ON [dbo].[Comm_Templates] ([Code]);
END
GO

IF OBJECT_ID('dbo.Comm_TemplateVersions', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Comm_TemplateVersions] (
        [Id]                 UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Comm_TemplateVersions_Id] DEFAULT NEWSEQUENTIALID(),
        [TemplateId]         UNIQUEIDENTIFIER NOT NULL,
        [VersionNo]          INT              NOT NULL,
        [Subject]            NVARCHAR(300)    NULL,
        [Body]               NVARCHAR(MAX)    NOT NULL,
        [ParametersJson]     NVARCHAR(MAX)    NULL,
        [ExternalTemplateId] NVARCHAR(100)    NULL,
        [ExternalStatus]     NVARCHAR(20)     NULL,
        [Status]             NVARCHAR(20)     NOT NULL CONSTRAINT [DF_Comm_TemplateVersions_Status] DEFAULT N'Draft',
        [AuthorUserId]       UNIQUEIDENTIFIER NULL,
        [SubmittedAtUtc]     DATETIME2(7)     NULL,
        [ApprovedByUserId]   UNIQUEIDENTIFIER NULL,
        [ApprovedAtUtc]      DATETIME2(7)     NULL,
        [RejectReason]       NVARCHAR(1000)   NULL,
        [CreatedAtUtc]       DATETIME2(7)     NOT NULL CONSTRAINT [DF_Comm_TemplateVersions_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]       DATETIME2(7)     NULL,
        [RowVersion]         ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Comm_TemplateVersions] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Comm_TemplateVersions_Template] FOREIGN KEY ([TemplateId]) REFERENCES [dbo].[Comm_Templates] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [CK_Comm_TemplateVersions_Status] CHECK ([Status] IN (N'Draft', N'PendingApproval', N'Approved', N'Rejected', N'Superseded'))
    );
    CREATE UNIQUE INDEX [IX_Comm_TemplateVersions_TemplateId_VersionNo] ON [dbo].[Comm_TemplateVersions] ([TemplateId], [VersionNo]);
END
GO

-- =========================================================================
-- 2. SEED THƯƠNG HIỆU + DANH TÍNH GỬI (TBD-CRM-B04: dữ liệu tạm cho dev)
-- =========================================================================
MERGE [dbo].[Comm_Brands] AS target
USING (
    SELECT src.[Code], src.[Name], le.[Id] AS [LegalEntityId], src.[SmsSignature]
    FROM (VALUES
        (N'SHD',       N'SHD Education',  'SHD_CORP', N'SHD'),
        (N'SHD_KOREA', N'SHD Korea',      'SHD_EDU',  N'SHD Korea')
    ) AS src ([Code], [Name], [LegalEntityCode], [SmsSignature])
    JOIN [dbo].[Org_LegalEntities] le ON le.[Code] = src.[LegalEntityCode]
) AS src
ON target.[Code] = src.[Code]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [LegalEntityId], [EmailFooterHtml], [SmsSignature], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[LegalEntityId],
            N'<p style="color:#64748b;font-size:12px">' + src.[Name] + N' — Tập đoàn Giáo dục SHD. Bạn nhận email này vì đã liên hệ tư vấn với chúng tôi.</p>',
            src.[SmsSignature], 1, SYSUTCDATETIME());
GO

MERGE [dbo].[Comm_SenderIdentities] AS target
USING (
    SELECT b.[Code] AS [BrandCode], c.[Channel], c.[ProviderCode],
           CASE c.[Channel] WHEN N'Email' THEN N'no-reply@shdcorp.vn' WHEN N'Sms' THEN LEFT(REPLACE(b.[Code], N'_', N''), 11)
                            ELSE N'SBX-OA-' + b.[Code] END AS [SenderAddress],
           b.[Name] AS [DisplayName]
    FROM [dbo].[Comm_Brands] b
    CROSS JOIN (VALUES (N'Email', N'SmtpQueue'), (N'Zns', N'Sandbox'), (N'ZaloOa', N'Sandbox'), (N'Sms', N'Sandbox')) AS c ([Channel], [ProviderCode])
    WHERE b.[Code] IN (N'SHD', N'SHD_KOREA')
) AS src
ON target.[BrandCode] = src.[BrandCode] AND target.[Channel] = src.[Channel] AND target.[SenderAddress] = src.[SenderAddress]
WHEN NOT MATCHED THEN
    INSERT ([Id], [BrandCode], [Channel], [ProviderCode], [SenderAddress], [DisplayName], [ConfigJson], [IsDefault], [IsActive], [CreatedAtUtc])
    VALUES (NEWID(), src.[BrandCode], src.[Channel], src.[ProviderCode], src.[SenderAddress], src.[DisplayName], NULL, 1, 1, SYSUTCDATETIME());
GO

-- =========================================================================
-- 3. QUYỀN + REGISTRY
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('comm.brand.manage',     N'Quản lý thương hiệu & danh tính gửi', 'COMMUNICATION', N'Danh mục thương hiệu, danh tính gửi theo kênh (Email / ZNS / Zalo OA / SMS)'),
    ('comm.template.manage',  N'Soạn mẫu tin',                        'COMMUNICATION', N'Tạo / sửa mẫu tin có phiên bản, gửi duyệt, xem trước với lead thật'),
    ('comm.template.approve', N'Duyệt mẫu tin',                       'COMMUNICATION', N'Duyệt / từ chối phiên bản mẫu tin; mẫu Marketing phải do người khác người soạn duyệt'))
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
    WHERE p.[Code] IN ('comm.brand.manage', 'comm.template.manage', 'comm.template.approve')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
GO

IF OBJECT_ID('dbo.System_Modules', 'U') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM [dbo].[System_Modules] WHERE [Code] = 'COMMUNICATION')
    INSERT INTO [dbo].[System_Modules] ([Id], [Code], [Name], [Description], [Version], [OrderIndex], [Icon], [Status], [IsActive], [CreatedAtUtc])
    VALUES ('C1000000-0000-0000-0000-000000000022', 'COMMUNICATION', N'Giao tiếp khách hàng',
            N'Thương hiệu, danh tính gửi, mẫu tin, gửi tin đa kênh (Communication Hub)', '1.0.0', 97, 'MessageSquare', 'Active', 1, SYSUTCDATETIME());
GO

IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM [dbo].[System_Features] WHERE [Code] = 'comm.templates')
    INSERT INTO [dbo].[System_Features] ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey],
                                         [Icon], [OrderIndex], [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
    SELECT 'F1000000-0000-0000-0000-000000000141', m.[Id], 'comm.templates', N'Mẫu tin & thương hiệu',
           N'Thương hiệu, danh tính gửi, mẫu tin có phiên bản + duyệt (SCR-CRM-14, FEAT-18)', 'Screen', '/comm/templates', '/api/v1/comm/templates',
           'CommTemplatesPage', 'MessageSquare', 10, '["view","create","edit","approve"]', 'Active', 'Marketing', 'Confidential', 1, SYSUTCDATETIME()
    FROM [dbo].[System_Modules] m WHERE m.[Code] = 'COMMUNICATION';
GO

-- =========================================================================
-- 4. SP ĐỌC
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Comm_Brand_GetList]
AS
BEGIN
    SET NOCOUNT ON;

    SELECT b.[Id], b.[Code], b.[Name], b.[LegalEntityId], le.[Name] AS [LegalEntityName], b.[EmailFooterHtml], b.[SmsSignature], b.[IsActive],
           (SELECT COUNT(1) FROM [dbo].[Comm_SenderIdentities] s WHERE s.[BrandCode] = b.[Code] AND s.[IsActive] = 1) AS [SenderIdentityCount],
           (SELECT COUNT(1) FROM [dbo].[Comm_Templates] t WHERE t.[BrandCode] = b.[Code] AND t.[Status] = N'Active') AS [TemplateCount],
           (SELECT COUNT(1) FROM [dbo].[Crm_Leads] l WHERE l.[BrandCode] = b.[Code] AND l.[IsDeleted] = 0) AS [LeadCount],
           b.[RowVersion] AS [RowVersionBytes]
    FROM [dbo].[Comm_Brands] b
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = b.[LegalEntityId]
    ORDER BY b.[IsActive] DESC, b.[Name];
END;
GO

-- Mã thương hiệu đang dùng nhưng chưa có trong danh mục (AS-B-11: chỉ báo, không chặn đọc)
CREATE OR ALTER PROCEDURE [dbo].[sp_Comm_Brand_GetUnmatchedCodes]
AS
BEGIN
    SET NOCOUNT ON;

    ;WITH Used AS (
        SELECT UPPER(l.[BrandCode]) AS [BrandCode], 1 AS [L], 0 AS [O], 0 AS [C] FROM [dbo].[Crm_Leads] l WHERE l.[BrandCode] IS NOT NULL AND l.[IsDeleted] = 0
        UNION ALL
        SELECT UPPER(o.[BrandCode]), 0, 1, 0 FROM [dbo].[Crm_Opportunities] o WHERE o.[BrandCode] IS NOT NULL AND o.[IsDeleted] = 0
        UNION ALL
        SELECT UPPER(s.[BrandCode]), 0, 0, 1 FROM [dbo].[Prv_ConsentStates] s WHERE s.[BrandCode] IS NOT NULL
    )
    SELECT u.[BrandCode], SUM(u.[L]) AS [LeadCount], SUM(u.[O]) AS [OpportunityCount], SUM(u.[C]) AS [ConsentCount]
    FROM Used u
    WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Comm_Brands] b WHERE b.[Code] = u.[BrandCode])
    GROUP BY u.[BrandCode]
    ORDER BY u.[BrandCode];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Comm_SenderIdentity_GetList]
    @BrandCode NVARCHAR(40) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @BrandCode = NULLIF(LTRIM(RTRIM(@BrandCode)), N'');

    SELECT s.[Id], s.[BrandCode], b.[Name] AS [BrandName], s.[Channel], s.[ProviderCode], s.[SenderAddress], s.[DisplayName], s.[ConfigJson],
           s.[IsDefault], s.[IsActive], s.[RowVersion] AS [RowVersionBytes]
    FROM [dbo].[Comm_SenderIdentities] s
    LEFT JOIN [dbo].[Comm_Brands] b ON b.[Code] = s.[BrandCode]
    WHERE (@BrandCode IS NULL OR s.[BrandCode] = @BrandCode)
    ORDER BY b.[Name], CASE s.[Channel] WHEN N'Email' THEN 0 WHEN N'Zns' THEN 1 WHEN N'ZaloOa' THEN 2 ELSE 3 END, s.[IsDefault] DESC, s.[SenderAddress];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Comm_Template_GetPaged]
    @SearchTerm NVARCHAR(200) = NULL,
    @Channel NVARCHAR(20) = NULL,
    @BrandCode NVARCHAR(40) = NULL,
    @MessageClass NVARCHAR(20) = NULL,
    @Status NVARCHAR(20) = NULL,
    @PendingApprovalOnly BIT = 0,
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
    SET @Channel = NULLIF(LTRIM(RTRIM(@Channel)), N'');
    SET @BrandCode = NULLIF(LTRIM(RTRIM(@BrandCode)), N'');
    SET @MessageClass = NULLIF(LTRIM(RTRIM(@MessageClass)), N'');
    SET @Status = ISNULL(NULLIF(LTRIM(RTRIM(@Status)), N''), N'Active');
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    SELECT t.[Id],
           (SELECT TOP (1) v.[Id] FROM [dbo].[Comm_TemplateVersions] v WHERE v.[TemplateId] = t.[Id] ORDER BY v.[VersionNo] DESC) AS [LatestVersionId]
    INTO #Rows
    FROM [dbo].[Comm_Templates] t
    WHERE (@Status = N'All' OR t.[Status] = @Status)
      AND (@Channel IS NULL OR t.[Channel] = @Channel)
      AND (@BrandCode IS NULL OR t.[BrandCode] = @BrandCode)
      AND (@MessageClass IS NULL OR t.[MessageClass] = @MessageClass)
      AND (@SearchTerm IS NULL OR t.[Code] LIKE N'%' + @SearchTerm + N'%' OR t.[Name] LIKE N'%' + @SearchTerm + N'%')
      AND (@PendingApprovalOnly = 0 OR EXISTS (SELECT 1 FROM [dbo].[Comm_TemplateVersions] v WHERE v.[TemplateId] = t.[Id] AND v.[Status] = N'PendingApproval'));

    SELECT @TotalCount = COUNT(1) FROM #Rows;

    SELECT t.[Id], t.[Code], t.[Name], t.[Channel], t.[BrandCode], b.[Name] AS [BrandName], t.[Language], t.[MessageClass], t.[ConsentPurposeCode],
           t.[Status], cv.[VersionNo] AS [CurrentVersionNo], lv.[VersionNo] AS [LatestVersionNo], lv.[Status] AS [LatestVersionStatus],
           cv.[ExternalStatus], t.[UpdatedAtUtc], t.[CreatedAtUtc]
    FROM #Rows r
    JOIN [dbo].[Comm_Templates] t ON t.[Id] = r.[Id]
    LEFT JOIN [dbo].[Comm_Brands] b ON b.[Code] = t.[BrandCode]
    LEFT JOIN [dbo].[Comm_TemplateVersions] cv ON cv.[Id] = t.[CurrentVersionId]
    LEFT JOIN [dbo].[Comm_TemplateVersions] lv ON lv.[Id] = r.[LatestVersionId]
    ORDER BY CASE WHEN lv.[Status] = N'PendingApproval' THEN 0 ELSE 1 END, ISNULL(t.[UpdatedAtUtc], t.[CreatedAtUtc]) DESC, t.[Code]
    OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #Rows;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Comm_Template_GetById]
    @Id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @LatestId UNIQUEIDENTIFIER = (SELECT TOP (1) v.[Id] FROM [dbo].[Comm_TemplateVersions] v WHERE v.[TemplateId] = @Id ORDER BY v.[VersionNo] DESC);

    SELECT t.[Id], t.[Code], t.[Name], t.[Channel], t.[BrandCode], b.[Name] AS [BrandName], t.[Language], t.[MessageClass], t.[ConsentPurposeCode],
           t.[Status], cv.[VersionNo] AS [CurrentVersionNo], lv.[VersionNo] AS [LatestVersionNo], lv.[Status] AS [LatestVersionStatus],
           cv.[ExternalStatus], t.[UpdatedAtUtc], t.[CreatedAtUtc], t.[CurrentVersionId], t.[AllowSmsFallback], t.[FallbackTemplateId],
           fb.[Code] AS [FallbackTemplateCode], t.[RowVersion] AS [RowVersionBytes]
    FROM [dbo].[Comm_Templates] t
    LEFT JOIN [dbo].[Comm_Brands] b ON b.[Code] = t.[BrandCode]
    LEFT JOIN [dbo].[Comm_TemplateVersions] cv ON cv.[Id] = t.[CurrentVersionId]
    LEFT JOIN [dbo].[Comm_TemplateVersions] lv ON lv.[Id] = @LatestId
    LEFT JOIN [dbo].[Comm_Templates] fb ON fb.[Id] = t.[FallbackTemplateId]
    WHERE t.[Id] = @Id;

    SELECT v.[Id], v.[VersionNo], v.[Subject], v.[Body], v.[ParametersJson], v.[ExternalTemplateId], v.[ExternalStatus], v.[Status],
           v.[AuthorUserId], au.[FullName] AS [AuthorName], v.[SubmittedAtUtc], v.[ApprovedByUserId], ap.[FullName] AS [ApprovedByName],
           v.[ApprovedAtUtc], v.[RejectReason], v.[CreatedAtUtc], v.[UpdatedAtUtc]
    FROM [dbo].[Comm_TemplateVersions] v
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = v.[AuthorUserId]
    LEFT JOIN [dbo].[Identity_Users] ap ON ap.[Id] = v.[ApprovedByUserId]
    WHERE v.[TemplateId] = @Id
    ORDER BY v.[VersionNo] DESC;
END;
GO

-- Dữ liệu trộn cho xem trước: chỉ trả khi người xem thấy lead (fn_Crm_VisibleLeads) / cơ hội (fn_Crm_VisibleOpportunities)
CREATE OR ALTER PROCEDURE [dbo].[sp_Comm_PreviewContext_Get]
    @CurrentUserId UNIQUEIDENTIFIER,
    @LeadId UNIQUEIDENTIFIER = NULL,
    @OpportunityId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @OpportunityId IS NOT NULL
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM [dbo].[fn_Crm_VisibleOpportunities](@CurrentUserId) v WHERE v.[Id] = @OpportunityId) RETURN;
        SELECT @LeadId = o.[LeadId] FROM [dbo].[Crm_Opportunities] o WHERE o.[Id] = @OpportunityId;
    END
    ELSE IF @LeadId IS NULL OR NOT EXISTS (SELECT 1 FROM [dbo].[fn_Crm_VisibleLeads](@CurrentUserId) v WHERE v.[Id] = @LeadId)
        RETURN;

    SELECT l.[FullName] AS [LeadFullName], l.[LeadCode],
           (SELECT TOP (1) p.[FullName] FROM [dbo].[Crm_LeadParticipants] p
            WHERE p.[LeadId] = l.[Id] AND p.[IsDeleted] = 0 AND p.[IsStudent] = 1 ORDER BY p.[DisplayOrder]) AS [StudentFullName],
           ISNULL((SELECT TOP (1) p.[FullName] FROM [dbo].[Crm_LeadParticipants] p
                   WHERE p.[LeadId] = l.[Id] AND p.[IsDeleted] = 0 AND p.[IsPrimaryContact] = 1 ORDER BY p.[DisplayOrder]), l.[FullName]) AS [ContactFullName],
           ow.[FullName] AS [OwnerFullName], ow.[PhoneNumber] AS [OwnerPhone],
           br.[Name] AS [BranchName], br.[Address] AS [BranchAddress],
           ISNULL(o.[BrandCode], l.[BrandCode]) AS [BrandCode], cb.[Name] AS [BrandName],
           prg.[Name] AS [ProgramName], ik.[Name] AS [IntakeName], ik.[StartDate] AS [IntakeStartDate], o.[OpportunityCode],
           (SELECT TOP (1) c.[FollowUpDateUtc] FROM [dbo].[Crm_ConsultationLogs] c
            WHERE c.[LeadId] = l.[Id] AND c.[IsDeleted] = 0 AND c.[FollowUpDateUtc] IS NOT NULL ORDER BY c.[CreatedAtUtc] DESC) AS [FollowUpAtUtc]
    FROM [dbo].[Crm_Leads] l
    LEFT JOIN [dbo].[Crm_Opportunities] o ON o.[Id] = @OpportunityId
    LEFT JOIN [dbo].[Identity_Users] ow ON ow.[Id] = ISNULL(o.[AssignedToUserId], l.[AssignedToUserId])
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = ISNULL(o.[OwningBranchId], l.[ScopeBranchId])
    LEFT JOIN [dbo].[Comm_Brands] cb ON cb.[Code] = ISNULL(o.[BrandCode], l.[BrandCode])
    LEFT JOIN [dbo].[Crm_Programs] prg ON prg.[Id] = ISNULL(o.[ProgramId], l.[ProgramId])
    LEFT JOIN [dbo].[Crm_Intakes] ik ON ik.[Id] = o.[IntakeId]
    WHERE l.[Id] = @LeadId;
END;
GO

PRINT '--- Migration 20261201_0095 completed ---';
GO
