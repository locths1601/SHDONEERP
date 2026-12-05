-- =========================================================================
-- MIGRATION: 20261201_0089_CrmPhaseA5HouseholdConsentPrivacy.sql
-- Module: CRM — Phase A, Sprint A5 (FEAT-22 sổ đồng ý, FEAT-23 gia đình học sinh, CR-PRV-01 module PRIVACY,
--         CR-FND03-02 chuyển phiên bản — chỉ cần dữ liệu có sẵn, không đổi schema workflow)
-- Thiết kế: docs/business/02_CRM/CRM_PHASE_A_SPECIFICATION.md (§5.1 C/E, §6.5, §6.7, §8, §13.6)
-- Mô tả:
--   1. Crm_LeadParticipants (+ IdNumber cho quy tắc CRM_CONVERT_ID, xóa mềm, gộp khi hợp nhất); điền gia đình cho lead hiện có.
--   2. Module PRIVACY: Prv_ConsentPurposes, Prv_PrivacyNotices, Prv_ContactPoints, Prv_ConsentEvents (append-only:
--      trigger chặn UPDATE/DELETE + DENY cho public), Prv_ConsentStates, Prv_Settings; seed 5 mục đích + ngưỡng tuổi 16.
--   3. Quyền privacy.consent.admin / privacy.consent.export; module PRIVACY + feature privacy.consent; route màn quản trị.
--   4. sp_Party_FindDuplicateCandidates: Party có vai trò Student cũng là "học viên" (Party CRM tạo khi chốt cơ hội).
--   5. Read-side: sp_Crm_LeadParticipant_GetByLead, sp_Crm_Lead_GetConsents, sp_Prv_* (mục đích, thông báo, tra cứu,
--      kiểm tra, đối soát, thiết lập).
-- Safety: Idempotent (IF NOT EXISTS / COL_LENGTH / MERGE / CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261201_0089: CRM Phase A5 household, consent, privacy ---';
GO

-- =========================================================================
-- 1. GIA ĐÌNH HỌC SINH (FEAT-23)
-- =========================================================================
IF OBJECT_ID('dbo.Crm_LeadParticipants', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Crm_LeadParticipants] (
        [Id]                      UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Crm_LeadParticipants_Id] DEFAULT NEWSEQUENTIALID(),
        [LeadId]                  UNIQUEIDENTIFIER NOT NULL,
        [FullName]                NVARCHAR(200)    NULL,
        [PhoneNumber]             NVARCHAR(30)     NULL,
        [PhoneE164]               NVARCHAR(20)     NULL,
        [Email]                   NVARCHAR(200)    NULL,
        [ZaloPhoneE164]           NVARCHAR(20)     NULL,
        [DateOfBirth]             DATE             NULL,
        [IdNumber]                NVARCHAR(30)     NULL,
        [RelationToStudent]       NVARCHAR(20)     NOT NULL,
        [IsStudent]               BIT              NOT NULL CONSTRAINT [DF_Crm_LeadParticipants_IsStudent] DEFAULT 0,
        [IsPrimaryContact]        BIT              NOT NULL CONSTRAINT [DF_Crm_LeadParticipants_IsPrimary] DEFAULT 0,
        [IsDecisionMaker]         BIT              NOT NULL CONSTRAINT [DF_Crm_LeadParticipants_IsDecision] DEFAULT 0,
        [IsPayer]                 BIT              NOT NULL CONSTRAINT [DF_Crm_LeadParticipants_IsPayer] DEFAULT 0,
        [IsLegalGuardian]         BIT              NOT NULL CONSTRAINT [DF_Crm_LeadParticipants_IsGuardian] DEFAULT 0,
        [PartyId]                 UNIQUEIDENTIFIER NULL,
        [DisplayOrder]            INT              NOT NULL CONSTRAINT [DF_Crm_LeadParticipants_Order] DEFAULT 0,
        [IsDeleted]               BIT              NOT NULL CONSTRAINT [DF_Crm_LeadParticipants_IsDeleted] DEFAULT 0,
        [MergedIntoParticipantId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc]            DATETIME2(7)     NOT NULL CONSTRAINT [DF_Crm_LeadParticipants_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId]         UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc]            DATETIME2(7)     NULL,
        [UpdatedByUserId]         UNIQUEIDENTIFIER NULL,
        [RowVersion]              ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Crm_LeadParticipants] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Crm_LeadParticipants_Lead] FOREIGN KEY ([LeadId]) REFERENCES [dbo].[Crm_Leads] ([Id]),
        CONSTRAINT [FK_Crm_LeadParticipants_Party] FOREIGN KEY ([PartyId]) REFERENCES [dbo].[Party_Parties] ([Id]),
        CONSTRAINT [FK_Crm_LeadParticipants_MergedInto] FOREIGN KEY ([MergedIntoParticipantId]) REFERENCES [dbo].[Crm_LeadParticipants] ([Id]),
        CONSTRAINT [CK_Crm_LeadParticipants_Relation] CHECK ([RelationToStudent] IN (N'Self', N'Father', N'Mother', N'Guardian', N'Sibling', N'Relative', N'Other')),
        CONSTRAINT [CK_Crm_LeadParticipants_StudentSelf] CHECK (([IsStudent] = 1 AND [RelationToStudent] = N'Self') OR ([IsStudent] = 0 AND [RelationToStudent] <> N'Self'))
    );
END;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Crm_LeadParticipants_Lead' AND object_id = OBJECT_ID('dbo.Crm_LeadParticipants'))
    CREATE INDEX [IX_Crm_LeadParticipants_Lead] ON [dbo].[Crm_LeadParticipants] ([LeadId]) INCLUDE ([IsStudent], [IsPrimaryContact], [IsDeleted]);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'IX_Crm_LeadParticipants_Phone' AND object_id = OBJECT_ID('dbo.Crm_LeadParticipants'))
    CREATE INDEX [IX_Crm_LeadParticipants_Phone] ON [dbo].[Crm_LeadParticipants] ([PhoneE164]) WHERE [PhoneE164] IS NOT NULL;
GO
-- BR-CRM-031: đúng 1 học sinh / lead (participant còn hiệu lực). "Đúng 1 liên hệ chính" kiểm ở ứng dụng (đổi liên hệ chính cập nhật 2 dòng).
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'UX_Crm_LeadParticipants_Student' AND object_id = OBJECT_ID('dbo.Crm_LeadParticipants'))
    CREATE UNIQUE INDEX [UX_Crm_LeadParticipants_Student] ON [dbo].[Crm_LeadParticipants] ([LeadId]) WHERE [IsStudent] = 1 AND [IsDeleted] = 0;
GO

-- Điền gia đình cho lead hiện có (chưa có participant): Self → 1 người (học sinh + liên hệ chính);
-- Parent / Other → người để lại thông tin (liên hệ chính) + học sinh chưa có tên.
INSERT INTO [dbo].[Crm_LeadParticipants] ([Id], [LeadId], [FullName], [PhoneNumber], [PhoneE164], [Email], [RelationToStudent],
    [IsStudent], [IsPrimaryContact], [IsDecisionMaker], [IsLegalGuardian], [DisplayOrder], [CreatedAtUtc])
SELECT NEWID(), l.[Id], l.[FullName], l.[PhoneNumber], l.[PhoneE164], l.[Email],
       CASE l.[SubmitterRelation] WHEN N'Self' THEN N'Self' WHEN N'Parent' THEN N'Guardian' ELSE N'Other' END,
       CASE WHEN l.[SubmitterRelation] = N'Self' THEN 1 ELSE 0 END,
       1,
       CASE WHEN l.[SubmitterRelation] = N'Parent' THEN 1 ELSE 0 END,
       CASE WHEN l.[SubmitterRelation] = N'Parent' THEN 1 ELSE 0 END,
       0, SYSUTCDATETIME()
FROM [dbo].[Crm_Leads] l
WHERE l.[IsDeleted] = 0 AND l.[MergedIntoLeadId] IS NULL AND l.[PhoneE164] IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM [dbo].[Crm_LeadParticipants] p WHERE p.[LeadId] = l.[Id]);

INSERT INTO [dbo].[Crm_LeadParticipants] ([Id], [LeadId], [RelationToStudent], [IsStudent], [IsPrimaryContact], [DisplayOrder], [CreatedAtUtc])
SELECT NEWID(), l.[Id], N'Self', 1, 0, 1, SYSUTCDATETIME()
FROM [dbo].[Crm_Leads] l
WHERE l.[IsDeleted] = 0 AND l.[MergedIntoLeadId] IS NULL AND l.[SubmitterRelation] <> N'Self'
  AND EXISTS (SELECT 1 FROM [dbo].[Crm_LeadParticipants] p WHERE p.[LeadId] = l.[Id])
  AND NOT EXISTS (SELECT 1 FROM [dbo].[Crm_LeadParticipants] p WHERE p.[LeadId] = l.[Id] AND p.[IsStudent] = 1);
GO

-- =========================================================================
-- 2. MODULE PRIVACY (CR-PRV-01)
-- =========================================================================
IF OBJECT_ID('dbo.Prv_ConsentPurposes', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Prv_ConsentPurposes] (
        [Id]                      UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Prv_ConsentPurposes_Id] DEFAULT NEWSEQUENTIALID(),
        [Code]                    NVARCHAR(50)     NOT NULL,
        [Name]                    NVARCHAR(200)    NOT NULL,
        [Description]             NVARCHAR(1000)   NULL,
        [LegalBasisNote]          NVARCHAR(1000)   NULL,
        [RequiresExplicitConsent] BIT              NOT NULL CONSTRAINT [DF_Prv_ConsentPurposes_Explicit] DEFAULT 1,
        [RequiresBrand]           BIT              NOT NULL CONSTRAINT [DF_Prv_ConsentPurposes_Brand] DEFAULT 0,
        [IsActive]                BIT              NOT NULL CONSTRAINT [DF_Prv_ConsentPurposes_IsActive] DEFAULT 1,
        [DisplayOrder]            INT              NOT NULL CONSTRAINT [DF_Prv_ConsentPurposes_Order] DEFAULT 0,
        [CreatedAtUtc]            DATETIME2(7)     NOT NULL CONSTRAINT [DF_Prv_ConsentPurposes_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId]         UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc]            DATETIME2(7)     NULL,
        [UpdatedByUserId]         UNIQUEIDENTIFIER NULL,
        [RowVersion]              ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Prv_ConsentPurposes] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Prv_ConsentPurposes_Code] UNIQUE ([Code])
    );
END;
GO

IF OBJECT_ID('dbo.Prv_PrivacyNotices', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Prv_PrivacyNotices] (
        [Id]                UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Prv_PrivacyNotices_Id] DEFAULT NEWSEQUENTIALID(),
        [Code]              NVARCHAR(50)     NOT NULL,
        [BrandCode]         NVARCHAR(50)     NULL,
        [LegalEntityId]     UNIQUEIDENTIFIER NOT NULL,
        [VersionNo]         INT              NOT NULL,
        [Language]          NVARCHAR(10)     NOT NULL CONSTRAINT [DF_Prv_PrivacyNotices_Language] DEFAULT N'vi',
        [Title]             NVARCHAR(300)    NOT NULL,
        [ContentMarkdown]   NVARCHAR(MAX)    NOT NULL,
        [ContentHash]       NVARCHAR(64)     NOT NULL,
        [EffectiveFrom]     DATE             NULL,
        [Status]            NVARCHAR(20)     NOT NULL CONSTRAINT [DF_Prv_PrivacyNotices_Status] DEFAULT N'Draft',
        [PublishedAtUtc]    DATETIME2(7)     NULL,
        [PublishedByUserId] UNIQUEIDENTIFIER NULL,
        [CreatedAtUtc]      DATETIME2(7)     NOT NULL CONSTRAINT [DF_Prv_PrivacyNotices_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [CreatedByUserId]   UNIQUEIDENTIFIER NULL,
        [UpdatedAtUtc]      DATETIME2(7)     NULL,
        [UpdatedByUserId]   UNIQUEIDENTIFIER NULL,
        [RowVersion]        ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Prv_PrivacyNotices] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Prv_PrivacyNotices_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id]),
        CONSTRAINT [UQ_Prv_PrivacyNotices_Version] UNIQUE ([Code], [LegalEntityId], [VersionNo]),
        CONSTRAINT [CK_Prv_PrivacyNotices_Status] CHECK ([Status] IN (N'Draft', N'Published', N'Retired'))
    );
END;
GO
-- Tối đa 1 bản nháp và 1 bản đang xuất bản cho mỗi (mã, pháp nhân)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = 'UX_Prv_PrivacyNotices_Draft' AND object_id = OBJECT_ID('dbo.Prv_PrivacyNotices'))
    CREATE UNIQUE INDEX [UX_Prv_PrivacyNotices_Draft] ON [dbo].[Prv_PrivacyNotices] ([Code], [LegalEntityId]) WHERE [Status] = N'Draft';
GO

IF OBJECT_ID('dbo.Prv_ContactPoints', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Prv_ContactPoints] (
        [Id]              UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Prv_ContactPoints_Id] DEFAULT NEWSEQUENTIALID(),
        [ChannelType]     NVARCHAR(10)     NOT NULL,
        [NormalizedValue] NVARCHAR(200)    NOT NULL,
        [ValueHash]       NVARCHAR(64)     NOT NULL,
        [CreatedAtUtc]    DATETIME2(7)     NOT NULL CONSTRAINT [DF_Prv_ContactPoints_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Prv_ContactPoints] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [UQ_Prv_ContactPoints_Value] UNIQUE ([ChannelType], [NormalizedValue]),
        CONSTRAINT [CK_Prv_ContactPoints_Type] CHECK ([ChannelType] IN (N'Phone', N'Email'))
    );
END;
GO

IF OBJECT_ID('dbo.Prv_ConsentEvents', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Prv_ConsentEvents] (
        [Id]                    UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Prv_ConsentEvents_Id] DEFAULT NEWSEQUENTIALID(),
        [ContactPointId]        UNIQUEIDENTIFIER NOT NULL,
        [SubjectType]           NVARCHAR(30)     NOT NULL,
        [SubjectId]             UNIQUEIDENTIFIER NOT NULL,
        [PurposeCode]           NVARCHAR(50)     NOT NULL,
        [Channel]               NVARCHAR(10)     NULL,
        [BrandCode]             NVARCHAR(50)     NULL,
        [LegalEntityId]         UNIQUEIDENTIFIER NOT NULL,
        [Action]                NVARCHAR(10)     NOT NULL,
        [CaptureMethod]         NVARCHAR(20)     NOT NULL,
        [EvidenceStrength]      NVARCHAR(10)     NOT NULL CONSTRAINT [DF_Prv_ConsentEvents_Strength] DEFAULT N'Normal',
        [PrivacyNoticeId]       UNIQUEIDENTIFIER NULL,
        [EvidenceJson]          NVARCHAR(MAX)    NULL,
        [EvidenceDocumentId]    UNIQUEIDENTIFIER NULL,
        [GuardianParticipantId] UNIQUEIDENTIFIER NULL,
        [CapturedByUserId]      UNIQUEIDENTIFIER NULL,
        [OccurredAtUtc]         DATETIME2(7)     NOT NULL,
        [CreatedAtUtc]          DATETIME2(7)     NOT NULL CONSTRAINT [DF_Prv_ConsentEvents_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        CONSTRAINT [PK_Prv_ConsentEvents] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Prv_ConsentEvents_ContactPoint] FOREIGN KEY ([ContactPointId]) REFERENCES [dbo].[Prv_ContactPoints] ([Id]),
        CONSTRAINT [FK_Prv_ConsentEvents_Purpose] FOREIGN KEY ([PurposeCode]) REFERENCES [dbo].[Prv_ConsentPurposes] ([Code]),
        CONSTRAINT [FK_Prv_ConsentEvents_Notice] FOREIGN KEY ([PrivacyNoticeId]) REFERENCES [dbo].[Prv_PrivacyNotices] ([Id]),
        CONSTRAINT [FK_Prv_ConsentEvents_Document] FOREIGN KEY ([EvidenceDocumentId]) REFERENCES [dbo].[Doc_Documents] ([Id]),
        CONSTRAINT [CK_Prv_ConsentEvents_Subject] CHECK ([SubjectType] IN (N'CrmLeadParticipant', N'Party')),
        CONSTRAINT [CK_Prv_ConsentEvents_Action] CHECK ([Action] IN (N'Grant', N'Withdraw', N'Deny')),
        CONSTRAINT [CK_Prv_ConsentEvents_Channel] CHECK ([Channel] IS NULL OR [Channel] IN (N'Phone', N'Email', N'Zalo', N'Sms')),
        CONSTRAINT [CK_Prv_ConsentEvents_Method] CHECK ([CaptureMethod] IN (N'WebForm', N'PaperForm', N'VerbalCall', N'InPerson', N'Import',
                                                                              N'SelfService', N'Unsubscribe', N'SubjectLink')),
        CONSTRAINT [CK_Prv_ConsentEvents_Strength] CHECK ([EvidenceStrength] IN (N'Low', N'Normal'))
    );
    CREATE INDEX [IX_Prv_ConsentEvents_ContactPoint] ON [dbo].[Prv_ConsentEvents] ([ContactPointId], [OccurredAtUtc]);
    CREATE INDEX [IX_Prv_ConsentEvents_Subject] ON [dbo].[Prv_ConsentEvents] ([SubjectType], [SubjectId]);
END;
GO

-- BR-CRM-033 / §6.7 AC: sự kiện đồng ý là append-only — mọi UPDATE / DELETE bị từ chối ở DB (kể cả truy cập trực tiếp).
CREATE OR ALTER TRIGGER [dbo].[TR_Prv_ConsentEvents_AppendOnly]
ON [dbo].[Prv_ConsentEvents]
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51089, N'Prv_ConsentEvents là sổ chỉ ghi thêm (append-only): không được sửa hoặc xóa sự kiện đồng ý.', 1;
END;
GO
-- Người dùng DB không phải chủ sở hữu chỉ INSERT / SELECT
DENY UPDATE, DELETE ON [dbo].[Prv_ConsentEvents] TO [public];
GO

IF OBJECT_ID('dbo.Prv_ConsentStates', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Prv_ConsentStates] (
        [Id]             UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Prv_ConsentStates_Id] DEFAULT NEWSEQUENTIALID(),
        [ContactPointId] UNIQUEIDENTIFIER NOT NULL,
        [PurposeCode]    NVARCHAR(50)     NOT NULL,
        [Channel]        NVARCHAR(10)     NULL,
        [BrandCode]      NVARCHAR(50)     NULL,
        [Status]         NVARCHAR(10)     NOT NULL,
        [LastEventId]    UNIQUEIDENTIFIER NOT NULL,
        [LastEventAtUtc] DATETIME2(7)     NOT NULL,
        [UpdatedAtUtc]   DATETIME2(7)     NOT NULL CONSTRAINT [DF_Prv_ConsentStates_UpdatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [RowVersion]     ROWVERSION       NOT NULL,
        CONSTRAINT [PK_Prv_ConsentStates] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Prv_ConsentStates_ContactPoint] FOREIGN KEY ([ContactPointId]) REFERENCES [dbo].[Prv_ContactPoints] ([Id]),
        CONSTRAINT [FK_Prv_ConsentStates_LastEvent] FOREIGN KEY ([LastEventId]) REFERENCES [dbo].[Prv_ConsentEvents] ([Id]),
        CONSTRAINT [CK_Prv_ConsentStates_Status] CHECK ([Status] IN (N'Granted', N'Withdrawn', N'Denied', N'Unknown'))
    );
    -- NULL (mọi kênh / mọi thương hiệu) được coi là một giá trị trong chỉ mục duy nhất của SQL Server
    CREATE UNIQUE INDEX [UX_Prv_ConsentStates_Key] ON [dbo].[Prv_ConsentStates] ([ContactPointId], [PurposeCode], [Channel], [BrandCode]);
END;
GO

IF OBJECT_ID('dbo.Prv_Settings', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Prv_Settings] (
        [Id]                UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_Prv_Settings_Id] DEFAULT NEWSEQUENTIALID(),
        [LegalEntityId]     UNIQUEIDENTIFIER NULL,
        [MinorAgeThreshold] INT              NOT NULL CONSTRAINT [DF_Prv_Settings_Age] DEFAULT 16,
        [CreatedAtUtc]      DATETIME2(7)     NOT NULL CONSTRAINT [DF_Prv_Settings_CreatedAtUtc] DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc]      DATETIME2(7)     NULL,
        CONSTRAINT [PK_Prv_Settings] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [CK_Prv_Settings_Age] CHECK ([MinorAgeThreshold] BETWEEN 0 AND 25)
    );
    CREATE UNIQUE INDEX [UX_Prv_Settings_LegalEntity] ON [dbo].[Prv_Settings] ([LegalEntityId]);
END;
GO

-- AS-A-07: mặc định 16 tuổi (theo cách hiểu NĐ 13/2023) — pháp chế xác nhận, sửa được theo pháp nhân.
IF NOT EXISTS (SELECT 1 FROM [dbo].[Prv_Settings] WHERE [LegalEntityId] IS NULL)
    INSERT INTO [dbo].[Prv_Settings] ([Id], [LegalEntityId], [MinorAgeThreshold], [CreatedAtUtc]) VALUES (NEWID(), NULL, 16, SYSUTCDATETIME());
GO

-- Danh mục mục đích (đề xuất §6.7 — pháp chế sửa; không ghi đè nếu đã có mã)
MERGE [dbo].[Prv_ConsentPurposes] AS target
USING (VALUES
    (N'CONSULT_ON_REQUEST',             N'Liên hệ tư vấn theo yêu cầu',            N'Liên hệ tư vấn theo yêu cầu khách vừa gửi.',
        N'TBD pháp chế: đồng ý riêng hay dựa trên yêu cầu của chủ thể.', 0, 0, 10),
    (N'MARKETING_SAME_BRAND',           N'Nhận tin chương trình của thương hiệu',   N'Gửi thông tin chương trình, ưu đãi, sự kiện của thương hiệu khách đã đăng ký.',
        N'Đồng ý rõ ràng, tách khỏi tư vấn.', 1, 1, 20),
    (N'MARKETING_GROUP_BRANDS',         N'Nhận tin từ các thương hiệu SHD khác',     N'Nhận thông tin từ các thương hiệu khác trong hệ sinh thái SHD.',
        N'Không bao giờ mặc định.', 1, 0, 30),
    (N'SHARE_WITH_PARTNER_INSTITUTION', N'Chia sẻ hồ sơ với trường / đối tác',       N'Chuyển hồ sơ cho trường / đối tác ở nước ngoài.',
        N'Có chuyển dữ liệu ra nước ngoài — pháp chế xác nhận thủ tục.', 1, 0, 40),
    (N'CALL_RECORDING',                 N'Ghi âm cuộc gọi',                          N'Ghi âm cuộc gọi tư vấn (dành cho Phase D — tổng đài).',
        NULL, 1, 0, 50)
) AS src ([Code], [Name], [Description], [LegalBasisNote], [RequiresExplicitConsent], [RequiresBrand], [DisplayOrder])
ON target.[Code] = src.[Code]
WHEN NOT MATCHED THEN
    INSERT ([Id], [Code], [Name], [Description], [LegalBasisNote], [RequiresExplicitConsent], [RequiresBrand], [IsActive], [DisplayOrder], [CreatedAtUtc])
    VALUES (NEWID(), src.[Code], src.[Name], src.[Description], src.[LegalBasisNote], src.[RequiresExplicitConsent], src.[RequiresBrand], 1,
            src.[DisplayOrder], SYSUTCDATETIME());
GO

-- =========================================================================
-- 3. QUYỀN + REGISTRY (§8)
-- =========================================================================
MERGE [dbo].[Identity_Permissions] AS target
USING (VALUES
    ('privacy.consent.admin',  N'Quản trị đồng ý & thông báo bảo mật', 'PRIVACY', N'Quản lý mục đích xử lý dữ liệu, thông báo bảo mật có phiên bản, tra cứu sổ đồng ý'),
    ('privacy.consent.export', N'Xuất bằng chứng đồng ý',              'PRIVACY', N'Xuất bằng chứng đồng ý của một chủ thể dữ liệu theo yêu cầu')
) AS src ([Code], [Name], [Module], [Description])
ON target.[Code] = src.[Code]
WHEN MATCHED THEN
    UPDATE SET target.[Name] = src.[Name], target.[Module] = src.[Module], target.[Description] = src.[Description]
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
    WHERE p.[Code] IN ('privacy.consent.admin', 'privacy.consent.export')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] ugp WHERE ugp.[UserGroupId] = @AdminGroupId AND ugp.[PermissionId] = p.[Id]);
GO

IF OBJECT_ID('dbo.System_Modules', 'U') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM [dbo].[System_Modules] WHERE [Code] = 'PRIVACY')
    INSERT INTO [dbo].[System_Modules] ([Id], [Code], [Name], [Description], [Version], [OrderIndex], [Icon], [Status], [IsActive], [CreatedAtUtc])
    VALUES ('C1000000-0000-0000-0000-000000000020', 'PRIVACY', N'Quyền riêng tư & Đồng ý',
            N'Sổ đồng ý xử lý dữ liệu cá nhân, thông báo bảo mật (platform — CRM, Communication Hub dùng chung)', '1.0.0', 95, 'ShieldCheck', 'Active', 1, SYSUTCDATETIME());
GO

IF OBJECT_ID('dbo.System_Features', 'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM [dbo].[System_Features] WHERE [Code] = 'privacy.consent')
        INSERT INTO [dbo].[System_Features] ([Id], [ModuleId], [Code], [Name], [Description], [FeatureType], [RoutePath], [ApiEndpoint], [ComponentKey],
                                             [Icon], [OrderIndex], [SupportedActions], [Status], [OwnerTeam], [DataClassification], [IsEnabledGlobal], [CreatedAtUtc])
        SELECT 'F1000000-0000-0000-0000-000000000120', m.[Id], 'privacy.consent', N'Sổ đồng ý & thông báo bảo mật',
               N'Mục đích, thông báo bảo mật có phiên bản, đối soát (SCR-CRM-11)', 'Screen', '/crm/admin/consent', '/api/v1/privacy',
               'PrivacyConsentAdminPage', 'ShieldCheck', 10, '["view","create","edit","export"]', 'Active', 'Operations', 'Confidential', 1, SYSUTCDATETIME()
        FROM [dbo].[System_Modules] m WHERE m.[Code] = 'PRIVACY';

    UPDATE [dbo].[System_Features] SET [RoutePath] = '/crm/admin/consent', [UpdatedAtUtc] = SYSUTCDATETIME()
    WHERE [Code] = 'crm.consent.ledger' AND ([RoutePath] IS NULL OR [RoutePath] <> '/crm/admin/consent');
END;
GO

-- =========================================================================
-- 4. TÌM ỨNG VIÊN TRÙNG PARTY: vai trò Student cũng là học viên (Party CRM tạo khi chốt chưa có hồ sơ học viên)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Party_FindDuplicateCandidates]
    @IdNumber NVARCHAR(100) = NULL,
    @FullName NVARCHAR(400) = NULL,
    @DateOfBirth DATE = NULL,
    @Phone NVARCHAR(250) = NULL,
    @Email NVARCHAR(250) = NULL,
    @ExcludePartyId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @nId NVARCHAR(100) = [dbo].[fn_Party_NormalizeIdNumber](@IdNumber);
    DECLARE @nName NVARCHAR(400) = [dbo].[fn_Party_NormalizeName](@FullName);
    DECLARE @nPhone NVARCHAR(250) = [dbo].[fn_Party_NormalizePhone](@Phone);
    DECLARE @nEmail NVARCHAR(250) = [dbo].[fn_Party_NormalizeEmail](@Email);

    ;WITH hits AS (
        SELECT i.[PartyId] FROM [dbo].[Party_PartyIdentifications] i
        WHERE @nId IS NOT NULL AND i.[IsActive] = 1 AND i.[NormalizedNumber] = @nId
        UNION
        SELECT c.[PartyId] FROM [dbo].[Party_PartyContactMethods] c
        WHERE @nPhone IS NOT NULL AND c.[ContactType] = N'Phone' AND c.[NormalizedValue] = @nPhone
        UNION
        SELECT c.[PartyId] FROM [dbo].[Party_PartyContactMethods] c
        WHERE @nEmail IS NOT NULL AND c.[ContactType] = N'Email' AND c.[NormalizedValue] = @nEmail
        UNION
        SELECT per.[PartyId] FROM [dbo].[Party_Persons] per
        WHERE @nName IS NOT NULL AND per.[NormalizedFullName] = @nName
    ),
    scored AS (
        SELECT
            p.[Id] AS [PartyId],
            LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName]))) AS [FullName],
            per.[DateOfBirth],
            CAST(CASE WHEN @nId IS NOT NULL AND EXISTS (
                SELECT 1 FROM [dbo].[Party_PartyIdentifications] i
                WHERE i.[PartyId] = p.[Id] AND i.[IsActive] = 1 AND i.[NormalizedNumber] = @nId) THEN 1 ELSE 0 END AS BIT) AS [MatchIdNumber],
            CAST(CASE WHEN @nName IS NOT NULL AND per.[NormalizedFullName] = @nName THEN 1 ELSE 0 END AS BIT) AS [MatchFullName],
            CAST(CASE WHEN @DateOfBirth IS NOT NULL AND per.[DateOfBirth] = @DateOfBirth THEN 1 ELSE 0 END AS BIT) AS [MatchDateOfBirth],
            CAST(CASE WHEN @DateOfBirth IS NOT NULL AND YEAR(per.[DateOfBirth]) = YEAR(@DateOfBirth) THEN 1 ELSE 0 END AS BIT) AS [MatchBirthYear],
            CAST(CASE WHEN @nPhone IS NOT NULL AND EXISTS (
                SELECT 1 FROM [dbo].[Party_PartyContactMethods] c
                WHERE c.[PartyId] = p.[Id] AND c.[ContactType] = N'Phone' AND c.[NormalizedValue] = @nPhone) THEN 1 ELSE 0 END AS BIT) AS [MatchPhone],
            CAST(CASE WHEN @nEmail IS NOT NULL AND EXISTS (
                SELECT 1 FROM [dbo].[Party_PartyContactMethods] c
                WHERE c.[PartyId] = p.[Id] AND c.[ContactType] = N'Email' AND c.[NormalizedValue] = @nEmail) THEN 1 ELSE 0 END AS BIT) AS [MatchEmail]
        FROM (SELECT DISTINCT [PartyId] FROM hits) h
        JOIN [dbo].[Party_Parties] p ON p.[Id] = h.[PartyId] AND p.[IsDeleted] = 0
        JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
        WHERE (@ExcludePartyId IS NULL OR p.[Id] <> @ExcludePartyId)
    )
    SELECT TOP 50
        s.*,
        (SELECT TOP 1 c.[Value] FROM [dbo].[Party_PartyContactMethods] c
         WHERE c.[PartyId] = s.[PartyId] AND c.[ContactType] = N'Phone' ORDER BY c.[IsPrimary] DESC, c.[CreatedAtUtc] DESC) AS [Phone],
        (SELECT TOP 1 c.[Value] FROM [dbo].[Party_PartyContactMethods] c
         WHERE c.[PartyId] = s.[PartyId] AND c.[ContactType] = N'Email' ORDER BY c.[IsPrimary] DESC, c.[CreatedAtUtc] DESC) AS [Email],
        (SELECT TOP 1 i.[IdentificationNumber] FROM [dbo].[Party_PartyIdentifications] i
         WHERE i.[PartyId] = s.[PartyId] AND i.[IsActive] = 1 ORDER BY i.[CreatedAtUtc] DESC) AS [IdNumber],
        emp.[Id] AS [EmployeeId],
        emp.[EmployeeCode],
        emp.[Status] AS [EmployeeStatus],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] m
                               WHERE m.[EmployeeId] = emp.[Id] AND m.[Status] IN (N'Active', N'Probation', N'OnLeave'))
                  THEN 1 ELSE 0 END AS BIT) AS [HasEffectiveEmployment],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[Std_StudentProfiles] sp
                               WHERE sp.[PartyId] = s.[PartyId] AND sp.[IsDeleted] = 0)
                    OR EXISTS (SELECT 1 FROM [dbo].[Party_PartyRoles] pr
                               WHERE pr.[PartyId] = s.[PartyId] AND pr.[RoleType] = N'Student' AND pr.[IsActive] = 1)
                  THEN 1 ELSE 0 END AS BIT) AS [IsStudent],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[Party_PartyRelationships] r
                               WHERE r.[ToPartyId] = s.[PartyId]) THEN 1 ELSE 0 END AS BIT) AS [IsRelative]
    FROM scored s
    OUTER APPLY (
        SELECT TOP 1 e.[Id], e.[EmployeeCode], e.[Status]
        FROM [dbo].[Hrm_Employees] e
        WHERE e.[PartyId] = s.[PartyId] AND e.[IsDeleted] = 0
    ) emp
    ORDER BY (CAST(s.[MatchIdNumber] AS INT) * 8 + CAST(s.[MatchPhone] AS INT) * 3 + CAST(s.[MatchEmail] AS INT) * 3
              + CAST(s.[MatchFullName] AS INT) * 2 + CAST(s.[MatchDateOfBirth] AS INT) * 2) DESC,
             s.[FullName];
END;
GO

-- =========================================================================
-- 5. READ-SIDE
-- =========================================================================

-- Lead xem được: fn_Crm_VisibleLeads hoặc có cơ hội xem được (người phụ trách cơ hội làm việc với gia đình).
CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_LeadParticipant_GetByLead]
    @CurrentUserId UNIQUEIDENTIFIER,
    @LeadId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL RETURN;
    IF NOT EXISTS (SELECT 1 FROM [dbo].[fn_Crm_VisibleLeads](@CurrentUserId) v WHERE v.[Id] = @LeadId)
       AND NOT EXISTS (SELECT 1 FROM [dbo].[Crm_Opportunities] o
                       JOIN [dbo].[fn_Crm_VisibleOpportunities](@CurrentUserId) vo ON vo.[Id] = o.[Id]
                       WHERE o.[LeadId] = @LeadId)
        RETURN;

    SELECT p.[Id], p.[LeadId], p.[FullName], p.[PhoneNumber], p.[PhoneE164], p.[Email], p.[ZaloPhoneE164], p.[DateOfBirth], p.[IdNumber],
           p.[RelationToStudent], p.[IsStudent], p.[IsPrimaryContact], p.[IsDecisionMaker], p.[IsPayer], p.[IsLegalGuardian],
           p.[PartyId], pa.[Code] AS [PartyCode], p.[DisplayOrder], p.[RowVersion] AS [RowVersionBytes]
    FROM [dbo].[Crm_LeadParticipants] p
    LEFT JOIN [dbo].[Party_Parties] pa ON pa.[Id] = p.[PartyId]
    WHERE p.[LeadId] = @LeadId AND p.[IsDeleted] = 0
    ORDER BY p.[IsStudent] DESC, p.[DisplayOrder], p.[CreatedAtUtc];
END;
GO

-- Đồng ý của lead: điểm liên lạc của người trong gia đình (kể cả người đã gộp khi hợp nhất), trạng thái hiện hành, 200 sự kiện gần nhất.
CREATE OR ALTER PROCEDURE [dbo].[sp_Crm_Lead_GetConsents]
    @CurrentUserId UNIQUEIDENTIFIER,
    @LeadId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Visible BIT = 0;
    IF @CurrentUserId IS NOT NULL
       AND (EXISTS (SELECT 1 FROM [dbo].[fn_Crm_VisibleLeads](@CurrentUserId) v WHERE v.[Id] = @LeadId)
            OR EXISTS (SELECT 1 FROM [dbo].[Crm_Opportunities] o
                       JOIN [dbo].[fn_Crm_VisibleOpportunities](@CurrentUserId) vo ON vo.[Id] = o.[Id]
                       WHERE o.[LeadId] = @LeadId))
        SET @Visible = 1;

    DECLARE @Contacts TABLE ([ParticipantId] UNIQUEIDENTIFIER, [ParticipantName] NVARCHAR(200), [IsStudent] BIT, [IsPrimaryContact] BIT,
                             [RelationToStudent] NVARCHAR(20), [DisplayOrder] INT, [ContactPointType] NVARCHAR(10), [ContactValue] NVARCHAR(200));
    IF @Visible = 1
        INSERT INTO @Contacts
        SELECT p.[Id], p.[FullName], p.[IsStudent], p.[IsPrimaryContact], p.[RelationToStudent], p.[DisplayOrder], x.[Type], x.[Value]
        FROM [dbo].[Crm_LeadParticipants] p
        CROSS APPLY (VALUES (N'Phone', p.[PhoneE164]), (N'Email', p.[Email])) x ([Type], [Value])
        WHERE x.[Value] IS NOT NULL
          AND (  (p.[LeadId] = @LeadId AND p.[IsDeleted] = 0)
              OR p.[MergedIntoParticipantId] IN (SELECT a.[Id] FROM [dbo].[Crm_LeadParticipants] a WHERE a.[LeadId] = @LeadId AND a.[IsDeleted] = 0));

    SELECT c.[ParticipantId], c.[ParticipantName], c.[IsStudent], c.[IsPrimaryContact], c.[RelationToStudent], c.[DisplayOrder],
           c.[ContactPointType], c.[ContactValue], cp.[Id] AS [ContactPointId]
    FROM @Contacts c
    LEFT JOIN [dbo].[Prv_ContactPoints] cp ON cp.[ChannelType] = c.[ContactPointType] AND cp.[NormalizedValue] = c.[ContactValue];

    SELECT s.[ContactPointId], cp.[ChannelType] AS [ContactPointType], cp.[NormalizedValue] AS [ContactValue], s.[PurposeCode],
           pu.[Name] AS [PurposeName], s.[Channel], s.[BrandCode], s.[Status], s.[LastEventId], s.[LastEventAtUtc]
    FROM [dbo].[Prv_ConsentStates] s
    JOIN [dbo].[Prv_ContactPoints] cp ON cp.[Id] = s.[ContactPointId]
    LEFT JOIN [dbo].[Prv_ConsentPurposes] pu ON pu.[Code] = s.[PurposeCode]
    WHERE EXISTS (SELECT 1 FROM @Contacts c WHERE c.[ContactPointType] = cp.[ChannelType] AND c.[ContactValue] = cp.[NormalizedValue]);

    SELECT TOP 200 e.[Id], e.[ContactPointId], cp.[ChannelType] AS [ContactPointType], cp.[NormalizedValue] AS [ContactValue],
           e.[SubjectType], e.[SubjectId],
           COALESCE(sp.[FullName], LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName])))) AS [SubjectName],
           e.[PurposeCode], pu.[Name] AS [PurposeName], e.[Channel], e.[BrandCode], e.[Action], e.[CaptureMethod], e.[EvidenceStrength],
           e.[PrivacyNoticeId], n.[Code] AS [PrivacyNoticeCode], n.[VersionNo] AS [PrivacyNoticeVersion], e.[EvidenceJson], e.[EvidenceDocumentId],
           e.[GuardianParticipantId], g.[FullName] AS [GuardianName], e.[CapturedByUserId], u.[FullName] AS [CapturedByName], e.[OccurredAtUtc]
    FROM [dbo].[Prv_ConsentEvents] e
    JOIN [dbo].[Prv_ContactPoints] cp ON cp.[Id] = e.[ContactPointId]
    LEFT JOIN [dbo].[Prv_ConsentPurposes] pu ON pu.[Code] = e.[PurposeCode]
    LEFT JOIN [dbo].[Prv_PrivacyNotices] n ON n.[Id] = e.[PrivacyNoticeId]
    LEFT JOIN [dbo].[Crm_LeadParticipants] sp ON e.[SubjectType] = N'CrmLeadParticipant' AND sp.[Id] = e.[SubjectId]
    LEFT JOIN [dbo].[Party_Persons] per ON e.[SubjectType] = N'Party' AND per.[PartyId] = e.[SubjectId]
    LEFT JOIN [dbo].[Crm_LeadParticipants] g ON g.[Id] = e.[GuardianParticipantId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = e.[CapturedByUserId]
    WHERE EXISTS (SELECT 1 FROM @Contacts c WHERE c.[ContactPointType] = cp.[ChannelType] AND c.[ContactValue] = cp.[NormalizedValue])
    ORDER BY e.[OccurredAtUtc] DESC;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Prv_ConsentPurpose_GetAll]
    @IncludeInactive BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SELECT [Id], [Code], [Name], [Description], [LegalBasisNote], [RequiresExplicitConsent], [RequiresBrand], [IsActive], [DisplayOrder],
           [RowVersion] AS [RowVersionBytes]
    FROM [dbo].[Prv_ConsentPurposes]
    WHERE @IncludeInactive = 1 OR [IsActive] = 1
    ORDER BY [DisplayOrder], [Code];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Prv_PrivacyNotice_GetList]
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT n.[Id], n.[Code], n.[BrandCode], n.[LegalEntityId], le.[Name] AS [LegalEntityName], n.[VersionNo], n.[Language], n.[Title],
           n.[ContentMarkdown], n.[ContentHash], n.[EffectiveFrom], n.[Status], n.[PublishedAtUtc], u.[FullName] AS [PublishedByName],
           (SELECT COUNT(1) FROM [dbo].[Prv_ConsentEvents] e WHERE e.[PrivacyNoticeId] = n.[Id]) AS [EventCount],
           n.[RowVersion] AS [RowVersionBytes]
    FROM [dbo].[Prv_PrivacyNotices] n
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = n.[LegalEntityId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = n.[PublishedByUserId]
    WHERE (@LegalEntityId IS NULL OR n.[LegalEntityId] = @LegalEntityId)
      AND (@Status IS NULL OR n.[Status] = @Status)
    ORDER BY n.[Code], le.[Name], n.[VersionNo] DESC;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Prv_Consent_GetByContactPoint]
    @ChannelType NVARCHAR(10),
    @Value NVARCHAR(200)
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @CpId UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[Prv_ContactPoints] WHERE [ChannelType] = @ChannelType AND [NormalizedValue] = @Value);
    SELECT @CpId AS [ContactPointId];

    SELECT s.[ContactPointId], @ChannelType AS [ContactPointType], @Value AS [ContactValue], s.[PurposeCode], pu.[Name] AS [PurposeName],
           s.[Channel], s.[BrandCode], s.[Status], s.[LastEventId], s.[LastEventAtUtc]
    FROM [dbo].[Prv_ConsentStates] s
    LEFT JOIN [dbo].[Prv_ConsentPurposes] pu ON pu.[Code] = s.[PurposeCode]
    WHERE s.[ContactPointId] = @CpId
    ORDER BY pu.[DisplayOrder], s.[PurposeCode], s.[Channel], s.[BrandCode];

    SELECT e.[Id], e.[ContactPointId], @ChannelType AS [ContactPointType], @Value AS [ContactValue], e.[SubjectType], e.[SubjectId],
           COALESCE(sp.[FullName], LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName])))) AS [SubjectName],
           e.[PurposeCode], pu.[Name] AS [PurposeName], e.[Channel], e.[BrandCode], e.[Action], e.[CaptureMethod], e.[EvidenceStrength],
           e.[PrivacyNoticeId], n.[Code] AS [PrivacyNoticeCode], n.[VersionNo] AS [PrivacyNoticeVersion], e.[EvidenceJson], e.[EvidenceDocumentId],
           e.[GuardianParticipantId], g.[FullName] AS [GuardianName], e.[CapturedByUserId], u.[FullName] AS [CapturedByName], e.[OccurredAtUtc]
    FROM [dbo].[Prv_ConsentEvents] e
    LEFT JOIN [dbo].[Prv_ConsentPurposes] pu ON pu.[Code] = e.[PurposeCode]
    LEFT JOIN [dbo].[Prv_PrivacyNotices] n ON n.[Id] = e.[PrivacyNoticeId]
    LEFT JOIN [dbo].[Crm_LeadParticipants] sp ON e.[SubjectType] = N'CrmLeadParticipant' AND sp.[Id] = e.[SubjectId]
    LEFT JOIN [dbo].[Party_Persons] per ON e.[SubjectType] = N'Party' AND per.[PartyId] = e.[SubjectId]
    LEFT JOIN [dbo].[Crm_LeadParticipants] g ON g.[Id] = e.[GuardianParticipantId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = e.[CapturedByUserId]
    WHERE e.[ContactPointId] = @CpId
    ORDER BY e.[OccurredAtUtc] DESC;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Prv_Consent_GetBySubject]
    @SubjectType NVARCHAR(30),
    @SubjectId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SELECT e.[Id], e.[ContactPointId], cp.[ChannelType] AS [ContactPointType], cp.[NormalizedValue] AS [ContactValue], e.[SubjectType], e.[SubjectId],
           COALESCE(sp.[FullName], LTRIM(RTRIM(CONCAT(per.[LastName], N' ', per.[FirstName])))) AS [SubjectName],
           e.[PurposeCode], pu.[Name] AS [PurposeName], e.[Channel], e.[BrandCode], e.[Action], e.[CaptureMethod], e.[EvidenceStrength],
           e.[PrivacyNoticeId], n.[Code] AS [PrivacyNoticeCode], n.[VersionNo] AS [PrivacyNoticeVersion], e.[EvidenceJson], e.[EvidenceDocumentId],
           e.[GuardianParticipantId], g.[FullName] AS [GuardianName], e.[CapturedByUserId], u.[FullName] AS [CapturedByName], e.[OccurredAtUtc]
    FROM [dbo].[Prv_ConsentEvents] e
    JOIN [dbo].[Prv_ContactPoints] cp ON cp.[Id] = e.[ContactPointId]
    LEFT JOIN [dbo].[Prv_ConsentPurposes] pu ON pu.[Code] = e.[PurposeCode]
    LEFT JOIN [dbo].[Prv_PrivacyNotices] n ON n.[Id] = e.[PrivacyNoticeId]
    LEFT JOIN [dbo].[Crm_LeadParticipants] sp ON e.[SubjectType] = N'CrmLeadParticipant' AND sp.[Id] = e.[SubjectId]
    LEFT JOIN [dbo].[Party_Persons] per ON e.[SubjectType] = N'Party' AND per.[PartyId] = e.[SubjectId]
    LEFT JOIN [dbo].[Crm_LeadParticipants] g ON g.[Id] = e.[GuardianParticipantId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = e.[CapturedByUserId]
    WHERE e.[SubjectType] = @SubjectType AND e.[SubjectId] = @SubjectId
    ORDER BY e.[OccurredAtUtc];
END;
GO

-- Kiểm tra trước khi gửi (Phase B): sự kiện mới nhất trong các dòng áp dụng (kênh khớp hoặc mọi kênh, thương hiệu khớp hoặc mọi thương hiệu).
-- Không có dòng → Unknown, Allowed = 0 (BR-CRM-033).
CREATE OR ALTER PROCEDURE [dbo].[sp_Prv_Consent_Check]
    @ChannelType NVARCHAR(10),
    @Value NVARCHAR(200),
    @PurposeCode NVARCHAR(50),
    @Channel NVARCHAR(10) = NULL,
    @BrandCode NVARCHAR(50) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT TOP 1
        CAST(CASE WHEN s.[Status] = N'Granted' THEN 1 ELSE 0 END AS BIT) AS [Allowed],
        s.[Status], s.[LastEventId] AS [EventId], s.[LastEventAtUtc] AS [DecidedAtUtc]
    FROM [dbo].[Prv_ConsentStates] s
    JOIN [dbo].[Prv_ContactPoints] cp ON cp.[Id] = s.[ContactPointId]
    WHERE cp.[ChannelType] = @ChannelType AND cp.[NormalizedValue] = @Value
      AND s.[PurposeCode] = @PurposeCode
      AND (s.[Channel] IS NULL OR @Channel IS NULL OR s.[Channel] = @Channel)
      AND (s.[BrandCode] IS NULL OR @BrandCode IS NULL OR s.[BrandCode] = @BrandCode)
    ORDER BY s.[LastEventAtUtc] DESC;
END;
GO

-- Đối soát (SCR-CRM-11): số lead theo ConsentSummary và theo nguồn (utm_source của touchpoint đầu tiên); chỉ lead xem được.
CREATE OR ALTER PROCEDURE [dbo].[sp_Prv_Consent_Reconciliation]
    @CurrentUserId UNIQUEIDENTIFIER,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BusinessUnitId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @CurrentUserId IS NULL RETURN;

    ;WITH leads AS (
        SELECT l.[Id], l.[ConsentSummary],
               COALESCE((SELECT TOP 1 NULLIF(t.[UtmSource], N'') FROM [dbo].[Crm_LeadTouchpoints] t
                         WHERE t.[LeadId] = l.[Id] AND t.[IsDeleted] = 0 ORDER BY t.[IngestedAtUtc]), N'(không rõ)') AS [Source]
        FROM [dbo].[Crm_Leads] l
        JOIN [dbo].[fn_Crm_VisibleLeads](@CurrentUserId) v ON v.[Id] = l.[Id]
        WHERE l.[IsDeleted] = 0 AND l.[MergedIntoLeadId] IS NULL
          AND (@LegalEntityId IS NULL OR l.[ScopeLegalEntityId] = @LegalEntityId)
          AND (@BusinessUnitId IS NULL OR l.[ScopeBusinessUnitId] = @BusinessUnitId)
          AND (@FromDate IS NULL OR l.[CreatedAtUtc] >= @FromDate)
          AND (@ToDate IS NULL OR l.[CreatedAtUtc] < DATEADD(DAY, 1, @ToDate))
    )
    SELECT N'ConsentSummary' AS [Dimension], [ConsentSummary] AS [Key],
           CASE [ConsentSummary] WHEN N'Granted' THEN N'Đã đồng ý' WHEN N'Partial' THEN N'Đồng ý một phần'
                                 WHEN N'Withdrawn' THEN N'Đã rút / từ chối' ELSE N'Chưa rõ' END AS [Label],
           COUNT(1) AS [LeadCount],
           SUM(CASE WHEN [ConsentSummary] = N'Granted' THEN 1 ELSE 0 END) AS [GrantedCount],
           SUM(CASE WHEN [ConsentSummary] = N'Partial' THEN 1 ELSE 0 END) AS [PartialCount],
           SUM(CASE WHEN [ConsentSummary] = N'Unknown' THEN 1 ELSE 0 END) AS [UnknownCount],
           SUM(CASE WHEN [ConsentSummary] = N'Withdrawn' THEN 1 ELSE 0 END) AS [WithdrawnCount]
    FROM leads GROUP BY [ConsentSummary]
    UNION ALL
    SELECT N'Source', [Source], [Source], COUNT(1),
           SUM(CASE WHEN [ConsentSummary] = N'Granted' THEN 1 ELSE 0 END),
           SUM(CASE WHEN [ConsentSummary] = N'Partial' THEN 1 ELSE 0 END),
           SUM(CASE WHEN [ConsentSummary] = N'Unknown' THEN 1 ELSE 0 END),
           SUM(CASE WHEN [ConsentSummary] = N'Withdrawn' THEN 1 ELSE 0 END)
    FROM leads GROUP BY [Source]
    ORDER BY [Dimension], [LeadCount] DESC;
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Prv_Setting_GetAll]
AS
BEGIN
    SET NOCOUNT ON;
    SELECT [LegalEntityId], [MinorAgeThreshold] FROM [dbo].[Prv_Settings] ORDER BY CASE WHEN [LegalEntityId] IS NULL THEN 0 ELSE 1 END;
END;
GO

PRINT '--- Migration 20261201_0089 completed ---';
GO
